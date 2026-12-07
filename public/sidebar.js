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

const item = ({ href, label, icon, current, external }) => {
  const text = tr(label);
  return `<a class="nav-link${current ? ' current' : ''}" href="${esc(href)}" data-tip="${esc(text)}" aria-label="${esc(text)}"${current ? ' aria-current="page"' : ''}${external ? ' target="_blank" rel="noopener"' : ''}>${i(icon, 18)}<span class="side-text">${esc(text)}</span>${external ? `<span class="side-ext">${i('external', 13)}</span>` : ''}</a>`;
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

export function mountNavOrder(list, defaults, order) {
  let items = orderedNavItems(defaults, order);
  function draw() {
    list.innerHTML = items.map(({ href, label, icon }, index) => {
      const moveButton = (step, text, glyph, disabled) => `<button type="button" class="icon-btn" data-menu-move="${step}" aria-label="${esc(`${tr(text)} · ${label}`)}" title="${esc(tr(text))}"${disabled ? ' disabled' : ''}>${i(glyph, 16, step === -1 ? 'menu-order-up' : '')}</button>`;
      const first = index === 0;
      return `<li data-menu-index="${index}"><input type="hidden" name="menu" value="${esc(href)}">${i(icon, 17)}<span class="menu-order-label">${esc(label)}</span>${first ? `<span class="menu-order-home">${esc(tr('Página inicial'))}</span>` : ''}<span class="menu-order-actions">${moveButton('first', 'Tornar página inicial', 'home', first)}${moveButton(-1, 'Mover para cima', 'chevron', first)}${moveButton(1, 'Mover para baixo', 'chevron', index === items.length - 1)}</span></li>`;
    }).join('');
  }
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-menu-move]');
    if (!button) return;
    const step = button.dataset.menuMove;
    const from = Number(button.closest('li').dataset.menuIndex);
    const to = step === 'first' ? 0 : from + Number(step);
    items.splice(to, 0, ...items.splice(from, 1));
    draw();
    const row = list.children[to];
    (row.querySelector(`[data-menu-move="${step}"]:enabled`) || row.querySelector('button:enabled'))?.focus();
  });
  list.closest('form').querySelector('[data-menu-reset]').addEventListener('click', () => {
    items = [...defaults];
    draw();
  });
  draw();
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
 * @param {boolean} [o.customize] show the sub-account menu order editor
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
    <div class="side-foot">${o.footer.map(item).join('')}${o.customize ? `<button type="button" class="nav-link" data-act="menu-order" data-tip="${esc(tr('Reorganizar menus'))}" aria-label="${esc(tr('Reorganizar menus'))}" aria-haspopup="dialog">${i('sort', 18)}<span class="side-text">${esc(tr('Reorganizar menus'))}</span></button>` : ''}</div>
  </aside>`;
}
