import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { presetFlows } from '../ui/production-data.js';

// Spec 4.3 a 4.5 e 5.6: o laço de ferramentas do Pergunte ao Graao, com a OpenAI simulada (sem rede).
const AI_BASE = 'https://api.openai.com/v1';
const USER_KEY = 'sk-chave-do-usuario-teste';

const sse = events => new Response(events.map(event => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join(''),
  { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const titleReply = () => Response.json({ choices: [{ message: { content: 'Banner da Demo' } }] });
const say = text => sse([{ choices: [{ delta: { content: text }, finish_reason: 'stop' }] }, '[DONE]']);
const callTool = (id, name, args) => {
  const raw = JSON.stringify(args), half = Math.floor(raw.length / 2);
  return sse([
    { choices: [{ delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: raw.slice(0, half) } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: raw.slice(half) } }] }, finish_reason: 'tool_calls' }] },
    '[DONE]'
  ]);
};
const parseEvents = raw => {
  const events = [];
  for (const block of raw.split('\n\n')) {
    let event = 'message'; const data = [];
    for (const line of block.split('\n')) { if (line.startsWith('event:')) event = line.slice(6).trim(); else if (line.startsWith('data:')) data.push(line.slice(5).trimStart()); }
    if (data.length) events.push({ event, data: JSON.parse(data.join('\n')) });
  }
  return events;
};

async function start(t, chat, { connect = true } = {}) {
  const openAIRequest = async (url, init = {}) => {
    if (url.startsWith(`${AI_BASE}/models/`) && (init.method || 'GET') === 'GET') return Response.json({ id: 'modelo-teste' });
    return chat(url, init);
  };
  const owner = { id: 'dono-da-agencia', email: 'dono@agencia.test' };
  const auth = { user: async () => owner, hasSession: () => true, session: async () => owner };
  const store = createSqliteStore(':memory:');
  const { server, host } = makeServer({ allowLocalAccess: false, auth, agencyOwnerId: owner.id, store, port: 0, socialScheduler: false,
    openAIRequest, agentModel: 'modelo-teste', openAISecret: 'graao-chat-tools-seal-secret-32ch!' });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const ask = async (text, extra = {}) => {
    const r = await fetch(`${base}/api/ask/conversation`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'next', model: 'modelo-teste', messages: [{ content: { content_type: 'text', parts: [text] } }], ...extra }) });
    const events = parseEvents(await r.text());
    return {
      status: r.status, events, text: events.filter(e => e.event === 'delta').map(e => e.data.v).join(''),
      meta: events.find(e => e.event === 'meta')?.data, done: events.find(e => e.event === 'done')?.data
    };
  };
  if (connect) assert.equal((await call('/api/openai', { action: 'connect', apiKey: USER_KEY })).status, 200);
  await store.change('demo', s => { s.productionFlows = presetFlows(); });
  const directory = (await call('/api/mentions/directory?scope=agency')).body;
  const demo = directory.clients.find(c => c.id === 'demo');
  assert.ok(demo?.handle, 'a Demo tem identificador');
  const saved = async convId => {
    const conv = (await call(`/api/ask/conversation?id=${convId}`)).body;
    return Object.values(conv.mapping).map(n => n.message).filter(Boolean);
  };
  return { base, store, call, ask, saved, handle: demo.handle };
}

test('o Graao cria a demanda pela ferramenta e responde com as menções conferidas', async t => {
  const calls = [], titles = [];
  let handle = '';
  const local = await start(t, async (_url, init) => {
    const payload = JSON.parse(init.body);
    if (!payload.stream) { titles.push(payload); return titleReply(); }
    calls.push(payload);
    if (calls.length === 1) return callTool('call_1', 'criar_demanda', { cliente: `@${handle}`, titulo: 'Banner', prazo: '2026-12-08', briefing: 'Formato 19:9' });
    const tool = payload.messages.find(m => m.role === 'tool');
    const mark = JSON.parse(tool.content).demanda.mencoes.demanda;
    return say(`Criei a ${mark} para @${handle}.`);
  });
  handle = local.handle;
  const answer = await local.ask('Crie uma demanda Banner para a Demo, prazo 08/12');
  assert.equal(answer.status, 200);

  const demands = (await local.store.load('demo')).demands;
  assert.equal(demands.length, 1);
  const demand = demands[0];
  assert.equal(demand.title, 'Banner');
  assert.equal(demand.briefing, 'Formato 19:9');

  const tools = answer.events.filter(e => e.event === 'tool');
  assert.deepEqual(tools.map(e => e.data.state), ['start', 'done']);
  assert.equal(tools[1].data.ok, true);
  assert.equal(tools[0].data.label, `Criando demanda na @${handle}…`);
  // Ao terminar, a linha diz o que aconteceu, ao lado do ícone de concluído.
  assert.equal(tools[1].data.label, `Demanda criada na @${handle}`);

  assert.deepEqual(calls[0].tools.map(tool => tool.function.name), ['ver_producao_do_cliente', 'criar_demanda']);
  assert.ok(calls[1].messages.some(m => m.role === 'assistant' && m.tool_calls?.[0]?.function?.name === 'criar_demanda'));
  assert.ok(calls[1].messages.some(m => m.role === 'tool' && m.tool_call_id === 'call_1'));

  assert.equal(answer.done.message.metadata.actions[0].code, demand.code);
  const assistant = (await local.saved(answer.meta.conversation.id)).find(m => m.author.role === 'assistant');
  assert.equal(assistant.metadata.actions[0].code, demand.code);
  assert.equal(assistant.content.parts[0], `Criei a #[${demand.code} Banner](demanda:demo/${demand.id}) para @[${handle}](cliente:demo).`);

  // Título e busca saem sem marcas (spec 5.8).
  assert.doesNotMatch(JSON.stringify(titles.at(-1).messages), /\]\(/);
  const found = await local.call('/api/ask/search?q=Criei');
  assert.equal(found.body.items.length, 1);
  assert.doesNotMatch(JSON.stringify(found.body.items), /\]\(/);
});

test('a mensagem do usuário passa pela conferência: @desconhecido fica texto', async t => {
  const local = await start(t, async (_url, init) => (JSON.parse(init.body).stream ? say('Ok.') : titleReply()));
  const answer = await local.ask(`Oi @luiz e @${local.handle}`);
  const user = (await local.saved(answer.meta.conversation.id)).find(m => m.author.role === 'user');
  assert.equal(user.content.parts[0], `Oi @luiz e @[${local.handle}](cliente:demo)`);
});

test('no máximo 4 rodadas de ferramenta por resposta', async t => {
  const calls = [];
  let handle = '';
  const local = await start(t, async (_url, init) => {
    const payload = JSON.parse(init.body);
    if (!payload.stream) return titleReply();
    calls.push(payload);
    return callTool(`call_${calls.length}`, 'ver_producao_do_cliente', { cliente: handle });
  });
  handle = local.handle;
  const answer = await local.ask('Veja a produção da Demo sem parar');
  assert.equal(answer.status, 200);
  assert.equal(calls.length, 5, 'quatro rodadas com ferramenta e uma última sem');
  assert.equal(calls[4].tools, undefined);
  assert.equal(answer.events.filter(e => e.event === 'tool' && e.data.state === 'start').length, 4);
  assert.equal(answer.events.find(e => e.event === 'tool' && e.data.state === 'done').data.label, `Produção de @${handle} consultada`);
  assert.ok(answer.done, 'a resposta termina');
  assert.match(answer.done.message.content.parts[0], /\S/);
});

test('ferramenta recusada: a linha de andamento termina dizendo que não criou', async t => {
  let round = 0;
  const local = await start(t, async (_url, init) => {
    const payload = JSON.parse(init.body);
    if (!payload.stream) return titleReply();
    round += 1;
    if (round === 1) return callTool('call_1', 'criar_demanda', { cliente: 'Padaria', titulo: 'Banner', prazo: '2026-12-08' });
    return say('Não achei a Padaria entre os clientes. Qual deles?');
  });
  const answer = await local.ask('Crie um banner para a Padaria');
  const done = answer.events.find(e => e.event === 'tool' && e.data.state === 'done');
  assert.equal(done.data.ok, false);
  assert.equal(done.data.label, 'Demanda não criada na Padaria');
  assert.equal((await local.store.load('demo')).demands?.length || 0, 0);
});

test('modelo que recusa ferramentas: o chat refaz sem elas e responde', async t => {
  const calls = [];
  const local = await start(t, async (_url, init) => {
    const payload = JSON.parse(init.body);
    if (!payload.stream) return titleReply();
    calls.push(payload);
    if (payload.tools) return new Response(JSON.stringify({ error: { message: "Unrecognized request argument supplied: tools" } }), { status: 400 });
    return say('Sem ferramentas, mas respondo.');
  });
  const answer = await local.ask('Oi');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].tools, undefined);
  assert.match(answer.text, /Sem ferramentas, mas respondo\./);
  assert.ok(answer.done);
});

test('no turno seguinte o modelo recebe a linha das demandas já criadas', async t => {
  const calls = [];
  let handle = '';
  const local = await start(t, async (_url, init) => {
    const payload = JSON.parse(init.body);
    if (!payload.stream) return titleReply();
    calls.push(payload);
    if (calls.length === 1) return callTool('call_1', 'criar_demanda', { cliente: handle, titulo: 'Banner', prazo: '2026-12-08' });
    return say('Feito.');
  });
  handle = local.handle;
  const first = await local.ask('Crie o Banner da Demo para 08/12');
  const convId = first.meta.conversation.id;
  await local.ask('E agora?', { conversation_id: convId, parent_message_id: first.done.message.id });
  const code = (await local.store.load('demo')).demands[0].code;
  const history = JSON.stringify(calls.at(-1).messages);
  assert.ok(history.includes(`[Ações feitas nesta resposta: ${code} \\"Banner\\" criada em @${handle}`), history.slice(-600));
  assert.equal((await local.store.load('demo')).demands.length, 1, 'não cria de novo');
});

test('resposta interrompida é salva já conferida e sem a marca incompleta do fim', async t => {
  const local = await start(t, async (_url, init) => {
    const payload = JSON.parse(init.body);
    if (!payload.stream) return titleReply();
    const enc = new TextEncoder();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Criei a #[D-0009 Falsa](demanda:demo/nada) e #[D-0001 Ba' } }] })}\n\n`));
        init.signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
      }
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  });
  const aborter = new AbortController();
  const r = await fetch(`${local.base}/api/ask/conversation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: aborter.signal,
    body: JSON.stringify({ action: 'next', model: 'modelo-teste', messages: [{ content: { content_type: 'text', parts: ['Crie'] } }] }) });
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let raw = '';
  while (!raw.includes('Criei a')) {
    const { value, done } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  const convId = parseEvents(raw.slice(0, raw.lastIndexOf('\n\n'))).find(e => e.event === 'meta').data.conversation.id;
  aborter.abort();
  await reader.cancel().catch(() => {});
  let assistant;
  for (let i = 0; i < 50 && !assistant; i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
    assistant = (await local.saved(convId)).find(m => m.author.role === 'assistant');
  }
  assert.ok(assistant, 'a resposta interrompida foi salva');
  assert.equal(assistant.metadata.finish_details.type, 'interrupted');
  // A marca de registro inexistente vira texto; a que parou no meio some, como na tela durante a resposta.
  assert.equal(assistant.content.parts[0], 'Criei a D-0009 Falsa e ');
});

test('Assistente local: pedido de criar demanda pede para conectar a OpenAI e não cria nada', async t => {
  const local = await start(t, async url => assert.fail(`não deveria chamar IA: ${url}`), { connect: false });
  const answer = await local.ask('crie uma demanda para a demo');
  assert.equal(answer.status, 200);
  assert.match(answer.text, /conecte sua OpenAI/);
  assert.equal((await local.store.load('demo')).demands.length, 0);
});
