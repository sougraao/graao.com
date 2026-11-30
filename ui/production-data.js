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
