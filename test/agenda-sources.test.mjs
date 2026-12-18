import test from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../model.mjs';
import { postData } from '../ui/social-data.js';
import { afterMoveNote, agendaItems, agendaKinds, instantOnDay, moveCommand } from '../ui/agenda-sources.js';

const zone = 'America/Sao_Paulo', now = Date.parse('2026-12-10T12:00:00.000Z');

// Um registro de cada tipo (e os que travam ou somem), em São Paulo (UTC-3).
function workspace() {
  const s = blank('Cliente');
  s.appointments = [
    { id: 'a1', title: 'Consulta', start: '2026-12-15T13:00:00.000Z', end: '2026-12-15T14:00:00.000Z', status: 'Confirmed', notes: 'Trazer exames' },
    { id: 'a2', title: 'Feita', start: '2026-12-16T13:00:00.000Z', end: '2026-12-16T14:00:00.000Z', status: 'Completed' },
    { id: 'a3', title: 'Passou', start: '2026-12-01T13:00:00.000Z', end: '2026-12-01T14:00:00.000Z', status: 'Confirmed' },
    { id: 'a4', title: 'Lançamento', start: '2026-12-20T12:00:00.000Z', end: '2026-12-20T15:00:00.000Z', status: 'Confirmed', source: 'event-planner' }
  ];
  s.meetings = [
    { id: 'm1', title: 'Kickoff', date: '2026-12-16T17:30:00.000Z', transcript: '', notes: 'Pauta' },
    { id: 'm2', title: 'Gravada', date: '2026-12-17T17:30:00.000Z', transcript: 'Oi' },
    { id: 'm3', title: 'Da consulta', date: '2026-12-15T13:00:00.000Z', transcript: '', appointmentId: 'a1' }
  ];
  s.socialPosts = [
    { id: 'p1', type: 'post', summary: 'Post de Natal', accountIds: ['x'], tags: [], media: [], scheduleDate: '2026-12-17T12:00:00.000Z', status: 'scheduled' },
    { id: 'p2', type: 'post', summary: 'Saiu', scheduleDate: '2026-12-05T12:00:00.000Z', status: 'published' },
    { id: 'p3', type: 'post', summary: 'Da demanda', scheduleDate: '2026-12-18T20:00:00.000Z', status: 'draft', demandId: 'd1' },
    { id: 'p4', type: 'post', summary: 'Do evento', scheduleDate: '2026-12-19T12:00:00.000Z', status: 'draft' },
    { id: 'p5', type: 'post', summary: 'Rascunho sem data', scheduleDate: '', status: 'draft' }
  ];
  s.demands = [
    { id: 'd1', title: 'Arte promo', due: '2026-12-18T20:00:00.000Z', postId: 'p3', closedAt: '' },
    { id: 'd2', title: 'Fechada', due: '2026-12-18T20:00:00.000Z', closedAt: '2026-12-09T10:00:00.000Z' }
  ];
  s.eventPlans = [{
    id: 'e1', title: 'Lançamento', eventDate: '2026-12-20', status: 'planejado', revision: 3,
    plan: { brief: {}, items: [
      { id: 'i1', kind: 'task', title: 'Revisar roteiro', phase: 'aquecimento', date: '2026-12-19', status: 'pendente' },
      { id: 'i2', kind: 'message', title: 'Aviso enviado', phase: 'aquecimento', date: '2026-12-18', time: '10:00', status: 'enviado' },
      { id: 'i3', kind: 'message', title: 'Post do Instagram', phase: 'aquecimento', date: '2026-12-19', time: '09:00', channel: 'instagram', status: 'rascunho' },
      { id: 'i4', kind: 'task', title: 'Briefing', phase: 'captura', date: '2026-12-14', status: 'pendente' },
      { id: 'i5', kind: 'message', title: 'E-mail de convite', phase: 'aquecimento', date: '2026-12-19', time: '08:00', channel: 'email', status: 'rascunho' },
      { id: 'i6', kind: 'link', title: 'Sem data', phase: 'evento', date: '', status: 'pendente' }
    ] },
    orchestration: { appointmentId: 'a4', items: { i3: { socialPostId: 'p4' }, i4: { taskId: 't3' }, i5: { emailCampaignId: 'c4' } } }
  }];
  s.tasks = [
    { id: 't1', title: 'Ligar', due: '2026-12-21T00:00:00.000Z', done: false, owner: 'Bia', notes: 'Não esquecer', contactId: '' },
    { id: 't2', title: 'Feita', due: '2026-12-21T00:00:00.000Z', done: true },
    { id: 't3', title: 'Briefing', due: '2026-12-14T00:00:00.000Z', done: false, notes: 'Evento: Lançamento' },
    { id: 't4', title: 'Sem prazo', due: '', done: false }
  ];
  s.opportunities = [
    { id: 'o1', title: 'Contrato', closeDate: '2026-12-22', status: 'Open', stage: 'st', contactId: 'k' },
    { id: 'o2', title: 'Ganha', closeDate: '2026-12-22', status: 'Won' }
  ];
  s.invoices = [
    { id: 'v1', title: 'Fatura 1', due: '2026-12-23T00:00:00.000Z', status: 'Open', value: 100, contactId: 'k' },
    { id: 'v2', title: 'Paga', due: '2026-12-23T00:00:00.000Z', status: 'Paid' }
  ];
  s.emailCampaigns = [
    { id: 'c1', name: 'Newsletter', status: 'scheduled', scheduledAt: '2026-12-24T11:00:00.000Z' },
    { id: 'c2', name: 'Enviada', status: 'sent', scheduledAt: '2026-12-02T11:00:00.000Z' },
    { id: 'c3', name: 'Rascunho', status: 'draft' },
    { id: 'c4', name: 'Lançamento · E-mail de convite', status: 'scheduled', scheduledAt: '2026-12-19T11:00:00.000Z' }
  ];
  s.webinars = [{ id: 'w1', name: 'Aula ao vivo', active: true, sessions: [
    { id: 'aaaaaaaaaaa1', start: '2026-12-26T22:00:00.000Z', duration: 60 },
    { id: 'aaaaaaaaaaa2', start: '2026-12-28T22:00:00.000Z', duration: 60 },
    { id: 'aaaaaaaaaaa3', start: '2026-12-01T22:00:00.000Z', duration: 60 }
  ], reminders: [] }];
  s.webinarRegistrations = [{ id: 'r1', webinarId: 'w1', sessionId: 'aaaaaaaaaaa2', contactId: 'k' }];
  s.communities = [{ id: 'g1', name: 'Clube' }];
  s.communityEvents = [
    { id: 'ce1', communityId: 'g1', title: 'Encontro', start: '2026-12-29T23:00:00.000Z', end: '2026-12-30T01:00:00.000Z', recurrence: 'none', occurrences: 1, description: 'Pauta livre' },
    { id: 'ce2', communityId: 'g1', title: 'Semanal', start: '2026-12-12T23:00:00.000Z', end: '2026-12-13T00:00:00.000Z', recurrence: 'weekly', occurrences: 2 },
    { id: 'ce3', communityId: 'g1', title: 'Passou', start: '2026-12-01T23:00:00.000Z', end: '2026-12-02T00:00:00.000Z', recurrence: 'none', occurrences: 1 }
  ];
  return s;
}
const items = s => agendaItems(s, { zone, now });
const item = (s, key) => items(s).find(row => row.key === key) || assert.fail(`sem o item ${key}`);

test('Every kind is read with its day, time and lock', () => {
  assert.deepEqual(agendaKinds.map(([kind]) => kind), ['appointments', 'meetings', 'socialPosts', 'demands', 'eventPlans', 'eventItems', 'tasks', 'opportunities', 'invoices', 'emailCampaigns', 'webinars', 'communityEvents']);
  const read = Object.fromEntries(items(workspace()).map(row => [row.key, [row.day, row.time || '', row.locked]]));
  assert.deepEqual(read, {
    'appointments:a1': ['2026-12-15', '10:00', ''],
    'appointments:a2': ['2026-12-16', '10:00', 'Agendamento já encerrado.'],
    'appointments:a3': ['2026-12-01', '10:00', 'Agendamento já encerrado.'],
    'meetings:m1': ['2026-12-16', '14:30', ''],
    'meetings:m2': ['2026-12-17', '14:30', 'Reunião já gravada.'],
    'socialPosts:p1': ['2026-12-17', '09:00', ''],
    'socialPosts:p2': ['2026-12-05', '09:00', 'Post já publicado.'],
    'demands:d1': ['2026-12-18', '17:00', ''],
    'demands:d2': ['2026-12-18', '17:00', 'Demanda concluída.'],
    'eventPlans:e1': ['2026-12-20', '', ''],
    'eventItems:e1:i1': ['2026-12-19', '', ''],
    'eventItems:e1:i2': ['2026-12-18', '10:00', 'A mensagem já foi enviada.'],
    'eventItems:e1:i3': ['2026-12-19', '09:00', ''],
    'eventItems:e1:i4': ['2026-12-14', '', ''],
    'eventItems:e1:i5': ['2026-12-19', '08:00', ''],
    'tasks:t1': ['2026-12-21', '', ''],
    'tasks:t2': ['2026-12-21', '', 'Tarefa concluída.'],
    'opportunities:o1': ['2026-12-22', '', ''],
    'opportunities:o2': ['2026-12-22', '', 'Oportunidade encerrada.'],
    'invoices:v1': ['2026-12-23', '', ''],
    'invoices:v2': ['2026-12-23', '', 'Fatura paga ou cancelada.'],
    'emailCampaigns:c1': ['2026-12-24', '08:00', ''],
    'webinars:w1:aaaaaaaaaaa1': ['2026-12-26', '19:00', ''],
    'webinars:w1:aaaaaaaaaaa2': ['2026-12-28', '19:00', 'Tem inscritos: remarque no editor do webinar.'],
    'webinars:w1:aaaaaaaaaaa3': ['2026-12-01', '19:00', 'Sessão já aconteceu.'],
    'communityEvents:ce1': ['2026-12-29', '20:00', ''],
    'communityEvents:ce2:0': ['2026-12-12', '20:00', 'Evento recorrente: mude a série no editor.'],
    'communityEvents:ce2:1': ['2026-12-19', '20:00', 'Evento recorrente: mude a série no editor.'],
    'communityEvents:ce3': ['2026-12-01', '20:00', 'Evento já aconteceu.']
  });
  const s = workspace();
  const one = item(s, 'communityEvents:ce1');
  assert.equal(one.endDay, '2026-12-29'); // termina 22:00 no mesmo dia local
  assert.equal(item(s, 'eventItems:e1:i1').subId, 'i1');
  assert.equal(item(s, 'eventItems:e1:i1').title, 'Revisar roteiro');
  assert.deepEqual(item(s, 'appointments:a1').open, { edit: 'appointments' });
  assert.deepEqual(item(s, 'meetings:m1').open, { view: 'calendars', tab: 'meetings', select: 'm1' });
  assert.deepEqual(item(s, 'socialPosts:p1').open, { view: 'marketing', tab: 'social', select: 'p1' });
  assert.deepEqual(item(s, 'demands:d1').open, { view: 'production', tab: 'd1' });
  assert.deepEqual(item(s, 'eventPlans:e1').open, { view: 'marketing', tab: 'events', select: 'e1' });
  assert.deepEqual(item(s, 'eventItems:e1:i1').open, { view: 'marketing', tab: 'events', select: 'e1' });
  assert.deepEqual(item(s, 'tasks:t1').open, { edit: 'tasks' });
  assert.deepEqual(item(s, 'opportunities:o1').open, { edit: 'opportunities' });
  assert.deepEqual(item(s, 'invoices:v1').open, { edit: 'invoices' });
  assert.deepEqual(item(s, 'emailCampaigns:c1').open, { view: 'marketing', tab: 'email-report/c1' });
  assert.deepEqual(item(s, 'webinars:w1:aaaaaaaaaaa1').open, { view: 'sites', tab: 'webinar/w1' });
  assert.deepEqual(item(s, 'communityEvents:ce1').open, { view: 'memberships', tab: 'community/g1' });
});

test('Linked items show once', () => {
  const keys = items(workspace()).map(row => row.key);
  // demanda com post: só a demanda
  assert.ok(keys.includes('demands:d1'));
  assert.ok(!keys.includes('socialPosts:p3'));
  // evento orquestrado: só os itens do roteiro, sem a tarefa, o post, a campanha nem o agendamento gerados
  for (const copy of ['tasks:t3', 'socialPosts:p4', 'emailCampaigns:c4', 'appointments:a4']) assert.ok(!keys.includes(copy), copy);
  // reunião ligada a agendamento: só o agendamento
  assert.ok(keys.includes('appointments:a1'));
  assert.ok(!keys.includes('meetings:m3'));
  // sem data, enviada ou rascunho de e-mail: fora
  for (const out of ['socialPosts:p5', 'tasks:t4', 'emailCampaigns:c2', 'emailCampaigns:c3', 'eventItems:e1:i6']) assert.ok(!keys.includes(out), out);
});

test('Linked copies show when their event item is gone', () => {
  const s = workspace();
  s.eventPlans[0].plan.items = s.eventPlans[0].plan.items.filter(row => row.id !== 'i4');
  assert.ok(items(s).some(row => row.key === 'tasks:t3'));
});

test('A move keeps the local time across time zones', () => {
  // 02:30 UTC de 11/12 é 23:30 de 10/12 em São Paulo: vai para 23:30 de 12/12, no fuso do workspace.
  assert.equal(instantOnDay('2026-12-11T02:30:00.000Z', '2026-12-12', zone), '2026-12-13T02:30:00.000Z');
  assert.equal(instantOnDay('2026-12-11T13:00:00.000Z', '2026-12-12', zone), '2026-12-12T13:00:00.000Z');
  // Nova York: 09:00 de 13/03 (EST, UTC-5) vira 09:00 de 15/03 (EDT, UTC-4), depois do horário de verão de 14/03/2027.
  assert.equal(instantOnDay('2027-03-13T14:00:00.000Z', '2027-03-15', 'America/New_York'), '2027-03-15T13:00:00.000Z');
  assert.equal(instantOnDay('2027-03-16T13:00:00.000Z', '2027-03-12', 'America/New_York'), '2027-03-12T14:00:00.000Z');
  assert.equal(instantOnDay('', '2027-03-12', zone), '');
});

test('Each kind builds the command its module uses', () => {
  const s = workspace(), move = (key, day) => moveCommand(s, item(s, key), day, { zone, now });
  const record = (key, id) => structuredClone(s[key].find(row => row.id === id));

  assert.deepEqual(move('appointments:a1', '2026-12-16'), { type: 'save', key: 'appointments', id: 'a1', data: { ...record('appointments', 'a1'), start: '2026-12-16T13:00:00.000Z', end: '2026-12-16T14:00:00.000Z' } });
  assert.deepEqual(move('meetings:m1', '2026-12-18'), { type: 'save', key: 'meetings', id: 'm1', data: { ...record('meetings', 'm1'), date: '2026-12-18T17:30:00.000Z' } });
  const p1 = record('socialPosts', 'p1');
  assert.deepEqual(move('socialPosts:p1', '2026-12-19'), { type: 'social-post', id: 'p1', data: { ...postData(p1), scheduleDate: '2026-12-19T12:00:00.000Z', mode: 'schedule' } });
  s.socialPosts[0].status = 'draft';
  assert.equal(move('socialPosts:p1', '2026-12-19').data.mode, 'draft');
  assert.deepEqual(move('demands:d1', '2026-12-19'), { type: 'demand-save', id: 'd1', data: { due: '2026-12-19T20:00:00.000Z' } });
  assert.deepEqual(move('eventPlans:e1', '2026-12-21'), { type: 'save', key: 'eventPlans', id: 'e1', data: { eventDate: '2026-12-21', revision: 3 } });
  const event = record('eventPlans', 'e1');
  event.plan.items.find(row => row.id === 'i1').date = '2026-12-17';
  assert.deepEqual(move('eventItems:e1:i1', '2026-12-17'), { type: 'save', key: 'eventPlans', id: 'e1', data: { plan: event.plan, revision: 3 } });
  assert.deepEqual(move('tasks:t1', '2026-12-22'), { type: 'save', key: 'tasks', id: 't1', data: { ...record('tasks', 't1'), due: '2026-12-22T00:00:00.000Z' } });
  assert.equal(move('tasks:t1', '2026-12-22').data.notes, 'Não esquecer');
  assert.deepEqual(move('opportunities:o1', '2026-12-30'), { type: 'save', key: 'opportunities', id: 'o1', data: { ...record('opportunities', 'o1'), closeDate: '2026-12-30' } });
  assert.deepEqual(move('invoices:v1', '2026-12-31'), { type: 'save', key: 'invoices', id: 'v1', data: { ...record('invoices', 'v1'), due: '2026-12-31T00:00:00.000Z' } });
  assert.deepEqual(move('emailCampaigns:c1', '2026-12-26'), { type: 'email-campaign-reschedule', id: 'c1', data: { at: '2026-12-26T11:00:00.000Z' } });
  const webinar = record('webinars', 'w1');
  webinar.sessions[0].start = '2026-12-27T22:00:00.000Z';
  assert.deepEqual(move('webinars:w1:aaaaaaaaaaa1', '2026-12-27'), { type: 'save', key: 'webinars', id: 'w1', data: webinar });
  assert.deepEqual(move('communityEvents:ce1', '2026-12-31'), { type: 'save', key: 'communityEvents', id: 'ce1', data: { ...record('communityEvents', 'ce1'), start: '2026-12-31T23:00:00.000Z', end: '2027-01-01T01:00:00.000Z' } });
  // O estado não muda: o comando leva cópias.
  assert.equal(s.tasks[0].due, '2026-12-21T00:00:00.000Z');
  assert.equal(s.eventPlans[0].plan.items[0].date, '2026-12-19');
});

test('Locked items build no command', () => {
  const s = workspace();
  for (const [key, text] of [['tasks:t2', 'Tarefa concluída.'], ['socialPosts:p2', 'Post já publicado.'], ['eventItems:e1:i2', 'A mensagem já foi enviada.'], ['webinars:w1:aaaaaaaaaaa2', 'Tem inscritos: remarque no editor do webinar.'], ['communityEvents:ce2:1', 'Evento recorrente: mude a série no editor.']])
    assert.throws(() => moveCommand(s, item(s, key), '2026-12-30', { zone, now }), { message: text });
  // O que travou depois de listado também não grava.
  const listed = item(s, 'tasks:t1');
  s.tasks[0].done = true;
  assert.throws(() => moveCommand(s, listed, '2026-12-30', { zone, now }), { message: 'Tarefa concluída.' });
  s.tasks = [];
  assert.throws(() => moveCommand(s, listed, '2026-12-30', { zone, now }), { message: 'Este item não existe mais.' });
});

test('Moving an orchestrated item warns about a copy already out', () => {
  const s = workspace(), post = item(s, 'eventItems:e1:i3'), mail = item(s, 'eventItems:e1:i5');
  // Depois da gravação o post foi publicado antes e ficou onde estava.
  s.socialPosts.find(row => row.id === 'p4').status = 'published';
  assert.equal(afterMoveNote(s, post, '2026-12-20'), 'O post “Post do Instagram” já saiu e não foi remarcado.');
  // A cópia que seguiu o item não gera aviso.
  s.socialPosts.find(row => row.id === 'p4').status = 'draft';
  s.socialPosts.find(row => row.id === 'p4').scheduleDate = '2026-12-20T12:00:00.000Z';
  assert.equal(afterMoveNote(s, post, '2026-12-20'), '');
  // A cascata não conseguiu mover (data no passado, por exemplo): a cópia ficou como estava.
  s.socialPosts.find(row => row.id === 'p4').scheduleDate = '2026-12-19T12:00:00.000Z';
  assert.equal(afterMoveNote(s, post, '2026-12-20'), 'O post “Post do Instagram” não foi remarcado.');
  // Campanha enviada e campanha que ficou na data antiga.
  s.emailCampaigns.find(row => row.id === 'c4').status = 'sent';
  assert.equal(afterMoveNote(s, mail, '2026-12-20'), 'A campanha “E-mail de convite” já saiu e não foi remarcada.');
  s.emailCampaigns.find(row => row.id === 'c4').status = 'scheduled';
  assert.equal(afterMoveNote(s, mail, '2026-12-20'), 'A campanha “E-mail de convite” não foi remarcada.');
  // Sem mudança de dia ou fora do roteiro de eventos: nada.
  assert.equal(afterMoveNote(s, mail, '2026-12-19'), '');
  assert.equal(afterMoveNote(s, item(s, 'tasks:t1'), '2026-12-25'), '');
});

test('The command is accepted by the module and keeps the rest of the record', async () => {
  const { execute } = await import('../model.mjs');
  const s = workspace();
  execute(s, moveCommand(s, item(s, 'tasks:t1'), '2026-12-22', { zone, now }));
  const task = s.tasks.find(row => row.id === 't1');
  assert.equal(task.due, '2026-12-22T00:00:00.000Z');
  assert.equal(task.notes, 'Não esquecer');
  assert.equal(task.owner, 'Bia');
});

test('A scheduled event message confirmed to go now carries sendNow, and only it', () => {
  const s = workspace(), message = item(s, 'eventItems:e1:i3');
  assert.equal(moveCommand(s, message, '2026-12-09', { zone, now, sendNow: true }).data.sendNow, 'i3');
  assert.equal('sendNow' in moveCommand(s, message, '2026-12-09', { zone, now }).data, false);
  assert.equal('sendNow' in moveCommand(s, item(s, 'tasks:t1'), '2026-12-22', { zone, now, sendNow: true }).data, false, 'só o roteiro de evento envia');
});

test('O evento manda só o que muda: uma orquestração velha não volta a ser gravada', () => {
  const s = workspace(), move = (key, day) => moveCommand(s, item(s, key), day, { zone, now });
  for (const key of ['eventPlans:e1', 'eventItems:e1:i1']) assert.ok(!('orchestration' in move(key, '2026-12-17').data), key);
});

test('Post publicando, post recorrente e evento com ingresso vendido ficam travados', () => {
  const s = workspace();
  s.socialPosts[0].status = 'in_progress';
  assert.equal(item(s, 'socialPosts:p1').locked, 'Publicando agora.');
  s.socialPosts[0].status = 'scheduled';
  s.socialPosts[0].recurrence = { freq: 'daily', interval: 1, days: [], count: 0, done: 0, until: '', anchor: s.socialPosts[0].scheduleDate };
  assert.match(item(s, 'socialPosts:p1').locked, /recorrente/);
  assert.equal(item(s, 'communityEvents:ce1').locked, '');
  s.invoices.push({ id: 'v3', title: 'Ingresso', due: '2026-12-20T00:00:00.000Z', status: 'Paid', eventTicket: { eventId: 'ce1', communityId: 'g1' } });
  assert.match(item(s, 'communityEvents:ce1').locked, /ingresso/);
});

test('Um demandId velho no post não esconde o post: só a demanda que aponta para ele', () => {
  const s = workspace();
  s.socialPosts[0].demandId = 'd2';
  assert.ok(items(s).some(row => row.key === 'socialPosts:p1'));
});
