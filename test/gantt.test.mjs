import test from 'node:test';
import assert from 'node:assert/strict';
import { ganttHtml, installGantt } from '../ui/gantt.js';

const row = (key, data = {}) => ({ key, title: key, day: '2026-12-01', locked: '', ...data });
const draw = (groups, extra = {}) => ganttHtml({ scope: 'agenda', groups, zoom: 'day', today: '2026-12-02', ...extra });

test('The drawing escapes titles and puts each bar on its day', () => {
  const html = draw([{ key: 'posts', label: 'Posts <x>', rows: [row('p<1>', { title: 'Natal <b>', className: 'agenda-k-socialPosts' }), row('p2', { day: '2026-12-05', locked: 'Post já publicado.' })] }]);
  assert.match(html, /data-gantt="agenda"/);
  assert.match(html, /--ep-day:36px/);
  assert.doesNotMatch(html, /<b>|<x>|<1>/);
  assert.match(html, /Posts &lt;x&gt;/);
  assert.match(html, /class="ep-tl-bar agenda-k-socialPosts"[^>]*data-gantt-bar="p&lt;1&gt;"[^>]*style="--at:7"/);
  assert.match(html, /ep-tl-bar is-locked"[^>]*data-gantt-bar="p2"[^>]*style="--at:11"[^>]*title="Post já publicado\."/);
  assert.match(html, /data-gantt-open="p&lt;1&gt;"/);
  assert.match(html, /ep-tl-today" style="--at:8"/);
  assert.match(draw([], { zoom: 'week' }), /--ep-day:14px/);
});

function mount({ scope = 'agenda', locked = '', day = 36, fails = false } = {}) {
  const handlers = {}, log = [], timers = [], item = { day: '2026-12-01', locked, title: 'Post' };
  const listen = (type, fn) => { handlers[type] = [...(handlers[type] || []), fn]; };
  const frame = { dataset: { gantt: scope, day: String(day) } };
  const bar = { dataset: { ganttBar: 'k1' }, classList: { add() {}, remove() {} }, style: { setProperty() {}, removeProperty() {} }, setPointerCapture() {}, closest: selector => selector.includes('data-gantt-bar') ? bar : selector === '[data-gantt]' ? frame : null };
  const gantt = installGantt({
    scope, listen, later: fn => { timers.push(fn); return timers.length - 1; }, drop: id => { timers[id] = null; },
    lookup: key => key === 'k1' ? item : null,
    move: async (key, to) => { if (fails) throw Error('Recusado'); log.push(`move ${key} ${to}`); item.day = to; return 'Nota.'; },
    open: async key => log.push(`abre ${key}`), repaint: () => log.push('redesenha'), flash: (text, error) => log.push(`${error ? 'ERRO ' : ''}${text}`)
  });
  const fire = async (type, data) => { for (const fn of handlers[type] || []) await fn({ target: bar, button: 0, pointerId: 1, preventDefault() {}, ...data }); };
  return { fire, log, gantt, flush: async () => { for (const fn of timers.splice(0)) await fn?.(); } };
}
const moves = app => app.log.filter(line => line.startsWith('move'));

test('Dragging a bar saves once and tells the new day with the note', async () => {
  const app = mount();
  await app.fire('pointerdown', { clientX: 100 }); await app.fire('pointermove', { clientX: 100 + 36 * 2 }); await app.fire('pointerup', { clientX: 100 + 36 * 2 });
  await app.fire('click', {});
  assert.deepEqual(moves(app), ['move k1 2026-12-03']);
  assert.ok(app.log.includes('Remarcado para 3 de dez. de 2026. Nota.'));
  assert.ok(!app.log.some(line => line.startsWith('abre')));
});

test('Arrow keys add up and save once; Enter opens', async () => {
  const app = mount();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) await app.fire('keydown', { key });
  assert.deepEqual(moves(app), []);
  await app.flush();
  assert.deepEqual(moves(app), ['move k1 2026-12-03']);
  await app.fire('keydown', { key: 'Enter' });
  assert.ok(app.log.includes('abre k1'));
});

test('Back on the same day, nothing is saved', async () => {
  const app = mount();
  await app.fire('keydown', { key: 'ArrowRight' }); await app.fire('keydown', { key: 'ArrowLeft' }); await app.flush();
  await app.fire('pointerdown', { clientX: 0 }); await app.fire('pointermove', { clientX: 80 }); await app.fire('pointermove', { clientX: 2 }); await app.fire('pointerup', { clientX: 2 });
  assert.deepEqual(moves(app), []);
});

test('A locked bar moves neither by drag nor by key, and says why', async () => {
  const app = mount({ locked: 'Post já publicado.' });
  await app.fire('pointerdown', { clientX: 0 }); await app.fire('pointermove', { clientX: 200 }); await app.fire('pointerup', { clientX: 200 });
  await app.fire('keydown', { key: 'ArrowRight' }); await app.flush();
  assert.deepEqual(moves(app), []);
  assert.ok(app.log.includes('ERRO Post já publicado.'));
});

test('A failed save redraws and shows the server message', async () => {
  const app = mount({ fails: true });
  await app.fire('keydown', { key: 'ArrowRight' }); await app.flush();
  assert.ok(app.log.includes('redesenha'));
  assert.ok(app.log.includes('ERRO Recusado'));
});

test('Bars of another scope are left alone', async () => {
  const app = mount({ scope: 'agenda' });
  const other = { dataset: { ganttBar: 'k1' }, closest: selector => selector.includes('data-gantt-bar') ? other : selector === '[data-gantt]' ? { dataset: { gantt: 'eventos', day: '36' } } : null };
  await app.fire('pointerdown', { target: other, clientX: 0 }); await app.fire('pointermove', { target: other, clientX: 100 }); await app.fire('pointerup', { target: other, clientX: 100 });
  await app.fire('keydown', { target: other, key: 'ArrowRight' }); await app.flush();
  await app.fire('click', { target: other });
  assert.deepEqual(app.log, []);
});
