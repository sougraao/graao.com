// graao sidebar, shared by the sub-account and agency shells.
// Collapsed it is a 64px icon rail with tooltips; expanded it adds labels and section headings.
import { icon as i } from './icons.js';
import { tr } from './i18n.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const initials = s => String(s || '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || 'G';

// O menu lembra, neste navegador, se ficou expandido ou recolhido: uma chave para a agência ('agencia') e outra
// para as subcontas ('subconta'). Só em telas largas: no celular o menu expandido cobre a tela, então ali ele
// sempre abre recolhido e o clique não muda o que ficou guardado.
const navKey = area => `go.nav.${area}`;
const wideScreen = () => typeof innerWidth !== 'number' || innerWidth > 700;

/** @param {'agencia'|'subconta'} area @param {boolean} fallback estado sem nada guardado */
export function savedNav(area, fallback) {
  if (!wideScreen()) return false;
  try {
    const value = localStorage.getItem(navKey(area));
    return value === 'open' ? true : value === 'closed' ? false : fallback;
  } catch { return fallback; }
}

/** @param {'agencia'|'subconta'} area @param {boolean} open */
export function rememberNav(area, open) {
  if (!wideScreen()) return;
  try { localStorage.setItem(navKey(area), open ? 'open' : 'closed'); } catch { /* Modo privado: só não lembra. */ }
}

// Panel glyph: official lucide-animated panel-left-close / panel-left-open matching sidebar state.
const panelIcon = open => i(open ? 'panelClose' : 'panel', 18, 'panel-icon');

const item = ({ href, label, icon, current, external, reorderable }) => {
  const text = tr(label);
  const glyph = i(icon, 18);
  return `<a class="nav-link${current ? ' current' : ''}" href="${esc(href)}" data-tip="${esc(text)}" aria-label="${esc(text)}"${current ? ' aria-current="page"' : ''}${external ? ' target="_blank" rel="noopener"' : ''}${reorderable ? ' data-menu-item draggable="false"' : ''}>${reorderable ? `<span class="side-menu-grip">${glyph}</span>` : glyph}<span class="side-text">${esc(text)}</span>${external ? `<span class="side-ext">${i('external', 13)}</span>` : ''}</a>`;
};

export function orderedNavItems(items, order = []) {
  const remaining = new Map(items.map(entry => [entry.href, entry]));
  const sorted = [];
  for (const href of order) {
    if (!remaining.has(href)) continue;
    sorted.push(remaining.get(href));
    remaining.delete(href);
  }
  return [...sorted, ...remaining.values()];
}

export function moveNavItem(items, source, target, after) {
  const from = items.indexOf(source), at = items.indexOf(target);
  const to = at + Number(after) - Number(from < at);
  if (from < 0 || at < 0 || from === at || from === to) return items;
  const order = [...items];
  order.splice(from, 1);
  order.splice(to, 0, source);
  return order;
}

/** Install on the stable app root, since the sidebar links are replaced when the current page renders. */
export function installNavReorder(root, { enabled, save }) {
  const selector = 'a[data-menu-item]';
  let drag = null, suppressClick = false;

  function destination(state, scroll = false) {
    const { x, y, rail, nav, items } = state;
    const bounds = rail.getBoundingClientRect(), viewport = nav.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < viewport.top || y > bounds.bottom) return null;
    if (scroll && y <= viewport.bottom) {
      const edge = 32;
      if (y < viewport.top + edge) nav.scrollTop -= 9;
      else if (y > viewport.bottom - edge) nav.scrollTop += 9;
    }
    const visible = items.flatMap(link => {
      const rect = link.getBoundingClientRect();
      if (!nav.contains(link)) return y > viewport.bottom ? [{ link, mid: rect.top + rect.height / 2 }] : [];
      const top = Math.max(viewport.top, rect.top), bottom = Math.min(viewport.bottom, rect.bottom);
      return bottom - top >= 6 ? [{ link, mid: (top + bottom) / 2 }] : [];
    });
    const next = visible.find(item => y < item.mid);
    const target = next || visible.at(-1);
    if (!target) return null;
    const after = !next;
    const order = moveNavItem(items, state.source, target.link, after);
    return order === items ? null : { link: target.link, after, order };
  }

  function end() {
    if (!drag) return;
    const { pointer, frame, source, rail, marker } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    delete source.dataset.menuDragging;
    delete rail.dataset.menuDragging;
    if (marker) delete marker.dataset.menuDrop;
    if (root.hasPointerCapture(pointer)) root.releasePointerCapture(pointer);
  }

  function preview() {
    if (!drag.source.isConnected) { end(); return; }
    const drop = destination(drag, true);
    if (drag.marker && drag.marker !== drop?.link) delete drag.marker.dataset.menuDrop;
    drag.marker = drop?.link;
    if (drop) drop.link.dataset.menuDrop = drop.after ? 'after' : 'before';
    drag.frame = requestAnimationFrame(preview);
  }

  root.addEventListener('pointerdown', event => {
    if (!event.isPrimary) return;
    end();
    suppressClick = false;
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !enabled()) return;
    const source = event.target.closest(selector);
    if (!source || event.pointerType === 'touch' && !event.target.closest('.side-menu-grip')) return;
    const rail = source.closest('.g-side');
    const items = [...rail.querySelectorAll(selector)];
    if (items.length < 2) return;
    drag = { source, rail, items, nav: rail.querySelector('.side-nav'), pointer: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, frame: 0, marker: null };
  });
  addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (drag.frame || Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 6) return;
    if (!drag.source.isConnected) { end(); return; }
    root.setPointerCapture(event.pointerId);
    drag.source.dataset.menuDragging = '';
    drag.rail.dataset.menuDragging = '';
    suppressClick = true;
    preview();
  });
  addEventListener('pointerup', event => {
    if (drag?.pointer !== event.pointerId) return;
    const drop = drag.frame && drag.source.isConnected && destination({ ...drag, x: event.clientX, y: event.clientY });
    const focus = drag.source === document.activeElement ? drag.source.getAttribute('href') : '';
    end();
    if (drop) save(drop.order.map(link => link.getAttribute('href')), focus);
  });
  addEventListener('pointercancel', event => { if (drag?.pointer === event.pointerId) end(); });
  root.addEventListener('lostpointercapture', event => { if (event.target === root && drag?.pointer === event.pointerId) end(); });
  addEventListener('blur', end);
  addEventListener('keydown', event => { if (event.key === 'Escape') end(); });
  root.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

/**
 * Como a marca aparece no topo do menu: 'mark-name' (isotipo e nome), 'name' ou 'mark'.
 * A marca do graao (agency null) aparece só com o gato; a da agência segue a escolha feita em
 * Configurações › Empresa e marca. Sem logotipo não há isotipo da agência para mostrar sozinho.
 * @param {{logo?:string, logoDisplay?:string}|null} agency
 */
export const sideBrand = agency => {
  if (!agency) return 'mark';
  const show = ['mark-name', 'name', 'mark'].includes(agency.logoDisplay) ? agency.logoDisplay : 'mark-name';
  return show === 'mark' && !agency.logo ? 'name' : show;
};

/**
 * @param {object} o
 * @param {string} o.label        aria-label of the aside
 * @param {string} o.home         href of the logo
 * @param {string} o.brand        brand name
 * @param {string} o.mark         logo markup (svg or img)
 * @param {'mark-name'|'name'|'mark'} [o.show] what the logo shows (default: both)
 * @param {{name:string, caption:string, attr:string, tip:string, logo?:string}} o.account
 * @param {string} o.toggle     data attribute of the collapse/expand action
 * @param {boolean} o.open      whether the sidebar is expanded
 * @param {{title:string, items:object[]}[]} o.groups
 * @param {object[]} o.footer
 */
export function sidebar(o) {
  const groups = o.groups.filter(g => g.items.length).map(g =>
    `<div class="side-group" role="group" aria-label="${esc(tr(g.title))}"><p class="side-label" aria-hidden="true"><span class="side-text">${esc(tr(g.title))}</span></p>${g.items.map(item).join('')}</div>`).join('');
  const action = o.open ? tr('Recolher menu') : tr('Expandir menu');
  const toggle = `<button type="button" class="side-toggle" ${o.toggle} aria-expanded="${o.open}" aria-label="${action}" aria-keyshortcuts="Control+B" data-tip="${action} · Ctrl B">${panelIcon(o.open)}</button>`;
  const avatar = o.account.logo
    ? `<span class="side-avatar side-avatar-logo"><img src="${esc(o.account.logo)}" alt=""></span>`
    : `<span class="side-avatar">${esc(initials(o.account.name))}</span>`;
  const show = o.show || 'mark-name';
  // Só o nome: o menu recolhido não tem espaço para texto, então ali o isotipo continua aparecendo.
  const mark = show === 'name' ? `<span class="side-rail-mark">${o.mark}</span>` : o.mark;
  const word = show === 'mark' ? '' : `<span class="side-text side-word">${esc(o.brand)}</span>`;
  return `<aside class="sidebar g-side" aria-label="${esc(tr(o.label))}">
    <div class="side-head"><a class="logo logo-${show}" href="${esc(o.home)}" aria-label="${esc(o.brand)}">${mark}${word}</a>${toggle}</div>
    <button class="side-account" ${o.account.attr} data-tip="${esc(tr(o.account.tip))}" aria-label="${esc(tr(o.account.tip))}: ${esc(o.account.name)}">${avatar}<span class="side-text side-account-text"><b>${esc(o.account.name)}</b><small>${esc(tr(o.account.caption))}</small></span><span class="side-text side-updown">${i('updown', 15)}</span></button>
    <nav class="side-nav" aria-label="${esc(tr('Módulos'))}">${groups}</nav>
    ${o.footer.length ? `<div class="side-foot">${o.footer.map(item).join('')}</div>` : ''}
  </aside>`;
}
