// Conteúdo automático dentro da Produção (spec 2026-12-08, 8): a migração única de quem já usava a aba antiga. A voz vai
// para a marca padrão, os cards abertos viram demandas do Post para redes e as automações passam a olhar demandas. Nada é
// apagado: os cards ficam, com `migratedTo`. Roda em execute() (model.mjs), antes do comando, até terminar.
import { CONTENT_ACTOR, CONTENT_MIGRATION, contentPlan, defaultBrand, openContentDemand, writeContentText } from './content-demands.mjs';
import { noteDemand } from './production-model.mjs';
import { artImageModes, artQualities, contentFormats, flowDrafts } from './ui/content-data.js';
import { eachStep } from './ui/workflow-data.js';

export { CONTENT_MIGRATION };

const plain = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const text = (value, limit = 2000) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const words = value => (Array.isArray(value) ? value : []).map(item => text(String(item ?? ''), 120)).filter(Boolean);
const one = (value, options, fallback) => options.some(([id]) => id === value) ? value : fallback;
// A coluna do card antigo e a etapa do fluxo de post onde a demanda entra.
const OPEN = { ideas: 'entry', review: 'text', approved: 'art', ready: 'after' };
const isOpen = card => Boolean(OPEN[card?.column]) && !card.migratedTo;
// Os nomes das colunas antigas, para a nota da automação que não tem par na Produção.
const COLUMNS = { ideas: 'Ideias', review: 'Texto para aprovar', approved: 'Aprovado, fazer arte', ready: 'Pronto para postar', posted: 'Postado', archived: 'Arquivo' };
const columnName = id => COLUMNS[id] || String(id || 'qualquer coluna');
const formatName = id => contentFormats.find(([key]) => key === id)?.[1] || String(id);

/**
 * Migra o que falta. `null` quando já migrou, ou quando há card aberto ou automação com gatilho de card e ainda não há
 * fluxo de post (espera o próximo comando, quando a Produção já tiver o fluxo: o filtro da pessoa não se perde). Sem
 * `run`: a migração não dispara automações.
 */
export function migrateContent(s, { add, now, uid, workspace = 'demo' }) {
  if (s.contentStudio?.migrated === CONTENT_MIGRATION) return null;
  const studio = plain(s.contentStudio);
  const cards = Array.isArray(s.contentCards) ? s.contentCards : [];
  const plan = contentPlan(s, {});
  const cardTriggers = (s.workflows || []).some(flow => (flow.triggers || []).some(trigger => trigger.type === 'content_card_moved'));
  if ((cards.some(isOpen) || cardTriggers) && plan.problem) return null;
  const ctx = { add, now: typeof now === 'function' ? now : () => new Date().toISOString(), uid, workspace, person: CONTENT_ACTOR };
  moveVoice(s, plain(studio.profile), ctx);
  let demands = 0;
  for (const card of cards.filter(isOpen)) {
    // Erro num card (o planejador cheio, por exemplo) fica no card e a migração segue; o próximo comando tenta de novo.
    try { migrateCard(s, card, plan, ctx); delete card.migrateError; demands++; }
    catch (error) { card.migrateError = String(error?.message || 'não deu para migrar').slice(0, 300); }
  }
  const workflows = migrateFlows(s, studio, plan);
  if (!cards.some(isOpen)) {
    s.contentStudio ||= {};
    s.contentStudio.migrated = CONTENT_MIGRATION;
  }
  return { demands, workflows };
}

/** Quem é a marca, o público e as palavras: para a voz da marca padrão, só onde a marca não tem (listas somadas). */
function moveVoice(s, profile, ctx) {
  const about = text(profile.about), audience = text(profile.audience), use = words(profile.use), avoid = words(profile.avoid);
  if (!about && !audience && !use.length && !avoid.length) return;
  const { voice } = defaultBrand(s, ctx);
  if (!voice.summary && about) voice.summary = about;
  if (!voice.audience && audience) voice.audience = audience;
  voice.use = [...new Set([...words(voice.use), ...use])];
  voice.avoid = [...new Set([...words(voice.avoid), ...avoid])];
}

/** Um card aberto vira demanda na etapa da coluna dele, com o texto, a legenda no post e a arte da Prancheta. */
function migrateCard(s, card, plan, ctx) {
  const written = Boolean(card.caption || card.slides?.some(slide => slide?.title || slide?.text));
  const sources = Array.isArray(card.sources) ? card.sources : [];
  const briefing = [text(card.thesis), sources.length && ['Fontes:', ...sources.map(src => `- ${src.title || 'fonte'}${src.date ? ` (${src.date})` : ''}: ${src.url}`)].join('\n')]
    .filter(Boolean).join('\n');
  const content = {
    origin: card.radarId ? 'pesquisa' : 'equipe', ai: card.column === 'ideas', radarId: card.radarId || '', topic: card.topic || '', heat: card.heat ?? null,
    title: card.title || '', hook: card.hook || '', thesis: card.thesis || '', hooks: card.hooks || [], slides: card.slides || [], sources, format: card.format || 'carrossel',
    goal: card.goal || 'alcance', word: card.word || '', material: card.material || '', personCover: card.personCover ?? null, pranchetaId: card.pranchetaId || '',
    adjustments: card.adjustments || [], checks: card.checks || [], textStep: written ? plan.text.id : '', writtenAt: card.writtenAt || '', late: card.late || '',
    ...(card.artCheck ? { artCheck: card.artCheck } : {}), ...(card.pranchetaId ? { artStep: plan.art.id } : {})
  };
  const demand = openContentDemand(s, { title: card.title || `Card ${card.number}`, briefing, content, config: { flowId: plan.flow.id }, stepId: plan[OPEN[card.column]].id }, ctx);
  // Marcado na hora: se a legenda falhar depois, o card não vira uma segunda demanda.
  card.migratedTo = demand.id;
  if (card.caption) writeContentText(s, demand, { caption: card.caption }, ctx);
  noteDemand(s, demand, `veio do card #${card.number} do conteúdo automático`, ctx);
  for (const file of s.pranchetaFiles || []) if (file.contentCardId === card.id) file.contentDemandId = demand.id;
}

/** Os formatos do perfil antigo como uma das opções da copy ("carrossel,post-unico"); outra combinação, todos (''). */
function formatsKey(formats) {
  const chosen = contentFormats.map(([id]) => id).filter(id => (Array.isArray(formats) ? formats : []).includes(id)).join(',');
  return ['carrossel', 'carrossel,post-unico', 'post-unico', 'reels'].includes(chosen) ? chosen : '';
}

/** As automações passam a olhar demandas: gatilhos de card viram "Demanda mudou de etapa", e os passos ganham as opções. */
function migrateFlows(s, studio, plan) {
  const drafts = flowDrafts(), sources = plain(studio.sources), profile = plain(studio.profile), art = plain(studio.art);
  const column = { ideas: 'entry', review: 'text', approved: 'art', ready: 'after' };
  const stepFor = to => plan.problem ? null : to === 'posted' ? plan.flow.steps.find(step => step.marker === 'published') : column[to] ? plan[column[to]] : null;
  const body = key => drafts[key]?.steps.find(step => step.type === 'internal_notification')?.config.body || '';
  let changed = 0;
  for (const flow of s.workflows || []) {
    const before = JSON.stringify([flow.triggers, flow.steps, flow.active]);
    for (const trigger of flow.triggers || []) {
      if (trigger.type !== 'content_card_moved') continue;
      const from = plain(trigger.config), target = flow.contentFlow === 'art' ? plan.art || null : stepFor(String(from.to || ''));
      // O que a Produção não tem (a coluna Arquivo, o filtro de formato): a automação da pessoa fica desligada com a nota.
      const lost = flow.contentFlow ? '' : !target ? `a coluna "${columnName(from.to)}"` : from.format ? `o formato "${formatName(from.format)}"` : '';
      if (lost) { flow.active = false; flow.migrationNote = `Desligada na mudança do conteúdo para a Produção: o gatilho antigo olhava ${lost}, que a demanda não tem. Revise o gatilho e publique de novo.`; }
      trigger.type = 'demand_moved';
      trigger.config = target ? { flowId: plan.flow.id, to: target.id } : flow.contentFlow === 'art' ? { to: 'post-design' } : {};
      // "Descartado" não existe na Produção: sem etapa, o fluxo fica desligado até a pessoa escolher.
      if (!target && flow.contentFlow !== 'art') flow.active = false;
    }
    eachStep(flow.steps || [], step => {
      step.config = plain(step.config);
      const c = step.config;
      if (step.type === 'content_research' && flow.contentFlow === 'research') {
        for (const field of ['terms', 'sites', 'youtube', 'reddit', 'instagram']) if (!c[field] && words(sources[field]).length) c[field] = words(sources[field]).join('\n');
        if (!c.avoid && text(sources.avoid)) c.avoid = text(sources.avoid, 1500);
      }
      if (step.type === 'content_write' && flow.contentFlow === 'write') {
        if (!(Number(c.count) >= 1)) c.count = Math.min(5, Math.max(1, Math.round(Number(profile.postsPerDay)) || 2));
        if (c.formats === undefined) c.formats = formatsKey(profile.formats);
      }
      if (step.type === 'content_art' && c.demand === undefined) {
        // A imagem com IA é paga: só continua gerando quem tinha dado a permissão às automações.
        step.config = { demand: '{{trigger.demandId}}', images: art.paidAuto ? one(c.images || art.images, artImageModes, 'none') : 'none',
          quality: one(c.quality || art.quality, artQualities, 'medium'), ...(c.stopOnError !== undefined ? { stopOnError: c.stopOnError } : {}) };
      }
      if (step.type === 'internal_notification' && body(flow.contentFlow) && /Conteúdo automático|card/.test(c.body || '')) c.body = body(flow.contentFlow);
    });
    if (JSON.stringify([flow.triggers, flow.steps, flow.active]) !== before) changed++;
  }
  return changed;
}
