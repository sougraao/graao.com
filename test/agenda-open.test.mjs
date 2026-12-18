// Calendário → clicar num item abre o item na tela dele: pelo endereço (#production/<id>, #marketing/email-report/<id>,
// #sites/webinar/<id>, #memberships/community/<id>) ou, onde a tela guarda o aberto em memória, por `c.pendingOpen`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { meetingsScreen } from '../ui/meetings.js';
import { eventPlanner } from '../ui/event-planner.js';
import { socialPlanner } from '../ui/social.js';
import { pageShell, utabs } from '../ui/screens.js';
import { installAgenda } from '../ui/agenda.js';

const base = () => ({ workspace: 'w1', view: 'calendars', tab: 'calendar', month: new Date(2026, 11, 1), studio: {}, s: {
  profile: { timezone: 'America/Sao_Paulo' }, contacts: [], appointments: [], tasks: [], opportunities: [], invoices: [], files: [],
  meetings: [{ id: 'm1', title: 'Reunião com Ana', date: '2026-12-20T13:00:00.000Z' }],
  socialPosts: [], socialAccounts: [], socialCategories: [], socialHashtags: [], socialFeeds: [], socialWebhooks: [], socialCompetitors: [],
  demands: [{ id: 'd1', title: 'Arte de Natal', due: '2026-12-21', column: 'todo' }],
  eventPlans: [{ id: 'e1', title: 'Lançamento', eventDate: '2026-12-26', plan: { items: [] }, revision: 1 }],
  emailCampaigns: [{ id: 'c1', name: 'Boas festas', status: 'scheduled', scheduledAt: '2026-12-22T12:00:00.000Z' }],
  webinars: [], webinarRegistrations: [], communities: [], communityEvents: []
} });

function clickOn(c, key, extra = {}) {
  const handlers = {}, went = [];
  installAgenda({ c, mutate: async () => {}, flash: () => {}, render: () => {}, ask: async () => true, go: (...args) => went.push(args), listen: (type, fn) => { handlers[type] = fn; }, ...extra });
  const target = { closest: selector => selector === '[data-agenda-open]' ? { dataset: { agendaOpen: key } } : null };
  return handlers.click({ target }).then(() => went);
}

test('Demanda e campanha abrem pelo endereço da tela delas', async () => {
  assert.deepEqual(await clickOn(base(), 'demands:d1'), [['production', 'd1']]);
  assert.deepEqual(await clickOn(base(), 'emailCampaigns:c1'), [['marketing', 'email-report/c1']]);
});

test('Reunião aberta pelo Calendário: a aba Reuniões mostra a reunião e limpa o pedido', async () => {
  const c = base();
  assert.deepEqual(await clickOn(c, 'meetings:m1'), [['calendars', 'meetings']]);
  assert.deepEqual(c.pendingOpen, { kind: 'meetings', id: 'm1' });
  c.tab = 'meetings';
  const html = meetingsScreen(c, { key: 'calendars', items: [], current: 'meetings' });
  assert.match(html, /Reunião com Ana/);
  assert.match(html, /data-mt="back"|Voltar/);
  assert.equal(c.pendingOpen, null);
});

test('Evento aberto pelo Calendário: o Planejador de eventos abre o evento e limpa o pedido', async () => {
  const c = base();
  await clickOn(c, 'eventPlans:e1');
  assert.deepEqual(c.pendingOpen, { kind: 'eventPlans', id: 'e1' });
  c.view = 'marketing'; c.tab = 'events';
  const html = eventPlanner(c, { pageShell, utabs, marketingTabs: [['social', 'Planejador social'], ['events', 'Eventos']] });
  assert.match(html, /data-ep-back/);
  assert.equal(c.pendingOpen, null);
});

test('Post aberto pelo Calendário: o Planejador social abre o editor do post pelo mesmo clique', async () => {
  const c = base();
  c.pendingOpen = { kind: 'socialPosts', id: 'p1' };
  c.view = 'marketing'; c.tab = 'social';
  const clicked = [];
  const later = fn => fn();
  socialPlanner(c, { pageShell, utabs, marketingTabs: [['social', 'Planejador social'], ['events', 'Eventos']], openPost: id => clicked.push(id), later });
  assert.deepEqual(clicked, ['p1']);
  assert.equal(c.pendingOpen, null);
});

test('Pedido de outro tipo fica para a tela dele', () => {
  const c = base();
  c.pendingOpen = { kind: 'eventPlans', id: 'e1' }; c.tab = 'meetings';
  meetingsScreen(c, { key: 'calendars', items: [], current: 'meetings' });
  assert.deepEqual(c.pendingOpen, { kind: 'eventPlans', id: 'e1' });
});
