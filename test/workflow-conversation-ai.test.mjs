import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { makeServer } from '../server.mjs';
import { botDecision } from '../workflow-engine.mjs';
import { upcomingSlots } from '../scheduling-model.mjs';
import { actionSpec, triggerSpec } from '../ui/workflow-data.js';
import { editAgent } from '../agent-model.mjs';
import { agentUsage } from '../ui/agents-data.js';

// T.1, Conversation AI: the bot of Conversas (a published AI agent) answers the client, suggests, books, hands off or ends.
const save = (s, key, data, id) => execute(s, { type: 'save', key, id, data });
const flow = (s, name, trigger, steps) => save(s, 'workflows', { name, active: true, triggers: [trigger], steps });
const runsOf = (s, id) => s.runs.filter(row => row.workflowId === id);
const everyDay = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(w => [w, ['08:00', '20:00']]));
const inbound = (s, contactId, body, channel = 'WhatsApp') => execute(s, { type: 'message', data: { contactId, channel, direction: 'Inbound', body } });
const aiItem = s => s.workflowOutbox.filter(item => item.kind === 'ai').at(-1);
const answer = (s, item, reply) => execute(s, { type: 'workflow-ai-result', data: { results: [item.bot ? { runId: '', stepId: '', bot: true, contactId: item.contactId, vars: { resposta_bot: reply } } : { runId: item.runId, stepId: item.stepId, vars: { [item.variable]: reply } }] } });

function setup() {
  const s = blank();
  s.profile.timezone = 'America/Sao_Paulo';
  s.workflowOutbox ??= [];
  s.agents = [{ id: 'ag1', name: 'Atendente', published: { version: 1 } }, { id: 'ag2', name: 'Rascunho' }];
  const contactId = save(s, 'contacts', { name: 'Bia Lima', phone: '+5511999990000', email: 'bia@x.test', tags: [], custom: {} });
  return { s, contactId };
}

test('botDecision reads the markers and keeps only the text for the client', () => {
  assert.deepEqual(botDecision('Claro! Abrimos sábado.'), { action: 'reply', text: 'Claro! Abrimos sábado.', day: '', time: '' });
  assert.deepEqual(botDecision('[[TRANSFERIR]] Vou chamar alguém da equipe.'), { action: 'handoff', text: 'Vou chamar alguém da equipe.', day: '', time: '' });
  assert.deepEqual(botDecision('Combinado, até lá! [[AGENDAR 2026-12-01 09:00]]'), { action: 'book', text: 'Combinado, até lá!', day: '2026-12-01', time: '09:00' });
  assert.equal(botDecision('Obrigado, até mais! [[encerrar]]').action, 'end');
  assert.equal(botDecision('[[TRANSFERIR]]').text, '');
});

test('"Bot de IA na conversa": the agent reads the conversation and its reply goes out on the client\'s channel', () => {
  assert.deepEqual(actionSpec('conversation_ai').fields.map(field => field.key), ['agentId', 'mode', 'channel', 'serviceId', 'variable']);
  assert.deepEqual(triggerSpec('conversation_ai_event').fields.map(field => field.key), ['event', 'agentId']);
  const { s, contactId } = setup();
  const bot = flow(s, 'bot', { type: 'customer_replied', config: {} }, [{ id: 'b', type: 'conversation_ai', config: { agentId: 'ag1', mode: 'auto', channel: 'last', variable: 'resposta_bot' } }]);
  const replied = flow(s, 'respondeu', { type: 'conversation_ai_event', config: { event: 'replied' } }, [{ type: 'add_tag', config: { tag: 'bot-respondeu' } }]);
  const handoff = flow(s, 'equipe', { type: 'conversation_ai_event', config: { event: 'handoff', agentId: 'ag1' } }, [{ type: 'add_tag', config: { tag: 'falar-com-humano' } }]);

  inbound(s, contactId, 'Vocês abrem sábado?');
  const item = aiItem(s);
  assert.deepEqual([item.action, item.agentId, item.variable], ['conversation_ai', 'ag1', 'resposta_bot']);
  assert.match(item.input, /Cliente: Vocês abrem sábado\?/);
  assert.match(item.input, /\[\[TRANSFERIR\]\]/);
  assert.doesNotMatch(item.input, /AGENDAR/, 'no service, no booking');

  answer(s, item, 'Abrimos sim, das 9h às 13h. {{contact.email}}');
  const run = runsOf(s, bot)[0];
  assert.equal(run.status, 'Completed');
  assert.deepEqual([run.vars.resposta_bot, run.vars.bot_acao], ['Abrimos sim, das 9h às 13h. {{contact.email}}', 'responder']);
  const sent = s.messages.filter(row => row.contactId === contactId && row.direction === 'Outbound' && row.channel === 'WhatsApp').at(-1);
  assert.equal(sent.body, 'Abrimos sim, das 9h às 13h. { {contact.email} }', 'the agent text is sent as written, never filled as variables');
  assert.ok(s.workflowOutbox.some(row => row.kind === 'whatsapp' && row.messageId === sent.id));
  assert.equal(runsOf(s, replied).length, 1);

  inbound(s, contactId, 'Quero falar com uma pessoa.');
  answer(s, aiItem(s), '[[TRANSFERIR]] Claro, alguém da equipe já continua com você.');
  assert.ok(s.messages.some(row => row.contactId === contactId && row.channel === 'Note' && row.body === 'O bot de IA passou esta conversa para a equipe.'));
  assert.equal(runsOf(s, handoff).length, 1);
  assert.ok(s.contacts.find(row => row.id === contactId).tags.includes('falar-com-humano'));
  assert.equal(runsOf(s, bot).at(-1).vars.bot_acao, 'transferir');

  // Suggest mode: a note for the team, nothing is sent. An unpublished agent stops the step.
  const suggest = flow(s, 'sugere', { type: 'contact_tag', config: { change: 'added', tag: 'sugerir' } }, [{ type: 'conversation_ai', config: { agentId: 'ag1', mode: 'suggest', channel: 'Email', variable: 'sugestao' } }]);
  save(s, 'contacts', { ...s.contacts.find(row => row.id === contactId), tags: ['sugerir'] }, contactId);
  const before = s.messages.filter(row => row.direction === 'Outbound' && row.channel !== 'Note').length;
  answer(s, aiItem(s), 'Podemos enviar o orçamento hoje.');
  assert.ok(s.messages.some(row => row.channel === 'Note' && row.body === 'Sugestão do bot de IA (Email): Podemos enviar o orçamento hoje.'));
  assert.equal(s.messages.filter(row => row.direction === 'Outbound' && row.channel !== 'Note').length, before);
  assert.equal(runsOf(s, suggest)[0].status, 'Completed');
  const draft = flow(s, 'rascunho', { type: 'contact_tag', config: { change: 'added', tag: 'rascunho' } }, [{ type: 'conversation_ai', config: { agentId: 'ag2', variable: 'x' } }]);
  save(s, 'contacts', { ...s.contacts.find(row => row.id === contactId), tags: ['sugerir', 'rascunho'] }, contactId);
  assert.match(runsOf(s, draft)[0].results.join(' '), /não está publicado/);
});

test('The bot switched on in the conversation answers each new message until it hands off, with a daily limit', () => {
  const { s, contactId } = setup();
  const on = flow(s, 'liga', { type: 'contact_tag', config: { change: 'added', tag: 'bot' } }, [{ type: 'conversation_ai_status', config: { state: 'on', agentId: 'ag1', mode: 'auto', channel: 'WhatsApp' } }]);
  const ended = flow(s, 'fim', { type: 'conversation_ai_event', config: { event: 'ended' } }, [{ type: 'add_tag', config: { tag: 'atendido' } }]);
  save(s, 'contacts', { ...s.contacts.find(row => row.id === contactId), tags: ['bot'] }, contactId);
  assert.match(runsOf(s, on)[0].results.join(' '), /bot ligado com Atendente/);
  const contact = () => s.contacts.find(row => row.id === contactId);
  assert.deepEqual([contact().aiBot.status, contact().aiBot.workflowId], ['on', on]);

  inbound(s, contactId, 'Olá, qual o preço?', 'Email');
  assert.equal(s.workflowOutbox.filter(item => item.bot).length, 0, 'other channels are left to the team');
  inbound(s, contactId, 'Olá, qual o preço?');
  inbound(s, contactId, 'Alô?');
  const queued = s.workflowOutbox.filter(item => item.bot);
  assert.equal(queued.length, 1, 'one pending answer per contact');
  assert.deepEqual([queued[0].workflowId, queued[0].contactId, queued[0].agentId], [on, contactId, 'ag1']);
  s.workflowOutbox = s.workflowOutbox.filter(item => !item.bot);
  answer(s, queued[0], 'A consulta custa R$ 150.');
  assert.equal(s.messages.filter(row => row.contactId === contactId && row.direction === 'Outbound' && row.channel === 'WhatsApp').at(-1).body, 'A consulta custa R$ 150.');

  inbound(s, contactId, 'Obrigada, tchau!');
  const last = s.workflowOutbox.filter(item => item.bot).at(-1);
  s.workflowOutbox = s.workflowOutbox.filter(item => !item.bot);
  answer(s, last, 'Imagina, até mais! [[ENCERRAR]]');
  assert.equal(contact().aiBot, undefined, 'ending turns the bot off');
  assert.ok(contact().tags.includes('atendido'));
  inbound(s, contactId, 'Mais uma coisa');
  assert.equal(s.workflowOutbox.filter(item => item.bot).length, 0);

  // A provider error leaves a note; the daily limit stops the bot.
  save(s, 'contacts', { ...contact(), tags: [] }, contactId);
  save(s, 'contacts', { ...contact(), tags: ['bot'] }, contactId);
  inbound(s, contactId, 'Oi de novo');
  const failing = s.workflowOutbox.filter(item => item.bot).at(-1);
  s.workflowOutbox = s.workflowOutbox.filter(item => !item.bot);
  execute(s, { type: 'workflow-ai-result', data: { results: [{ runId: '', stepId: '', bot: true, contactId, error: 'limite mensal de IA da subconta atingido' }] } });
  assert.ok(s.messages.some(row => row.channel === 'Note' && row.body === 'O bot de IA não respondeu: limite mensal de IA da subconta atingido'));
  assert.ok(failing);
  contact().aiBot.replies = 30;
  inbound(s, contactId, 'Oi?');
  assert.equal(s.workflowOutbox.filter(item => item.bot).length, 0, '30 answers a day at most');

  const off = flow(s, 'desliga', { type: 'contact_tag', config: { change: 'added', tag: 'humano' } }, [{ type: 'conversation_ai_status', config: { state: 'off' } }]);
  save(s, 'contacts', { ...contact(), tags: ['bot', 'humano'] }, contactId);
  assert.match(runsOf(s, off)[0].results.join(' '), /bot desligado/);
  assert.equal(contact().aiBot, undefined);
});

test('A published agent no longer answers by itself; a contact that already had it keeps it until the conversation ends', () => {
  const { s, contactId } = setup();
  s.agents.push({ id: 'ag3', name: 'Atendimento', published: { version: 1, at: '2026-11-29T10:00:00Z', triggers: [{ type: 'customer-replied' }, { type: 'chat' }] } });
  const contact = () => s.contacts.find(row => row.id === contactId);
  const queued = () => s.workflowOutbox.filter(item => item.bot);
  const take = () => { const item = queued().at(-1); s.workflowOutbox = s.workflowOutbox.filter(row => !row.bot); return item; };

  inbound(s, contactId, 'Oi, vocês abrem sábado?');
  assert.equal(queued().length, 0, 'an agent acts only when an automation calls it, even with the old trigger saved');
  assert.equal(contact().aiBot, undefined);

  // A contact the agent was already answering before this change keeps it, on the channel the message came in.
  contact().aiBot = { status: 'on', agentId: 'ag3', mode: 'auto', channel: 'WhatsApp', serviceId: '', workflowId: '', origin: 'agent', since: '2026-11-30T10:00:00.000Z', day: '', replies: 0 };
  inbound(s, contactId, 'Oi', 'Email');
  assert.equal(queued().length, 0, 'e-mails are left to the team');
  inbound(s, contactId, 'E domingo?', 'Instagram');
  const item = take();
  assert.deepEqual([item.agentId, item.workflowId, item.contactId, contact().aiBot.channel], ['ag3', '', contactId, 'Instagram']);
  answer(s, item, 'Domingo não abrimos. [[ENCERRAR]]');
  assert.equal(contact().aiBot, undefined, 'ending the conversation turns it off for good');
  inbound(s, contactId, 'Ok, obrigada');
  assert.equal(queued().length, 0);

  // A person of the team answering in Conversas also takes over for good.
  contact().aiBot = { status: 'on', agentId: 'ag3', mode: 'auto', channel: 'WhatsApp', serviceId: '', workflowId: '', origin: 'agent', since: '2026-11-30T10:00:00.000Z', day: '', replies: 0 };
  execute(s, { type: 'message', data: { contactId, channel: 'WhatsApp', direction: 'Outbound', body: 'Oi, aqui é a Ana.' } });
  assert.equal(contact().aiBot, undefined);
  inbound(s, contactId, 'Oi Ana!');
  assert.equal(queued().length, 0, 'the agent does not come back');
});

test('A comment does not reach the agent a contact already had; a direct message does', () => {
  const { s } = setup();
  s.agents.push({ id: 'ag3', name: 'Atendimento', published: { version: 1, at: '2026-11-29T10:00:00Z' } });
  const meta = data => execute(s, { type: 'social-interaction-trigger', data: { network: 'instagram', accountId: '17841400000000002', senderId: '9001', authorName: 'Ana', ...data } });
  const queued = () => s.workflowOutbox.filter(item => item.bot);
  const { contactId } = meta({ kind: 'dm', mid: 'm_0', body: 'Olá' });
  assert.equal(queued().length, 0);
  s.contacts.find(row => row.id === contactId).aiBot = { status: 'on', agentId: 'ag3', mode: 'auto', channel: 'Instagram', serviceId: '', workflowId: '', origin: 'agent', since: '2026-11-30T10:00:00.000Z', day: '', replies: 0 };
  meta({ kind: 'comment', mid: '17900000000000003', commentId: '17900000000000003', mediaId: '17800000000000001', body: 'quero' });
  assert.equal(queued().length, 0, 'a comment is public: the agent does not answer it in the Direct');
  meta({ kind: 'dm', mid: 'm_1', body: 'Oi, quero saber o preço' });
  assert.deepEqual(queued().map(item => item.agentId), ['ag3']);
});

test('A bot switched on by another automation stays quiet when a keyword automation takes the DM', () => {
  const { s } = setup();
  const meta = (mid, body) => execute(s, { type: 'social-interaction-trigger', data: { kind: 'dm', network: 'instagram', accountId: '17841400000000002', senderId: '9001', authorName: 'Ana', mid, body } });
  const { contactId } = meta('m_0', 'Olá');
  const keyword = flow(s, 'Link', { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, [{ type: 'add_tag', config: { tag: 'link' } }]);
  const contact = s.contacts.find(row => row.id === contactId);
  contact.aiBot = { status: 'on', agentId: 'ag1', mode: 'auto', channel: 'last', serviceId: '', workflowId: 'outro-fluxo', since: '2026-12-01T10:00:00.000Z', day: '', replies: 0 };
  const queued = () => s.workflowOutbox.filter(item => item.bot);

  meta('m_1', 'quero o link');
  assert.equal(runsOf(s, keyword).length, 1);
  assert.equal(queued().length, 0, 'the keyword automation answers this one; the bot stays quiet');
  meta('m_2', 'e o horário?');
  assert.equal(queued().length, 1, 'a message no automation takes still goes to the bot');

  s.workflowOutbox = [];
  contact.aiBot.workflowId = keyword;
  meta('m_3', 'quero mais');
  assert.equal(queued().length, 1, 'unless the automation that took the DM is the one that owns the bot');
});

test('"Cliente respondeu" knows whether the message was a comment or a direct message', () => {
  const { s } = setup();
  const seen = flow(s, 'Só DM', { type: 'customer_replied', config: {} }, [{ type: 'if_else', config: { match: 'all', conditions: [{ subject: 'trigger', key: 'kind', op: 'equals', value: 'dm' }] }, yes: [{ type: 'add_tag', config: { tag: 'veio-por-dm' } }], no: [{ type: 'add_tag', config: { tag: 'veio-por-comentario' } }] }]);
  const meta = data => execute(s, { type: 'social-interaction-trigger', data: { network: 'instagram', accountId: '17841400000000002', senderId: '9001', authorName: 'Ana', ...data } });
  const { contactId } = meta({ kind: 'comment', mid: '17900000000000003', commentId: '17900000000000003', mediaId: '17800000000000001', body: 'quero' });
  meta({ kind: 'dm', mid: 'm_1', body: 'Oi' });
  assert.equal(runsOf(s, seen).length, 2);
  assert.deepEqual(s.contacts.find(row => row.id === contactId).tags.filter(tag => tag.startsWith('veio-')).sort(), ['veio-por-comentario', 'veio-por-dm']);
});

test('Publishing keeps the key of who published; an agent published before can be published again with no changes', () => {
  const s = blank();
  const agent = editAgent(s, 'create', { template: 'support' });
  const key = { session: 'u1', user: 'u1', agency: 'agency-u1' };
  editAgent(s, 'publish', { id: agent.id, revision: agent.revision, model: 'm', aiKey: key });
  assert.deepEqual([agent.published.keyed, agent.published.aiKey, agent.version], [true, key, 1]);
  editAgent(s, 'publish', { id: agent.id, revision: agent.revision, model: 'm', aiKey: { session: 'outro' } });
  assert.equal(agent.version, 1, 'nothing changed: same version, same key');
});

test('agentUsage lists the automations that use the agent, in any branch, by name', () => {
  const { s } = setup();
  s.agents.push({ id: 'ag9', name: 'Outro', published: { version: 1 } });
  const tag = { type: 'contact_tag', config: { change: 'added', tag: 'x' } };
  const zeta = flow(s, 'Zeta', tag, [{ type: 'if_else', config: { match: 'all', conditions: [{ subject: 'tag', op: 'has', key: '', value: 'vip' }] },
    yes: [{ type: 'conversation_ai', config: { agentId: 'ag1', mode: 'auto', channel: 'last', variable: 'resposta' } }], no: [] }]);
  flow(s, 'Alfa', tag, [{ type: 'conversation_ai_status', config: { state: 'on', agentId: 'ag9' } }]);
  const beta = flow(s, 'Beta', tag, [{ type: 'conversation_ai_status', config: { state: 'on', agentId: 'ag1' } }]);
  s.workflows.find(row => row.id === beta).active = false;
  assert.deepEqual(agentUsage(s, 'ag1'), [{ id: beta, name: 'Beta', active: false }, { id: zeta, name: 'Zeta', active: true }]);
  assert.deepEqual(agentUsage(s, 'nenhum'), []);
});

test('With a service, the bot offers free times and books the one the client chose', () => {
  const { s, contactId } = setup();
  execute(s, { type: 'scheduling-settings', data: { enabled: true, step: 60, leadMinutes: 0, horizonDays: 30, staff: [{ name: 'Ana' }], hours: everyDay, origin: 'https://app.graao.test' } });
  const service = save(s, 'services', { name: 'Avaliação', duration: 60, price: 0, staffIds: [s.scheduling.staff[0].id] });
  const slots = upcomingSlots(s, service, { count: 8 });
  assert.equal(slots.length, 8);
  assert.ok(new Set(slots.map(slot => slot.day)).size >= 3, 'three times a day at most, over several days');
  const bot = flow(s, 'agenda', { type: 'customer_replied', config: {} }, [{ type: 'conversation_ai', config: { agentId: 'ag1', mode: 'auto', channel: 'last', serviceId: service, variable: 'resposta_bot' } }]);
  const booked = flow(s, 'marcou', { type: 'conversation_ai_event', config: { event: 'booked' } }, [{ type: 'add_tag', config: { tag: 'agendado-pelo-bot' } }]);
  inbound(s, contactId, 'Quero marcar uma avaliação');
  const item = aiItem(s);
  assert.match(item.input, /Horários livres para Avaliação/);
  assert.ok(item.input.includes(`${slots[1].day} ${slots[1].time}`));
  answer(s, item, `Perfeito, ficou marcado! [[AGENDAR ${slots[1].day} ${slots[1].time}]]`);
  const appointment = s.appointments.find(row => row.contactId === contactId);
  assert.equal(appointment.start, slots[1].start);
  assert.equal(runsOf(s, booked).length, 1);
  assert.equal(runsOf(s, bot)[0].vars.bot_acao, 'agendar');

  inbound(s, contactId, 'E o mesmo horário para minha irmã?');
  answer(s, aiItem(s), `Vou ver! [[AGENDAR ${slots[1].day} ${slots[1].time}]]`);
  assert.equal(s.appointments.filter(row => row.contactId === contactId).length, 1, 'a taken time is not booked twice');
  assert.match(runsOf(s, bot).at(-1).results.join(' '), /não marcou: o horário escolhido não está mais livre/);
});

// "Agente de IA": a node of the workflow. Each outcome path adds a tag, so the test sees which one the run followed.
const OUTCOME_TAGS = { goal: 'objetivo', handoff: 'equipe', end: 'encerrou', book: 'agendou', timeout: 'sem-resposta' };
const agentFlow = (s, config = {}) => flow(s, 'assume', { type: 'customer_replied', config: {} }, [
  { type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'conversation', variable: 'resposta_agente', ...config },
    routes: Object.entries(OUTCOME_TAGS).map(([id, tag]) => ({ id, steps: [{ type: 'add_tag', config: { tag } }] })) },
  { type: 'add_tag', config: { tag: 'depois' } }]);
const botItem = s => s.workflowOutbox.filter(item => item.bot).at(-1);
const lastSent = (s, contactId, channel = 'WhatsApp') => s.messages.filter(row => row.contactId === contactId && row.direction === 'Outbound' && row.channel === channel).at(-1)?.body;
const tagsOf = (s, contactId) => s.contacts.find(row => row.id === contactId).tags;

test('Once: the agent answers the last message and the flow goes on', () => {
  const { s, contactId } = setup();
  const id = flow(s, 'uma vez', { type: 'customer_replied', config: {} }, [
    { type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'once', goal: 'Saber o bairro de {{contact.first_name}}.', variable: 'resposta_agente' } },
    { type: 'add_tag', config: { tag: 'depois' } }]);
  inbound(s, contactId, 'Vocês entregam?');
  const item = aiItem(s);
  assert.deepEqual([item.action, item.agentId, item.variable], ['ai_agent_step', 'ag1', 'resposta_agente']);
  assert.match(item.input, /- Objetivo desta etapa: Saber o bairro de Bia\. Quando ele estiver cumprido, escreva \[\[OBJETIVO\]\] junto da sua mensagem\./);
  assert.match(item.input, /Cliente: Vocês entregam\?/);
  answer(s, item, 'Entregamos sim! Qual o seu bairro?');
  const run = runsOf(s, id)[0];
  assert.equal(run.status, 'Completed');
  assert.deepEqual([run.vars.resposta_agente, run.vars.bot_acao], ['Entregamos sim! Qual o seu bairro?', 'responder']);
  assert.equal(lastSent(s, contactId), 'Entregamos sim! Qual o seu bairro?');
  assert.ok(tagsOf(s, contactId).includes('depois'));
  assert.equal(s.contacts.find(row => row.id === contactId).aiBot, undefined, 'answering once leaves no bot behind');
});

test('Conversation: the flow waits and follows the goal path when the agent writes [[OBJETIVO]]', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s, { goal: 'Descobrir o orçamento.' });
  const step = s.workflows.find(row => row.id === id).steps[0].id;
  const run = () => runsOf(s, id)[0], contact = () => s.contacts.find(row => row.id === contactId);
  inbound(s, contactId, 'Quero um orçamento');
  answer(s, aiItem(s), 'Claro! Para quantas pessoas?');
  assert.equal(lastSent(s, contactId), 'Claro! Para quantas pessoas?');
  assert.equal(run().status, 'Waiting');
  assert.deepEqual(run().waitFor, { type: 'agent', step });
  assert.ok(Math.abs(Date.parse(run().wakeAt) - (Date.now() + 24 * 3600e3)) < 60e3, '24 hours by default');
  assert.deepEqual([contact().aiBot.runId, contact().aiBot.stepId, contact().aiBot.workflowId], [run().id, step, id]);

  inbound(s, contactId, 'Para 30 pessoas, até R$ 5 mil');
  const item = botItem(s);
  assert.equal(item.agentId, 'ag1');
  assert.match(item.input, /Objetivo desta etapa: Descobrir o orçamento\./);
  answer(s, item, 'Perfeito, já anotei! [[OBJETIVO]]');
  assert.equal(lastSent(s, contactId), 'Perfeito, já anotei!');
  assert.equal(run().status, 'Completed');
  assert.deepEqual([run().vars.agente_resultado, run().vars.bot_acao, run().vars.resposta_agente], ['goal', 'objetivo', 'Perfeito, já anotei!']);
  assert.deepEqual(tagsOf(s, contactId), ['objetivo', 'depois']);
  assert.equal(contact().aiBot, undefined);
});

test('Conversation: [[TRANSFERIR]] follows the handoff path, and so does a reply from the team', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s);
  inbound(s, contactId, 'Quero falar com uma pessoa');
  answer(s, aiItem(s), '[[TRANSFERIR]] Claro, alguém da equipe já continua.');
  assert.equal(runsOf(s, id)[0].status, 'Completed');
  assert.equal(runsOf(s, id)[0].vars.agente_resultado, 'handoff');
  assert.deepEqual(tagsOf(s, contactId), ['equipe', 'depois']);
  assert.ok(s.messages.some(row => row.contactId === contactId && row.body === 'O bot de IA passou esta conversa para a equipe.'));

  const other = save(s, 'contacts', { name: 'Caio', phone: '+5511988880000', tags: [], custom: {} });
  inbound(s, other, 'Oi');
  answer(s, aiItem(s), 'Olá, Caio! Em que posso ajudar?');
  const waiting = runsOf(s, id).find(row => row.contactId === other);
  assert.equal(waiting.status, 'Waiting', 'the agent\'s own reply does not end the wait');
  execute(s, { type: 'message', data: { contactId: other, channel: 'WhatsApp', direction: 'Outbound', body: 'Oi, aqui é a Ana.' } });
  assert.deepEqual([waiting.status, waiting.vars.agente_resultado], ['Completed', 'handoff']);
  assert.deepEqual(tagsOf(s, other), ['equipe', 'depois']);
  assert.equal(s.contacts.find(row => row.id === other).aiBot, undefined);
});

test('Conversation: [[ENCERRAR]] follows the end path; a booked time follows the book path', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s);
  inbound(s, contactId, 'Era só isso, obrigada!');
  answer(s, aiItem(s), 'Imagina, até mais! [[ENCERRAR]]');
  assert.equal(runsOf(s, id)[0].vars.agente_resultado, 'end');
  assert.deepEqual(tagsOf(s, contactId), ['encerrou', 'depois']);

  execute(s, { type: 'scheduling-settings', data: { enabled: true, step: 60, leadMinutes: 0, horizonDays: 30, staff: [{ name: 'Ana' }], hours: everyDay, origin: 'https://app.graao.test' } });
  const service = save(s, 'services', { name: 'Avaliação', duration: 60, price: 0, staffIds: [s.scheduling.staff[0].id] });
  const slot = upcomingSlots(s, service, { count: 3 })[1];
  const booking = agentFlow(s, { serviceId: service });
  s.workflows.find(row => row.id === id).active = false;
  const other = save(s, 'contacts', { name: 'Caio', phone: '+5511988880000', tags: [], custom: {} });
  inbound(s, other, 'Quero marcar uma avaliação');
  answer(s, aiItem(s), 'Tenho estes horários. Qual prefere?');
  const run = runsOf(s, booking)[0];
  assert.equal(run.status, 'Waiting');
  inbound(s, other, `Pode ser ${slot.day} ${slot.time}`);
  answer(s, botItem(s), `Fechado, está marcado! [[AGENDAR ${slot.day} ${slot.time}]]`);
  assert.equal(s.appointments.find(row => row.contactId === other)?.start, slot.start);
  assert.deepEqual([run.status, run.vars.agente_resultado], ['Completed', 'book']);
  assert.deepEqual(tagsOf(s, other), ['agendou', 'depois']);
});

test('Conversation: silence past the limit follows the timeout path, and every client message renews the limit', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s, { timeoutHours: 2 });
  const run = () => runsOf(s, id)[0], hours = n => new Date(Date.now() + n * 3600e3).toISOString();
  inbound(s, contactId, 'Oi');
  answer(s, aiItem(s), 'Olá! Como posso ajudar?');
  assert.ok(Math.abs(Date.parse(run().wakeAt) - Date.parse(hours(2))) < 60e3);
  execute(s, { type: 'workflow-tick', data: { at: hours(1) } });
  assert.equal(run().status, 'Waiting');
  run().wakeAt = hours(0.1);
  inbound(s, contactId, 'Ainda está aí?');
  assert.ok(Date.parse(run().wakeAt) > Date.parse(hours(1.9)), 'a message from the client renews the limit');
  execute(s, { type: 'workflow-tick', data: { at: hours(1) } });
  assert.equal(run().status, 'Waiting');
  execute(s, { type: 'workflow-tick', data: { at: hours(3) } });
  assert.deepEqual([run().status, run().vars.agente_resultado], ['Completed', 'timeout']);
  assert.deepEqual(tagsOf(s, contactId), ['sem-resposta', 'depois']);
  assert.equal(s.contacts.find(row => row.id === contactId).aiBot, undefined);
  answer(s, botItem(s), 'Estou sim!');
  assert.notEqual(lastSent(s, contactId), 'Estou sim!', 'a late answer after the limit is not sent');

  // Without a limit the flow waits for as long as the conversation lasts.
  const other = save(s, 'contacts', { name: 'Caio', phone: '+5511988880000', tags: [], custom: {} });
  s.workflows.find(row => row.id === id).active = false;
  const open = agentFlow(s, { timeoutHours: '' });
  assert.equal(s.workflows.find(row => row.id === open).steps[0].config.timeoutHours, '', 'an empty limit is saved as no limit');
  inbound(s, other, 'Oi');
  answer(s, aiItem(s), 'Olá!');
  assert.deepEqual([runsOf(s, open)[0].status, runsOf(s, open)[0].wakeAt], ['Waiting', '']);
});

test('Switching the bot off ends the wait without following any path', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s);
  const off = flow(s, 'desliga', { type: 'contact_tag', config: { change: 'added', tag: 'humano' } }, [{ type: 'conversation_ai_status', config: { state: 'off' } }]);
  inbound(s, contactId, 'Oi');
  answer(s, aiItem(s), 'Olá! Como posso ajudar?');
  save(s, 'contacts', { ...s.contacts.find(row => row.id === contactId), tags: ['humano'] }, contactId);
  assert.match(runsOf(s, off)[0].results.join(' '), /bot desligado/);
  const run = runsOf(s, id)[0];
  assert.equal(run.status, 'Canceled');
  assert.match(run.results.at(-1), /Agente desligado/);
  assert.deepEqual(tagsOf(s, contactId), ['humano'], 'no outcome path and nothing after the node');
  assert.equal(s.contacts.find(row => row.id === contactId).aiBot, undefined);

  // "Remover de um fluxo" also takes the agent out of the conversation.
  const other = save(s, 'contacts', { name: 'Caio', phone: '+5511988880000', tags: [], custom: {} });
  const remove = flow(s, 'tira', { type: 'contact_tag', config: { change: 'added', tag: 'sair' } }, [{ type: 'remove_from_workflow', config: { workflowId: id } }]);
  inbound(s, other, 'Oi');
  answer(s, aiItem(s), 'Olá, Caio!');
  save(s, 'contacts', { ...s.contacts.find(row => row.id === other), tags: ['sair'] }, other);
  assert.equal(runsOf(s, remove).length, 1);
  assert.equal(runsOf(s, id).find(row => row.contactId === other).status, 'Removed');
  assert.equal(s.contacts.find(row => row.id === other).aiBot, undefined);
});

test('A keyword automation that takes the DM keeps the agent quiet and waiting', () => {
  const { s } = setup();
  const meta = (mid, body) => execute(s, { type: 'social-interaction-trigger', data: { kind: 'dm', network: 'instagram', accountId: '17841400000000002', senderId: '9001', authorName: 'Ana', mid, body } });
  const agent = flow(s, 'X', { type: 'customer_replied', config: {} }, [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'conversation', variable: 'resposta_agente' } }]);
  meta('m_0', 'Olá');
  answer(s, aiItem(s), 'Oi! Em que posso ajudar?');
  assert.equal(runsOf(s, agent)[0].status, 'Waiting');
  const keyword = flow(s, 'Y', { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, [{ type: 'add_tag', config: { tag: 'link' } }]);
  meta('m_1', 'quero o link');
  assert.equal(runsOf(s, keyword).length, 1);
  assert.equal(s.workflowOutbox.filter(item => item.bot).length, 0, 'the keyword automation answers this one');
  assert.equal(runsOf(s, agent)[0].status, 'Waiting', 'the agent keeps the conversation');
  meta('m_2', 'e o horário?');
  assert.equal(s.workflowOutbox.filter(item => item.bot).length, 1);
});

const dm = (s, mid, body) => execute(s, { type: 'social-interaction-trigger', data: { kind: 'dm', network: 'instagram', accountId: '17841400000000002', senderId: '9001', authorName: 'Ana', mid, body } });
const aiCount = s => s.workflowOutbox.filter(item => item.kind === 'ai').length;

test('After the team writes or the agent hands off, the agent stays out of the conversation for 24 hours', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s);
  const contact = () => s.contacts.find(row => row.id === contactId);
  // The team writes first, and the client answers.
  execute(s, { type: 'message', data: { contactId, channel: 'WhatsApp', direction: 'Outbound', body: 'Olá Bia, sua proposta ficou pronta.' } });
  inbound(s, contactId, 'Oba, pode mandar?');
  assert.equal(aiCount(s), 0, 'the agent does not step into a conversation the team is having');
  assert.deepEqual([runsOf(s, id)[0].status, runsOf(s, id)[0].vars.agente_resultado], ['Completed', 'handoff']);
  assert.deepEqual(tagsOf(s, contactId), ['equipe', 'depois']);
  // Once the pause is over (a pause saved before this change counts the same way), the agent answers again.
  contact().aiBotPause = { until: new Date(Date.now() - 1000).toISOString() };
  inbound(s, contactId, 'Oi de novo');
  assert.equal(aiCount(s), 1);
  // Its own handoff keeps it away too.
  answer(s, aiItem(s), '[[TRANSFERIR]] Já chamo alguém da equipe.');
  assert.equal(runsOf(s, id).at(-1).vars.agente_resultado, 'handoff');
  inbound(s, contactId, 'Alô?');
  assert.equal(aiCount(s), 1, 'no new answer while the team has the conversation');
});

test('An agent node does not answer a DM that a keyword automation took', () => {
  const { s } = setup();
  const keyword = flow(s, 'Link', { type: 'social_dm_received', config: { keyword: 'quero', match: 'word' } }, [{ type: 'add_tag', config: { tag: 'link' } }]);
  const once = flow(s, 'Uma vez', { type: 'customer_replied', config: {} }, [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'once', variable: 'resposta_agente' } }]);
  dm(s, 'm_1', 'quero o link');
  assert.equal(runsOf(s, keyword).length, 1);
  assert.equal(aiCount(s), 0, 'one answer: the keyword automation\'s');
  assert.match(runsOf(s, once)[0].results.join(' '), /outra automação/);
  dm(s, 'm_2', 'e o horário?');
  assert.equal(aiCount(s), 1, 'a DM no automation took goes to the agent');
});

test('"Cliente respondeu" with a comment does not reach the agent node; a comment trigger does', () => {
  const { s } = setup();
  const meta = data => execute(s, { type: 'social-interaction-trigger', data: { network: 'instagram', accountId: '17841400000000002', senderId: '9001', authorName: 'Ana', ...data } });
  const replied = flow(s, 'Cliente', { type: 'customer_replied', config: {} }, [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'once', variable: 'resposta_agente' } }]);
  meta({ kind: 'comment', mid: '17900000000000003', commentId: '17900000000000003', mediaId: '17800000000000001', body: 'lindo!' });
  assert.equal(aiCount(s), 0, 'a comment is public: the agent answers messages');
  assert.match(runsOf(s, replied)[0].results.join(' '), /comentário/);
  save(s, 'workflows', { ...structuredClone(s.workflows.find(row => row.id === replied)), active: false }, replied);
  const commented = flow(s, 'Comentário', { type: 'social_comment_received', config: { network: 'instagram', keyword: 'quero' } }, [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'once', variable: 'resposta_agente' } }]);
  meta({ kind: 'comment', mid: '17900000000000004', commentId: '17900000000000004', mediaId: '17800000000000001', body: 'quero' });
  assert.equal(aiItem(s)?.workflowId, commented, 'an automation that starts with the comment can call the agent');
});

test('"Resposta padrão" waits while an agent has the conversation, and the agent does not answer over it', () => {
  const { s } = setup();
  const fallback = flow(s, 'Padrão', { type: 'social_default_reply', config: {} }, [{ type: 'add_tag', config: { tag: 'padrao' } }]);
  const agent = flow(s, 'Agente', { type: 'customer_replied', config: {} }, [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'conversation', variable: 'resposta_agente' } }]);
  dm(s, 'm_1', 'Olá');
  assert.equal(runsOf(s, fallback).length, 1, 'the first DM is the default reply\'s');
  assert.equal(aiCount(s), 0, 'one answer: the agent takes the conversation and waits for the next message');
  assert.equal(runsOf(s, agent)[0].status, 'Waiting');
  dm(s, 'm_2', 'qual o preço?');
  assert.equal(runsOf(s, fallback).length, 1, 'while the agent has the conversation, the default reply does not fire');
  assert.equal(s.workflowOutbox.filter(item => item.bot).length, 1);
});

test('A second agent automation does not answer a message the agent in the conversation answers', () => {
  const { s, contactId } = setup();
  const first = agentFlow(s);
  inbound(s, contactId, 'Oi');
  answer(s, aiItem(s), 'Olá! Como posso ajudar?');
  const second = flow(s, 'Outro', { type: 'customer_replied', config: {} }, [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'once', variable: 'resposta_agente' } }]);
  s.workflowOutbox = [];
  inbound(s, contactId, 'Quanto custa?');
  assert.equal(aiCount(s), 1, 'one answer, from the agent that has the conversation');
  assert.equal(s.workflowOutbox[0].bot, true);
  assert.equal(runsOf(s, first)[0].status, 'Waiting');
  assert.match(runsOf(s, second)[0].results.join(' '), /outra automação/);
});

test('Turning the automation off or deleting it takes its agent out of the conversation', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s);
  inbound(s, contactId, 'Oi');
  answer(s, aiItem(s), 'Olá! Como posso ajudar?');
  save(s, 'workflows', { ...structuredClone(s.workflows.find(row => row.id === id)), active: false }, id);
  s.workflowOutbox = [];
  inbound(s, contactId, 'Ainda tem horário?');
  assert.equal(aiCount(s), 0);
  assert.equal(runsOf(s, id)[0].status, 'Canceled');
  assert.equal(s.contacts.find(row => row.id === contactId).aiBot, undefined);

  const other = save(s, 'contacts', { name: 'Caio', phone: '+5511988880000', tags: [], custom: {} });
  const gone = agentFlow(s);
  inbound(s, other, 'Oi');
  answer(s, aiItem(s), 'Olá, Caio!');
  execute(s, { type: 'delete', key: 'workflows', id: gone });
  s.workflowOutbox = [];
  inbound(s, other, 'Oi?');
  assert.equal(aiCount(s), 0);
  assert.equal(s.contacts.find(row => row.id === other).aiBot, undefined);
});

test('Another agent ending the conversation also ends the waiting run', () => {
  const { s, contactId } = setup();
  const id = agentFlow(s);
  inbound(s, contactId, 'Oi');
  answer(s, aiItem(s), 'Olá! Como posso ajudar?');
  flow(s, 'Despedida', { type: 'contact_tag', config: { change: 'added', tag: 'fim' } }, [{ type: 'ai_agent_step', config: { agentId: 'ag1', takeover: 'once', variable: 'resposta_agente' } }]);
  save(s, 'contacts', { ...s.contacts.find(row => row.id === contactId), tags: ['fim'] }, contactId);
  answer(s, aiItem(s), 'Obrigado pelo contato! [[ENCERRAR]]');
  const run = runsOf(s, id)[0];
  assert.equal(run.status, 'Canceled', 'no run is left waiting for a bot that is gone');
  assert.match(run.results.at(-1), /Outro agente encerrou a conversa/);
  assert.equal(s.contacts.find(row => row.id === contactId).aiBot, undefined);
});

test('Server: the bot switched on answers through the published agent with the OpenAI of who saved the flow', async t => {
  const asked = [];
  const { server, host } = makeServer({ dbPath: ':memory:', port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, agentModel: 'gpt-4.1-mini',
    workflowAI: async () => ({ vars: {} }),
    generateAgentReply: async request => { asked.push(request.messages.at(-1).content); return 'Bom dia! Funcionamos de segunda a sábado.'; } });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const action = async body => { const r = await call('/api/action?workspace=demo', body); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.id; };
  const state = async () => (await call('/api/state?workspace=demo')).body.state;
  const created = (await call('/api/agents/create?workspace=demo', { name: 'Atendente', instructions: 'Responda com cordialidade.' })).body.agent;
  assert.equal((await call('/api/agents/publish?workspace=demo', { id: created.id, revision: created.revision })).status, 200);
  await action({ type: 'save', key: 'workflows', data: { name: 'Liga o bot', active: true, triggers: [{ type: 'contact_created' }], steps: [{ type: 'conversation_ai_status', config: { state: 'on', agentId: created.id, mode: 'auto', channel: 'last' } }] } });
  const caio = await action({ type: 'save', key: 'contacts', data: { name: 'Caio', tags: [], custom: {} } });
  await action({ type: 'message', data: { contactId: caio, channel: 'Live chat', direction: 'Inbound', body: 'Vocês abrem amanhã?' } });
  let s;
  for (let i = 0; i < 150; i++) {
    s = await state();
    if (s.messages.some(row => row.contactId === caio && row.direction === 'Outbound' && row.channel === 'Live chat')) break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.ok(s.messages.some(row => row.contactId === caio && row.direction === 'Outbound' && row.channel === 'Live chat' && row.body === 'Bom dia! Funcionamos de segunda a sábado.'));
  assert.match(asked[0], /Cliente: Vocês abrem amanhã\?/);
  assert.ok(s.agentRuns.some(run => run.agent === created.id && run.kind === 'workflow'), 'the answer is in the agent history');
});

test('Server: in a long conversation the agent still sees the newest message and searches the base for it', async t => {
  const asked = [];
  const { server, host } = makeServer({ dbPath: ':memory:', port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, agentModel: 'gpt-4.1-mini',
    workflowAI: async () => ({ vars: {} }),
    generateAgentReply: async request => { asked.push(request); return 'O clareamento custa R$ 800.'; } });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const kb = (await call('/api/ai/kb-create?workspace=demo', { name: 'Clínica', sources: [
    { kind: 'text', title: 'Horários', text: 'Atendemos de segunda a sexta, das 8h às 18h, e aos sábados das 8h às 12h.' },
    { kind: 'text', title: 'Clareamento dental', text: 'O clareamento dental custa R$ 800 e é feito em duas sessões.' }
  ] })).body.base;
  let agent = (await call('/api/agents/create?workspace=demo', { template: 'support' })).body.agent;
  agent = (await call('/api/agents/save?workspace=demo', { ...agent, bases: [kb.id] })).body.agent;
  assert.equal((await call('/api/agents/publish?workspace=demo', { id: agent.id, revision: agent.revision })).status, 200);
  await call('/api/action?workspace=demo', { type: 'save', key: 'workflows', data: { name: 'Atende', active: true, triggers: [{ type: 'customer_replied', config: { channel: 'WhatsApp' } }],
    steps: [{ type: 'conversation_ai', config: { agentId: agent.id, mode: 'auto', channel: 'last', variable: 'resposta' } }] } });
  const bia = (await call('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Bia', phone: '+5511999990000', tags: [], custom: {} } })).body.id;
  for (let i = 0; i < 10; i++) {
    await call('/api/action?workspace=demo', { type: 'message', data: { contactId: bia, channel: 'Email', direction: 'Inbound', body: `Histórico ${i}: ${'atendimento anterior sobre horários de sábado '.repeat(12)}` } });
  }
  await call('/api/action?workspace=demo', { type: 'message', data: { contactId: bia, channel: 'WhatsApp', direction: 'Inbound', body: 'Quanto custa o clareamento?' } });
  for (let i = 0; i < 150 && !asked.length; i++) await new Promise(resolve => setTimeout(resolve, 20));
  const request = asked[0];
  assert.ok(request, 'the agent was asked');
  assert.match(request.messages.at(-1).content, /Cliente: Quanto custa o clareamento\?/, 'the newest message reaches the agent');
  assert.equal(request.retrieved[0]?.title, 'Clareamento dental', 'the base is searched with what the client asked now');
});

test('Server: a published agent called by a workflow answers WhatsApp', async t => {
  const { server, host } = makeServer({ dbPath: ':memory:', port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, agentModel: 'gpt-4.1-mini',
    workflowAI: async () => ({ vars: {} }),
    generateAgentReply: async () => 'Olá! Como posso ajudar?' });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const created = (await call('/api/agents/create?workspace=demo', { template: 'support' })).body.agent;
  assert.equal(created.triggers, undefined);
  assert.equal((await call('/api/agents/publish?workspace=demo', { id: created.id, revision: created.revision })).status, 200);
  assert.equal((await call('/api/action?workspace=demo', { type: 'save', key: 'workflows', data: { name: 'Atende', active: true, triggers: [{ type: 'customer_replied', config: { channel: 'WhatsApp' } }],
    steps: [{ type: 'conversation_ai', config: { agentId: created.id, mode: 'auto', channel: 'last', variable: 'resposta' } }] } })).status, 200);
  const luiz = (await call('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Luiz', phone: '+553185869015', tags: [], custom: {} } })).body.id;
  await call('/api/action?workspace=demo', { type: 'message', data: { contactId: luiz, channel: 'WhatsApp', direction: 'Inbound', body: 'Oi' } });
  let s;
  for (let i = 0; i < 150; i++) {
    s = (await call('/api/state?workspace=demo')).body.state;
    if (s.messages.some(row => row.contactId === luiz && row.direction === 'Outbound' && row.channel === 'WhatsApp')) break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.ok(s.messages.some(row => row.contactId === luiz && row.direction === 'Outbound' && row.channel === 'WhatsApp' && row.body === 'Olá! Como posso ajudar?'));
});

test('Server: the "Agente de IA" node answers through the published agent and keeps the conversation', async t => {
  const inputs = [];
  const { server, host } = makeServer({ dbPath: ':memory:', port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, agentModel: 'gpt-4.1-mini',
    workflowAI: async () => { throw Error('the agent node does not use the generic AI step'); },
    generateAgentReply: async request => { inputs.push(JSON.stringify(request)); return inputs.length === 1 ? 'Olá! Para quantas pessoas?' : 'Anotado, obrigado! [[OBJETIVO]]'; } });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const created = (await call('/api/agents/create?workspace=demo', { template: 'support' })).body.agent;
  assert.equal((await call('/api/agents/publish?workspace=demo', { id: created.id, revision: created.revision })).status, 200);
  const flowId = (await call('/api/action?workspace=demo', { type: 'save', key: 'workflows', data: { name: 'Orçamento', active: true, triggers: [{ type: 'customer_replied', config: { channel: 'WhatsApp' } }],
    steps: [{ type: 'ai_agent_step', config: { agentId: created.id, takeover: 'conversation', goal: 'Descobrir o número de pessoas.', variable: 'resposta_agente' }, routes: [{ id: 'goal', steps: [{ type: 'add_tag', config: { tag: 'orcamento-pronto' } }] }] }] } })).body.id;
  const luiz = (await call('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Luiz', phone: '+553185869015', tags: [], custom: {} } })).body.id;
  const until = async done => { let s; for (let i = 0; i < 150; i++) { s = (await call('/api/state?workspace=demo')).body.state; if (done(s)) return s; await new Promise(resolve => setTimeout(resolve, 20)); } return s; };
  const sent = s => s.messages.filter(row => row.contactId === luiz && row.direction === 'Outbound' && row.channel === 'WhatsApp').map(row => row.body);

  await call('/api/action?workspace=demo', { type: 'message', data: { contactId: luiz, channel: 'WhatsApp', direction: 'Inbound', body: 'Quero um orçamento' } });
  let s = await until(state => sent(state).length === 1);
  assert.deepEqual(sent(s), ['Olá! Para quantas pessoas?']);
  assert.equal(s.runs.find(row => row.workflowId === flowId).status, 'Waiting');
  assert.match(inputs[0], /Objetivo desta etapa: Descobrir o número de pessoas\./);

  await call('/api/action?workspace=demo', { type: 'message', data: { contactId: luiz, channel: 'WhatsApp', direction: 'Inbound', body: 'Para 30 pessoas' } });
  s = await until(state => state.runs.find(row => row.workflowId === flowId)?.status === 'Completed');
  assert.deepEqual(sent(s), ['Olá! Para quantas pessoas?', 'Anotado, obrigado!']);
  assert.ok(s.contacts.find(row => row.id === luiz).tags.includes('orcamento-pronto'));
});
