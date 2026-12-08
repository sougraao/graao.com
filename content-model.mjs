// Conteúdo automático (Marketing → Conteúdo automático): o perfil de conteúdo, as pesquisas do dia e o quadro de
// cards da subconta, com as regras do kit Posts Automáticos: nada é postado sozinho, aprovar é da pessoa, nada é
// apagado (descartar vai para o arquivo) e toda correção pode virar lição. A IA nunca muda o estado direto: o
// servidor chama content-studio-ai.mjs e grava o resultado pelo comando interno `content-apply`.
import { brandLimits, brandVoicePrompt, defaultBoard } from './ui/brand-data.js';
import { artDocument, checkArt } from './content-art.mjs';
import { pranchetaFileRecord } from './prancheta-model.mjs';
import { mediaFile } from './media-model.mjs';
import { CONTENT_ACTOR, CONTENT_MIGRATION, contentColumn, contentDemandOf, contentPlan, contentRows, defaultBrand, freshContent, openContentDemand, postView as demandView, writeContentText } from './content-demands.mjs';
import { contentHasText, moveDemandTo, noteDemand, postOf } from './production-model.mjs';
import { stepOf } from './ui/production-data.js';
import { eachStep } from './ui/workflow-data.js';
import { artExtras, artImageModes, artQualities, cardText, contentConfig, interviewLeft, interviewQuestions, personModes, provenHooks, weeklyReview, columnName, contentColumns, contentFlows, reviewFlow, flowDrafts, contentFormats, contentGoals, contentLimits as max, topicKey, voiceIssues } from './ui/content-data.js';

export const contentCollections = ['contentRadars', 'contentCards'];

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit = 240) => typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, limit) : typeof value === 'number' ? String(value) : '';
const line = (value, limit = 240) => str(value, limit).replace(/\s+/g, ' ');
const plain = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const one = (value, options, fallback) => options.some(([id]) => id === value) ? value : fallback;
const list = (value, limit = max.list, size = 120) => {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\n|,(?![^(]*\))/) : [];
  return [...new Set(items.map(item => line(String(item ?? ''), size)).filter(Boolean))].slice(0, limit);
};
const lines = (value, limit = max.list, size = 300) => {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split('\n') : [];
  return [...new Set(items.map(item => line(String(item ?? ''), size)).filter(Boolean))].slice(0, limit);
};
const httpUrl = value => { try { const url = new URL(String(value || '').trim()); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href.slice(0, 600) : ''; } catch { return ''; } };
const clampScore = (value, top) => Math.max(0, Math.min(top, Math.round(Number(value) || 0)));
const DAY = 864e5;

/** A data de hoje (AAAA-MM-DD) e o dia da semana no fuso da subconta. */
export function today(zone = 'America/Sao_Paulo', at = Date.now()) {
  const make = timeZone => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' }).formatToParts(new Date(at)).map(part => [part.type, part.value]));
  let parts;
  try { parts = make(zone); } catch { parts = make('America/Sao_Paulo'); }
  const weekday = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'UTC' });
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday };
}
const zoneOf = s => s.profile?.timezone || 'America/Sao_Paulo';

/** A hora de agora no fuso da subconta, HH:MM. */
export function clockAt(zone = 'America/Sao_Paulo', at = Date.now()) {
  const make = timeZone => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
  try { return make(zone); } catch { return make('America/Sao_Paulo'); }
}
const minutesOf = time => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** Como no kit: rodou mais de 3 h depois do horário marcado na automação é "rodou atrasado"; devolve a hora de agora. */
export function lateAt(zone, scheduled, at = Date.now()) {
  const planned = minutesOf(scheduled), clock = clockAt(zone, at), current = minutesOf(clock);
  return planned !== null && current - planned > 180 ? clock : '';
}
const stamp = (now) => now();

// ---- Perfil, fontes e arte ----------------------------------------------------------------------

export const studioDefaults = () => ({
  profile: { about: '', audience: '', offer: '', handle: '', cta: '', vocative: '', tone: '', use: [], avoid: [], forbidden: '', hooks: '', notes: '',
    freebies: [], postsPerDay: 2, formats: ['carrossel', 'post-unico', 'reels'], lessons: [],
    // Da entrevista do kit: o objetivo do perfil, "eu" ou "nós", os perfis que a pessoa admira e o post que mais deu certo.
    aim: '', person: '', admired: [], bestPost: '', interview: { skipped: [], done: false } },
  sources: { terms: [], sites: [], youtube: [], reddit: [], instagram: [], avoid: '' },
  // Imagem com IA é paga: nenhuma por padrão, e as automações só geram com `paidAuto` (o "pode" da pessoa).
  // `style`, `cover` e `never` são o estilo visual da conta (o estilo/visual.md do kit); `extras`, os enfeites permitidos.
  art: { images: 'none', quality: 'medium', paidAuto: false, style: '', cover: '', never: [], extras: [], person: 'no', photos: [], references: [], styleTest: { fileId: '', at: '', confirmed: '' } },
  // As revisões da semana que a pessoa gravou (as decisões), da mais antiga para a mais nova.
  reviews: [],
  aiKey: null, seq: 0, runs: {},
  // Subconta nova não tem nada da aba antiga para levar à Produção (content-migrate.mjs).
  migrated: CONTENT_MIGRATION
});

/** O estúdio da subconta, com os campos que faltarem (subconta antiga ou estado novo). */
export function studioOf(s) {
  const fresh = studioDefaults();
  const studio = s.contentStudio && typeof s.contentStudio === 'object' ? s.contentStudio : (s.contentStudio = fresh);
  studio.profile = { ...fresh.profile, ...plain(studio.profile) };
  studio.sources = { ...fresh.sources, ...plain(studio.sources) };
  studio.art = { ...fresh.art, ...plain(studio.art) };
  studio.runs = plain(studio.runs);
  studio.reviews = Array.isArray(studio.reviews) ? studio.reviews : [];
  studio.seq = Number(studio.seq) || 0;
  s.contentRadars ||= [];
  s.contentCards ||= [];
  return studio;
}

/** Os campos que existem no estado da subconta (model.mjs: defaults e hydrate). */
export const contentDefaults = () => ({ contentStudio: studioDefaults(), contentRadars: [], contentCards: [] });

function cleanProfile(prior, d) {
  const p = { ...prior };
  const take = (key, size) => { if (d[key] !== undefined) p[key] = str(d[key], size); };
  take('offer', 1000); take('cta', 300); take('vocative', 60); take('tone', 300);
  take('forbidden', 600); take('hooks', 2000); take('notes', 2000); take('aim', 600); take('bestPost', max.answer);
  if (d.person !== undefined) p.person = ['eu', 'nos'].includes(d.person) ? d.person : '';
  if (d.admired !== undefined) p.admired = lines(d.admired, 10, 200);
  if (d.interview !== undefined) {
    const fields = new Set(interviewQuestions.map(item => item.field));
    const raw = plain(d.interview);
    p.interview = { skipped: list(raw.skipped, fields.size, 20).filter(field => fields.has(field)), done: raw.done === true };
  }
  if (d.handle !== undefined) p.handle = line(d.handle, 60);
  if (d.freebies !== undefined) {
    const seen = new Set();
    p.freebies = (Array.isArray(d.freebies) ? d.freebies : []).map(item => ({ word: line(item?.word, 30).toUpperCase(), material: line(item?.material, 200) }))
      .filter(item => item.word && item.material && !seen.has(item.word) && seen.add(item.word)).slice(0, max.freebies);
  }
  return p;
}
function cleanSources(prior, d) {
  const out = { ...prior };
  for (const key of ['terms', 'sites', 'youtube', 'reddit', 'instagram']) if (d[key] !== undefined) out[key] = lines(d[key], key === 'terms' ? 10 : max.list, 300);
  if (d.avoid !== undefined) out.avoid = str(d.avoid, 1500);
  return out;
}
function cleanArt(prior, d) {
  const out = { ...prior, images: one(d.images ?? prior.images, artImageModes, 'none'), quality: one(d.quality ?? prior.quality, artQualities, 'medium') };
  if (d.style !== undefined) out.style = str(d.style, max.style);
  if (d.cover !== undefined) out.cover = str(d.cover, max.style);
  if (d.never !== undefined) out.never = lines(d.never, max.never, 200);
  if (d.extras !== undefined) out.extras = list(d.extras, artExtras.length, 20).filter(id => artExtras.some(([key]) => key === id));
  if (d.person !== undefined) out.person = one(d.person, personModes, 'no');
  // O estilo mudou: o teste lado a lado confirmado antes não vale mais.
  if (['style', 'cover', 'never', 'extras'].some(key => JSON.stringify(out[key]) !== JSON.stringify(prior[key]))) out.styleTest = { ...plain(prior.styleTest), confirmed: '' };
  return out;
}

// ---- Teste de estilo (verificação 0 do kit) -----------------------------------------------------

const sampleSlides = [
  { title: 'Assim fica a capa da sua marca', text: 'Um teste do estilo, com texto de exemplo no lugar do post de verdade.' },
  { title: 'Um slide do meio', text: 'Título, texto, cores e fontes da marca, do jeito que a automação vai montar.' },
  { title: 'O último slide', text: 'Compare com as referências ao lado antes de ligar a arte automática.' }
];

/**
 * Monta na Prancheta a capa e dois slides de teste (o último card escrito, ou um texto de exemplo) ao lado das
 * referências da marca, sem IA e sem custo. A pessoa compara e confirma o estilo.
 */
function styleTest(s, studio, { add, now, workspace }) {
  const board = defaultBoard(s.brandBoards);
  const written = [...s.contentCards].filter(card => card.slides?.length && card.column !== 'archived').sort((a, b) => String(b.writtenAt || '').localeCompare(String(a.writtenAt || '')))[0];
  const slides = written ? [written.slides[0], ...written.slides.slice(1, -1).slice(0, 1), written.slides.at(-1)].filter((slide, index, rows) => rows.indexOf(slide) === index) : sampleSlides;
  const card = { number: 0, title: 'Teste de estilo', format: 'carrossel', word: written?.word || '', slides };
  const files = new Set((s.files || []).map(row => row.id));
  const photo = studio.art.person !== 'no' ? studio.art.photos.find(id => files.has(id)) : '';
  const art = artDocument(card, { board, handle: studio.profile.handle, images: photo ? [{ slide: 0, src: `/m/${workspace}/${photo}` }] : [], logo: board?.logo || '', extras: studio.art.extras });
  const { document } = art;
  const frame = Object.values(document.nodes).find(node => node.type === 'FRAME');
  frame.name = 'Teste de estilo';
  // As referências num quadro ao lado, cada uma no tamanho de um slide.
  const references = studio.art.references.filter(id => files.has(id));
  if (references.length) {
    const id = 'referencias', children = [];
    references.forEach((ref, index) => {
      const key = `referencia-${index + 1}`;
      document.images[key] = `/m/${workspace}/${ref}`;
      // Coordenadas do filho são relativas ao quadro das referências.
      const node = { ...frame, id: `${id}-${index + 1}`, type: 'RECTANGLE', name: `Referência ${index + 1}`, parentId: id, x: index * 1080, y: 0, width: 1080, height: frame.height,
        fills: [{ type: 'IMAGE', imageId: key, scaleMode: 'FIT', opacity: 1, visible: true }] };
      for (const field of ['children', 'isCarousel', 'carouselPages', 'guides', 'clipsContent']) delete node[field];
      document.nodes[node.id] = node;
      children.push(node.id);
    });
    document.nodes[id] = { ...frame, id, name: 'Referências da marca', x: frame.width + 160, width: references.length * 1080, children, fills: [] };
    for (const field of ['isCarousel', 'carouselPages', 'guides']) delete document.nodes[id][field];
    document.pages[0].children.push(id);
  }
  document.name = 'Teste de estilo · conteúdo automático';
  const record = pranchetaFileRecord(s, { name: document.name, format: art.format, width: art.width, height: art.height, document, tags: ['Conteúdo automático', 'Teste de estilo'] });
  const file = add(s, 'pranchetaFiles', { ...record, updated: stamp(now), source: 'content-style' });
  studio.art.styleTest = { fileId: file.id, at: stamp(now), confirmed: '' };
  return file.id;
}

/**
 * Quem é a marca, o público e as palavras que a marca usa e evita moram na voz da marca padrão (Marketing → Marca). A
 * entrevista e o chat gravam lá; sem marca nenhuma, nasce a padrão com o nome da subconta.
 */
function writeVoice(s, d, ctx) {
  if (!['about', 'audience', 'use', 'avoid'].some(key => d[key] !== undefined)) return;
  const board = defaultBrand(s, ctx), { voice } = board;
  if (d.about !== undefined) voice.summary = str(d.about, 600);
  if (d.audience !== undefined) voice.audience = line(d.audience, 300);
  if (d.use !== undefined) voice.use = list(d.use, brandLimits.words, brandLimits.word);
  if (d.avoid !== undefined) voice.avoid = list(d.avoid, brandLimits.words, brandLimits.word);
  board.updated = stamp(ctx.now);
}

/** O que falta para a IA escrever: sem quem é a marca e o público, ela inventaria. */
export function profileProblem(s) {
  // Quem é a marca e o público moram na voz da marca padrão (Marketing → Marca), não no conteúdo.
  const voice = defaultBoard(s.brandBoards)?.voice;
  return voice?.summary && voice?.audience ? '' : 'preencha quem é a marca e o público em Marketing → Marca';
}

/** A demanda de conteúdo cujo post já saiu: o texto, o ajuste e a legenda não mudam mais. */
const published = (s, demand) => contentColumn(s, demand) === 'posted' || postOf(s, demand)?.status === 'published';

// ---- Cards --------------------------------------------------------------------------------------

/** Um card pelo id ou pelo número (#12, "12" ou 12). */
export function cardOf(s, ref) {
  const cards = s.contentCards || [];
  const number = typeof ref === 'number' ? ref : /^#?\d+$/.test(String(ref || '').trim()) ? Number(String(ref).replace('#', '')) : NaN;
  return cards.find(card => card.id === ref) || (Number.isFinite(number) ? cards.find(card => card.number === number) : null) || fail('Card não encontrado.', 404);
}
const hasText = card => Boolean(card.caption || card.slides?.some(slide => slide.title || slide.text));
const remember = (card, text, now) => {
  (card.history ||= []).push({ at: stamp(now), text: line(text, 300) });
  if (card.history.length > max.history) card.history.splice(0, card.history.length - max.history);
  card.updated = stamp(now);
};
const sourceList = value => (Array.isArray(value) ? value : []).map(item => ({ title: line(item?.title, 200), url: httpUrl(item?.url), date: line(item?.date, 20) }))
  .filter(item => item.url).slice(0, 12);
const slideList = value => (Array.isArray(value) ? value : []).map(item => ({ title: str(item?.title, max.slideTitle), text: str(item?.text, max.slideText), art: str(item?.art, max.art) }))
  .filter(item => item.title || item.text).slice(0, max.slides);

/** Os campos de texto de um post (da IA ou da pessoa), validados. `freebies` decide se a palavra do "Comenta" vale. */
function postFields(d, studio, prior = {}) {
  const out = {};
  const take = (key, size) => { if (d[key] !== undefined) out[key] = str(d[key], size); };
  take('title', max.title); take('hook', max.hook); take('thesis', max.thesis); take('caption', max.caption);
  if (d.title !== undefined) out.title = line(d.title, max.title);
  if (d.format !== undefined) out.format = one(d.format, contentFormats, prior.format || 'carrossel');
  if (d.goal !== undefined) out.goal = one(d.goal, contentGoals, prior.goal || 'alcance');
  if (d.hooks !== undefined) out.hooks = list(d.hooks, 3, max.hook);
  if (d.slides !== undefined) out.slides = slideList(d.slides);
  if (d.sources !== undefined) out.sources = sourceList(d.sources);
  if (d.postAt !== undefined) out.postAt = /^\d{4}-\d{2}-\d{2}$/.test(String(d.postAt)) ? d.postAt : '';
  if (d.word !== undefined) {
    const word = line(d.word, 30).toUpperCase().replace(/^COMENTA\s+/, '');
    const freebie = studio.profile.freebies.find(item => item.word === word);
    out.word = freebie ? word : '';
    out.material = freebie ? freebie.material : '';
  }
  return out;
}
const check = (card, studio) => { card.checks = voiceIssues(cardText(card), studio.profile.avoid); };

function newCard(s, data, { now, uid }) {
  const studio = studioOf(s);
  if (s.contentCards.length >= max.cards) {
    // O quadro guarda até 600 cards: sai o arquivado mais antigo; sem arquivado, recusa.
    const oldest = s.contentCards.filter(card => card.column === 'archived').sort((a, b) => String(a.updated).localeCompare(String(b.updated)))[0];
    if (!oldest) fail('O quadro chegou a 600 cards. Descarte os antigos para abrir espaço.', 409);
    s.contentCards = s.contentCards.filter(card => card.id !== oldest.id);
  }
  studio.seq = Math.max(studio.seq, ...s.contentCards.map(card => card.number || 0)) + 1;
  const card = {
    id: uid(), number: studio.seq, column: 'ideas', title: '', format: studio.profile.formats[0] || 'carrossel', goal: 'alcance', heat: null,
    word: '', material: '', priority: false, thesis: '', hook: '', hooks: [], slides: [], caption: '', sources: [], origin: 'ideia da equipe',
    radarId: '', topic: '', adjustments: [], history: [], checks: [], pranchetaId: '', postAt: '', postedAt: '', link: '', writtenAt: '', late: '', artCheck: null,
    personCover: null, results: null, movedAt: stamp(now),
    created: stamp(now), updated: stamp(now), ...data
  };
  s.contentCards.push(card);
  return card;
}

const moveRules = {
  review: card => hasText(card) || fail('Este card ainda não tem texto. Peça para a IA escrever ou escreva o texto antes.', 409),
  approved: card => hasText(card) || fail('Só dá para aprovar um card com texto.', 409),
  posted: card => ['ready', 'approved', 'posted'].includes(card.column) || fail('Marque como postado um card aprovado ou pronto para postar.', 409),
  // Como no kit: só vai para Pronto para postar a arte que passou na conferência, sem erro.
  ready: (card, s) => {
    const verdict = artVerdict(s, card);
    if (verdict?.errors.length) fail(`A conferência da arte achou ${verdict.errors.length} erro(s). ${verdict.errors[0].text} Corrija na Prancheta e clique em "Conferir de novo".`, 409);
  }
};

/** A conferência da arte do card, lendo o documento salvo na Prancheta (null sem arte). */
/** A conferência da arte de agora: `holder` é o conteúdo da demanda (ou um card antigo), com o `pranchetaId`. */
export function artVerdict(s, holder) {
  const card = holder || {};
  const file = card.pranchetaId ? (s.pranchetaFiles || []).find(row => row.id === card.pranchetaId) : null;
  return file?.document ? checkArt(file.document, { files: (s.files || []).map(row => row.id) }) : null;
}
const keepVerdict = (card, verdict, now) => { card.artCheck = { at: stamp(now), errors: verdict.errors, warnings: verdict.warnings }; };

/** Move o card e avisa as automações ("Card de conteúdo mudou de coluna"). */
function moveCard(s, card, to, { why = '', now, run }) {
  if (!contentColumns.some(([id]) => id === to)) fail('Coluna desconhecida.');
  const from = card.column;
  if (from === to) return false;
  moveRules[to]?.(card, s);
  card.column = to;
  card.movedAt = stamp(now);
  if (to === 'archived') card.restoreTo = from;
  remember(card, `${why || `movido para ${columnName(to)}`} (coluna ${columnName(to)})`, now);
  run?.(s, 'content_card_moved', { contactId: '', cardId: card.id, number: String(card.number), title: card.title, format: card.format, from, to });
  return true;
}

// ---- Comandos ----------------------------------------------------------------------------------

/**
 * Os comandos `content-*` da tela e do chat (permissão: Marketing). `content-apply` e `content-art-file` são só do
 * servidor (fora de commandModules). `save` grava um fluxo pelo mesmo caminho das telas; `run` dispara gatilhos.
 */
export function contentCommand(s, command, { add, now, uid, run, save, workspace = 'demo' }) {
  const { type, id } = command;
  const d = plain(command.data);
  const studio = studioOf(s);
  const actor = line(command.actor, 80);
  // Quem age nas demandas: a pessoa da sessão (routes/action.mjs) ou, nos resultados do servidor, a automação.
  const who = plain(command.person);
  const person = type !== 'content-apply' && line(who.id, 80) ? { id: line(who.id, 80), name: line(who.name, 120), admin: who.admin === true } : CONTENT_ACTOR;
  const ctx = { add, now, uid, run, workspace, person };
  const by = text => actor ? `${text} por ${actor}` : text;
  // A chave de quem agiu (o servidor põe a da sessão): as rodadas pedidas e as automações usam a OpenAI dela.
  const key = d.aiKey && typeof d.aiKey === 'object' && typeof d.aiKey.session === 'string'
    ? { session: line(d.aiKey.session, 80), user: line(d.aiKey.user, 80), agency: line(d.aiKey.agency, 120) } : null;

  switch (type) {
    case 'content-settings': {
      // Marca → Conteúdo. O que é de cada automação fica nela, em Automações (content-automation-options).
      const profile = plain(d.profile), art = plain(d.art);
      if (d.sources !== undefined) fail('As fontes da pesquisa ficam na automação "Conteúdo · Pesquisa do dia", em Automações.');
      if (profile.postsPerDay !== undefined || profile.formats !== undefined) fail('Posts por dia e formatos ficam na automação "Conteúdo · Copy do dia", em Automações.');
      if (art.paidAuto !== undefined) fail('A imagem paga fica na automação "Conteúdo · Arte", em Automações.');
      if (d.profile !== undefined) {
        studio.profile = cleanProfile(studio.profile, profile);
        writeVoice(s, profile, ctx);
      }
      if (d.art !== undefined) studio.art = cleanArt(studio.art, art);
      if (key) studio.aiKey = key;
      return 'ok';
    }
    case 'content-idea': {
      // Uma ideia da equipe vira demanda em Pauta, marcada para a IA escrever.
      const title = line(d.title, max.title) || fail('Escreva a ideia.');
      const content = { origin: 'equipe', ...(d.format ? { format: one(d.format, contentFormats, 'carrossel') } : {}), ...(d.hook ? { hook: str(d.hook, max.hook) } : {}) };
      return openContentDemand(s, { title, briefing: str(d.notes ?? d.thesis, 5000), content, config: contentConfig(s, 'research') }, ctx).id;
    }
    case 'content-adopt': {
      // "Virar demanda": uma pauta da pesquisa que não virou demanda sozinha.
      const radar = s.contentRadars.find(row => row.id === d.radarId) || (d.radarId ? null : s.contentRadars.at(-1)) || fail('Pesquisa não encontrada.', 404);
      const index = Math.round(Number(d.index));
      const topic = radar.topics?.[index] || fail('Pauta não encontrada nesta pesquisa.', 404);
      const twin = sameTopic(s, topic.title, Date.now());
      if (twin) fail(`Esta pauta já virou demanda (${twin.code}).`, 409);
      return topicDemand(s, studio, radar, topic, contentConfig(s, 'research'), ctx).id;
    }
    case 'content-ai': {
      // "Escrever com IA" numa demanda de post: a copy do dia passa a escrevê-la quando estiver na etapa de entrada.
      const demand = (s.demands || []).find(row => row.id === (id || d.id)) || fail('Demanda não encontrada.', 404);
      if ((s.productionFlows || []).find(flow => flow.id === demand.flowId)?.kind !== 'post') fail('Só demandas de post podem ser escritas pela IA.', 409);
      const ai = d.ai !== false;
      demand.content = demand.content ? { ...demand.content, ai } : freshContent({ origin: 'equipe', ai });
      noteDemand(s, demand, ai ? 'marcada para a IA escrever' : 'a IA não escreve mais esta demanda', ctx);
      return demand.id;
    }
    case 'content-post': {
      // "Texto do post" editado pela pessoa: o texto na demanda, a legenda no post ligado. Post publicado não muda.
      const demand = contentDemandOf(s, id || d.id || d.code);
      if (published(s, demand)) fail('Este post já foi publicado: o texto não muda mais.', 409);
      // A capa com a foto da pessoa, demanda a demanda (vazio = como em Marca → Conteúdo).
      if (d.personCover !== undefined) demand.content.personCover = d.personCover === null || d.personCover === '' ? null : d.personCover === true;
      const { captionSaved } = writeContentText(s, demand, d, ctx);
      noteDemand(s, demand, d.caption !== undefined && !captionSaved && postOf(s, demand) ? 'texto do post editado; a legenda ficou como estava porque o post já está saindo' : 'texto do post editado', ctx);
      return demand.id;
    }
    case 'content-adjust': {
      // Pedido de ajuste: anota, traz a demanda de volta para a etapa do texto e (por padrão) pede a reescrita à IA.
      const demand = contentDemandOf(s, id || d.id || d.code);
      const note = str(d.note, max.note) || fail('Diga o que mudar no post.');
      if (!contentHasText(s, demand)) fail('Esta demanda ainda não tem texto para ajustar.', 409);
      if (demand.closedAt || published(s, demand)) fail('Post publicado não recebe ajuste.', 409);
      demand.content.adjustments = [...(demand.content.adjustments || []), { at: stamp(now), note, by: person.name || actor, done: false }].slice(-max.adjustments);
      const plan = contentPlan(s, { flowId: demand.flowId, textStep: demand.content.textStep });
      const steps = plan.flow?.steps || [], at = stepId => steps.findIndex(step => step.id === stepId);
      if (!plan.problem && at(demand.stepId) > at(plan.text.id)) moveDemandTo(s, demand, plan.text.id, `pedido de ajuste: ${note}`, ctx);
      else noteDemand(s, demand, `pedido de ajuste: ${note}`, ctx);
      if (d.rewrite !== false) queue(s, studio, { action: 'rewrite', demandId: demand.id, note }, key, now);
      return demand.id;
    }
    case 'content-lesson': {
      const rule = line(d.rule, 300) || fail('Escreva a regra da lição.');
      // Só correção que vale para sempre vira lição (a tela e o chat perguntam antes: "só este post ou para sempre?").
      // A demanda de onde a lição veio fica pelo código (D-0042), para a revisão mostrar.
      const from = d.demand !== undefined && d.demand !== null && d.demand !== '' ? contentDemandOf(s, String(d.demand).replace('#', '')).code : '';
      const lesson = { id: uid(), at: stamp(now), said: line(d.said, 300), rule, ...(from ? { demand: from } : {}) };
      studio.profile.lessons = [...studio.profile.lessons.filter(item => topicKey(item.rule) !== topicKey(rule)), lesson].slice(-max.lessons);
      return lesson.id;
    }
    case 'content-lesson-remove': {
      const before = studio.profile.lessons.length;
      studio.profile.lessons = studio.profile.lessons.filter(item => item.id !== (id || d.id));
      if (before === studio.profile.lessons.length) fail('Lição não encontrada.', 404);
      return 'ok';
    }
    case 'content-photo': {
      // Foto real da pessoa para as capas (até 5) ou arte de referência da marca para o teste de estilo (até 3). Fica em
      // Arquivos como pública: a Prancheta lê pelo endereço /m/.
      const reference = d.kind === 'reference';
      const key = reference ? 'references' : 'photos', limit = reference ? max.references : max.photos;
      if (studio.art[key].length >= limit) fail(reference ? `Guarde até ${limit} referências. Tire uma antes de mandar outra.` : `Guarde até ${limit} fotos. Tire uma antes de mandar outra.`, 409);
      const data = mediaFile(d.data);
      if (!/^data:image\/(png|jpe?g|webp);/.test(data)) fail('Mande uma foto em JPG, PNG ou WebP.');
      const file = add(s, 'files', { name: line(d.name, 120) || 'foto.webp', data, folder: '', public: true, source: reference ? 'content-reference' : 'content-person' });
      studio.art[key] = [...studio.art[key], file.id];
      return file.id;
    }
    case 'content-photo-remove': {
      const photo = String(id || d.id || '');
      const key = studio.art.photos.includes(photo) ? 'photos' : studio.art.references.includes(photo) ? 'references' : fail('Foto não encontrada.', 404);
      studio.art[key] = studio.art[key].filter(item => item !== photo);
      s.files = (s.files || []).filter(row => !(row.id === photo && ['content-person', 'content-reference'].includes(row.source)));
      return 'ok';
    }
    case 'content-style-test': return styleTest(s, studio, { add, now, workspace });
    case 'content-style-confirm': {
      if (!studio.art.styleTest?.fileId) fail('Monte o teste de estilo antes de confirmar.', 409);
      studio.art.styleTest = { ...studio.art.styleTest, confirmed: stamp(now) };
      return 'ok';
    }
    case 'content-check': {
      // Conferir de novo depois de corrigir na Prancheta: sem erro, a demanda na etapa da arte segue para a seguinte.
      const demand = contentDemandOf(s, id || d.id || d.code);
      const verdict = artVerdict(s, demand.content) || fail('Esta demanda ainda não tem arte na Prancheta.', 409);
      keepVerdict(demand.content, verdict, now);
      const note = verdict.errors.length ? `conferência da arte: ${verdict.errors.length} erro(s)` : `conferência da arte sem erro${verdict.warnings.length ? `, ${verdict.warnings.length} aviso(s) para olhar` : ''}`;
      afterArt(s, demand, verdict, note, ctx);
      return { errors: verdict.errors.length, warnings: verdict.warnings.length, step: stepOf((s.productionFlows || []).find(flow => flow.id === demand.flowId), demand.stepId)?.name || '' };
    }
    case 'content-results': {
      // Os números de um post publicado, anotados pela pessoa: curtidas e comentários (o engajamento do kit) e, se ela
      // tiver, salvamentos, compartilhamentos e visualizações.
      const demand = contentDemandOf(s, id || d.id || d.code);
      if (!published(s, demand)) fail('Anote os números depois que o post for publicado.', 409);
      const count = value => value === undefined || value === null || value === '' ? null : Math.max(0, Math.min(1e9, Math.round(Number(value)))) || 0;
      const results = { likes: count(d.likes), comments: count(d.comments), saves: count(d.saves), shares: count(d.shares), views: count(d.views), at: stamp(now) };
      if (results.likes === null && results.comments === null) fail('Anote pelo menos as curtidas ou os comentários.');
      demand.content.results = results;
      noteDemand(s, demand, `números anotados: ${results.likes ?? 0} curtidas, ${results.comments ?? 0} comentários`, ctx);
      return demand.id;
    }
    case 'content-review': {
      // A revisão da semana: as decisões que a pessoa tomou (até 3) e as notas, com o resumo dos números do dia.
      const decisions = lines(d.decisions, 3, 300);
      const notes = str(d.notes, 2000);
      if (!decisions.length && !notes) fail('Escreva pelo menos uma decisão para a semana que vem.');
      const week = weeklyReview({ cards: contentRows(s), radars: s.contentRadars, lessons: studio.profile.lessons });
      const summary = { posted: week.posted, average: week.average, reference: week.reference, best: week.best?.number ?? null, worst: week.worst?.number ?? null };
      const review = { id: uid(), at: stamp(now), decisions, notes, summary };
      studio.reviews = [...studio.reviews, review].slice(-max.reviews);
      return review.id;
    }
    case 'content-run': {
      const step = one(d.step, [['research'], ['write'], ['art']], '') || fail('Escolha a etapa: pesquisa, copy ou arte.');
      if (step !== 'art' && profileProblem(s)) fail(`Antes de rodar: ${profileProblem(s)}.`, 409);
      const item = { action: step };
      if (step !== 'art') {
        // As opções (fontes, quantas viram demanda, posts por dia, formatos) são as da automação, mesmo desligada.
        const name = step === 'research' ? 'Conteúdo · Pesquisa do dia' : 'Conteúdo · Copy do dia';
        if (!(s.workflows || []).some(row => row.contentFlow === step)) fail(`Crie a automação ${name} em Automações (Criar fluxo de trabalho → ${name}) antes de rodar.`, 409);
        item.options = contentConfig(s, step);
        if (step === 'research' && Number(d.topics) > 0) item.options.topics = Math.min(max.topics, Math.max(3, Number(d.topics)));
        if (step === 'write' && Number(d.count) > 0) item.options.count = Math.min(max.postsPerDay, Number(d.count));
      }
      if (step === 'art') {
        // "Montar arte agora" numa demanda com texto: as opções da automação de arte, com o que a pessoa escolheu por cima.
        const demand = contentDemandOf(s, id || d.demandId || d.id || d.code);
        if (!contentHasText(s, demand)) fail('Esta demanda ainda não tem texto para a arte.', 409);
        item.demandId = demand.id;
        item.options = { ...contentConfig(s, 'art'), ...(d.images ? { images: d.images } : {}), ...(d.quality ? { quality: d.quality } : {}) };
        noteDemand(s, demand, 'arte pedida', ctx);
      }
      queue(s, studio, item, key, now);
      return 'queued';
    }
    case 'content-setup': return setupFlows(s, studio, d, { save, key });
    case 'content-automation-options': return automationOptions(s, d);
    case 'content-art-file': {
      // Só do servidor: a imagem de um slide, pública para a Prancheta ler pelo endereço /m/<subconta>/<arquivo>.
      const file = add(s, 'files', { name: line(d.name, 120) || 'conteudo.webp', data: String(d.data || ''), folder: '', public: true, source: 'content' });
      const made = s.files.filter(row => row.source === 'content');
      const drop = new Set(made.slice(0, Math.max(0, made.length - max.contentFiles)).map(row => row.id));
      if (drop.size) s.files = s.files.filter(row => !drop.has(row.id));
      return file.id;
    }
    case 'content-apply': return applyContent(s, d, ctx);
    default: return undefined;
  }
}

/**
 * Uma rodada pedida na tela ou no chat: vai para a fila do servidor com a chave de quem pediu (ou de quem salvou o
 * perfil por último). Sem chave, o servidor grava o erro na rodada ("conecte a OpenAI"), que a tela e o chat mostram.
 */
/** A etapa (research, write ou art) começou: a tela mostra "Rodando…" e confere até o resultado chegar. */
export function markContentRun(s, step) {
  studioOf(s).runs[step] = { at: new Date().toISOString(), status: 'running', message: '' };
}

function queue(s, studio, item, key, now) {
  const aiKey = key || studio.aiKey || null;
  studio.runs[item.action === 'rewrite' ? 'write' : item.action] = { at: stamp(now), status: 'running', message: '' };
  (s.workflowOutbox ||= []).push({ kind: 'content', ...item, aiKey });
}

// ---- As três automações -------------------------------------------------------------------------

/** Os fluxos prontos de conteúdo, com a hora da pesquisa. Religar não duplica: cada um guarda `contentFlow`. */
export { flowDrafts };

const clock = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')) ? String(value) : '';
/** O horário da copy: vazio é "logo depois da pesquisa"; fixo, precisa ser depois dela. */
function writeTimeOf(value, researchTime) {
  if (!value) return '';
  const time = clock(value) || fail('Horário da copy no formato HH:MM, como 09:30.');
  if (minutesOf(time) <= minutesOf(researchTime)) fail(`A copy precisa rodar depois da pesquisa (${researchTime}).`);
  return time;
}

/**
 * As receitas do conteúdo que faltam, criadas de uma vez (pelo chat): só as que não existem (nenhum fluxo com aquele
 * `contentFlow`); as que existem ficam como a pessoa deixou. O lembrete da revisão nasce desligado.
 */
function setupFlows(s, studio, d, { save, key }) {
  if (!save) fail('Não foi possível criar as automações agora.', 500);
  const time = clock(d.time) || '07:00';
  const drafts = flowDrafts({ time, weekdays: d.weekdays === true, writeTime: writeTimeOf(d.writeTime, time) });
  if (key) studio.aiKey = key;
  const ids = {};
  for (const flow of [...contentFlows, reviewFlow]) {
    const prior = (s.workflows || []).find(row => row.contentFlow === flow.key);
    if (prior) { ids[flow.key] = prior.id; continue; }
    const active = flow.key === 'review' ? d.review === true && d.active !== false : d.active !== false;
    ids[flow.key] = save('workflows', { name: flow.name, active, ...structuredClone(drafts[flow.key]), contentFlow: flow.key, ...(key ? { aiKey: key } : {}) });
  }
  return ids;
}

/** O passo da automação do conteúdo, para mudar as opções dele (pelo chat). Sem a automação: 409. */
function recipeStep(s, key, type) {
  const name = [...contentFlows, reviewFlow].find(flow => flow.key === key).name;
  const flow = (s.workflows || []).find(row => row.contentFlow === key);
  let found = null;
  if (flow) eachStep(flow.steps || [], step => { if (!found && step.type === type) found = step; });
  if (!found) fail(`Crie a automação ${name} em Automações (Criar fluxo de trabalho → ${name}) antes de mudar as opções.`, 409);
  found.config ||= {};
  return { flow, step: found };
}

/** "Opções das automações" pelo chat: fontes da pesquisa, posts por dia e formatos da copy, imagens da arte, horário da copy. */
function automationOptions(s, d) {
  const changed = [];
  if (d.sources !== undefined) {
    const sources = plain(d.sources), { step } = recipeStep(s, 'research', 'content_research');
    for (const field of ['terms', 'sites', 'youtube', 'reddit', 'instagram']) {
      if (sources[field] !== undefined) step.config[field] = lines(sources[field], field === 'terms' ? 10 : max.list, 300).join('\n');
    }
    if (sources.avoid !== undefined) step.config.avoid = str(sources.avoid, 1500);
    changed.push('research');
  }
  if (d.count !== undefined || d.formats !== undefined) {
    const { step } = recipeStep(s, 'write', 'content_write');
    if (d.count !== undefined) {
      const count = Math.round(Number(d.count));
      if (!(count >= 1 && count <= max.postsPerDay)) fail(`Posts por dia: entre 1 e ${max.postsPerDay}.`);
      step.config.count = count;
    }
    if (d.formats !== undefined) {
      const formats = String(d.formats || '').split(',').map(item => item.trim()).filter(Boolean);
      if (formats.some(item => !contentFormats.some(([id]) => id === item))) fail('Formatos: carrossel, post-unico ou reels.');
      step.config.formats = formats.join(',');
    }
    changed.push('write');
  }
  if (d.images !== undefined || d.quality !== undefined) {
    const { step } = recipeStep(s, 'art', 'content_art');
    if (d.images !== undefined) step.config.images = one(d.images, artImageModes, '') || fail('Imagens com IA: none, cover ou all.');
    if (d.quality !== undefined) step.config.quality = one(d.quality, artQualities, '') || fail('Qualidade das imagens: low, medium ou high.');
    changed.push('art');
  }
  if (d.writeTime !== undefined) {
    const { flow } = recipeStep(s, 'write', 'content_write');
    const research = (s.workflows || []).find(row => row.contentFlow === 'research')?.triggers?.find(row => row.type === 'daily_schedule')?.config || {};
    const time = writeTimeOf(d.writeTime, research.time || '07:00');
    const frequency = research.frequency === 'weekdays' ? 'weekdays' : 'daily';
    flow.triggers = [time ? { id: flow.triggers?.[0]?.id || `t-${Date.now().toString(36)}`, type: 'daily_schedule', config: { frequency, time } }
      : { id: flow.triggers?.[0]?.id || `t-${Date.now().toString(36)}`, type: 'content_radar_ready', config: {} }];
    changed.push('write');
  }
  if (!changed.length) fail('Diga o que mudar: fontes, posts por dia, formatos, imagens, qualidade ou horário da copy.');
  return [...new Set(changed)];
}

// ---- O que a IA recebe ---------------------------------------------------------------------------

const profileFor = (s, studio) => {
  const { profile } = studio;
  const voice = defaultBoard(s.brandBoards)?.voice || {};
  return {
    name: s.profile?.name || '', handle: profile.handle, about: voice.summary || '', audience: voice.audience || '',
    offer: profile.offer, cta: profile.cta, vocative: profile.vocative, tone: profile.tone, use: voice.use || [], avoid: voice.avoid || [],
    forbidden: profile.forbidden, hooks: profile.hooks, notes: profile.notes, freebies: profile.freebies, formats: formatsOf(contentConfig(s, 'write').formats),
    aim: profile.aim, person: profile.person, admired: profile.admired, bestPost: profile.bestPost, provenHooks: provenHooks(contentRows(s)),
    lessons: profile.lessons.map(item => item.rule)
  };
};
const recentTitles = (rows, since) => rows.filter(row => Date.parse(row.created || 0) >= since).map(row => row.title).filter(Boolean).slice(-40);

/**
 * Pesquisa do dia: o perfil, as fontes (da ação da automação), o que já saiu (3 dias de pesquisa, 14 de posts) e
 * quantos assuntos. `config` é a configuração da ação `content_research`.
 */
export function researchRequest(s, config = {}, at = Date.now()) {
  const studio = studioOf(s);
  const problem = profileProblem(s);
  if (problem) return { problem };
  const { day, weekday } = today(zoneOf(s), at);
  return { request: {
    today: day, weekday, zone: zoneOf(s), topics: Math.min(max.topics, Math.max(3, Number(config.topics) || 7)),
    profile: profileFor(s, studio), sources: cleanSources(studioDefaults().sources, plain(config)), voice: brandVoicePrompt(defaultBoard(s.brandBoards)),
    recentTopics: s.contentRadars.filter(row => Date.parse(row.created || 0) >= at - 3 * DAY).flatMap(row => row.topics.map(topic => topic.title)).slice(-40),
    recentCards: recentTitles(contentRows(s), at - 14 * DAY)
  } };
}

/** Os formatos da ação da copy ("carrossel,post-unico"); vazio, os três. */
const formatsOf = value => {
  const chosen = String(value || '').split(',').map(item => item.trim()).filter(item => contentFormats.some(([key]) => key === item));
  return chosen.length ? chosen : contentFormats.map(([key]) => key);
};

/** O briefing da demanda que nasce de uma pauta: ângulo, gancho, cuidados, calor e as fontes com data. */
export function topicBriefing(topic) {
  const sources = (topic.sources || []).map(src => `- ${src.title || 'fonte'}${src.date ? ` (${src.date})` : ''}: ${src.url}`);
  return [topic.angle && `Ângulo: ${topic.angle}`, topic.hook && `Gancho sugerido: ${topic.hook}`, topic.care && `Cuidados: ${topic.care}`,
    Number.isFinite(topic.heat) && `Calor: ${topic.heat}`, sources.length && ['Fontes:', ...sources].join('\n')].filter(Boolean).join('\n');
}

/** A demanda de conteúdo (aberta, ou criada há até 14 dias) que já tem esta pauta. */
function sameTopic(s, title, at) {
  const wanted = topicKey(title);
  return (s.demands || []).find(row => row.content && (!row.closedAt || Date.parse(row.created || 0) >= at - 14 * DAY)
    && [row.content.topic, row.title].some(value => value && topicKey(value) === wanted));
}
const takenTopics = (s, at) => new Set([
  ...(s.demands || []).filter(row => row.content && (!row.closedAt || Date.parse(row.created || 0) >= at - 14 * DAY)).flatMap(row => [row.content.topic, row.title]),
  ...(s.contentCards || []).filter(card => !card.migratedTo && Date.parse(card.created || 0) >= at - 14 * DAY).flatMap(card => [card.topic, card.title])
].filter(Boolean).map(topicKey));

/** Uma pauta da pesquisa vira demanda na etapa de entrada (a palavra do "Comenta" só com material cadastrado). */
function topicDemand(s, studio, radar, topic, config, ctx) {
  const word = studio.profile.freebies.find(item => item.word === topic.word);
  return openContentDemand(s, { title: topic.title, briefing: topicBriefing(topic), config, content: { origin: 'pesquisa', radarId: radar.id, topic: topic.title, heat: topic.heat,
    angle: topic.angle, care: topic.care, hook: topic.hook, format: topic.format, sources: topic.sources, word: word ? word.word : '', material: word ? word.material : '' } }, ctx);
}


/**
 * Copy do dia: primeiro as demandas da etapa de entrada marcadas para a IA (prazo mais perto, depois o calor), depois as
 * pautas quentes da pesquisa de hoje que não viraram demanda; e quantos posts faltam para a meta da ação.
 */
export function writeRequest(s, config = {}, at = Date.now()) {
  const studio = studioOf(s);
  const problem = profileProblem(s);
  if (problem) return { problem };
  const plan = contentPlan(s, config);
  if (plan.problem) return { problem: plan.problem };
  const zone = zoneOf(s), { day, weekday } = today(zone, at);
  const goal = Math.min(max.postsPerDay, Math.max(1, Math.round(Number(config.count)) || 2));
  const written = (s.demands || []).filter(row => row.content?.writtenAt && today(zone, Date.parse(row.content.writtenAt)).day === day).length;
  const count = goal - written;
  if (count <= 0) return { done: `a meta de ${goal} post(s) de hoje já foi escrita` };
  const minHeat = config.minHeat !== undefined && config.minHeat !== '' && Number.isFinite(Number(config.minHeat)) ? Number(config.minHeat) : 60;
  const waiting = (s.demands || []).filter(row => row.content?.ai && !row.closedAt && row.flowId === plan.flow.id && row.stepId === plan.entry.id)
    .sort((a, b) => String(a.due).localeCompare(String(b.due)) || (b.content.heat ?? 0) - (a.content.heat ?? 0))
    .map(row => ({ id: `demand:${row.id}`, title: row.title, notes: row.briefing, hook: row.content.hook, angle: row.content.angle, care: row.content.care,
      heat: row.content.heat ?? null, format: row.content.format, word: row.content.word, sources: row.content.sources }));
  const taken = takenTopics(s, at);
  const radar = [...s.contentRadars].reverse().find(row => Date.parse(row.created || 0) >= at - 1.5 * DAY);
  const fresh = (radar?.topics || []).map((topic, index) => ({ topic, index })).filter(({ topic }) => topic.heat >= minHeat && !taken.has(topicKey(topic.title)))
    .map(({ topic, index }) => ({ id: `radar:${radar.id}#${index}`, title: topic.title, what: topic.what, why: topic.why, angle: topic.angle, hook: topic.hook,
      format: topic.format, word: topic.word, care: topic.care, heat: topic.heat, sources: topic.sources }));
  const candidates = [...waiting, ...fresh].slice(0, 12);
  if (!candidates.length) return { problem: 'sem pautas: rode a pesquisa do dia ou marque demandas em Pauta com "Escrever com IA"' };
  return { request: {
    today: day, weekday, count: Math.min(count, candidates.length), candidates, profile: { ...profileFor(s, studio), formats: formatsOf(config.formats) },
    voice: brandVoicePrompt(defaultBoard(s.brandBoards)),
    recent: contentRows(s).filter(row => row.column !== 'ideas').slice(-6).map(row => ({ title: row.title, word: row.word || '' }))
  } };
}

/** Ajuste: o card como está e o pedido da pessoa. */
/** Ajuste: a demanda como a IA a vê (com a legenda do post e os ajustes abertos) e o pedido da pessoa. */
export function rewriteRequest(s, demandId, note) {
  const studio = studioOf(s);
  const demand = (s.demands || []).find(row => row.id === demandId && row.content);
  if (!demand || !contentHasText(s, demand)) return { problem: 'demanda não encontrada ou sem texto' };
  return { request: { note: str(note, max.note), post: demandView(demand, postOf(s, demand), s), profile: profileFor(s, studio), voice: brandVoicePrompt(defaultBoard(s.brandBoards)) } };
}

/**
 * Arte: a demanda com texto, a marca (cores, fontes e logo), o estilo visual e quantas imagens gerar. A imagem com IA
 * é paga, então só sai quando a ação (ou a pessoa, no "Montar arte agora") pede: sem opção, nenhuma. Demanda sem
 * "Texto do post" (uma demanda manual, por exemplo) passa sem arte: `skip`.
 */
export function artRequest(s, demandId, options = {}) {
  const studio = studioOf(s);
  const demand = (s.demands || []).find(row => row.id === demandId);
  if (!demand) return { problem: 'demanda não encontrada' };
  if (!demand.content || !contentHasText(s, demand)) return { skip: 'demanda sem Texto do post' };
  const board = defaultBoard(s.brandBoards);
  // Capa com a foto real da pessoa (sem IA e sem custo): a demanda decide; sem escolha nela, vale Marca → Conteúdo.
  const photos = studio.art.photos.filter(photo => (s.files || []).some(row => row.id === photo));
  const personCover = studio.art.person !== 'no' && photos.length > 0 && (demand.content.personCover ?? studio.art.person === 'yes');
  const number = Number(String(demand.code).replace(/\D/g, '')) || 1;
  const personPhoto = personCover ? photos[(number - 1) % photos.length] : '';
  const voice = profileFor(s, studio);
  return { request: {
    post: demandView(demand, postOf(s, demand), s), number: demand.code, images: one(options.images, artImageModes, 'none'), quality: one(options.quality || studio.art.quality, artQualities, 'medium'),
    visual: { style: studio.art.style, cover: studio.art.cover, never: studio.art.never }, personPhoto,
    brand: { name: board?.name || s.profile?.name || '', colors: (board?.colors || []).map(({ role, hex }) => ({ role, hex })), fonts: board?.fonts || { heading: 'Inter', body: 'Inter' } },
    handle: studio.profile.handle || '', profile: { about: voice.about, audience: voice.audience }
  } };
}

/** Arte sem erro na conferência e a demanda na etapa da arte: segue para a etapa depois da arte. Senão, só anota. */
function afterArt(s, demand, verdict, note, ctx, config = {}) {
  const plan = contentPlan(s, { ...contentConfig(s, 'art'), ...config, flowId: demand.flowId, textStep: demand.content.textStep || config.textStep || '', ...(demand.content.artStep ? { artStep: demand.content.artStep } : {}) });
  if (!verdict.errors.length && !plan.problem && demand.stepId === plan.art.id) moveDemandTo(s, demand, plan.after.id, note, ctx);
  else noteDemand(s, demand, note, ctx);
}

/** O card como a IA e o chat o veem. */
export const postView = card => ({
  number: card.number, title: card.title, column: card.column, format: card.format, goal: card.goal, heat: card.heat, word: card.word, material: card.material,
  priority: card.priority, thesis: card.thesis, hook: card.hook, hooks: card.hooks, slides: card.slides, caption: card.caption, sources: card.sources,
  postAt: card.postAt, postedAt: card.postedAt, link: card.link, ...(card.late ? { writtenLate: card.late } : {}), ...(card.artCheck ? { artCheck: card.artCheck } : {}), adjustments: (card.adjustments || []).filter(item => !item.done).map(item => item.note), checks: card.checks || []
});

// ---- O resultado da IA no estado ----------------------------------------------------------------

function cleanTopic(raw) {
  const score = plain(raw?.score);
  const parts = { novelty: clampScore(score.novelty, 25), signal: clampScore(score.signal, 30), audience: clampScore(score.audience, 25), conversation: clampScore(score.conversation, 20) };
  return {
    title: line(raw?.title, max.title), what: str(raw?.what, 600), why: str(raw?.why, 400), sources: sourceList(raw?.sources), signals: str(raw?.signals, 400),
    score: parts, heat: parts.novelty + parts.signal + parts.audience + parts.conversation, angle: str(raw?.angle, 400), formula: line(raw?.formula, 120),
    hook: line(raw?.hook, max.hook), format: one(raw?.format, contentFormats, 'carrossel'), word: line(raw?.word, 30).toUpperCase(), care: str(raw?.care, 400)
  };
}

/** Grava a pesquisa, o texto, o ajuste ou a arte que a IA devolveu (comando interno `content-apply`). */
export function applyContent(s, d, ctx) {
  const { add, now, run } = ctx;
  const studio = studioOf(s);
  const done = (step, status, message = '') => { studio.runs[step] = { at: stamp(now), status, message: line(message, 300) }; };
  switch (d.action) {
    case 'research': {
      const raw = plain(d.radar);
      const topics = (Array.isArray(raw.topics) ? raw.topics : []).map(cleanTopic).filter(topic => topic.title && topic.sources.length).sort((a, b) => b.heat - a.heat).slice(0, max.topics);
      const { day } = today(zoneOf(s), Date.now());
      // O relatório das fontes (lidas, total e as que falharam) e o atraso ficam na pesquisa, para a tela e o chat avisarem.
      const report = plain(raw.sources_report);
      const count = value => Number.isInteger(value) && value >= 0 ? Math.min(value, 500) : null;
      const failed = (Array.isArray(report.failed) ? report.failed : []).map(item => ({ source: line(item?.source, 200), reason: line(item?.reason, 300) })).filter(item => item.source).slice(0, 20);
      const late = lateAt(zoneOf(s), d.scheduled, Date.now());
      const radar = add(s, 'contentRadars', { date: day, topics, origin: line(d.origin, 40) || 'automação', late, failed, sourcesRead: count(report.read), sourcesTotal: count(report.total),
        skipped: (Array.isArray(raw.skipped) ? raw.skipped : []).map(item => ({ title: line(item?.title, 200), reason: line(item?.reason, 300) })).filter(item => item.title).slice(0, 12),
        notes: str(raw.notes, 1200) });
      if (s.contentRadars.length > max.radars) s.contentRadars.splice(0, s.contentRadars.length - max.radars);
      // As mais quentes viram demandas na etapa de entrada: no máximo `maxIdeas`, com calor de pelo menos `ideaHeat`.
      const ideaHeat = d.ideaHeat !== undefined && d.ideaHeat !== '' && Number.isFinite(Number(d.ideaHeat)) ? Number(d.ideaHeat) : 70;
      const maxIdeas = Math.min(5, Math.max(0, Math.round(Number(d.maxIdeas ?? 3)) || 0));
      const taken = takenTopics(s, Date.now()), made = [];
      let blocked = '';
      for (const topic of topics) {
        if (made.length >= maxIdeas || topic.heat < ideaHeat || taken.has(topicKey(topic.title))) continue;
        try { made.push(topicDemand(s, studio, radar, topic, plain(d.config), ctx).code); taken.add(topicKey(topic.title)); }
        catch (error) { blocked = error.message; break; }
      }
      const warnings = [late ? `rodou atrasada, às ${late}` : '', failed.length ? `${failed.length} fonte(s) falharam` : ''].filter(Boolean).join(' · ');
      done('research', blocked ? 'error' : 'ok', [topics.length ? `${topics.length} pauta(s); a mais quente com calor ${topics[0].heat}` : 'nenhuma pauta com fonte',
        made.length ? `${made.length} demanda(s) em Pauta` : '', warnings, blocked].filter(Boolean).join('; '));
      run?.(s, 'content_radar_ready', { contactId: '', radarId: radar.id, date: day, topics: String(topics.length), best: topics[0]?.title || '', heat: String(topics[0]?.heat ?? 0), demands: made.join(', ') });
      return { radarId: radar.id, topics: topics.length, demands: made, best: topics[0]?.title || '', heat: topics[0]?.heat ?? 0 };
    }
    case 'write': {
      // Cada post escrito: o texto na demanda, a legenda no post, e a demanda vai para a etapa do texto (Redação).
      const plan = contentPlan(s, plain(d.config));
      if (plan.problem) { done('write', 'error', plan.problem); return { demands: [], problem: plan.problem }; }
      const steps = plan.flow.steps, at = stepId => steps.findIndex(step => step.id === stepId);
      const made = [];
      // Escrito atrasado: a automação rodou mais de 3 h depois do horário dela, ou veio de uma pesquisa de hoje atrasada.
      const { day: writeDay } = today(zoneOf(s), Date.now());
      const lateRadar = d.auto && s.contentRadars.some(row => row.date === writeDay && row.late);
      const late = lateAt(zoneOf(s), d.scheduled, Date.now()) || (lateRadar ? clockAt(zoneOf(s), Date.now()) : '');
      const written = late ? `texto escrito pela copy do dia, atrasado, às ${late}` : 'texto escrito pela copy do dia';
      for (const raw of (Array.isArray(d.posts) ? d.posts : []).slice(0, max.postsPerDay)) {
        const fields = plain(raw);
        const body = (Array.isArray(fields.slides) && fields.slides.some(slide => slide?.title || slide?.text)) || str(fields.caption, 10);
        if (!line(fields.title, max.title) || !body) continue;
        // Só pautas que a copy recebeu: post sem candidata conhecida é descartado (nada inventado).
        const candidate = String(raw?.candidate || '');
        let demand = candidate.startsWith('demand:') ? s.demands.find(row => row.id === candidate.slice(7) && row.content) : null;
        if (!demand && candidate.startsWith('radar:')) {
          const [radarId, index] = candidate.slice(6).split('#');
          const radar = s.contentRadars.find(row => row.id === radarId), topic = radar?.topics?.[Number(index)];
          if (topic) demand = sameTopic(s, topic.title, Date.now()) || topicDemand(s, studio, radar, topic, plain(d.config), ctx);
        }
        if (!demand) continue;
        writeContentText(s, demand, fields, ctx);
        Object.assign(demand.content, { textStep: plan.text.id, writtenAt: stamp(now), late });
        if (raw?.word && !demand.content.word) noteDemand(s, demand, `a palavra "${line(raw.word, 30)}" não tem material cadastrado: criar o material antes de postar`, ctx);
        if (demand.flowId === plan.flow.id && at(demand.stepId) < at(plan.text.id)) moveDemandTo(s, demand, plan.text.id, written, ctx);
        else noteDemand(s, demand, written, ctx);
        made.push(demand.code);
      }
      done('write', made.length ? 'ok' : 'error', made.length ? `${made.length} post(s) em ${plan.text.name}` : 'a IA não devolveu post com texto');
      return { demands: made };
    }
    case 'rewrite': {
      const demand = (s.demands || []).find(row => row.id === d.demandId && row.content);
      if (!demand) return { demands: [] };
      writeContentText(s, demand, plain(d.post), ctx);
      for (const item of demand.content.adjustments || []) item.done = true;
      noteDemand(s, demand, 'texto reescrito com o pedido de ajuste', ctx);
      done('write', 'ok', `${demand.code} reescrita`);
      return { demands: [demand.code] };
    }
    case 'art': {
      // A arte da demanda na Prancheta, ligada a ela; as imagens já estão em Arquivos (públicas).
      const demand = (s.demands || []).find(row => row.id === d.demandId && row.content);
      if (!demand) return { pranchetaId: '' };
      const config = plain(d.config);
      const board = defaultBoard(s.brandBoards);
      const images = (Array.isArray(d.images) ? d.images : []).map(item => ({ slide: Math.round(Number(item?.slide)), src: String(item?.src || '') }))
        .filter(item => Number.isInteger(item.slide) && item.slide >= 0 && /^\/m\/[\w-]+\/[\w-]+$/.test(item.src)).slice(0, max.slides);
      const c = demand.content;
      const view = { code: demand.code, number: demand.code, title: c.title || demand.title, format: c.format, slides: c.slides, hook: c.hook, thesis: c.thesis, word: c.word };
      const art = artDocument(view, { board, handle: studio.profile.handle, images, logo: board?.logo || '', extras: studio.art.extras });
      const record = pranchetaFileRecord(s, { name: art.document.name, format: art.format, width: art.width, height: art.height,
        document: art.document, tags: ['Conteúdo automático', demand.code] });
      const file = add(s, 'pranchetaFiles', { ...record, updated: stamp(now), source: 'content', contentDemandId: demand.id });
      const plan = contentPlan(s, { ...config, flowId: demand.flowId, textStep: c.textStep || '' });
      Object.assign(c, { pranchetaId: file.id, artStep: plan.problem ? '' : plan.art.id });
      const verdict = checkArt(art.document, { files: (s.files || []).map(row => row.id) });
      keepVerdict(c, verdict, now);
      const said = [`arte pronta na Prancheta: ${art.slides} slide(s), ${images.length} imagem(ns) com IA`];
      if (verdict.errors.length) said.push(`conferência da arte: ${verdict.errors.length} erro(s); corrija na Prancheta e clique em "Conferir de novo"`);
      afterArt(s, demand, verdict, said.join('; '), ctx, config);
      done('art', 'ok', `${demand.code}: arte na Prancheta`);
      return { pranchetaId: file.id, code: demand.code, slides: art.slides, images: images.length, errors: verdict.errors.length };
    }
    case 'skip': { done(one(d.step, [['research'], ['write'], ['art']], 'write'), 'ok', d.message); return 'ok'; }
    case 'error': {
      const step = one(d.step, [['research'], ['write'], ['art']], 'write');
      done(step, 'error', d.message);
      const card = d.cardId ? s.contentCards.find(row => row.id === d.cardId) : null;
      if (card) remember(card, `${step === 'art' ? 'a arte' : 'a IA'} não concluiu: ${line(d.message, 200)}`, now);
      const demand = d.demandId ? (s.demands || []).find(row => row.id === d.demandId && row.content) : null;
      if (demand) noteDemand(s, demand, `${step === 'art' ? 'a arte' : 'a IA'} não concluiu: ${line(d.message, 200)}`, ctx);
      return 'ok';
    }
    default: fail('Resultado de conteúdo desconhecido.');
  }
}

// ---- Resumo para o chat da subconta -------------------------------------------------------------

/** Quantos cards por coluna, o que espera a pessoa e se as automações estão ligadas. */
/** O resumo do conteúdo para o chat: demandas por etapa, o que espera na etapa do texto, a última pesquisa e as receitas. */
export function contentSummary(s) {
  const studio = studioOf(s);
  const plan = contentPlan(s, contentConfig(s, 'write'));
  const open = (s.demands || []).filter(row => row.content && !row.closedAt && !plan.problem && row.flowId === plan.flow.id);
  const steps = plan.problem ? [] : plan.flow.steps.filter(step => !step.marker || open.some(row => row.stepId === step.id))
    .map(step => ({ name: step.name, count: open.filter(row => row.stepId === step.id).length }));
  const radar = s.contentRadars.at(-1);
  const automations = Object.fromEntries(['research', 'write', 'art', 'review'].map(key => {
    const flow = (s.workflows || []).find(row => row.contentFlow === key);
    return [key, { exists: Boolean(flow), active: Boolean(flow?.active) }];
  }));
  return { steps, automations, problem: plan.problem || '',
    lastResearch: radar ? { date: radar.date, topics: radar.topics.length, best: radar.topics[0]?.title || '', heat: radar.topics[0]?.heat ?? 0, late: radar.late || '', failed: radar.failed?.length || 0 } : null,
    waiting: plan.problem ? [] : open.filter(row => row.stepId === plan.text.id).map(row => ({ code: row.code, title: row.title })).slice(0, 10),
    profileReady: !profileProblem(s), runs: studio.runs, interviewLeft: interviewLeft(studio.profile, defaultBoard(s.brandBoards)?.voice).length };
}
