import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { presetFlows, planPreview } from '../ui/production-data.js';
import { zonedIso } from '../ui/social-data.js';

// Planejar o mês (spec 8 e critério 13.8).
const bia = { id: 'u1', name: 'Bia', admin: false };
// O mês planejado é sempre dezembro do ano que vem: fica no futuro em qualquer dia em que o teste rodar.
const Y = new Date().getUTCFullYear() + 1;
const month = `${Y}-12`;
const day = d => `${month}-${String(d).padStart(2, '0')}`;

function workspace() {
  const s = blank('Cliente');
  s.productionFlows = presetFlows();
  s.productionTeam = { owner: 'u9', flows: { 'flow-post': { 'post-redacao': 'u2', 'post-design': 'u3' } } };
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  return s;
}
const plan = (s, data = {}, person = bia) => execute(s, { type: 'demand-plan', data: { month, flowId: 'flow-post', batchId: 'lote-1', time: '10:00', dates: [day(2), day(9)], accountIds: ['a1'], ...data }, person });
const demand = (s, id) => s.demands.find(row => row.id === id);
const fails = (fn, pattern) => assert.throws(fn, error => error.status === 400 && pattern.test(error.message));

test('Cria uma demanda por data, com equipe padrão e post em rascunho', () => {
  const s = workspace();
  const ids = plan(s);
  assert.equal(ids.length, 2);
  const zone = s.profile.timezone;
  assert.deepEqual(ids.map(id => demand(s, id).due), [zonedIso({ y: Y, m: 12, d: 2, h: 10, mi: 0 }, zone), zonedIso({ y: Y, m: 12, d: 9, h: 10, mi: 0 }, zone)]);
  assert.deepEqual(ids.map(id => demand(s, id).title), ['Post 1 · 02/12', 'Post 2 · 09/12']);
  for (const id of ids) {
    const row = demand(s, id);
    assert.equal(row.stepId, 'post-pauta', 'nasce na primeira etapa');
    assert.equal(row.batchId, 'lote-1');
    assert.equal(row.owner, 'u9', 'dono da equipe padrão');
    assert.deepEqual(row.people, { 'post-redacao': 'u2', 'post-design': 'u3' });
    const post = s.socialPosts.find(p => p.id === row.postId);
    assert.equal(post.status, 'draft');
    assert.equal(post.demandId, id);
    assert.equal(post.scheduleDate, row.due);
    assert.deepEqual(post.accountIds, ['a1'], 'nas redes escolhidas');
  }
});

test('Títulos da prévia e título base', () => {
  const s = workspace();
  const ids = plan(s, { titles: ['Natal', ''], titleBase: 'Conteúdo {n} ({dd/mm})' });
  assert.deepEqual(ids.map(id => demand(s, id).title), ['Natal', 'Conteúdo 2 (09/12)']);
});

test('Mesmo batchId duas vezes cria uma vez só e devolve os mesmos ids', () => {
  const s = workspace();
  const first = plan(s);
  const again = plan(s, { dates: [day(2), day(9), day(16)] });
  assert.deepEqual(again, first);
  assert.equal(s.demands.length, 2);
  assert.equal(s.socialPosts.length, 2);
});

test('Outra aba (outro batchId) com as mesmas datas pede confirmação antes de criar em dobro', () => {
  const s = workspace();
  plan(s);
  // Cada aba gera o seu batchId: o segundo lote cai nas mesmas datas e no mesmo horário.
  assert.throws(() => plan(s, { batchId: 'lote-2' }), error => error.status === 409 && error.code === 'PLAN_REPEATED' && /2 destas datas/.test(error.message));
  assert.equal(s.demands.length, 2, 'nada criado pela metade');
  assert.equal(s.socialPosts.length, 2);
  // Datas que não batem com nenhum lote anterior passam direto.
  assert.equal(plan(s, { batchId: 'lote-3', dates: [day(16)] }).length, 1);
  // Outro horário no mesmo dia também não é repetição.
  assert.equal(plan(s, { batchId: 'lote-4', time: '15:00' }).length, 2);
  // Confirmado na tela, cria.
  assert.equal(plan(s, { batchId: 'lote-2', confirm: true }).length, 2);
  assert.equal(s.demands.length, 7);
  // O mesmo lote repetido continua sem criar nada, com ou sem confirmação.
  assert.equal(plan(s, { batchId: 'lote-2' }).length, 2);
  assert.equal(s.demands.length, 7);
});

test('Datas no passado ficam de fora; mais de 62 é recusado', () => {
  const s = workspace();
  // Na prévia, com o "agora" fixado em 10/12, a data 05/12 fica de fora e é contada.
  const preview = planPreview(s, { month, flowId: 'flow-post', time: '10:00', dates: [day(5), day(12), day(20)] }, Date.parse(`${Y}-12-10T12:00:00.000Z`));
  assert.deepEqual(preview.items.map(item => item.date), [day(12), day(20)]);
  assert.equal(preview.skippedPast, 1);
  // Pelo comando: um mês inteiro no passado não cria nada.
  fails(() => plan(s, { month: `${Y - 2}-12`, dates: [`${Y - 2}-12-02`] }), /já passaram/);
  assert.equal(s.demands.length, 0);
  // Duas por dia em todos os dias do mês dão 62; uma a mais é recusada, sem criar nada pela metade.
  const many = Array.from({ length: 63 }, (_, i) => day(1 + (i % 31)));
  fails(() => plan(s, { dates: many }), /62/);
  assert.equal(s.demands.length, 0);
  assert.equal(s.socialPosts.length, 0);
  assert.equal(plan(s, { dates: many.slice(0, 62) }).length, 62);
});

test('Datas fora do mês, fluxo arquivado e sem batchId são recusados', () => {
  const s = workspace();
  fails(() => plan(s, { dates: [`${Y}-11-30`] }), /mês/);
  fails(() => plan(s, { batchId: '' }), /lote|batch/i);
  fails(() => plan(s, { dates: [], weekdays: [] }), /dias/);
  fails(() => plan(s, { time: '25:00' }), /horário/);
  s.productionFlows[0].archived = true;
  fails(() => plan(s), /arquivado/);
});

test('weekdays [2,4] em dez/2026 gera 10 datas', () => {
  const s = workspace();
  const preview = planPreview(s, { month: '2026-12', flowId: 'flow-post', time: '10:00', weekdays: [2, 4] }, Date.parse('2026-11-20T12:00:00.000Z'));
  assert.deepEqual(preview.items.map(item => item.date.slice(8)), ['01', '03', '08', '10', '15', '17', '22', '24', '29', '31']);
  assert.equal(preview.skippedPast, 0);
  assert.deepEqual(preview.items[0].people, { 'post-redacao': 'u2', 'post-design': 'u3' });
  assert.equal(preview.items[0].title, 'Post 1 · 01/12');
});

test('Subconta sem redes: cria rascunhos; mover para aprovação recusa com "Escolha ao menos uma conta."', () => {
  const s = workspace();
  s.socialAccounts = [];
  const ids = plan(s, { accountIds: [] });
  assert.equal(ids.length, 2);
  const id = ids[0];
  const post = s.socialPosts.find(p => p.id === demand(s, id).postId);
  assert.equal(post.status, 'draft');
  assert.deepEqual(post.accountIds, []);
  execute(s, { type: 'social-post', id: post.id, data: { summary: 'Feliz Natal!', media: [{ url: 'https://cdn.example.com/n.png', type: 'image' }], accountIds: [], scheduleDate: post.scheduleDate, needsApproval: true, mode: 'draft' }, actor: 'Bia' });
  for (const to of ['post-redacao', 'post-design', 'post-revisao']) execute(s, { type: 'demand-move', id, data: { from: demand(s, id).stepId, to }, person: bia });
  assert.throws(() => execute(s, { type: 'demand-move', id, data: { from: 'post-revisao', to: 'post-aprovacao' }, person: bia }), /Escolha ao menos uma conta\./);
  assert.equal(demand(s, id).stepId, 'post-revisao');
});

test('planPreview conta as demandas do cliente que já existem no mês', () => {
  const s = workspace();
  plan(s);
  execute(s, { type: 'demand-save', data: { title: 'Logo', flowId: 'flow-general', due: `${Y}-12-20T15:00:00.000Z` }, person: bia });
  execute(s, { type: 'demand-save', data: { title: 'Fora', flowId: 'flow-general', due: `${Y + 1}-01-20T15:00:00.000Z` }, person: bia });
  const preview = planPreview(s, { month, flowId: 'flow-post', time: '10:00', weekdays: [1] }, Date.parse(`${Y}-11-01T12:00:00.000Z`));
  assert.equal(preview.existingInMonth, 3);
});
