// Calendários → Calendário: tudo que tem data na subconta, em Mês ou Gantt. Arrastar (ou as setas, no Gantt)
// remarca pelo comando do módulo de origem (agenda-sources.js); clicar abre o item ali (diálogo) ou na tela dele.
import { icon } from './icons.js';
import { h, pageShell } from './screens.js';
import { afterMoveNote, agendaItems, agendaKinds, moveCommand } from './agenda-sources.js';
import { dayLabel, ganttHtml, installGantt, placeGantt } from './gantt.js';
import { leavesNow } from './event-timeline.js';

const ZONE = 'America/Sao_Paulo', PER_DAY = 3;
const zoneOf = c => c.s.profile?.timezone || ZONE;
const dayIn = (zone, at) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
const labels = Object.fromEntries(agendaKinds);

// Preferências da tela por subconta: tipos desligados, Mês ou Gantt e o zoom. Guardadas no navegador.
const memory = new Map();
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
function prefs(workspace) {
  const key = workspace || 'demo';
  if (!memory.has(key)) {
    const read = name => { try { return JSON.parse(store()?.getItem(`graao.agenda.${name}.${key}`) || 'null'); } catch { return null; } };
    const off = read('kinds'), shown = read('view');
    memory.set(key, { off: new Set(Array.isArray(off) ? off : []), view: shown === 'gantt' ? 'gantt' : 'month', zoom: 'day' });
  }
  return memory.get(key);
}
function remember(workspace) {
  const key = workspace || 'demo', p = prefs(workspace);
  try { store()?.setItem(`graao.agenda.kinds.${key}`, JSON.stringify([...p.off])); store()?.setItem(`graao.agenda.view.${key}`, JSON.stringify(p.view)); } catch {}
}

const itemsOf = (c, now = Date.now()) => agendaItems(c.s, { zone: zoneOf(c), now });
const toggle = (attr, options, current) => `<span class="agenda-toggle" role="group">${options.map(([value, text]) => `<button type="button" class="secondary" ${attr}="${value}" aria-pressed="${value === current}">${text}</button>`).join('')}</span>`;

/** Abre ali mesmo (diálogo do app, `data-edit`) ou leva para a tela do item. */
const openAttrs = item => item.open.edit ? `data-edit="${h(item.open.edit)}" data-id="${h(item.id)}"` : `data-agenda-open="${h(item.key)}"`;

function chip(item) {
  const time = item.time ? `${item.time} ` : '';
  const drag = item.locked ? '' : ` draggable="true" data-agenda-item="${h(item.key)}"`;
  return `<button type="button" class="agenda-item agenda-k-${item.kind}${item.locked ? ' is-locked' : ''}" ${openAttrs(item)}${drag} title="${h(item.locked || `${labels[item.kind]} · ${item.title}`)}">${h(time + item.title)}</button>`;
}

function month(c, items) {
  const y = c.month.getFullYear(), m = c.month.getMonth(), shift = new Date(y, m, 1).getDay(), len = new Date(y, m + 1, 0).getDate();
  const title = (text => text[0].toUpperCase() + text.slice(1))(new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(c.month));
  const keyFor = n => `${y}-${String(m + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
  const today = dayIn(zoneOf(c), Date.now()), prefix = keyFor(1).slice(0, 8);
  const byDay = new Map();
  for (const item of items) if (item.day.startsWith(prefix)) byDay.set(item.day, [...(byDay.get(item.day) || []), item]);
  const cells = Array.from({ length: Math.ceil((shift + len) / 7) * 7 }, (_, j) => {
    const n = j + 1 - shift;
    if (n < 1 || n > len) return '<div class="day off" aria-hidden="true"></div>';
    const key = keyFor(n), list = byDay.get(key) || [], rest = list.slice(PER_DAY);
    const more = rest.length ? `<span class="agenda-more" title="${h(rest.map(item => item.title).join(', '))}">+${rest.length}</span>` : '';
    return `<div class="day${today === key ? ' today' : ''}" data-agenda-day="${key}"><button class="day-number" data-edit="appointments" data-date="${key}" aria-label="Agendar em ${key}">${n}</button>${list.slice(0, PER_DAY).map(chip).join('')}${more}</div>`;
  }).join('');
  const hint = byDay.size ? '' : '<p class="dim calendar-hint">Nada com data neste mês. Clique em um dia para marcar um agendamento.</p>';
  return `<div class="surface calendar agenda-month"><div class="calendar-head"><button class="icon-btn" data-act="prev-month" aria-label="Mês anterior">${icon('left')}</button><b>${title}</b><button class="icon-btn" data-act="next-month" aria-label="Próximo mês">${icon('right')}</button><div class="spacer"></div><button class="secondary" data-act="this-month">Hoje</button></div><div class="weekdays">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(name => `<span>${name}</span>`).join('')}</div><div class="calendar-grid">${cells}</div>${hint}</div>`;
}

function gantt(c, items, zoom) {
  const groups = agendaKinds.map(([kind, label]) => ({ key: kind, label, rows: items.filter(item => item.kind === kind).map(item => ({ key: item.key, title: item.title, day: item.day, locked: item.locked, className: `agenda-k-${kind}` })) })).filter(group => group.rows.length);
  const tools = `<div class="agenda-gantt-tools">${toggle('data-agenda-zoom', [['day', 'Dia'], ['week', 'Semana']], zoom)}<button type="button" class="secondary" data-agenda-today>${icon('cal', 15)} Hoje</button></div>`;
  if (!groups.length) return `${tools}<div class="surface empty-state"><p class="dim">Nada com data para mostrar. Ligue algum tipo acima ou marque um agendamento.</p></div>`;
  return `${tools}${ganttHtml({ scope: 'agenda', groups, zoom, today: dayIn(zoneOf(c), Date.now()) })}`;
}

/** A aba Calendário inteira: tipos, Mês ou Gantt. */
export function agendaView(c, tabs) {
  const p = prefs(c.workspace), all = itemsOf(c), kinds = agendaKinds.filter(([kind]) => all.some(item => item.kind === kind));
  const items = all.filter(item => !p.off.has(item.kind));
  const chips = kinds.length ? `<div class="agenda-kinds"><span class="dim">Tipos:</span>${kinds.map(([kind, label]) => `<button type="button" class="agenda-chip agenda-k-${kind}" data-agenda-kind="${kind}" aria-pressed="${!p.off.has(kind)}">${label}</button>`).join('')}</div>` : '<div class="agenda-kinds"><span class="dim">Tipos:</span></div>';
  const bar = `<div class="agenda-bar">${chips}${toggle('data-agenda-view', [['month', 'Mês'], ['gantt', 'Gantt']], p.view)}</div>`;
  return pageShell({
    title: 'Calendários',
    desc: 'Tudo que tem data neste workspace, num lugar só. Arraste para remarcar.',
    cta: `<button class="primary" data-edit="appointments">${icon('plus', 16)} Novo agendamento</button>`,
    tabs,
    content: bar + (p.view === 'gantt' ? gantt(c, items, p.zoom) : month(c, items))
  });
}

/** Handlers da aba. `go(view, tab)` navega; `c.pendingOpen = { kind, id }` diz à tela de destino o que abrir. */
export function installAgenda({ c, mutate, flash, render, go, ask, now = Date.now, listen = (type, fn, options) => document.addEventListener(type, fn, options) }) {
  const find = key => itemsOf(c, now()).find(item => item.key === key);
  const event = item => (c.s.eventPlans || []).find(row => row.id === item.id);

  /** Grava o dia novo. `false` quando a pessoa desistiu; senão o aviso extra (ou ''). Lança com a mensagem do servidor. */
  async function save(key, day) {
    const item = find(key);
    if (!item) throw Error('Este item não existe mais.');
    if (item.locked) throw Error(item.locked);
    let sendNow = false;
    if (item.kind === 'eventItems') {
      const plan = event(item), row = plan?.plan?.items?.find(entry => entry.id === item.subId);
      if (row && leavesNow(plan, row, day, zoneOf(c), now())) {
        if (!await ask('Enviar agora?', { text: `“${item.title}” está agendada. Com a data em ${dayLabel(day)}, o horário já passou e ela sai em seguida.`, ok: 'Enviar agora' })) return false;
        sendNow = true;
      }
    }
    await mutate(moveCommand(c.s, item, day, { zone: zoneOf(c), now: now(), sendNow }));
    return afterMoveNote(c.s, item, day);
  }

  async function open(key) {
    const item = find(key); if (!item) return;
    if (item.open.edit) { const host = globalThis.document?.body; if (host) { const b = document.createElement('button'); b.type = 'button'; b.hidden = true; b.dataset.edit = item.open.edit; b.dataset.id = item.id; host.append(b); b.click(); b.remove(); } return; }
    c.pendingOpen = item.open.select ? { kind: item.kind, id: item.open.select } : null;
    go(item.open.view, item.open.tab);
  }

  const gantt = installGantt({ scope: 'agenda', lookup: key => find(key) || null, move: save, open, repaint: () => { render(); }, flash, listen });

  const value = (domEvent, selector, field) => { const el = domEvent.target?.closest?.(selector); return el?.dataset?.[field] !== undefined ? el.dataset[field] : null; };
  listen('click', async domEvent => {
    const kind = value(domEvent, '[data-agenda-kind]', 'agendaKind');
    if (kind) { const p = prefs(c.workspace); if (p.off.has(kind)) p.off.delete(kind); else p.off.add(kind); remember(c.workspace); render(); return; }
    const view = value(domEvent, '[data-agenda-view]', 'agendaView');
    if (view) { prefs(c.workspace).view = view === 'gantt' ? 'gantt' : 'month'; remember(c.workspace); render(); return; }
    const zoom = value(domEvent, '[data-agenda-zoom]', 'agendaZoom');
    if (zoom) { prefs(c.workspace).zoom = zoom === 'week' ? 'week' : 'day'; render(); return; }
    if (value(domEvent, '[data-agenda-today]', 'agendaToday') !== null) { render(); placeGantt(globalThis.document?.querySelector?.('[data-gantt="agenda"] [data-gantt-scroll]')); return; }
    const key = value(domEvent, '[data-agenda-open]', 'agendaOpen');
    if (key) { await gantt.flush(); await open(key); }
  });

  // Mês: arrastar um item para outro dia.
  listen('dragstart', domEvent => {
    const key = value(domEvent, '[data-agenda-item]', 'agendaItem'); if (!key || !domEvent.dataTransfer) return;
    domEvent.dataTransfer.setData('text/plain', key);
    domEvent.dataTransfer.effectAllowed = 'move';
  });
  listen('dragover', domEvent => { if (value(domEvent, '[data-agenda-day]', 'agendaDay')) domEvent.preventDefault(); });
  listen('drop', async domEvent => {
    const day = value(domEvent, '[data-agenda-day]', 'agendaDay'), key = domEvent.dataTransfer?.getData('text/plain');
    if (!day || !key) return;
    domEvent.preventDefault();
    const item = find(key); if (!item || item.day === day) return;
    try {
      const note = await save(key, day);
      render();
      if (note !== false) flash([`Remarcado para ${dayLabel(day)}.`, note].filter(Boolean).join(' '));
    } catch (error) { render(); flash(error.message, true); }
  });
}
