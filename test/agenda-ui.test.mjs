import test from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../model.mjs';
import { agendaItems, moveCommand } from '../ui/agenda-sources.js';
import { agendaView, installAgenda } from '../ui/agenda.js';

const tabs = { key: 'calendars', items: [['calendar', 'Calendário']], current: 'calendar', label: 'Seções de calendários' };
let n = 0;
// Um post, uma demanda e um agendamento no dia 17 de dezembro de 2026 (São Paulo).
function screen() {
  const s = blank('Cliente');
  s.appointments = [{ id: 'a1', title: 'Consulta', start: '2026-12-17T13:00:00.000Z', end: '2026-12-17T14:00:00.000Z', status: 'Confirmed' }];
  s.socialPosts = [{ id: 'p1', type: 'post', summary: 'Post de Natal', accountIds: [], tags: [], media: [], scheduleDate: '2026-12-17T12:00:00.000Z', status: 'scheduled' }];
  s.demands = [{ id: 'd1', title: 'Arte promo', due: '2026-12-17T20:00:00.000Z', closedAt: '' }];
  return { s, workspace: `w${++n}`, view: 'calendars', tab: 'calendar', month: new Date(2026, 11, 1) };
}
function mount(c, { fails = false, answer = true, now = Date.parse('2026-12-10T12:00:00Z') } = {}) {
  const handlers = {}, log = [], sent = [];
  const listen = (type, fn) => { handlers[type] = [...(handlers[type] || []), fn]; };
  installAgenda({
    c, listen, now: () => now,
    mutate: async command => { sent.push(command); if (fails) throw Error('O servidor recusou.'); },
    flash: (text, error) => log.push(`${error ? 'ERRO ' : ''}${text}`), render: () => log.push('redesenha'), go: (view, tab) => log.push(`vai ${view}/${tab}`),
    ask: async title => { log.push(`pergunta: ${title}`); return answer; }
  });
  const element = data => ({ dataset: data, closest() { return this; } });
  const fire = async (type, target, extra = {}) => { for (const fn of handlers[type] || []) await fn({ target, preventDefault() {}, ...extra }); };
  const click = data => fire('click', element(data));
  const drop = async (key, day) => {
    const transfer = { data: {}, setData(type, value) { this.data[type] = value; }, getData(type) { return this.data[type]; }, effectAllowed: '' };
    await fire('dragstart', element({ agendaItem: key }), { dataTransfer: transfer });
    await fire('dragover', element({ agendaDay: day }), { dataTransfer: transfer });
    await fire('drop', element({ agendaDay: day }), { dataTransfer: transfer });
  };
  return { log, sent, click, drop };
}
const cell = (html, day) => html.match(new RegExp(`data-agenda-day="${day}"[\\s\\S]*?(?=<div class="day)`))?.[0] || '';

test('The month shows a post, a demand and an appointment on the same day, each with its color', () => {
  const html = agendaView(screen(), tabs);
  const day = cell(html, '2026-12-17');
  assert.match(day, /agenda-k-appointments[^>]*data-edit="appointments" data-id="a1"/);
  assert.match(day, /agenda-k-socialPosts[^>]*>[^<]*Post de Natal/);
  assert.match(day, /agenda-k-demands[^>]*>[^<]*Arte promo/);
  assert.match(html, /Tipos:/);
  assert.match(html, /data-agenda-kind="socialPosts"[^>]*aria-pressed="true"/);
  assert.doesNotMatch(html, /data-agenda-kind="invoices"/, 'só os tipos que têm itens');
  assert.match(html, /data-agenda-view="month"[^>]*aria-pressed="true"/);
});

test('A chip turned off hides its kind', async () => {
  const c = screen(), app = mount(c);
  await app.click({ agendaKind: 'demands' });
  const html = agendaView(c, tabs);
  assert.doesNotMatch(cell(html, '2026-12-17'), /Arte promo/);
  assert.match(html, /data-agenda-kind="demands"[^>]*aria-pressed="false"/);
  assert.ok(app.log.includes('redesenha'));
});

test('More than three items in a day show +N', () => {
  const c = screen();
  c.s.tasks = [{ id: 't1', title: 'Ligar', due: '2026-12-17T00:00:00.000Z', done: false }, { id: 't2', title: 'Enviar', due: '2026-12-17T00:00:00.000Z', done: false }];
  assert.match(cell(agendaView(c, tabs), '2026-12-17'), />\+2</);
});

test('A locked item is not draggable and shows the lock and why', () => {
  const c = screen();
  c.s.socialPosts[0].status = 'published';
  const day = cell(agendaView(c, tabs), '2026-12-17');
  assert.match(day, /agenda-k-socialPosts is-locked"[^>]*title="Post já publicado\."/);
  assert.doesNotMatch(day.match(/<button[^>]*agenda-k-socialPosts[^>]*>/)[0], /draggable="true"/);
});

test('The Gantt groups by kind in the registry order', async () => {
  const c = screen(), app = mount(c);
  await app.click({ agendaView: 'gantt' });
  const html = agendaView(c, tabs);
  assert.match(html, /data-gantt="agenda"/);
  const labels = [...html.matchAll(/ep-tl-row is-group"><div class="ep-tl-name">([^<]+)</g)].map(match => match[1]);
  assert.deepEqual(labels, ['Agendamentos', 'Posts', 'Demandas']);
  assert.match(html, /data-agenda-zoom="day"[^>]*aria-pressed="true"/);
  assert.match(html, /data-agenda-today/);
});

test('Dropping on a day sends the registry command and tells the new day', async () => {
  const c = screen(), app = mount(c);
  const post = agendaItems(c.s, { now: Date.parse('2026-12-10T12:00:00Z') }).find(item => item.kind === 'socialPosts');
  await app.drop(post.key, '2026-12-20');
  assert.deepEqual(app.sent, [moveCommand(c.s, post, '2026-12-20')]);
  assert.ok(app.log.includes('Remarcado para 20 de dez. de 2026.'));
});

test('Dropping on the same day saves nothing', async () => {
  const c = screen(), app = mount(c);
  await app.drop('socialPosts:p1', '2026-12-17');
  assert.deepEqual(app.sent, []);
});

test('A refused save redraws, putting the item back, and shows the server message', async () => {
  const c = screen(), app = mount(c, { fails: true });
  await app.drop('demands:d1', '2026-12-20');
  assert.equal(app.sent.length, 1);
  assert.ok(app.log.includes('redesenha'));
  assert.ok(app.log.includes('ERRO O servidor recusou.'));
});

test('A scheduled event message moved to the past asks before sending now', async () => {
  const build = () => {
    const c = screen();
    c.s.eventPlans = [{ id: 'e1', title: 'Lançamento', eventDate: '2026-12-20', status: 'planejado', revision: 2, deliveries: { i1: { state: 'scheduled' } },
      plan: { brief: {}, items: [{ id: 'i1', kind: 'message', title: 'Convite', phase: 'aquecimento', date: '2026-12-12', time: '10:00', status: 'pronto' }] } }];
    return c;
  };
  const no = mount(build(), { answer: false });
  await no.drop('eventItems:e1:i1', '2026-12-09');
  assert.ok(no.log.includes('pergunta: Enviar agora?'));
  assert.deepEqual(no.sent, []);
  assert.ok(no.log.includes('redesenha'));
  const yes = mount(build(), { answer: true });
  await yes.drop('eventItems:e1:i1', '2026-12-09');
  assert.equal(yes.sent[0].data.sendNow, 'i1');
  assert.equal(yes.sent[0].data.plan.items[0].date, '2026-12-09');
});

test('Clicking an item without a dialog here goes to its module', async () => {
  const c = screen(), app = mount(c);
  await app.click({ agendaOpen: 'socialPosts:p1' });
  assert.ok(app.log.includes('vai marketing/social'));
  assert.deepEqual(c.pendingOpen, { kind: 'socialPosts', id: 'p1' });
});

test('An empty workspace says what belongs in the calendar', () => {
  const html = agendaView({ s: blank('Vazio'), workspace: 'vazio', tab: 'calendar', month: new Date(2026, 11, 1) }, tabs);
  assert.match(html, /Nada com data neste mês\. Clique em um dia para marcar um agendamento\./);
});
