import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute, hydrateWorkspace } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { enqueueDemand, productionCollections, productionDefaults, retainDemands } from '../production-model.mjs';
import { startBilling } from './helpers/abacate.mjs';

const bia = { id: 'u1', name: 'Bia', admin: false };
const due = '2026-12-15T13:00:00.000Z';
const day = 864e5;
const conflict = /^Esta demanda já mudou de etapa\. Atualize a tela\.$/;

function workspace() {
  const s = blank('Cliente');
  s.productionFlows = presetFlows();
  return s;
}
const run = (s, type, data = {}, id, person = bia) => execute(s, { type, id, data, person });
const create = (s, data = {}, person = bia) => run(s, 'demand-save', { title: 'Post', flowId: 'flow-general', due, ...data }, undefined, person);
const demand = (s, id) => s.demands.find(row => row.id === id);
const fails = (fn, status, pattern) => assert.throws(fn, error => error.status === status && (!pattern || pattern.test(error.message)));
const queued = s => s.productionOutbox.map(item => item.demandId);

let seq = 0;
const stored = (extra = {}) => ({ id: `d${++seq}`, code: `D-${seq}`, title: 'Antiga', flowId: 'flow-general', stepId: 'gen-producao', owner: 'u1', people: {}, due,
  briefing: '', files: [], postId: '', postFailed: false, comments: [], history: [], batchId: '', created: due, updated: due, createdBy: 'u1', closedAt: '', ...extra });
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));

test('Estado novo e antigo têm as demandas e os campos da produção', () => {
  assert.deepEqual(productionCollections, ['demands']);
  assert.deepEqual(productionDefaults(), { productionFlows: [], productionFlowsVersion: '', productionTeam: { owner: '', flows: {} }, productionOutbox: [], demandSeq: 0 });
  const fresh = blank('Cliente');
  assert.deepEqual(fresh.demands, []);
  assert.deepEqual(fresh.productionTeam, { owner: '', flows: {} });
  assert.equal(fresh.demandSeq, 0);
  const old = blank('Antigo');
  for (const key of ['demands', ...Object.keys(productionDefaults())]) delete old[key];
  const hydrated = hydrateWorkspace(old);
  assert.deepEqual(hydrated.demands, []);
  assert.deepEqual(hydrated.productionOutbox, []);
  assert.deepEqual(hydrated.productionFlows, []);
  assert.equal(hydrated.productionFlowsVersion, '');
  assert.equal(hydrated.demandSeq, 0);
});

test('Cria com código sequencial e equipe padrão', () => {
  const s = workspace();
  s.productionTeam = { owner: 'u9', flows: { 'flow-post': { 'post-redacao': 'u2', 'post-design': 'u3' } } };
  const a = create(s, { title: '  Post de Natal  ', flowId: 'flow-post', briefing: 'Foto da equipe' });
  const b = create(s, { title: 'Post de Ano-Novo', flowId: 'flow-post' });
  const first = demand(s, a);
  assert.equal(first.code, 'D-0001');
  assert.equal(demand(s, b).code, 'D-0002');
  assert.equal(s.demandSeq, 2);
  assert.equal(first.title, 'Post de Natal');
  assert.equal(first.stepId, 'post-pauta', 'nasce na primeira etapa');
  assert.deepEqual(first.people, s.productionTeam.flows['flow-post']);
  assert.notEqual(first.people, s.productionTeam.flows['flow-post'], 'uma cópia: mudar a equipe não mexe na demanda');
  assert.equal(first.owner, 'u9', 'o dono vem da equipe');
  assert.equal(first.createdBy, 'u1');
  assert.equal(first.due, due);
  assert.equal(first.briefing, 'Foto da equipe');
  assert.deepEqual([first.postFailed, first.batchId, first.closedAt, first.comments, first.files], [false, '', '', [], []]);
  assert.ok(s.socialPosts.some(post => post.id === first.postId && post.demandId === a), 'fluxo de post: nasce com o rascunho ligado (Tarefa 5)');
  assert.ok(first.created && first.updated);
  assert.deepEqual(first.history.map(({ by, from, to, note }) => ({ by, from, to, note })), [{ by: 'u1', from: '', to: 'post-pauta', note: 'Demanda criada' }]);
  assert.deepEqual(queued(s), [a, b], 'um item por demanda');
  enqueueDemand(s, a, '2027-01-01T00:00:00.000Z');
  assert.deepEqual(queued(s), [a, b], 'entrar de novo só atualiza o at');
  assert.equal(s.productionOutbox[0].at, '2027-01-01T00:00:00.000Z');
});

test('Sem dono na equipe, o dono é quem criou', () => {
  const s = workspace();
  const id = create(s);
  assert.equal(demand(s, id).owner, 'u1');
  assert.deepEqual(demand(s, id).people, {});
  const chosen = create(s, { owner: 'u7', people: { 'gen-producao': 'u2', 'nao-existe': 'u3', 'gen-revisao': 5, 'gen-aprovacao': '' } });
  assert.equal(demand(s, chosen).owner, 'u7', 'o dono escolhido na tela vale mais');
  assert.deepEqual(demand(s, chosen).people, { 'gen-producao': 'u2' }, 'só etapas do fluxo e textos');
  fails(() => create(s, { title: '   ' }), 400, /título/i);
  fails(() => create(s, { due: '' }), 400, /prazo/i);
  fails(() => create(s, { due: 'amanhã' }), 400, /prazo/i);
  fails(() => create(s, { flowId: 'nao-existe' }), 400, /fluxo/i);
  const long = demand(s, create(s, { title: 'x'.repeat(500), briefing: 'b'.repeat(6000) }));
  assert.deepEqual([long.title.length, long.briefing.length], [200, 5000]);
  fails(() => execute(s, { type: 'demand-save', data: { title: 'Sem pessoa', flowId: 'flow-general', due } }), 400);
});

test('Prazo só em data e hora ISO, com Z ou fuso', () => {
  const s = workspace();
  // O Date.parse do V8 aceitaria todos estes ('1' vira 2001-01-01; os sem fuso caem na hora local do servidor).
  for (const value of ['1', 'amanhã 2026', '2026-12-15', '2026-12-15T10:00', '2026-12-15 10:00Z', '2026-02-30T10:00Z', '2026-12-15T24:00Z', '2026-13-01T10:00Z']) {
    fails(() => create(s, { due: value }), 400, /prazo/i);
  }
  assert.equal(s.demands.length, 0);
  assert.equal(demand(s, create(s, { due: '2026-12-15T10:00-03:00' })).due, '2026-12-15T13:00:00.000Z', 'com fuso, guardado em UTC');
  assert.equal(demand(s, create(s, { due: '2026-12-15T13:00Z' })).due, '2026-12-15T13:00:00.000Z', 'segundos opcionais');
  assert.equal(demand(s, create(s, { due: '2026-12-15T13:00:30.5+00:00' })).due, '2026-12-15T13:00:30.500Z');
  const id = s.demands[0].id;
  fails(() => run(s, 'demand-save', { due: '15/12/2026' }, id), 400, /prazo/i);
  assert.equal(demand(s, id).due, '2026-12-15T13:00:00.000Z');
});

test('Trocar o dono: só o dono da demanda ou administrador', () => {
  const s = workspace();
  const caio = { id: 'u7', name: 'Caio', admin: false }, admin = { id: 'u5', name: 'Admin', admin: true };
  const id = create(s, { owner: 'u7' });
  const d = demand(s, id);
  const entries = d.history.length;
  s.productionOutbox = [];
  fails(() => run(s, 'demand-save', { owner: 'u1', title: 'Tomada' }, id), 403, /dono/);
  assert.deepEqual([d.owner, d.title, d.history.length], ['u7', 'Post', entries], 'nada muda');
  assert.deepEqual(s.productionOutbox, []);
  // Mandar o mesmo dono não é troca: quem não é dono edita o resto normalmente.
  run(s, 'demand-save', { owner: 'u7', title: 'Post revisto' }, id);
  assert.deepEqual([d.owner, d.title, d.history.at(-1).note], ['u7', 'Post revisto', 'Demanda editada']);
  // O atalho de duas requisições (virar dono e depois excluir) não passa.
  fails(() => run(s, 'demand-save', { owner: 'u1' }, id), 403);
  fails(() => run(s, 'demand-delete', {}, id), 403);
  assert.ok(demand(s, id));
  // O dono troca o dono, e o histórico registra.
  run(s, 'demand-save', { owner: 'u8' }, id, caio);
  assert.equal(d.owner, 'u8');
  assert.deepEqual({ by: d.history.at(-1).by, note: d.history.at(-1).note }, { by: 'u7', note: 'Dono trocado' });
  // O administrador também.
  run(s, 'demand-save', { owner: 'u1' }, id, admin);
  assert.equal(d.owner, 'u1');
  assert.deepEqual({ by: d.history.at(-1).by, note: d.history.at(-1).note }, { by: 'u5', note: 'Dono trocado' });
  fails(() => run(s, 'demand-save', { owner: 'u9' }, id, caio), 403, /dono/); // quem deixou de ser dono não troca mais
});

test('Arquivos: da Mídia ou por link, no formato dos posts', () => {
  const s = workspace();
  s.files.push({ id: 'f1', name: 'logo.png', data: 'data:image/png;base64,AAAA' }, { id: 'f2', name: 'ref.pdf', data: '', mime: 'application/pdf', r2Key: 'ws/demo/files/f2' },
    { id: 'f3', name: 'velho.png', data: 'data:image/png;base64,AAAA', trashedAt: '2026-11-01T00:00:00.000Z' });
  const id = create(s, { files: [{ fileId: 'f1' }, { fileId: 'f2', name: 'outro nome' }, { url: 'https://drive.example.com/bruto.mp4', type: 'video', name: 'Bruto' }] });
  assert.deepEqual(demand(s, id).files, [
    { type: 'image', fileId: 'f1', name: 'logo.png' },
    { type: 'file', fileId: 'f2', name: 'ref.pdf' },
    { type: 'video', url: 'https://drive.example.com/bruto.mp4', name: 'Bruto' }
  ]);
  fails(() => create(s, { files: [{ fileId: 'sumiu' }] }), 400, /Mídia/);
  fails(() => create(s, { files: [{ fileId: 'f3' }] }), 400, /Mídia/);
  fails(() => create(s, { files: [{ url: 'javascript:alert(1)' }] }), 400, /link/);
  // Excluir o arquivo da Mídia tira a referência, como nos posts.
  execute(s, { type: 'delete', key: 'files', id: 'f1' });
  assert.deepEqual(demand(s, id).files.map(file => file.fileId || file.url), ['f2', 'https://drive.example.com/bruto.mp4']);
});

test('Editar muda só o que veio e registra no histórico', () => {
  const s = workspace();
  const id = create(s);
  s.productionOutbox = [];
  const before = demand(s, id).updated;
  assert.equal(run(s, 'demand-save', { title: 'Novo título', due: '2026-12-20T13:00:00.000Z' }, id), id);
  const d = demand(s, id);
  assert.equal(d.title, 'Novo título');
  assert.equal(d.due, '2026-12-20T13:00:00.000Z');
  assert.equal(d.owner, 'u1', 'o que não veio fica');
  assert.equal(d.code, 'D-0001');
  assert.equal(d.history.at(-1).note, 'Demanda editada');
  assert.ok(d.updated >= before);
  assert.deepEqual(queued(s), [id]);
  const entries = d.history.length;
  run(s, 'demand-save', { title: 'Novo título' }, id);
  assert.equal(d.history.length, entries, 'salvar sem mudar nada não suja o histórico');
  fails(() => run(s, 'demand-save', { title: '' }, id), 400, /título/i);
  fails(() => run(s, 'demand-save', { title: 'X' }, 'nao-existe'), 404);
});

test('Mover grava histórico e recusa from desatualizado com 409', () => {
  const s = workspace();
  const id = create(s);
  s.productionOutbox = [];
  assert.equal(run(s, 'demand-move', { from: 'gen-briefing', to: 'gen-producao', note: '  Começando  ' }, id), id);
  const d = demand(s, id);
  assert.equal(d.stepId, 'gen-producao');
  const last = d.history.at(-1);
  assert.deepEqual({ by: last.by, from: last.from, to: last.to, note: last.note }, { by: 'u1', from: 'gen-briefing', to: 'gen-producao', note: 'Começando' });
  assert.ok(Number.isFinite(Date.parse(last.at)));
  assert.deepEqual(queued(s), [id]);
  // A Ana estava com a tela de antes e tenta mover de Briefing também: não passa por cima da Bia.
  const ana = { id: 'u2', name: 'Ana', admin: false };
  fails(() => run(s, 'demand-move', { from: 'gen-briefing', to: 'gen-revisao' }, id, ana), 409, conflict);
  assert.equal(d.stepId, 'gen-producao');
  assert.equal(d.history.length, 2);
  // Pular e voltar valem.
  run(s, 'demand-move', { from: 'gen-producao', to: 'gen-aprovacao' }, id, ana);
  run(s, 'demand-move', { from: 'gen-aprovacao', to: 'gen-briefing' }, id, ana);
  assert.equal(d.stepId, 'gen-briefing');
  assert.equal(d.history.at(-1).by, 'u2');
  fails(() => run(s, 'demand-move', { from: 'gen-briefing', to: 'post-pauta' }, id), 400, /etapa/);
  fails(() => run(s, 'demand-move', { to: 'gen-producao' }, id), 400);
  fails(() => run(s, 'demand-move', { from: 'gen-briefing', to: 'gen-producao' }, 'nao-existe'), 404);
});

test('Fluxo general: entrar em Entregue fecha; voltar reabre', () => {
  const s = workspace();
  const id = create(s);
  const d = demand(s, id);
  run(s, 'demand-move', { from: 'gen-briefing', to: 'gen-entregue' }, id);
  assert.ok(Number.isFinite(Date.parse(d.closedAt)), 'fechada');
  run(s, 'demand-move', { from: 'gen-entregue', to: 'gen-revisao' }, id);
  assert.equal(d.closedAt, '', 'reaberta');
  // Em fluxo de post quem fecha é a publicação (Tarefa 5), não a fase.
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  const soon = new Date(Math.floor((Date.now() + 10 * day) / 60_000) * 60_000).toISOString(); // agendar valida contra o relógio
  const post = create(s, { flowId: 'flow-post', accountIds: ['a1'], due: soon });
  execute(s, { type: 'social-post', id: demand(s, post).postId, data: { summary: 'Oi', accountIds: ['a1'], scheduleDate: soon, mode: 'draft' } });
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-agendado' }, post);
  assert.equal(demand(s, post).stepId, 'post-agendado');
  assert.equal(demand(s, post).closedAt, '');
});

test('Comentar guarda quem, quando e de onde', () => {
  const s = workspace();
  const id = create(s);
  s.productionOutbox = [];
  assert.equal(run(s, 'demand-comment', { text: '  Falta o logo  ', source: 'client', by: 'u9' }, id), id);
  const [comment] = demand(s, id).comments;
  assert.deepEqual({ by: comment.by, text: comment.text, source: comment.source }, { by: 'u1', text: 'Falta o logo', source: 'team' });
  assert.ok(comment.id && comment.at);
  assert.deepEqual(queued(s), [id]);
  fails(() => run(s, 'demand-comment', { text: '   ' }, id), 400, /comentário/i);
});

test('Checklist: adiciona, marca, desmarca e tira itens', () => {
  const s = workspace();
  const id = create(s);
  const history = demand(s, id).history.length;
  s.productionOutbox = [];
  assert.equal(run(s, 'demand-checklist', { op: 'add', text: '  Mapear WhatsApp  ' }, id), id);
  run(s, 'demand-checklist', { op: 'add', text: 'Mapear Instagram' }, id);
  const [first, second] = demand(s, id).checklist;
  assert.deepEqual({ text: first.text, done: first.done, by: first.by, at: first.at }, { text: 'Mapear WhatsApp', done: false, by: '', at: '' });
  assert.ok(first.id && second.id && first.id !== second.id);
  assert.deepEqual(queued(s), [id]);
  run(s, 'demand-checklist', { op: 'toggle', itemId: first.id, done: true }, id);
  assert.equal(demand(s, id).checklist[0].done, true);
  assert.equal(demand(s, id).checklist[0].by, 'u1', 'guarda quem marcou');
  assert.ok(demand(s, id).checklist[0].at);
  assert.equal(demand(s, id).checklist[1].done, false, 'só o item pedido muda');
  run(s, 'demand-checklist', { op: 'toggle', itemId: first.id, done: false }, id);
  assert.deepEqual({ done: demand(s, id).checklist[0].done, by: demand(s, id).checklist[0].by, at: demand(s, id).checklist[0].at }, { done: false, by: '', at: '' });
  run(s, 'demand-checklist', { op: 'remove', itemId: first.id }, id);
  assert.deepEqual(demand(s, id).checklist.map(item => item.text), ['Mapear Instagram']);
  assert.equal(demand(s, id).history.length, history, 'marcar item não entra no histórico');
});

test('Checklist: recusa texto vazio, item sumido, operação desconhecida e lista cheia', () => {
  const s = workspace();
  const id = create(s);
  fails(() => run(s, 'demand-checklist', { op: 'add', text: '   ' }, id), 400, /item/i);
  fails(() => run(s, 'demand-checklist', { op: 'toggle', itemId: 'sumiu', done: true }, id), 404, /item/i);
  fails(() => run(s, 'demand-checklist', { op: 'remove', itemId: 'sumiu' }, id), 404, /item/i);
  fails(() => run(s, 'demand-checklist', { op: 'apagar-tudo' }, id), 400);
  run(s, 'demand-checklist', { op: 'add', text: 'x'.repeat(300) }, id);
  assert.equal(demand(s, id).checklist[0].text.length, 200, 'texto cortado em 200');
  for (let i = 2; i <= 50; i++) run(s, 'demand-checklist', { op: 'add', text: `Item ${i}` }, id);
  fails(() => run(s, 'demand-checklist', { op: 'add', text: 'Item 51' }, id), 400, /50/);
  // Demanda gravada antes do checklist (sem o campo) aceita o primeiro item.
  const old = stored();
  delete old.checklist;
  s.demands.push(old);
  run(s, 'demand-checklist', { op: 'add', text: 'Primeiro' }, old.id);
  assert.deepEqual(demand(s, old.id).checklist.map(item => item.text), ['Primeiro']);
});

test('Excluir: só o dono da demanda ou administrador', () => {
  const s = workspace();
  const id = create(s, { owner: 'u7' });
  s.productionOutbox = [];
  fails(() => run(s, 'demand-delete', {}, id), 403);
  fails(() => run(s, 'demand-delete', {}, id, { id: 'u1', name: 'Bia', admin: 'true' }), 403, undefined);
  assert.ok(demand(s, id), 'continua lá');
  assert.equal(run(s, 'demand-delete', {}, id, { id: 'u7', name: 'Caio', admin: false }), id);
  assert.equal(demand(s, id), undefined);
  assert.deepEqual(queued(s), [id], 'a exclusão entra na fila do índice');
  const other = create(s, { owner: 'u7' });
  run(s, 'demand-delete', {}, other, { id: 'u5', name: 'Admin', admin: true });
  assert.equal(demand(s, other), undefined);
  fails(() => run(s, 'demand-delete', {}, other), 404);
});

test('Fluxo arquivado não aceita demanda nova; trocar para fluxo de outro kind é recusado', () => {
  const s = workspace();
  const general = s.productionFlows.find(flow => flow.id === 'flow-general');
  s.productionFlows.push({ ...structuredClone(general), id: 'flow-video', name: 'Vídeo', steps: general.steps.map(step => ({ ...step, id: `video-${step.id}` })) });
  const kept = create(s);
  general.archived = true;
  fails(() => create(s), 400, /arquivado/);
  run(s, 'demand-move', { from: 'gen-briefing', to: 'gen-producao' }, kept);
  assert.equal(demand(s, kept).stepId, 'gen-producao', 'quem já está no fluxo arquivado segue nele');
  const id = create(s, { flowId: 'flow-video' });
  fails(() => run(s, 'demand-save', { flowId: 'flow-general' }, id), 400, /arquivado/);
  fails(() => run(s, 'demand-save', { flowId: 'flow-post' }, id), 400, /mesmo tipo/);
  general.archived = false;
  s.productionTeam = { owner: '', flows: { 'flow-general': { 'gen-revisao': 'u4' } } };
  run(s, 'demand-save', { flowId: 'flow-general' }, id);
  const d = demand(s, id);
  assert.equal(d.flowId, 'flow-general');
  assert.equal(d.stepId, 'gen-briefing', 'vai para a primeira etapa do fluxo novo');
  assert.deepEqual(d.people, { 'gen-revisao': 'u4' }, 'a equipe padrão do fluxo novo');
  assert.equal(d.history.at(-1).from, 'video-gen-briefing');
  assert.equal(d.history.at(-1).to, 'gen-briefing');
  run(s, 'demand-move', { from: 'gen-briefing', to: 'gen-producao' }, id);
  fails(() => run(s, 'demand-save', { flowId: 'flow-video' }, id), 400, /primeira etapa/);
});

test('Limites 5.1.1', () => {
  // 101º comentário derruba o mais antigo.
  const s = workspace();
  const id = create(s);
  for (let i = 1; i <= 101; i++) run(s, 'demand-comment', { text: `c${i}` }, id);
  assert.equal(demand(s, id).comments.length, 100);
  assert.equal(demand(s, id).comments[0].text, 'c2');
  assert.equal(demand(s, id).comments.at(-1).text, 'c101');
  for (let i = 0; i < 110; i++) run(s, 'demand-move', { from: demand(s, id).stepId, to: i % 2 ? 'gen-briefing' : 'gen-producao' }, id);
  assert.equal(demand(s, id).history.length, 100);
  assert.notEqual(demand(s, id).history[0].note, 'Demanda criada');

  // Com 3.000 demandas e fechadas no meio, criar outra apaga a fechada mais antiga e enfileira a exclusão dela.
  const full = workspace();
  const oldest = stored({ stepId: 'gen-entregue', closedAt: '2026-03-01T00:00:00.000Z' });
  const newer = stored({ stepId: 'gen-entregue', closedAt: '2026-06-01T00:00:00.000Z' });
  full.demands = [...many(1500, () => stored()), newer, oldest, ...many(1498, () => stored())];
  const made = create(full);
  assert.equal(full.demands.length, 3000);
  assert.ok(demand(full, made));
  assert.equal(demand(full, oldest.id), undefined, 'a fechada mais antiga saiu');
  assert.ok(demand(full, newer.id), 'a mais nova fica');
  assert.ok(queued(full).includes(oldest.id));

  // Com 3.000 abertas, criar é recusado.
  const open = workspace();
  open.demands = many(3000, () => stored());
  fails(() => create(open), 400, /3\.000/);
  assert.equal(open.demands.length, 3000);
  assert.deepEqual(open.productionOutbox, []);

  // Fechada há 181 dias fica com os últimos 10 comentários e 10 entradas; há 179, fica com tudo.
  const at = Date.parse('2026-11-30T12:00:00.000Z');
  const entries = n => many(n, i => ({ id: `c${i}`, by: 'u1', at: due, text: `t${i}`, source: 'team' }));
  const stale = stored({ closedAt: new Date(at - 181 * day).toISOString(), comments: entries(30), history: entries(30) });
  const fresh = stored({ closedAt: new Date(at - 179 * day).toISOString(), comments: entries(30), history: entries(30) });
  const openOld = stored({ created: '2025-01-01T00:00:00.000Z', comments: entries(30) });
  const kept = workspace();
  kept.demands = [stale, fresh, openOld];
  retainDemands(kept, at);
  assert.equal(stale.comments.length, 10);
  assert.equal(stale.comments[0].text, 't20', 'os últimos ficam');
  assert.equal(stale.history.length, 10);
  assert.equal(fresh.comments.length, 30);
  assert.equal(openOld.comments.length, 30);
  // E isso roda no fim de todo comando da produção.
  const viaCommand = workspace();
  const old = stored({ closedAt: new Date(Date.now() - 181 * day).toISOString(), comments: entries(30), history: entries(30) });
  viaCommand.demands = [old];
  run(viaCommand, 'production-team-save', { owner: 'u1', flows: {} });
  assert.equal(old.comments.length, 10);
});

test('Equipe padrão: ids desconhecidos são ignorados', () => {
  const s = workspace();
  assert.equal(run(s, 'production-team-save', { owner: ' u9 ', flows: {
    'flow-post': { 'post-redacao': 'u2', 'gen-producao': 'u3', 'post-design': '', 'post-revisao': 7 },
    'flow-general': { 'gen-revisao': 'u4' },
    'nao-existe': { 'x': 'u5' }
  } }), 'ok');
  assert.deepEqual(s.productionTeam, { owner: 'u9', flows: { 'flow-post': { 'post-redacao': 'u2' }, 'flow-general': { 'gen-revisao': 'u4' } } });
  run(s, 'production-team-save', { owner: '', flows: 'nada' });
  assert.deepEqual(s.productionTeam, { owner: '', flows: {} });
});

test('command.person vem do servidor', async t => {
  const b = await startBilling(t);
  await b.state();
  b.store.change('demo', s => { s.productionFlows = presetFlows(); });
  const forged = { id: 'u-falso', name: 'Falso', admin: true };
  const action = (body, headers) => b.send('/api/action?workspace=demo', body, headers);
  const saved = await action({ type: 'demand-save', person: forged, data: { title: 'Post', flowId: 'flow-general', due, owner: 'u-outro', person: forged } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const row = saved.body.state.demands.find(item => item.id === saved.body.id);
  assert.equal(row.createdBy, 'owner', 'o dono da agência, pela sessão');
  assert.equal(row.history[0].by, 'owner');
  assert.doesNotMatch(JSON.stringify(row), /u-falso/);
  assert.equal('productionOutbox' in saved.body.state, false, 'o navegador não vê a fila');
  // Uma pessoa da equipe que diz ser administradora continua não sendo.
  const lia = (await b.send('/api/agency/action', { type: 'save', key: 'users', data: { first: 'Lia', last: 'Melo', email: 'lia@example.test', role: 'Agency User' } })).body.result;
  const asLia = { 'X-Go-User': lia };
  const takeover = await action({ type: 'demand-save', id: row.id, person: forged, data: { owner: lia, person: forged } }, asLia);
  assert.equal(takeover.status, 403, 'virar dono para excluir em seguida não passa');
  const denied = await action({ type: 'demand-delete', id: row.id, person: forged, data: { person: forged } }, asLia);
  assert.equal(denied.status, 403);
  const commented = await action({ type: 'demand-comment', id: row.id, person: forged, data: { text: 'Oi', person: forged } }, asLia);
  assert.equal(commented.status, 200);
  assert.equal(commented.body.state.demands.find(item => item.id === row.id).comments[0].by, lia);
  assert.equal((await action({ type: 'demand-delete', id: row.id })).status, 200, 'o dono da agência é administrador');
  assert.equal((await action({ type: 'save', key: 'demands', data: { title: 'Pelo save genérico' } })).status, 400);
});
