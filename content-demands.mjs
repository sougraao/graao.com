// Conteúdo automático dentro da Produção (spec 2026-12-08): a ponte entre o conteúdo e as demandas do fluxo de post.
// Abre demandas com `content`, grava o "Texto do post" na demanda e a legenda no post ligado, e devolve as linhas que a
// revisão da semana e os ganchos que funcionam já sabem ler. A Produção (production-model.mjs) guarda as regras.
import { contentHasText, noteDemand, openDemand, postOf, setPostCaption } from './production-model.mjs';
import { contentConfig, contentFormats, contentGoals, contentLimits as max, contentStepsOf, cardText, voiceIssues } from './ui/content-data.js';
import { stepOf } from './ui/production-data.js';
import { zonedIso, zonedParts } from './ui/social-data.js';
import { defaultBoard } from './ui/brand-data.js';

/** A versão da migração única da aba antiga para a Produção (content-migrate.mjs). */
export const CONTENT_MIGRATION = 'producao-1';

/** Quem age quando é a automação (aparece no histórico e, sem dono na equipe, como responsável). */
export const CONTENT_ACTOR = { id: 'Conteúdo automático', name: 'Conteúdo automático', admin: false };

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit = 240) => typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, limit) : typeof value === 'number' ? String(value) : '';
const line = (value, limit = 240) => str(value, limit).replace(/\s+/g, ' ');
const one = (value, options, fallback) => options.some(([id]) => id === value) ? value : fallback;
const list = (value, limit, size) => {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\n|,(?![^(]*\))/) : [];
  return [...new Set(items.map(item => line(String(item ?? ''), size)).filter(Boolean))].slice(0, limit);
};
const httpUrl = value => { try { const url = new URL(String(value || '').trim()); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href.slice(0, 600) : ''; } catch { return ''; } };
export const sourceList = value => (Array.isArray(value) ? value : []).map(item => ({ title: line(item?.title, 200), url: httpUrl(item?.url), date: line(item?.date, 20) }))
  .filter(item => item.url).slice(0, 12);
const slideList = value => (Array.isArray(value) ? value : []).map(item => ({ title: str(item?.title, max.slideTitle), text: str(item?.text, max.slideText), art: str(item?.art, max.art) }))
  .filter(item => item.title || item.text).slice(0, max.slides);
const zoneOf = s => s.profile?.timezone || 'America/Sao_Paulo';

/** O fluxo e as etapas do conteúdo, como objetos. `{ problem }` quando falta fluxo ou etapa. */
export function contentPlan(s, config = {}) {
  // Sem fluxo na config (a copy e a arte), vale o fluxo escolhido na pesquisa: as três olham as mesmas demandas.
  const ids = contentStepsOf(s.productionFlows, { ...config, flowId: config.flowId || contentConfig(s, 'research').flowId || '' });
  if (ids.problem) return ids;
  const flow = (s.productionFlows || []).find(row => row.id === ids.flowId);
  return { flow, entry: stepOf(flow, ids.entry), text: stepOf(flow, ids.text), art: stepOf(flow, ids.art), after: stepOf(flow, ids.after) };
}

/** O prazo que faz a etapa de entrada vencer amanhã às 10:00 no fuso da subconta (o prazo das etapas conta para trás). */
export function contentDue(flow, entryStepId, nowMs, zone) {
  const steps = flow?.steps || [], index = Math.max(0, steps.findIndex(step => step.id === entryStepId));
  const back = steps.slice(index + 1).reduce((sum, step) => sum + (Number(step.days) || 0), 0);
  const today = zonedParts(new Date(nowMs).toISOString(), zone);
  const day = new Date(Date.UTC(today.y, today.m - 1, today.d + 1 + back));
  return zonedIso({ y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate(), h: 10, mi: 0 }, zone);
}

/** Uma demanda de conteúdo pelo id ou pelo código (D-0042, 0042, 42). */
export function contentDemandOf(s, ref, { anyPost = false } = {}) {
  // anyPost: também a demanda de post feita à mão, que ainda não é de conteúdo (para o "Escrever com IA").
  const posts = new Set((s.productionFlows || []).filter(flow => flow.kind === 'post').map(flow => flow.id));
  const rows = (s.demands || []).filter(row => row.content || (anyPost && posts.has(row.flowId)));
  const text = String(ref ?? '').trim().toUpperCase(), number = /^(D-)?\d+$/.test(text) ? Number(text.replace('D-', '')) : NaN;
  const code = Number.isFinite(number) ? `D-${String(number).padStart(4, '0')}` : '';
  return rows.find(row => row.id === ref) || (code ? rows.find(row => row.code === code) : null) || fail(anyPost ? 'Demanda de post não encontrada.' : 'Demanda de conteúdo não encontrada.', 404);
}

/** Os campos do "Texto do post" (da IA ou da pessoa), validados. A legenda não entra: ela mora no post. */
export function cleanContent(prior = {}, d = {}, studio = {}) {
  const out = {};
  const take = (key, size) => { if (d[key] !== undefined) out[key] = str(d[key], size); };
  take('hook', max.hook); take('thesis', max.thesis);
  if (d.title !== undefined) out.title = line(d.title, max.title);
  if (d.format !== undefined) out.format = one(d.format, contentFormats, prior.format || 'carrossel');
  if (d.goal !== undefined) out.goal = one(d.goal, contentGoals, prior.goal || 'alcance');
  if (d.hooks !== undefined) out.hooks = list(d.hooks, 3, max.hook);
  if (d.slides !== undefined) out.slides = slideList(d.slides);
  if (d.sources !== undefined) out.sources = sourceList(d.sources);
  if (d.word !== undefined) {
    const word = line(d.word, 30).toUpperCase().replace(/^COMENTA\s+/, '');
    const freebie = (studio.profile?.freebies || []).find(item => item.word === word);
    out.word = freebie ? word : '';
    out.material = freebie ? freebie.material : '';
  }
  return out;
}

/** O "Texto do post" vazio de uma demanda nova, com o que vier por cima. */
export const freshContent = (extra = {}) => ({ origin: 'equipe', ai: true, textStep: '', writtenAt: '', adjustments: [], checks: [], pranchetaId: '', personCover: null, results: null,
  format: 'carrossel', goal: 'alcance', hooks: [], slides: [], sources: [], word: '', material: '', ...extra });

/**
 * Abre uma demanda de conteúdo na etapa de entrada (ou em `stepId`), com o post de rascunho e o prazo que não nasce
 * atrasado. A automação age como CONTENT_ACTOR; a tela e o chat, como a pessoa.
 */
export function openContentDemand(s, { title, briefing = '', content = {}, config = {}, stepId = '' }, ctx) {
  const plan = contentPlan(s, config);
  if (plan.problem) fail(`Não deu para abrir a demanda: ${plan.problem}.`, 409);
  const at = stepOf(plan.flow, stepId) || plan.entry;
  const person = ctx.person || CONTENT_ACTOR;
  const id = openDemand(s, { title: line(title, 200) || 'Post', briefing: str(briefing, 5000), flowId: plan.flow.id, quiet: true,
    due: contentDue(plan.flow, plan.entry.id, Date.parse(ctx.now()), zoneOf(s)) }, { ...ctx, person });
  const demand = s.demands.find(row => row.id === id);
  if (at.id !== demand.stepId) demand.stepId = at.id;
  // Marcada para a IA: a etapa do texto fica guardada desde já, e a demanda sem texto não passa dela (spec 4.3).
  demand.content = freshContent({ ...content, textStep: content.textStep || (content.ai !== false ? plan.text.id : '') });
  return demand;
}

/**
 * A marca padrão (Marketing → Marca), com a voz completa. Sem marca nenhuma, cria a padrão com o nome da subconta: é a
 * voz dela que diz à IA quem é a marca, o público e as palavras que a marca usa e evita.
 */
export function defaultBrand(s, { now, uid }) {
  let board = defaultBoard(s.brandBoards);
  if (!board) {
    const at = now();
    board = { id: uid(), created: at, updated: at, name: s.profile?.name || 'Marca', isDefault: true, logo: '', logoDark: '', colors: [], fonts: { heading: 'Inter', body: 'Inter' }, source: '' };
    s.brandBoards ||= [];
    s.brandBoards.push(board);
  }
  const voice = board.voice && typeof board.voice === 'object' && !Array.isArray(board.voice) ? board.voice : {};
  board.voice = { summary: '', audience: '', traits: [], use: [], avoid: [], example: '', ...voice };
  return board;
}

/** Grava o "Texto do post" na demanda e a legenda no post ligado. Sem post, anota no histórico. */
export function writeContentText(s, demand, fields = {}, ctx) {
  const studio = s.contentStudio || {};
  Object.assign(demand.content, cleanContent(demand.content, fields, studio));
  let captionSaved = false;
  if (fields.caption !== undefined) {
    captionSaved = setPostCaption(s, demand, str(fields.caption, max.caption), { ...ctx, person: ctx.person || CONTENT_ACTOR });
    if (!captionSaved && !postOf(s, demand)) noteDemand(s, demand, 'crie o post de novo para receber a legenda', { ...ctx, person: ctx.person || CONTENT_ACTOR });
  }
  const caption = postOf(s, demand)?.summary || '';
  demand.content.checks = voiceIssues(cardText({ ...demand.content, title: demand.content.title || demand.title, caption }), defaultBoard(s.brandBoards)?.voice?.avoid || []);
  return { captionSaved };
}

/** Em que coluna da revisão da semana a demanda está (ideias, texto, aprovado, pronto ou postado). */
export const contentColumn = (s, demand) => {
  const flow = (s.productionFlows || []).find(row => row.id === demand.flowId);
  const steps = flow?.steps || [], at = id => steps.findIndex(step => step.id === id);
  let stage = '';
  for (const step of steps) { if (step.marker) stage = step.marker; if (step.id === demand.stepId) break; }
  if (stage === 'published') return 'posted';
  const plan = contentStepsOf(s.productionFlows, { flowId: demand.flowId, textStep: demand.content?.textStep });
  if (plan.problem) return 'ready';
  const here = at(demand.stepId);
  if (here < at(plan.text)) return 'ideas';
  if (here === at(plan.text)) return 'review';
  if (here === at(plan.art)) return 'approved';
  return 'ready';
};

/** Demandas de conteúdo e cards antigos (sem `migratedTo`) no formato que weeklyReview e provenHooks leem. */
export function contentRows(s) {
  const rows = (s.demands || []).filter(demand => demand.content).map(demand => {
    const column = contentColumn(s, demand), post = postOf(s, demand), moved = demand.history?.findLast?.(entry => entry.from !== entry.to)?.at;
    return { id: demand.id, number: demand.code, title: demand.title, hook: demand.content.hook || '', word: demand.content.word || '', format: demand.content.format || 'carrossel', column,
      postedAt: column === 'posted' ? String(demand.closedAt || demand.updated || '').slice(0, 10) : '', link: post?.results?.find?.(row => row.url)?.url || '',
      results: demand.content.results || null, created: demand.created, updated: demand.updated, movedAt: moved || demand.updated || demand.created, radarId: demand.content.radarId || '' };
  });
  return [...rows, ...(s.contentCards || []).filter(card => !card.migratedTo)];
}

/** A demanda como a IA e o chat a veem. */
export function postView(demand, post, s) {
  const flow = (s?.productionFlows || []).find(row => row.id === demand.flowId);
  const c = demand.content || {};
  return {
    code: demand.code, title: c.title || demand.title, step: stepOf(flow, demand.stepId)?.name || '', due: demand.due, format: c.format, goal: c.goal, heat: c.heat ?? null,
    word: c.word, material: c.material, thesis: c.thesis, hook: c.hook, hooks: c.hooks, slides: c.slides, caption: post?.summary || '', sources: c.sources,
    adjustments: (c.adjustments || []).filter(item => !item.done).map(item => item.note), checks: c.checks || [], hasText: s ? contentHasText(s, demand) : undefined
  };
}
