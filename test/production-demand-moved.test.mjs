import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { contentHasText, demandMarks, noteDemand, openDemand, postOf, reconcileDemands, setPostCaption } from '../production-model.mjs';
import { settle } from '../social-model.mjs';
import { triggerSpec } from '../ui/workflow-data.js';

// Spec 2026-12-08 (conteúdo na Produção), 4.2 e 4.3: o gatilho geral "Demanda mudou de etapa" e as portas que o
// conteúdo automático usa para abrir, mover e anotar demandas.
const bia = { id: 'u1', name: 'Bia', admin: false };
const day = 864e5;
const ahead = days => new Date(Math.floor((Date.now() + days * day) / 60_000) * 60_000).toISOString();
const due = ahead(12);
const account = { id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' };
const stamp = () => new Date().toISOString();
const run = (s, type, data = {}, id, person = bia) => execute(s, { type, id, data, person });

function workspace() {
  const s = blank('Cliente');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ ...account }];
  return s;
}
const flowWith = (s, name, config) => execute(s, { type: 'save', key: 'workflows', data: { name, active: true,
  triggers: [{ type: 'demand_moved', config }], steps: [{ type: 'internal_notification', config: { body: 'mudou' } }] } });
const runsOf = (s, name) => s.runs.filter(row => row.name === name);
const ctx = () => ({ add: (st, key, data) => { const row = { id: randomUUID(), created: stamp(), ...data }; st[key].push(row); return row; }, now: stamp, uid: randomUUID, workspace: 'demo', person: bia });

test('mover uma demanda dispara "Demanda mudou de etapa" com as etapas de origem e destino', () => {
  const s = workspace();
  flowWith(s, 'Para Redação', { to: 'post-redacao' });
  flowWith(s, 'Para Design', { to: 'post-design' });
  flowWith(s, 'Avulsa', { flowId: 'flow-general' });
  const id = run(s, 'demand-save', { title: 'Post de Natal', flowId: 'flow-post', due, accountIds: ['a1'] });
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-redacao' }, id);
  const [moved] = runsOf(s, 'Para Redação');
  assert.ok(moved, 'o fluxo com destino Redação rodou');
  assert.equal(moved.context.code, 'D-0001');
  assert.equal(moved.context.demandId, id);
  assert.equal(moved.context.from, 'post-pauta');
  assert.equal(moved.context.fromName, 'Pauta');
  assert.equal(moved.context.toName, 'Redação');
  assert.equal(moved.context.flowId, 'flow-post');
  assert.equal(runsOf(s, 'Para Design').length, 0);
  assert.equal(runsOf(s, 'Avulsa').length, 0);
});

test('a publicação do post também dispara o gatilho', () => {
  // O servidor publica fora de um comando (server.mjs) e passa o `run` de model.mjs; aqui o run é um espião.
  const s = workspace(), seen = [];
  const id = run(s, 'demand-save', { title: 'Post publicado', flowId: 'flow-post', due, accountIds: ['a1'] });
  const demand = s.demands.find(row => row.id === id);
  const marks = demandMarks(s);
  settle(s, demand.postId, [{ accountId: 'a1', ok: true, url: 'https://facebook.com/p/1' }], { uid: () => 'r1', now: stamp });
  reconcileDemands(s, marks, { now: stamp, actor: 'Publicação', workspace: 'demo', run: (st, event, context) => seen.push([event, context]) });
  assert.equal(demand.stepId, 'post-publicado');
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], 'demand_moved');
  assert.equal(seen[0][1].from, 'post-pauta');
  assert.equal(seen[0][1].to, 'post-publicado');
  assert.equal(seen[0][1].toName, 'Publicado');
  assert.equal(seen[0][1].code, 'D-0001');
});

test('demanda de conteúdo sem texto não passa da etapa do texto', () => {
  const s = workspace();
  const id = run(s, 'demand-save', { title: 'Conteúdo', flowId: 'flow-post', due, accountIds: ['a1'] });
  const demand = s.demands.find(row => row.id === id);
  demand.content = { textStep: 'post-redacao', slides: [] };
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-redacao' }, id);
  assert.throws(() => run(s, 'demand-move', { from: 'post-redacao', to: 'post-design' }, id), error => error.status === 409 && /ainda não tem texto/.test(error.message));
  demand.content.slides = [{ title: 'Capa', text: '' }];
  run(s, 'demand-move', { from: 'post-redacao', to: 'post-design' }, id);
  assert.equal(demand.stepId, 'post-design');
  run(s, 'demand-move', { from: 'post-design', to: 'post-pauta' }, id);
  demand.content.slides = [];
  assert.throws(() => run(s, 'demand-move', { from: 'post-pauta', to: 'post-design' }, id), /ainda não tem texto/);
  // A legenda no post também conta como texto.
  s.socialPosts.find(post => post.id === demand.postId).summary = 'Legenda pronta';
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-design' }, id);
  assert.equal(demand.stepId, 'post-design');
});

test('as portas da Produção para o conteúdo', () => {
  const s = workspace();
  const c = ctx();
  const id = openDemand(s, { title: 'Pauta da IA', flowId: 'flow-post', due, quiet: true }, c);
  const demand = s.demands.find(row => row.id === id);
  assert.equal(demand.stepId, 'post-pauta');
  assert.ok(postOf(s, demand), 'o post nasce com a demanda');
  assert.equal(contentHasText(s, demand), false);
  assert.equal(setPostCaption(s, demand, 'Legenda nova', c), true);
  assert.equal(postOf(s, demand).summary, 'Legenda nova');
  assert.equal(contentHasText(s, demand), true);
  const before = demand.history.length;
  noteDemand(s, demand, 'texto escrito pela copy do dia', c);
  assert.equal(demand.history.length, before + 1);
  assert.equal(demand.history.at(-1).note, 'texto escrito pela copy do dia');
  assert.equal(demand.history.at(-1).from, demand.history.at(-1).to);
  postOf(s, demand).status = 'published';
  assert.equal(setPostCaption(s, demand, 'Outra', c), false);
  assert.equal(postOf(s, demand).summary, 'Legenda nova');
});

test('o catálogo tem o gatilho novo e não tem mais o de card', () => {
  const spec = triggerSpec('demand_moved');
  assert.ok(spec, 'gatilho demand_moved no catálogo');
  assert.deepEqual(spec.fields.map(field => field.key), ['flowId', 'from', 'to']);
  assert.equal(triggerSpec('content_card_moved'), undefined);
});
