// Conteúdo automático (Marketing): o que o servidor e a tela compartilham. As colunas do quadro, os formatos,
// os limites e o teste da voz que confere cada texto que a IA escreve.

/** [id, nome] das colunas do quadro, na ordem. `archived` guarda o descartado e não aparece no quadro. */
export const contentColumns = [
  ['ideas', 'Ideias'], ['review', 'Texto para aprovar'], ['approved', 'Aprovado, fazer arte'],
  ['ready', 'Pronto para postar'], ['posted', 'Postado'], ['archived', 'Arquivo']
];
export const boardColumns = contentColumns.filter(([id]) => id !== 'archived');
export const columnName = id => contentColumns.find(([key]) => key === id)?.[1] || id;

export const contentFormats = [['carrossel', 'Carrossel'], ['post-unico', 'Post único'], ['reels', 'Roteiro de Reels']];
export const formatName = id => contentFormats.find(([key]) => key === id)?.[1] || id;
export const contentGoals = [['alcance', 'Alcance'], ['comentario', 'Comentário'], ['venda', 'Venda']];
export const artImageModes = [['none', 'Nenhuma (fundo da marca)'], ['cover', 'Só a capa'], ['all', 'Uma por slide']];
// Elementos de enfeite que a arte só põe quando a pessoa marca (o kit proíbe o que não está nas referências da marca).
export const artExtras = [['bar', 'Barra de destaque acima do título da capa'], ['counter', 'Número do slide (01/08)'], ['swipe', '"deslize →" no rodapé'],
  ['pill', 'Botão "Comenta PALAVRA" no último slide']];
export const artQualities = [['medium', 'Média'], ['low', 'Baixa (mais barata)'], ['high', 'Alta']];
export const contentSteps = [['research', 'Pesquisa do dia'], ['write', 'Copy do dia'], ['art', 'Arte na Prancheta']];

export const contentLimits = {
  cards: 600, radars: 60, topics: 10, slides: 10, lessons: 60, freebies: 12, list: 12, history: 60, adjustments: 20,
  title: 200, hook: 200, style: 600, never: 12, slideTitle: 160, slideText: 700, art: 600, caption: 3000, thesis: 400, text: 1500, note: 1000,
  postsPerDay: 5, contentFiles: 240
};

// As três automações que "Ligar automação" cria. `key` fica no fluxo (contentFlow) para religar sem duplicar.
export const contentFlows = [
  { key: 'research', name: 'Conteúdo · Pesquisa do dia', summary: 'Todo dia no horário marcado, pesquisa as pautas e grava a nota de calor.' },
  { key: 'write', name: 'Conteúdo · Copy do dia', summary: 'Quando a pesquisa fica pronta, escreve os posts do dia e deixa em Texto para aprovar.' },
  { key: 'art', name: 'Conteúdo · Arte', summary: 'Quando um card é aprovado, monta o carrossel na Prancheta e move para Pronto para postar.' }
];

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
