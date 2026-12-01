import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, emitWorkflow, execute } from '../model.mjs';
import { allActions, allTriggers } from '../ui/workflow-data.js';

// A telefonia saiu do graao: as etapas e os gatilhos de ligação, URA, discador e Voice AI não existem mais.
// Os fluxos antigos continuam salvos; a etapa removida responde erro e o gatilho removido nunca dispara.
const REMOVED = ['call_details', 'dialer_disposition', 'voice_ai_ended', 'phone_validated', 'ivr_call',
  'call', 'voicemail_drop', 'dialer_add', 'voice_ai_call', 'phone_validate', 'ivr_say', 'ivr_gather', 'ivr_connect', 'ivr_record', 'ivr_hangup'];
const GONE = 'erro: as ligações saíram do graao';
const save = (s, key, data, id) => execute(s, { type: 'save', key, id, data });
const contact = s => save(s, 'contacts', { name: 'Ana Lima', email: 'ana@x.test', phone: '+55 81 99999-0000', tags: [], custom: {} });

test('e164 mora em phone-number.mjs', async () => {
  const { e164 } = await import('../phone-number.mjs');
  assert.equal(e164('(11) 99999-0000'), '+5511999990000');
  assert.equal(e164('+1 415 555 0100'), '+14155550100');
  assert.equal(e164('0055 11 3333-4444'), '+551133334444');
  assert.equal(e164('123'), '');
});

test('o catálogo do editor não tem as etapas nem os gatilhos de telefonia, mas tem Registrar ligação e a ação manual', () => {
  const types = new Set([...allTriggers, ...allActions].map(item => item.type));
  assert.deepEqual(REMOVED.filter(type => types.has(type)), []);
  assert.ok(types.has('log_call'));
  assert.ok(types.has('manual_call'));
});

test('a ação Ligar de um fluxo antigo responde erro e o fluxo segue para a próxima etapa', () => {
  const s = blank();
  const id = save(s, 'workflows', { name: 'antigo', active: true, triggers: [{ type: 'contact_created' }],
    steps: [{ type: 'call', config: { numberId: 'n1' } }, { type: 'add_tag', config: { tag: 'depois-da-ligacao' } }] });
  const contactId = contact(s);
  const run = s.runs.find(row => row.workflowId === id);
  assert.ok(run.results.some(line => line.endsWith(GONE)), run.results.join(' | '));
  assert.equal(run.status, 'Completed');
  assert.ok(s.contacts.find(row => row.id === contactId).tags.includes('depois-da-ligacao'));
});

test('o gatilho Ligação terminou de um fluxo antigo não dispara', () => {
  const s = blank();
  const contactId = contact(s);
  const id = save(s, 'workflows', { name: 'antigo', active: true, triggers: [{ type: 'call_details' }], steps: [{ type: 'add_tag', config: { tag: 'x' } }] });
  emitWorkflow(s, 'call_details', { contactId, direction: 'inbound', status: 'answered' });
  assert.equal(s.runs.filter(row => row.workflowId === id).length, 0);
});

test('salvar de novo um fluxo antigo mantém as etapas e os gatilhos removidos, sem erro', () => {
  const s = blank();
  const id = save(s, 'workflows', { name: 'ura', active: false, triggers: [{ type: 'ivr_call', config: { numberId: 'n1' } }],
    steps: [{ type: 'ivr_say', config: { kind: 'say', message: 'Olá' } }, { type: 'add_tag', config: { tag: 'a' } }] });
  const saved = s.workflows.find(row => row.id === id);
  save(s, 'workflows', { ...saved, name: 'ura renomeada' }, id);
  const again = s.workflows.find(row => row.id === id);
  assert.equal(again.name, 'ura renomeada');
  assert.deepEqual(again.triggers.map(t => t.type), ['ivr_call']);
  assert.deepEqual(again.steps.map(step => step.type), ['ivr_say', 'add_tag']);
});

test('uma execução parada esperando a URA termina com erro na primeira varredura', () => {
  const s = blank();
  const contactId = contact(s);
  const later = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  s.runs.push({ id: 'r-ura', name: 'ura', workflowId: 'w-ura', event: 'Início da URA', contactId, context: { callSid: 'CA1' },
    graph: { first: 'g', nodes: { g: { type: 'ivr_gather', config: { variable: 'menu' }, next: 't' }, t: { type: 'add_tag', config: { tag: 'saiu-da-ura' }, next: '' } } },
    at: 't', results: ['URA: coletar dígitos: aguardando a ligação'], steps: 1, status: 'Waiting', waitFor: { type: 'call', step: 'g', callSid: 'CA1' }, wakeAt: later, actions: [] });
  execute(s, { type: 'workflow-tick' });
  const run = s.runs.find(row => row.id === 'r-ura');
  assert.equal(run.status, 'Completed');
  assert.ok(run.results.some(line => line.endsWith(GONE)), run.results.join(' | '));
  assert.ok(s.contacts.find(row => row.id === contactId).tags.includes('saiu-da-ura'));
});

test('nenhum setup oficial traz etapa ou gatilho de telefonia', async () => {
  const { ghlSnapshotSpecs } = await import('../setup-ghl-snapshots.mjs');
  const found = [...JSON.stringify(ghlSnapshotSpecs).matchAll(/"type":"([a-z_]+)"/g)].map(match => match[1]).filter(type => REMOVED.includes(type));
  assert.deepEqual(found, []);
});

test('Registrar ligação continua gravando em calls e em Conversas com o canal Call', () => {
  const s = blank();
  const id = save(s, 'workflows', { name: 'registro', active: true, triggers: [{ type: 'contact_created' }],
    steps: [{ type: 'log_call', config: { direction: 'outbound', status: 'missed', duration: 0 } }] });
  const contactId = contact(s);
  const [call] = s.calls;
  assert.deepEqual([call.contactId, call.direction, call.status, call.source, call.workflowId], [contactId, 'outbound', 'missed', 'external', id]);
  const message = s.messages.find(row => row.callId === call.id);
  assert.deepEqual([message.channel, message.direction], ['Call', 'Outbound']);
});
