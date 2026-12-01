import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { applyFlows, dropFlowDemands } from '../production-model.mjs';
import { startBilling } from './helpers/abacate.mjs';
import { createSqliteStore } from '../storage.mjs';

// Spec 4.4: os fluxos da agência são copiados para cada subconta, sem perder nem travar demandas.
const bia = { id: 'u1', name: 'Bia', admin: false };
const due = '2027-12-15T13:00:00.000Z';
const stamp = () => '2026-12-01T12:00:00.000Z';

function workspace() {
  const s = blank('Cliente');
  applyFlows(s, presetFlows(), 'v1', { now: stamp });
  s.productionOutbox = [];
  return s;
}
const create = (s, flowId = 'flow-general') => execute(s, { type: 'demand-save', data: { title: 'Logo', flowId, due }, person: bia });
const demand = (s, id) => s.demands.find(row => row.id === id);
const queued = s => s.productionOutbox.map(item => item.demandId);

test('applyFlows copia e grava a versão', () => {
  const s = blank('Cliente');
  const flows = presetFlows();
  const out = applyFlows(s, flows, 'v7', { now: stamp });
  assert.deepEqual(s.productionFlows, flows);
  assert.notEqual(s.productionFlows, flows, 'uma cópia, não a lista da agência');
  s.productionFlows[0].name = 'Mexido';
  assert.equal(flows[0].name, 'Post para redes');
  assert.equal(s.productionFlowsVersion, 'v7');
  assert.deepEqual(out, { moved: 0, requeued: 0 });
});

test('Etapa removida move a demanda para a anterior, com histórico', () => {
  const s = workspace();
  const a = create(s), b = create(s);
  execute(s, { type: 'demand-move', id: a, data: { from: 'gen-briefing', to: 'gen-revisao' }, person: bia });
  execute(s, { type: 'demand-move', id: b, data: { from: 'gen-briefing', to: 'gen-producao' }, person: bia });
  s.productionOutbox = [];
  // A agência tira Produção e Revisão: a Revisão volta para o Briefing (a anterior que sobrou).
  const flows = presetFlows();
  flows[1].steps = flows[1].steps.filter(step => !['gen-producao', 'gen-revisao'].includes(step.id));
  const out = applyFlows(s, flows, 'v2', { now: stamp });
  assert.equal(demand(s, a).stepId, 'gen-briefing');
  assert.equal(demand(s, b).stepId, 'gen-briefing');
  assert.deepEqual(demand(s, a).history.at(-1), { at: stamp(), by: 'Fluxos da agência', from: 'gen-revisao', to: 'gen-briefing', note: 'Etapa removida do fluxo' });
  assert.equal(out.moved, 2);
  assert.deepEqual(queued(s).sort(), [a, b].sort());
  // Sem etapa anterior que sobrou, vai para a primeira.
  const t = workspace();
  const c = create(t);
  const only = presetFlows();
  only[1].steps = only[1].steps.filter(step => step.id !== 'gen-briefing');
  applyFlows(t, only, 'v2', { now: stamp });
  assert.equal(demand(t, c).stepId, 'gen-producao');
});

test('Renomear o fluxo e uma etapa mantém as demandas nela e atualiza o índice', () => {
  // Spec 13.3: renomear não move nada; a demanda volta para a fila para Minhas demandas mostrar o nome novo.
  const s = workspace();
  const a = create(s);
  execute(s, { type: 'demand-move', id: a, data: { from: 'gen-briefing', to: 'gen-producao' }, person: bia });
  const steps = demand(s, a).history.length;
  s.productionOutbox = [];
  const flows = presetFlows();
  flows[1].name = 'Peça avulsa';
  flows[1].steps.find(step => step.id === 'gen-producao').name = 'Criação';
  const out = applyFlows(s, flows, 'v2', { now: stamp });
  assert.equal(demand(s, a).stepId, 'gen-producao');
  assert.equal(demand(s, a).history.length, steps, 'renomear não grava "Etapa removida"');
  assert.deepEqual(out, { moved: 0, requeued: 1 });
  assert.deepEqual(queued(s), [a]);
  assert.equal(s.productionFlows[1].steps.find(step => step.id === 'gen-producao').name, 'Criação');
});

test('Dias mudados reenfileiram só as demandas abertas daquele fluxo', () => {
  const s = workspace();
  const open = create(s), closed = create(s), other = create(s, 'flow-post');
  execute(s, { type: 'demand-move', id: closed, data: { from: 'gen-briefing', to: 'gen-entregue' }, person: bia });
  s.productionOutbox = [];
  const flows = presetFlows();
  flows[1].steps[1].days = 5;
  const out = applyFlows(s, flows, 'v2', { now: stamp });
  assert.deepEqual(queued(s), [open]);
  assert.deepEqual(out, { moved: 0, requeued: 1 });
  assert.ok(demand(s, other));
  // Nada mudou: ninguém volta para a fila.
  s.productionOutbox = [];
  assert.deepEqual(applyFlows(s, flows, 'v3', { now: stamp }), { moved: 0, requeued: 0 });
  assert.deepEqual(queued(s), []);
});

test('dropFlowDemands tira só as demandas do fluxo, põe cada uma na fila do índice e deixa o post sem a ligação', () => {
  const s = workspace();
  const a = create(s), b = create(s), other = create(s, 'flow-general');
  const post = create(s, 'flow-post'), postId = demand(s, post).postId;
  assert.ok(s.socialPosts.find(row => row.id === postId)?.demandId === post, 'a demanda de post tem o rascunho dela');
  s.productionOutbox = [];
  assert.equal(dropFlowDemands(s, 'flow-post', stamp()), 1);
  assert.deepEqual(s.demands.map(row => row.id), [a, b, other]);
  assert.deepEqual(queued(s), [post]);
  const kept = s.socialPosts.find(row => row.id === postId);
  assert.ok(kept, 'o post fica no planejador');
  assert.equal(kept.demandId, undefined);
  assert.equal(dropFlowDemands(s, 'flow-general', stamp()), 3);
  assert.deepEqual(s.demands, []);
  assert.equal(dropFlowDemands(s, 'flow-general', stamp()), 0, 'de novo não faz nada');
});

test('Subconta criada depois já nasce com os fluxos', async t => {
  const b = await startBilling(t);
  const created = await b.send('/api/agency/accounts', { name: 'Cliente Novo' });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const state = b.store.load(created.body.result);
  assert.deepEqual(state.productionFlows.map(flow => flow.id), ['flow-post', 'flow-general']);
  assert.equal(state.productionFlowsVersion, 'preset-1');
});

test('Gravar um fluxo na agência atualiza as subcontas', async t => {
  const b = await startBilling(t);
  const other = (await b.send('/api/agency/accounts', { name: 'Cliente Dois' })).body.result;
  const flow = presetFlows()[1];
  const saved = await b.send('/api/agency/action', { type: 'production-flow-save', id: flow.id, data: { ...flow, name: 'Avulsa' } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const agency = (await b.send('/api/agency')).body;
  const version = agency.agency?.productionFlowsVersion ?? agency.productionFlowsVersion;
  for (const id of ['demo', other]) {
    const state = b.store.load(id);
    assert.equal(state.productionFlows.find(row => row.id === flow.id).name, 'Avulsa', id);
    assert.equal(state.productionFlowsVersion, version, id);
  }
});

test('Outra instância com a agência em cache não desfaz a versão nova dos fluxos', async t => {
  // Vercel: várias instâncias, cada uma com o seu cache de 30 s da agência, sobre o mesmo banco.
  const store = createSqliteStore(':memory:');
  // Cada servidor fecha o store ao parar: os dois recebem uma visão que não fecha, e o banco fecha uma vez no fim.
  const shared = () => Object.create(store, { close: { value: () => {} } });
  t.after(() => store.close());
  const x = await startBilling(t, { store: shared() }), y = await startBilling(t, { store: shared() });
  assert.equal((await x.send('/api/production/setup?workspace=demo')).status, 200);
  const post = presetFlows()[0], steps = [...post.steps];
  steps.splice(4, 0, { id: 'post-interna', name: 'Revisão interna', phase: 'doing', days: 1, marker: '' });
  const saved = await y.send('/api/agency/action', { type: 'production-flow-save', id: post.id, data: { ...post, steps } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const version = (await store.load('agency')).productionFlowsVersion;
  assert.equal((await store.load('demo')).productionFlowsVersion, version);
  // A instância X ainda tem a versão antiga no cache quando recebe um comando de produção.
  const created = await x.send('/api/action?workspace=demo', { type: 'demand-save', data: { title: 'Post', flowId: 'flow-post', due } });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const state = await store.load('demo');
  assert.equal(state.productionFlowsVersion, version);
  assert.ok(state.productionFlows.find(flow => flow.id === post.id).steps.some(step => step.id === 'post-interna'));
});

test('Excluir um fluxo sem demandas tira da agência e das subcontas', async t => {
  const b = await startBilling(t);
  assert.equal((await b.send('/api/production/setup?workspace=demo')).status, 200);
  const deleted = await b.send('/api/agency/action', { type: 'production-flow-delete', id: 'flow-post' });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  const agency = await b.store.load('agency');
  assert.deepEqual(agency.productionFlows.map(flow => flow.id), ['flow-general']);
  const demo = await b.store.load('demo');
  assert.deepEqual(demo.productionFlows.map(flow => flow.id), ['flow-general']);
  assert.equal(demo.productionFlowsVersion, agency.productionFlowsVersion);
  assert.equal((await b.send('/api/agency/action', { type: 'production-flow-delete', id: 'flow-post' })).body.error, 'Fluxo não encontrado.');
});

test('Excluir um fluxo com demandas: pede a contagem e, confirmada, apaga as demandas em todas as subcontas, inclusive na lixeira', async t => {
  const b = await startBilling(t);
  const other = (await b.send('/api/agency/accounts', { name: 'Cliente Dois' })).body.result;
  assert.equal((await b.send('/api/production/setup?workspace=demo')).status, 200);
  const make = async (workspace, flowId) => {
    const created = await b.send(`/api/action?workspace=${workspace}`, { type: 'demand-save', data: { title: 'Logo', flowId, due } });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    return created.body.id;
  };
  const inDemo = await make('demo', 'flow-general'), kept = await make('demo', 'flow-post');
  const inOther = await make(other, 'flow-general');
  // A subconta na lixeira também conta: restaurá-la traria a demanda de volta, sem fluxo.
  assert.equal((await b.send('/api/agency/action', { type: 'account-trash', id: other, data: { confirm: 'Cliente Dois' } })).status, 200);

  const asked = await b.send('/api/agency/action', { type: 'production-flow-delete', id: 'flow-general' });
  assert.equal(asked.status, 409);
  assert.equal(asked.body.code, 'FLOW_HAS_DEMANDS');
  assert.equal(asked.body.demands, 2);
  assert.match(asked.body.error, /^2 demandas usam este fluxo \(.*Cliente Dois.*\)\. As 2 saem junto com o fluxo/);
  // Sem confirmar, nada sai.
  assert.ok((await b.store.load('agency')).productionFlows.some(flow => flow.id === 'flow-general'));
  assert.ok((await b.store.load('demo')).demands.some(row => row.id === inDemo));
  assert.ok((await b.store.load(other)).demands.some(row => row.id === inOther));
  // Confirmou um número velho: pede de novo.
  assert.equal((await b.send('/api/agency/action', { type: 'production-flow-delete', id: 'flow-general', data: { demands: 1 } })).status, 409);

  const deleted = await b.send('/api/agency/action', { type: 'production-flow-delete', id: 'flow-general', data: { demands: 2 } });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  const agency = await b.store.load('agency'), demo = await b.store.load('demo'), trashed = await b.store.load(other);
  assert.deepEqual(agency.productionFlows.map(flow => flow.id), ['flow-post']);
  assert.deepEqual(demo.productionFlows.map(flow => flow.id), ['flow-post']);
  assert.deepEqual(demo.demands.map(row => row.id), [kept], 'a demanda do outro fluxo fica');
  assert.deepEqual(trashed.demands, []);
  assert.ok(agency.audit.some(entry => entry.action === 'Production flow deleted' && entry.details === '2 demandas excluídas junto'));
});
