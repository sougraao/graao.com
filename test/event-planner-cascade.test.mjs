import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blank, execute } from '../model.mjs';
import { clockIn, dayIn, zonedInstant } from '../scheduling-model.mjs';

const zone = 'America/Sao_Paulo';
const ahead = days => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
const local = (day, hhmm) => new Date(zonedInstant(day, hhmm, zone)).toISOString();
const D = ahead(30), D2 = ahead(33);

// Um evento com uma tarefa, um post, um e-mail e dois itens de agenda, já orquestrado.
function orchestrated({ orchestrate = true } = {}) {
  const s = blank('Cliente');
  execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana Silva', email: 'ana@exemplo.com' } });
  const ids = { task: randomUUID(), post: randomUUID(), mail: randomUUID(), open: randomUUID(), close: randomUUID() };
  const items = [
    { id: ids.task, kind: 'task', title: 'Briefing', phase: 'captura', date: D },
    { id: ids.post, kind: 'message', title: 'Post de convite', channel: 'instagram', notes: 'Convite', date: D, time: '12:00' },
    { id: ids.mail, kind: 'message', title: 'E-mail de convite', channel: 'email', notes: 'Olá! Participe.', date: D, time: '09:00' },
    { id: ids.open, kind: 'agenda', title: 'Abertura', phase: 'evento', date: D, time: '19:00', duration: 30 },
    { id: ids.close, kind: 'agenda', title: 'Encerramento', phase: 'evento', date: D, time: '20:00', duration: 60 }
  ];
  const id = execute(s, { type: 'save', key: 'eventPlans', id: '', data: { title: 'Aula', eventDate: D, plan: { brief: {}, items } } });
  if (orchestrate) execute(s, { type: 'event-plan-orchestrate', id, data: {} });
  const event = () => s.eventPlans.find(row => row.id === id);
  const bound = itemId => event().orchestration.items[itemId] || {};
  const edit = (change, extra = {}) => {
    const plan = structuredClone(event().plan);
    change(plan.items);
    return execute(s, { type: 'save', key: 'eventPlans', id, actor: 'Bia', data: { plan, revision: event().revision, ...extra } });
  };
  const moveItem = (itemId, date) => edit(items => { items.find(row => row.id === itemId).date = date; });
  return { s, id, ids, event, bound, edit, moveItem };
}

test('Moving an orchestrated task item moves its task', () => {
  const app = orchestrated(), task = () => app.s.tasks.find(row => row.id === app.bound(app.ids.task).taskId);
  const before = task().due;
  app.moveItem(app.ids.task, D2);
  assert.equal(task().due.slice(0, 10), D2);
  assert.equal(clockIn(Date.parse(task().due), zone), clockIn(Date.parse(before), zone));
});

test('Moving an orchestrated post item moves its draft post, and leaves a published one', () => {
  const app = orchestrated(), post = () => app.s.socialPosts.find(row => row.id === app.bound(app.ids.post).socialPostId);
  app.moveItem(app.ids.post, D2);
  assert.equal(post().status, 'draft');
  assert.equal(post().scheduleDate, local(D2, '12:00'));

  const done = orchestrated(), published = () => done.s.socialPosts.find(row => row.id === done.bound(done.ids.post).socialPostId);
  published().status = 'published'; published().scheduleDate = local(D, '12:00');
  done.moveItem(done.ids.post, D2);
  assert.equal(published().scheduleDate, local(D, '12:00'));
  assert.equal(published().status, 'published');
});

test('Moving a message item moves its scheduled campaign, not a sent one', () => {
  const app = orchestrated(), campaign = () => app.s.emailCampaigns.find(row => row.id === app.bound(app.ids.mail).emailCampaignId);
  execute(app.s, { type: 'email-campaign-schedule', id: campaign().id, data: { at: local(D, '08:30') } });
  assert.equal(campaign().status, 'scheduled');
  app.moveItem(app.ids.mail, D2);
  assert.equal(campaign().scheduledAt, local(D2, '08:30'));
  assert.equal(campaign().status, 'scheduled');

  const sent = orchestrated(), row = () => sent.s.emailCampaigns.find(c => c.id === sent.bound(sent.ids.mail).emailCampaignId);
  Object.assign(row(), { status: 'sent', scheduledAt: local(D, '08:30') });
  sent.moveItem(sent.ids.mail, D2);
  assert.equal(row().scheduledAt, local(D, '08:30'));
  assert.equal(row().status, 'sent');
});

test('Changing the agenda moves the event appointment', () => {
  const app = orchestrated(), appointment = () => app.s.appointments.find(row => row.id === app.event().orchestration.appointmentId);
  assert.equal(appointment().start, local(D, '19:00'));
  app.edit(items => { for (const row of items.filter(item => item.kind === 'agenda')) row.date = D2; }, { eventDate: D2 });
  assert.equal(appointment().start, local(D2, '19:00'));
  assert.equal(appointment().end, local(D2, '21:00'));
  app.edit(items => { items.find(row => row.id === app.ids.close).time = '21:00'; });
  assert.equal(appointment().end, local(D2, '22:00'));
  assert.equal(dayIn(Date.parse(appointment().start), zone), D2);
});

test('A scheduled post whose item moves into the past stays as it was, and the event saves', () => {
  const app = orchestrated(), post = () => app.s.socialPosts.find(row => row.id === app.bound(app.ids.post).socialPostId);
  Object.assign(post(), { status: 'scheduled', scheduleDate: local(D, '12:00') });
  const before = structuredClone(post()), past = ahead(-3);
  app.moveItem(app.ids.post, past);
  assert.deepEqual(post(), before);
  assert.equal(app.event().plan.items.find(row => row.id === app.ids.post).date, past);
});

test('A post being published right now stays as it was, and the event saves', () => {
  const app = orchestrated(), post = () => app.s.socialPosts.find(row => row.id === app.bound(app.ids.post).socialPostId);
  Object.assign(post(), { status: 'in_progress', scheduleDate: local(D, '12:00') });
  const before = structuredClone(post());
  app.moveItem(app.ids.post, D2);
  assert.deepEqual(post(), before);
  assert.equal(app.event().plan.items.find(row => row.id === app.ids.post).date, D2);
});

test('A scheduled campaign that cannot move stays as it was, and the event saves', () => {
  const app = orchestrated(), campaign = () => app.s.emailCampaigns.find(row => row.id === app.bound(app.ids.mail).emailCampaignId);
  execute(app.s, { type: 'email-campaign-schedule', id: campaign().id, data: { at: local(D, '08:30') } });
  const before = structuredClone(campaign()), far = ahead(30 + 400);
  app.moveItem(app.ids.mail, far);
  assert.deepEqual(campaign(), before);
  assert.equal(app.event().plan.items.find(row => row.id === app.ids.mail).date, far);
});

test('A copy that was deleted is skipped', () => {
  const app = orchestrated();
  app.s.tasks = app.s.tasks.filter(row => row.id !== app.bound(app.ids.task).taskId);
  app.s.socialPosts = app.s.socialPosts.filter(row => row.id !== app.bound(app.ids.post).socialPostId);
  app.edit(items => { for (const row of items.filter(item => [app.ids.task, app.ids.post].includes(item.id))) row.date = D2; });
  assert.equal(app.s.tasks.length, 0);
  assert.equal(app.s.socialPosts.length, 0);
  assert.ok(app.event().plan.items.filter(row => [app.ids.task, app.ids.post].includes(row.id)).every(row => row.date === D2));
});

test('An event that was never orchestrated changes nothing else', () => {
  const app = orchestrated({ orchestrate: false });
  const before = structuredClone({ tasks: app.s.tasks, socialPosts: app.s.socialPosts, emailCampaigns: app.s.emailCampaigns, appointments: app.s.appointments });
  app.edit(items => { for (const row of items) row.date = D2; }, { eventDate: D2 });
  assert.deepEqual({ tasks: app.s.tasks, socialPosts: app.s.socialPosts, emailCampaigns: app.s.emailCampaigns, appointments: app.s.appointments }, before);
  assert.ok(app.event().plan.items.every(row => row.date === D2));
});

test('A tarefa só com data anda o dia certo mesmo quando o horário de verão muda no meio', () => {
  const app = orchestrated();
  app.s.profile.timezone = 'America/New_York';
  const task = () => app.s.tasks.find(row => row.id === app.bound(app.ids.task).taskId);
  task().due = '2027-03-12T00:00:00.000Z';
  const from = app.event().plan.items.find(row => row.id === app.ids.task).date;
  const to = new Date(Date.parse(`${from}T00:00:00.000Z`) + 3 * 864e5).toISOString().slice(0, 10);
  app.moveItem(app.ids.task, to);
  assert.equal(task().due, '2027-03-15T00:00:00.000Z');
});
