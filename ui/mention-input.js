// Sugestões ao digitar @ ou # (spec 5.2): a consulta no cursor, a lista ordenada, a troca no texto e o destaque
// das formas curtas conhecidas numa camada espelhada sobre o campo. O servidor é quem confere de verdade ao salvar.
import { icon } from './icons.js';
import { tr } from './i18n.js';
import { parseMentions, shortMentions } from './mention-format.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const QUERY = /(^|[\s(])([@#])([\p{L}\p{N}-]{0,30})$/u;
const WORD = /[\p{L}\p{N}-]/u;
const kindIcons = { pessoa: 'contacts', cliente: 'users', demanda: 'check' };

/**
 * Onde abrir uma caixa flutuante (cartão ou lista) junto da âncora: embaixo, ou em cima quando não cabe (ou quando
 * `preferAbove` e cabe). `anchor` e `size` vêm do getBoundingClientRect, em pixels da tela. O app roda com
 * html{zoom:.9} e o left/top do estilo é multiplicado pelo zoom, então a resposta já vem dividida por ele.
 * @param {{ left: number, top: number, bottom: number }} anchor
 * @param {{ width: number, height: number }} size
 * @param {{ width: number, height: number }} viewport
 */
export function floatNear(anchor, size, viewport, zoom = 1, { gap = 6, preferAbove = false } = {}) {
  const roomAbove = anchor.top - gap - size.height > 0;
  const above = preferAbove ? roomAbove : anchor.bottom + gap + size.height > viewport.height && roomAbove;
  const left = Math.max(8, Math.min(anchor.left, viewport.width - size.width - 8));
  const top = above ? anchor.top - gap - size.height : anchor.bottom + gap;
  const z = zoom > 0 ? zoom : 1;
  return { left: Math.round(left / z), top: Math.round(top / z), above };
}
/** O zoom do app no <html> (1 no celular, onde o CSS volta para 100%). */
export const pageZoom = () => document.documentElement.currentCSSZoom || 1;

/** A consulta que termina no cursor: `@lu` → { sigil: '@', query: 'lu', start }. Dentro de código não conta. */
export function mentionQueryAt(text, caret) {
  const before = String(text ?? '').slice(0, caret);
  const m = QUERY.exec(before);
  if (!m) return null;
  const start = m.index + m[1].length;
  if ((before.slice(0, start).match(/`/g) || []).length % 2) return null;
  return { sigil: m[2], query: m[3], start };
}

function candidates(directory, sigil) {
  if (sigil === '@') {
    return [
      ...(directory?.people || []).filter(p => p.handle).map(p => ({ kind: 'pessoa', insert: `@${p.handle}`, label: p.name || p.handle, hint: p.role || '', words: [p.handle, p.name] })),
      ...(directory?.clients || []).filter(c => c.handle).map(c => ({ kind: 'cliente', insert: `@${c.handle}`, label: c.name || c.handle, hint: 'Subconta', words: [c.handle, c.name] }))
    ];
  }
  return [
    ...(directory?.screens || []).filter(s => s.handle).map(s => ({ kind: 'tela', insert: `#${s.handle}`, label: s.name, hint: s.scope === 'agency' ? 'Agência' : 'Tela', icon: s.icon, words: [s.handle, s.name] })),
    ...(directory?.demands || []).filter(d => d.code).map(d => ({ kind: 'demanda', insert: `#${d.code}`, label: d.title || d.code, hint: 'Demanda', words: [d.code, d.title] }))
  ];
}

/**
 * Até `limit` sugestões: @ pessoas e depois clientes; # telas e depois demandas.
 * Quem começa com a consulta (identificador ou qualquer palavra do nome) vem antes de quem só contém. Sem acento.
 */
export function suggestions(directory, sigil, query, limit = 8) {
  const q = fold(query);
  const ranked = [];
  candidates(directory, sigil).forEach((item, order) => {
    const words = item.words.flatMap(w => fold(w).split(/[\s/]+/)).filter(Boolean);
    const whole = item.words.map(fold).join(' ');
    const tier = !q || words.some(w => w.startsWith(q)) ? 0 : whole.includes(q) ? 1 : -1;
    if (tier >= 0) ranked.push({ tier, order, item });
  });
  return ranked.sort((a, b) => a.tier - b.tier || a.order - b.order).slice(0, limit).map(({ item: { words, ...item } }) => item);
}

/** Troca a consulta (e o resto da palavra, se o cursor estava no meio) pela sugestão e deixa um espaço depois. */
export function applySuggestion(text, at, item) {
  const source = String(text ?? '');
  let end = at.start + 1 + at.query.length;
  while (end < source.length && WORD.test(source[end])) end++;
  const spaced = /\s/.test(source[end] || '');
  const out = source.slice(0, at.start) + item.insert + (spaced ? '' : ' ') + source.slice(end);
  return { text: out, caret: at.start + item.insert.length + 1 };
}

function lookup(directory, text) {
  const named = new Map();
  for (const p of directory?.people || []) if (p.handle) named.set(p.handle.toLowerCase(), 'pessoa');
  for (const c of directory?.clients || []) if (c.handle) named.set(c.handle.toLowerCase(), 'cliente');
  const screens = new Map((directory?.screens || []).map(s => [String(s.handle).toLowerCase(), s]));
  const codes = new Set((directory?.demands || []).map(d => d.code));
  const chat = directory?.scope === 'agency';
  // No chat, #tela de subconta só vale com exatamente um cliente citado na mensagem (como no servidor).
  const cited = new Set(shortMentions(text).filter(s => s.sigil === '@' && named.get(s.word.toLowerCase()) === 'cliente').map(s => s.word.toLowerCase()));
  for (const m of parseMentions(text)) if (m.kind === 'cliente') cited.add(`#${m.target}`);
  return ({ sigil, word }) => {
    if (sigil === '@') return named.get(word.toLowerCase()) || '';
    if (/^D-\d{4,}$/.test(word)) return codes.has(word) ? 'demanda' : '';
    const screen = screens.get(word.toLowerCase());
    if (!screen) return '';
    return !chat || screen.scope === 'agency' || cited.size === 1 ? 'tela' : '';
  };
}

/** O texto escapado com <mark> nas menções conhecidas (forma curta e marcas completas). Vai na camada espelhada. */
export function highlightHtml(text, directory) {
  const source = String(text ?? '');
  const kindOf = lookup(directory, source);
  const spans = parseMentions(source).map(m => ({ start: m.start, end: m.end, kind: m.kind }));
  for (const s of shortMentions(source)) {
    const kind = kindOf(s);
    if (kind) spans.push({ start: s.start, end: s.end, kind });
  }
  spans.sort((a, b) => a.start - b.start);
  let out = '';
  let last = 0;
  for (const s of spans) {
    if (s.start < last) continue;
    out += `${esc(source.slice(last, s.start))}<mark class="mention-mark mention-${s.kind}">${esc(source.slice(s.start, s.end))}</mark>`;
    last = s.end;
  }
  return out + esc(source.slice(last));
}

// ---- DOM -------------------------------------------------------------------------------------------------------
const COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textIndent', 'textAlign', 'tabSize', 'direction', 'whiteSpace', 'wordBreak', 'overflowWrap',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'];
const PASS_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta']);
let seq = 0;
const attached = new WeakMap();

/**
 * Liga as sugestões a um <textarea>. `loadDirectory()` devolve o diretório (ou uma promessa dele); é chamado uma vez,
 * no primeiro foco. A lista é um popover (fica por cima de tudo) e abre acima do campo no celular ou sem espaço embaixo.
 * @param {HTMLTextAreaElement} textarea
 * @param {{ loadDirectory: () => any }} options
 */
export function attachMentionInput(textarea, { loadDirectory }) {
  if (!textarea) return undefined;
  if (attached.has(textarea)) return attached.get(textarea);
  const id = `mention-list-${++seq}`;
  let directory = null, loading = null, items = [], active = 0, query = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let blurTimer;

  const mirror = document.createElement('div');
  mirror.className = 'mention-mirror';
  mirror.setAttribute('aria-hidden', 'true');
  textarea.after(mirror);
  const parent = textarea.parentElement;
  const positioned = parent && getComputedStyle(parent).position === 'static';
  if (positioned) parent.style.position = 'relative';

  const list = document.createElement('ul');
  list.className = 'mention-list';
  list.id = id;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', tr('Sugestões de menção'));
  const popover = 'showPopover' in HTMLElement.prototype;
  if (popover) list.setAttribute('popover', 'manual');
  textarea.setAttribute('aria-autocomplete', 'list');
  textarea.setAttribute('aria-controls', id);

  const load = () => (loading ??= Promise.resolve().then(() => loadDirectory()).then(d => { directory = d || null; fit(); paint(); return directory; }).catch(() => { loading = null; return null; }));

  function fit() {
    if (!textarea.isConnected) return;
    const cs = getComputedStyle(textarea);
    for (const key of COPY) mirror.style[key] = cs[key];
    const scrollbar = textarea.offsetWidth - textarea.clientWidth - Number.parseFloat(cs.borderLeftWidth) - Number.parseFloat(cs.borderRightWidth);
    Object.assign(mirror.style, {
      top: `${textarea.offsetTop}px`, left: `${textarea.offsetLeft}px`,
      width: `${textarea.offsetWidth - Math.max(0, scrollbar)}px`, height: `${textarea.offsetHeight}px`
    });
    mirror.scrollTop = textarea.scrollTop;
  }
  function paint() {
    const value = textarea.value;
    mirror.innerHTML = directory && /[@#]/.test(value) ? `${highlightHtml(value, directory)}\n ` : '';
    mirror.scrollTop = textarea.scrollTop;
  }

  function render() {
    list.innerHTML = items.map((item, i) => `<li role="option" id="${id}-${i}" class="mention-option mention-option-${item.kind}" aria-selected="${i === active}">`
      + `${icon(item.icon || kindIcons[item.kind] || 'grid', 16, 'mention-icon')}<span class="mention-option-main"><span class="mention-option-label">${esc(item.label)}</span><span class="mention-option-insert">${esc(item.insert)}</span></span>`
      + `<span class="mention-option-hint">${esc(tr(item.hint))}</span></li>`).join('');
    textarea.setAttribute('aria-activedescendant', `${id}-${active}`);
  }
  function place() {
    const { width, height } = list.getBoundingClientRect();
    const spot = floatNear(textarea.getBoundingClientRect(), { width, height }, { width: innerWidth, height: innerHeight }, pageZoom(),
      { preferAbove: matchMedia('(max-width: 640px)').matches });
    list.classList.toggle('is-above', spot.above);
    Object.assign(list.style, { left: `${spot.left}px`, top: `${spot.top}px` });
  }
  function open() {
    if (!list.isConnected) document.body.append(list);
    if (popover) { try { list.showPopover(); } catch { /* já aberta */ } }
    place();
  }
  function close() {
    query = null;
    items = [];
    textarea.removeAttribute('aria-activedescendant');
    if (popover) { try { list.hidePopover(); } catch { /* já fechada */ } }
    list.remove();
  }
  function update() {
    paint();
    if (!textarea.isConnected) return close();
    const at = textarea.selectionStart === textarea.selectionEnd ? mentionQueryAt(textarea.value, textarea.selectionStart) : null;
    if (!at) return close();
    if (!directory) {
      load().then(d => { if (d && document.activeElement === textarea) update(); });
      return undefined;
    }
    const next = suggestions(directory, at.sigil, at.query);
    if (!next.length) return close();
    const same = query && query.start === at.start && query.sigil === at.sigil;
    query = at;
    items = next;
    active = same ? Math.min(active, items.length - 1) : 0;
    render();
    open();
    return undefined;
  }
  function choose(i) {
    const item = items[i];
    if (!item || !query) return;
    const out = applySuggestion(textarea.value, query, item);
    close();
    textarea.value = out.text;
    textarea.focus();
    textarea.setSelectionRange(out.caret, out.caret);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Captura no próprio campo: roda antes de quem envia com Enter (o chat), e para a tecla quando a lista está aberta.
  const onKey = ev => {
    if (!query || !items.length || ev.isComposing) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      active = (active + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      render();
      list.children[active]?.scrollIntoView?.({ block: 'nearest' });
    } else if ((ev.key === 'Enter' && !ev.shiftKey) || ev.key === 'Tab') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      choose(active);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      close();
    }
  };
  const onKeyUp = ev => { if (!PASS_KEYS.has(ev.key)) update(); };
  const onScroll = () => { mirror.scrollTop = textarea.scrollTop; };
  const onFocus = () => { clearTimeout(blurTimer); load(); };
  const onBlur = () => { blurTimer = setTimeout(close, 120); };
  const onListDown = ev => ev.preventDefault();
  const onListClick = ev => {
    const option = ev.target.closest?.('[role="option"]');
    if (option) choose(Number(option.id.slice(id.length + 1)));
  };
  const onResize = () => { fit(); if (query) place(); };
  const onReset = () => setTimeout(() => { paint(); close(); });

  // Quem limpa o campo por código (depois de enviar) não dispara "input": a camada acompanha mesmo assim.
  const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  Object.defineProperty(textarea, 'value', { configurable: true, get() { return native.get.call(this); }, set(v) { native.set.call(this, v); paint(); } });

  textarea.addEventListener('keydown', onKey, true);
  textarea.addEventListener('keyup', onKeyUp);
  textarea.addEventListener('input', update);
  textarea.addEventListener('click', update);
  textarea.addEventListener('scroll', onScroll);
  textarea.addEventListener('focus', onFocus);
  textarea.addEventListener('blur', onBlur);
  textarea.form?.addEventListener('reset', onReset);
  list.addEventListener('pointerdown', onListDown);
  list.addEventListener('click', onListClick);
  addEventListener('resize', onResize);
  const resizer = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  resizer?.observe(textarea);
  fit();
  if (document.activeElement === textarea) load();

  const api = {
    refresh: () => { fit(); paint(); },
    destroy() {
      close();
      clearTimeout(blurTimer);
      resizer?.disconnect();
      removeEventListener('resize', onResize);
      textarea.removeEventListener('keydown', onKey, true);
      textarea.removeEventListener('keyup', onKeyUp);
      textarea.removeEventListener('input', update);
      textarea.removeEventListener('click', update);
      textarea.removeEventListener('scroll', onScroll);
      textarea.removeEventListener('focus', onFocus);
      textarea.removeEventListener('blur', onBlur);
      textarea.form?.removeEventListener('reset', onReset);
      textarea.removeAttribute('aria-autocomplete');
      textarea.removeAttribute('aria-controls');
      delete textarea.value;
      mirror.remove();
      if (positioned) parent.style.position = '';
      attached.delete(textarea);
    }
  };
  attached.set(textarea, api);
  return api;
}
