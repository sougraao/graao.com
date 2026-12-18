// Aprovação pelo cliente por link (Fase 2a, docs/superpowers/specs/2026-12-16-aprovacao-cliente-design.md).
// Três partes: os links (guardados na linha secreta `social-<subconta>`, nunca no estado que o navegador recebe), a visão
// do cliente (lista fechada de campos, montada no servidor) e os comandos. `client-approval-decide`, `client-theme-decide`
// e `approval-sent` só o servidor manda (ficam fora de authorization.mjs); `approval-settings-save` é da equipe.
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { clientComment, clientMoveDemand, noticeDemandPeople } from './production-model.mjs';
import { socialCommand } from './social-model.mjs';
import { stepOf } from './ui/production-data.js';
import { zonedParts } from './ui/social-data.js';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit = 240) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const plain = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const DAY = 864e5;
const GONE = 'Este link de aprovação expirou ou foi desativado.';

export const approvalLimits = { links: 200, approvers: 8, approverName: 60, decisions: 60, note: 1000, themesNote: 600, name: 80, maxDays: 180, items: 120 };
export const approvalScopes = ['feed', 'item', 'themes'];
export const approvalLangs = ['pt', 'es', 'en'];
export const changeKinds = { content: 'Conteúdo', schedule: 'Data e horário', design: 'Design' };

/** As opções de aprovação da subconta (spec 3.2). */
export const approvalDefaults = () => ({ approvalSettings: { approvers: [], resetOnChange: false, showBriefing: false, onlyPending: false, hideInProduction: false, themes: false, themesNote: '' } });
export const approvalSettingsOf = s => ({ ...approvalDefaults().approvalSettings, ...plain(s?.approvalSettings) });

const digest = token => createHash('sha256').update(String(token)).digest('hex');
const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const monthKey = (iso, zone) => { const p = zonedParts(iso, zone); return `${p.y}-${String(p.m).padStart(2, '0')}`; };
const addMonths = (month, n) => { const [y, m] = month.split('-').map(Number), t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
const zoneOf = s => s.profile?.timezone || 'America/Sao_Paulo';

// ---- Links (linha secreta) ----------------------------------------------------------------------

const publicLink = ({ hash: _hash, ...link }) => link;

/** Tira os desativados e os expirados há mais de 30 dias. */
function prune(row, nowMs) {
  row.approvalLinks = (row.approvalLinks || []).filter(link => !link.revokedAt && link.expires > nowMs - 30 * DAY);
}

/**
 * Cria um link (spec 3.1). `token` é o segredo (só o hash fica); `id`, o identificador público do link. Confere o escopo
 * contra o estado da subconta: o item existe, o mês é válido. Devolve o link sem o hash.
 */
export function createApprovalLink(row, state, input, { now = Date.now(), token, id } = {}) {
  const d = plain(input), scope = approvalScopes.includes(d.scope) ? d.scope : fail('Escolha o que o link mostra: o mês, um item ou os temas.');
  const days = d.days === undefined ? 60 : Number(d.days);
  if (!Number.isInteger(days) || days < 1 || days > approvalLimits.maxDays) fail(`A validade do link vai de 1 a ${approvalLimits.maxDays} dias.`);
  const link = { id: str(id, 40) || fail('Link sem identificador.'), scope, month: '', postId: '', demandId: '', lang: approvalLangs.includes(d.lang) ? d.lang : 'pt',
    created: new Date(now).toISOString(), createdBy: str(d.createdBy, 80), expires: now + days * DAY, revokedAt: '', opens: 0, lastOpenedAt: '' };
  if (scope === 'item') {
    if (d.demandId) {
      const demand = (state.demands || []).find(row => row.id === d.demandId) || fail('Demanda não encontrada.', 404);
      link.demandId = demand.id;
    } else if (d.postId) {
      const post = (state.socialPosts || []).find(row => row.id === d.postId) || fail('Post não encontrado.', 404);
      link.postId = post.id;
    } else fail('Escolha o item do link.');
  } else link.month = MONTH.test(str(d.month, 7)) ? d.month : fail('Escolha o mês do link (AAAA-MM).');
  if (typeof token !== 'string' || token.length < 32) fail('Segredo do link inválido.');
  prune(row, now);
  const links = row.approvalLinks;
  if (links.length >= approvalLimits.links) fail(`Esta subconta já tem ${approvalLimits.links} links de aprovação ativos. Desative alguns.`);
  links.push({ ...link, hash: digest(token) });
  return link;
}

/** O link pelo id e o segredo. Qualquer falha (id, segredo, validade, desativado) responde igual: 404. */
export function findApprovalLink(row, linkId, token, nowMs = Date.now()) {
  const link = (row?.approvalLinks || []).find(item => item.id === linkId);
  if (!link || typeof token !== 'string' || !sameHash(link.hash, digest(token)) || link.revokedAt || link.expires <= nowMs) fail(GONE, 404);
  return publicLink(link);
}

export function revokeApprovalLink(row, linkId, at = new Date().toISOString()) {
  const link = (row.approvalLinks || []).find(item => item.id === linkId) || fail('Link não encontrado.', 404);
  link.revokedAt = at;
  return publicLink(link);
}

/** Conta a abertura do link (sem guardar quem abriu). */
export function openedApprovalLink(row, linkId, at = new Date().toISOString()) {
  const link = (row.approvalLinks || []).find(item => item.id === linkId);
  if (link) { link.opens = (Number(link.opens) || 0) + 1; link.lastOpenedAt = at; }
}

/** Os links ativos, para a equipe: sem hash, os mais novos primeiro. */
export function publicLinks(row, nowMs = Date.now()) {
  return (row?.approvalLinks || []).filter(link => !link.revokedAt && link.expires > nowMs).map(publicLink).sort((a, b) => b.created.localeCompare(a.created));
}

// ---- Aprovadores e rodadas (spec 3.3) -----------------------------------------------------------

const recordOf = item => item.clientApproval ||= { round: 1, since: 1, decisions: [], completeAt: '', late: false };
const lower = name => String(name || '').toLocaleLowerCase('pt-BR');

/** Os nomes que já aprovaram e contam para a rodada (desde `since`), pela última decisão de cada um. */
function approvedNames(record) {
  const latest = new Map();
  for (const decision of record?.decisions || []) if (decision.round >= (record.since || 1)) latest.set(lower(decision.name), decision);
  return [...latest.values()].filter(decision => decision.decision === 'approved').map(decision => decision.name);
}

/** Quem ainda falta aprovar, entre os aprovadores da subconta. Sem aprovadores, ninguém em especial. */
function waitingFor(record, settings) {
  const done = new Set(approvedNames(record).map(lower));
  return settings.approvers.filter(name => !done.has(lower(name)));
}

// ---- O que está ao alcance do link --------------------------------------------------------------

const flowOf = (s, id) => (s.productionFlows || []).find(flow => flow.id === id);
const demandOfPost = (s, post) => post.demandId ? (s.demands || []).find(row => row.id === post.demandId && row.postId === post.id) : undefined;

/** A situação do item para o cliente: production, waiting, approved, published (spec 5). */
function postStatus(post) {
  if (post.status === 'published') return 'published';
  if (post.status === 'in_review') return post.clientApproval?.late && post.clientApproval?.completeAt ? 'approved' : 'waiting';
  if (post.status === 'draft') return 'production';
  return 'approved';
}
function generalStatus(s, demand) {
  const phase = stepOf(flowOf(s, demand.flowId), demand.stepId)?.phase;
  return phase === 'done' ? 'approved' : phase === 'approval' ? 'waiting' : 'production';
}

/** Os itens que o link alcança, como { key, post?, demand? }. Rascunho do planejador sem demanda nunca entra. */
function reach(s, link) {
  const zone = zoneOf(s), out = [];
  const addPost = post => { if (post && (post.status !== 'draft' || demandOfPost(s, post))) out.push({ key: `p:${post.id}`, post, demand: demandOfPost(s, post) }); };
  const addDemand = demand => { if (demand && flowOf(s, demand.flowId)?.kind === 'general') out.push({ key: `d:${demand.id}`, demand }); };
  if (link.scope === 'item') {
    if (link.postId) addPost((s.socialPosts || []).find(post => post.id === link.postId));
    else {
      const demand = (s.demands || []).find(row => row.id === link.demandId);
      const post = demand?.postId && (s.socialPosts || []).find(row => row.id === demand.postId && row.demandId === demand.id);
      if (post) addPost(post); else addDemand(demand);
    }
  } else if (link.scope === 'feed') {
    for (const post of s.socialPosts || []) if (post.scheduleDate && monthKey(post.scheduleDate, zone) === link.month) addPost(post);
    for (const demand of s.demands || []) if (demand.due && monthKey(demand.due, zone) === link.month) addDemand(demand);
  }
  return out.slice(0, approvalLimits.items);
}

/** Os temas do mês do link e dos 2 seguintes: demandas de post ainda na fase A fazer (spec 3.4). */
function themesOf(s, link) {
  const zone = zoneOf(s), months = [0, 1, 2].map(n => addMonths(link.month, n));
  return (s.demands || []).filter(demand => !demand.closedAt && demand.due && months.includes(monthKey(demand.due, zone))
      && flowOf(s, demand.flowId)?.kind === 'post' && stepOf(flowOf(s, demand.flowId), demand.stepId)?.phase === 'todo')
    .sort((a, b) => a.due.localeCompare(b.due)).slice(0, approvalLimits.items);
}
const showsThemes = (s, link) => link.scope === 'themes' || (link.scope === 'feed' && approvalSettingsOf(s).themes);

// ---- A visão do cliente (spec 5) ----------------------------------------------------------------

function mediaOf(s, list) {
  return (Array.isArray(list) ? list : []).slice(0, 10).map(item => ({
    type: ['image', 'video', 'audio'].includes(item.type) ? item.type : item.type === 'file' ? 'file' : 'image', name: str(item.name, 120),
    src: item.fileId ? (s.files || []).find(file => file.id === item.fileId)?.data || '' : item.url || '' })).filter(item => item.src);
}

const clientNotes = record => (record?.decisions || []).filter(decision => decision.note || decision.decision === 'changes').slice(-10)
  .map(({ name, decision, kind, note, at }) => ({ name, decision, kind, note, at }));

function itemView(s, entry, settings) {
  const { post, demand } = entry;
  const status = post ? postStatus(post) : generalStatus(s, demand);
  const title = demand?.title || str(post?.summary, 80) || 'Publicação';
  const base = { key: entry.key, kind: post ? 'post' : 'general', type: post ? post.type || 'post' : 'general', title, date: post?.scheduleDate || demand?.due || '', status };
  if (status === 'production') return base;
  const record = (post || demand).clientApproval;
  const waiting = status === 'waiting';
  const round = record ? record.round + (record.completeAt && waiting ? 1 : 0) : 1;
  const view = { ...base, round, approvedBy: waiting && record?.completeAt ? [] : approvedNames(record), waitingFor: waiting ? (record?.completeAt ? settings.approvers : waitingFor(record, settings)) : [],
    notes: clientNotes(record), media: mediaOf(s, post ? post.media : demand.files) };
  if (post) Object.assign(view, { summary: text(post.summary, 5000), firstComment: text(post.firstComment, 2200), link: str(post.link, 500),
    overrides: Object.entries(plain(post.overrides)).map(([network, value]) => ({ network, text: text(value, 5000) })).filter(row => row.text) });
  if (settings.showBriefing && demand?.briefing) view.briefing = text(demand.briefing, 5000);
  return view;
}

/**
 * O perfil que a página do cliente imita: a conta do Instagram dos posts do link, senão a primeira conectada.
 * Só o que o Instagram já mostra em público (nome, @ e foto); a foto cai no logo da subconta e depois na inicial.
 */
function profileOf(s, entries) {
  const accounts = (s.socialAccounts || []).filter(account => account.provider === 'instagram');
  const used = new Set(entries.flatMap(entry => entry.post?.accountIds || []));
  const account = accounts.find(row => used.has(row.id)) || accounts[0];
  const logo = s.profile?.logoFileId ? (s.files || []).find(file => file.id === s.profile.logoFileId)?.data : '';
  const avatar = [account?.avatar, logo].find(src => /^https:\/\//.test(src || '')) || '';
  return { name: str(account?.name, 120) || str(s.profile?.name, 120), handle: str(account?.handle, 120), avatar: str(avatar, 1000) };
}

/** Tudo o que a página do cliente recebe. Nada fora desta lista sai do servidor. */
export function clientView(s, link, { now = Date.now() } = {}) {
  const settings = approvalSettingsOf(s);
  const entries = reach(s, link);
  let items = entries.map(entry => itemView(s, entry, settings));
  if (link.scope !== 'item') {
    if (settings.hideInProduction) items = items.filter(item => item.status !== 'production');
    if (settings.onlyPending) items = items.filter(item => item.status === 'waiting');
  }
  items.sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const themes = showsThemes(s, link) ? themesOf(s, link).map(demand => {
    const post = demand.postId && (s.socialPosts || []).find(row => row.id === demand.postId);
    return { key: `d:${demand.id}`, title: demand.title, date: demand.due, type: post?.type || 'post', caption: text(post?.summary, 2200),
      status: demand.themeApproval?.status || 'waiting', note: demand.themeApproval?.note || '' };
  }) : [];
  return { brand: str(s.profile?.name, 120), profile: profileOf(s, entries), zone: zoneOf(s), lang: link.lang, scope: link.scope, month: link.month, expires: link.expires,
    approvers: settings.approvers, themesNote: showsThemes(s, link) ? text(settings.themesNote, approvalLimits.themesNote) : '',
    items, themes, generatedAt: new Date(now).toISOString() };
}

/** As demandas que o link alcança e estão esperando o cliente (para "Enviado ao cliente"). */
export function linkReach(s, link) {
  return reach(s, link).filter(entry => (entry.post ? entry.post.status === 'in_review' : generalStatus(s, entry.demand) === 'waiting') && entry.demand)
    .map(entry => entry.demand.id);
}

// ---- Comandos -----------------------------------------------------------------------------------

function nameOf(settings, value) {
  const name = str(value, approvalLimits.name) || fail('Informe seu nome para registrar a decisão.');
  if (!settings.approvers.length) return name;
  return settings.approvers.find(row => lower(row) === lower(name)) || fail('Escolha seu nome na lista de quem aprova.');
}

function saveSettings(s, d, person) {
  if (person?.admin !== true) fail('Só administradores mudam as opções de aprovação.', 403);
  const settings = approvalSettingsOf(s), next = { ...settings };
  if (d.approvers !== undefined) {
    if (!Array.isArray(d.approvers)) fail('Envie os aprovadores numa lista.');
    const names = d.approvers.map(name => str(name, approvalLimits.approverName)).filter(Boolean);
    if (names.length === 1 || names.length > approvalLimits.approvers) fail(`Cadastre de 2 a ${approvalLimits.approvers} pessoas que aprovam, ou nenhuma.`);
    if (new Set(names.map(lower)).size !== names.length) fail('Há nomes repetidos entre quem aprova.');
    next.approvers = names;
  }
  for (const key of ['resetOnChange', 'showBriefing', 'onlyPending', 'hideInProduction', 'themes']) if (d[key] !== undefined) next[key] = d[key] === true;
  if (d.themesNote !== undefined) next.themesNote = text(d.themesNote, approvalLimits.themesNote);
  s.approvalSettings = next;
  return 'ok';
}

/** O item do link pela chave, já conferido: precisa estar ao alcance do link. */
function entryOf(s, link, key) {
  return reach(s, link).find(entry => entry.key === key) || fail('Este item não está neste link.', 404);
}

function decide(s, d, { add, now, uid, workspace }) {
  const link = plain(d.link), settings = approvalSettingsOf(s);
  const entry = entryOf(s, link, str(d.key, 120)), item = entry.post || entry.demand;
  const decision = ['approved', 'changes'].includes(d.decision) ? d.decision : fail('Escolha aprovar ou pedir ajuste.');
  const name = nameOf(settings, d.name);
  const kind = decision === 'changes' ? (Object.hasOwn(changeKinds, d.kind) ? d.kind : '') : '';
  const note = text(d.note, approvalLimits.note);
  if (decision === 'changes' && !note) fail('Conte o que precisa mudar.');
  const status = entry.post ? postStatus(entry.post) : generalStatus(s, entry.demand);
  if (status !== 'waiting') fail('Este item não está aguardando aprovação. Atualize a página.', 409);
  const record = recordOf(item), at = now();
  // Voltou para a aprovação depois de aprovado: rodada nova, e todos aprovam de novo.
  if (record.completeAt) Object.assign(record, { round: record.round + 1, since: record.round + 1, completeAt: '', late: false });
  if (Number(d.round) !== record.round) fail('Este conteúdo mudou. Atualize a página.', 409);
  const mine = record.decisions.filter(row => row.round === record.round && lower(row.name) === lower(name)).at(-1);
  if (mine?.decision === decision && mine.note === note) return entry.key;
  record.decisions.push({ round: record.round, name, decision, kind, note, at, linkId: str(link.id, 40) });
  if (record.decisions.length > approvalLimits.decisions) record.decisions.splice(0, record.decisions.length - approvalLimits.decisions);
  const said = kind ? `${changeKinds[kind]}: ${note}` : note;
  if (decision === 'changes') {
    record.round++;
    if (settings.resetOnChange) record.since = record.round;
    if (entry.post) socialCommand(s, { type: 'social-review', id: entry.post.id, actor: `${name} (cliente)`, data: { decision: 'rejected', note: said } }, { add, now });
    else clientMoveDemand(s, entry.demand, 'changes', { at, by: `${name} (cliente)`, note: said, uid, workspace });
    return entry.key;
  }
  const complete = settings.approvers.length ? !waitingFor(record, settings).length : true;
  if (!complete) return entry.key;
  record.completeAt = at;
  const by = `${(settings.approvers.length ? settings.approvers : [name]).join(', ')} (cliente)`.slice(0, 120);
  if (entry.post) {
    const when = Date.parse(entry.post.scheduleDate);
    if (Number.isFinite(when) && when >= Date.parse(at) - 60_000) {
      socialCommand(s, { type: 'social-review', id: entry.post.id, actor: by, data: { decision: 'approved', note } }, { add, now });
    } else {
      // Depois do horário marcado: nada sai sozinho. O post segue aguardando até a equipe escolher outra data.
      record.late = true;
      if (entry.demand) noticeDemandPeople(s, entry.demand, `Aprovado depois do horário: ${entry.demand.title}`, workspace,
        `${s.profile?.name || 'Cliente'} · escolha uma nova data para publicar`);
    }
  } else clientMoveDemand(s, entry.demand, 'approved', { at, by, uid, workspace });
  return entry.key;
}

function decideTheme(s, d, { now, uid, workspace }) {
  const link = plain(d.link), settings = approvalSettingsOf(s);
  if (!showsThemes(s, link)) fail('Este link não mostra temas.', 404);
  const key = str(d.key, 120), demand = themesOf(s, link).find(row => `d:${row.id}` === key) || fail('Este tema não está neste link.', 404);
  const decision = ['approved', 'changes'].includes(d.decision) ? d.decision : fail('Escolha aprovar ou pedir ajuste.');
  const name = nameOf(settings, d.name), note = text(d.note, approvalLimits.note);
  if (decision === 'changes' && !note) fail('Conte o que precisa mudar.');
  const at = now();
  demand.themeApproval = { status: decision, name, note, at };
  if (decision === 'changes') {
    clientComment(s, demand, { at, by: `${name} (cliente)`, text: `Tema: ${note}`, uid });
    noticeDemandPeople(s, demand, `Ajuste no tema: ${demand.title}`, workspace);
  } else {
    demand.updated = at;
  }
  return key;
}

function markSent(s, d, { now }) {
  const at = now();
  for (const id of linkReach(s, plain(d.link))) {
    const demand = s.demands.find(row => row.id === id);
    if (demand) demand.sentToClientAt = at;
  }
  return 'ok';
}

/** Depois de um comando que mexe em posts: um post que saiu da aprovação perde a marca de "aprovado depois do horário". */
export function settleApprovals(s) {
  for (const post of s.socialPosts || []) if (post.clientApproval?.late && post.status !== 'in_review') post.clientApproval.late = false;
}

const handlers = {
  'approval-settings-save': (s, { data, person }) => saveSettings(s, data, person),
  'client-approval-decide': (s, { data }, ctx) => decide(s, data, ctx),
  'client-theme-decide': (s, { data }, ctx) => decideTheme(s, data, ctx),
  'approval-sent': (s, { data }, ctx) => markSent(s, data, ctx)
};

/** Comandos da aprovação. `undefined` para tipos que não são daqui. */
export function approvalCommand(s, command, { add, now = () => new Date().toISOString(), uid = randomUUID, workspace } = {}) {
  if (!Object.hasOwn(handlers, command.type)) return undefined;
  return handlers[command.type](s, { ...command, data: plain(command.data) }, { add, now, uid, workspace });
}
