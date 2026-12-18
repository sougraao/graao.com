// Linha do tempo do Planejador de eventos: tarefas e mensagens por dia, de um evento ou de todos, com arrastar para remarcar.
// O desenho e o arraste vêm do Gantt genérico (gantt.js); aqui ficam os grupos, as travas e o envio imediato.
// As datas são dias do calendário (AAAA-MM-DD), contados em UTC: fuso e horário de verão nunca deslocam um dia.
import { eventPlanPhases } from './event-planner-data.js';
import { deliveryActive, deliveryOf } from './event-sends.js';
import { dayLabel as label, ganttFrame, ganttLayout, installBars, shiftDay, timelineRange, timelineZooms } from './gantt.js';

export { shiftDay, timelineRange, timelineZooms };
const h = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);

const shown = event => (event.plan?.items || []).filter(item => item.kind === 'task' || item.kind === 'message');
const order = (a, b) => (a.item.date || '9999').localeCompare(b.item.date || '9999') || (a.item.time || '99').localeCompare(b.item.time || '99') || a.item.title.localeCompare(b.item.title, 'pt-BR');
const rowsOf = (event, items) => items.map(item => ({ event, item })).sort(order);
export const eventGroups = event => eventPlanPhases
  .map(([phase, title]) => ({ key: phase, label: title, rows: rowsOf(event, shown(event).filter(item => item.phase === phase)) }))
  .filter(group => group.rows.length);
export const galleryGroups = events => [...events]
  .sort((a, b) => (a.eventDate || '9999').localeCompare(b.eventDate || '9999') || a.title.localeCompare(b.title, 'pt-BR'))
  .map(event => ({ key: event.id, eventId: event.id, label: event.title, mark: event.eventDate || '', rows: rowsOf(event, shown(event)) }));

/** Por que o item não se move; '' quando pode. */
export function movable(event, item) {
  const delivery = deliveryOf(event, item);
  return item.kind === 'message' && (item.status === 'enviado' || (delivery?.state === 'done' && delivery.sent > 0)) ? 'A mensagem já foi enviada.' : '';
}
/** Com envio agendado, uma data que já passou faz a mensagem sair na hora. */
export function leavesNow(event, item, date, zone, now) {
  if (item.kind !== 'message' || !deliveryActive(deliveryOf(event, item))) return false;
  const local = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(part => [part.type, part.value]));
  return `${date} ${item.time || '00:00'}` <= `${local.year}-${local.month}-${local.day} ${local.hour}:${local.minute}`;
}

function bar(event, item, at) {
  const locked = movable(event, item), done = ['feito', 'enviado'].includes(item.status);
  const classes = ['ep-tl-bar', item.kind === 'message' ? 'is-message' : '', done ? 'is-done' : '', deliveryActive(deliveryOf(event, item)) ? 'is-scheduled' : '', locked ? 'is-locked' : ''].filter(Boolean).join(' ');
  return `<button type="button" class="${classes}" data-ep-tl-bar="${h(item.id)}" data-ep-event="${h(event.id)}" style="--at:${at}" title="${h(locked || `${item.title} · ${label(item.date)}`)}" aria-label="${h(item.title)}, ${h(label(item.date))}. ${locked ? h(locked) : 'Setas movem um dia, Enter abre.'}"><span data-ep-tl-date></span></button>`;
}
export function timelineHtml({ groups, zoom, today }) {
  const layout = ganttLayout(groups.flatMap(group => [group.mark, ...group.rows.map(row => row.item.date)]), today), { inside } = layout;
  const name = (event, item) => `<button type="button" class="ep-tl-name" data-ep-item-edit="${h(item.id)}" data-ep-event="${h(event.id)}" title="${h(item.title)}">${h(item.title)}</button>`;
  const line = ({ event, item }) => {
    const at = item.date ? inside(item.date) : -1;
    return `<div class="ep-tl-row">${name(event, item)}<div class="ep-tl-track">${at >= 0 ? bar(event, item, at) : `<span class="ep-tl-none">${item.date ? `Fora do período: ${h(label(item.date))}` : 'Sem data'}</span>`}</div></div>`;
  };
  const group = row => {
    const at = row.mark ? inside(row.mark) : -1;
    const title = row.eventId ? `<button type="button" class="ep-tl-name" data-ep-open="${h(row.eventId)}" title="${h(row.label)}">${h(row.label)}</button>` : `<div class="ep-tl-name">${h(row.label)}</div>`;
    return `<div class="ep-tl-row is-group">${title}<div class="ep-tl-track">${at >= 0 ? `<span class="ep-tl-mark" style="--at:${at}" title="Dia do evento: ${h(label(row.mark))}"></span>` : ''}</div></div>${row.rows.map(line).join('')}`;
  };
  return ganttFrame({ layout, zoom, attrs: 'data-ep-timeline', scroll: 'data-ep-tl-scroll', body: groups.map(group).join('') });
}

const SEP = '\n';
export function installTimeline({ find, itemOf, savePlan, openItem, repaint, flash, zone, ask, settled = async () => {}, now = Date.now, listen = (type, fn, options) => document.addEventListener(type, fn, options), later = setTimeout, drop = clearTimeout }) {
  const pair = key => { const [eventId, itemId] = key.split(SEP), event = find(eventId), item = event && itemOf(event, itemId); return item ? { event, item } : null; };
  return installBars({
    bar: '[data-ep-tl-bar]', frame: '[data-ep-timeline]', scroll: '[data-ep-tl-scroll]', tip: '[data-ep-tl-date]',
    keyOf: bar => `${bar.dataset.epEvent}${SEP}${bar.dataset.epTlBar}`,
    focus: key => `[data-ep-tl-bar="${globalThis.CSS?.escape?.(key.split(SEP)[1]) ?? key.split(SEP)[1]}"]`,
    lookup: key => { const found = pair(key); return found && { day: found.item.date, title: found.item.title, locked: movable(found.event, found.item) }; },
    // Com envio agendado e a hora já passada, a mensagem sai em seguida: só com o sim da pessoa (o servidor exige o sendNow).
    move: async (key, date) => {
      const { event, item } = pair(key), leaves = leavesNow(event, item, date, zone(), now());
      if (leaves && !await ask('Enviar agora?', { text: `“${item.title}” está agendada. Com a data em ${label(date)}, o horário já passou e ela sai em seguida.`, ok: 'Enviar agora' })) return false;
      await savePlan(event.id, plan => { const row = plan.items.find(entry => entry.id === item.id); if (!row) throw Error('Este item não existe mais.'); row.date = date; }, undefined, leaves ? item.id : '');
    },
    open: async key => { const found = pair(key); if (found) openItem(found.event, found.item.kind, found.item); },
    repaint, flash, settled, listen, later, drop
  });
}
