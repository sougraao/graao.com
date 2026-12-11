// Demandas de produção da subconta (spec 5.1, 5.1.1, 5.2, 5.4 e 6.2). model.mjs manda para cá os comandos `demand-*` e
// `production-team-save`. Quem age vem em `command.person` ({ id, name, admin }), que o servidor monta a partir da
// sessão (routes/action.mjs): nada do navegador vale.
import { randomUUID } from 'node:crypto';
import { mediaMime } from './media-model.mjs';
import { socialCommand } from './social-model.mjs';
import { planPreview, productionLimits, stepDeadlines, stepOf, turnOf } from './ui/production-data.js';
import { zonedParts } from './ui/social-data.js';

export { planPreview };

export const productionCollections = ['demands'];

/** Os campos da produção no estado da subconta. Os fluxos são uma cópia dos da agência. */
export const productionDefaults = () => ({ productionFlows: [], productionFlowsVersion: '', productionTeam: { owner: '', flows: {} }, productionOutbox: [], demandSeq: 0 });

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit = 240) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const plain = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const thousands = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const DAY = 864e5;
const max = { id: 80, name: 120, title: 200, briefing: 5000, note: 1000, comment: 2000, files: 35, checkItem: 200, checklist: 50 };
const CONFLICT = 'Esta demanda já mudou de etapa. Atualize a tela.';

const flowOf = (s, id) => (s.productionFlows || []).find(flow => flow.id === id);
const demandOf = (s, id) => s.demands.find(row => row.id === id) || fail('Demanda não encontrada.', 404);
const isOpen = demand => !demand.closedAt;

/** Quem fez o pedido. Sem pessoa o comando não roda; `admin` só vale quando é exatamente `true`. */
function actorOf(command) {
  const person = plain(command.person), id = str(person.id, max.id);
  if (!id) fail('Não foi possível saber quem fez o pedido.');
  return { id, name: str(person.name, max.name), admin: person.admin === true };
}

// ---- Fila do índice e retenção (spec 5.1.1 e 7.2) -----------------------------------------------

/** Um item por demanda na fila do índice. Entrar de novo só atualiza o `at`. Demanda excluída entra do mesmo jeito. */
export function enqueueDemand(s, demandId, at = new Date().toISOString()) {
  const queue = s.productionOutbox ||= [];
  const item = queue.find(row => row.demandId === demandId);
  // O envio do índice só tira da fila o item cujo `at` não mudou: dois enfileiramentos no mesmo milissegundo ainda trocam o `at`.
  if (item) item.at = at > item.at ? at : new Date(Date.parse(item.at) + 1).toISOString();
  else queue.push({ demandId, at });
}

/** Tira demandas do estado. Cada uma entra na fila, para a linha dela sair do índice. O post ligado fica, sem a ligação (spec 5.2). */
function dropDemands(s, ids, at) {
  const gone = new Set(ids);
  if (!gone.size) return;
  s.demands = s.demands.filter(row => !gone.has(row.id));
  for (const post of s.socialPosts || []) if (gone.has(post.demandId)) delete post.demandId;
  for (const id of gone) enqueueDemand(s, id, at);
}

/** A agência excluiu o fluxo: as demandas dele saem da subconta como numa exclusão de demanda. Devolve quantas saíram. */
export function dropFlowDemands(s, flowId, at = new Date().toISOString()) {
  const ids = (s.demands || []).filter(row => row.flowId === flowId).map(row => row.id);
  dropDemands(s, ids, at);
  return ids.length;
}

const trim = (demand, key, keep) => { if (Array.isArray(demand[key]) && demand[key].length > keep) demand[key] = demand[key].slice(-keep); };

/**
 * Limites da spec 5.1.1: 100 comentários e 100 entradas de histórico por demanda; fechada há mais de 180 dias fica
 * com as últimas 10 de cada; acima de 3.000 demandas, saem as fechadas mais antigas (as abertas nunca).
 */
export function retainDemands(s, nowMs = Date.now()) {
  const { demands: most, comments, history, keepClosed, closedDays } = productionLimits;
  const stale = nowMs - closedDays * DAY;
  for (const demand of s.demands) {
    const old = Boolean(demand.closedAt) && Date.parse(demand.closedAt) < stale;
    trim(demand, 'comments', old ? keepClosed : comments);
    trim(demand, 'history', old ? keepClosed : history);
  }
  const extra = s.demands.length - most;
  if (extra <= 0) return;
  const oldest = s.demands.filter(row => !isOpen(row)).sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt)).slice(0, extra);
  dropDemands(s, oldest.map(row => row.id), new Date(nowMs).toISOString());
}

/** Cabem mais `count` demandas? As fechadas abrem espaço (saem em retainDemands); só as abertas contam. */
function requireRoom(s, count = 1) {
  if (s.demands.filter(isOpen).length + count > productionLimits.demands) {
    fail(`A subconta já tem ${thousands(productionLimits.demands)} demandas abertas, o máximo. Conclua ou exclua demandas para criar novas.`);
  }
}

// ---- Campos da demanda --------------------------------------------------------------------------

const titleOf = value => str(value, max.title) || fail('Informe o título da demanda.');

// Só ISO 8601 com Z ou fuso: o Date.parse do V8 aceita '1' (2001-01-01) e lê na hora local o que vem sem fuso.
const ISO_DUE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/;

/** Prazo: data e hora ISO 8601 (segundos opcionais) com `Z` ou `±hh:mm`, num dia e numa hora que existem. Guardado em UTC. */
function dueOf(value) {
  const text = str(value, 40);
  if (!text) fail('Informe o prazo da demanda.');
  const [y, mo, d, h, mi, sec, oh, om] = (ISO_DUE.exec(text)?.slice(1) || []).map(n => Number(n ?? 0));
  const real = y !== undefined && mo >= 1 && mo <= 12 && new Date(Date.UTC(y, mo - 1, d)).getUTCDate() === d && h <= 23 && mi <= 59 && sec <= 59 && oh <= 23 && om <= 59;
  const at = real ? Date.parse(text) : NaN;
  if (!Number.isFinite(at)) fail('Informe o prazo como data e hora com fuso (por exemplo, 2026-12-15T10:00-03:00).');
  return new Date(at).toISOString();
}

/** Pessoa por etapa: só etapas do fluxo e ids em texto. Vazio quer dizer "o dono" (spec 5.1), então não se guarda. */
function peopleOf(flow, value) {
  const given = plain(value), out = {};
  for (const step of flow?.steps || []) {
    const person = Object.hasOwn(given, step.id) ? str(given[step.id], max.id) : '';
    if (person) out[step.id] = person;
  }
  return out;
}

/** A equipe padrão do fluxo (spec 6.2), com o que a tela escolheu por cima. */
const teamPeople = (s, flow, chosen) => peopleOf(flow, { ...plain(s.productionTeam?.flows?.[flow.id]), ...plain(chosen) });

const fileTypes = ['image', 'video', 'audio'];
const fileType = mime => fileTypes.find(type => String(mime || '').startsWith(`${type}/`)) || 'file';
function link(value) {
  const text = str(value, 2000);
  try {
    const url = new URL(text);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch { /* respondido abaixo */ }
  return fail('Informe um link válido (http ou https) para o arquivo.');
}

/** Arquivos no formato de `socialPosts.media` (spec 5.1): da Mídia, pelo id, ou por link. Referências e brutos de qualquer tipo. */
function filesOf(s, value) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail('Envie os arquivos da demanda numa lista.');
  return value.slice(0, max.files).map(raw => {
    const item = plain(raw);
    if (item.fileId) {
      const file = (s.files || []).find(row => row.id === item.fileId && !row.trashedAt) || fail('Um dos arquivos não está mais na Mídia.');
      return { type: fileType(file.mime || mediaMime(file.data)), fileId: file.id, name: str(file.name, max.name) || 'arquivo' };
    }
    const url = link(item.url);
    return { type: [...fileTypes, 'file'].includes(item.type) ? item.type : 'file', url: url.href, name: str(item.name, max.name) || url.hostname };
  });
}

/** Excluir um arquivo da Mídia tira a referência das demandas, como já acontece com os posts (spec 5.1). */
export function productionBeforeDelete(s, key, id) {
  if (key !== 'files') return;
  for (const demand of s.demands || []) {
    if (demand.files?.some(file => file.fileId === id)) demand.files = demand.files.filter(file => file.fileId !== id);
  }
}

const record = (demand, person, at, from, to, note) => { demand.history.push({ at, by: person.id, from, to, note }); };
const touch = (s, demand, at) => { demand.updated = at; enqueueDemand(s, demand.id, at); };
const joinNotes = (...parts) => parts.filter(Boolean).join('; ').slice(0, max.note);

// ---- Avisos (spec 9) ----------------------------------------------------------------------------
// A subconta só põe o aviso na fila de saída; o servidor confere quem ainda tem Produção e manda para os aparelhos da pessoa.

const zoneOf = s => s.profile?.timezone || 'America/Sao_Paulo';
const ddmm = (iso, zone) => { const p = zonedParts(iso, zone); return `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}`; };
const demandUrl = (workspace, id = '') => `/app?workspace=${encodeURIComponent(workspace || 'demo')}#production${id ? `/${id}` : ''}`;

function notice(s, item) {
  const queue = s.workflowOutbox ||= [];
  queue.push({ kind: 'production-push', ...item, title: str(item.title, 160), body: str(item.body, 240) });
  if (queue.length > 500) queue.splice(0, queue.length - 500);
}

/** "{cliente} · {etapa}, prazo {dd/mm}", com o prazo da etapa atual no fuso da subconta. */
function stepLine(s, demand, flow) {
  const step = stepOf(flow, demand.stepId), deadline = step && stepDeadlines(flow, demand.due, zoneOf(s))[step.id];
  return `${s.profile?.name || 'Cliente'} · ${step?.name || 'Etapa'}${deadline ? `, prazo ${ddmm(deadline, zoneOf(s))}` : ''}`;
}

const demandNotice = (s, demand, flow, personId, title, workspace, body = stepLine(s, demand, flow)) =>
  notice(s, { personId, title, body, url: demandUrl(workspace, demand.id), tag: `demand-${demand.id}` });

/** A vez passou para alguém que não é quem agiu: avisa essa pessoa. */
function turnNotice(s, demand, flow, before, ctx) {
  const now = turnOf(demand, flow);
  if (now && now !== before && now !== ctx.person.id) demandNotice(s, demand, flow, now, `Sua vez: ${demand.title}`, ctx.workspace);
}

// ---- Ligação com o post (spec 5.4) --------------------------------------------------------------
// Só nos fluxos `kind: 'post'`. O conteúdo mora só no post; a demanda guarda `postId` e o post, `demandId`.
// A demanda muda o post chamando `socialCommand` direto (nunca `executeCommand`), então a reconciliação não volta.

const markerStep = (flow, marker) => (flow?.steps || []).find(step => step.marker === marker);
const hasClientApproval = flow => Boolean(markerStep(flow, 'client_approval'));

/** A marca em que a etapa está: a da última etapa com marca até ela. Vazio antes das marcas. */
function stageOf(flow, stepId) {
  let stage = '';
  for (const step of flow?.steps || []) {
    if (step.marker) stage = step.marker;
    if (step.id === stepId) return stage;
  }
  return '';
}

/** Para onde a demanda volta quando sai das marcas: a última etapa `doing` antes delas (ou a última antes delas). */
function backStep(flow) {
  const steps = flow?.steps || [], first = steps.findIndex(step => step.marker);
  const before = first < 0 ? steps : steps.slice(0, first);
  return before.findLast(step => step.phase === 'doing') || before.at(-1) || steps[0];
}

const linkedPost = (s, demand) => demand.postId ? (s.socialPosts || []).find(post => post.id === demand.postId && post.demandId === demand.id) : undefined;

/** Os campos atuais do post, no formato que `social-post` recebe. */
const postData = post => ({ type: post.type, summary: post.summary, overrides: post.overrides, accountIds: post.accountIds, media: post.media, link: post.link,
  firstComment: post.firstComment, location: post.location, userTags: post.userTags, tiktok: post.tiktok, categoryId: post.categoryId, tags: post.tags,
  needsApproval: post.needsApproval, scheduleDate: post.scheduleDate });

const postCommand = (s, command, { add, now, person }) => socialCommand(s, { actor: person.name, ...command }, { add, now });

/** O rascunho que nasce com a demanda (ou com "Criar post de novo"): vazio, na data do `due`. Devolve o id do post. */
const draftPost = (s, flow, due, accountIds, ctx) => postCommand(s, { type: 'social-post', data: {
  mode: 'draft', scheduleDate: due, accountIds: accountIds || [], needsApproval: hasClientApproval(flow), source: 'demand' } }, ctx);

function linkPost(s, demand, postId) {
  demand.postId = postId;
  s.socialPosts.find(post => post.id === postId).demandId = demand.id;
}

/** Mudar o `due` reagenda o post: o rascunho continua rascunho; o que já saiu da produção é validado de novo. */
function reschedulePost(s, demand, due, ctx) {
  const post = linkedPost(s, demand);
  if (!post || post.status === 'published' || post.scheduleDate === due) return;
  postCommand(s, { type: 'social-post', id: post.id, data: { ...postData(post), scheduleDate: due, mode: post.status === 'draft' ? 'draft' : 'schedule' } }, ctx);
  demand.postFailed = post.status === 'failed';
}

/**
 * A demanda move, o post acompanha (spec 5.4). Roda antes de a demanda mudar: um erro de validação do post recusa o
 * movimento com a mesma mensagem. Devolve a nota automática do histórico.
 */
function movePost(s, demand, flow, to, ctx) {
  if (flow?.kind !== 'post') return '';
  const was = stageOf(flow, demand.stepId), will = stageOf(flow, to.id);
  if (was === 'published') fail('Esta demanda já foi publicada e está fechada.', 409);
  if (to.marker === 'published') fail('Só a publicação do post leva a demanda para Publicado.');
  if (was === will) return '';
  const post = linkedPost(s, demand);
  if (!post) return will ? fail('Esta demanda está sem post. Use “Criar post de novo” antes de mover.') : '';
  let note;
  if (!will) {
    if (post.status === 'in_progress') fail('Este post está sendo publicado agora.', 409);
    if (post.status === 'published') fail('Este post já foi publicado.', 409);
    Object.assign(post, { status: 'draft', approval: '', updated: ctx.now() });
    note = 'Post voltou para rascunho';
  } else if (will === 'client_approval') {
    // Mesmo depois de aprovado, voltar para esta etapa pede a aprovação do cliente de novo.
    const approval = post.approval;
    post.approval = '';
    try { postCommand(s, { type: 'social-post', id: post.id, data: { ...postData(post), mode: 'schedule', needsApproval: true } }, ctx); }
    catch (error) { post.approval = approval; throw error; }
    note = 'Post enviado para aprovação do cliente';
  } else if (was === 'client_approval' && post.status === 'in_review') {
    postCommand(s, { type: 'social-review', id: post.id, actor: `${ctx.person.name} (equipe)`, data: { decision: 'approved' } }, ctx);
    note = 'Aprovado pela equipe em nome do cliente';
  } else {
    postCommand(s, { type: 'social-post', id: post.id, data: { ...postData(post), mode: 'schedule', needsApproval: false } }, ctx);
    note = !was && hasClientApproval(flow) ? 'Post agendado; aprovação do cliente pulada' : 'Post agendado';
  }
  demand.postFailed = post.status === 'failed';
  return note;
}

/** As ligações de verdade, "demanda:post": um post com `demandId` cuja demanda aponta para outro post é só uma cópia. */
const links = s => new Set((s.demands || []).filter(demand => demand.postId).map(demand => `${demand.id}:${demand.postId}`));

/** Antes de um comando `social-*` ou do `settle`: como estão os posts ligados a demandas, por id do post. */
export function demandMarks(s) {
  const linked = links(s), marks = new Map();
  for (const post of s.socialPosts || []) {
    if (post.demandId && linked.has(`${post.demandId}:${post.id}`)) marks.set(post.id, { status: post.status, scheduleDate: post.scheduleDate || '', demandId: post.demandId });
  }
  return marks;
}

/**
 * O post muda, a demanda acompanha (spec 5.4). Compara cada post de `demandMarks` com o estado de agora, inclusive os
 * que sumiram, na mesma mudança de estado do comando `social-*` ou do `settle`. `actor` vai para o histórico.
 */
export function reconcileDemands(s, marks, { now = () => new Date().toISOString(), actor = '', uid = randomUUID, workspace = 'demo', run } = {}) {
  const by = str(actor, max.name) || 'Planejador';
  let changed = false;
  for (const [postId, mark] of marks) {
    const demand = (s.demands || []).find(row => row.id === mark.demandId && row.postId === postId);
    if (demand && followPost(s, demand, mark, (s.socialPosts || []).find(post => post.id === postId), { at: now(), by, uid, workspace, run })) changed = true;
  }
  // Uma cópia do post (Duplicar, fila evergreen) não leva a ligação: só o post para onde a demanda aponta fica com `demandId`.
  const linked = links(s);
  for (const post of s.socialPosts || []) if (post.demandId && !linked.has(`${post.demandId}:${post.id}`)) delete post.demandId;
  if (changed) retainDemands(s, Date.parse(now()));
}

/** Uma linha da tabela "O post muda, a demanda acompanha". Devolve se a demanda mudou. */
function followPost(s, demand, mark, post, { at, by, uid, workspace, run }) {
  const flow = flowOf(s, demand.flowId), from = demand.stepId, said = [];
  const before = JSON.stringify([demand.stepId, demand.due, demand.postId, demand.postFailed, demand.closedAt, demand.comments.length]);
  let to = from, failed = false, adjust = false;
  const goTo = marker => { const step = markerStep(flow, marker); if (step && stageOf(flow, to) !== marker) to = step.id; };
  if (!post) {
    demand.postId = '';
    demand.postFailed = false;
    if (stageOf(flow, from)) to = backStep(flow).id;
    said.push('Post excluído no planejador');
  } else {
    const date = Date.parse(post.scheduleDate);
    if (post.scheduleDate !== mark.scheduleDate && Number.isFinite(date)) { demand.due = new Date(date).toISOString(); said.push('Data de publicação mudou no planejador'); }
    if (post.status !== mark.status) {
      if (post.status !== 'failed') demand.postFailed = false;
      if (post.status === 'in_review') { goTo('client_approval'); said.push('Post foi para a aprovação do cliente'); }
      else if (post.status === 'scheduled') { goTo('scheduled'); said.push(mark.status === 'in_review' && post.approval === 'approved' ? 'Post aprovado' : 'Post agendado'); }
      else if (post.status === 'published') { goTo('published'); said.push('Post publicado'); }
      else if (post.status === 'failed') {
        goTo('scheduled');
        demand.postFailed = true;
        said.push(post.error ? `A publicação falhou: ${post.error}` : 'A publicação falhou');
        failed = mark.status !== 'failed';
      } else if (post.status === 'draft' && stageOf(flow, from)) {
        to = backStep(flow).id;
        if (mark.status === 'in_review' && post.approval === 'rejected') {
          said.push('O cliente pediu ajuste');
          const text = str(post.reviewNote, max.comment);
          if (text) demand.comments.push({ id: uid(), by, at, text, source: 'client' });
          adjust = true;
        } else said.push(post.error ? `Post voltou para rascunho: ${post.error}` : 'Post voltou para rascunho');
      }
    }
  }
  if (flow?.kind === 'post') demand.closedAt = stageOf(flow, to) === 'published' ? demand.closedAt || at : '';
  demand.stepId = to;
  if (JSON.stringify([demand.stepId, demand.due, demand.postId, demand.postFailed, demand.closedAt, demand.comments.length]) === before) return false;
  record(demand, { id: by }, at, from, to, joinNotes(...said));
  touch(s, demand, at);
  moved(s, demand, flow, from, run);
  // O cliente pediu ajuste: a pessoa da etapa para onde a demanda voltou e o dono. A publicação falhou: o dono.
  if (adjust) for (const personId of new Set([turnOf(demand, flow), demand.owner].filter(Boolean))) demandNotice(s, demand, flow, personId, `Ajuste pedido: ${demand.title}`, workspace);
  if (failed && demand.owner) demandNotice(s, demand, flow, demand.owner, `Falha ao publicar: ${demand.title}`, workspace,
    `${s.profile?.name || 'Cliente'} · ${str(post?.error, 160) || 'A publicação falhou'}`);
  return true;
}

// ---- Cópia dos fluxos da agência (spec 4.4) -----------------------------------------------------

const FLOWS_ACTOR = 'Fluxos da agência';

/**
 * Copia os fluxos da agência para a subconta e grava a versão. Uma demanda cuja etapa sumiu vai para a etapa anterior
 * mais próxima que ainda existe (ou para a primeira), com histórico. As demandas abertas de fluxos que mudaram voltam
 * para a fila do índice, porque nome, etapa ou prazo de cada etapa podem ter mudado.
 */
export function applyFlows(s, flows, version, { now = () => new Date().toISOString() } = {}) {
  const before = new Map((s.productionFlows || []).map(flow => [flow.id, flow]));
  s.productionFlows = structuredClone(Array.isArray(flows) ? flows : []);
  s.productionFlowsVersion = String(version || '');
  const at = now(), out = { moved: 0, requeued: 0 };
  for (const demand of s.demands || []) {
    const flow = flowOf(s, demand.flowId), old = before.get(demand.flowId);
    if (!flow?.steps?.length) continue;
    if (!stepOf(flow, demand.stepId)) {
      const steps = old?.steps || [], i = steps.findIndex(step => step.id === demand.stepId);
      const back = steps.slice(0, Math.max(i, 0)).reverse().find(step => stepOf(flow, step.id));
      const from = demand.stepId;
      demand.stepId = back?.id || flow.steps[0].id;
      record(demand, { id: FLOWS_ACTOR }, at, from, demand.stepId, 'Etapa removida do fluxo');
      touch(s, demand, at);
      out.moved++;
    } else if (isOpen(demand) && JSON.stringify(old) !== JSON.stringify(flow)) {
      touch(s, demand, at);
      out.requeued++;
    }
  }
  return out;
}

// ---- Comandos -----------------------------------------------------------------------------------

function createDemand(s, d, ctx, batchId = '', quiet = false) {
  const { add, now, person } = ctx;
  const flow = flowOf(s, str(d.flowId, max.id)) || fail('Escolha um fluxo válido.');
  if (flow.archived) fail('Este fluxo está arquivado. Escolha outro para a demanda nova.');
  const first = flow.steps?.[0] || fail('Este fluxo não tem etapas.');
  const fields = { title: titleOf(d.title), due: dueOf(d.due), briefing: str(d.briefing, max.briefing), files: filesOf(s, d.files) };
  requireRoom(s);
  // O post nasce antes da demanda: se o planejador recusar (conta sumida, 3.000 posts), nada fica pela metade.
  const postId = flow.kind === 'post' ? draftPost(s, flow, fields.due, d.accountIds, ctx) : '';
  s.demandSeq = (Number(s.demandSeq) || 0) + 1;
  const at = now();
  const demand = add(s, 'demands', {
    code: `D-${String(s.demandSeq).padStart(4, '0')}`, ...fields, flowId: flow.id, stepId: first.id,
    owner: str(d.owner, max.id) || str(s.productionTeam?.owner, max.id) || person.id,
    people: teamPeople(s, flow, d.people), postId: '', postFailed: false, comments: [], history: [], batchId,
    created: at, updated: at, createdBy: person.id, closedAt: ''
  });
  if (postId) linkPost(s, demand, postId);
  record(demand, person, at, '', first.id, 'Demanda criada');
  enqueueDemand(s, demand.id, at);
  if (!quiet) turnNotice(s, demand, flow, '', ctx);
  return demand.id;
}

/** "Criar post de novo" (spec 5.4): numa demanda de post que perdeu o post, um rascunho novo, do mesmo jeito do nascimento. */
function recreatePost(s, demand, d, ctx) {
  const flow = flowOf(s, demand.flowId);
  if (flow?.kind !== 'post') fail('Só demandas de post têm post no planejador.');
  if (linkedPost(s, demand)) fail('Esta demanda já tem um post.', 409);
  linkPost(s, demand, draftPost(s, flow, demand.due, d.accountIds, ctx));
  const at = ctx.now();
  record(demand, ctx.person, at, demand.stepId, demand.stepId, 'Post criado de novo');
  touch(s, demand, at);
  return demand.id;
}

/**
 * Edita só o que veio. Trocar o fluxo vale só na primeira etapa e para um fluxo do mesmo tipo (spec 5.2).
 * Trocar o dono só pelo dono atual ou por um administrador: senão bastaria virar dono para poder excluir.
 */
function editDemand(s, demand, d, ctx) {
  if (d.recreatePost === true) return recreatePost(s, demand, d, ctx);
  const { now, person } = ctx, next = {}, notes = [];
  // Trocar a pessoa da etapa atual (ou o dono, numa etapa sem pessoa) passa a vez: quem a recebe é avisado (spec 2, objetivo 5).
  const before = turnOf(demand, flowOf(s, demand.flowId));
  const owner = d.owner === undefined ? demand.owner : str(d.owner, max.id) || demand.owner;
  if (owner !== demand.owner) {
    if (!person.admin && demand.owner !== person.id) fail('Só o dono da demanda ou um administrador troca o dono.', 403);
    next.owner = owner;
    notes.push('Dono trocado');
  }
  if (d.title !== undefined) next.title = titleOf(d.title);
  if (d.due !== undefined) next.due = dueOf(d.due);
  if (d.briefing !== undefined) next.briefing = str(d.briefing, max.briefing);
  if (d.files !== undefined) next.files = filesOf(s, d.files);
  let flow = flowOf(s, demand.flowId);
  const flowId = d.flowId === undefined ? demand.flowId : str(d.flowId, max.id);
  if (flowId !== demand.flowId) {
    const target = flowOf(s, flowId) || fail('Escolha um fluxo válido.');
    if (target.archived) fail('Este fluxo está arquivado. Escolha outro.');
    if (!flow || flow.steps?.[0]?.id !== demand.stepId) fail('Só dá para trocar o fluxo enquanto a demanda está na primeira etapa.');
    if (target.kind !== flow.kind) fail('Só dá para trocar para um fluxo do mesmo tipo (post ou demanda avulsa).');
    flow = target;
    Object.assign(next, { flowId: target.id, stepId: target.steps[0].id, people: teamPeople(s, target, d.people) });
    notes.unshift(`Fluxo trocado para "${target.name}"`);
  } else if (d.people !== undefined) next.people = peopleOf(flow, d.people);
  if (!Object.keys(next).some(key => JSON.stringify(next[key]) !== JSON.stringify(demand[key]))) return demand.id;
  const at = now(), from = demand.stepId;
  // O post acompanha antes de a demanda mudar: se o planejador recusar a data, a edição toda é recusada.
  if (next.due && next.due !== demand.due) reschedulePost(s, demand, next.due, ctx);
  const post = next.flowId && linkedPost(s, demand);
  if (post?.status === 'draft') Object.assign(post, { needsApproval: hasClientApproval(flow), updated: at });
  Object.assign(demand, next);
  record(demand, person, at, from, demand.stepId, notes.join('; ') || 'Demanda editada');
  touch(s, demand, at);
  turnNotice(s, demand, flow, before, ctx);
  return demand.id;
}

/**
 * Move para qualquer etapa do fluxo. Quem viu outra etapa de origem recebe 409 em vez de passar por cima (spec 5.2).
 * Num fluxo de post, o post acompanha antes (movePost): se ele não passa, a demanda fica onde está.
 */
function moveDemand(s, demand, d, ctx) {
  const { now, person } = ctx;
  const from = str(d.from, max.id) || fail('Informe de qual etapa a demanda sai.');
  if (from !== demand.stepId) fail(CONFLICT, 409);
  const flow = flowOf(s, demand.flowId);
  const to = stepOf(flow, str(d.to, max.id)) || fail('Escolha uma etapa deste fluxo.');
  if (to.id === demand.stepId) return demand.id;
  textGate(s, demand, flow, to);
  artGate(demand, flow, to);
  const auto = movePost(s, demand, flow, to, ctx);
  const at = now(), before = turnOf(demand, flow);
  demand.stepId = to.id;
  // Numa demanda avulsa a fase Pronto fecha; num post quem fecha é a publicação (reconcileDemands).
  if (flow.kind === 'general') demand.closedAt = to.phase === 'done' ? demand.closedAt || at : '';
  record(demand, person, at, from, to.id, joinNotes(str(d.note, max.note), auto));
  touch(s, demand, at);
  turnNotice(s, demand, flow, before, ctx);
  moved(s, demand, flow, from, ctx.run);
  return demand.id;
}

// ---- Portas para o conteúdo automático (spec 2026-12-08, 4.1 e 4.3) -----------------------------
// content-demands.mjs abre, move e anota demandas por aqui, com as mesmas regras das telas.

/** Algum slide com título ou texto no "Texto do post", ou a legenda no post ligado. */
export function contentHasText(s, demand) {
  if ((demand?.content?.slides || []).some(slide => slide?.title || slide?.text)) return true;
  return Boolean(linkedPost(s, demand)?.summary?.trim());
}

/** Demanda de conteúdo sem texto não passa da etapa do texto (vale arrastando, pelo chat e pelas automações). */
function textGate(s, demand, flow, to) {
  const textStep = demand.content?.textStep;
  if (!textStep) return;
  const at = id => (flow?.steps || []).findIndex(step => step.id === id), text = at(textStep);
  if (text < 0 || at(to.id) <= text || contentHasText(s, demand)) return;
  fail('Esta demanda de conteúdo ainda não tem texto. Escreva o texto ou peça para a IA escrever antes de seguir.', 409);
}

/** Arte com erro na conferência (texto cortado, imagem que sumiu): a demanda não passa da etapa da arte. */
function artGate(demand, flow, to) {
  const c = demand.content, errors = c?.artCheck?.errors?.length || 0;
  if (!errors || !c.artStep) return;
  const at = id => (flow?.steps || []).findIndex(step => step.id === id), art = at(c.artStep);
  if (art < 0 || at(to.id) <= art) return;
  fail(`A conferência da arte achou ${errors} erro(s). Corrija na Prancheta e clique em "Conferir de novo" antes de seguir.`, 409);
}

/** "Demanda mudou de etapa": um gatilho geral, sem contato. */
function moved(s, demand, flow, from, run) {
  if (!run || from === demand.stepId) return;
  run(s, 'demand_moved', { contactId: '', demandId: demand.id, code: demand.code, title: demand.title, flowId: demand.flowId,
    from, to: demand.stepId, fromName: stepOf(flow, from)?.name || '', toName: stepOf(flow, demand.stepId)?.name || '' });
}

/** Cria a demanda como a tela cria (`data.quiet` não avisa a vez). Devolve o id. */
export const openDemand = (s, data, ctx) => createDemand(s, data, ctx, '', data?.quiet === true);

/** Move da etapa em que a demanda está para `toStepId`, com as regras de `demand-move`. */
export const moveDemandTo = (s, demand, toStepId, note, ctx) => moveDemand(s, demand, { from: demand.stepId, to: toStepId, note }, ctx);

/** Uma linha no histórico sem mudar de etapa. */
export function noteDemand(s, demand, note, ctx) {
  const at = ctx.now();
  record(demand, ctx.person, at, demand.stepId, demand.stepId, str(note, max.note));
  touch(s, demand, at);
}

export const postOf = (s, demand) => linkedPost(s, demand);

/** Troca a legenda do post ligado. Falso sem post ou com o post já saindo ou publicado. */
export function setPostCaption(s, demand, caption, ctx) {
  const post = linkedPost(s, demand);
  if (!post || ['published', 'in_progress'].includes(post.status)) return false;
  const mode = post.status === 'draft' ? 'draft' : 'schedule';
  postCommand(s, { type: 'social-post', id: post.id, data: { ...postData(post), summary: String(caption ?? ''), mode } }, ctx);
  return true;
}

// Sem entrada no histórico, de propósito (decisão R10): o próprio comentário já guarda quem e quando.
/** Avisos de menção por comentário (spec 5.7). */
export const MENTION_NOTICES = 10;

function commentDemand(s, demand, d, { now, uid, person, workspace }) {
  const text = str(d.text, max.comment) || fail('Escreva o comentário.');
  const at = now(), id = uid();
  demand.comments.push({ id, by: person.id, at, text, source: 'team' });
  // `mentions` vem só do servidor (routes/action.mjs), já conferida; quem comentou não se avisa.
  const mentioned = [...new Set((Array.isArray(d.mentions) ? d.mentions : []).filter(personId => typeof personId === 'string' && personId && personId !== person.id))];
  const flow = flowOf(s, demand.flowId);
  for (const personId of mentioned.slice(0, MENTION_NOTICES)) {
    notice(s, { personId, title: `${person.name || 'Alguém'} mencionou você: ${demand.title}`, body: stepLine(s, demand, flow), url: demandUrl(workspace, demand.id), tag: `mention-${id}` });
  }
  touch(s, demand, at);
  return demand.id;
}

/**
 * Checklist livre da demanda: não trava o avanço e não entra no histórico (marcar item geraria ruído).
 * Uma operação por item, nunca a lista inteira: duas pessoas marcando itens diferentes não apagam uma à outra.
 */
function checklistDemand(s, demand, d, { now, uid, person }) {
  if (!Array.isArray(demand.checklist)) demand.checklist = [];
  const list = demand.checklist;
  const itemOf = () => list.find(item => item.id === str(d.itemId, max.id)) || fail('Este item do checklist não existe mais. Atualize a tela.', 404);
  const at = now();
  if (d.op === 'add') {
    const text = str(d.text, max.checkItem) || fail('Escreva o item do checklist.');
    if (list.length >= max.checklist) fail(`O checklist já tem ${max.checklist} itens, o máximo.`);
    list.push({ id: uid(), text, done: false, by: '', at: '' });
  } else if (d.op === 'toggle') {
    const item = itemOf(), done = d.done === true;
    Object.assign(item, { done, by: done ? person.id : '', at: done ? at : '' });
  } else if (d.op === 'remove') {
    const item = itemOf();
    demand.checklist = list.filter(row => row !== item);
  } else fail('Operação de checklist desconhecida.');
  touch(s, demand, at);
  return demand.id;
}

function deleteDemand(s, demand, { now, person }) {
  if (!person.admin && demand.owner !== person.id) fail('Só o responsável pela demanda ou um administrador pode excluí-la.', 403);
  dropDemands(s, [demand.id], now());
  return demand.id;
}

/**
 * Planejar o mês (spec 8): uma demanda por data, na primeira etapa e com a equipe padrão; nos fluxos de post, cada uma com o
 * seu rascunho. O mesmo `batchId` (gerado pela tela) não cria nada de novo: devolve as demandas que ele já criou.
 */
function planMonth(s, d, ctx) {
  const batchId = str(d.batchId, max.id) || fail('Não foi possível identificar este lote. Abra o Planejar o mês de novo.');
  const done = s.demands.filter(row => row.batchId === batchId);
  if (done.length) return done.sort((a, b) => a.due.localeCompare(b.due) || a.code.localeCompare(b.code)).map(row => row.id);
  const preview = planPreview(s, d, Date.parse(ctx.now()));
  if (preview.problem) fail(preview.problem);
  const flow = flowOf(s, d.flowId), count = preview.items.length;
  // Cada aba gera o seu batchId: um lote novo nas mesmas datas e horário de outro lote só passa confirmado (spec 8, duas abas).
  const planned = new Set(s.demands.filter(row => row.batchId && row.batchId !== batchId && row.flowId === flow.id).map(row => row.due));
  const repeated = preview.items.filter(item => planned.has(item.due)).length;
  if (repeated && d.confirm !== true) {
    throw Object.assign(new Error(`${repeated === 1 ? '1 destas datas já tem' : `${repeated} destas datas já têm`} uma demanda deste fluxo criada pelo Planejar o mês, no mesmo horário (talvez em outra aba). Criar mesmo assim?`), { status: 409, code: 'PLAN_REPEATED' });
  }
  // Tudo ou nada: confere o espaço antes de criar a primeira.
  requireRoom(s, count);
  if (flow.kind === 'post' && (s.socialPosts?.length || 0) + count > 3000) fail('O planejador guarda até 3.000 posts. Exclua posts antigos.');
  const ids = preview.items.map(item => createDemand(s, { title: item.title, flowId: flow.id, due: item.due, accountIds: d.accountIds }, ctx, batchId, true));
  // Um aviso por pessoa da vez, não um por demanda (spec 9).
  const byPerson = new Map();
  for (const id of ids) {
    const person = turnOf(demandOf(s, id), flow);
    if (person && person !== ctx.person.id) byPerson.set(person, [...(byPerson.get(person) || []), id]);
  }
  for (const [personId, mine] of byPerson) {
    if (mine.length === 1) demandNotice(s, demandOf(s, mine[0]), flow, personId, `Sua vez: ${demandOf(s, mine[0]).title}`, ctx.workspace);
    else notice(s, { personId, title: `Sua vez: ${s.profile?.name || 'Cliente'}`, body: `${s.profile?.name || 'Cliente'} · ${mine.length} demandas novas`, url: demandUrl(ctx.workspace), tag: `plan-${batchId}` });
  }
  return ids;
}

/** Equipe padrão da subconta (spec 6.2). Fluxos e etapas desconhecidos são ignorados; não mexe nas demandas que já existem. */
function saveTeam(s, d) {
  const given = plain(d.flows), flows = {};
  for (const flow of s.productionFlows || []) {
    const people = Object.hasOwn(given, flow.id) ? peopleOf(flow, given[flow.id]) : {};
    if (Object.keys(people).length) flows[flow.id] = people;
  }
  s.productionTeam = { owner: str(d.owner, max.id), flows };
  return 'ok';
}

const handlers = {
  'demand-save': (s, { id, data }, ctx) => id ? editDemand(s, demandOf(s, id), data, ctx) : createDemand(s, data, ctx),
  'demand-move': (s, { id, data }, ctx) => moveDemand(s, demandOf(s, id), data, ctx),
  'demand-comment': (s, { id, data }, ctx) => commentDemand(s, demandOf(s, id), data, ctx),
  'demand-checklist': (s, { id, data }, ctx) => checklistDemand(s, demandOf(s, id), data, ctx),
  'demand-delete': (s, { id }, ctx) => deleteDemand(s, demandOf(s, id), ctx),
  'demand-plan': (s, { data }, ctx) => planMonth(s, data, ctx),
  'production-team-save': (s, { data }) => saveTeam(s, data)
};

/**
 * Comandos da produção. Devolve o id que a tela foca, ou `undefined` para tipos que não são daqui.
 * `workspace` chega junto para quem precisar do id da subconta.
 */
export function productionCommand(s, command, { add, now, uid, workspace, run } = {}) {
  if (!Object.hasOwn(handlers, command.type)) return undefined;
  const result = handlers[command.type](s, { ...command, data: plain(command.data) }, { add, now, uid, workspace, run, person: actorOf(command) });
  retainDemands(s, Date.parse(now()));
  return result;
}
