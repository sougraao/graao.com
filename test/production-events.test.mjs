import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { blankAgency } from '../agency-model.mjs';
import { createSqliteStore } from '../storage.mjs';
import { presetFlows } from '../ui/production-data.js';
import { createProductionFlush, eventRows, EVENTS_DAYS } from '../production-flush.mjs';
import { createAccountPurge } from '../account-purge.mjs';

// Plano de implementação, Onda A: os eventos de produção nascem do histórico de cada demanda, na hora do envio do
// índice, com chave fixa. Metas, ranking, retrabalho e painel vão contar só esta tabela.
const due = '2027-12-15T13:00:00.000Z';
const bia = { id: 'owner', name: 'Dona', admin: true };
const ana = { id: 'ana', name: 'Ana', admin: true };

function base(t, { id = 'demo', agencyId } = {}) {
  const store = createSqliteStore(':memory:'); t.after(() => store.close());
  const s = blank('Padaria');
  s.productionFlows = presetFlows();
  if (agencyId) s.agencyId = agencyId;
  store.insert(id, s);
  store.insert(agencyId || 'agency', blankAgency());
  const run = (type, data = {}, target, person = bia) => store.change(id, state => execute(state, { type, id: target, data, person }, { workspace: id }));
  const create = (data = {}) => run('demand-save', { title: 'Logo', flowId: 'flow-general', due, ...data });
  const events = async (query = {}) => (await store.productionEventsList({ agencyId: agencyId || 'agency', ...query })).rows;
  return { store, run, create, events, flush: createProductionFlush({ store, log() {} }) };
}

test('Criar e mover gravam eventos com etapa, fase, pessoa e tipo', async t => {
  const { run, create, events, flush } = base(t);
  const a = create();
  run('demand-move', { from: 'gen-briefing', to: 'gen-producao' }, a, ana);
  await flush.workspace('demo');
  const rows = await events();
  assert.deepEqual(rows.map(row => [row.event, row.step_from, row.step_to, row.phase_from, row.phase_to, row.person_id]), [
    ['created', '', 'gen-briefing', '', 'todo', 'owner'],
    ['moved', 'gen-briefing', 'gen-producao', 'todo', 'doing', 'ana']
  ]);
  for (const row of rows) {
    assert.deepEqual([row.agency_id, row.workspace_id, row.demand_id, row.type, row.minutes], ['agency', 'demo', a, 'general', 0]);
    assert.ok(row.key.startsWith(`demo:${a}:`));
  }
});

test('Voltar de etapa é retrabalho; chegar em Pronto fecha; sair de Pronto reabre', async t => {
  const { run, create, events, flush } = base(t);
  const a = create();
  run('demand-move', { from: 'gen-briefing', to: 'gen-revisao' }, a);
  run('demand-move', { from: 'gen-revisao', to: 'gen-producao' }, a);
  run('demand-move', { from: 'gen-producao', to: 'gen-entregue' }, a);
  run('demand-move', { from: 'gen-entregue', to: 'gen-aprovacao' }, a);
  await flush.workspace('demo');
  // Comandos no mesmo milissegundo têm o mesmo `at` e a leitura desempata pela chave: aqui se confere cada passagem.
  const byStep = Object.fromEntries((await events()).map(row => [`${row.step_from}>${row.step_to}`, row.event]));
  assert.deepEqual(byStep, { '>gen-briefing': 'created', 'gen-briefing>gen-revisao': 'moved', 'gen-revisao>gen-producao': 'returned',
    'gen-producao>gen-entregue': 'closed', 'gen-entregue>gen-aprovacao': 'reopened' });
});

test('Edição sem troca de etapa não vira evento', async t => {
  const { run, create, events, flush } = base(t);
  const a = create();
  run('demand-save', { title: 'Logo novo' }, a);
  await flush.workspace('demo');
  assert.deepEqual((await events()).map(row => row.event), ['created']);
});

test('Enviar de novo e refazer o índice não duplicam eventos (I7)', async t => {
  const { run, create, events, flush } = base(t);
  const a = create();
  await flush.workspace('demo');
  run('demand-move', { from: 'gen-briefing', to: 'gen-producao' }, a);
  await flush.workspace('demo');
  await flush.rebuild('demo');
  await flush.rebuild('demo');
  assert.equal((await events()).length, 2);
});

test('Demanda excluída sai do índice e os eventos dela ficam', async t => {
  const { store, run, create, events, flush } = base(t);
  const a = create();
  await flush.workspace('demo');
  run('demand-delete', {}, a);
  await flush.workspace('demo');
  assert.equal((await store.productionList({ agencyId: 'agency', open: false })).rows.length, 0);
  assert.deepEqual((await events()).map(row => row.event), ['created']);
});

test('O agency_id dos eventos é o mesmo do índice, gravado pelo servidor na subconta (I5)', async t => {
  const { store, create, events, flush } = base(t, { agencyId: 'agency-x' });
  create();
  await flush.workspace('demo');
  assert.equal((await events())[0].agency_id, 'agency-x');
  assert.equal((await store.productionList({ agencyId: 'agency-x', open: false })).rows[0].agency_id, 'agency-x');
  assert.deepEqual((await store.productionEventsList({ agencyId: 'agency' })).rows, []);
});

test('A leitura filtra agência, subcontas, pessoa, evento e período (I6)', async t => {
  const { store } = base(t);
  const row = (key, extra) => ({ key, agency_id: 'agency', workspace_id: 'w1', demand_id: 'd', person_id: 'ana', event: 'moved', phase_from: 'todo', phase_to: 'doing',
    step_from: 'a', step_to: 'b', type: 'general', minutes: 0, at: '2027-01-10T12:00:00.000Z', ...extra });
  await store.productionEventsAppend([row('1'), row('2', { workspace_id: 'w2' }), row('3', { agency_id: 'other' }), row('4', { person_id: 'bia' }),
    row('5', { event: 'closed' }), row('6', { at: '2027-02-10T12:00:00.000Z' })]);
  const keys = async query => (await store.productionEventsList({ agencyId: 'agency', ...query })).rows.map(r => r.key);
  assert.deepEqual(await keys({}), ['1', '2', '4', '5', '6']);
  assert.deepEqual(await keys({ workspaceIds: ['w1'] }), ['1', '4', '5', '6']);
  assert.deepEqual(await keys({ workspaceIds: [] }), []);
  assert.deepEqual(await keys({ personId: 'bia' }), ['4']);
  assert.deepEqual(await keys({ events: ['closed'] }), ['5']);
  assert.deepEqual(await keys({ from: '2027-02-01T00:00:00.000Z', to: '2027-03-01T00:00:00.000Z' }), ['6']);
  const first = await store.productionEventsList({ agencyId: 'agency', limit: 2 });
  assert.deepEqual(first.rows.map(r => r.key), ['1', '2']);
  assert.deepEqual((await store.productionEventsList({ agencyId: 'agency', limit: 2, after: first.next })).rows.map(r => r.key), ['4', '5']);
});

test('A mesma chave gravada duas vezes fica uma vez, com o primeiro conteúdo', async t => {
  const { store } = base(t);
  const row = { key: 'k', agency_id: 'agency', workspace_id: 'w1', demand_id: 'd', event: 'created', at: '2027-01-10T12:00:00.000Z' };
  await store.productionEventsAppend([row]);
  await store.productionEventsAppend([{ ...row, event: 'closed' }]);
  const rows = (await store.productionEventsList({ agencyId: 'agency' })).rows;
  assert.deepEqual(rows.map(r => [r.key, r.event, r.person_id, r.minutes]), [['k', 'created', '', 0]]);
});

test('Sem a tabela de eventos, o índice continua sendo enviado e a fila esvazia', async t => {
  const { store, create } = base(t);
  create();
  const broken = Object.setPrototypeOf({ productionEventsAppend: async () => { throw Object.assign(new Error('sem tabela'), { code: 'production_events_unavailable' }); } }, store);
  const logs = [];
  await createProductionFlush({ store: broken, log: line => logs.push(line) }).workspace('demo');
  assert.equal((await store.productionList({ agencyId: 'agency', open: false })).rows.length, 1);
  assert.deepEqual(store.load('demo').productionOutbox, []);
  assert.match(logs.join('\n'), /eventos/i);
});

test('A limpeza diária tira os eventos com mais de 24 meses, uma vez por dia', async t => {
  const { store, flush } = base(t);
  const at = Date.parse('2027-06-01T12:00:00.000Z');
  const old = new Date(at - (EVENTS_DAYS + 1) * 86_400_000).toISOString(), recent = new Date(at - 10 * 86_400_000).toISOString();
  const row = (key, when) => ({ key, agency_id: 'agency', workspace_id: 'w1', demand_id: 'd', event: 'created', at: when });
  await store.productionEventsAppend([row('old', old), row('new', recent)]);
  await flush.sweep(at);
  assert.deepEqual((await store.productionEventsList({ agencyId: 'agency' })).rows.map(r => r.key), ['new']);
  assert.equal(EVENTS_DAYS, 730);
});

test('Excluir a subconta apaga as linhas do índice e os eventos dela (I10)', async t => {
  const { store, create, flush } = base(t);
  create();
  await flush.workspace('demo');
  await store.productionEventsAppend([{ key: 'outra', agency_id: 'agency', workspace_id: 'other', demand_id: 'd', event: 'created', at: '2027-01-10T12:00:00.000Z' }]);
  await createAccountPurge({ store }).local('demo');
  assert.deepEqual((await store.productionList({ agencyId: 'agency', open: false })).rows, []);
  assert.deepEqual((await store.productionEventsList({ agencyId: 'agency' })).rows.map(r => r.key), ['outra']);
});

test('eventRows ignora histórico estranho sem quebrar e aceita eventos marcados pelo modelo', () => {
  const flow = presetFlows().find(f => f.id === 'flow-general');
  const demand = { id: 'd1', flowId: flow.id, history: [
    { at: '2027-01-01T00:00:00.000Z', by: 'owner', from: '', to: 'gen-briefing' },
    { at: 'quando?', by: 'owner', from: 'gen-briefing', to: 'gen-producao' },
    { at: '2027-01-02T00:00:00.000Z', by: 'owner', from: 'gen-briefing', to: 'sumiu' },
    { at: '2027-01-03T00:00:00.000Z', by: 'cliente', from: 'gen-aprovacao', to: 'gen-aprovacao', event: 'client_approved' },
    { at: '2027-01-04T00:00:00.000Z', by: 'x', from: 'gen-aprovacao', to: 'gen-aprovacao', event: 'qualquer-coisa' }
  ] };
  assert.deepEqual(eventRows('demo', 'agency', { id: 'd2', history: { estranho: true } }, flow), []);
  assert.deepEqual(eventRows('demo', 'agency', { id: 'd3' }, undefined), []);
  const rows = eventRows('demo', 'agency', demand, flow);
  assert.deepEqual(rows.map(row => [row.event, row.step_to, row.phase_to]), [
    ['created', 'gen-briefing', 'todo'], ['moved', 'sumiu', ''], ['client_approved', 'gen-aprovacao', 'approval']
  ]);
});
