import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';

// Caminho "ao vivo" do Pergunte ao Graao: a OpenAI com a chave que o próprio usuário conectou (aqui simulada por
// openAIRequest, sem rede), com streaming e raciocínio. Chaves da plataforma no ambiente não valem para o chat.
const AI_BASE = 'https://api.openai.com/v1';
const USER_KEY = 'sk-chave-do-usuario-teste';

function usePlatformKeys(t) {
  const keys = ['OPENAI_BASE_URL', 'OPENAI_API_KEY', 'OPENAI_MODEL', 'GEMINI_API_KEY'];
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { OPENAI_BASE_URL: 'http://ia.teste/v1', OPENAI_API_KEY: 'chave-da-plataforma', OPENAI_MODEL: 'modelo-plataforma', GEMINI_API_KEY: 'gemini-da-plataforma' });
  t.after(() => { for (const key of keys) if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key]; });
}

const sse = events => new Response(events.map(event => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join(''),
  { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

// O chat também pede ao modelo, sem streaming, um título para a conversa.
const titleReply = () => Response.json({ choices: [{ message: { content: 'Padarias em Santos' } }] });

// `connect`: conecta a chave do usuário antes (a OpenAI simulada aceita a verificação do modelo).
async function start(t, chat, { connect = true } = {}) {
  const openAIRequest = async (url, init = {}) => {
    if (url.startsWith(`${AI_BASE}/models/`) && (init.method || 'GET') === 'GET') return Response.json({ id: 'modelo-teste' });
    return chat(url, init);
  };
  // A chave é de uma pessoa: o teste entra como o dono da agência (sem login não há de quem ler a chave).
  const owner = { id: 'dono-da-agencia', email: 'dono@agencia.test' };
  const auth = { user: async () => owner, hasSession: () => true, session: async () => owner };
  const { server, host } = makeServer({ allowLocalAccess: false, auth, agencyOwnerId: owner.id, store: createSqliteStore(':memory:'), port: 0, socialScheduler: false,
    openAIRequest, agentModel: 'modelo-teste', openAISecret: 'graao-chat-live-seal-secret-32ch!!' });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const ask = async text => {
    const r = await fetch(base + '/api/ask/conversation', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'next', model: 'modelo-teste', messages: [{ content: { content_type: 'text', parts: [text] } }] }) });
    const events = [];
    for (const block of (await r.text()).split('\n\n')) {
      let event = 'message'; const data = [];
      for (const line of block.split('\n')) { if (line.startsWith('event:')) event = line.slice(6).trim(); else if (line.startsWith('data:')) data.push(line.slice(5).trimStart()); }
      if (data.length) events.push({ event, data: JSON.parse(data.join('\n')) });
    }
    const text_ = events.filter(e => e.event === 'delta').map(e => e.data.v).join('');
    return { status: r.status, events, text: text_ };
  };
  if (connect) assert.equal((await call('/api/openai', { action: 'connect', apiKey: USER_KEY })).status, 200);
  return { call, ask };
}

test('modelo ao vivo: com a chave do usuário, os modelos são da OpenAI e o padrão vem primeiro', async t => {
  const local = await start(t, async url => assert.fail(`chamada inesperada: ${url}`));
  const state = await local.call('/api/ask/state');
  assert.equal(state.status, 200);
  assert.equal(state.body.config.mode, 'live');
  assert.equal(state.body.config.source, 'openai-account');
  assert.deepEqual(state.body.config.models, ['modelo-teste', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o', 'o4-mini']);
});

test('sem a chave do usuário, o chat não usa chaves da plataforma: fica no Assistente local', async t => {
  usePlatformKeys(t);
  const local = await start(t, async url => assert.fail(`não deveria chamar IA: ${url}`), { connect: false });
  const state = await local.call('/api/ask/state');
  assert.equal(state.status, 200);
  assert.equal(state.body.config.mode, 'local');
  assert.deepEqual(state.body.config.models, ['local']);
  const answer = await local.ask('Como está a agência?');
  assert.equal(answer.status, 200);
  assert.match(answer.text, /OpenAI/);
});

test('modelo ao vivo: transmite resposta e raciocínio, sem ferramentas externas', async t => {
  usePlatformKeys(t);
  const aiCalls = [];
  const local = await start(t, async (url, init) => {
    const payload = JSON.parse(init.body);
    if (!payload.stream) return titleReply(payload);
    aiCalls.push(payload);
    assert.equal(url, `${AI_BASE}/chat/completions`);
    assert.equal(init.headers.Authorization, `Bearer ${USER_KEY}`);
    return sse([
      { choices: [{ delta: { reasoning_content: 'Comparando avaliações.' } }] },
      { choices: [{ delta: { content: 'Achei a ' } }] },
      'linha que não é JSON',
      { choices: [{ delta: { content: 'Padaria A.' }, finish_reason: 'stop' }] },
      '[DONE]'
    ]);
  });

  const answer = await local.ask('Procure padarias em Santos');
  assert.equal(answer.status, 200);
  assert.match(answer.text, /Achei a Padaria A\./);
  assert.ok(answer.events.some(e => e.event === 'reasoning' && /Comparando/.test(e.data.v)));
  assert.ok(answer.events.some(e => e.event === 'title' && e.data.title === 'Padarias em Santos'), 'título gerado pelo modelo');

  assert.equal(aiCalls.length, 1);
  assert.equal(aiCalls[0].model, 'modelo-teste');
  // Só as ferramentas da Produção (spec 4.1): nenhuma ferramenta externa.
  assert.deepEqual(aiCalls[0].tools.map(tool => tool.function.name), ['ver_producao_do_cliente', 'criar_demanda'], 'o chat não oferece ferramentas externas ao modelo');
  assert.doesNotMatch(JSON.stringify(aiCalls[0].messages), /Treg|procurar_negocios/);
});

test('modelo ao vivo: chave recusada vira uma mensagem clara, sem derrubar a conversa', async t => {
  const local = await start(t, async () => new Response(JSON.stringify({ error: { message: 'Incorrect API key' } }), { status: 401 }));
  const answer = await local.ask('Oi');
  assert.equal(answer.status, 200);
  assert.match(JSON.stringify(answer.events), /chave da API foi recusada/);
});
