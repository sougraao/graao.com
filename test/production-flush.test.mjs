import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { blankAgency } from '../agency-model.mjs';
import { createSqliteStore } from '../storage.mjs';
import { presetFlows, stepDeadlines } from '../ui/production-data.js';
import { enqueueDemand } from '../production-model.mjs';
import { createProductionFlush, indexRow, watchProduction } from '../production-flush.mjs';
import { startBilling } from './helpers/abacate.mjs';

// Spec 7.2: a fila productionOutbox vai para a tabela go_production_index, lendo a demanda como está na hora do envio.
const due = '2027-12-15T13:00:00.000Z';
const bia = { id: 'owner', name: 'Dona', admin: true };

function base(t) {
  const store = createSqliteStore(':memory:'); t.after(() => store.close());
  const s = blank('Padaria');
  s.productionFlows = presetFlows();
  store.insert('demo', s);
  store.insert('agency', blankAgency());
  const run = (type, data = {}, id) => store.change('demo', state => execute(state, { type, id, data, person: bia }, { workspace: 'demo' }));
  const create = (data = {}) => run('demand-save', { title: 'Logo', flowId: 'flow-general', due, ...data });
  const rows = async (query = {}) => (await store.productionList({ agencyId: 'agency', open: false, ...query })).rows;
  return { store, run, create, rows, flush: createProductionFlush({ store, log() {} }), box: () => store.load('demo').productionOutbox };
}

test('Cria, move e exclui refletem na tabela; a fila esvazia', async t => {
  const { run, create, rows, flush, box } = base(t);
  const a = create(), b = create({ title: 'Banner' });
  assert.equal(await flush.workspace('demo'), 2);
  assert.deepEqual(box(), []);
  let first = (await rows()).find(row => row.key === `demo:${a}`);
  assert.deepEqual([first.agency_id, first.workspace_id, first.demand_id, first.code, first.title, first.flow_name, first.kind, first.step_name, first.phase, first.person_id, first.owner_id],
    ['agency', 'demo', a, 'D-0001', 'Logo', 'Demanda avulsa', 'general', 'Briefing', 'todo', 'owner', 'owner']);
  assert.equal(first.step_due, stepDeadlines(presetFlows()[1], due, 'America/Sao_Paulo')['gen-briefing']);
  assert.equal(first.due, due);
  run('demand-move', { from: 'gen-briefing', to: 'gen-entregue' }, a);
  run('demand-delete', {}, b);
  assert.equal(await flush.workspace('demo'), 2);
  const after = await rows();
  assert.deepEqual(after.map(row => row.key), [`demo:${a}`]);
  [first] = after;
  assert.deepEqual([first.phase, first.person_id], ['done', '']);
  assert.ok(first.closed_at);
  assert.deepEqual(box(), []);
  assert.equal(await flush.workspace('demo'), 0);
});

test('O que chega durante o envio fica para o próximo', async t => {
  const { store, run, create, rows, box } = base(t);
  const a = create();
  const upsert = store.productionUpsert;
  let once = true;
  const racing = { ...store, productionUpsert: async list => { await upsert(list); if (once) { once = false; run('demand-save', { title: 'Logo novo' }, a); } } };
  await createProductionFlush({ store: racing, log() {} }).workspace('demo');
  // O item voltou com outro `at` durante o envio: não sai da fila (ou já saiu no segundo lote, com o título novo).
  const left = box().map(item => item.demandId);
  assert.ok(left.length === 0 || (left.length === 1 && left[0] === a), 'nunca se perde');
  await createProductionFlush({ store, log() {} }).workspace('demo');
  assert.equal((await rows())[0].title, 'Logo novo');
  assert.deepEqual(box(), []);
});

// Depois de cada clique a fila era esvaziada regravando a subconta inteira, e essa gravação disputava a revisão com o
// clique seguinte (8/12/2026). Agora o clique só manda as linhas; quem esvazia a fila é a rodada do cron.
test('send manda para a tabela sem gravar a subconta; o drain depois só esvazia a fila', async t => {
  const { store, run, create, rows, box } = base(t);
  let writes = 0, upserts = 0;
  const counted = { ...store, change: (id, mutate) => { writes++; return store.change(id, mutate); }, productionUpsert: async list => { upserts++; return store.productionUpsert(list); } };
  const flush = createProductionFlush({ store: counted, log() {} });
  const a = create();
  assert.equal(await flush.send('demo'), 1);
  assert.equal((await rows())[0].demand_id, a, 'a linha já está na tabela');
  assert.deepEqual([writes, upserts, box().length], [0, 1, 1], 'sem gravar a subconta; a fila continua');
  assert.equal(await flush.send('demo'), 0, 'o que já foi não vai de novo');
  // A demanda mudou depois do envio: vai de novo, com o que vale agora.
  run('demand-save', { title: 'Logo novo' }, a);
  assert.equal(await flush.send('demo'), 1);
  assert.equal((await rows())[0].title, 'Logo novo');
  upserts = 0;
  assert.equal(await flush.workspace('demo'), 1);
  assert.deepEqual([upserts, writes, box()], [0, 1, []], 'o drain só tira da fila o que já está na tabela');
});

test('Dois enfileiramentos no mesmo milissegundo ainda trocam o at', () => {
  const s = { productionOutbox: [] };
  enqueueDemand(s, 'd1', '2026-12-01T12:00:00.000Z');
  const first = s.productionOutbox[0].at;
  enqueueDemand(s, 'd1', '2026-12-01T12:00:00.000Z');
  assert.notEqual(s.productionOutbox[0].at, first);
  assert.equal(s.productionOutbox.length, 1);
});

test('Tabela fora do ar: a fila sobrevive e o envio seguinte completa', async t => {
  const { store, create, rows, flush, box } = base(t);
  create();
  const missing = Object.assign(new Error('sem tabela'), { code: 'production_unavailable' });
  const logs = [];
  assert.equal(await createProductionFlush({ store: { ...store, productionUpsert: async () => { throw missing; } }, log: line => logs.push(line) }).workspace('demo'), 0);
  assert.equal(box().length, 1);
  assert.match(logs[0], /indisponível/);
  const { productionUpsert: _no, ...old } = store;
  assert.equal(await createProductionFlush({ store: old, log() {} }).workspace('demo'), 0, 'armazenamento sem a tabela');
  assert.equal(await flush.workspace('demo'), 1);
  assert.equal((await rows()).length, 1);
  assert.deepEqual(box(), []);
});

test('Pessoa sem acesso vira owner no person_id', () => {
  const agency = blankAgency();
  agency.users.push({ id: 'u1', first: 'Bia', role: 'Account User', accounts: ['demo'], production: true, permissionMode: 'inherit' });
  agency.users.push({ id: 'u2', first: 'Caio', role: 'Account User', accounts: ['demo'], production: false, permissionMode: 'inherit' });
  const flow = presetFlows()[1];
  const demand = { id: 'd1', code: 'D-0001', title: 'Logo', flowId: flow.id, stepId: 'gen-producao', owner: 'owner', people: { 'gen-producao': 'u1' }, due, updated: due, closedAt: '' };
  const row = (d, extra) => indexRow('demo', 'agency', d, flow, agency, { zone: 'America/Sao_Paulo', ...extra });
  assert.equal(row(demand).person_id, 'u1');
  assert.equal(row({ ...demand, people: { 'gen-producao': 'u2' } }).person_id, 'owner', 'sem a caixa Acessa a Produção');
  assert.equal(row({ ...demand, people: { 'gen-producao': 'u9' } }).person_id, 'owner', 'removida da agência');
  assert.equal(row(demand, { post: { status: 'in_review' } }).post_status, 'in_review');
  assert.equal(row(demand).post_status, '');
});

test('rebuild reconstrói a partir do estado', async t => {
  const { store, create, rows, flush, box } = base(t);
  const a = create(), b = create({ title: 'Banner' });
  await store.productionUpsert([{ key: 'demo:fantasma', agency_id: 'agency', workspace_id: 'demo', demand_id: 'fantasma', step_due: due }]);
  assert.equal(await flush.rebuild('demo'), 2);
  assert.deepEqual((await rows()).map(row => row.demand_id).sort(), [a, b].sort());
  assert.deepEqual(box(), [], 'o que estava na fila já foi refeito');
});

test('Fluxo desconhecido não quebra o envio', async t => {
  const { store, create, rows, flush } = base(t);
  const a = create();
  store.change('demo', s => { s.demands[0].flowId = 'flow-sumido'; s.demands[0].stepId = 'etapa-sumida'; enqueueDemand(s, a); });
  await flush.workspace('demo');
  const [row] = await rows();
  assert.deepEqual([row.flow_name, row.step_name, row.phase, row.person_id, row.flow_id], ['', '', 'todo', 'owner', 'flow-sumido']);
  assert.equal(row.step_due, due);
});

test('watchProduction avisa quando sobra fila', async t => {
  const { store } = base(t);
  const seen = [];
  const watched = watchProduction(store, id => seen.push(id));
  await watched.change('demo', s => { s.profile.name = 'Outra'; });
  assert.deepEqual(seen, []);
  await watched.change('demo', s => { enqueueDemand(s, 'd1'); });
  assert.deepEqual(seen, ['demo']);
});

test('Tirar a Produção de uma pessoa reenfileira as demandas dela e a vez cai para o dono', async t => {
  const b = await startBilling(t);
  await b.state();
  await b.store.change('demo', s => { s.productionFlows = presetFlows(); });
  const lia = (await b.send('/api/agency/action', { type: 'save', key: 'users', data: { first: 'Lia', last: 'Melo', email: 'lia@example.test', role: 'Account User', accounts: ['demo'], production: true } })).body.result;
  const saved = await b.send('/api/action?workspace=demo', { type: 'demand-save', data: { title: 'Logo', flowId: 'flow-general', due, people: { 'gen-briefing': lia } } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const turn = async () => {
    for (let i = 0; i < 80; i++) {
      const [row] = (await b.store.productionList({ agencyId: 'agency' })).rows;
      // A linha chega à tabela logo depois do comando; a fila do estado só esvazia na rodada do cron.
      if (row) return row.person_id;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return 'tempo esgotado';
  };
  assert.equal(await turn(), lia);
  const off = await b.send('/api/agency/action', { type: 'save', key: 'users', id: lia, data: { first: 'Lia', last: 'Melo', email: 'lia@example.test', role: 'Account User', accounts: ['demo'], production: false } });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  let person = '';
  for (let i = 0; i < 80 && person !== 'owner'; i++) { await new Promise(resolve => setTimeout(resolve, 25)); person = (await b.store.productionList({ agencyId: 'agency' })).rows[0]?.person_id; }
  assert.equal(person, 'owner');
});
