import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { demandMarks, reconcileDemands } from '../production-model.mjs';
import { settle } from '../social-model.mjs';
import { startBilling } from './helpers/abacate.mjs';

// Spec 5.4 e critérios 13.6 e 13.7: a demanda de post e o post do planejador andam juntos.
const bia = { id: 'u1', name: 'Bia', admin: false };
const day = 864e5;
// Agendar valida a data contra o relógio de verdade (social-model.mjs), então as datas são relativas a agora.
const ahead = days => new Date(Math.floor((Date.now() + days * day) / 60_000) * 60_000).toISOString();
const due = ahead(10);
const image = [{ url: 'https://cdn.example.com/natal.png', type: 'image' }];
const account = { id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' };
const stamp = () => new Date().toISOString();

function workspace() {
  const s = blank('Cliente');
  const flows = presetFlows(), post = flows[0];
  // Um fluxo de post sem a etapa "Aprovação do cliente".
  flows.push({ ...structuredClone(post), id: 'flow-direto', name: 'Post direto',
    steps: post.steps.filter(step => step.marker !== 'client_approval').map(step => ({ ...step, id: `direto-${step.id}` })) });
  s.productionFlows = flows;
  s.socialAccounts = [{ ...account }];
  return s;
}
const run = (s, type, data = {}, id, person = bia) => execute(s, { type, id, data, person });
const social = (s, type, data = {}, id, actor = 'Bia') => execute(s, { type, id, data, actor });
const create = (s, data = {}) => run(s, 'demand-save', { title: 'Post de Natal', flowId: 'flow-post', due, ...data });
const demand = (s, id) => s.demands.find(row => row.id === id);
const postOf = (s, id) => s.socialPosts.find(post => post.id === demand(s, id).postId);
const move = (s, id, to, data = {}, person) => run(s, 'demand-move', { from: demand(s, id).stepId, to, ...data }, id, person);
const last = (s, id) => demand(s, id).history.at(-1);
const queued = s => s.productionOutbox.map(item => item.demandId);
const fails = (fn, status, pattern) => assert.throws(fn, error => error.status === status && (!pattern || pattern.test(error.message)));

/** O planejador escreve o post da demanda: texto, imagem e a conta. */
const write = (s, id, extra = {}) => {
  const post = postOf(s, id);
  return social(s, 'social-post', { summary: 'Feliz Natal!', accountIds: ['a1'], media: image, needsApproval: post.needsApproval,
    scheduleDate: post.scheduleDate, mode: 'draft', ...extra }, post.id);
};

/** Uma demanda de post com o post escrito, na última etapa antes das marcas. */
function ready(s, data = {}) {
  const id = create(s, data);
  write(s, id);
  move(s, id, data.flowId === 'flow-direto' ? 'direto-post-revisao' : 'post-revisao');
  return id;
}

/** A publicação de verdade: o `settle` do servidor com a reconciliação em volta (server.mjs). */
function publish(s, id, ok) {
  const marks = demandMarks(s);
  settle(s, postOf(s, id).id, [{ accountId: 'a1', ok, ...(ok ? { url: 'https://facebook.com/p/1' } : { error: 'Facebook: token expirado' }) }], { uid: randomUUID, now: stamp });
  reconcileDemands(s, marks, { now: stamp, actor: 'Publicação' });
}

test('Criar demanda de post cria rascunho ligado', () => {
  const s = workspace();
  const id = create(s);
  const post = postOf(s, id);
  assert.ok(post, 'o post nasce junto com a demanda');
  assert.equal(post.demandId, id);
  assert.deepEqual({ status: post.status, source: post.source, scheduleDate: post.scheduleDate, accountIds: post.accountIds, needsApproval: post.needsApproval, createdBy: post.createdBy },
    { status: 'draft', source: 'demand', scheduleDate: due, accountIds: [], needsApproval: true, createdBy: 'Bia' });
  assert.equal(post.summary, '', 'nasce vazio: o conteúdo mora só no post');
  // Com contas (Planejar o mês manda) e num fluxo sem aprovação do cliente.
  const direct = create(s, { flowId: 'flow-direto', accountIds: ['a1'] });
  assert.deepEqual(postOf(s, direct).accountIds, ['a1']);
  assert.equal(postOf(s, direct).needsApproval, false);
  fails(() => create(s, { accountIds: ['sumiu'] }), 400, /conta/);
  assert.equal(s.demands.length, 2, 'post recusado não deixa demanda');
  assert.equal(s.socialPosts.length, 2, 'nem post');
  // Demanda avulsa não tem post.
  const general = create(s, { flowId: 'flow-general' });
  assert.equal(demand(s, general).postId, '');
  assert.equal(s.socialPosts.length, 2);
  // Mudar o due reagenda o rascunho.
  const later = ahead(12);
  run(s, 'demand-save', { due: later }, id);
  assert.equal(post.scheduleDate, later);
  assert.equal(post.status, 'draft');
  // Trocar para um fluxo de post sem aprovação do cliente (ainda na primeira etapa) acerta o rascunho.
  run(s, 'demand-save', { flowId: 'flow-direto' }, id);
  assert.equal(post.needsApproval, false);
  assert.equal(postOf(s, id), post, 'o mesmo post, ainda ligado');
});

test('Entrar em client_approval põe in_review e aparece em approvalView', () => {
  const s = workspace();
  const id = ready(s);
  const entries = demand(s, id).history.length;
  move(s, id, 'post-aprovacao');
  const post = postOf(s, id);
  // O link do cliente (approvalView, server.mjs) lista os posts `in_review`.
  assert.equal(post.status, 'in_review');
  assert.equal(post.approval, 'pending');
  assert.equal(post.summary, 'Feliz Natal!', 'o conteúdo fica');
  assert.equal(demand(s, id).stepId, 'post-aprovacao');
  assert.equal(demand(s, id).history.length, entries + 1, 'uma entrada só: o post não dispara a reconciliação de volta');
  assert.match(last(s, id).note, /aprovação do cliente/i);
});

test('Post incompleto recusa o movimento com a lista do que falta', () => {
  const s = workspace();
  const id = create(s);
  move(s, id, 'post-revisao');
  assert.equal(demand(s, id).stepId, 'post-revisao', 'antes das marcas o post vazio não atrapalha');
  fails(() => move(s, id, 'post-aprovacao'), 400, /^Escolha ao menos uma conta\.$/);
  assert.equal(demand(s, id).stepId, 'post-revisao');
  assert.equal(postOf(s, id).status, 'draft');
  write(s, id, { summary: '', media: [] });
  fails(() => move(s, id, 'post-aprovacao'), 400, /Facebook: escreva um texto ou adicione mídia\./);
  fails(() => move(s, id, 'post-agendado'), 400, /Facebook: escreva um texto ou adicione mídia\./);
  assert.equal(postOf(s, id).status, 'draft');
  assert.equal(demand(s, id).stepId, 'post-revisao');
  // Data já passada também não vai para o cliente.
  const past = ahead(-1);
  write(s, id, { scheduleDate: past });
  fails(() => move(s, id, 'post-aprovacao'), 400, /data no futuro/);
  assert.deepEqual([postOf(s, id).status, postOf(s, id).approval || ''], ['draft', '']);
});

test('client_approval → scheduled aprova em nome da equipe', () => {
  const s = workspace();
  const id = ready(s);
  move(s, id, 'post-aprovacao');
  move(s, id, 'post-agendado');
  const post = postOf(s, id);
  assert.deepEqual({ status: post.status, approval: post.approval }, { status: 'scheduled', approval: 'approved' });
  assert.match(post.reviewedBy, / \(equipe\)$/);
  assert.equal(post.reviewedBy, 'Bia (equipe)');
  assert.equal(demand(s, id).stepId, 'post-agendado');
  assert.match(last(s, id).note, /equipe/);
});

test('Pular a aprovação registra no histórico', () => {
  const s = workspace();
  const id = ready(s);
  move(s, id, 'post-agendado', { note: 'Cliente aprovou por telefone' });
  const post = postOf(s, id);
  assert.deepEqual({ status: post.status, needsApproval: post.needsApproval, approval: post.approval }, { status: 'scheduled', needsApproval: false, approval: '' });
  assert.equal(demand(s, id).stepId, 'post-agendado');
  assert.match(last(s, id).note, /Cliente aprovou por telefone/);
  assert.match(last(s, id).note, /aprovação do cliente pulada/i);
  // Num fluxo sem a etapa, agenda sem falar em pular.
  const direct = ready(s, { flowId: 'flow-direto' });
  move(s, direct, 'direto-post-agendado');
  assert.equal(postOf(s, direct).status, 'scheduled');
  assert.doesNotMatch(last(s, direct).note, /pulada/);
});

test('Voltar tira do link e da agenda', () => {
  const s = workspace();
  const id = ready(s);
  const post = postOf(s, id);
  move(s, id, 'post-aprovacao');
  move(s, id, 'post-design');
  assert.deepEqual([post.status, post.approval], ['draft', ''], 'saiu do link do cliente');
  move(s, id, 'post-agendado');
  assert.equal(post.status, 'scheduled');
  move(s, id, 'post-revisao');
  assert.deepEqual([post.status, post.approval], ['draft', ''], 'saiu da agenda');
  // Voltar de Agendado para a Aprovação do cliente pede a aprovação de novo, mesmo depois de aprovado.
  move(s, id, 'post-aprovacao');
  move(s, id, 'post-agendado');
  assert.equal(post.approval, 'approved');
  move(s, id, 'post-aprovacao');
  assert.deepEqual([post.status, post.approval], ['in_review', 'pending']);
  move(s, id, 'post-pauta');
  assert.deepEqual([post.status, post.approval], ['draft', '']);
  assert.equal(demand(s, id).stepId, 'post-pauta');
});

test('published na mão e demanda fechada são recusados', () => {
  const s = workspace();
  const id = ready(s);
  fails(() => move(s, id, 'post-publicado'), 400, /publicação/);
  move(s, id, 'post-agendado');
  fails(() => move(s, id, 'post-publicado'), 400, /publicação/);
  assert.equal(demand(s, id).stepId, 'post-agendado');
  publish(s, id, true);
  assert.equal(demand(s, id).stepId, 'post-publicado');
  fails(() => move(s, id, 'post-revisao'), 409, /fechada/);
  fails(() => move(s, id, 'post-agendado'), 409, /fechada/);
  assert.equal(demand(s, id).stepId, 'post-publicado');
  assert.equal(postOf(s, id).status, 'published');
});

test('Post mandado para o cliente ou agendado no planejador leva a demanda junto', () => {
  const s = workspace();
  const id = create(s);
  write(s, id, { mode: 'schedule', needsApproval: true });
  assert.equal(postOf(s, id).status, 'in_review');
  assert.equal(demand(s, id).stepId, 'post-aprovacao');
  assert.equal(last(s, id).by, 'Bia', 'quem fez no planejador');
  // Sem a etapa no fluxo, a demanda fica onde está.
  const direct = create(s, { flowId: 'flow-direto' });
  const entries = demand(s, direct).history.length;
  write(s, direct, { mode: 'schedule', needsApproval: true });
  assert.equal(postOf(s, direct).status, 'in_review');
  assert.equal(demand(s, direct).stepId, 'direto-post-pauta');
  assert.equal(demand(s, direct).history.length, entries);
  // Agendado no planejador.
  const planned = create(s);
  write(s, planned, { mode: 'schedule', needsApproval: false });
  assert.equal(demand(s, planned).stepId, 'post-agendado');
  assert.equal(demand(s, planned).closedAt, '');
});

test('social-review rejeitado devolve para a última doing com comentário do cliente', () => {
  const s = workspace();
  const id = ready(s);
  move(s, id, 'post-aprovacao');
  s.productionOutbox = [];
  social(s, 'social-review', { decision: 'rejected', note: 'Troque a foto, por favor' }, postOf(s, id).id, 'Maria (cliente)');
  const d = demand(s, id);
  assert.equal(postOf(s, id).status, 'draft');
  assert.equal(d.stepId, 'post-revisao', 'a última etapa doing antes das marcas');
  const comment = d.comments.at(-1);
  assert.deepEqual({ by: comment.by, text: comment.text, source: comment.source }, { by: 'Maria (cliente)', text: 'Troque a foto, por favor', source: 'client' });
  assert.ok(comment.id && Number.isFinite(Date.parse(comment.at)));
  const entry = last(s, id);
  assert.deepEqual({ by: entry.by, from: entry.from, to: entry.to }, { by: 'Maria (cliente)', from: 'post-aprovacao', to: 'post-revisao' });
  assert.match(entry.note, /pediu ajuste/);
  assert.deepEqual(queued(s), [id]);
  // Mandar de novo e o cliente aprovar leva a demanda para Agendado.
  move(s, id, 'post-aprovacao');
  social(s, 'social-review', { decision: 'approved' }, postOf(s, id).id, 'Maria (cliente)');
  assert.equal(d.stepId, 'post-agendado');
  assert.equal(last(s, id).by, 'Maria (cliente)');
  assert.equal(d.comments.length, 1, 'aprovar não comenta');
});

test('settle publicado fecha; settle falho marca postFailed; social-retry que publica fecha', () => {
  const s = workspace();
  const published = ready(s);
  move(s, published, 'post-agendado');
  const failing = ready(s);
  move(s, failing, 'post-agendado');
  publish(s, published, true);
  let d = demand(s, published);
  assert.equal(d.stepId, 'post-publicado');
  assert.ok(Number.isFinite(Date.parse(d.closedAt)), 'fechada');
  assert.deepEqual({ by: last(s, published).by, from: last(s, published).from, to: last(s, published).to }, { by: 'Publicação', from: 'post-agendado', to: 'post-publicado' });
  publish(s, failing, false);
  d = demand(s, failing);
  assert.equal(d.stepId, 'post-agendado', 'fica em Agendado');
  assert.equal(d.postFailed, true);
  assert.equal(d.closedAt, '');
  assert.match(last(s, failing).note, /falhou/);
  social(s, 'social-retry', {}, postOf(s, failing).id);
  assert.equal(postOf(s, failing).status, 'scheduled');
  publish(s, failing, true);
  assert.equal(d.stepId, 'post-publicado');
  assert.equal(d.postFailed, false);
  assert.ok(d.closedAt);
});

test('social-reschedule muda o due', () => {
  const s = workspace();
  const id = ready(s);
  move(s, id, 'post-agendado');
  s.productionOutbox = [];
  const later = ahead(20);
  social(s, 'social-reschedule', { scheduleDate: later }, postOf(s, id).id);
  assert.equal(demand(s, id).due, later);
  assert.equal(demand(s, id).stepId, 'post-agendado');
  assert.deepEqual(queued(s), [id]);
  assert.match(last(s, id).note, /data/i);
  // Mudar a data do rascunho no planejador também.
  const draft = create(s), other = ahead(15);
  write(s, draft, { scheduleDate: other });
  assert.equal(demand(s, draft).due, other);
  // E mudar o due pela demanda reagenda o post agendado, que continua agendado.
  const again = ahead(25);
  run(s, 'demand-save', { due: again }, id);
  assert.deepEqual([postOf(s, id).scheduleDate, postOf(s, id).status], [again, 'scheduled']);
  fails(() => run(s, 'demand-save', { due: ahead(-2) }, id), 400, /futuro/);
  assert.equal(demand(s, id).due, again, 'recusado, nada muda');
});

test('social-account-remove e salvar como rascunho devolvem para a produção', () => {
  const s = workspace();
  const id = ready(s);
  move(s, id, 'post-aprovacao');
  social(s, 'social-account-remove', {}, 'a1');
  assert.equal(postOf(s, id).status, 'draft');
  assert.equal(demand(s, id).stepId, 'post-revisao');
  assert.match(last(s, id).note, /desconectada/);
  assert.equal(demand(s, id).comments.length, 0, 'não foi o cliente');
  // Salvar como rascunho no planejador.
  s.socialAccounts.push({ ...account });
  const saved = ready(s);
  move(s, saved, 'post-agendado');
  write(s, saved);
  assert.equal(postOf(s, saved).status, 'draft');
  assert.equal(demand(s, saved).stepId, 'post-revisao');
});

test('Salvar rascunho no editor do planejador mantém a data da demanda', () => {
  // O editor do planejador manda scheduleDate vazio no modo Rascunho (ui/social.js). O post da demanda fica na data
  // dela (spec 5.4: "aparece no calendário do planejador como rascunho, na data certa").
  const s = workspace();
  const id = create(s);
  write(s, id, { scheduleDate: '' });
  assert.equal(postOf(s, id).scheduleDate, due);
  assert.equal(demand(s, id).due, due);
  move(s, id, 'post-revisao');
  move(s, id, 'post-aprovacao');
  assert.equal(postOf(s, id).status, 'in_review');
});

test('social-delete e social-bulk-delete desfazem a ligação; excluir a demanda mantém o post', () => {
  const s = workspace();
  const a = ready(s);
  move(s, a, 'post-agendado');
  social(s, 'social-delete', {}, postOf(s, a).id);
  assert.equal(demand(s, a).postId, '');
  assert.equal(demand(s, a).stepId, 'post-revisao', 'estava numa etapa com marca: volta para a última doing');
  assert.match(last(s, a).note, /excluído/);
  // Antes das marcas, só perde a ligação.
  const b = create(s);
  social(s, 'social-bulk-delete', { ids: [demand(s, b).postId] });
  assert.equal(demand(s, b).postId, '');
  assert.equal(demand(s, b).stepId, 'post-pauta');
  // Publicada e com o post excluído não fica em Publicado sem post.
  const c = ready(s);
  move(s, c, 'post-agendado');
  publish(s, c, true);
  social(s, 'social-delete', {}, postOf(s, c).id);
  assert.deepEqual([demand(s, c).postId, demand(s, c).stepId, demand(s, c).closedAt], ['', 'post-revisao', '']);
  // Duplicar o post não leva a ligação junto.
  const d = create(s);
  const copy = social(s, 'social-duplicate', {}, postOf(s, d).id);
  assert.equal(s.socialPosts.find(post => post.id === copy).demandId, undefined);
  assert.equal(postOf(s, d).demandId, d);
  // Excluir a demanda mantém o post, sem a ligação.
  const kept = demand(s, d).postId;
  run(s, 'demand-delete', {}, d);
  const post = s.socialPosts.find(row => row.id === kept);
  assert.ok(post, 'o post fica');
  assert.equal(post.demandId, undefined);
});

test('recreatePost cria um rascunho novo ligado; com post existente é recusado', () => {
  const s = workspace();
  const id = create(s);
  fails(() => run(s, 'demand-save', { recreatePost: true }, id), 409, /já tem um post/);
  social(s, 'social-delete', {}, postOf(s, id).id);
  fails(() => move(s, id, 'post-aprovacao'), 400, /sem post/);
  s.productionOutbox = [];
  run(s, 'demand-save', { recreatePost: true }, id);
  const post = postOf(s, id);
  assert.ok(post);
  assert.deepEqual({ status: post.status, source: post.source, demandId: post.demandId, scheduleDate: post.scheduleDate, needsApproval: post.needsApproval },
    { status: 'draft', source: 'demand', demandId: id, scheduleDate: due, needsApproval: true });
  assert.match(last(s, id).note, /Post criado de novo/);
  assert.deepEqual(queued(s), [id]);
  fails(() => run(s, 'demand-save', { recreatePost: true }, id), 409, /já tem um post/);
  assert.equal(s.socialPosts.filter(row => row.demandId === id).length, 1);
  const general = create(s, { flowId: 'flow-general' });
  fails(() => run(s, 'demand-save', { recreatePost: true }, general), 400, /post/);
});

test('Recorrência num post com demandId é recusada', () => {
  const s = workspace();
  const id = create(s);
  fails(() => write(s, id, { recurrence: { freq: 'weekly' } }), 400, /^Posts de uma demanda não se repetem\.$/);
  assert.equal(postOf(s, id).recurrence, null);
  write(s, id, { recurrence: null });
  assert.equal(postOf(s, id).summary, 'Feliz Natal!');
  // Um post comum continua podendo repetir.
  const free = social(s, 'social-post', { summary: 'Toda semana', accountIds: ['a1'], mode: 'draft', scheduleDate: due, recurrence: { freq: 'weekly' } });
  assert.equal(s.socialPosts.find(post => post.id === free).recurrence.freq, 'weekly');
});

test('A publicação pelo servidor leva a demanda junto', async t => {
  const b = await startBilling(t);
  await b.state();
  await b.store.change('demo', s => {
    s.productionFlows = presetFlows();
    s.socialAccounts = [{ id: 'ax', provider: 'x', name: 'Perfil', handle: 'perfil', status: 'connected' }];
  });
  const action = body => b.send('/api/action?workspace=demo', body);
  const made = await action({ type: 'demand-save', data: { title: 'Post', flowId: 'flow-post', due, accountIds: ['ax'] } });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const demandId = made.body.id, postId = made.body.state.demands.find(row => row.id === demandId).postId;
  assert.ok(postId);
  const wrote = await action({ type: 'social-post', id: postId, data: { summary: 'Oi', accountIds: ['ax'], mode: 'draft', scheduleDate: due } });
  assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
  const moved = await action({ type: 'demand-move', id: demandId, data: { from: 'post-pauta', to: 'post-agendado' } });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  // Na hora de publicar a conta sumiu do post: a publicação falha sem tocar a rede.
  await b.store.change('demo', s => {
    const post = s.socialPosts.find(row => row.id === postId);
    Object.assign(post, { scheduleDate: new Date(Date.now() - 60_000).toISOString(), accountIds: ['sumiu'] });
  });
  const ran = await b.send('/api/social/run?workspace=demo', {});
  assert.equal(ran.status, 200, JSON.stringify(ran.body));
  assert.equal(ran.body.state.socialPosts.find(row => row.id === postId).status, 'failed');
  const row = ran.body.state.demands.find(item => item.id === demandId);
  assert.equal(row.postFailed, true);
  assert.equal(row.stepId, 'post-agendado');
  assert.equal(row.history.at(-1).by, 'Publicação');
});
