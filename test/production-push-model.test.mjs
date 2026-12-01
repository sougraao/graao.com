import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blank, execute } from '../model.mjs';
import { presetFlows, stepDeadlines } from '../ui/production-data.js';
import { demandMarks, reconcileDemands } from '../production-model.mjs';
import { settle } from '../social-model.mjs';

// Spec 9: a subconta põe os avisos de produção na fila de saída (`workflowOutbox`), um por pessoa.
const bia = { id: 'u1', name: 'Bia', admin: false };
const day = 864e5;
const ahead = days => new Date(Math.floor((Date.now() + days * day) / 60_000) * 60_000).toISOString();
const due = ahead(12);
const Y = new Date().getUTCFullYear() + 1;

function workspace() {
  const s = blank('Cliente');
  s.profile.name = 'Padaria Sol';
  s.productionFlows = presetFlows();
  s.productionTeam = { owner: 'u9', flows: { 'flow-post': { 'post-redacao': 'u1', 'post-design': 'u3', 'post-revisao': 'u3' } } };
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  return s;
}
const run = (s, type, data = {}, id, person = bia) => execute(s, { type, id, data, person }, { workspace: 'ws1' });
const create = (s, data = {}, person) => run(s, 'demand-save', { title: 'Post de Natal', flowId: 'flow-post', due, accountIds: ['a1'], ...data }, undefined, person);
const demand = (s, id) => s.demands.find(row => row.id === id);
const move = (s, id, to, person) => run(s, 'demand-move', { from: demand(s, id).stepId, to }, id, person);
const pushes = s => (s.workflowOutbox || []).filter(item => item.kind === 'production-push');
const ddmm = iso => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });

test('Mover para a etapa da Bia avisa a Bia; quem moveu não recebe', () => {
  const s = workspace();
  const id = create(s, {}, { id: 'u5', name: 'Caio', admin: false });
  // Criar: a vez é do dono (u9), que não criou.
  assert.deepEqual(pushes(s).map(p => p.personId), ['u9']);
  s.workflowOutbox = [];
  move(s, id, 'post-redacao', { id: 'u9', name: 'Dona', admin: false });
  const [push] = pushes(s);
  assert.equal(pushes(s).length, 1);
  const row = demand(s, id), deadline = stepDeadlines(presetFlows()[0], row.due, 'America/Sao_Paulo')['post-redacao'];
  assert.deepEqual(push, { kind: 'production-push', personId: 'u1', title: 'Sua vez: Post de Natal', body: `Padaria Sol · Redação, prazo ${ddmm(deadline)}`,
    url: `/app?workspace=ws1#production/${id}`, tag: `demand-${id}` });
  // A Bia move para o Design (u3): só o u3 é avisado.
  s.workflowOutbox = [];
  move(s, id, 'post-design');
  assert.deepEqual(pushes(s).map(p => p.personId), ['u3']);
  // O u3 move para a etapa dele mesmo: ninguém é avisado.
  s.workflowOutbox = [];
  move(s, id, 'post-redacao', { id: 'u3', name: 'Davi', admin: false });
  move(s, id, 'post-design', { id: 'u3', name: 'Davi', admin: false });
  assert.deepEqual(pushes(s).map(p => p.personId), ['u1']);
});

test('Mesma pessoa da vez antes e depois: nenhum aviso', () => {
  const s = workspace();
  const id = create(s);
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-design' }, id);
  s.workflowOutbox = [];
  move(s, id, 'post-revisao', { id: 'u9', name: 'Dona', admin: false }); // Design e Revisão são do u3
  assert.deepEqual(pushes(s), []);
});

test('Ajuste pedido avisa a pessoa da etapa e o dono, sem repetir', () => {
  const s = workspace();
  const id = create(s);
  const postId = demand(s, id).postId;
  execute(s, { type: 'social-post', id: postId, data: { summary: 'Feliz Natal!', accountIds: ['a1'], media: [{ url: 'https://cdn.example.com/n.png', type: 'image' }], needsApproval: true, scheduleDate: due, mode: 'draft' }, actor: 'Bia' }, { workspace: 'ws1' });
  for (const to of ['post-redacao', 'post-design', 'post-revisao', 'post-aprovacao']) move(s, id, to);
  s.workflowOutbox = [];
  execute(s, { type: 'social-review', id: postId, data: { decision: 'rejected', note: 'Troque a foto' }, actor: 'Cliente' }, { workspace: 'ws1' });
  assert.equal(demand(s, id).stepId, 'post-revisao');
  assert.deepEqual(pushes(s).map(p => p.personId).sort(), ['u3', 'u9']);
  assert.match(pushes(s)[0].title, /Post de Natal/);
  assert.ok(pushes(s).every(p => p.url === `/app?workspace=ws1#production/${id}`));
  // A revisão é do dono: um aviso só.
  const t = workspace();
  t.productionTeam.flows['flow-post']['post-revisao'] = 'u9';
  const other = create(t);
  const otherPost = demand(t, other).postId;
  execute(t, { type: 'social-post', id: otherPost, data: { summary: 'Oi', accountIds: ['a1'], media: [{ url: 'https://cdn.example.com/n.png', type: 'image' }], needsApproval: true, scheduleDate: due, mode: 'draft' }, actor: 'Bia' }, { workspace: 'ws1' });
  for (const to of ['post-redacao', 'post-design', 'post-revisao', 'post-aprovacao']) move(t, other, to);
  t.workflowOutbox = [];
  execute(t, { type: 'social-review', id: otherPost, data: { decision: 'rejected', note: 'Não' }, actor: 'Cliente' }, { workspace: 'ws1' });
  assert.deepEqual(pushes(t).map(p => p.personId), ['u9']);
});

test('Falha de publicação avisa o dono', () => {
  const s = workspace();
  const id = create(s);
  const postId = demand(s, id).postId;
  execute(s, { type: 'social-post', id: postId, data: { summary: 'Feliz Natal!', accountIds: ['a1'], media: [{ url: 'https://cdn.example.com/n.png', type: 'image' }], needsApproval: false, scheduleDate: due, mode: 'draft' }, actor: 'Bia' }, { workspace: 'ws1' });
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-agendado' }, id);
  s.workflowOutbox = [];
  const marks = demandMarks(s);
  settle(s, postId, [{ accountId: 'a1', ok: false, error: 'Facebook: token expirado' }], { uid: randomUUID, now: () => new Date().toISOString() });
  reconcileDemands(s, marks, { actor: 'Publicação', workspace: 'ws1' });
  assert.equal(demand(s, id).postFailed, true);
  const list = pushes(s);
  assert.equal(list.length, 1);
  assert.equal(list[0].personId, 'u9');
  assert.equal(list[0].title, 'Falha ao publicar: Post de Natal');
  assert.match(list[0].body, /Padaria Sol/);
  assert.equal(list[0].url, `/app?workspace=ws1#production/${id}`);
});

test('Planejar o mês: um aviso por pessoa, não um por demanda', () => {
  const s = workspace();
  s.productionTeam.flows['flow-post']['post-pauta'] = 'u4';
  const ids = run(s, 'demand-plan', { month: `${Y}-12`, flowId: 'flow-post', batchId: 'b1', time: '10:00', dates: [`${Y}-12-02`, `${Y}-12-09`, `${Y}-12-16`], accountIds: ['a1'] });
  assert.equal(ids.length, 3);
  const list = pushes(s);
  assert.equal(list.length, 1);
  assert.equal(list[0].personId, 'u4');
  assert.equal(list[0].body, 'Padaria Sol · 3 demandas novas');
  assert.equal(list[0].url, '/app?workspace=ws1#production');
  // Quem planejou e é a pessoa da vez não recebe.
  const t = workspace();
  run(t, 'demand-plan', { month: `${Y}-12`, flowId: 'flow-post', batchId: 'b2', time: '10:00', dates: [`${Y}-12-02`], accountIds: ['a1'] }, undefined, { id: 'u9', name: 'Dona', admin: false });
  assert.deepEqual(pushes(t), []);
});

test('Trocar a pessoa da etapa atual (ou o dono, quando a etapa não tem pessoa) avisa quem recebeu a vez', () => {
  const s = workspace();
  const dona = { id: 'u9', name: 'Dona', admin: true };
  const id = create(s, {}, dona);
  move(s, id, 'post-redacao', dona);
  s.workflowOutbox = [];
  // A Bia (u1) adoeceu: a dona passa a Redação para o Caio (u5).
  run(s, 'demand-save', { people: { ...demand(s, id).people, 'post-redacao': 'u5' } }, id, dona);
  assert.deepEqual(pushes(s).map(p => [p.personId, p.title]), [['u5', 'Sua vez: Post de Natal']]);
  // Mudar só o título não avisa ninguém.
  s.workflowOutbox = [];
  run(s, 'demand-save', { title: 'Post de Natal 2' }, id, dona);
  assert.deepEqual(pushes(s), []);
  // Na Pauta (sem pessoa na etapa) a vez é do dono: trocar o dono avisa o novo dono.
  const other = create(s, {}, dona);
  s.workflowOutbox = [];
  run(s, 'demand-save', { owner: 'u7' }, other, dona);
  assert.deepEqual(pushes(s).map(p => p.personId), ['u7']);
});
