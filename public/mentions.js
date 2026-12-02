// Pílulas de menção na tela (spec 5.3 e 5.8): a extensão do marked, o texto simples com pílulas,
// o cartão de cada tipo e a parte de DOM que confere rótulos e abre o cartão ao passar o mouse ou focar.
import { icon } from './icons.js';
import { tr } from './i18n.js';
import { mentionScreens, parseMentions, refParts } from './mention-format.js';
import { floatNear, pageZoom } from './mention-input.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TOKEN = /^([@#])\[([^\]\n]{1,80})\]\((pessoa|cliente|tela|demanda|post):([A-Za-z0-9_./@-]{1,160})\)/;
const PARTIAL = /[@#]\[(?:[^\]\n]{0,80}|[^\]\n]{1,80}\](?:\([a-z]*(?::[A-Za-z0-9_./@-]{0,160})?)?)$/;
const sigilKinds = { '@': ['pessoa', 'cliente'], '#': ['tela', 'demanda', 'post'] };
const kindIcons = { pessoa: 'contacts', cliente: 'users', demanda: 'check', post: 'send' };
const accountStatus = { Active: 'Ativa', Paused: 'Pausada', Closed: 'Encerrada' };
const postStatus = { draft: 'Rascunho', scheduled: 'Agendado', in_review: 'Em aprovação', in_progress: 'Publicando', published: 'Publicado', failed: 'Falhou' };
const ws = id => encodeURIComponent(id);
const screenOf = key => mentionScreens.find(s => s.key === key);
const when = (iso, withTime = true) => {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return '';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', ...(withTime && { hour: '2-digit', minute: '2-digit' }) }).format(new Date(at));
};

/** Destino do clique (spec 5.3). Pessoa não tem destino: o clique fixa o cartão. */
export function mentionHref(ref) {
  const parts = refParts(ref);
  if (!parts) return null;
  if (parts.kind === 'cliente') return `/app?workspace=${ws(parts.id)}#dashboard`;
  if (parts.kind === 'tela') {
    const screen = screenOf(parts.key);
    if (!screen) return null;
    return parts.workspace ? `/app?workspace=${ws(parts.workspace)}#${screen.route}` : `/app#${screen.route}`;
  }
  if (parts.kind === 'demanda') return `/app?workspace=${ws(parts.workspace)}#production/${encodeURIComponent(parts.id)}`;
  if (parts.kind === 'post') return `/app?workspace=${ws(parts.workspace)}#marketing/social/${encodeURIComponent(parts.id)}`;
  return null;
}

function iconFor(kind, ref) {
  if (kind === 'tela') return screenOf(refParts(ref)?.key)?.icon || 'grid';
  return kindIcons[kind] || 'grid';
}

export function pillHtml({ sigil, label, kind, ref }) {
  const href = mentionHref(ref);
  const code = kind === 'demanda' && /^D-\d+/.exec(label)?.[0];
  const text = code ? `<span class="mention-code">${esc(code)}</span>${esc(label.slice(code.length))}` : esc(label);
  const inner = `${icon(iconFor(kind, ref), 13, 'mention-icon')}<span class="mention-text"><span class="mention-sigil">${sigil}</span>${text}</span>`;
  const attrs = `class="mention mention-${kind}" data-mention="${esc(ref)}" data-label="${esc(label)}"`;
  return href ? `<a ${attrs} href="${esc(href)}">${inner}</a>` : `<button type="button" ${attrs}>${inner}</button>`;
}

/** Extensão inline do marked: a marca vira pílula; dentro de código o marked nem chega aqui. */
export const mentionExtension = {
  name: 'mention',
  level: 'inline',
  start(src) {
    const at = src.search(/[@#]\[/);
    return at < 0 ? undefined : at;
  },
  tokenizer(src) {
    const m = TOKEN.exec(src);
    if (!m || !sigilKinds[m[1]].includes(m[3])) return undefined;
    return { type: 'mention', raw: m[0], sigil: m[1], label: m[2], kind: m[3], target: m[4], ref: `${m[3]}:${m[4]}` };
  },
  renderer: token => pillHtml(token)
};

/** Texto simples (comentários): escapa tudo e troca as marcas por pílulas. */
export function mentionHtml(text) {
  const source = String(text ?? '');
  let out = '';
  let last = 0;
  for (const m of parseMentions(source)) {
    out += esc(source.slice(last, m.start)) + pillHtml(m);
    last = m.end;
  }
  return out + esc(source.slice(last));
}

/** Durante a resposta em andamento, uma marca começada e não fechada no fim fica escondida. */
export const hidePartialMention = text => String(text ?? '').replace(PARTIAL, '');

const link = (url, text) => url ? `<a class="mention-card-link" href="${esc(url)}">${esc(tr(text))}</a>` : '';
const line = (label, value) => value === '' || value == null ? '' : `<div><dt>${esc(tr(label))}</dt><dd>${esc(value)}</dd></div>`;

/** O cartão de cada tipo (spec 5.3). `data` é a resposta de /api/mentions/cards com detalhe. */
export function cardHtml(ref, data) {
  const kind = refParts(ref)?.kind || '';
  if (!data) return `<div class="mention-card"><p class="dim">${esc(tr('Sem acesso a esta menção.'))}</p></div>`;
  if (data.deleted) {
    return `<div class="mention-card"><p class="mention-card-title is-deleted">${esc(data.label)}</p><p class="dim">${esc(tr(kind === 'post' ? 'Post excluído' : 'Demanda excluída'))}</p></div>`;
  }
  const c = data.card;
  if (!c) return `<div class="mention-card"><p class="mention-card-title">${esc(data.label)}</p><p class="dim">${esc(tr('Carregando…'))}</p></div>`;
  const head = (title, sub) => `<p class="mention-card-title">${icon(iconFor(kind, ref), 15, 'mention-icon')}<span>${esc(title)}</span></p>${sub ? `<p class="mention-card-sub">${esc(sub)}</p>` : ''}`;
  if (c.kind === 'pessoa') {
    return `<div class="mention-card mention-card-pessoa">${head(c.name, c.handle ? `@${c.handle}` : '')}<dl>${line('Função', tr(c.role || ''))}${line('Demandas na vez', String(c.turn ?? 0))}</dl>${link(c.teamUrl, 'Ver na Equipe')}</div>`;
  }
  if (c.kind === 'cliente') {
    return `<div class="mention-card mention-card-cliente">${head(c.name, c.handle ? `@${c.handle}` : '')}<dl>${line('Situação', tr(accountStatus[c.status] || c.status || ''))}${line('Plano', c.plan)}${line('Demandas abertas', c.open == null ? '' : String(c.open))}${line('Atrasadas', c.late == null ? '' : String(c.late))}</dl>${link(c.url, 'Abrir subconta')}</div>`;
  }
  if (c.kind === 'tela') {
    return `<div class="mention-card mention-card-tela">${head(c.name, c.client ? `${tr('Cliente')}: ${c.client}` : '')}<p class="mention-card-desc">${esc(tr(c.desc || ''))}</p>${link(c.url, 'Abrir')}</div>`;
  }
  if (c.kind === 'demanda') {
    return `<div class="mention-card mention-card-demanda"><p class="mention-card-title"><span class="mention-code">${esc(c.code)}</span><span>${esc(c.title)}</span></p><dl>${line('Cliente', c.client)}${line('Etapa', c.step)}${line('Na vez de', c.person)}${line('Prazo da etapa', when(c.due))}</dl>${link(c.url, 'Abrir demanda')}</div>`;
  }
  if (c.kind === 'post') {
    return `<div class="mention-card mention-card-post">${head(tr('Post'), c.client || '')}<p class="mention-card-desc">${esc(c.text)}</p><dl>${line('Situação', tr(postStatus[c.status] || c.status || ''))}${line('Data', when(c.date))}${line('Redes', (c.networks || []).join(', '))}</dl>${link(c.url, 'Abrir post')}</div>`;
  }
  return `<div class="mention-card"><p class="mention-card-title">${esc(data.label)}</p></div>`;
}

/** A demanda que o Graao criou, mostrada embaixo da resposta (spec 4). */
export function actionCardHtml(action) {
  const facts = [action.client ? `@${action.client}` : '', action.step ? `${tr('Etapa')}: ${action.step}` : '', action.turn ? `${tr('Na vez de')} ${action.turn}` : '', action.due ? `${tr('Prazo')} ${when(action.due, false)}` : ''].filter(Boolean);
  return `<div class="mention-action">${icon('check', 16, 'mention-icon')}<div class="mention-action-main"><p><span class="mention-code">${esc(action.code)}</span> <b>${esc(action.title)}</b></p>${facts.length ? `<p class="dim">${facts.map(esc).join(' · ')}</p>` : ''}</div>${action.url ? `<a class="mention-card-link" href="${esc(action.url)}">${esc(tr('Abrir'))}</a>` : ''}</div>`;
}

// ---- DOM -------------------------------------------------------------------------------------------------------
const CACHE_MS = 60_000;
const BATCH = 30;
const light = new Map(), detailed = new Map();
const fresh = (cache, ref) => { const hit = cache.get(ref); return hit && Date.now() - hit.at < CACHE_MS ? hit : null; };
const cardsUrl = (items, detail) => `/api/mentions/cards?refs=${items.map(([ref, label]) => encodeURIComponent(`${ref}|${label}`)).join(',')}${detail ? '&detail=1' : ''}`;

function applyLabel(pill, data) {
  if (data === null) {
    const plain = document.createElement('span');
    plain.className = 'mention-plain';
    plain.textContent = `${pill.dataset.mention.startsWith('pessoa:') || pill.dataset.mention.startsWith('cliente:') ? '@' : '#'}${pill.dataset.label || ''}`;
    pill.replaceWith(plain);
    return;
  }
  if (data.deleted) {
    pill.classList.add('is-deleted');
    pill.title = tr(pill.dataset.mention.startsWith('post:') ? 'Post excluído' : 'Demanda excluída');
  }
  if (data.label && data.label !== pill.dataset.label) {
    const text = pill.querySelector('.mention-text');
    const kind = refParts(pill.dataset.mention)?.kind;
    if (text) text.innerHTML = pillHtml({ sigil: text.querySelector('.mention-sigil')?.textContent || '#', label: data.label, kind, ref: pill.dataset.mention }).replace(/^.*?<span class="mention-text">|<\/span><\/(a|button)>$/g, '');
    pill.dataset.label = data.label;
  }
}

/**
 * Liga as pílulas de `root`: confere os rótulos (em lotes de 30) e abre o cartão com mouse, foco ou toque.
 * `request(url)` devolve o JSON da rota. Pílulas novas (mensagens que chegam) são vistas sozinhas.
 */
export function installMentions(root, { request }) {
  if (!root || root.__mentions) return root?.__mentions;
  let openFor = null, lastPointer = 'mouse';
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let timer;
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let closer;
  const pop = document.createElement('div');
  pop.className = 'mention-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', tr('Detalhes da menção'));
  const popover = 'showPopover' in HTMLElement.prototype;
  if (popover) pop.setAttribute('popover', 'manual'); else pop.hidden = true;
  document.body.append(pop);

  async function refresh(container = root) {
    // A resposta do chat em andamento é redesenhada a cada pedaço; confere quando ela termina.
    const pills = [...container.querySelectorAll('.mention[data-mention]:not([data-mention-checked])')].filter(pill => !pill.closest('.streaming'));
    if (!pills.length) return;
    for (const pill of pills) pill.dataset.mentionChecked = '1';
    const wanted = new Map();
    for (const pill of pills) if (!fresh(light, pill.dataset.mention)) wanted.set(pill.dataset.mention, pill.dataset.label || '');
    const items = [...wanted];
    for (let i = 0; i < items.length; i += BATCH) {
      try {
        const answer = await request(cardsUrl(items.slice(i, i + BATCH), false));
        for (const [ref] of items.slice(i, i + BATCH)) light.set(ref, { at: Date.now(), data: answer?.[ref] ?? null });
      } catch { /* sem resposta: a pílula fica como veio */ }
    }
    for (const pill of pills) { const hit = light.get(pill.dataset.mention); if (hit && pill.isConnected) applyLabel(pill, hit.data); }
  }

  const place = pill => {
    const box = pop.getBoundingClientRect(), z = pageZoom();
    const size = { width: box.width || 300 * z, height: box.height || 160 * z };
    const spot = floatNear(pill.getBoundingClientRect(), size, { width: innerWidth, height: innerHeight }, z);
    Object.assign(pop.style, { left: `${spot.left}px`, top: `${spot.top}px` });
  };
  async function open(pill) {
    clearTimeout(closer);
    const ref = pill.dataset.mention;
    openFor = pill;
    pill.setAttribute('aria-expanded', 'true');
    const hit = fresh(detailed, ref);
    pop.innerHTML = cardHtml(ref, hit ? hit.data : { label: pill.dataset.label });
    if (popover) { try { pop.showPopover(); } catch { /* já aberto */ } } else pop.hidden = false;
    place(pill);
    if (hit) return;
    try {
      const answer = await request(cardsUrl([[ref, pill.dataset.label || '']], true));
      detailed.set(ref, { at: Date.now(), data: answer?.[ref] ?? null });
      if (openFor === pill) { pop.innerHTML = cardHtml(ref, answer?.[ref] ?? null); place(pill); }
    } catch { if (openFor === pill) pop.innerHTML = cardHtml(ref, { label: pill.dataset.label, card: null }); }
  }
  function close(focusBack = false) {
    clearTimeout(timer);
    if (!openFor) return;
    const pill = openFor;
    openFor = null;
    pill.removeAttribute('aria-expanded');
    if (popover) { try { pop.hidePopover(); } catch { /* já fechado */ } } else pop.hidden = true;
    if (focusBack && pill.isConnected) pill.focus();
  }
  const later = fn => { clearTimeout(closer); closer = setTimeout(fn, 200); };
  const pillOf = target => target?.closest?.('.mention[data-mention]');

  const onPointerDown = ev => { lastPointer = ev.pointerType || 'mouse'; };
  const onOver = ev => {
    const pill = pillOf(ev.target);
    if (!pill || ev.pointerType === 'touch') return;
    clearTimeout(closer); clearTimeout(timer);
    if (openFor !== pill) timer = setTimeout(() => open(pill), 300);
  };
  const onOut = ev => {
    const pill = pillOf(ev.target);
    if (!pill || ev.pointerType === 'touch' || pill.contains(ev.relatedTarget)) return;
    clearTimeout(timer);
    later(() => { if (!pop.matches(':hover')) close(); });
  };
  const onFocus = ev => { const pill = pillOf(ev.target); if (pill) { clearTimeout(timer); timer = setTimeout(() => open(pill), 300); } };
  const onBlur = ev => { if (pillOf(ev.target) && !pop.contains(ev.relatedTarget)) later(() => { if (!pop.contains(document.activeElement)) close(); }); };
  const onClick = ev => {
    const pill = pillOf(ev.target);
    if (!pill) return;
    // Toque: o primeiro abre o cartão; o botão do cartão leva ao destino. Pessoa (botão): o clique fixa o cartão.
    if (lastPointer === 'touch' && openFor !== pill) { ev.preventDefault(); open(pill); return; }
    if (pill.tagName === 'BUTTON') { ev.preventDefault(); if (openFor === pill) close(); else open(pill); }
  };
  const onKey = ev => { if (ev.key === 'Escape' && openFor) { ev.stopPropagation(); close(true); } };
  const onDocDown = ev => { if (openFor && !pop.contains(ev.target) && !openFor.contains(ev.target)) close(); };

  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('focusout', onBlur);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  pop.addEventListener('keydown', onKey);
  pop.addEventListener('pointerleave', () => later(() => close()));
  pop.addEventListener('pointerenter', () => clearTimeout(closer));
  document.addEventListener('pointerdown', onDocDown, true);
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let queued;
  const observer = new MutationObserver(() => { clearTimeout(queued); queued = setTimeout(() => refresh(), 60); });
  observer.observe(root, { childList: true, subtree: true });
  refresh();

  const api = {
    refresh,
    close,
    destroy() {
      observer.disconnect();
      close();
      pop.remove();
      document.removeEventListener('pointerdown', onDocDown, true);
      for (const [type, fn] of [['pointerdown', onPointerDown], ['pointerover', onOver], ['pointerout', onOut], ['focusin', onFocus], ['focusout', onBlur], ['click', onClick], ['keydown', onKey]]) root.removeEventListener(type, fn);
      delete root.__mentions;
    }
  };
  root.__mentions = api;
  return api;
}
