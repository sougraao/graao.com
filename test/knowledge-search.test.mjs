// Busca híbrida na hora da resposta (banco vetorial dos agentes, tarefa 5): palavras + significado, fundidas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { chunkHash, indexBase, retrievalRun, searchKnowledge } from '../knowledge-index.mjs';
import { agentInstructions } from '../agent-ai.mjs';
import { agentKnowledgeBase, kbLimits, knowledgeChunks } from '../ui/ai-data.js';
import { embeddingModel, questionEmbedMs } from '../openai.mjs';

const evaluation = JSON.parse(readFileSync(new URL('./fixtures/knowledge-eval.json', import.meta.url), 'utf8'));

// The fake embedding: each axis is a concept, and words that mean the same thing (by prefix) land on the same axis.
// Words outside the dictionary add nothing, so a question about something else has no direction at all.
const concepts = [
  ['preco', 'valor', 'custa', 'custo', 'quanto', 'cobr', 'tabela'],
  ['clare', 'branc', 'branq'],
  ['horar', 'hora', 'abre', 'aberto', 'funcion', 'fecha', 'expedien', 'sabado', 'domingo', 'feriad'],
  ['ender', 'avenid', 'bairro', 'localiz', 'chegar', 'metro', 'perto', 'proxim', 'predio'],
  ['conven', 'plano', 'planos', 'carteir', 'cobertur', 'unimed', 'amil', 'operadora'],
  ['pagam', 'pagar', 'pago', 'paga', 'parcel', 'divid', 'cartao', 'pix', 'boleto', 'dinheir', 'juros', 'credit', 'debit'],
  ['agend', 'marca', 'reserv', 'vaga', 'livre'],
  ['cancel', 'desmarc', 'remarc', 'ausen', 'falt', 'adiar', 'multa', 'taxa'],
  ['estacion', 'carro', 'manobr', 'garag', 'veicul'],
  ['implant', 'perdi', 'protes', 'pino', 'titan', 'coroa'],
  ['ortod', 'aparelh', 'alinh', 'desalinh', 'torto'],
  ['urgen', 'emergen', 'dor', 'plantao', 'inchac', 'quebr', 'sangr', 'socorr'],
  ['crianc', 'infant', 'filho', 'filha', 'odontoped', 'pediatr', 'bebe', 'menin']
];
const conceptVector = text => {
  const vector = concepts.map(() => 0);
  const words = String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().match(/[a-z0-9]+/g) || [];
  for (const word of words) concepts.forEach((stems, axis) => { if (stems.some(stem => word.startsWith(stem))) vector[axis] += 1; });
  return vector;
};
function fakeEmbed() {
  const calls = [], timeouts = [];
  const embed = async (inputs, connection) => {
    calls.push(inputs);
    timeouts.push(connection?.timeout);
    await connection?.onUsage?.({ model: embeddingModel, usage: { input_tokens: inputs.length * 10, output_tokens: 0 }, ms: 1 });
    return { vectors: inputs.map(conceptVector), model: embeddingModel };
  };
  return { calls, timeouts, embed };
}

const ready = (base, chunks) => ({ ...base, index: { status: 'ready', model: embeddingModel, chunks, at: '2026-11-30T12:00:00.000Z' } });

// The fixture base, indexed in a local vector table.
async function indexedLumen() {
  const store = createSqliteStore(':memory:');
  const fake = fakeEmbed();
  const { chunks } = await indexBase({ knowledge: store.knowledge, workspace: 'w', base: evaluation.base, embed: fake.embed });
  fake.calls.length = 0;
  return { knowledge: store.knowledge, fake, state: { knowledgeBases: [ready(evaluation.base, chunks)] } };
}
const titles = found => found.retrieved.map(item => item.title);

test('A synonym finds the price passage that the word search alone misses', async () => {
  const { knowledge, fake, state } = await indexedLumen();
  const question = 'Qual o valor para branquear os dentes?';
  const words = await searchKnowledge({ knowledge, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question });
  assert.equal(words.mode, 'lexical');
  assert.ok(!titles(words).includes('Preços'), 'only words: "valor" and "branquear" are not in the passage');
  const both = await searchKnowledge({ knowledge, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question, embed: fake.embed });
  assert.equal(both.mode, 'hybrid');
  assert.ok(titles(both).includes('Preços'));
  assert.deepEqual(fake.calls, [[question]], 'one embedding call, for the question');
});

test('20-question set: the expected passage comes in at least 18 times and questions outside the base get nothing', async () => {
  const { knowledge, fake, state } = await indexedLumen();
  let hits = 0, lexicalHits = 0;
  const misses = [];
  for (const { question, expected } of evaluation.questions) {
    const found = await searchKnowledge({ knowledge, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question, embed: fake.embed });
    const words = await searchKnowledge({ knowledge, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question });
    // A question outside the base has no usable vector: the run says words only.
    assert.equal(found.mode, expected === null ? 'lexical' : 'hybrid', question);
    assert.ok(found.retrieved.length <= kbLimits.retrievalPassages, question);
    assert.ok(found.retrieved.reduce((sum, item) => sum + item.text.length, 0) <= kbLimits.retrievalChars, question);
    const ok = expected === null ? found.retrieved.length === 0 : titles(found).includes(expected);
    if (expected === null) assert.deepEqual(found.retrieved, [], `outside the base: ${question}`);
    if (ok) hits += 1; else misses.push(question);
    if (expected === null ? words.retrieved.length === 0 : titles(words).includes(expected)) lexicalHits += 1;
  }
  assert.ok(hits >= 18, `hybrid found ${hits}/20 (missed: ${misses.join(' | ')})`);
  assert.ok(hits > lexicalHits, `the meaning search must add to the words: hybrid ${hits}/20, words only ${lexicalHits}/20`);
});

test('A passage whose indexed hash is old stays out of the vector part, and still counts for words', async () => {
  const store = createSqliteStore(':memory:');
  const fake = fakeEmbed();
  const published = { name: 'Atendente', knowledge: [{ title: 'Estacionamento', text: 'O prédio tem estacionamento com manobrista na entrada da garagem.' }] };
  const filler = Array.from({ length: 8 }, (_, i) => ({ title: `Aviso ${i}`, text: `Comunicado interno número ${i}: ${'regras gerais da recepção e do atendimento ao público '.repeat(7)}` }));
  const base = agentKnowledgeBase('a1', { ...published, knowledge: [...published.knowledge, ...filler] });
  const { chunks } = await indexBase({ knowledge: store.knowledge, workspace: 'w', base, embed: fake.embed });
  // The draft changed the passage after publishing: the index still has the old version.
  const draft = { ...published, knowledge: [{ title: 'Estacionamento', text: 'O prédio tem estacionamento com manobrista e lavagem a seco do carro.' }, ...filler] };
  const agentBase = { ...agentKnowledgeBase('a1', draft), index: ready({}, chunks).index };
  const stale = knowledgeChunks([agentBase])[0];
  const [row] = await store.knowledge.search('w', { bases: [agentBase.id], embedding: conceptVector('carro'), model: embeddingModel, limit: 1 });
  assert.equal(row.id, stale.id);
  assert.notEqual(row.hash, chunkHash(stale.embedText), 'the index holds the old text');

  const meaning = await searchKnowledge({ knowledge: store.knowledge, workspace: 'w', state: {}, baseIds: [], agentBase, question: 'Tem lugar para deixar o veículo?', embed: fake.embed });
  assert.equal(meaning.mode, 'lexical', 'the vector search brought nothing usable: the run says words only');
  assert.deepEqual(meaning.retrieved, [], 'the old vector does not bring the new text in');
  // Rows below the similarity floor count as nothing too.
  const far = { search: async () => [{ id: knowledgeChunks([agentBase])[1].id, hash: chunkHash(knowledgeChunks([agentBase])[1].embedText), similarity: kbLimits.minSimilarity / 2 }] };
  const weak = await searchKnowledge({ knowledge: far, workspace: 'w', state: {}, baseIds: [], agentBase, question: 'Tem lugar para deixar o veículo?', embed: fake.embed });
  assert.equal(weak.mode, 'lexical');
  const near = { search: async () => [{ ...(await far.search())[0], similarity: 0.9 }] };
  assert.equal((await searchKnowledge({ knowledge: near, workspace: 'w', state: {}, baseIds: [], agentBase, question: 'Tem lugar para deixar o veículo?', embed: fake.embed })).mode, 'hybrid');
  const words = await searchKnowledge({ knowledge: store.knowledge, workspace: 'w', state: {}, baseIds: [], agentBase, question: 'Tem manobrista?', embed: fake.embed });
  assert.deepEqual(titles(words), ['Estacionamento'], 'the word search still sees the current text');
});

test('Without the vector table, or with the API failing, the answer goes on with the word search', async () => {
  const { knowledge, fake, state } = await indexedLumen();
  const question = 'Posso pagar com pix?';
  const expected = await searchKnowledge({ knowledge, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question });
  const missing = { search: async () => { throw Object.assign(new Error('relation "go_kb_chunks" does not exist'), { code: 'knowledge_unavailable' }); } };
  const noTable = await searchKnowledge({ knowledge: missing, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question, embed: fake.embed });
  assert.equal(noTable.mode, 'lexical');
  assert.deepEqual(noTable.retrieved, expected.retrieved);
  assert.ok(titles(noTable).includes('Formas de pagamento'));
  const refused = await searchKnowledge({ knowledge, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question,
    embed: async () => { throw Object.assign(new Error('A OpenAI recusou a chave.'), { status: 401 }); } });
  assert.equal(refused.mode, 'lexical');
  assert.deepEqual(refused.retrieved, expected.retrieved);
});

test('Small knowledge goes whole with no embedding; no question or no indexed base means no embedding either', async () => {
  const { knowledge, fake, state } = await indexedLumen();
  const small = { id: 'kb-small', name: 'Loja', sources: [{ id: 's1', kind: 'text', title: 'Trocas', text: 'Trocas em até 30 dias.' }] };
  const agentBase = agentKnowledgeBase('a1', { name: 'Ana', knowledge: [{ title: 'Endereço', text: 'Rua das Flores, 10.' }] });
  const found = await searchKnowledge({ knowledge, workspace: 'w', state: { knowledgeBases: [ready(small, 1)] }, baseIds: ['kb-small'], agentBase, question: 'Onde fica a loja?', embed: fake.embed });
  assert.equal(found.mode, 'all');
  assert.deepEqual(titles(found).sort(), ['Endereço', 'Trocas']);
  assert.equal(fake.calls.length, 0);

  assert.deepEqual(retrievalRun(found), { sources: found.retrieved.map(item => item.title), retrieval: 'all', retrievedChars: 41 });
  const none = await searchKnowledge({ knowledge, workspace: 'w', state: {}, baseIds: [], agentBase: null, question: 'Oi', embed: fake.embed });
  assert.deepEqual(none, { retrieved: [], mode: 'all' });
  assert.deepEqual(retrievalRun(none), { sources: [] }, 'an agent with no knowledge records no search mode');

  const empty = await searchKnowledge({ knowledge, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase: null, question: '  ', embed: fake.embed });
  assert.equal(empty.mode, 'lexical');
  const unindexed = { knowledgeBases: [{ ...evaluation.base, index: { status: 'error', error: 'x', at: '' } }] };
  const words = await searchKnowledge({ knowledge, workspace: 'w', state: unindexed, baseIds: ['kb-lumen'], agentBase: null, question: 'Posso pagar com pix?', embed: fake.embed });
  assert.equal(words.mode, 'lexical');
  const otherModel = { knowledgeBases: [{ ...evaluation.base, index: { ...ready({}, 12).index, model: 'text-embedding-ada-002' } }] };
  assert.equal((await searchKnowledge({ knowledge, workspace: 'w', state: otherModel, baseIds: ['kb-lumen'], agentBase: null, question: 'Posso pagar com pix?', embed: fake.embed })).mode, 'lexical');
  assert.equal(fake.calls.length, 0);
});

test('Only the indexed bases go through the vector search; the word search covers all of them', async () => {
  const { knowledge, fake, state } = await indexedLumen();
  const searched = [];
  const spy = { search: async (workspace, options) => { searched.push(options.bases); return knowledge.search(workspace, options); } };
  const agentBase = agentKnowledgeBase('a1', { name: 'Ana', knowledge: [{ title: 'Endereço da filial', text: 'A filial fica na Rua Augusta, 200.' }] });
  const found = await searchKnowledge({ knowledge: spy, workspace: 'w', state, baseIds: ['kb-lumen'], agentBase, question: 'Qual o endereço da filial?', embed: fake.embed });
  assert.equal(found.mode, 'hybrid');
  assert.deepEqual(searched, [['kb-lumen']], 'the agent sources were never indexed');
  assert.ok(titles(found).includes('Endereço da filial'));
});

test('agentInstructions no longer pastes the sources whole: they arrive as retrieved passages', () => {
  const draft = { name: 'Ana', description: '', instructions: 'Ajude.', triggers: [], subagents: [], resources: {},
    knowledge: [{ title: 'Política secreta', text: 'Prazo de 30 dias para trocas.' }] };
  const prompt = agentInstructions({ draft });
  assert.ok(!prompt.includes(JSON.stringify(draft.knowledge)));
  assert.ok(!prompt.includes('Prazo de 30 dias'));
  const withPassages = agentInstructions({ draft, retrieved: [{ base: 'Ana', title: 'Política secreta', text: 'Prazo de 30 dias para trocas.' }] });
  assert.match(withPassages, /Prazo de 30 dias/);
});

async function start(t, { embedTexts, generateAgentReply }) {
  const store = createSqliteStore(':memory:');
  const { server, host } = makeServer({ store, port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, agentModel: 'gpt-4.1-mini',
    embedTexts, workflowAI: async () => ({ vars: {} }), generateAgentReply });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const request = async (path, body) => {
    const response = await fetch(base + path, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body)
    });
    return { status: response.status, ...await response.json() };
  };
  const state = async () => (await request('/api/state')).state;
  const waitFor = async read => {
    for (let i = 0; i < 200; i++) {
      const value = read(await state());
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    return read(await state());
  };
  return { request, state, waitFor };
}

test('Server: an agent called by a workflow on WhatsApp searches an indexed base by meaning and the run says so', async t => {
  const fake = fakeEmbed();
  const asked = [];
  const { request, state, waitFor } = await start(t, { embedTexts: fake.embed, generateAgentReply: async (context, connection) => {
    asked.push(context);
    await connection.onUsage?.({ model: 'gpt-4.1-mini', usage: { input_tokens: 500, output_tokens: 50 }, ms: 5 });
    return 'O clareamento custa R$ 800.';
  } });
  const { base: kb } = await request('/api/ai/kb-create', { name: evaluation.base.name, sources: evaluation.base.sources.map(({ id, ...source }) => source) });
  assert.equal((await waitFor(s => s.knowledgeBases[0].index.status !== 'pending' && s.knowledgeBases[0].index)).status, 'ready');
  let { agent } = await request('/api/agents/create', { template: 'support' });
  ({ agent } = await request('/api/agents/save', { ...agent, bases: [kb.id] }));
  assert.equal((await request('/api/agents/publish', { id: agent.id, revision: agent.revision })).status, 200);
  await request('/api/action', { type: 'save', key: 'workflows', data: { name: 'Atende', active: true, triggers: [{ type: 'customer_replied', config: { channel: 'WhatsApp' } }],
    steps: [{ type: 'conversation_ai', config: { agentId: agent.id, mode: 'auto', channel: 'last', variable: 'resposta' } }] } });
  assert.ok(fake.timeouts.every(timeout => timeout === undefined), 'indexing keeps the long default timeout');
  fake.calls.length = 0;
  fake.timeouts.length = 0;
  const bia = (await request('/api/action', { type: 'save', key: 'contacts', data: { name: 'Bia', phone: '+5511999990000', tags: [], custom: {} } })).id;
  await request('/api/action', { type: 'message', data: { contactId: bia, channel: 'WhatsApp', direction: 'Inbound', body: 'Qual o valor para branquear os dentes?' } });
  const run = await waitFor(s => (s.agentRuns || []).find(row => row.kind === 'workflow'));
  assert.ok(run, 'the agent answered');
  assert.equal(run.retrieval, 'hybrid');
  assert.ok(run.retrievedChars > 0 && run.retrievedChars <= kbLimits.retrievalChars);
  assert.ok(run.sources.includes('Preços'));
  assert.equal(run.model, 'gpt-4.1-mini');
  assert.equal(fake.calls.length, 1);
  assert.match(fake.calls[0][0], /branquear/);
  assert.deepEqual(fake.timeouts, [questionEmbedMs], 'the live question waits 3 s at most');
  assert.equal(questionEmbedMs, 3000);
  assert.ok(asked[0].retrieved.some(item => item.title === 'Preços'));
  const ledger = (await state()).ai.ledger;
  assert.ok(ledger.some(entry => entry.kind === 'workflow' && entry.model === embeddingModel), 'the question embedding is billed with the bot');
});

test('Server: the agent test searches the draft sources with the published index and the session meter', async t => {
  const fake = fakeEmbed();
  const { request, state, waitFor } = await start(t, { embedTexts: fake.embed, generateAgentReply: async (context, connection) => {
    await connection.onUsage?.({ model: 'gpt-4.1-mini', usage: { input_tokens: 500, output_tokens: 50 }, ms: 5 });
    return context.retrieved.map(item => item.title).join(', ') || 'nada';
  } });
  let { agent } = await request('/api/agents/create', { name: 'Atendente' });
  const parking = evaluation.base.sources.find(source => source.title === 'Estacionamento');
  const notices = Array.from({ length: 4 }, (_, i) => ({ title: `Aviso ${i}`, text: `Comunicado interno número ${i}: ${'regras gerais da recepção e do atendimento ao público '.repeat(14)}` }));
  ({ agent } = await request('/api/agents/save', { ...agent, knowledge: [...notices, { title: parking.title, text: parking.text }] }));
  const { agent: published } = await request('/api/agents/publish', { id: agent.id, revision: agent.revision });
  assert.equal((await waitFor(s => s.agents[0].published.index.status !== 'pending' && s.agents[0].published.index)).status, 'ready');
  fake.calls.length = 0;
  const { reply, run } = await request('/api/agents/test', { id: published.id, revision: published.revision, version: 'draft', messages: ['Tem lugar para deixar o carro?'] });
  assert.match(reply, /Estacionamento/);
  assert.equal(run.retrieval, 'hybrid');
  assert.equal(run.model, 'gpt-4.1-mini');
  assert.ok(run.sources.includes('Estacionamento'));
  assert.equal(fake.calls.length, 1);
  const ledger = (await state()).ai.ledger.filter(entry => entry.kind === 'agent-test');
  assert.deepEqual(ledger.map(entry => entry.model).sort(), ['gpt-4.1-mini', embeddingModel].sort());
});
