// Conteúdo automático: o que o servidor e a tela compartilham. Os formatos, os limites, as etapas da Produção que o
// conteúdo usa e o teste da voz que confere cada texto que a IA escreve.

export const contentFormats = [['carrossel', 'Carrossel'], ['post-unico', 'Post único'], ['reels', 'Roteiro de Reels']];
export const formatName = id => contentFormats.find(([key]) => key === id)?.[1] || id;
export const contentGoals = [['alcance', 'Alcance'], ['comentario', 'Comentário'], ['venda', 'Venda']];
export const artImageModes = [['none', 'Nenhuma (fundo da marca)'], ['cover', 'Só a capa'], ['all', 'Uma por slide']];
// A pessoa aparece nas capas? (o kit pergunta antes de montar a arte). Com "sim", a capa usa uma foto real dela.
export const personModes = [['no', 'Não'], ['sometimes', 'Às vezes (eu escolho na demanda)'], ['yes', 'Sim, nas capas']];
// Elementos de enfeite que a arte só põe quando a pessoa marca (o kit proíbe o que não está nas referências da marca).
export const artExtras = [['bar', 'Barra de destaque acima do título da capa'], ['counter', 'Número do slide (01/08)'], ['swipe', '"deslize →" no rodapé'],
  ['pill', 'Botão "Comenta PALAVRA" no último slide']];
export const artQualities = [['medium', 'Média'], ['low', 'Baixa (mais barata)'], ['high', 'Alta']];
export const contentSteps = [['research', 'Pesquisa do dia'], ['write', 'Copy do dia'], ['art', 'Arte na Prancheta']];

export const contentLimits = {
  cards: 600, radars: 60, topics: 10, slides: 10, lessons: 60, freebies: 12, list: 12, history: 60, adjustments: 20,
  title: 200, hook: 200, style: 600, never: 12, photos: 5, references: 3, reviews: 26, answer: 1000, slideTitle: 160, slideText: 700, art: 600, caption: 3000, thesis: 400, text: 1500, note: 1000,
  postsPerDay: 5, contentFiles: 240
};

// As automações do conteúdo, receitas do "Criar fluxo de trabalho" em Automações. `key` fica no fluxo (contentFlow):
// é por ele que o chat acha a automação certa e não cria outra igual.
export const contentFlows = [
  { key: 'research', name: 'Conteúdo · Pesquisa do dia', summary: 'Todo dia no horário marcado, pesquisa as pautas, dá a nota de calor e abre as mais quentes como demandas em Pauta, em Produção → Post para redes.' },
  { key: 'write', name: 'Conteúdo · Copy do dia', summary: 'Quando a pesquisa fica pronta, escreve os posts do dia e leva as demandas para Redação, para a equipe revisar.' },
  { key: 'art', name: 'Conteúdo · Arte', summary: 'Quando uma demanda com texto entra em Design, monta a arte na Prancheta, confere e leva para Revisão.' }
];

// O lembrete da revisão da semana (receita 10 do kit): opcional, domingo às 18h, só avisa a equipe no chat interno.
export const reviewFlow = { key: 'review', name: 'Conteúdo · Lembrete da revisão', summary: 'Todo domingo às 18h, lembra a equipe de fazer a revisão da semana pelo chat da subconta.' };

/**
 * Os rascunhos das quatro automações do conteúdo. A copy roda logo depois da pesquisa (padrão) ou num horário fixo
 * depois dela (`writeTime`), como no kit: pesquisa às 9h, copy às 9h30.
 */
export function flowDrafts({ time = '07:00', weekdays = false, writeTime = '', artTrigger = null } = {}) {
  const frequency = weekdays ? 'weekdays' : 'daily';
  return {
    research: { triggers: [{ type: 'daily_schedule', config: { frequency, time } }],
      steps: [{ type: 'content_research', config: { topics: 7, maxIdeas: 3, ideaHeat: 70, stopOnError: true } }] },
    write: { triggers: [writeTime ? { type: 'daily_schedule', config: { frequency, time: writeTime } } : { type: 'content_radar_ready', config: {} }],
      steps: [{ type: 'content_write', config: { count: 2, minHeat: 60, stopOnError: true } },
        { type: 'internal_notification', config: { body: 'Posts para revisar em Produção → Post para redes: {{vars.demandas_escritas}}. Aprove arrastando para Design ou diga no chat "aprovo o texto da D-0042".' } }] },
    art: { triggers: [{ type: 'demand_moved', config: artTrigger ? { ...artTrigger } : { to: 'post-design' } }],
      steps: [{ type: 'content_art', config: { demand: '{{trigger.demandId}}', images: 'none', stopOnError: true } },
        { type: 'internal_notification', config: { body: 'Arte da {{trigger.code}} pronta na Prancheta: {{vars.arte_link}}. Confira e use "Criar post" no editor: a imagem vai para o post da demanda.' } }] },
    review: { triggers: [{ type: 'daily_schedule', config: { frequency: 'weekly', weekday: '0', time: '18:00' } }],
      steps: [{ type: 'internal_notification', config: { body: 'Hora da revisão da semana do conteúdo: abra o chat da subconta e peça "revisão da semana".' } }] }
  };
}

const recipeLook = {
  research: ['conteudo_pesquisa', 'spark', ['Conteúdo', 'Gatilho: Horário']],
  write: ['conteudo_copy', 'edit', ['Conteúdo', 'Gatilho: Pesquisa pronta']],
  art: ['conteudo_arte', 'spark', ['Conteúdo', 'Gatilho: Demanda em Design']],
  review: ['conteudo_revisao', 'clock', ['Conteúdo', 'Gatilho: Domingo 18h']]
};
/**
 * A receita da arte escutando a etapa da arte do fluxo de post da subconta (o da pesquisa, senão o de fábrica), e não
 * "Design" fixo: num fluxo sem essa etapa a automação nunca rodaria. As outras receitas voltam como vieram.
 */
export function fitContentRecipe(recipe, flows = [], config = {}) {
  if (recipe?.contentFlow !== 'art') return recipe;
  const steps = contentStepsOf(flows, { flowId: config.flowId || '' });
  if (steps.problem) return recipe;
  return { ...recipe, triggers: (recipe.triggers || []).map(trigger => trigger.type === 'demand_moved' ? { ...trigger, config: { flowId: steps.flowId, to: steps.art } } : trigger) };
}

/** As receitas do conteúdo no "Criar fluxo de trabalho" (ui/automation.js). */
export const contentRecipes = () => {
  const drafts = flowDrafts();
  return [...contentFlows, reviewFlow].map(flow => {
    const [id, glyph, tags] = recipeLook[flow.key];
    return { id, title: flow.name, desc: flow.summary, glyph, tags, recipe: { name: flow.name, contentFlow: flow.key, ...structuredClone(drafts[flow.key]) } };
  });
};

// Marcas de texto de IA (do kit "meu estilo"): proibidas para qualquer marca, além das palavras que a marca evita.
export const aiMarks = ['no mundo de hoje', 'nos dias de hoje', 'você já parou para pensar', 'vamos falar sobre', 'desvende', 'revolucione', 'mergulhe',
  'potencialize', 'alavanque', 'transforme sua vida', 'jornada', 'é importante ressaltar', 'neste contexto', 'em suma', 'vale lembrar que', 'prezado',
  'confira abaixo', 'segue o conteúdo', 'o segredo que ninguém te conta'];

const fold = value => String(value || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

/** Os problemas de voz de um texto: travessão, marcas de IA e as palavras que a marca evita. Lista vazia = passou. */
export function voiceIssues(text, avoid = []) {
  const plain = fold(text);
  const issues = [];
  if (/[—–]/.test(String(text || ''))) issues.push('travessão');
  for (const mark of aiMarks) if (plain.includes(fold(mark))) issues.push(`marca de IA: "${mark}"`);
  for (const word of avoid || []) if (String(word).trim() && plain.includes(fold(word).trim())) issues.push(`palavra evitada: "${String(word).trim()}"`);
  return [...new Set(issues)];
}

// A entrevista do kit ("meu estilo", parte 1): uma pergunta por vez, com exemplo, e a pessoa pode pular. `field` é o
// campo do perfil que guarda a resposta; `kind` diz como a tela pergunta (lista = uma por linha).
export const interviewQuestions = [
  { field: 'handle', kind: 'line', question: 'Qual é o @ do Instagram?', example: '@studiobela' },
  { field: 'about', kind: 'text', question: 'Sobre o que é o perfil, em uma frase?', example: 'Cuidados com a pele oleosa, sem complicar.' },
  { field: 'audience', kind: 'text', question: 'Quem você quer que siga o perfil? Conte quem é essa pessoa: idade, o que faz, o que ela quer e o que trava ela.', example: 'Mulheres de 25 a 40 que trabalham fora. Querem pele bonita, mas não têm tempo e se perdem com tanto produto.' },
  { field: 'aim', kind: 'text', question: 'Qual é o objetivo do perfil hoje? O que você quer que aconteça quando alguém segue?', example: 'Que marque uma avaliação pelo WhatsApp.' },
  { field: 'offer', kind: 'text', question: 'O que você vende (ou vai vender)? Nome, preço aproximado e onde a pessoa compra.', example: 'Avaliação de pele online, R$ 150, pelo link da bio.' },
  { field: 'freebies', kind: 'list', question: 'Tem algum material grátis para quem comentar uma palavra? Escreva um por linha, como PALAVRA: o que a pessoa recebe.', example: 'ROTINA: PDF com a rotina da manhã em 5 passos' },
  { field: 'tone', kind: 'text', question: 'Se o perfil fosse uma pessoa conversando, como ela fala? Três palavras e, se quiser, uma frase bem sua.', example: 'Amiga, direta, bem-humorada. "Gente, para de lavar o rosto com sabonete de corpo, pelo amor."' },
  { field: 'person', kind: 'person', question: 'Você fala em "eu" ou em "nós"? E tem um jeito de chamar quem segue?', example: 'Eu. Chamo de "oleosas", brincando.' },
  { field: 'use', kind: 'list', question: 'Que palavras, expressões e emojis você usa sempre? Uma por linha.', example: 'bora\nsem neura\nolha só' },
  { field: 'avoid', kind: 'list', question: 'Que palavras você não usa de jeito nenhum, ou te irritam no post dos outros? Uma por linha.', example: 'gratidão\ntop\njornada' },
  { field: 'admired', kind: 'list', question: 'Três perfis que você admira (do seu nicho ou de fora) e o que você gosta em cada um. Um por linha.', example: '@fulana: explica fácil' },
  { field: 'bestPost', kind: 'text', question: 'Qual foi o post que mais deu certo? Cole o link ou descreva, e diga por que acha que funcionou.', example: 'O carrossel "Os 5 erros do protetor solar". Todo mundo se viu no erro 3.' },
  { field: 'forbidden', kind: 'text', question: 'Tem algum assunto que você não quer tocar de jeito nenhum?', example: 'Política, religião e falar mal de outra profissional.' }
];

// Quatro respostas da entrevista são da voz da marca padrão (Marketing → Marca): quem é a marca, o público e as
// palavras que a marca usa e evita. O campo da entrevista → o campo da voz.
export const voiceFields = { about: 'summary', audience: 'audience', use: 'use', avoid: 'avoid' };

/** A resposta guardada de uma pergunta da entrevista: na voz da marca padrão ou no perfil de conteúdo. */
export function interviewValue(profile = {}, voice = {}, field) {
  if (field === 'person') return profile.person || profile.vocative;
  return voiceFields[field] ? voice?.[voiceFields[field]] : profile[field];
}

/** As perguntas da entrevista que ainda não têm resposta nem foram puladas. `voice` é a voz da marca padrão. */
export function interviewLeft(profile = {}, voice = {}) {
  const skipped = new Set(profile.interview?.skipped || []);
  const answered = field => {
    const value = interviewValue(profile, voice, field);
    return Array.isArray(value) ? value.length > 0 : Boolean(String(value ?? '').trim());
  };
  return interviewQuestions.filter(item => !answered(item.field) && !skipped.has(item.field));
}

// ---- Resultados e revisão da semana (receita 10 do kit) --------------------------------------------

/** O engajamento do kit: curtidas + 3 × comentários (comentário vale mais). Sem números anotados, null. */
export function engagement(card) {
  const r = card?.results;
  if (!r || (r.likes === null && r.comments === null) || (r.likes === undefined && r.comments === undefined)) return null;
  return (Number(r.likes) || 0) + 3 * (Number(r.comments) || 0);
}
const median = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};
const daysAgo = (value, at) => (at - Date.parse(value || 0)) / 864e5;

/** Os ganchos dos posts que mais engajaram, para a IA reaproveitar a fórmula (nunca copiar o texto). */
export function provenHooks(cards = [], limit = 5) {
  return cards.filter(card => card.column === 'posted' && card.hook && engagement(card) !== null)
    .sort((a, b) => engagement(b) - engagement(a)).slice(0, limit)
    .map(card => ({ hook: card.hook, format: card.format, engagement: engagement(card) }));
}

/**
 * A revisão da semana, montada do quadro: o que foi postado nos últimos 7 dias com os números, o melhor e o pior,
 * a referência do perfil (mediana de todos os postados com números), os cards parados e o que a pesquisa rendeu.
 */
export function weeklyReview({ cards = [], radars = [], lessons = [] } = {}, at = Date.now()) {
  const posted = cards.filter(card => card.column === 'posted');
  const week = posted.filter(card => daysAgo(card.postedAt ? `${card.postedAt}T12:00:00Z` : card.updated, at) <= 7)
    .map(card => ({ number: card.number, title: card.title, hook: card.hook, format: card.format, postedAt: card.postedAt, link: card.link, results: card.results || null, engagement: engagement(card) }));
  const scored = week.filter(row => row.engagement !== null).sort((a, b) => b.engagement - a.engagement);
  const since = card => card.movedAt || card.updated || card.created;
  const stuck = (column, days) => cards.filter(card => card.column === column && daysAgo(since(card), at) > days)
    .map(card => ({ number: card.number, title: card.title, days: Math.floor(daysAgo(since(card), at)) }));
  const recentRadars = radars.filter(row => daysAgo(row.created, at) <= 7);
  const radarIds = new Set(recentRadars.map(row => row.id));
  return {
    posted: week.length, missingResults: week.filter(row => row.engagement === null).map(row => ({ number: row.number, title: row.title })),
    average: scored.length ? Math.round(scored.reduce((sum, row) => sum + row.engagement, 0) / scored.length) : null,
    reference: median(posted.map(engagement).filter(value => value !== null)),
    best: scored[0] || null, worst: scored.length > 1 ? scored.at(-1) : null, week,
    waitingApproval: stuck('review', 3), waitingPost: stuck('ready', 3), oldIdeas: stuck('ideas', 30),
    research: { days: recentRadars.length, topics: recentRadars.reduce((sum, row) => sum + (row.topics?.length || 0), 0),
      becamePosts: cards.filter(card => radarIds.has(card.radarId) && card.column !== 'archived').length },
    lessons: lessons.length
  };
}

/** Os slides que recebem imagem com IA, pela escolha do perfil ("só a capa", "uma por slide" ou "nenhuma"). */
export function slidesWithImages(card, mode) {
  const total = card.format === 'carrossel' ? Math.min(10, card.slides?.length || 1) : 1;
  if (mode === 'none') return [];
  if (mode === 'all') return Array.from({ length: total }, (_, index) => index).filter(index => index === 0 || index < total - 1);
  return [0];
}

/** O texto inteiro de um card, para conferir a voz. */
export const cardText = card => [card.title, card.hook, card.thesis, ...(card.slides || []).flatMap(slide => [slide.title, slide.text]), card.caption].filter(Boolean).join('\n');

/** Para a busca por título: sem acento, sem pontuação, minúsculas. */
export const topicKey = value => fold(value).replace(/[^a-z0-9]+/g, ' ').trim();

// ---- Conteúdo dentro da Produção (spec 2026-12-08) ----------------------------------------------------

const contentStepTypes = { research: 'content_research', write: 'content_write', art: 'content_art' };
const firstStepOf = (steps, type) => {
  for (const step of Array.isArray(steps) ? steps : []) {
    if (step?.type === type) return step;
    for (const value of Object.values(step || {})) if (Array.isArray(value)) { const hit = firstStepOf(value, type); if (hit) return hit; }
  }
  return null;
};

/** A configuração da ação do fluxo de conteúdo (`research`, `write` ou `art`), mesmo desligado. `{}` sem o fluxo. */
export function contentConfig(s, key) {
  const flow = (s?.workflows || []).find(row => row.contentFlow === key);
  const step = flow && contentStepTypes[key] ? firstStepOf(flow.steps, contentStepTypes[key]) : null;
  const config = step?.config && typeof step.config === 'object' ? { ...step.config } : {};
  // A etapa que pede a arte é a do gatilho da automação da arte (spec 4.3).
  const to = key === 'art' ? (flow?.triggers || []).find(trigger => trigger.type === 'demand_moved')?.config?.to : '';
  if (to && !config.artStep) config.artStep = to;
  return config;
}

const presetContentSteps = ['post-pauta', 'post-redacao', 'post-design', 'post-revisao'];
const contentStepKeys = ['entryStep', 'textStep', 'artStep', 'afterStep'];
const contentStepLabels = ['de entrada', 'do texto', 'da arte', 'depois da arte'];

/**
 * O fluxo de post e as quatro etapas que o conteúdo usa (entrada, texto, arte e depois da arte). Cada etapa: a da
 * config, senão a de fábrica, senão a posição entre as etapas antes da primeira marca. As quatro vêm nessa ordem e antes
 * da aprovação do cliente (spec 4.3). Fluxo escolhido arquivado, etapa escolhida que sumiu, etapa faltando ou fora de
 * ordem: `problem`, para a rodada parar com erro claro em vez de mover a demanda para o lugar errado.
 */
export function contentStepsOf(flows = [], config = {}) {
  const all = (flows || []).filter(flow => flow?.kind === 'post'), posts = all.filter(flow => !flow.archived);
  if (config.flowId && !posts.some(row => row.id === config.flowId)) {
    const gone = all.find(row => row.id === config.flowId);
    return { problem: gone ? `o fluxo "${gone.name}" foi arquivado: escolha outro fluxo de post na automação` : 'o fluxo de post escolhido não existe mais: escolha outro na automação' };
  }
  const flow = posts.find(row => row.id === config.flowId) || posts.find(row => row.id === 'flow-post') || posts[0];
  if (!flow) return { problem: 'nenhum fluxo de post na Produção desta subconta' };
  const steps = flow.steps || [], index = id => (id ? steps.findIndex(step => step.id === id) : -1);
  const firstMark = steps.findIndex(step => step.marker), limit = firstMark < 0 ? steps.length : firstMark, free = steps.slice(0, limit);
  const ids = [];
  for (const [i, key] of contentStepKeys.entries()) {
    const chosen = config[key], at = index(chosen), preset = index(presetContentSteps[i]);
    if (chosen && at < 0) return { problem: `o fluxo "${flow.name}" não tem mais a etapa ${contentStepLabels[i]} escolhida na automação` };
    if (chosen && at >= limit) return { problem: `a etapa ${contentStepLabels[i]} ("${steps[at].name}") vem depois da aprovação do cliente no fluxo "${flow.name}": escolha uma etapa antes dela` };
    ids.push(chosen || (preset >= 0 && preset < limit ? presetContentSteps[i] : free[i]?.id || ''));
  }
  const missing = ids.findIndex(id => !id);
  if (missing >= 0) return { problem: `o fluxo "${flow.name}" não tem a etapa ${contentStepLabels[missing]}` };
  if (ids.some((id, i) => i > 0 && index(id) <= index(ids[i - 1]))) return { problem: `no fluxo "${flow.name}", as etapas do conteúdo precisam vir nesta ordem: entrada, texto, arte e depois da arte` };
  const [entry, text, art, after] = ids;
  return { flowId: flow.id, entry, text, art, after };
}
