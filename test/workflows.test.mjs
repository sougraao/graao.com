import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { blank, execute } from '../model.mjs';
import { deliverWebhook, privateAddress } from '../workflow-delivery.mjs';
import { AGENT_OUTCOMES, allActions, allTriggers, eachStep, refSources, upgradeWorkflow } from '../ui/workflow-data.js';
import { compile } from '../workflow-engine.mjs';

const save = (s, key, data, id) => execute(s, { type: 'save', key, id, data });
const flow = (s, data) => save(s, 'workflows', { name: 'Fluxo', active: true, ...data });
const contact = (s, data = {}) => save(s, 'contacts', { name: 'Ana Souza', email: `ana${Math.random().toString(36).slice(2, 7)}@example.test`, phone: '+5511999990000', ...data });
const runsOf = (s, id) => s.runs.filter(row => row.workflowId === id);

test('The catalog covers native triggers and actions, and every action renders a label', () => {
  assert.ok(allTriggers.length >= 30 && allActions.length >= 30);
  for (const type of ['contact_tag', 'form_submitted', 'quiz_submitted', 'appointment_status', 'invoice_status', 'order_paid', 'webinar_registered', 'chat_started', 'review_received', 'inbound_webhook', 'birthday_reminder', 'stale_opportunity'])
    assert.ok(allTriggers.some(item => item.type === type), type);
  for (const type of ['wait', 'if_else', 'router', 'goal', 'goto', 'add_to_workflow', 'remove_from_workflow', 'math', 'text_format', 'webhook', 'manual_call'])
    assert.ok(allActions.some(item => item.type === type), type);
});

test('Several triggers with filters: only the matching tag enrolls, and actions use the expression engine', () => {
  const s = blank('W');
  const id = flow(s, { triggers: [{ type: 'contact_tag', config: { change: 'added', tag: 'vip' } }, { type: 'contact_created', config: {} }],
    steps: [{ type: 'add_note', config: { body: 'Olá {{upper(contact.first_name)}}' } }] });
  const c = contact(s, { tags: [] });
  assert.equal(runsOf(s, id).length, 1, 'contact created enrolls once');
  save(s, 'contacts', { ...s.contacts.find(row => row.id === c), tags: ['outra'] }, c);
  assert.equal(runsOf(s, id).length, 1, 'a different tag does not enroll');
  save(s, 'contacts', { ...s.contacts.find(row => row.id === c), tags: ['outra', 'VIP'] }, c);
  assert.equal(runsOf(s, id).length, 2, 'the filtered tag enrolls again (re-entry allowed)');
  assert.ok(s.messages.some(row => row.channel === 'Note' && row.body === 'Olá ANA'));
});

test('If/else and router branch on contact data; math and text formatter update fields', () => {
  const s = blank('W');
  const score = save(s, 'customFields', { name: 'Pontos', object: 'Contact', type: 'Number' });
  const id = flow(s, { triggers: [{ type: 'contact_created' }], steps: [
    { type: 'if_else', config: { match: 'all', conditions: [{ subject: 'tag', op: 'has', value: 'cliente' }] },
      yes: [{ type: 'add_tag', config: { tag: 'ramo-sim' } }], no: [{ type: 'add_tag', config: { tag: 'ramo-nao' } }] },
    { type: 'math', config: { field: `custom:${score}`, op: 'add', number: 5 } },
    { type: 'math', config: { field: `custom:${score}`, op: 'multiply', number: 3 } },
    { type: 'text_format', config: { field: 'name', op: 'upper' } },
    { type: 'router', routes: [{ label: 'Gmail', conditions: [{ subject: 'field', key: 'email', op: 'contains', value: 'gmail' }], steps: [{ type: 'add_tag', config: { tag: 'gmail' } }] }],
      otherwise: [{ type: 'add_tag', config: { tag: 'outro-email' } }] }
  ] });
  const a = contact(s, { tags: ['cliente'], email: 'a@gmail.com' }), b = contact(s, { tags: [] });
  const A = s.contacts.find(row => row.id === a), B = s.contacts.find(row => row.id === b);
  assert.deepEqual(A.tags, ['cliente', 'ramo-sim', 'gmail']);
  assert.deepEqual(B.tags, ['ramo-nao', 'outro-email']);
  assert.equal(A.custom[score], 15);
  assert.equal(A.name, 'ANA SOUZA');
  assert.equal(runsOf(s, id).every(row => row.status === 'Completed'), true);
});

test('Wait for a delay pauses the run until the tick; wait for an event resumes when it happens', () => {
  const s = blank('W');
  const id = flow(s, { triggers: [{ type: 'contact_created' }], steps: [
    { type: 'wait', config: { mode: 'delay', amount: 2, unit: 'hours' } }, { type: 'add_tag', config: { tag: 'depois' } },
    { type: 'wait', config: { mode: 'event', event: 'customer_replied', timeoutDays: 2 } }, { type: 'add_tag', config: { tag: 'respondeu' } }
  ] });
  const c = contact(s);
  const run = runsOf(s, id)[0];
  assert.equal(run.status, 'Waiting');
  assert.ok(!s.contacts.find(row => row.id === c).tags.includes('depois'));
  execute(s, { type: 'workflow-tick', data: { at: new Date(Date.now() + 30 * 60e3).toISOString() } });
  assert.equal(run.status, 'Waiting', 'not yet');
  execute(s, { type: 'workflow-tick', data: { at: new Date(Date.now() + 3 * 36e5).toISOString() } });
  assert.ok(s.contacts.find(row => row.id === c).tags.includes('depois'));
  assert.equal(run.status, 'Waiting');
  assert.ok(run.waitFor);
  execute(s, { type: 'message', data: { contactId: c, channel: 'SMS', direction: 'Inbound', body: 'oi' } });
  assert.equal(run.status, 'Completed');
  assert.ok(s.contacts.find(row => row.id === c).tags.includes('respondeu'));
});

test('A goal jumps the run forward when it is reached, cancelling the manual step it waited on', () => {
  const s = blank('W');
  const id = flow(s, { triggers: [{ type: 'contact_created' }], steps: [
    { type: 'manual_call', config: { body: 'Ligar para {{contact.first_name}}' } },
    { type: 'add_tag', config: { tag: 'ligado' } },
    { type: 'goal', config: { event: 'contact_tag', eventValue: 'comprou', otherwise: 'continue' } },
    { type: 'add_tag', config: { tag: 'pos-meta' } }
  ] });
  const c = contact(s);
  const run = runsOf(s, id)[0];
  assert.equal(run.status, 'Waiting');
  assert.equal(s.manualActions[0].instructions, 'Ligar para Ana');
  const row = s.contacts.find(item => item.id === c);
  save(s, 'contacts', { ...row, tags: ['comprou'] }, c);
  assert.equal(run.status, 'Completed');
  assert.equal(s.manualActions[0].status, 'Skipped');
  const tags = s.contacts.find(item => item.id === c).tags;
  assert.ok(tags.includes('pos-meta') && !tags.includes('ligado'), tags.join());
});

test('Manual actions resume the run; goto repeats a step and stops at the loop guard', () => {
  const s = blank('W');
  const id = flow(s, { triggers: [{ type: 'contact_created' }], steps: [
    { type: 'manual_sms', config: { body: 'Mandar SMS' } }, { type: 'add_tag', config: { tag: 'feito' } }] });
  contact(s);
  const run = runsOf(s, id)[0];
  execute(s, { type: 'manual-action', id: s.manualActions[0].id, data: { status: 'Completed', note: 'ok' } });
  assert.equal(run.status, 'Completed');

  const loop = flow(s, { name: 'Loop', triggers: [{ type: 'contact_tag', config: { change: 'added', tag: 'loop' } }], steps: [
    { id: 'first1', type: 'math', config: { field: 'none', op: 'add', number: 1 } }, { type: 'goto', config: { target: 'first1' } }] });
  const c = contact(s, { tags: ['loop'] });
  assert.ok(c);
  const looped = runsOf(s, loop)[0];
  assert.equal(looped.status, 'Failed');
  assert.match(looped.results.at(-1), /repetições|etapas demais/);
});

test('Add to and remove from workflow move the contact between flows', () => {
  const s = blank('W');
  const nurture = flow(s, { name: 'Nutrição', triggers: [], steps: [{ type: 'wait', config: { mode: 'delay', amount: 3, unit: 'days' } }, { type: 'add_tag', config: { tag: 'nutrido' } }] });
  const main = flow(s, { name: 'Principal', triggers: [{ type: 'contact_created' }], steps: [{ type: 'add_to_workflow', config: { workflowId: nurture } }] });
  const closer = flow(s, { name: 'Fechamento', triggers: [{ type: 'contact_tag', config: { change: 'added', tag: 'cliente' } }], steps: [{ type: 'remove_from_workflow', config: { workflowId: nurture } }] });
  const c = contact(s);
  assert.equal(runsOf(s, main)[0].status, 'Completed');
  assert.equal(runsOf(s, nurture)[0].status, 'Waiting');
  save(s, 'contacts', { ...s.contacts.find(row => row.id === c), tags: ['cliente'] }, c);
  assert.equal(runsOf(s, closer)[0].status, 'Completed');
  assert.equal(runsOf(s, nurture)[0].status, 'Removed');
});

test('Native events enroll: appointments, opportunities, invoices, surveys and quizzes by tier', () => {
  const s = blank('W');
  const c = contact(s);
  const ids = Object.fromEntries(['appointment_booked', 'opportunity_status_changed', 'invoice_status', 'note_added', 'task_completed'].map(type =>
    [type, flow(s, { name: type, triggers: [{ type, config: type === 'opportunity_status_changed' ? { status: 'Won' } : type === 'invoice_status' ? { status: 'Paid' } : {} }], steps: [{ type: 'add_tag', config: { tag: type } }] })]));
  save(s, 'appointments', { title: 'Reunião', contactId: c, start: '2030-01-01T10:00:00Z', end: '2030-01-01T11:00:00Z' });
  const deal = save(s, 'opportunities', { title: 'Negócio', contactId: c, stage: s.stages[0].id, value: 10 });
  save(s, 'opportunities', { ...s.opportunities.find(row => row.id === deal), status: 'Lost' }, deal);
  assert.equal(runsOf(s, ids.opportunity_status_changed).length, 0, 'filter on Won');
  save(s, 'opportunities', { ...s.opportunities.find(row => row.id === deal), status: 'Won' }, deal);
  const invoice = save(s, 'invoices', { title: 'Fatura', contactId: c, value: 10, due: '2030-01-01', status: 'Open' });
  save(s, 'invoices', { title: 'Fatura', contactId: c, value: 10, due: '2030-01-01', status: 'Paid' }, invoice);
  execute(s, { type: 'message', data: { contactId: c, channel: 'Note', direction: 'Outbound', body: 'nota' } });
  const task = save(s, 'tasks', { title: 'Ligar', contactId: c });
  save(s, 'tasks', { title: 'Ligar', contactId: c, done: true }, task);
  for (const [type, id] of Object.entries(ids)) assert.equal(runsOf(s, id).length, 1, type);
});

test('Scheduled triggers fire once a day: birthday reminders and the tag scheduler', () => {
  const s = blank('W');
  s.profile.timezone = 'UTC';
  const birthday = save(s, 'customFields', { name: 'Aniversário', object: 'Contact', type: 'Date' });
  const at = Date.parse('2031-05-20T12:00:00Z');
  const bday = flow(s, { triggers: [{ type: 'birthday_reminder', config: { field: birthday, days: 0, time: '09:00' } }], steps: [{ type: 'add_tag', config: { tag: 'parabens' } }] });
  const weekly = flow(s, { triggers: [{ type: 'scheduler', config: { frequency: 'daily', time: '10:00', tag: 'newsletter' } }], steps: [{ type: 'add_tag', config: { tag: 'enviado' } }] });
  const one = contact(s, { custom: { [birthday]: '1990-05-20' }, tags: ['newsletter'] });
  contact(s, { custom: { [birthday]: '1990-06-01' } });
  execute(s, { type: 'workflow-tick', data: { at: new Date(at).toISOString() } });
  execute(s, { type: 'workflow-tick', data: { at: new Date(at + 60e3).toISOString() } });
  assert.equal(runsOf(s, bday).length, 1);
  assert.equal(runsOf(s, bday)[0].contactId, one);
  assert.equal(runsOf(s, weekly).length, 1);
  assert.ok(s.contacts.find(row => row.id === one).tags.includes('parabens'));
});

test('Publishing validates the flow; legacy workflows are upgraded to the new shape', () => {
  const s = blank('W');
  assert.ok(flow(s, { triggers: [], steps: [{ type: 'end' }] }), 'a flow without triggers can be published: other flows add contacts to it');
  assert.throws(() => flow(s, { triggers: [{ type: 'contact_created' }], steps: [] }), /ação/);
  assert.throws(() => flow(s, { triggers: [{ type: 'contact_created' }], steps: [{ type: 'goto', config: { target: 'nope' } }] }), /destino/);
  const legacy = upgradeWorkflow({ name: 'Antigo', trigger: 'Form submitted', formId: 'f1', actions: [{ type: 'Add tag', value: 'lead' }, { type: 'Send WhatsApp', value: 'Oi' }] });
  assert.deepEqual(legacy.triggers.map(t => [t.type, t.config.formId]), [['form_submitted', 'f1']]);
  assert.deepEqual(legacy.steps.map(step => step.type), ['add_tag', 'send_whatsapp']);
  assert.equal(legacy.trigger, undefined);
});

test('Outbound webhooks are queued and never reach private networks', async () => {
  const s = blank('W');
  flow(s, { triggers: [{ type: 'contact_created' }], steps: [{ type: 'webhook', config: { url: 'https://hooks.example.test/x', method: 'POST' } }] });
  contact(s);
  assert.equal(s.workflowOutbox.length, 1);
  assert.equal(s.workflowOutbox[0].body.contact.name, 'Ana Souza');
  assert.ok(privateAddress('10.1.2.3') && privateAddress('127.0.0.1') && privateAddress('::1') && privateAddress('169.254.169.254') && !privateAddress('8.8.8.8'));
  assert.equal(await deliverWebhook({ url: 'http://example.test' }), 'apenas https:// é aceito');
  assert.equal(await deliverWebhook({ url: 'https://internal.test' }, { resolve: async () => [{ address: '192.168.0.10' }] }), 'endereço de rede interna bloqueado');
  let called = null;
  const text = await deliverWebhook({ url: 'https://ok.test/hook', body: { a: 1 } }, { resolve: async () => [{ address: '93.184.216.34' }], fetchImpl: async (url, init) => { called = [String(url), init.body]; return { ok: true, status: 200 }; } });
  assert.equal(text, 'enviado (200)');
  assert.deepEqual(called, ['https://ok.test/hook', '{"a":1}']);
});

test('Inbound webhook: the secret is required, the contact is found or created, and internal commands are not public', async t => {
  const { server, host } = makeServer({ allowLocalAccess: true, auth: null, dbPath: ':memory:', port: 0 });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const post = async (path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const saved = await post('/api/action', { type: 'save', key: 'workflows', data: { name: 'Entrada', active: true, triggers: [{ type: 'inbound_webhook' }], steps: [{ type: 'add_tag', config: { tag: 'via-{{trigger.origem}}' } }] } });
  assert.equal(saved.status, 200, saved.body.error);
  const row = saved.body.state.workflows.find(item => item.id === saved.body.id);
  const trigger = row.triggers[0];
  assert.match(trigger.config.secret, /^[0-9a-f]{32}$/);
  assert.equal((await post(`/hooks/demo/${row.id}/${trigger.id}?key=wrong`, { email: 'x@example.test' })).status, 404);
  const ok = await post(`/hooks/demo/${row.id}/${trigger.id}?key=${trigger.config.secret}`, { email: 'Novo@Example.test', name: 'Novo Lead', origem: 'site' });
  assert.equal(ok.status, 202);
  const state = (await fetch(base + '/api/state').then(r => r.json())).state;
  const lead = state.contacts.find(item => item.email === 'novo@example.test');
  assert.ok(lead?.tags.includes('via-site'));
  for (const type of ['workflow-tick', 'workflow-hook', 'workflow-outbox-take', 'workflow-outbox-result'])
    assert.equal((await post('/api/action', { type, data: {} })).status, 400, type);
  const resaved = await post('/api/action', { type: 'save', key: 'workflows', id: row.id, data: { ...row, name: 'Entrada 2' } });
  assert.equal(resaved.body.state.workflows.find(item => item.id === row.id).triggers[0].config.secret, trigger.config.secret, 'the secret survives edits');
});

test('Filter ends the run when the condition fails; variables and step outputs feed later steps; errors can stop the flow', () => {
  const s = blank('W');
  const id = flow(s, { triggers: [{ type: 'contact_created' }], steps: [
    { type: 'filter', config: { match: 'all', conditions: [{ subject: 'tag', op: 'has', value: 'lead' }] } },
    { type: 'set_variable', config: { name: 'cupom', value: '{{upper(contact.first_name)}}10' } },
    { id: 'deal01', type: 'create_opportunity', config: { title: 'Negócio {{vars.cupom}}', value: 50 } },
    { type: 'add_note', config: { body: 'Criado {{steps.deal01.title}} de {{steps.deal01.value}}' } }
  ] });
  const blocked = contact(s, { tags: [] });
  assert.equal(runsOf(s, id).find(row => row.contactId === blocked).status, 'Completed');
  assert.ok(!s.opportunities.some(row => row.contactId === blocked), 'the filter stopped the flow');
  const passed = contact(s, { tags: ['lead'] });
  const run = runsOf(s, id).find(row => row.contactId === passed);
  assert.equal(run.vars.cupom, 'ANA10');
  assert.equal(s.opportunities.find(row => row.contactId === passed).title, 'Negócio ANA10');
  assert.ok(s.messages.some(row => row.contactId === passed && row.body === 'Criado Negócio ANA10 de 50'));

  const strict = flow(s, { name: 'Estrito', triggers: [{ type: 'contact_tag', config: { change: 'added', tag: 'estrito' } }], steps: [
    { type: 'math', config: { field: 'none', op: 'add', number: 1, stopOnError: true } }, { type: 'add_tag', config: { tag: 'nao-chega' } }] });
  const c = contact(s, { tags: ['estrito'] });
  const failed = runsOf(s, strict)[0];
  assert.equal(failed.status, 'Failed');
  assert.ok(!s.contacts.find(row => row.id === c).tags.includes('nao-chega'));
});

test('Testing a draft runs it on a copy: waits are skipped and nothing is saved', async t => {
  const { server, host } = makeServer({ allowLocalAccess: true, auth: null, dbPath: ':memory:', port: 0 });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const post = async (path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const saved = await post('/api/action', { type: 'save', key: 'contacts', data: { name: 'Dora Lima', email: 'dora@example.test', tags: ['vip'] } });
  const contactId = saved.body.id;
  const draft = { name: 'Rascunho', triggers: [], steps: [
    { type: 'wait', config: { mode: 'delay', amount: 3, unit: 'days' } },
    { type: 'if_else', config: { match: 'all', conditions: [{ subject: 'tag', op: 'has', value: 'vip' }] }, yes: [{ type: 'add_tag', config: { tag: 'testado' } }], no: [] },
    { type: 'send_sms', config: { body: 'Oi {{contact.first_name}}' } }
  ] };
  const result = await post('/api/workflow-test', { workflow: draft, contactId });
  assert.equal(result.status, 200, result.body.error);
  const out = result.body.result;
  assert.equal(out.status, 'Completed');
  assert.deepEqual(out.changes.tagsAdded, ['testado']);
  assert.deepEqual(out.changes.messages, [{ channel: 'SMS', body: 'Oi Dora' }]);
  assert.ok(out.trace.some(item => item.result === 'pulada no teste'));
  const state = (await fetch(base + '/api/state').then(r => r.json())).state;
  assert.ok(!state.contacts.find(row => row.id === contactId).tags.includes('testado'), 'nothing was saved');
  assert.equal(state.runs.length, 0);
  assert.equal((await post('/api/action', { type: 'workflow-test', data: { workflow: draft, contactId } })).status, 400, 'not a public command');
});

test('Social engagement automation: comment trigger with keyword executes Instagram DM and comment reply', () => {
  const s = blank('W');
  const id = flow(s, {
    triggers: [{ type: 'social_comment_received', config: { network: 'instagram', keyword: 'QUERO' } }],
    steps: [
      { type: 'send_instagram_dm', config: { body: 'Oi {{contact.first_name}}! Link: https://graao.app/oferta' } },
      { type: 'reply_social_comment', config: { body: 'Enviamos o link no seu Direct!' } }
    ]
  });
  const c = contact(s, { name: 'Lucas Silva', tags: [] });
  // O comentário chega como o webhook da Meta manda (routes/meta.mjs): conta, comentário e quem comentou.
  execute(s, { type: 'social-interaction-trigger', data: { kind: 'comment', network: 'instagram', body: 'Eu QUERO saber mais!', comment: 'Eu QUERO saber mais!',
    senderId: '17841400000000001', accountId: '17841400000000002', commentId: '17900000000000003', contactId: c } });
  assert.equal(runsOf(s, id).length, 1, 'social comment with keyword enrolls contact');
  assert.ok(s.messages.some(m => m.channel === 'Instagram' && m.body.includes('https://graao.app/oferta')), 'sent DM');
  const reply = s.messages.find(m => m.channel === 'Instagram' && m.publicComment);
  assert.equal(reply?.body, 'Enviamos o link no seu Direct!', 'replied to comment');
  assert.equal(reply.commentId, '17900000000000003');
  assert.ok(s.workflowOutbox.some(item => item.kind === 'meta-comment-reply' && item.commentId === '17900000000000003' && item.accountId === '17841400000000002' && item.messageId === reply.id),
    'the public reply waits in the outbox to be sent to Meta');
});

test('The public reply asks to like the comment only when chosen', () => {
  const s = blank('W');
  const liked = flow(s, { triggers: [{ type: 'social_comment_received', config: { network: 'instagram', keyword: 'QUERO' } }], steps: [{ type: 'reply_social_comment', config: { body: 'Te mandei no Direct!', like: 'yes' } }] });
  const plain = flow(s, { triggers: [{ type: 'social_comment_received', config: { network: 'instagram', keyword: 'preço' } }], steps: [{ type: 'reply_social_comment', config: { body: 'Te mandei no Direct!' } }] });
  const comment = (body, commentId) => execute(s, { type: 'social-interaction-trigger', data: { kind: 'comment', network: 'instagram', body, comment: body,
    senderId: `1784140000000${commentId}`, accountId: '17841400000000002', commentId: `1790000000000${commentId}`, mid: `1790000000000${commentId}` } });
  comment('QUERO', '2001');
  comment('preço?', '2002');
  const item = id => s.workflowOutbox.find(row => row.kind === 'meta-comment-reply' && row.runId === runsOf(s, id)[0]?.id);
  assert.equal(item(liked).like, true, 'the like goes in the queue with the reply');
  assert.equal(item(plain).like, undefined, 'no like unless chosen');
});

test('Social engagement automation: the first Direct of a run started by a comment is the private reply to it', () => {
  const s = blank('W');
  const id = flow(s, {
    triggers: [{ type: 'social_comment_received', config: { network: 'instagram' } }],
    steps: [
      { type: 'send_instagram_dm', config: { body: 'Oi! O link: https://graao.app/oferta', buttons: 'Quero' } },
      { type: 'send_instagram_dm', config: { body: 'Ainda quer o desconto?' } }
    ]
  });
  // Quem só comentou nunca escreveu no Direct: o webhook traz só o comentário.
  execute(s, { type: 'social-interaction-trigger', data: { kind: 'comment', network: 'instagram', body: 'QUERO', comment: 'QUERO',
    senderId: '17841400000000009', accountId: '17841400000000002', commentId: '17900000000000004', mid: '17900000000000004', authorName: 'Bia' } });
  const [run] = runsOf(s, id);
  const [first, second] = s.workflowOutbox.filter(item => item.kind === 'meta-message' && item.runId === run.id);
  assert.deepEqual([first.commentId, first.accountId], ['17900000000000004', '17841400000000002'], 'the first message answers the comment in private');
  assert.deepEqual(first.buttons, [], 'Meta documents the private reply with the text only');
  assert.match(run.results[0], /resposta privada ao comentário/);
  assert.equal(second.commentId, undefined, 'Meta takes one private reply per comment: the next ones wait for the person to answer');

  const dmFlow = flow(s, { triggers: [{ type: 'social_dm_received', config: { network: 'instagram' } }], steps: [{ type: 'send_instagram_dm', config: { body: 'Oi!' } }] });
  execute(s, { type: 'social-interaction-trigger', data: { kind: 'dm', network: 'instagram', body: 'Olá', senderId: '17841400000000009', accountId: '17841400000000002', mid: 'm_dm_1' } });
  const [dmRun] = runsOf(s, dmFlow);
  assert.equal(s.workflowOutbox.find(item => item.runId === dmRun.id).commentId, undefined, 'a direct message is answered in the conversation');
});

// Um comentário como o webhook da Meta entrega (routes/meta.mjs), cada um de uma pessoa diferente.
let commentSeq = 0;
const metaComment = (s, network, body, extra = {}) => {
  commentSeq++;
  return execute(s, { type: 'social-interaction-trigger', data: { kind: 'comment', network, body, comment: body, senderId: `1784140000000${1000 + commentSeq}`,
    accountId: '17841400000000002', commentId: `1790000000000${1000 + commentSeq}`, mid: `1790000000000${1000 + commentSeq}`, mediaId: '444', parentId: '', ...extra } });
};

test('Comment trigger: any of the listed words, none of the ignored ones, and only top-level comments when asked', () => {
  const s = blank('W');
  const id = flow(s, { triggers: [{ type: 'social_comment_received', config: { keyword: 'QUERO, preço', exclude: 'golpe', replies: 'root' } }], steps: [{ type: 'add_tag', config: { tag: 'lead' } }] });
  const started = (network, body, extra) => { const before = runsOf(s, id).length; metaComment(s, network, body, extra); return runsOf(s, id).length > before; };
  assert.equal(started('instagram', 'Qual o PREÇO?'), true, 'any word of the list starts it');
  assert.equal(started('instagram', 'Adorei a foto'), false);
  assert.equal(started('instagram', 'Quero, mas isso é GOLPE?'), false, 'an ignored word wins over the keyword');
  assert.equal(started('instagram', 'quero também', { parentId: '17900000000009999' }), false, 'an Instagram reply to another comment is left out');
  // No Facebook, o comentário principal chega com parent_id igual ao post; a resposta, com o id do comentário de cima.
  assert.equal(started('facebook', 'Quero!', { mediaId: '111_222', parentId: '111_222' }), true, 'a top-level Facebook comment counts');
  assert.equal(started('facebook', 'Quero!', { mediaId: '111_222', parentId: '111_333' }), false, 'a Facebook reply is left out');

  const all = flow(s, { triggers: [{ type: 'social_comment_received', config: { keyword: 'quero' } }], steps: [{ type: 'add_tag', config: { tag: 'todos' } }] });
  metaComment(s, 'instagram', 'quero também', { parentId: '17900000000009998' });
  assert.equal(runsOf(s, all).length, 1, 'without the option, replies still start the flow');
});

let dmSeq = 0;
const metaDm = (s, network, body, extra = {}) => {
  dmSeq++;
  return execute(s, { type: 'social-interaction-trigger', data: { kind: 'dm', network, body, senderId: `9100${dmSeq}`, accountId: '17841400000000002', mid: `m_dm_${dmSeq}`, ...extra } });
};

test('The DM trigger matches a whole word and ignores the same letters inside another word', () => {
  const s = blank('W');
  const id = flow(s, { triggers: [{ type: 'social_dm_received', config: { network: 'instagram', keyword: 'oi', match: 'word' } }], steps: [{ type: 'add_tag', config: { tag: 'oi' } }] });
  metaDm(s, 'instagram', 'Que boi bonito');
  assert.equal(runsOf(s, id).length, 0, '"oi" inside "boi" is not the word');
  metaDm(s, 'instagram', 'Oi!');
  assert.equal(runsOf(s, id).length, 1);
  const comment = flow(s, { triggers: [{ type: 'social_comment_received', config: { keyword: 'preço', match: 'equals', exclude: 'golpe' } }], steps: [{ type: 'add_tag', config: { tag: 'preco' } }] });
  metaComment(s, 'instagram', 'qual o preço?');
  assert.equal(runsOf(s, comment).length, 0, '"É igual a" needs the whole comment');
  metaComment(s, 'instagram', ' Preco!! ');
  assert.equal(runsOf(s, comment).length, 1, 'case, accents and the punctuation around it do not matter');
});

test('An old keyword trigger opened and saved again keeps matching by contains', () => {
  const s = blank('W');
  const dm = flow(s, { triggers: [{ type: 'social_dm_received', config: { network: 'instagram', keyword: 'oi' } }], steps: [{ type: 'add_tag', config: { tag: 'oi' } }] });
  const comment = flow(s, { triggers: [{ type: 'social_comment_received', config: { keyword: 'oi' } }], steps: [{ type: 'add_tag', config: { tag: 'oi' } }] });
  const config = id => s.workflows.find(row => row.id === id).triggers[0].config;
  assert.equal(config(dm).match, 'contains');
  assert.equal(config(comment).match, 'contains');
  // The editor opens a flow through upgradeWorkflow: a trigger saved before keeps "contains" there too.
  assert.equal(upgradeWorkflow({ triggers: [{ id: 'n0000000001', type: 'social_dm_received', config: { keyword: 'oi' } }], steps: [] }).triggers[0].config.match, 'contains');
  metaDm(s, 'instagram', 'boi');
  metaComment(s, 'instagram', 'boi');
  assert.deepEqual([runsOf(s, dm).length, runsOf(s, comment).length], [1, 1]);
});

const tagFlow = (s, trigger, tag) => flow(s, { triggers: [trigger], steps: [{ type: 'add_tag', config: { tag } }] });

test('Only the most specific keyword automation answers a DM', () => {
  const s = blank('W');
  const loose = tagFlow(s, { type: 'social_dm_received', config: { keyword: 'quero', match: 'contains' } }, 'loose');
  const strict = tagFlow(s, { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, 'strict');
  metaDm(s, 'instagram', 'quero');
  assert.deepEqual([runsOf(s, loose).length, runsOf(s, strict).length], [0, 1], '"palavra inteira" is more specific than "contém"');
  metaDm(s, 'instagram', 'queroo');
  assert.deepEqual([runsOf(s, loose).length, runsOf(s, strict).length], [1, 1], 'when only the looser one matches, it answers');
});

test('Ties go to the oldest automation, then to the id', () => {
  const s = blank('W');
  const one = tagFlow(s, { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, 'um');
  const two = tagFlow(s, { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, 'dois');
  s.workflows.find(row => row.id === one).created = '2026-11-02T00:00:00.000Z';
  s.workflows.find(row => row.id === two).created = '2026-11-01T00:00:00.000Z';
  metaDm(s, 'instagram', 'quero');
  assert.deepEqual([runsOf(s, one).length, runsOf(s, two).length], [0, 1], 'the oldest wins');

  const t = blank('W');
  const ids = [0, 1, 2].map(n => tagFlow(t, { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, `t${n}`));
  for (const id of ids) t.workflows.find(row => row.id === id).created = '2026-11-01T00:00:00.000Z';
  metaDm(t, 'instagram', 'quero');
  metaDm(t, 'instagram', 'Quero!');
  const winner = [...ids].sort()[0];
  assert.deepEqual(ids.map(id => runsOf(t, id).length), ids.map(id => id === winner ? 2 : 0), 'same instant: always the smallest id');
});

test('Automations without keywords keep running next to the winner, and the default reply runs only when no keyword matched', () => {
  const s = blank('W');
  const keyword = tagFlow(s, { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, 'quero');
  const any = tagFlow(s, { type: 'social_dm_received', config: { keyword: '' } }, 'toda-dm');
  const fallback = tagFlow(s, { type: 'social_default_reply', config: { network: 'instagram' } }, 'padrao');
  const count = () => [keyword, any, fallback].map(id => runsOf(s, id).length);
  metaDm(s, 'instagram', 'quero o link');
  assert.deepEqual(count(), [1, 1, 0]);
  metaDm(s, 'instagram', 'oi, tudo bem?');
  assert.deepEqual(count(), [1, 2, 1], 'nobody answered by keyword: the default reply does');
  metaDm(s, 'facebook', 'oi pelo Messenger');
  assert.deepEqual(count(), [1, 3, 1], 'the default reply was set to Instagram only');
  metaComment(s, 'instagram', 'oi');
  assert.deepEqual(count(), [1, 3, 1], 'comments never reach the default reply');
});

test('Only the most specific keyword automation answers a comment', () => {
  const s = blank('W');
  const loose = tagFlow(s, { type: 'social_comment_received', config: { keyword: 'quero', match: 'contains' } }, 'loose');
  const exact = tagFlow(s, { type: 'social_comment_received', config: { keyword: 'quero', match: 'equals' } }, 'exact');
  metaComment(s, 'instagram', 'QUERO!');
  assert.deepEqual([runsOf(s, loose).length, runsOf(s, exact).length], [0, 1]);
});

test('Comment trigger: the post picker lists what the Social Planner published on Instagram and Facebook, and only that post starts the flow', () => {
  const s = blank('W');
  s.socialAccounts.push({ id: 'acc-ig', provider: 'instagram', externalId: '17841400000000002', name: 'Clínica' }, { id: 'acc-fb', provider: 'facebook', externalId: '111', name: 'Página' },
    { id: 'acc-li', provider: 'linkedin', externalId: 'li-1', name: 'LinkedIn' });
  s.socialPosts.push(
    { id: 'p1', summary: 'Promoção de dezembro: comente QUERO', status: 'published', publishedAt: '2026-12-01T12:00:00.000Z',
      results: [{ accountId: 'acc-ig', ok: true, externalId: '444' }, { accountId: 'acc-fb', ok: true, externalId: '111_222' }, { accountId: 'acc-li', ok: true, externalId: 'urn:li:1' }] },
    { id: 'p2', summary: 'Rascunho', status: 'draft', results: [] },
    { id: 'p3', summary: 'Só no LinkedIn', status: 'published', results: [{ accountId: 'acc-li', ok: true, externalId: 'urn:li:2' }] },
    { id: 'p4', summary: 'Falhou no Instagram', status: 'failed', results: [{ accountId: 'acc-ig', ok: false, externalId: '', error: 'token' }] });
  const options = refSources.socialPosts(s);
  assert.deepEqual(options.map(([key]) => key), ['444,111_222'], 'only Meta posts that went out, with every network id of the post');
  assert.match(options[0][1], /^Promoção de dezembro/);

  const id = flow(s, { triggers: [{ type: 'social_comment_received', config: { post: '444,111_222' } }], steps: [{ type: 'add_tag', config: { tag: 'promo' } }] });
  metaComment(s, 'instagram', 'QUERO', { mediaId: '555' });
  assert.equal(runsOf(s, id).length, 0, 'a comment on another post is left out');
  metaComment(s, 'instagram', 'QUERO', { mediaId: '444' });
  metaComment(s, 'facebook', 'QUERO', { mediaId: '111_222', parentId: '111_222' });
  assert.equal(runsOf(s, id).length, 2, 'the same post on Instagram and on Facebook');
});

test('Social engagement automation: replying to a comment needs a comment received from Meta', () => {
  const s = blank('W');
  const id = flow(s, {
    triggers: [{ type: 'social_comment_received', config: { network: 'instagram' } }],
    steps: [{ type: 'reply_social_comment', config: { body: 'Obrigado!' } }]
  });
  const c = contact(s, { name: 'Lucas Silva', tags: [] });
  execute(s, { type: 'social-interaction-trigger', data: { kind: 'comment', network: 'instagram', comment: 'Adorei', contactId: c } });
  const [run] = runsOf(s, id);
  assert.equal(run.trace.at(-1).result, 'erro: esta ação exige um comentário recebido pela Meta');
  assert.ok(!s.messages.some(m => m.publicComment || m.body.includes('Obrigado!')), 'nothing is answered without the Meta comment');
  assert.ok(!(s.workflowOutbox || []).some(item => item.kind === 'meta-comment-reply'));
});

test('The public reply draws one of its versions, so the same text is not repeated under every comment', t => {
  const s = blank('W');
  flow(s, { triggers: [{ type: 'social_comment_received', config: { network: 'instagram' } }],
    steps: [{ type: 'reply_social_comment', config: { body: 'Enviamos no seu Direct!', variants: 'Olha o Direct 📩\n\nTe mandei o link em privado' } }] });
  const drawn = [];
  for (const roll of [0, 0.5, 0.99]) {
    t.mock.method(Math, 'random', () => roll);
    metaComment(s, 'instagram', 'QUERO');
    t.mock.restoreAll();
    drawn.push(s.workflowOutbox.filter(item => item.kind === 'meta-comment-reply').at(-1).body);
  }
  assert.deepEqual(drawn, ['Enviamos no seu Direct!', 'Olha o Direct 📩', 'Te mandei o link em privado'], 'the main text and each non-empty line are drawn evenly');
});

test('The agent node saves one path per outcome when it takes over the conversation', () => {
  const s = blank('W');
  s.agents = [{ id: 'ag1', name: 'Atendente', published: { version: 1 } }];
  assert.deepEqual(AGENT_OUTCOMES.map(([id]) => id), ['goal', 'handoff', 'end', 'book', 'timeout']);
  const spec = allActions.find(item => item.type === 'ai_agent_step');
  assert.deepEqual([spec.label, spec.icon, spec.ai, spec.group], ['Agente de IA', 'spark', true, 'IA']);
  assert.deepEqual(spec.fields.map(field => field.key), ['agentId', 'takeover', 'mode', 'channel', 'serviceId', 'goal', 'variable', 'timeoutHours']);
  assert.deepEqual(spec.fields.find(field => field.key === 'timeoutHours').when, { takeover: 'conversation' });
  const id = flow(s, { triggers: [{ type: 'customer_replied', config: {} }], steps: [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'conversation', variable: 'resposta_agente' },
    routes: [{ id: 'handoff', label: 'x', steps: [{ type: 'add_tag', config: { tag: 'equipe' } }] }, { id: 'inventado', steps: [{ type: 'add_tag', config: { tag: 'nunca' } }] }] }] });
  const step = s.workflows.find(row => row.id === id).steps[0];
  assert.deepEqual(step.routes.map(route => [route.id, route.label]), AGENT_OUTCOMES);
  assert.deepEqual(step.routes.find(route => route.id === 'handoff').steps.map(row => row.config.tag), ['equipe']);
  assert.ok(step.routes.every(route => route.id === 'handoff' || !route.steps.length), 'a path that is not an outcome is dropped');
  assert.equal(step.config.timeoutHours, 24);
  const seen = [];
  eachStep([step], (row, path) => seen.push([row.type, path.at(-1) || '']));
  assert.deepEqual(seen, [['ai_agent_step', ''], ['add_tag', 'handoff']]);
  const graph = compile([step]);
  assert.deepEqual(graph.nodes[step.id].routes.map(route => route.id), ['goal', 'handoff', 'end', 'book', 'timeout']);
  assert.equal(graph.nodes[graph.nodes[step.id].routes[1].first].type, 'add_tag');
});

test('In "once" mode the agent node has no paths', () => {
  const s = blank('W');
  s.agents = [{ id: 'ag1', name: 'Atendente', published: { version: 1 } }];
  const id = flow(s, { triggers: [{ type: 'customer_replied', config: {} }], steps: [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'once', variable: 'resposta_agente' },
    routes: AGENT_OUTCOMES.map(([route]) => ({ id: route, steps: [{ type: 'add_tag', config: { tag: route } }] })) }] });
  const step = s.workflows.find(row => row.id === id).steps[0];
  assert.equal(step.routes, undefined);
  assert.equal(compile([step]).nodes[step.id].routes, undefined);
});

test('Old agent nodes are hidden from the add menu but still in the catalog', () => {
  for (const type of ['conversation_ai', 'conversation_ai_status']) assert.equal(allActions.find(item => item.type === type)?.replacedBy, 'ai_agent_step', type);
  assert.equal(allActions.find(item => item.type === 'ai_agent_step').replacedBy, undefined);
});
