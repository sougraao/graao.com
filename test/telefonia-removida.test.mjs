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

test('a etapa removida marcada com Erro interrompe o fluxo continua parando o fluxo depois de salvar de novo', () => {
  const s = blank();
  const id = save(s, 'workflows', { name: 'antigo', active: false, triggers: [{ type: 'contact_created' }],
    steps: [{ type: 'call', config: { numberId: 'n1', stopOnError: true } }, { type: 'add_tag', config: { tag: 'depois-da-ligacao' } }] });
  const saved = s.workflows.find(row => row.id === id);
  assert.equal(saved.steps[0].config.stopOnError, true);
  save(s, 'workflows', { ...saved, active: true }, id);
  assert.equal(s.workflows.find(row => row.id === id).steps[0].config.stopOnError, true);
  const contactId = contact(s);
  const run = s.runs.find(row => row.workflowId === id);
  assert.equal(run.status, 'Failed', run.results.join(' | '));
  assert.equal(s.contacts.find(row => row.id === contactId).tags.includes('depois-da-ligacao'), false);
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

// Servidor, plataforma e carteira sem Twilio (Task A2).
test('POST /api/phone/numbers e o webhook da Twilio respondem 410', async t => {
  const { makeServer } = await import('../server.mjs');
  const { server, host } = makeServer({ dbPath: ':memory:', port: 0, auth: null, allowLocalAccess: true, socialScheduler: false });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const post = async (path, body, type = 'application/json') => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': type, Origin: base }, body });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const numbers = await post('/api/phone/numbers?workspace=demo', JSON.stringify({ number: '+551140001000' }));
  assert.deepEqual([numbers.status, numbers.body.error], [410, 'As ligações saíram do graao.']);
  const voice = await post('/api/phone/twilio/voice/demo', 'CallSid=CA1&From=%2B5511999990000', 'application/x-www-form-urlencoded');
  assert.equal(voice.status, 410);
});

test('um pedido de ligação antigo na fila do fluxo sai com erro', async t => {
  const { makeServer } = await import('../server.mjs');
  const { createSqliteStore } = await import('../storage.mjs');
  const store = createSqliteStore(':memory:');
  const s = blank('Demo');
  const contactId = contact(s);
  const graph = { first: '', nodes: { c: { type: 'call', config: {}, next: '' }, v: { type: 'phone_validate', config: {}, next: '' } } };
  s.runs.push({ id: 'r-call', name: 'antigo', workflowId: 'w1', contactId, context: {}, graph, at: '', results: [], steps: 1, status: 'Completed', actions: [] },
    { id: 'r-lookup', name: 'antigo', workflowId: 'w1', contactId, context: {}, graph, at: '', results: [], steps: 1, status: 'Waiting', waitFor: { type: 'ai', step: 'v' }, wakeAt: new Date(Date.now() + 60000).toISOString(), actions: [] });
  s.workflowOutbox = [{ id: 'o1', kind: 'phone-call', runId: 'r-call', contactId, numberId: 'n1', to: '+5581999990000', agent: '+5511988887777' },
    { id: 'o2', kind: 'phone-lookup', runId: 'r-lookup', stepId: 'v', phone: '+5581999990000' }];
  store.insert('demo', s);
  const { server, host } = makeServer({ store, port: 0, auth: null, allowLocalAccess: true, socialScheduler: false });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const r = await fetch(`${base}/api/action?workspace=demo`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ type: 'save', key: 'contacts', data: { name: 'Bia', tags: [], custom: {} } }) });
  assert.equal(r.status, 200);
  let runs = [];
  for (let i = 0; i < 100; i++) {
    runs = (await store.load('demo')).runs;
    if (runs.find(row => row.id === 'r-lookup')?.status !== 'Waiting' && runs.find(row => row.id === 'r-call')?.results.length) break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.deepEqual(runs.find(row => row.id === 'r-call').results, [`Telefonia: ${GONE}`]);
  const lookup = runs.find(row => row.id === 'r-lookup');
  assert.notEqual(lookup.status, 'Waiting');
  assert.ok(lookup.results.some(line => line.endsWith(GONE)), lookup.results.join(' | '));
});

test('a página Plataforma não lê mais a Twilio', async () => {
  const { PLATFORM_SERVICES } = await import('../platform-collectors.mjs');
  const { createPlatformMonitor } = await import('../platform-monitor.mjs');
  assert.equal(PLATFORM_SERVICES.includes('twilio'), false);
  assert.equal(typeof createPlatformMonitor, 'function');
});

test('a carteira e o repasse não têm ligações nem Voice AI', async () => {
  const { pricingFor, walletProducts } = await import('../wallet-model.mjs');
  const { rebillProducts } = await import('../ui/agency-data.js');
  assert.deepEqual(walletProducts.map(([key]) => key).filter(key => ['phone', 'voice-ai'].includes(key)), []);
  assert.deepEqual(rebillProducts.map(([key]) => key).filter(key => ['phone', 'voice-ai'].includes(key)), []);
  const { pricing } = pricingFor({ saas: { rebill: { conta: ['phone', 'email'] }, unitCosts: {}, rebilling: {} } }, 'conta');
  assert.deepEqual(Object.keys(pricing), ['email']);
});

test('o estado antigo de telefonia continua guardado e a ligação antiga continua em Conversas', async () => {
  const { hydrateWorkspace } = await import('../model.mjs');
  const { fixedRuleValues } = await import('../ui/inbox-data.js');
  const s = blank();
  const contactId = contact(s);
  Object.assign(s, { phone: { numbers: [{ id: 'n1', number: '+551140001000' }] }, dialer: { queue: [{ contactId }], sessions: [] } });
  s.calls.push({ id: 'c1', contactId, direction: 'inbound', status: 'answered', duration: 60, created: '2026-11-01T12:00:00.000Z' });
  s.messages.push({ id: 'm1', contactId, channel: 'Call', direction: 'Inbound', body: 'Ligação recebida', callId: 'c1', created: '2026-11-01T12:00:00.000Z' });
  hydrateWorkspace(s);
  assert.deepEqual([s.phone.numbers.length, s.dialer.queue.length, s.calls.length], [1, 1, 1]);
  assert.ok(s.messages.some(row => row.id === 'm1' && row.channel === 'Call'));
  assert.ok(fixedRuleValues.channel.some(([value]) => value === 'Call'));
});

test('o comando phone-number-save é recusado com 400', () => {
  const s = blank();
  assert.throws(() => execute(s, { type: 'phone-number-save', data: { id: 'n1', ivr: true } }), problem => problem.status === 400 && /Unknown operation/.test(problem.message));
});
