import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute, hydrateWorkspace } from '../model.mjs';
import { AGENT_OUTCOMES } from '../ui/workflow-data.js';

// Agents lost their triggers: an agent published with "Cliente respondeu" becomes an automation with the agent node.
const aiKey = { session: 's1', user: 'u1', agency: 'agency-1' };
function workspace(triggers = [{ type: 'customer-replied' }, { type: 'chat' }]) {
  const s = blank('W');
  s.agents = [{ id: 'ag3', name: 'Atendimento', published: { version: 1, at: '2026-11-29T10:00:00Z', triggers, aiKey } }];
  return s;
}
const migrated = s => s.workflows.filter(row => row.name === 'Agente Atendimento responde sozinho');

test('An agent that answered by itself gets an active automation with the same effect', () => {
  const s = hydrateWorkspace(workspace());
  const [flow] = migrated(s);
  assert.ok(flow);
  assert.deepEqual([flow.active, flow.aiKey, flow.triggers.map(row => row.type)], [true, aiKey, ['customer_replied']]);
  assert.deepEqual(flow.triggers[0].config, { channel: '', keyword: '' });
  const [gate] = flow.steps;
  assert.equal(gate.type, 'if_else');
  assert.deepEqual(gate.config.conditions.map(row => [row.key, row.op, row.value]), [['channel', 'not_equals', 'Email'], ['kind', 'not_equals', 'comment']]);
  const [node] = gate.yes;
  assert.deepEqual([node.type, node.config.agentId, node.config.takeover, node.config.mode, node.config.channel], ['ai_agent_step', 'ag3', 'conversation', 'auto', 'last']);
  assert.deepEqual(node.routes.map(route => [route.id, route.label]), AGENT_OUTCOMES);
  assert.deepEqual(node.routes.map(route => route.steps.map(step => `${step.type} ${step.config.amount || ''} ${step.config.unit || ''}`.trim())), [[], ['wait 24 hours'], [], [], []],
    'after a handoff the run waits 24 hours, as the agent kept quiet for 24 hours');
  assert.ok(s.migrations.agentNode);
  // Saved as it is, the automation keeps its shape.
  execute(s, { type: 'save', key: 'workflows', id: flow.id, data: structuredClone(flow) });
  const again = s.workflows.find(row => row.id === flow.id);
  assert.deepEqual(again.steps[0].yes[0].routes.map(route => route.id), AGENT_OUTCOMES.map(([id]) => id));
  assert.equal(again.steps[0].yes[0].id, node.id);
  assert.equal(again.steps[0].yes[0].config.timeoutHours, '', 'still with no time limit');
});

test('Two agents that answered by themselves: only the automation of the one published last is active', () => {
  const s = workspace();
  s.agents.push({ id: 'ag4', name: 'Confirmação', published: { version: 1, at: '2026-11-30T10:00:00Z', triggers: [{ type: 'customer-replied' }], aiKey } });
  hydrateWorkspace(s);
  s.workflowOutbox ??= [];
  const flows = s.workflows.filter(row => / responde sozinho$/.test(row.name));
  assert.deepEqual(flows.map(row => [row.name, row.active]).sort(), [['Agente Atendimento responde sozinho', false], ['Agente Confirmação responde sozinho', true]],
    'as before, only the agent published last answers');
  const contactId = execute(s, { type: 'save', key: 'contacts', data: { name: 'Bia Lima', phone: '+5511999990000', tags: [], custom: {} } });
  execute(s, { type: 'message', data: { contactId, channel: 'WhatsApp', direction: 'Inbound', body: 'Oi' } });
  assert.deepEqual(s.workflowOutbox.filter(item => item.kind === 'ai').map(item => item.agentId), ['ag4']);
});

test('A contact the agent was answering gets one answer to the next message', () => {
  const s = workspace();
  s.workflowOutbox = [];
  const contactId = execute(s, { type: 'save', key: 'contacts', data: { name: 'Bia Lima', phone: '+5511999990000', tags: [], custom: {} } });
  s.contacts.find(row => row.id === contactId).aiBot = { status: 'on', agentId: 'ag3', mode: 'auto', channel: 'WhatsApp', serviceId: '', workflowId: '', origin: 'agent', since: '2026-11-30T10:00:00.000Z', day: '', replies: 0 };
  hydrateWorkspace(s);
  execute(s, { type: 'message', data: { contactId, channel: 'WhatsApp', direction: 'Inbound', body: 'E sábado?' } });
  assert.equal(s.workflowOutbox.filter(item => item.kind === 'ai').length, 1);
});

test('The migrated automation never answers e-mails, even after it took the conversation on WhatsApp', () => {
  const s = hydrateWorkspace(workspace());
  s.workflowOutbox ??= [];
  const contactId = execute(s, { type: 'save', key: 'contacts', data: { name: 'Bia Lima', phone: '+5511999990000', email: 'bia@x.test', tags: [], custom: {} } });
  const ai = () => s.workflowOutbox.filter(item => item.kind === 'ai');
  execute(s, { type: 'message', data: { contactId, channel: 'WhatsApp', direction: 'Inbound', body: 'Oi' } });
  execute(s, { type: 'workflow-ai-result', data: { results: [{ runId: ai()[0].runId, stepId: ai()[0].stepId, vars: { resposta_agente: 'Olá! Como posso ajudar?' } }] } });
  assert.equal(s.runs.filter(row => row.contactId === contactId).at(-1).status, 'Waiting');
  execute(s, { type: 'message', data: { contactId, channel: 'Email', direction: 'Inbound', body: 'Segue o comprovante' } });
  assert.equal(ai().length, 1, 'e-mails are left to the team');
});

test('The migration runs once, and the automation has the same ids on every read', () => {
  const first = hydrateWorkspace(workspace());
  const other = hydrateWorkspace(workspace());
  assert.equal(migrated(first)[0].id, migrated(other)[0].id, 'a read that is not saved builds the same automation');
  assert.equal(migrated(first)[0].steps[0].yes[0].id, migrated(other)[0].steps[0].yes[0].id);
  hydrateWorkspace(first);
  assert.equal(migrated(first).length, 1);
  // Deleted by the user after the migration: it does not come back.
  first.workflows = first.workflows.filter(row => !migrated(first).includes(row));
  hydrateWorkspace(first);
  assert.equal(migrated(first).length, 0);
});

test('A workspace with no such agent is left as it was', () => {
  const s = hydrateWorkspace(workspace([{ type: 'chat' }]));
  const before = JSON.stringify(s);
  hydrateWorkspace(s);
  assert.equal(JSON.stringify(s), before, 'reading it twice changes nothing');
  assert.equal(migrated(s).length, 0);
  assert.equal(s.migrations, undefined);
});

test('A WhatsApp message reaches the agent, an e-mail or a comment does not', () => {
  const s = hydrateWorkspace(workspace());
  s.workflowOutbox ??= [];
  const contactId = execute(s, { type: 'save', key: 'contacts', data: { name: 'Bia Lima', phone: '+5511999990000', email: 'bia@x.test', tags: [], custom: {} } });
  const ai = () => s.workflowOutbox.filter(item => item.kind === 'ai');
  execute(s, { type: 'message', data: { contactId, channel: 'Email', direction: 'Inbound', body: 'Oi' } });
  assert.equal(ai().length, 0, 'e-mails are left to the team');
  execute(s, { type: 'social-interaction-trigger', data: { kind: 'comment', network: 'instagram', accountId: '17841400000000002', senderId: '9001', authorName: 'Ana', mid: '17900000000000003', commentId: '17900000000000003', mediaId: '17800000000000001', body: 'quero' } });
  assert.equal(ai().length, 0, 'a comment never reaches the agent');
  execute(s, { type: 'message', data: { contactId, channel: 'WhatsApp', direction: 'Inbound', body: 'Vocês abrem sábado?' } });
  assert.deepEqual(ai().map(item => item.agentId), ['ag3']);

  // A handoff keeps the agent away from the contact for 24 hours, as before.
  execute(s, { type: 'workflow-ai-result', data: { results: [{ runId: ai()[0].runId, stepId: ai()[0].stepId, vars: { resposta_agente: '[[TRANSFERIR]] Já chamo alguém da equipe.' } }] } });
  const run = s.runs.filter(row => row.contactId === contactId).at(-1);
  assert.deepEqual([run.status, run.vars.agente_resultado], ['Waiting', 'handoff']);
  execute(s, { type: 'message', data: { contactId, channel: 'WhatsApp', direction: 'Inbound', body: 'Alô?' } });
  assert.equal(ai().length, 1, 'no new answer while the team has the conversation');
});
