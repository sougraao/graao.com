// Gantt por dia: cabeçalho de meses e dias, uma linha por item, barras que se arrastam na horizontal e andam com as
// setas (somam e gravam uma vez), Esc desiste e Enter abre. Usado pela Linha do tempo dos Eventos e pelo Calendário.
// As datas são dias do calendário (AAAA-MM-DD), contados em UTC: fuso e horário de verão nunca deslocam um dia.

const h = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
const DAY = 86_400_000, LIMIT = 550;
export const timelineZooms = { day: 36, week: 14 };
const number = iso => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
const isoDay = value => new Date(value * DAY).toISOString().slice(0, 10);
export const shiftDay = (iso, days) => isoDay(number(iso) + days);
const format = options => new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' });
const dated = format({ dateStyle: 'medium' });
/** "1 de dez. de 2026". */
export const dayLabel = iso => dated.format(new Date(`${iso}T12:00:00Z`));
const monthName = format({ month: 'long', year: 'numeric' }), weekday = format({ weekday: 'narrow' });

/** Dias desenhados: folga em volta dos itens, hoje se estiver perto, e um limite para uma data perdida não esticar tudo. */
export function timelineRange(dates, today) {
  const days = dates.filter(Boolean).map(number).sort((a, b) => a - b), now = number(today);
  if (!days.length) return { start: isoDay(now - 7), days: 42, hasToday: true };
  const near = now >= days[0] - 120 && now <= days.at(-1) + 120;
  let start = Math.min(days[0], near ? now : Infinity) - 7;
  const end = Math.max(days.at(-1), near ? now : -Infinity) + 14;
  let total = Math.max(42, end - start + 1);
  // Histórico longo: a janela acompanha hoje (o que vem pela frente importa mais); longe de hoje, fica onde está a maioria.
  if (total > LIMIT) { total = LIMIT; start = near ? Math.min(now - 120, end - LIMIT + 1) : days[Math.floor(days.length / 2)] - Math.floor(LIMIT / 2); }
  return { start: isoDay(start), days: total, hasToday: now >= start && now < start + total };
}

/** Janela dos dias e a coluna de cada dia nela (-1 fora). */
export function ganttLayout(dates, today) {
  const range = timelineRange(dates, today), first = number(range.start);
  const inside = iso => { const at = number(iso) - first; return at >= 0 && at < range.days ? at : -1; };
  return { range, inside, todayAt: range.hasToday ? number(today) - first : -1 };
}

function header(range, zoom) {
  const first = number(range.start), months = [], days = [];
  for (let n = 0; n < range.days; n++) {
    const iso = isoDay(first + n), date = new Date(`${iso}T12:00:00Z`), month = iso.slice(0, 7);
    if (months.at(-1)?.key === month) months.at(-1).span++; else months.push({ key: month, span: 1, text: monthName.format(date) });
    if (zoom === 'day' || date.getUTCDay() === 1) days.push(`<span style="--at:${n}" class="${[0, 6].includes(date.getUTCDay()) ? 'is-weekend' : ''}">${zoom === 'day' ? `<small>${weekday.format(date)}</small>` : ''}${Number(iso.slice(8))}</span>`);
  }
  let at = 0;
  const names = months.map(month => { const html = `<b style="--at:${at};--span:${month.span}">${h(month.text[0].toUpperCase() + month.text.slice(1))}</b>`; at += month.span; return html; });
  return `<div class="ep-tl-head"><div class="ep-tl-name"></div><div class="ep-tl-track"><div class="ep-tl-months">${names.join('')}</div><div class="ep-tl-days">${days.join('')}</div></div></div>`;
}

/** A moldura: contêiner (com `attrs`), rolagem (com `scroll`), cabeçalho, linha de hoje e as linhas em `body`. */
export function ganttFrame({ layout, zoom, attrs, scroll, body }) {
  const { range, todayAt } = layout;
  return `<div class="ep-tl" ${attrs} data-day="${timelineZooms[zoom]}" data-today="${todayAt >= 0 ? todayAt : ''}" style="--ep-day:${timelineZooms[zoom]}px;--ep-days:${range.days}"><div class="ep-tl-scroll" ${scroll} tabindex="0" role="region" aria-label="Linha do tempo">${header(range, zoom)}${todayAt >= 0 ? `<div class="ep-tl-today" style="--at:${todayAt}" aria-hidden="true"></div>` : ''}${body}</div></div>`;
}

/** Gantt genérico: um grupo por tipo, uma linha por item. Linhas sem dia na janela dizem onde estão. */
export function ganttHtml({ scope, groups, zoom, today }) {
  const layout = ganttLayout(groups.flatMap(group => group.rows.map(row => row.day)), today);
  const bar = (row, at) => {
    const classes = ['ep-tl-bar', row.className, row.locked ? 'is-locked' : ''].filter(Boolean).join(' ');
    return `<button type="button" class="${classes}" data-gantt-bar="${h(row.key)}" style="--at:${at}" title="${h(row.locked || `${row.title} · ${dayLabel(row.day)}`)}" aria-label="${h(row.title)}, ${h(dayLabel(row.day))}. ${row.locked ? h(row.locked) : 'Setas movem um dia, Enter abre.'}"><span data-gantt-date></span></button>`;
  };
  const line = row => {
    const at = row.day ? layout.inside(row.day) : -1;
    return `<div class="ep-tl-row"><button type="button" class="ep-tl-name" data-gantt-open="${h(row.key)}" title="${h(row.title)}">${h(row.title)}</button><div class="ep-tl-track">${at >= 0 ? bar(row, at) : `<span class="ep-tl-none">${row.day ? `Fora do período: ${h(dayLabel(row.day))}` : 'Sem data'}</span>`}</div></div>`;
  };
  const body = groups.map(group => `<div class="ep-tl-row is-group"><div class="ep-tl-name">${h(group.label)}</div><div class="ep-tl-track"></div></div>${group.rows.map(line).join('')}`).join('');
  return ganttFrame({ layout, zoom, attrs: `data-gantt="${h(scope)}"`, scroll: 'data-gantt-scroll', body });
}

/** Leva a rolagem de volta para onde estava, ou para perto de hoje. */
export function placeGantt(scroll, left, top) {
  if (!scroll) return;
  const { day, today } = scroll.parentElement?.dataset || {};
  scroll.scrollTo({ left: left ?? (today === '' || today === undefined ? 0 : Math.max(0, today * day - scroll.clientWidth / 4)), top, behavior: 'instant' });
}

/**
 * Arraste e teclado de barras, com os seletores de quem desenhou. `keyOf(bar)` dá a chave que `lookup`, `move` e
 * `open` recebem; `accept(bar)` descarta barras de outro desenho. `lookup(key)` → `{ day, locked, title }` ou null.
 * `move(key, day)` grava: devolve `false` quando a pessoa desistiu, ou um aviso para juntar ao "Remarcado"; lança
 * com a mensagem do servidor. `focus(key)` é o seletor da barra depois de redesenhar.
 */
export function installBars({ bar: barSelector, frame, scroll: scrollSelector, tip, keyOf, accept = () => true, focus, lookup, move: save, open: openKey, repaint, flash, settled = async () => {}, listen = (type, fn, options) => document.addEventListener(type, fn, options), later = setTimeout, drop = clearTimeout }) {
  const barOf = domEvent => { const bar = domEvent.target.closest?.(barSelector); return bar && accept(bar) ? bar : null; };
  const find = bar => lookup(keyOf(bar));
  let drag = null, dragged = false, keys = null, waiting = false;

  function show(bar, date, shift, day) {
    bar.style.setProperty('--shift', `${shift * day}px`);
    const hint = bar.querySelector?.(tip);
    if (hint) hint.textContent = shift ? dayLabel(shiftDay(date, shift)) : '';
  }
  const reset = bar => { bar.style.removeProperty('--shift'); bar.classList.remove('is-moving'); const hint = bar.querySelector?.(tip); if (hint) hint.textContent = ''; };
  // Redesenhar no meio de um arraste tiraria a barra debaixo do dedo: espera ele terminar.
  const redraw = () => { if (drag) waiting = true; else repaint(); };
  function release() {
    drag = null;
    if (waiting) { waiting = false; repaint(); }
  }
  const abandon = () => { if (drag) { reset(drag.bar); release(); } };
  /** Remarca para o dia que a pessoa viu: conta a partir da data mostrada, não da que o item tenha agora. */
  async function move(bar, days, from) {
    const key = keyOf(bar), found = lookup(key); if (!found || !days) { reset(bar); redraw(); return; }
    const date = shiftDay(from, days);
    try {
      const note = await save(key, date);
      redraw();
      if (note !== false) flash([`Remarcado para ${dayLabel(date)}.`, note].filter(Boolean).join(' '));
    } catch (error) { redraw(); flash(error.message, true); }
    globalThis.document?.querySelector?.(focus(key))?.focus?.({ preventScroll: true });
  }
  async function pressed() {
    if (!keys) return;
    const { bar, days, date } = keys; keys = null;
    await move(bar, days, date);
  }
  /** Grava já o que as setas deixaram por gravar. */
  async function flush() { if (keys) drop(keys.timer); await pressed(); }
  // Abre só depois de tudo gravado: quem abre lê a versão mais nova.
  async function open(bar) {
    await flush(); await settled();
    const key = keyOf(bar); if (lookup(key)) await openKey(key);
  }

  listen('pointerdown', domEvent => {
    dragged = Boolean(drag?.moved);
    abandon(); // outro dedo, ou um arraste cujo fim se perdeu
    const bar = barOf(domEvent); if (!bar || domEvent.button || domEvent.isPrimary === false) return;
    const found = find(bar); if (!found || found.locked) return;
    const day = Number(bar.closest(frame).dataset.day), scroll = bar.closest(scrollSelector);
    dragged = false;
    drag = { bar, day, pointer: domEvent.pointerId, x: domEvent.clientX, scroll, left: scroll?.scrollLeft || 0, date: found.day, days: 0, moved: false };
    bar.setPointerCapture?.(domEvent.pointerId);
  });
  listen('pointermove', domEvent => {
    if (!drag || domEvent.pointerId !== drag.pointer) return;
    if (domEvent.buttons === 0) { abandon(); return; }
    const dx = domEvent.clientX - drag.x + (drag.scroll?.scrollLeft || 0) - drag.left;
    if (Math.abs(dx) >= 10) drag.moved = true;
    if (!drag.moved) return;
    drag.days = Math.round(dx / drag.day);
    drag.bar.classList.add('is-moving');
    show(drag.bar, drag.date, drag.days, drag.day);
  });
  listen('pointerup', async domEvent => {
    if (!drag || domEvent.pointerId !== drag.pointer) return;
    const { bar, days, moved, date } = drag;
    release();
    dragged = moved;
    if (moved) { bar.classList.remove('is-moving'); await move(bar, days, date); }
  });
  for (const type of ['pointercancel', 'lostpointercapture']) listen(type, domEvent => { if (drag && domEvent.pointerId === drag.pointer) abandon(); });
  listen('click', async domEvent => {
    const bar = barOf(domEvent); if (!bar) return;
    if (dragged) { dragged = false; return; }
    await open(bar);
  });
  listen('keydown', async domEvent => {
    if (domEvent.key === 'Escape') {
      if (drag) { dragged = true; abandon(); }
      if (keys) { drop(keys.timer); reset(keys.bar); keys = null; }
      return;
    }
    const bar = barOf(domEvent); if (!bar || domEvent.altKey || domEvent.ctrlKey || domEvent.metaKey || domEvent.shiftKey) return;
    const found = find(bar); if (!found) return;
    if (domEvent.key === 'Enter') { domEvent.preventDefault(); await open(bar); return; }
    const step = { ArrowLeft: -1, ArrowRight: 1 }[domEvent.key]; if (!step) return;
    domEvent.preventDefault();
    if (found.locked) { flash(found.locked, true); return; }
    if (keys && keys.bar !== bar) await flush();
    if (keys) drop(keys.timer);
    const days = (keys?.days || 0) + step, date = keys?.date || found.day;
    keys = { bar, days, date, timer: later(pressed, 600) };
    show(bar, date, days, Number(bar.closest(frame).dataset.day));
  });
  return { flush };
}

const cssEscape = value => globalThis.CSS?.escape?.(value) ?? String(value).replace(/["\\]/g, '\\$&');

/**
 * Instala o Gantt de `ganttHtml` com o mesmo `scope`: barras de outro scope (os Eventos e o Calendário ficam
 * instalados ao mesmo tempo) e de outros desenhos ficam de fora. O nome da linha abre o item, como Enter na barra.
 */
export function installGantt({ scope, lookup, move, open, repaint, flash, settled, listen = (type, fn, options) => document.addEventListener(type, fn, options), later, drop }) {
  const mine = element => element.closest?.('[data-gantt]')?.dataset.gantt === scope;
  const bars = installBars({
    bar: '[data-gantt-bar]', frame: '[data-gantt]', scroll: '[data-gantt-scroll]', tip: '[data-gantt-date]',
    keyOf: bar => bar.dataset.ganttBar, accept: mine, focus: key => `[data-gantt="${cssEscape(scope)}"] [data-gantt-bar="${cssEscape(key)}"]`,
    lookup, move, open, repaint, flash, settled, listen, ...(later && { later }), ...(drop && { drop })
  });
  listen('click', async domEvent => {
    const name = domEvent.target.closest?.('[data-gantt-open]'); if (!name || !mine(name)) return;
    await bars.flush(); await settled?.();
    if (lookup(name.dataset.ganttOpen)) await open(name.dataset.ganttOpen);
  });
  return bars;
}
