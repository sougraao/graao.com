// Gramática das menções, usada pelo servidor e pelo navegador.
// Marca guardada: @[Rótulo](pessoa|cliente:alvo) e #[Rótulo](tela|demanda|post:alvo).
// Forma curta (digitada): @luiz, @soci, #producao, #D-0012. O servidor troca a curta pela marca ao salvar.

export const HANDLE = /^[a-z][a-z0-9-]{1,29}$/;
export const reservedHandles = ['todos', 'equipe', 'agencia', 'graao', 'dono', 'cliente', 'admin', 'suporte'];

const kindsBySigil = { '@': ['pessoa', 'cliente'], '#': ['tela', 'demanda', 'post'] };
const TOKEN = /([@#])\[([^\]\n]{1,80})\]\((pessoa|cliente|tela|demanda|post):([A-Za-z0-9_./@-]{1,160})\)/g;
const SHORT = /(^|[\s(])([@#])([A-Za-z][A-Za-z0-9-]{1,29}|D-\d{4,})(?![A-Za-z0-9-])/g;

// Telas que podem ser citadas com #. A chave é a rota; module é o que a pessoa precisa ter na subconta.
const accountScreen = (route, handle, name, icon, desc, module = route) => ({ key: route, handle, name, icon, desc, scope: 'account', module, route });
const agencyScreen = (route, handle, name, icon, desc) => ({ key: route, handle, name, icon, desc, scope: 'agency', module: null, route });
export const mentionScreens = [
  accountScreen('dashboard', 'painel', 'Painel', 'grid', 'Números do dia da subconta.'),
  accountScreen('conversations', 'conversas', 'Conversas', 'chat', 'Mensagens de WhatsApp, Instagram, e-mail e site.'),
  accountScreen('calendars', 'calendarios', 'Calendários', 'cal', 'Agenda e compromissos marcados.'),
  accountScreen('contacts', 'contatos', 'Contatos', 'contacts', 'Pessoas e empresas cadastradas.'),
  accountScreen('opportunities', 'oportunidades', 'Oportunidades', 'leads', 'Funis de venda e negócios em andamento.'),
  accountScreen('payments', 'pagamentos', 'Pagamentos', 'pay', 'Faturas, cobranças e assinaturas.'),
  accountScreen('marketing/social', 'planejador-social', 'Planejador social', 'send', 'Posts das redes sociais, do rascunho ao agendamento.', 'marketing'),
  accountScreen('automation', 'automacao', 'Automação', 'flow', 'Fluxos que rodam sozinhos.'),
  accountScreen('sites', 'sites', 'Sites e Funis', 'site', 'Páginas, sites e formulários.'),
  accountScreen('media', 'midia', 'Arquivos e Mídia', 'folder', 'Imagens, vídeos e documentos.'),
  accountScreen('reputation', 'reputacao', 'Reputação', 'star', 'Avaliações e pedidos de avaliação.'),
  accountScreen('reporting', 'relatorios', 'Relatórios', 'chart', 'Resultados de anúncios, vendas e atendimento.'),
  accountScreen('production', 'producao', 'Produção', 'check', 'Demandas da equipe, etapa por etapa.'),
  agencyScreen('agency/dashboard', 'painel-da-agencia', 'Painel da agência', 'grid', 'Visão geral de todas as subcontas.'),
  agencyScreen('agency/my-demands', 'minhas-demandas', 'Minhas demandas', 'check', 'Demandas na sua vez, de todos os clientes.'),
  agencyScreen('agency/accounts', 'subcontas', 'Subcontas', 'users', 'Clientes da agência.'),
  agencyScreen('agency/production-flows', 'fluxos-de-producao', 'Fluxos de produção', 'flow', 'Etapas e prazos padrão das demandas.'),
  agencyScreen('agency/snapshots', 'setups-de-conta', 'Setups de conta', 'box', 'Modelos para criar subcontas prontas.'),
  agencyScreen('agency/saas', 'configurador-saas', 'Configurador SaaS', 'sliders', 'Planos e preços para revender.'),
  agencyScreen('agency/prospecting', 'prospeccao', 'Prospecção', 'search', 'Busca e abordagem de novos clientes.'),
  agencyScreen('agency/prancheta', 'prancheta', 'Prancheta', 'palette', 'Quadro de ideias e peças da agência.')
];

export function normalizeHandle(raw) {
  return String(raw ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
}

export function handleProblem(handle) {
  if (!HANDLE.test(String(handle ?? ''))) return 'Use de 2 a 30 caracteres: letras minúsculas, números e hífen, começando por letra.';
  if (reservedHandles.includes(handle)) return `@${handle} é reservado. Escolha outro.`;
  return '';
}

// Sugere um identificador livre. Pessoa: primeiro nome, depois nome e sobrenome. Cliente: o nome inteiro.
// Ocupado ou reservado: acrescenta -2, -3…
export function suggestHandle(name, taken = new Set(), { person = false } = {}) {
  let words = normalizeHandle(name).split('-').filter(Boolean);
  // Nome que não começa com letra ("99 Burgers") ganha o prefixo do tipo: cliente-99-burgers.
  if (words.length && !/^[a-z]/.test(words[0])) words = [person ? 'pessoa' : 'cliente', ...words];
  const bases = person ? [words[0], words.length > 1 ? `${words[0]}-${words.at(-1)}` : ''] : [words.join('-')];
  const valid = bases.map(b => (b || '').slice(0, 30).replace(/-+$/, '')).filter(b => HANDLE.test(b));
  const free = h => HANDLE.test(h) && !reservedHandles.includes(h) && !taken.has(h);
  for (const b of valid) if (free(b)) return b;
  const root = valid[0] || (person ? 'pessoa' : 'cliente');
  if (free(root)) return root;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = root.slice(0, 30 - suffix.length).replace(/-+$/, '') + suffix;
    if (free(candidate)) return candidate;
  }
}

// Trechos de código (blocos ``` ou ~~~ e crases na linha): menção ali dentro continua texto.
function codeRanges(text) {
  const ranges = [];
  let fence = null;
  let offset = 0;
  for (const line of text.split('\n')) {
    const end = offset + line.length;
    if (!fence) {
      const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (open) fence = { start: offset, char: open[1][0], size: open[1].length };
    } else {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1][0] === fence.char && close[1].length >= fence.size) {
        ranges.push([fence.start, end]);
        fence = null;
      }
    }
    offset = end + 1;
  }
  if (fence) ranges.push([fence.start, text.length]);
  const inFence = pos => ranges.some(([a, b]) => pos >= a && pos < b);
  const inline = [];
  const run = /`+/g;
  for (let m = run.exec(text); m; m = run.exec(text)) {
    if (inFence(m.index)) continue;
    const size = m[0].length;
    const closing = new RegExp(`(?<!\`)\`{${size}}(?!\`)`, 'g');
    closing.lastIndex = m.index + size;
    const c = closing.exec(text);
    if (!c || inFence(c.index)) continue;
    inline.push([m.index, c.index + size]);
    run.lastIndex = c.index + size;
  }
  return ranges.concat(inline);
}

const inside = (ranges, start, end = start + 1) => ranges.some(([a, b]) => start < b && end > a);

export function parseMentions(text) {
  const source = String(text ?? '');
  const code = codeRanges(source);
  const out = [];
  for (const m of source.matchAll(TOKEN)) {
    const [whole, sigil, label, kind, target] = m;
    if (!kindsBySigil[sigil].includes(kind)) continue;
    if (inside(code, m.index, m.index + whole.length)) continue;
    out.push({ sigil, label, kind, target, ref: `${kind}:${target}`, start: m.index, end: m.index + whole.length });
  }
  return out;
}

export function shortMentions(text) {
  const source = String(text ?? '');
  const blocked = codeRanges(source).concat(parseMentions(source).map(m => [m.start, m.end]));
  const out = [];
  for (const m of source.matchAll(SHORT)) {
    const [, lead, sigil, word] = m;
    const start = m.index + lead.length;
    const end = start + 1 + word.length;
    if (sigil === '@' && /^D-\d/.test(word)) continue;
    if (inside(blocked, start, end)) continue;
    out.push({ sigil, word, start, end });
  }
  return out;
}

// Fim de uma resposta interrompida no meio de uma marca: `#[D-0012 Ban` ou `#[D-0012 Banner](demanda:w1/d`.
const PARTIAL = /[@#]\[(?:[^\]\n]{0,80}|[^\]\n]{1,80}\](?:\([a-z]*(?::[A-Za-z0-9_./@-]{0,160})?)?)$/;
/** Tira a marca começada e não fechada do fim do texto (na tela durante a resposta e ao salvar a interrompida). */
export const hidePartialMention = text => String(text ?? '').replace(PARTIAL, '');

export function mentionToken({ kind, target }, label) {
  const sigil = kindsBySigil['@'].includes(kind) ? '@' : '#';
  const clean = String(label ?? '').replace(/[\]\n\r]+/g, ' ').trim().slice(0, 80) || String(target);
  return `${sigil}[${clean}](${kind}:${target})`;
}

export function refParts(ref) {
  const m = /^(pessoa|cliente|tela|demanda|post):([A-Za-z0-9_./@-]{1,160})$/.exec(String(ref ?? ''));
  if (!m) return null;
  const [, kind, target] = m;
  if (kind === 'pessoa' || kind === 'cliente') return { kind, id: target };
  if (kind === 'tela') {
    const at = target.lastIndexOf('@');
    return at > 0 ? { kind, key: target.slice(0, at), workspace: target.slice(at + 1) } : { kind, key: target };
  }
  const slash = target.indexOf('/');
  if (slash < 1 || slash === target.length - 1) return null;
  return { kind, workspace: target.slice(0, slash), id: target.slice(slash + 1) };
}

// Texto sem as marcas, para título de conversa, busca e prévia.
export function plainText(text) {
  const source = String(text ?? '');
  let out = '';
  let last = 0;
  for (const m of parseMentions(source)) {
    out += source.slice(last, m.start) + m.sigil + m.label;
    last = m.end;
  }
  return out + source.slice(last);
}
