import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { clientView, createApprovalLink, findApprovalLink, publicLinks, revokeApprovalLink, linkReach } from '../approval-model.mjs';
import { requireWorkspaceCommand } from '../authorization.mjs';

// Spec docs/superpowers/specs/2026-12-16-aprovacao-cliente-design.md (Fase 2a).
const bia = { id: 'u1', name: 'Bia', admin: true };
const day = 864e5;
const ahead = days => new Date(Math.floor((Date.now() + days * day) / 60_000) * 60_000).toISOString();
const monthOf = iso => iso.slice(0, 7);
const image = [{ url: 'https://cdn.example.com/arte.png', type: 'image' }];
const TOKEN = 'a'.repeat(64);

function workspace() {
  const s = blank('Padaria Sol');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  s.profile.timezone = 'UTC';
  return s;
}
const run = (s, type, data = {}, id, person = bia) => execute(s, { type, id, data, person });
const social = (s, type, data = {}, id) => execute(s, { type, id, data, actor: 'Bia' });
const demand = (s, id) => s.demands.find(row => row.id === id);
const postOf = (s, id) => s.socialPosts.find(post => post.id === demand(s, id).postId);
const move = (s, id, to) => run(s, 'demand-move', { from: demand(s, id).stepId, to }, id);
const decide = (s, data) => execute(s, { type: 'client-approval-decide', data });

/** Demanda de post escrita e mandada para a aprovação do cliente. */
function inReview(s, { days = 10, title = 'Post de Natal' } = {}) {
  const due = ahead(days);
  const id = run(s, 'demand-save', { title, flowId: 'flow-post', due });
  social(s, 'social-post', { summary: 'Feliz Natal!', accountIds: ['a1'], media: image, needsApproval: true, scheduleDate: due, mode: 'draft' }, postOf(s, id).id);
  move(s, id, 'post-revisao');
  move(s, id, 'post-aprovacao');
  assert.equal(postOf(s, id).status, 'in_review');
  return id;
}
function generalInApproval(s) {
  const id = run(s, 'demand-save', { title: 'Logo nova', flowId: 'flow-general', due: ahead(5), files: [{ url: 'https://cdn.example.com/logo.png', type: 'image', name: 'logo' }] });
  move(s, id, 'gen-revisao');
  move(s, id, 'gen-aprovacao');
  return id;
}
const keyOfPost = (s, id) => `p:${postOf(s, id).id}`;
const fails = (fn, status, pattern) => assert.throws(fn, error => error.status === status && (!pattern || pattern.test(error.message)));
function link(s, input) {
  const row = {};
  const made = createApprovalLink(row, s, { lang: 'pt', days: 30, createdBy: 'u1', ...input }, { now: Date.now(), token: TOKEN, id: 'al_test' });
  return { row, made, link: findApprovalLink(row, made.id, TOKEN, Date.now()) };
}

test('Link: só o hash fica guardado, e o segredo errado, desativado ou expirado não abre', () => {
  const s = workspace(), id = inReview(s);
  const { row, made } = link(s, { scope: 'item', demandId: id });
  assert.equal(made.hash, undefined, 'o link devolvido à equipe não traz o hash');
  assert.ok(!JSON.stringify(row).includes(TOKEN), 'o segredo não é guardado');
  assert.equal(publicLinks(row, Date.now())[0].hash, undefined);
  fails(() => findApprovalLink(row, made.id, 'b'.repeat(64), Date.now()), 404);
  fails(() => findApprovalLink(row, 'al_outro', TOKEN, Date.now()), 404);
  fails(() => findApprovalLink(row, made.id, TOKEN, Date.now() + 31 * day), 404);
  revokeApprovalLink(row, made.id, new Date().toISOString());
  fails(() => findApprovalLink(row, made.id, TOKEN, Date.now()), 404);
});

test('Link: escopo e validade conferidos ao gerar', () => {
  const s = workspace();
  fails(() => createApprovalLink({}, s, { scope: 'tudo' }, { now: Date.now(), token: TOKEN, id: 'x' }), 400);
  fails(() => createApprovalLink({}, s, { scope: 'feed', month: '2026-13' }, { now: Date.now(), token: TOKEN, id: 'x' }), 400);
  fails(() => createApprovalLink({}, s, { scope: 'item', demandId: 'nada' }, { now: Date.now(), token: TOKEN, id: 'x' }), 404);
  fails(() => createApprovalLink({}, s, { scope: 'feed', month: '2026-12', days: 500 }, { now: Date.now(), token: TOKEN, id: 'x' }), 400);
});

test('Link do mês: mostra o mês e esconde rascunho do planejador e outro mês', () => {
  const s = workspace();
  const id = inReview(s, { days: 3 });
  const month = monthOf(demand(s, id).due);
  social(s, 'social-post', { summary: 'Rascunho solto', accountIds: ['a1'], scheduleDate: demand(s, id).due, mode: 'draft' });
  const other = run(s, 'demand-save', { title: 'Outro mês', flowId: 'flow-post', due: ahead(70) });
  const view = clientView(s, link(s, { scope: 'feed', month }).link, { now: Date.now() });
  const titles = view.items.map(item => item.title);
  assert.ok(titles.includes('Post de Natal'));
  assert.ok(!titles.includes('Rascunho solto'), 'rascunho do planejador sem demanda nunca aparece');
  assert.ok(!titles.includes(demand(s, other).title) || monthOf(demand(s, other).due) === month);
  assert.equal(view.items.find(item => item.title === 'Post de Natal').status, 'waiting');
});

test('Visão do cliente: lista fechada, sem briefing, comentários da equipe, histórico ou pessoas', () => {
  const s = workspace(), id = inReview(s);
  run(s, 'demand-save', { briefing: 'NOTA INTERNA secreta' }, id);
  run(s, 'demand-comment', { text: 'COMENTARIO DA EQUIPE' }, id);
  const { link: l } = link(s, { scope: 'item', demandId: id });
  const text = JSON.stringify(clientView(s, l, { now: Date.now() }));
  for (const secret of ['NOTA INTERNA', 'COMENTARIO DA EQUIPE', '"u1"', 'history', 'people', 'owner']) assert.ok(!text.includes(secret), secret);
  run(s, 'approval-settings-save', { showBriefing: true });
  assert.ok(JSON.stringify(clientView(s, l, { now: Date.now() })).includes('NOTA INTERNA'), 'com a opção ligada o briefing aparece');
});

test('Visão do cliente: perfil do Instagram dos posts, só nome, @ e foto', () => {
  const s = workspace();
  const id = inReview(s);
  const feed = () => clientView(s, link(s, { scope: 'feed', month: monthOf(demand(s, id).due) }).link);
  assert.deepEqual(feed().profile, { name: 'Padaria Sol', handle: '', avatar: '' }, 'sem Instagram, o nome da subconta e a inicial');
  s.socialAccounts.push(
    { id: 'ig1', provider: 'instagram', externalId: 'EXT-1', name: 'Outra', handle: '@outra', avatar: 'https://cdn.example.com/outra.jpg', status: 'connected' },
    { id: 'ig2', provider: 'instagram', externalId: 'EXT-2', name: 'Padaria Sol', handle: '@padariasol', avatar: 'javascript:alert(1)', status: 'connected' });
  assert.deepEqual(feed().profile, { name: 'Outra', handle: '@outra', avatar: 'https://cdn.example.com/outra.jpg' }, 'sem conta nos posts, o primeiro Instagram');
  postOf(s, id).accountIds = ['a1', 'ig2'];
  const view = feed();
  assert.deepEqual(view.profile, { name: 'Padaria Sol', handle: '@padariasol', avatar: '' }, 'a conta dos posts vence a primeira; foto sem https não sai');
  assert.ok(!JSON.stringify(view).includes('EXT-'), 'o id externo da conta não sai');
});

test('Aprovar pelo link de item agenda o post e leva a demanda para Agendado', () => {
  const s = workspace(), id = inReview(s), { link: l } = link(s, { scope: 'item', demandId: id });
  decide(s, { link: l, key: keyOfPost(s, id), round: 1, decision: 'approved', name: 'Ana' });
  assert.equal(postOf(s, id).status, 'scheduled');
  assert.equal(demand(s, id).stepId, 'post-agendado');
  assert.match(postOf(s, id).reviewedBy, /Ana \(cliente\)/);
});

test('Link de item não decide outro item', () => {
  const s = workspace(), id = inReview(s), other = inReview(s, { title: 'Outro post' });
  const { link: l } = link(s, { scope: 'item', demandId: id });
  fails(() => decide(s, { link: l, key: keyOfPost(s, other), round: 1, decision: 'approved', name: 'Ana' }), 404);
  assert.equal(postOf(s, other).status, 'in_review');
});

test('Pedido de ajuste volta para a produção, com o tipo no comentário do cliente e aviso', () => {
  const s = workspace(), id = inReview(s), { link: l } = link(s, { scope: 'item', demandId: id });
  s.workflowOutbox = [];
  fails(() => decide(s, { link: l, key: keyOfPost(s, id), round: 1, decision: 'changes', kind: 'design', name: 'Ana' }), 400, /conte/i);
  decide(s, { link: l, key: keyOfPost(s, id), round: 1, decision: 'changes', kind: 'design', note: 'Troque a cor do fundo', name: 'Ana' });
  assert.equal(postOf(s, id).status, 'draft');
  assert.equal(demand(s, id).stepId, 'post-revisao');
  const comment = demand(s, id).comments.at(-1);
  assert.equal(comment.source, 'client');
  assert.match(comment.text, /Design: Troque a cor do fundo/);
  assert.ok(s.workflowOutbox.some(item => item.kind === 'production-push' && /Ajuste pedido/.test(item.title)));
  assert.equal(postOf(s, id).clientApproval.round, 2, 'o ajuste fecha a rodada');
});

test('Rodada velha é recusada com 409', () => {
  const s = workspace(), id = inReview(s), { link: l } = link(s, { scope: 'item', demandId: id });
  decide(s, { link: l, key: keyOfPost(s, id), round: 1, decision: 'changes', kind: 'content', note: 'Mude o texto', name: 'Ana' });
  move(s, id, 'post-aprovacao');
  fails(() => decide(s, { link: l, key: keyOfPost(s, id), round: 1, decision: 'approved', name: 'Ana' }), 409);
  decide(s, { link: l, key: keyOfPost(s, id), round: 2, decision: 'approved', name: 'Ana' });
  assert.equal(postOf(s, id).status, 'scheduled');
});

test('Três aprovadores: duas aprovações não agendam, a terceira agenda; nome fora da lista é recusado', () => {
  const s = workspace();
  run(s, 'approval-settings-save', { approvers: ['Ana', 'Beto', 'Caio'] });
  const id = inReview(s), { link: l } = link(s, { scope: 'feed', month: monthOf(demand(s, id).due) });
  const key = keyOfPost(s, id);
  fails(() => decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Zé' }), 400);
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Ana' });
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Ana' });
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'beto' });
  assert.equal(postOf(s, id).status, 'in_review');
  const item = clientView(s, l, { now: Date.now() }).items.find(row => row.key === key);
  assert.deepEqual(item.waitingFor, ['Caio']);
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Caio' });
  assert.equal(postOf(s, id).status, 'scheduled');
});

test('Depois de um ajuste, só quem pediu aprova de novo (resetOnChange desligado)', () => {
  const s = workspace();
  run(s, 'approval-settings-save', { approvers: ['Ana', 'Beto'] });
  const id = inReview(s), { link: l } = link(s, { scope: 'item', demandId: id }), key = keyOfPost(s, id);
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Ana' });
  decide(s, { link: l, key, round: 1, decision: 'changes', kind: 'schedule', note: 'Mude para sexta', name: 'Beto' });
  move(s, id, 'post-aprovacao');
  decide(s, { link: l, key, round: 2, decision: 'approved', name: 'Beto' });
  assert.equal(postOf(s, id).status, 'scheduled');
});

test('Aprovado que volta para a aprovação abre rodada nova e todos aprovam de novo', () => {
  const s = workspace();
  run(s, 'approval-settings-save', { approvers: ['Ana', 'Beto'] });
  const id = inReview(s), { link: l } = link(s, { scope: 'item', demandId: id }), key = keyOfPost(s, id);
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Ana' });
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Beto' });
  assert.equal(postOf(s, id).status, 'scheduled');
  move(s, id, 'post-revisao');
  move(s, id, 'post-aprovacao');
  const item = clientView(s, l, { now: Date.now() }).items[0];
  assert.deepEqual([item.status, item.round, item.waitingFor], ['waiting', 2, ['Ana', 'Beto']]);
  decide(s, { link: l, key, round: 2, decision: 'approved', name: 'Ana' });
  assert.equal(postOf(s, id).status, 'in_review', 'a aprovação antiga de Beto não vale para o conteúdo novo');
  decide(s, { link: l, key, round: 2, decision: 'approved', name: 'Beto' });
  assert.equal(postOf(s, id).status, 'scheduled');
});

test('Com resetOnChange, todos aprovam de novo depois do ajuste', () => {
  const s = workspace();
  run(s, 'approval-settings-save', { approvers: ['Ana', 'Beto'], resetOnChange: true });
  const id = inReview(s), { link: l } = link(s, { scope: 'item', demandId: id }), key = keyOfPost(s, id);
  decide(s, { link: l, key, round: 1, decision: 'approved', name: 'Ana' });
  decide(s, { link: l, key, round: 1, decision: 'changes', kind: 'content', note: 'Outro texto', name: 'Beto' });
  move(s, id, 'post-aprovacao');
  decide(s, { link: l, key, round: 2, decision: 'approved', name: 'Beto' });
  assert.equal(postOf(s, id).status, 'in_review');
  decide(s, { link: l, key, round: 2, decision: 'approved', name: 'Ana' });
  assert.equal(postOf(s, id).status, 'scheduled');
});

test('Aprovado depois do horário: não publica e avisa', () => {
  const s = workspace(), id = inReview(s), { link: l } = link(s, { scope: 'item', demandId: id });
  postOf(s, id).scheduleDate = new Date(Date.now() - day).toISOString();
  s.workflowOutbox = [];
  decide(s, { link: l, key: keyOfPost(s, id), round: 1, decision: 'approved', name: 'Ana' });
  assert.equal(postOf(s, id).status, 'in_review', 'não vira agendado, então nada sai sozinho');
  assert.equal(postOf(s, id).clientApproval.late, true);
  assert.ok(s.workflowOutbox.some(item => /depois do horário/.test(item.title)));
  assert.equal(clientView(s, l, { now: Date.now() }).items[0].status, 'approved');
});

test('Demanda geral: aprovada avança; com ajuste volta para a produção', () => {
  const s = workspace();
  const a = generalInApproval(s), b = generalInApproval(s);
  const { link: la } = link(s, { scope: 'item', demandId: a });
  const view = clientView(s, la, { now: Date.now() });
  assert.equal(view.items[0].kind, 'general');
  assert.equal(view.items[0].media.length, 1);
  decide(s, { link: la, key: `d:${a}`, round: 1, decision: 'approved', name: 'Ana' });
  assert.equal(demand(s, a).stepId, 'gen-entregue');
  assert.ok(demand(s, a).closedAt, 'a etapa Pronto fecha a demanda avulsa');
  const { link: lb } = link(s, { scope: 'item', demandId: b });
  decide(s, { link: lb, key: `d:${b}`, round: 1, decision: 'changes', kind: 'design', note: 'Logo maior', name: 'Ana' });
  assert.equal(demand(s, b).stepId, 'gen-revisao');
  assert.match(demand(s, b).comments.at(-1).text, /Design: Logo maior/);
});

test('Item fora da aprovação não recebe decisão', () => {
  const s = workspace();
  const id = run(s, 'demand-save', { title: 'Em produção', flowId: 'flow-general', due: ahead(5) });
  const { link: l } = link(s, { scope: 'item', demandId: id });
  assert.equal(clientView(s, l, { now: Date.now() }).items[0].status, 'production');
  fails(() => decide(s, { link: l, key: `d:${id}`, round: 1, decision: 'approved', name: 'Ana' }), 409);
});

test('Temas: aprovar o tema não aprova o post; ajuste vira comentário do cliente', () => {
  const s = workspace();
  run(s, 'approval-settings-save', { themes: true, themesNote: 'Confira os temas de dezembro' });
  const due = ahead(4);
  const id = run(s, 'demand-save', { title: 'Promo de verão', flowId: 'flow-post', due });
  const { link: l } = link(s, { scope: 'themes', month: monthOf(due) });
  const view = clientView(s, l, { now: Date.now() });
  assert.equal(view.themesNote, 'Confira os temas de dezembro');
  assert.ok(view.themes.some(theme => theme.key === `d:${id}`));
  execute(s, { type: 'client-theme-decide', data: { link: l, key: `d:${id}`, decision: 'changes', note: 'Prefiro falar do Natal', name: 'Ana' } });
  assert.equal(demand(s, id).themeApproval.status, 'changes');
  assert.equal(demand(s, id).comments.at(-1).source, 'client');
  assert.equal(postOf(s, id).status, 'draft');
});

test('Enviado ao cliente marca as demandas na aprovação ao alcance do link', () => {
  const s = workspace(), id = inReview(s), other = generalInApproval(s);
  const { link: l } = link(s, { scope: 'item', demandId: id });
  execute(s, { type: 'approval-sent', data: { link: l } });
  assert.ok(demand(s, id).sentToClientAt);
  assert.ok(!demand(s, other).sentToClientAt);
  assert.deepEqual(linkReach(s, l), [id]);
});

test('Configurações: de 2 a 8 aprovadores, nomes distintos', () => {
  const s = workspace();
  fails(() => run(s, 'approval-settings-save', { approvers: ['Só Ana'] }), 400);
  fails(() => run(s, 'approval-settings-save', { approvers: ['Ana', 'ana'] }), 400);
  fails(() => run(s, 'approval-settings-save', { approvers: 'abcdefghi'.split('') }), 400);
  fails(() => run(s, 'approval-settings-save', { approvers: [] }, undefined, { ...bia, admin: false }), 403);
  run(s, 'approval-settings-save', { approvers: [] });
  assert.deepEqual(s.approvalSettings.approvers, []);
});

test('Só o servidor manda decisões do cliente: /api/action não conhece os comandos', () => {
  const team = { production: true, modules: null };
  for (const type of ['client-approval-decide', 'client-theme-decide', 'approval-sent']) {
    assert.throws(() => requireWorkspaceCommand(team, { type }), error => error.status === 400, type);
  }
  requireWorkspaceCommand(team, { type: 'approval-settings-save' });
  assert.throws(() => requireWorkspaceCommand({ production: false, modules: null }, { type: 'approval-settings-save' }), error => error.status === 403);
});
