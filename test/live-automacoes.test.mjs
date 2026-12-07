// Lives nas automações: SuperChat recebido, meta atingida, live começou ou terminou e a ação Mostrar alerta na live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { seed, execute, emitWorkflow } from '../model.mjs';
import { overlaySnapshot, settleLiveSuperchat } from '../live-model.mjs';

function setup(liveData = {}) {
  const s = seed();
  const liveId = execute(s, { type: 'save', key: 'liveSessions', data: { title: 'Live de lançamento', youtubeUrl: 'dQw4w9WgXcQ', status: 'draft', active: true, ...liveData } });
  const flow = (name, trigger, steps = [{ type: 'internal_notification', config: { body: `${name}: {{trigger.live}}` } }]) =>
    execute(s, { type: 'save', key: 'workflows', data: { name, active: true, triggers: [trigger], steps } });
  const runsOf = id => s.runs.filter(row => row.workflowId === id);
  const superchat = data => execute(s, { type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Ana', authorEmail: 'ana@exemplo.com', amount: 20, message: 'Valeu!', ...data } });
  return { s, liveId, flow, runsOf, superchat };
}

test('SuperChat recebido dispara o fluxo com o valor e o contato; teste e alerta de automação não', () => {
  const { s, liveId, flow, runsOf, superchat } = setup();
  const any = flow('Qualquer SuperChat', { type: 'live_superchat_received', config: { liveId } });
  const big = flow('Acima de 50', { type: 'live_superchat_received', config: { minAmount: 50 } });

  superchat({});
  const [run] = runsOf(any);
  assert.ok(run, 'o fluxo começou');
  assert.equal(Number(run.context.amount), 20);
  assert.equal(run.context.name, 'Ana');
  assert.equal(run.context.message, 'Valeu!');
  assert.equal(s.contacts.find(row => row.id === run.contactId)?.email, 'ana@exemplo.com');
  assert.equal(runsOf(big).length, 0, 'abaixo do valor mínimo');

  superchat({ amount: 80, authorEmail: 'bia@exemplo.com', authorName: 'Bia' });
  assert.equal(runsOf(big).length, 1);

  superchat({ test: true, authorEmail: 'caio@exemplo.com' });
  assert.equal(runsOf(any).length, 2, 'o SuperChat de teste não dispara');
});

test('O PIX confirmado dispara o SuperChat recebido uma vez', () => {
  const { s, liveId, flow, runsOf } = setup({ status: 'live' });
  const id = flow('PIX', { type: 'live_superchat_received', config: { source: 'pix' } });
  const { invoiceId } = execute(s, { type: 'live-superchat-checkout', id: liveId, data: { liveId, name: 'Duda', email: 'duda@exemplo.com', amount: 15, message: 'Oi!' } });
  assert.equal(runsOf(id).length, 0, 'pendente ainda não conta');
  const invoice = s.invoices.find(row => row.id === invoiceId);
  settleLiveSuperchat(s, invoice, new Date().toISOString(), emitWorkflow);
  settleLiveSuperchat(s, invoice, new Date().toISOString(), emitWorkflow);
  assert.equal(runsOf(id).length, 1);
  assert.equal(runsOf(id)[0].context.source, 'pix');
});

test('A meta atingida dispara uma vez por alvo', () => {
  const { s, liveId, flow, runsOf, superchat } = setup({ goal: { enabled: true, target: 50 } });
  const id = flow('Meta', { type: 'live_goal_reached', config: { liveId } });
  superchat({ amount: 30 });
  assert.equal(runsOf(id).length, 0);
  superchat({ amount: 30, authorEmail: 'bia@exemplo.com', authorName: 'Bia' });
  assert.equal(runsOf(id).length, 1);
  assert.equal(Number(runsOf(id)[0].context.target), 50);
  assert.equal(s.contacts.find(row => row.id === runsOf(id)[0].contactId)?.email, 'bia@exemplo.com', 'quem completou a meta');
  superchat({ amount: 10, authorEmail: 'caio@exemplo.com', authorName: 'Caio' });
  assert.equal(runsOf(id).length, 1, 'não repete no mesmo alvo');

  execute(s, { type: 'live-goal-adjust', id: liveId, data: { liveId, target: 60 } });
  assert.equal(runsOf(id).length, 2, 'o novo alvo já foi alcançado');
});

test('Live começou ou terminou, pelo estúdio ou pelo controle do overlay', () => {
  const { s, liveId, flow, runsOf } = setup();
  const started = flow('Começou', { type: 'live_status_changed', config: { status: 'live' } });
  const any = flow('Qualquer', { type: 'live_status_changed', config: { liveId } });
  execute(s, { type: 'save', key: 'liveSessions', id: liveId, data: { status: 'live' } });
  assert.equal(runsOf(started).length, 1);
  execute(s, { type: 'save', key: 'liveSessions', id: liveId, data: { title: 'Outro nome' } });
  assert.equal(runsOf(any).length, 1, 'salvar sem mudar a situação não dispara');
  execute(s, { type: 'live-overlay-control', id: liveId, data: { liveId, op: 'status', status: 'ended' } });
  assert.equal(runsOf(any).length, 2);
  assert.equal(runsOf(any)[1].context.status, 'ended');
  assert.equal(runsOf(started).length, 1);
});

test('Mostrar alerta na live põe a mensagem no OBS sem entrar na arrecadação', () => {
  const { s, liveId, flow, superchat } = setup({ status: 'live', goal: { enabled: true, target: 100 } });
  flow('Inscrito na live', { type: 'contact_tag', config: { tag: 'inscrito' } },
    [{ type: 'live_show_alert', config: { liveId, name: 'Novo inscrito', message: '{{contact.first_name}} acabou de se inscrever!' } }]);
  const meta = flow('Meta', { type: 'live_goal_reached', config: {} });
  const contact = s.contacts[0];
  superchat({ amount: 10 });
  execute(s, { type: 'save', key: 'contacts', id: contact.id, data: { ...contact, tags: [...(contact.tags || []), 'inscrito'] } });

  const alert = s.liveSuperchats.find(row => row.source === 'workflow');
  assert.ok(alert, 'o alerta foi criado');
  assert.equal(alert.authorName, 'Novo inscrito');
  assert.equal(alert.message, `${contact.name.split(' ')[0]} acabou de se inscrever!`);
  assert.equal(alert.amount, 0);
  const snap = overlaySnapshot(s, liveId, { base: 'http://x', workspace: 'demo' });
  assert.ok(snap.alerts.some(row => row.id === alert.id), 'aparece no OBS');
  assert.equal(snap.goal.current, 10, 'não entra na meta');
  assert.equal(s.runs.filter(row => row.workflowId === meta).length, 0);

  execute(s, { type: 'live-overlay-control', id: liveId, data: { liveId, op: 'status', status: 'ended' } });
  const before = s.liveSuperchats.length;
  execute(s, { type: 'save', key: 'contacts', id: contact.id, data: { ...contact, tags: ['outro'] } });
  execute(s, { type: 'save', key: 'contacts', id: contact.id, data: { ...contact, tags: ['inscrito'] } });
  assert.equal(s.liveSuperchats.length, before, 'live encerrada não recebe alerta');
  assert.ok(s.runs.some(row => (row.results || []).some(r => /live encerrada/.test(r))), 'o histórico do fluxo explica');
});

test('A etapa Mostrar alerta na live mostra no fluxo o nome da live e se fixa', async () => {
  const { stepSummary } = await import('../ui/workflow-data.js');
  const { s, liveId } = setup();
  assert.equal(stepSummary({ type: 'live_show_alert', config: { liveId } }, s), 'Live de lançamento');
  assert.equal(stepSummary({ type: 'live_show_alert', config: { liveId, pin: 'yes' } }, s), 'Live de lançamento · fixado');
});
