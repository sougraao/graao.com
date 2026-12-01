// Catálogo da produção, usado pelo servidor e pelas telas: fases, marcas, modelos de fluxo, prazos por etapa e vez.
import { zonedParts, zonedIso } from './social-data.js';

export const productionPhases = [['todo', 'A fazer'], ['doing', 'Produzindo'], ['approval', 'Aprovação'], ['done', 'Pronto']];
export const productionMarkers = [['client_approval', 'Aprovação do cliente'], ['scheduled', 'Agendado'], ['published', 'Publicado']];
export const markerPhase = { client_approval: 'approval', scheduled: 'done', published: 'done' };
export const productionLimits = { flows: 30, steps: 20, name: 40, maxDays: 60, demands: 3000, comments: 100, history: 100, keepClosed: 10, closedDays: 180, plan: 62, devicesPerPerson: 5, devices: 1000 };

const step = (id, name, phase, days, marker = '') => ({ id, name, phase, days, marker });
/** Os dois modelos que toda agência recebe (spec 4.2). Os ids são fixos. */
export function presetFlows() {
  const updated = new Date(0).toISOString();
  return [
    { id: 'flow-post', name: 'Post para redes', kind: 'post', archived: false, updated, steps: [
      step('post-pauta', 'Pauta', 'todo', 1), step('post-redacao', 'Redação', 'doing', 2), step('post-design', 'Design', 'doing', 2),
      step('post-revisao', 'Revisão', 'doing', 1), step('post-aprovacao', 'Aprovação do cliente', 'approval', 2, 'client_approval'),
      step('post-agendado', 'Agendado', 'done', 1, 'scheduled'), step('post-publicado', 'Publicado', 'done', 0, 'published')] },
    { id: 'flow-general', name: 'Demanda avulsa', kind: 'general', archived: false, updated, steps: [
      step('gen-briefing', 'Briefing', 'todo', 1), step('gen-producao', 'Produção', 'doing', 3), step('gen-revisao', 'Revisão', 'doing', 1),
      step('gen-aprovacao', 'Aprovação', 'approval', 2), step('gen-entregue', 'Entregue', 'done', 0)] },
  ];
}

const phases = productionPhases.map(p => p[0]);
const markerName = Object.fromEntries(productionMarkers);

/** Problemas de validação do fluxo (spec 4.1), em português. Lista vazia quer dizer que o fluxo é válido. */
export function flowProblems(flow) {
  const f = flow || {}, steps = Array.isArray(f.steps) ? f.steps : [], out = [], { name: maxName, steps: maxSteps, maxDays } = productionLimits;
  const tooLong = s => typeof s !== 'string' || !s.trim() || s.length > maxName;
  if (tooLong(f.name)) out.push(`O nome do fluxo precisa ter de 1 a ${maxName} caracteres.`);
  if (steps.length < 2) out.push('O fluxo precisa de ao menos 2 etapas.');
  if (steps.length > maxSteps) out.push(`O fluxo pode ter no máximo ${maxSteps} etapas.`);
  const ids = new Set();
  steps.forEach((s, i) => {
    const n = i + 1;
    if (ids.has(s?.id) || !s?.id) out.push(`A etapa ${n} tem um id repetido ou vazio.`);
    ids.add(s?.id);
    if (tooLong(s?.name)) out.push(`O nome da etapa ${n} precisa ter de 1 a ${maxName} caracteres.`);
    if (!phases.includes(s?.phase)) out.push(`A etapa ${n} tem uma fase inválida.`);
    if (!Number.isInteger(s?.days) || s.days < 0 || s.days > maxDays) out.push(`Os dias da etapa ${n} precisam ser um número inteiro de 0 a ${maxDays}.`);
    const marker = s?.marker || '';
    if (marker && !markerName[marker]) out.push(`A etapa ${n} tem uma marca inválida.`);
    else if (marker && f.kind !== 'post') out.push(`A marca "${markerName[marker]}" só vale em fluxos de post.`);
    else if (marker && s.phase !== markerPhase[marker]) out.push(`A marca "${markerName[marker]}" precisa ficar na fase "${phaseLabel(markerPhase[marker])}".`);
  });
  if (steps.length && steps[0]?.phase === 'done') out.push('A primeira etapa não pode estar na fase Pronto.');
  if (steps.length && steps[steps.length - 1]?.phase !== 'done') out.push('A última etapa precisa estar na fase Pronto.');
  for (const [m, label] of productionMarkers) if (steps.filter(s => s?.marker === m).length > 1) out.push(`A marca "${label}" só pode aparecer uma vez.`);
  if (f.kind === 'post') {
    const at = m => steps.findIndex(s => s?.marker === m);
    if (at('scheduled') < 0) out.push('O fluxo de post precisa de uma etapa com a marca "Agendado".');
    if (at('published') < 0) out.push('O fluxo de post precisa de uma etapa com a marca "Publicado".');
    else if (at('published') !== steps.length - 1) out.push('A marca "Publicado" precisa estar na última etapa.');
    if (at('client_approval') >= 0 && at('scheduled') >= 0 && at('client_approval') > at('scheduled')) out.push('A marca "Aprovação do cliente" precisa vir antes de "Agendado".');
  }
  return out;
}
const phaseLabel = p => productionPhases.find(x => x[0] === p)?.[1] || p;

export const stepOf = (flow, stepId) => (flow?.steps || []).find(s => s.id === stepId);

/** Prazo de cada etapa: o prazo final recuado, no calendário local da zona e na mesma hora local, pelos dias das etapas seguintes. */
export function stepDeadlines(flow, dueIso, zone = 'UTC') {
  const steps = flow?.steps || [], p = zonedParts(dueIso, zone), out = {};
  let back = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const day = new Date(Date.UTC(p.y, p.m - 1, p.d - back));
    out[steps[i].id] = zonedIso({ y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate(), h: p.h, mi: p.mi, s: p.s }, zone);
    back += Number(steps[i].days) || 0;
  }
  return Object.fromEntries(steps.map(s => [s.id, out[s.id]]));
}

/** A pessoa da vez: quem foi escolhido para a etapa ou, sem escolha, o responsável. Vazio na fase Pronto ou sem a etapa. */
export function turnOf(demand, flow) {
  const s = stepOf(flow, demand?.stepId);
  if (!s || s.phase === 'done') return '';
  return demand.people?.[s.id] || demand.owner || '';
}

/** late: já passou. today: hoje, no dia local. week: nos próximos 7 dias locais. later: o resto. */
export function dueBucket(iso, nowMs, zone = 'UTC') {
  const t = Date.parse(iso);
  if (t < nowMs) return 'late';
  const num = ms => { const p = zonedParts(new Date(ms).toISOString(), zone); return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 864e5); };
  const diff = num(t) - num(nowMs);
  return diff <= 0 ? 'today' : diff <= 7 ? 'week' : 'later';
}

// ---- Planejar o mês (spec 8) ---------------------------------------------------------------------

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/, DATE = /^(\d{4})-(\d{2})-(\d{2})$/, TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const pad = n => String(n).padStart(2, '0');

/** A equipe padrão do fluxo (spec 6.2): pessoa por etapa, só etapas do fluxo e ids em texto. */
export function teamOf(team, flow) {
  const given = team?.flows?.[flow?.id], out = {};
  if (!given || typeof given !== 'object') return out;
  for (const s of flow?.steps || []) if (typeof given[s.id] === 'string' && given[s.id].trim()) out[s.id] = given[s.id].trim().slice(0, 80);
  return out;
}

/** As datas pedidas: `dates` (podem repetir, para dois posts no mesmo dia) ou `weekdays` (0 = domingo). Ordenadas. */
function planDates(d, y, m) {
  if (Array.isArray(d.dates) && d.dates.length) {
    const out = d.dates.map(value => {
      const p = DATE.exec(String(value || ''));
      const ok = p && +p[1] === y && +p[2] === m && +p[3] >= 1 && +p[3] <= new Date(Date.UTC(y, m, 0)).getUTCDate();
      return ok ? `${p[1]}-${p[2]}-${p[3]}` : null;
    });
    return out.includes(null) ? null : out.sort();
  }
  const days = new Set((Array.isArray(d.weekdays) ? d.weekdays : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6));
  const out = [];
  for (let day = 1; day <= new Date(Date.UTC(y, m, 0)).getUTCDate(); day++) if (days.has(new Date(Date.UTC(y, m - 1, day)).getUTCDay())) out.push(`${y}-${pad(m)}-${pad(day)}`);
  return out;
}

/**
 * Prévia do Planejar o mês, usada pela tela e pelo comando `demand-plan`: o que será criado (data, prazo, título e equipe),
 * quantas datas já passaram e quantas demandas do cliente já caem no mês. `problem` vazio quer dizer que dá para criar.
 */
export function planPreview(s, data, nowMs = Date.now()) {
  const d = data && typeof data === 'object' ? data : {}, zone = s?.profile?.timezone || 'America/Sao_Paulo';
  const out = { items: [], skippedPast: 0, existingInMonth: 0, problem: '' };
  const say = text => { out.problem ||= text; return out; };
  const flow = (s?.productionFlows || []).find(f => f.id === d.flowId);
  const month = MONTH.exec(String(d.month || ''));
  if (!month) return say('Escolha o mês.');
  const y = +month[1], m = +month[2];
  out.existingInMonth = (s?.demands || []).filter(row => { const p = row.due && zonedParts(row.due, zone); return p && p.y === y && p.m === m; }).length;
  if (!flow) return say('Escolha um fluxo válido.');
  if (flow.archived) return say('Este fluxo está arquivado. Escolha outro para a demanda nova.');
  const time = TIME.exec(String(d.time || '10:00'));
  if (!time) return say('Informe o horário de publicação como HH:MM.');
  const dates = planDates(d, y, m);
  if (!dates) return say('Escolha datas do mês escolhido.');
  if (!dates.length) return say('Escolha os dias do mês.');
  const people = teamOf(s?.productionTeam, flow), titles = Array.isArray(d.titles) ? d.titles : [];
  const base = typeof d.titleBase === 'string' && d.titleBase.trim() ? d.titleBase.trim() : 'Post {n} · {dd/mm}';
  for (const date of dates) {
    const [, yy, mm, dd] = DATE.exec(date);
    const due = zonedIso({ y: +yy, m: +mm, d: +dd, h: +time[1], mi: +time[2] }, zone);
    if (Date.parse(due) <= nowMs) { out.skippedPast++; continue; }
    const n = out.items.length + 1, given = typeof titles[n - 1] === 'string' ? titles[n - 1].trim() : '';
    const title = (given || base.replaceAll('{n}', String(n)).replaceAll('{dd/mm}', `${dd}/${mm}`)).slice(0, 200);
    out.items.push({ date, due, title, people: { ...people } });
  }
  if (!out.items.length) return say('Todas as datas escolhidas já passaram.');
  if (out.items.length > productionLimits.plan) return say(`Planeje no máximo ${productionLimits.plan} demandas por vez.`);
  return out;
}
