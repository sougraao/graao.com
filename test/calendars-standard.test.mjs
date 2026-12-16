import test from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../model.mjs';
import { screens, pageShell, utabs } from '../ui/screens.js';
import { socialPlanner } from '../ui/social.js';

const weekHeader = html => [...html.matchAll(/<div class="(?:weekdays|sp-week)">(.*?)<\/div>/g)][0][1].match(/<span>([^<]+)<\/span>/g).map(s => s.replace(/<\/?span>/g, ''));

test('Appointment and post calendars start the week on Sunday and write the month the same way', () => {
  const s = blank();
  const appointments = screens.calendars({ s, tab: 'calendar', month: new Date(2026, 10, 15), workspace: 'cal' });
  const posts = socialPlanner({ workspace: 'cal', s, features: { social: {} } }, { pageShell, utabs, marketingTabs: [['social', 'Planejador social']] });
  assert.deepEqual(weekHeader(appointments), ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
  assert.deepEqual(weekHeader(posts), weekHeader(appointments));
  assert.match(appointments, /<b>Novembro de 2026<\/b>/, 'month names start with a capital letter in both calendars');
  // 1 November 2026 is a Sunday: the first cell of the appointment grid is day 1, not a blank.
  assert.match(appointments, /<div class="calendar-grid"><div class="day[^"]*"[^>]*><button class="day-number"[^>]*>1<\/button>/);
});

test('Each calendar says what belongs in it when the period is empty', () => {
  const s = blank();
  const appointments = screens.calendars({ s, tab: 'calendar', month: new Date(2026, 10, 15), workspace: 'cal' });
  assert.match(appointments, /Nada com data neste mês\. Clique em um dia para marcar um agendamento\./);
  s.appointments.push({ id: 'a1', title: 'Reunião', start: '2026-11-10T13:00:00.000Z', end: '2026-11-10T14:00:00.000Z', status: 'Booked' });
  assert.doesNotMatch(screens.calendars({ s, tab: 'calendar', month: new Date(2026, 10, 15), workspace: 'cal' }), /Nada com data neste mês/);

  const posts = socialPlanner({ workspace: 'cal2', s: blank(), features: { social: {} } }, { pageShell, utabs, marketingTabs: [['social', 'Planejador social']] });
  assert.match(posts, /Calendário de posts/, 'the planner tab names what it shows');
  assert.match(posts, /Nenhum post (neste mês|nesta semana)/);
});
