import test from 'node:test';
import assert from 'node:assert/strict';
import { dueBucket } from '../ui/production-data.js';
import { startBilling } from './helpers/abacate.mjs';

// Spec 6.1, 7.3, 7.4 e 10: a lista de pessoas, Minhas demandas (só o índice, com o filtro de acesso) e Refazer índice.
const due = '2027-12-15T13:00:00.000Z';
const hour = 3_600_000;
const row = (workspace, demand, extra = {}) => ({ key: `${workspace}:${demand}`, agency_id: 'agency', workspace_id: workspace, demand_id: demand, code: 'D-0001', title: `Demanda ${demand}`,
  flow_id: 'flow-general', flow_name: 'Demanda avulsa', kind: 'general', step_id: 'gen-producao', step_name: 'Produção', phase: 'doing', person_id: 'owner', owner_id: 'owner',
  step_due: new Date(Date.now() + 3 * 24 * hour).toISOString(), due, post_status: '', closed_at: null, updated_at: due, ...extra });

async function setup(t) {
  const b = await startBilling(t);
  await b.state();
  const user = async (role, extra = {}) => (await b.send('/api/agency/action', { type: 'save', key: 'users', data: { first: role, last: 'Teste', email: `${role.replace(/\s/g, '').toLowerCase()}${Math.random()}@example.test`, role, ...extra } })).body.result;
  const outra = (await b.send('/api/agency/accounts', { name: 'Outra Loja' })).body.result;
  const mine = async (query = '', headers = {}) => b.send(`/api/production/mine?zone=UTC${query}`, undefined, headers);
  return { b, user, outra, mine };
}

test('Account User não vê linha de subconta fora de accounts, nem sendo a pessoa da vez', async t => {
  const { b, user, outra, mine } = await setup(t);
  const lia = await user('Account User', { accounts: ['demo'], production: true });
  await b.store.productionUpsert([row('demo', 'a', { person_id: lia }), row(outra, 'b', { person_id: lia }), row('demo', 'c', { person_id: 'owner' })]);
  const seen = await mine('', { 'X-Go-User': lia });
  assert.equal(seen.status, 200, JSON.stringify(seen.body));
  assert.deepEqual(seen.body.rows.map(r => r.key), ['demo:a']);
  assert.equal(seen.body.rows[0].client, b.store.load('demo').profile.name);
  // O dono vê as duas subcontas.
  await b.store.productionUpsert([row(outra, 'd')]);
  assert.deepEqual((await mine()).body.rows.map(r => r.key).sort(), ['demo:c', `${outra}:d`].sort());
});

test('Sem Produção: setup 403 e mine vazio', async t => {
  const { b, user, mine } = await setup(t);
  const caio = await user('Account User', { accounts: ['demo'] });
  await b.store.productionUpsert([row('demo', 'a', { person_id: caio })]);
  assert.equal((await b.send('/api/production/setup?workspace=demo', undefined, { 'X-Go-User': caio })).status, 403);
  const seen = await mine('', { 'X-Go-User': caio });
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body.rows, []);
  assert.deepEqual(seen.body.counts, { late: 0, today: 0, week: 0, all: 0 });
  // Agency User restrito sem a Produção também não vê.
  const davi = await user('Agency User', { permissionMode: 'restricted', permissions: ['contacts'] });
  await b.store.productionUpsert([row('demo', 'b', { person_id: davi })]);
  assert.deepEqual((await mine('', { 'X-Go-User': davi })).body.rows, []);
});

test('Contadores e aba Sou dono batem', async t => {
  const { b, mine } = await setup(t);
  const now = Date.now();
  const rows = [
    row('demo', 'late', { step_due: new Date(now - 2 * 24 * hour).toISOString() }),
    row('demo', 'soon', { step_due: new Date(now + 60_000).toISOString() }),
    row('demo', 'week', { step_due: new Date(now + 3 * 24 * hour).toISOString() }),
    row('demo', 'later', { step_due: new Date(now + 20 * 24 * hour).toISOString() }),
    row('demo', 'other', { person_id: 'u-x', owner_id: 'owner' }),
    row('demo', 'mineOnly', { person_id: 'owner', owner_id: 'u-x' }),
    row('demo', 'done', { phase: 'done', person_id: '', closed_at: due })
  ];
  await b.store.productionUpsert(rows);
  const turn = (await mine()).body;
  const expected = { late: 0, today: 0, week: 0, all: 0 };
  for (const r of rows.filter(r => r.person_id === 'owner' && r.phase !== 'done')) { expected[dueBucket(r.step_due, Date.now(), 'UTC')] = (expected[dueBucket(r.step_due, Date.now(), 'UTC')] || 0) + 1; expected.all++; }
  delete expected.later;
  assert.deepEqual(turn.counts, expected);
  assert.deepEqual(turn.rows.map(r => r.demand_id).sort(), ['late', 'later', 'mineOnly', 'soon', 'week']);
  assert.deepEqual(turn.rows.map(r => r.step_due), turn.rows.map(r => r.step_due).sort(), 'por prazo da etapa');
  const owner = (await mine('&tab=owner')).body;
  assert.deepEqual(owner.rows.map(r => r.demand_id).sort(), ['late', 'later', 'other', 'soon', 'week']);
  assert.equal(owner.counts.all, 5);
  // Clicar num contador filtra a lista.
  assert.deepEqual((await mine('&bucket=late')).body.rows.map(r => r.demand_id), ['late']);
});

test('client= fora do conjunto dá 404', async t => {
  const { b, user, outra, mine } = await setup(t);
  const lia = await user('Account User', { accounts: ['demo'], production: true });
  await b.store.productionUpsert([row('demo', 'a', { person_id: lia })]);
  assert.equal((await mine(`&client=${outra}`, { 'X-Go-User': lia })).status, 404);
  assert.equal((await mine('&client=nao-existe')).status, 404);
  const one = await mine('&client=demo', { 'X-Go-User': lia });
  assert.deepEqual(one.body.rows.map(r => r.key), ['demo:a']);
});

test('Banco sem a tabela do índice: Minhas demandas responde 503 em português, sem o erro genérico', async t => {
  const { b, mine } = await setup(t);
  // O Supabase sem a migração go_production_index responde assim (storage.mjs, optionalTable).
  b.store.productionList = async () => { throw Object.assign(new Error('The production index table is not available in this database.'), { code: 'production_unavailable' }); };
  const seen = await mine();
  assert.equal(seen.status, 503, JSON.stringify(seen.body));
  assert.match(seen.body.error, /Minhas demandas/);
  assert.doesNotMatch(seen.body.error, /could not complete/);
});

test('rebuild só para Owner e Admin', async t => {
  const { b, user } = await setup(t);
  const eva = await user('Agency User');
  assert.equal((await b.send('/api/production/rebuild', {}, { 'X-Go-User': eva })).status, 403);
  const saved = await b.send('/api/action?workspace=demo', { type: 'demand-save', data: { title: 'Logo', flowId: 'flow-general', due } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  await b.store.productionReplace('demo', []);
  const started = await b.send('/api/production/rebuild', {});
  assert.equal(started.status, 200);
  assert.ok(started.body.started >= 2);
  let rows = [];
  for (let i = 0; i < 80 && !rows.length; i++) { await new Promise(resolve => setTimeout(resolve, 25)); rows = (await b.store.productionList({ agencyId: 'agency' })).rows; }
  assert.deepEqual(rows.map(r => r.demand_id), [saved.body.id]);
  const admin = await user('Agency Admin');
  assert.equal((await b.send('/api/production/rebuild', {}, { 'X-Go-User': admin })).status, 200);
});

test('Subconta antiga, sem fluxos, recebe os fluxos ao abrir a Produção (setup)', async t => {
  const { b, user } = await setup(t);
  assert.deepEqual(b.store.load('demo').productionFlows, []);
  const lia = await user('Account User', { accounts: ['demo'], production: true });
  const opened = await b.send('/api/production/setup?workspace=demo');
  assert.equal(opened.status, 200, JSON.stringify(opened.body));
  assert.deepEqual(b.store.load('demo').productionFlows.map(flow => flow.id), ['flow-post', 'flow-general']);
  assert.equal(opened.body.me, 'owner');
  assert.equal(opened.body.admin, true);
  assert.equal(opened.body.people[0].id, 'owner');
  assert.ok(opened.body.people.some(person => person.id === lia));
  const asLia = (await b.send('/api/production/setup?workspace=demo', undefined, { 'X-Go-User': lia })).body;
  assert.deepEqual([asLia.me, asLia.admin], [lia, false]);
});

test('Comando de produção numa subconta com versão antiga dos fluxos roda ensureFlows antes', async t => {
  const { b } = await setup(t);
  assert.equal(b.store.load('demo').productionFlowsVersion, '');
  const saved = await b.send('/api/action?workspace=demo', { type: 'demand-save', data: { title: 'Logo', flowId: 'flow-general', due } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(b.store.load('demo').productionFlowsVersion, 'preset-1');
});

test('Planejar o mês em outra aba: 409 com code PLAN_REPEATED, e passa com confirm', async t => {
  const { b } = await setup(t);
  const Y = new Date().getUTCFullYear() + 1;
  const data = { month: `${Y}-12`, flowId: 'flow-general', time: '10:00', dates: [`${Y}-12-02`, `${Y}-12-09`] };
  const plan = extra => b.send('/api/action?workspace=demo', { type: 'demand-plan', data: { ...data, ...extra } });
  assert.equal((await plan({ batchId: 'aba-1' })).status, 200);
  const twice = await plan({ batchId: 'aba-2' });
  assert.equal(twice.status, 409, JSON.stringify(twice.body));
  assert.equal(twice.body.code, 'PLAN_REPEATED');
  assert.match(twice.body.error, /2 destas datas/);
  assert.equal(b.store.load('demo').demands.length, 2);
  assert.equal((await plan({ batchId: 'aba-2', confirm: true })).status, 200);
  assert.equal(b.store.load('demo').demands.length, 4);
});
