// Demandas de produção da subconta (spec 5.1, 5.1.1, 5.2 e 6.2). model.mjs manda para cá os comandos `demand-*` e
// `production-team-save`. Quem age vem em `command.person` ({ id, name, admin }), que o servidor monta a partir da
// sessão (routes/action.mjs): nada do navegador vale.
import { mediaMime } from './media-model.mjs';
import { productionLimits, stepOf } from './ui/production-data.js';

export const productionCollections = ['demands'];

/** Os campos da produção no estado da subconta. Os fluxos são uma cópia dos da agência. */
export const productionDefaults = () => ({ productionFlows: [], productionFlowsVersion: '', productionTeam: { owner: '', flows: {} }, productionOutbox: [], demandSeq: 0 });

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit = 240) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const plain = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const thousands = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const DAY = 864e5;
const max = { id: 80, name: 120, title: 200, briefing: 5000, note: 1000, comment: 2000, files: 35 };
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
  if (item) item.at = at;
  else queue.push({ demandId, at });
}

/** Tira demandas do estado. Cada uma entra na fila, para a linha dela sair do índice. */
function dropDemands(s, ids, at) {
  const gone = new Set(ids);
  if (!gone.size) return;
  s.demands = s.demands.filter(row => !gone.has(row.id));
  for (const id of gone) enqueueDemand(s, id, at);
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

// ---- Comandos -----------------------------------------------------------------------------------

function createDemand(s, d, { add, now, person }) {
  const flow = flowOf(s, str(d.flowId, max.id)) || fail('Escolha um fluxo válido.');
  if (flow.archived) fail('Este fluxo está arquivado. Escolha outro para a demanda nova.');
  const first = flow.steps?.[0] || fail('Este fluxo não tem etapas.');
  const fields = { title: titleOf(d.title), due: dueOf(d.due), briefing: str(d.briefing, max.briefing), files: filesOf(s, d.files) };
  requireRoom(s);
  s.demandSeq = (Number(s.demandSeq) || 0) + 1;
  const at = now();
  const demand = add(s, 'demands', {
    code: `D-${String(s.demandSeq).padStart(4, '0')}`, ...fields, flowId: flow.id, stepId: first.id,
    owner: str(d.owner, max.id) || str(s.productionTeam?.owner, max.id) || person.id,
    people: teamPeople(s, flow, d.people), postId: '', postFailed: false, comments: [], history: [], batchId: '',
    created: at, updated: at, createdBy: person.id, closedAt: ''
  });
  record(demand, person, at, '', first.id, 'Demanda criada');
  enqueueDemand(s, demand.id, at);
  return demand.id;
}

/**
 * Edita só o que veio. Trocar o fluxo vale só na primeira etapa e para um fluxo do mesmo tipo (spec 5.2).
 * Trocar o dono só pelo dono atual ou por um administrador: senão bastaria virar dono para poder excluir.
 */
function editDemand(s, demand, d, { now, person }) {
  const next = {}, notes = [];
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
  Object.assign(demand, next);
  record(demand, person, at, from, demand.stepId, notes.join('; ') || 'Demanda editada');
  touch(s, demand, at);
  return demand.id;
}

/** Move para qualquer etapa do fluxo. Quem viu outra etapa de origem recebe 409 em vez de passar por cima (spec 5.2). */
function moveDemand(s, demand, d, { now, person }) {
  const from = str(d.from, max.id) || fail('Informe de qual etapa a demanda sai.');
  if (from !== demand.stepId) fail(CONFLICT, 409);
  const flow = flowOf(s, demand.flowId);
  const to = stepOf(flow, str(d.to, max.id)) || fail('Escolha uma etapa deste fluxo.');
  if (to.id === demand.stepId) return demand.id;
  const at = now();
  demand.stepId = to.id;
  // Numa demanda avulsa a fase Pronto fecha; num post quem fecha é a publicação.
  if (flow.kind === 'general') demand.closedAt = to.phase === 'done' ? demand.closedAt || at : '';
  record(demand, person, at, from, to.id, str(d.note, max.note));
  touch(s, demand, at);
  return demand.id;
}

// Sem entrada no histórico, de propósito (decisão R10): o próprio comentário já guarda quem e quando.
function commentDemand(s, demand, d, { now, uid, person }) {
  const text = str(d.text, max.comment) || fail('Escreva o comentário.');
  const at = now();
  demand.comments.push({ id: uid(), by: person.id, at, text, source: 'team' });
  touch(s, demand, at);
  return demand.id;
}

function deleteDemand(s, demand, { now, person }) {
  if (!person.admin && demand.owner !== person.id) fail('Só o responsável pela demanda ou um administrador pode excluí-la.', 403);
  dropDemands(s, [demand.id], now());
  return demand.id;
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
  'demand-delete': (s, { id }, ctx) => deleteDemand(s, demandOf(s, id), ctx),
  'production-team-save': (s, { data }) => saveTeam(s, data)
};

/**
 * Comandos da produção. Devolve o id que a tela foca, ou `undefined` para tipos que não são daqui.
 * `workspace` chega junto para quem precisar do id da subconta.
 */
export function productionCommand(s, command, { add, now, uid, workspace } = {}) {
  if (!Object.hasOwn(handlers, command.type)) return undefined;
  const result = handlers[command.type](s, { ...command, data: plain(command.data) }, { add, now, uid, workspace, person: actorOf(command) });
  retainDemands(s, Date.parse(now()));
  return result;
}
