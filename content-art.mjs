// Conteúdo automático: o documento da Prancheta montado a partir de um card aprovado. Um frame de carrossel
// (1080 × 1350 por slide, exportado de uma vez pelo editor), com o texto aprovado em camadas editáveis, as cores e as
// fontes da marca padrão e as imagens que a IA gerou. A IA nunca reescreve o texto aqui: o que foi aprovado vai igual.
// Enfeites (barra, número do slide, "deslize", botão) só entram quando a pessoa marca em `extras`: sem referência da
// marca pedindo, o kit manda deixar de fora.
import { colorOf } from './ui/brand-data.js';

export const SLIDE_W = 1080, SLIDE_H = 1350, REELS_H = 1920;
const MARGIN = 80;

const hex = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value.toUpperCase() : '';
// Luminância relativa (WCAG) para escolher texto claro ou escuro sobre o fundo.
function luminance(color) {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// A cor pedida quando se lê; se não, o preto ou o branco, o que contrastar mais com o fundo.
// (O preto suave #111111 vira preto puro quando não chega a 4,5:1, como num fundo cinza médio.)
const darkOn = background => contrast(background, '#111111') >= 4.5 ? '#111111' : '#000000';
const readable = (background, wanted) => wanted && contrast(background, wanted) >= 4.5 ? wanted : contrast(background, darkOn(background)) >= contrast(background, '#FFFFFF') ? darkOn(background) : '#FFFFFF';

/** As cores e fontes que a arte usa, da marca padrão (com o que faltar preenchido). */
export function artPalette(board) {
  const background = hex(colorOf(board, 'background')) || '#101014';
  const text = readable(background, hex(colorOf(board, 'text')));
  const accentWanted = hex(colorOf(board, 'accent')) || hex(colorOf(board, 'primary')) || '#FF6B1A';
  // O destaque em texto grande pede 3:1 e em texto pequeno (número do slide, "deslize") 4,5:1, como na conferência.
  const accent = contrast(background, accentWanted) >= 3 ? accentWanted : readable(background, '');
  const accentSmall = contrast(background, accent) >= 4.5 ? accent : text;
  const gray = luminance(background) > 0.4 ? '#5B5B66' : '#A6A6B3';
  const muted = contrast(background, gray) >= 4.5 ? gray : text;
  return { background, text, accent, accentSmall, muted, onAccent: readable(accent, '#FFFFFF'),
    heading: board?.fonts?.heading || 'Inter', body: board?.fonts?.body || 'Inter' };
}

// Altura estimada de um texto com largura fixa: quebra por palavra, com a largura média de um caractere (maior no
// negrito). O editor recalcula ao abrir; errar para mais só sobra espaço, errar para menos faz o título invadir o texto.
const textHeight = (text, size, width, lineHeight, bold = false) => {
  const char = size * (bold ? 0.62 : 0.54), space = size * 0.3;
  const lines = String(text || '').split('\n').reduce((sum, part) => {
    let count = 1, used = 0;
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const wide = word.length * char;
      if (used && used + space + wide > width) { count += 1; used = wide; } else used += (used ? space : 0) + wide;
    }
    return sum + count;
  }, 0);
  return Math.ceil(lines * lineHeight);
};
// Títulos longos ficam menores, para caber sem cortar.
const titleSize = (text, big) => { const n = String(text || '').length; return big ? (n > 70 ? 64 : n > 45 ? 76 : 88) : (n > 80 ? 48 : n > 50 ? 54 : 62); };

function builder(frameId) {
  const nodes = {}, children = [];
  let seq = 0;
  const base = (type, name, x, y, width, height, extra = {}) => ({
    id: `${frameId}-${type.toLowerCase()}-${++seq}`, type, name, parentId: frameId, x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height),
    rotation: 0, flipX: false, flipY: false, visible: true, locked: false, opacity: 1, fills: [], strokes: [], strokeWeight: 0, strokeAlign: 'INSIDE',
    effects: [], cornerRadius: 0, constrainProportions: false, ...extra
  });
  const put = node => { nodes[node.id] = node; children.push(node.id); return node; };
  return {
    nodes, children,
    rect: (name, x, y, width, height, fills, extra) => put(base('RECTANGLE', name, x, y, width, height, { fills, ...extra })),
    text: (name, x, y, width, text, { size, weight = 500, family, color, lineHeight = 1.2, align = 'LEFT', spacing = 0 }) => {
      const line = Math.round(size * lineHeight);
      return put(base('TEXT', name, x, y, width, textHeight(text, size, width, line, weight >= 700), {
        fills: [{ type: 'SOLID', color, opacity: 1, visible: true }], text: String(text || ''), fontFamily: family, fontSize: size, fontWeight: weight,
        lineHeight: line, letterSpacing: spacing, textAlign: align, textAutoResize: 'HEIGHT'
      }));
    }
  };
}
const solid = (color, opacity = 1) => ({ type: 'SOLID', color, opacity, visible: true });
const image = (imageId, scaleMode = 'FILL') => ({ type: 'IMAGE', imageId, scaleMode, opacity: 1, visible: true });
// De cima para baixo (no editor, o ângulo 0 vai do topo ao pé): transparente no alto e quase sólido embaixo.
const fade = color => ({ type: 'GRADIENT_LINEAR', angle: 0, opacity: 1, visible: true,
  stops: [{ position: 0, color, opacity: 0 }, { position: 0.15, color, opacity: 0 }, { position: 0.5, color, opacity: 0.6 }, { position: 1, color, opacity: 0.96 }] });

/**
 * O documento do editor para um card: carrossel (um slide por página), post único (um quadro) ou capa de Reels.
 * `images` é a lista de { slide, src } (src em /m/<subconta>/<arquivo>), `logo` o logo da marca (data URL) e `extras`
 * os enfeites permitidos: bar, counter, swipe e pill.
 */
export function artDocument(card, { board = null, handle = '', images = [], logo = '', extras = [] } = {}) {
  const palette = artPalette(board);
  const allow = new Set(Array.isArray(extras) ? extras : []);
  const kind = card.format === 'reels' ? 'reels' : card.format === 'post-unico' ? 'single' : 'carousel';
  const slides = (card.slides?.length ? card.slides : [{ title: card.hook || card.title, text: card.thesis || '' }]).slice(0, kind === 'carousel' ? 10 : 1);
  const count = slides.length, height = kind === 'reels' ? REELS_H : SLIDE_H;
  const frameId = `conteudo-${card.code || card.number || 1}`;
  const b = builder(frameId);
  const docImages = {};
  const imageOf = index => images.find(item => item.slide === index && /^\/m\/[\w-]+\/[\w-]+$/.test(item.src || ''));
  if (logo && /^data:image\/(png|jpe?g|webp);base64,/.test(logo)) docImages['logo'] = logo;
  const at = handle ? `@${String(handle).replace(/^@/, '')}` : '';
  const word = card.word ? `Comenta ${card.word}` : '';

  slides.forEach((slide, index) => {
    const left = index * SLIDE_W, x = left + MARGIN, width = SLIDE_W - MARGIN * 2;
    const first = index === 0, last = index === count - 1 && count > 1;
    const picture = imageOf(index);
    if (picture) docImages[`foto-${index + 1}`] = picture.src;
    const title = String(slide.title || (first ? card.hook || card.title : '')).trim();
    const body = String(slide.text || '').trim();

    if (first) {
      // Capa: a foto ocupa o slide e um degradê da cor de fundo segura o texto embaixo.
      if (picture) {
        b.rect('Foto da capa', left, 0, SLIDE_W, height, [image(`foto-${index + 1}`)]);
        b.rect('Degradê', left, height * 0.35, SLIDE_W, height * 0.65, [fade(palette.background)]);
      }
      const size = titleSize(title, true), titleH = textHeight(title, size, width, Math.round(size * 1.08), true);
      const bodySize = 34, bodyH = body ? textHeight(body, bodySize, width, Math.round(bodySize * 1.4)) : 0;
      const bottom = height - 150;
      const bodyY = bottom - bodyH, titleY = bodyY - (body ? 32 : 0) - titleH;
      if (allow.has('bar')) b.rect('Barra de destaque', x, titleY - 44, 96, 12, [solid(palette.accent)], { cornerRadius: 6 });
      b.text('Título da capa', x, titleY, width, title, { size, weight: 800, family: palette.heading, color: palette.text, lineHeight: 1.08 });
      if (body) b.text('Apoio da capa', x, bodyY, width, body, { size: bodySize, family: palette.body, color: palette.text, lineHeight: 1.4 });
    } else {
      // Slides do meio e o último: número, título, texto e, se houver, a foto num cartão embaixo.
      if (allow.has('counter')) b.text('Número do slide', x, 96, 300, `${String(index + 1).padStart(2, '0')}/${String(count).padStart(2, '0')}`, { size: 26, weight: 700, family: palette.body, color: palette.accentSmall, spacing: 2 });
      const size = titleSize(title, false);
      // Sem foto, o bloco de texto (e o botão do último slide) fica no meio do slide, e não colado no topo.
      const titleH = title ? textHeight(title, size, width, Math.round(size * 1.12), true) : 0;
      const bodyH = body ? textHeight(body, 36, width, Math.round(36 * 1.45)) : 0;
      const pill = allow.has('pill');
      const blockH = titleH + (title && body ? 36 : 0) + bodyH + (last && word ? 56 + (pill ? 96 : 48) : 0);
      const top = picture ? 170 : Math.max(170, Math.round((height - blockH) / 2) - 20);
      const titleNode = title ? b.text('Título', x, top, width, title, { size, weight: 800, family: palette.heading, color: palette.text, lineHeight: 1.12 }) : null;
      const bodyY = titleNode ? titleNode.y + titleNode.height + 36 : top;
      const bodyNode = body ? b.text('Texto', x, bodyY, width, body, { size: 36, family: palette.body, color: palette.text, lineHeight: 1.45 }) : null;
      const after = bodyNode ? bodyNode.y + bodyNode.height : bodyY;
      if (picture) {
        const photoTop = Math.max(after + 48, 640);
        b.rect('Foto do slide', x, photoTop, width, Math.max(260, height - 150 - photoTop), [image(`foto-${index + 1}`)], { cornerRadius: 28 });
      }
      if (last && word && pill) {
        const pillY = Math.min(height - 290, picture ? Math.max(after + 56, 760) : after + 56);
        b.rect('Botão Comenta', x, pillY, Math.min(width, 120 + word.length * 26), 96, [solid(palette.accent)], { cornerRadius: 48 });
        b.text('Texto do botão', x + 48, pillY + 26, Math.min(width, 120 + word.length * 26) - 96, word.toUpperCase(), { size: 34, weight: 800, family: palette.heading, color: palette.onAccent, spacing: 1 });
      } else if (last && word && !/comenta/i.test(`${title}
${body}`)) {
        // Sem o botão, a chamada vira uma linha de texto na cor de destaque (só se o slide ainda não a tiver).
        const lineY = Math.min(height - 250, picture ? Math.max(after + 56, 760) : after + 56);
        b.text('Chamada Comenta', x, lineY, width, word.toUpperCase(), { size: 40, weight: 800, family: palette.heading, color: palette.accent, spacing: 1 });
      }
      if (last && docImages.logo) b.rect('Logo', left + SLIDE_W - MARGIN - 120, 80, 120, 120, [image('logo', 'FIT')]);
    }
    // Rodapé: o @ da marca e, se permitido e menos no último, o convite para deslizar.
    if (at) b.text('Perfil', x, height - 100, 600, at, { size: 26, weight: 600, family: palette.body, color: picture && first ? palette.text : palette.muted });
    if (allow.has('swipe') && kind === 'carousel' && !last && count > 1) b.text('Deslize', left + SLIDE_W - MARGIN - 300, height - 100, 300, 'deslize →', { size: 26, weight: 600, family: palette.body, color: palette.accentSmall, align: 'RIGHT' });
  });

  const name = `${card.code || `#${card.number || ''}`} ${card.title || 'Conteúdo'}`.trim().slice(0, 150);
  const frame = {
    id: frameId, type: 'FRAME', name, parentId: 'page-1', x: 0, y: 0, width: SLIDE_W * count, height,
    rotation: 0, flipX: false, flipY: false, visible: true, locked: false, opacity: 1, fills: [solid(palette.background)], strokes: [], strokeWeight: 0,
    strokeAlign: 'INSIDE', effects: [], cornerRadius: 0, constrainProportions: false, clipsContent: true, children: b.children,
    ...(kind === 'carousel' && count > 1 ? { isCarousel: true, carouselPages: count, guides: slides.slice(1).map((_, index) => ({ axis: 'x', offset: SLIDE_W * (index + 1), label: `Slide ${index + 2}` })) } : {})
  };
  return {
    document: { version: 1, name, pages: [{ id: 'page-1', name: 'Página 1', background: null, children: [frameId] }], nodes: { [frameId]: frame, ...b.nodes }, images: docImages },
    format: kind === 'reels' ? 'story-reels' : 'instagram-carousel', width: SLIDE_W, height, slides: count
  };
}

// ---- A conferência da arte ----------------------------------------------------------------------
// Como a do kit (design-alto-padrao, verificacao.md), só com o que dá para medir no documento: erro reprova e o card
// não vai para Pronto para postar; aviso é para olhar. Roda quando a arte é montada e de novo quando a pessoa pede
// (depois de corrigir na Prancheta), lendo o documento salvo.

const SAFE = MARGIN / 2;
const box = node => ({ x: node.x, y: node.y, right: node.x + node.width, bottom: node.y + node.height });
const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
const colorOfFill = fill => fill?.type === 'SOLID' && hex(fill.color) ? hex(fill.color) : fill?.type === 'GRADIENT_LINEAR' && hex(fill.stops?.at(-1)?.color) ? hex(fill.stops.at(-1).color) : '';
const imageRefs = node => (node.fills || []).filter(fill => fill?.type === 'IMAGE').map(fill => fill.imageId);

/**
 * Confere o frame de conteúdo de um documento da Prancheta. `files` são os ids de Arquivos da subconta, para achar
 * imagem que sumiu. Devolve { errors, warnings }, cada item { slide, code, text }.
 */
export function checkArt(document, { files = [] } = {}) {
  const errors = [], warnings = [];
  const nodes = document?.nodes || {};
  const frame = Object.values(nodes).find(node => node?.type === 'FRAME' && node.parentId === 'page-1') || Object.values(nodes).find(node => node?.type === 'FRAME');
  if (!frame) return { errors: [{ slide: 0, code: 'sem-arte', text: 'O documento não tem o quadro da arte.' }], warnings };
  const pages = frame.isCarousel ? Math.max(1, Number(frame.carouselPages) || 1) : 1;
  const pageW = frame.width / pages, height = frame.height;
  const children = (frame.children || []).map(id => nodes[id]).filter(node => node && node.visible !== false);
  const slideOf = node => Math.min(pages, Math.max(1, Math.floor((node.x + node.width / 2) / pageW) + 1));
  const name = node => `"${String(node.text || node.name || '').trim().split('\n')[0].slice(0, 40)}"`;
  const known = new Set(files);
  const images = document.images || {};
  // Imagem que o documento usa e não existe mais (no documento ou em Arquivos).
  for (const node of children) for (const ref of imageRefs(node)) {
    const src = images[ref];
    const id = /^\/m\/[\w-]+\/([\w-]+)$/.exec(src || '')?.[1];
    if (!src || (id && !known.has(id))) errors.push({ slide: slideOf(node), code: 'imagem-nao-encontrada', text: `A imagem de ${name(node)} não foi achada. Troque a imagem na Prancheta.` });
  }
  const texts = children.filter(node => node.type === 'TEXT' && String(node.text || '').trim());
  for (const node of texts) {
    const slide = slideOf(node), left = (slide - 1) * pageW, b = box(node);
    const size = Number(node.fontSize) || 0;
    // Saindo do slide, colado na borda (menos da metade da margem) ou só fora da margem do estilo.
    const gap = Math.min(b.x - left, left + pageW - b.right, b.y, height - b.bottom);
    if (gap < 0) errors.push({ slide, code: 'texto-saindo-do-slide', text: `O texto ${name(node)} sai do slide ${slide}. Diminua ou mova o texto.` });
    else if (gap < SAFE) errors.push({ slide, code: 'texto-colado-na-borda', text: `O texto ${name(node)} está colado na borda do slide ${slide}. Afaste da borda.` });
    else if (gap < MARGIN - 1 && size >= 30) warnings.push({ slide, code: 'texto-fora-da-margem', text: `O texto ${name(node)} passa da margem do slide ${slide}.` });
    if (size && size < 26) errors.push({ slide, code: 'texto-pequeno', text: `O texto ${name(node)} tem ${size} px: no celular não se lê. Use 26 px ou mais.` });
    // O que está atrás: o último retângulo antes do texto que o cobre; foto sem degradê por cima só vira aviso.
    const index = children.indexOf(node);
    const behind = children.slice(0, index).filter(other => other.type !== 'TEXT' && overlap(box(other), b) >= node.width * node.height * 0.5);
    const under = behind.at(-1);
    const back = under ? colorOfFill((under.fills || []).at(-1)) : colorOfFill((frame.fills || [])[0]);
    const color = colorOfFill((node.fills || [])[0]);
    if (under && !back && imageRefs(under).length) warnings.push({ slide, code: 'texto-sobre-foto', text: `O texto ${name(node)} está direto sobre a foto do slide ${slide}: confira se dá para ler.` });
    else if (back && color) {
      // Texto grande (48 px, ou 32 px em negrito) pede 3:1; o resto, 4,5:1, como no WCAG.
      const need = size >= 48 || (size >= 32 && Number(node.fontWeight) >= 700) ? 3 : 4.5;
      if (contrast(back, color) < need) errors.push({ slide, code: 'contraste-baixo', text: `O texto ${name(node)} não se lê contra o fundo do slide ${slide}. Troque a cor do texto ou do fundo.` });
    }
  }
  // Texto em cima de texto (mais de 15% do menor): título comprido que invadiu o texto de apoio, por exemplo.
  for (const [i, a] of texts.entries()) for (const other of texts.slice(i + 1)) {
    const area = overlap(box(a), box(other));
    if (area > Math.min(a.width * a.height, other.width * other.height) * 0.15) errors.push({ slide: slideOf(a), code: 'texto-coberto', text: `Os textos ${name(a)} e ${name(other)} estão um em cima do outro no slide ${slideOf(a)}. Encurte ou mova um deles.` });
  }
  const order = (x, y) => x.slide - y.slide;
  return { errors: errors.sort(order).slice(0, 30), warnings: warnings.sort(order).slice(0, 30) };
}

// Quais slides recebem imagem fica em ui/content-data.js, para a tela avisar quantas imagens pagas vão sair.
export { slidesWithImages } from './ui/content-data.js';
