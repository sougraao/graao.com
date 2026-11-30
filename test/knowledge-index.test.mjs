// Indexação das bases de conhecimento em segundo plano (banco vetorial dos agentes, tarefa 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { chunkHash, indexBase, indexError, indexTarget, pendingIndexes, settleIndex } from '../knowledge-index.mjs';
import { usageSummary } from '../ui/ai-data.js';

const model = 'text-embedding-3-small';
const vector = text => Array.from({ length: 8 }, (_, i) => (text.charCodeAt(i % text.length) % 7) + 1);

// The OpenAI stand-in: counts the calls, books usage like openAIEmbeddings and can be told to fail. `hold()` keeps
// the next call waiting until the returned `release()`, to change the base while it is being indexed.
function fakeEmbed() {
  const fake = { calls: [], fail: '', gate: null };
  fake.hold = () => {
    let release, reached;
    const arrived = new Promise(resolve => { reached = resolve; });
    fake.gate = { wait: new Promise(resolve => { release = resolve; }), reached };
    return { arrived, release: () => { fake.gate = null; release(); } };
  };
  fake.embed = async (inputs, connection) => {
    fake.calls.push(inputs);
    const gate = fake.gate;
    if (gate) { gate.reached(); await gate.wait; }
    if (fake.fail) throw Object.assign(new Error(fake.fail), { status: 422 });
    await connection.onUsage?.({ model, usage: { input_tokens: inputs.length * 10, output_tokens: 0 }, ms: 1 });
    return { vectors: inputs.map(vector), model };
  };
  return fake;
}

async function start(t, embedTexts) {
  const store = createSqliteStore(':memory:');
  const { server, host } = makeServer({ store, port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, agentModel: 'gpt-4.1-mini', embedTexts });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const request = async (path, body) => {
    const response = await fetch(base + path, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return { status: response.status, ...await response.json() };
  };
  const state = async () => (await request('/api/state')).state;
  // Waits for the background work to leave `pending`.
  const settled = async read => {
    for (let i = 0; i < 200; i++) {
      const index = read(await state());
      if (index && index.status !== 'pending') return index;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    return read(await state());
  };
  return { request, state, settled, store, cron: () => fetch(`${base}/api/social/cron`, { headers: { Authorization: 'Bearer cron-test' } }) };
}

const sources = [
  { kind: 'text', title: 'Trocas', text: 'Trocas são aceitas em até 30 dias com nota fiscal.' },
  { kind: 'faq', title: 'Frete', question: 'Vocês cobram frete?', text: 'O frete é grátis acima de R$ 200.' }
];

test('chunkHash is the first 16 hex characters of the SHA-256 and pendingIndexes picks what waits', () => {
  assert.equal(chunkHash('abc'), 'ba7816bf8f01cfea');
  const now = Date.parse('2026-11-30T12:00:00Z');
  const ago = ms => new Date(now - ms).toISOString();
  const key = { session: 's1', user: '', agency: 'a' };
  const state = {
    knowledgeBases: [
      { id: 'b1', index: { status: 'pending', at: ago(3 * 60000) }, indexKey: key },
      { id: 'b2', index: { status: 'pending', at: ago(60000) } },
      { id: 'b3', index: { status: 'ready', chunks: 1, model, at: ago(9e6) } },
      { id: 'b4' }
    ],
    agents: [
      { id: 'a1', published: { index: { status: 'pending', at: ago(5 * 60000) }, aiKey: key } },
      { id: 'a2', published: null },
      { id: 'a3', published: { index: { status: 'error', error: 'x', at: ago(9e6) } } }
    ]
  };
  assert.deepEqual(pendingIndexes(state, { now }).map(item => item.id), ['b1', 'b2', 'a1']);
  assert.deepEqual(pendingIndexes(state, { now, olderThan: 120000 }), [
    { kind: 'base', id: 'b1', key }, { kind: 'agent', id: 'a1', key }
  ]);
  assert.deepEqual(pendingIndexes({}, { now }), []);
  assert.equal(indexError(Object.assign(new Error('relation does not exist'), { code: 'knowledge_unavailable' })), 'migração do banco vetorial não aplicada');
  assert.equal(indexError(new Error('A OpenAI recusou a chave.')), 'A OpenAI recusou a chave.');
});

test('pendingIndexes also picks what the rollout left behind: the table was missing, or an agent published before the index', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const ago = ms => new Date(now - ms).toISOString();
  const key = { session: 's1', user: '', agency: 'a' };
  const noTable = at => ({ status: 'error', error: 'migração do banco vetorial não aplicada', at: ago(at) });
  const pasted = { knowledge: [{ title: 'Endereço', text: 'Rua das Flores, 10.' }] };
  const state = {
    knowledgeBases: [
      { id: 'b1', index: noTable(3 * 60000), indexKey: key },
      { id: 'b2', index: noTable(60000), indexKey: key },
      { id: 'b3', index: noTable(9e6) },
      { id: 'b4', index: { status: 'error', error: 'A OpenAI recusou a chave.', at: ago(9e6) }, indexKey: key },
      { id: 'b5' },
      { id: 'b6', indexKey: key }
    ],
    agents: [
      { id: 'a1', published: { ...pasted, aiKey: key } },
      { id: 'a2', published: { ...pasted, aiKey: key, index: noTable(5 * 60000) } },
      { id: 'a3', published: { ...pasted, aiKey: key, index: noTable(30000) } },
      { id: 'a4', published: { ...pasted } },
      { id: 'a5', published: { knowledge: [], aiKey: key } },
      { id: 'a6', published: { ...pasted, aiKey: key, index: { status: 'error', error: 'x', at: ago(9e6) } } }
    ]
  };
  // A missing table is retried once per stale window, whatever the caller waits for; an agent never indexed, at once.
  for (const olderThan of [0, 120000]) {
    assert.deepEqual(pendingIndexes(state, { now, olderThan }), [
      { kind: 'base', id: 'b1', key }, { kind: 'agent', id: 'a1', key }, { kind: 'agent', id: 'a2', key }
    ]);
  }
});

test('The periodic cycle retries a missing table, indexes an agent published before the index, and leaves keyless bases alone', async t => {
  const cron = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron-test';
  t.after(() => { process.env.CRON_SECRET = cron || ''; });
  const fake = fakeEmbed();
  const { request, state, settled, store, cron: tick } = await start(t, fake.embed);
  const key = { session: 'owner', user: '', agency: '' };
  const { base: keyed } = await request('/api/ai/kb-create', { name: 'Preços', sources });
  await settled(s => s.knowledgeBases[0].index);
  const { base: keyless } = await request('/api/ai/kb-create', { name: 'Horários', sources });
  await settled(s => s.knowledgeBases[1].index);
  const { agent } = await request('/api/agents/create', { name: 'Atendimento' });
  const { agent: saved } = await request('/api/agents/save', { ...agent, knowledge: [{ title: 'Endereço', text: 'Ficamos na Rua das Flores, 10.' }] });
  await request('/api/agents/publish', { id: saved.id, revision: saved.revision });
  await settled(s => s.agents[0].published.index);
  for (const id of [keyed.id, keyless.id, `agent:${saved.id}`]) await store.knowledge.removeBase('demo', id);
  // The rollout: the table was missing when the base was saved; the keyless base and the agent predate the index.
  const noTable = minutes => ({ status: 'error', error: 'migração do banco vetorial não aplicada', at: new Date(Date.now() - minutes * 60000).toISOString() });
  await store.change('demo', s => {
    Object.assign(s.knowledgeBases[0], { index: noTable(1), indexKey: key });
    delete s.knowledgeBases[1].index;
    delete s.knowledgeBases[1].indexKey;
    delete s.agents[0].published.index;
    s.agents[0].published.aiKey = key;
  });
  fake.calls.length = 0;

  // A paused account spends nothing in the background.
  assert.equal((await request('/api/agency/action', { type: 'account-meta', id: 'demo', data: { status: 'Paused' } })).status, 200);
  await tick();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal((await state()).agents[0].published.index, undefined);
  assert.equal(fake.calls.length, 0);
  assert.equal((await request('/api/agency/action', { type: 'account-reactivate', id: 'demo' })).status, 200);

  await tick();
  assert.equal((await settled(s => s.agents[0].published.index)).status, 'ready', 'the old agent is indexed by the cycle');
  assert.equal((await store.knowledge.list('demo', `agent:${saved.id}`)).length, 1);
  assert.equal((await state()).knowledgeBases[0].index.status, 'error', 'a table error from a minute ago waits for the stale window');
  assert.equal(fake.calls.length, 1);

  await store.change('demo', s => { s.knowledgeBases[0].index = noTable(3); });
  await tick();
  const retried = await settled(s => s.knowledgeBases[0].index.status === 'error' && Date.now() - Date.parse(s.knowledgeBases[0].index.at) > 60000 ? null : s.knowledgeBases[0].index);
  assert.equal(retried.status, 'ready', 'the table exists now: the base is indexed');
  assert.equal((await store.knowledge.list('demo', keyed.id)).length, 2);

  const after = await state();
  assert.equal(after.knowledgeBases[1].index, undefined, 'no index and no key: the user clicks "Indexar de novo"');
  assert.deepEqual(await store.knowledge.list('demo', keyless.id), []);
  assert.equal(fake.calls.length, 2);
});

test('indexBase embeds only new or changed passages, in batches of 100, and drops the ones that left', async () => {
  const store = createSqliteStore(':memory:');
  const batches = [];
  const embed = async inputs => { batches.push(inputs.length); return { vectors: inputs.map(vector), model }; };
  const many = Array.from({ length: 101 }, (_, i) => ({ id: `s${i}`, title: `Fonte ${i}`, text: `Texto número ${i}.` }));
  const base = { id: 'kb1', name: 'Loja', sources: many };
  assert.deepEqual(await indexBase({ knowledge: store.knowledge, workspace: 'w', base, embed }), { chunks: 101, embedded: 101, model });
  assert.deepEqual(batches, [100, 1]);
  const [first] = await store.knowledge.list('w', 'kb1');
  assert.equal(first.hash.length, 16);
  assert.deepEqual(await indexBase({ knowledge: store.knowledge, workspace: 'w', base: { ...base, sources: many.slice(0, 50) }, embed }), { chunks: 50, embedded: 0, model });
  assert.equal((await store.knowledge.list('w', 'kb1')).length, 50);
  const renamed = await indexBase({ knowledge: store.knowledge, workspace: 'w', base: { ...base, name: 'Loja nova', sources: many.slice(0, 2) }, embed });
  assert.equal(renamed.embedded, 2, 'the base name is part of the embedded text');
});

test('Saving a base indexes it in the background, only changed passages go back to the API', async t => {
  const fake = fakeEmbed();
  const { request, state, settled, store } = await start(t, fake.embed);
  const { status, base } = await request('/api/ai/kb-create', { name: 'Políticas', sources });
  assert.equal(status, 201);
  assert.equal(base.index.status, 'pending');
  assert.equal(base.indexKey, undefined, 'the key owner never goes to the browser');
  const ready = await settled(s => s.knowledgeBases[0].index);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.chunks, 2);
  assert.equal(ready.model, model);
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].length, 2);
  assert.equal((await store.knowledge.list('demo', base.id)).length, 2);
  assert.equal((await state()).knowledgeBases[0].indexKey, undefined);

  const changed = [{ ...base.sources[0] }, { ...base.sources[1], text: 'O frete é grátis acima de R$ 300.' }];
  await request('/api/ai/kb-save', { id: base.id, name: 'Políticas', sources: changed });
  assert.equal((await settled(s => s.knowledgeBases[0].index)).status, 'ready');
  assert.equal(fake.calls.length, 2);
  assert.equal(fake.calls[1].length, 1);
  assert.match(fake.calls[1][0], /R\$ 300/);
  assert.match(fake.calls[1][0], /^Base: Políticas · Fonte: Frete\n/);

  const ledger = (await state()).ai.ledger.filter(entry => entry.kind === 'kb-index');
  assert.equal(ledger.length, 2);
  assert.equal(ledger[0].model, model);
  assert.equal(usageSummary((await state()).ai).byKind['kb-index'].inputTokens, 30);

  assert.equal((await request('/api/ai/kb-delete', { id: base.id })).status, 200);
  assert.deepEqual(await store.knowledge.list('demo', base.id), []);
});

test('A pending index stuck for more than 2 minutes is resumed by the periodic cycle', async t => {
  const cron = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron-test';
  t.after(() => { process.env.CRON_SECRET = cron || ''; });
  const fake = fakeEmbed();
  const { request, state, settled, store, cron: tick } = await start(t, fake.embed);
  const { base } = await request('/api/ai/kb-create', { name: 'Preços', sources });
  await settled(s => s.knowledgeBases[0].index);
  await store.knowledge.removeBase('demo', base.id);
  const stall = minutes => store.change('demo', s => { s.knowledgeBases[0].index = { status: 'pending', at: new Date(Date.now() - minutes * 60000).toISOString() }; });

  await stall(1);
  await tick();
  assert.equal((await state()).knowledgeBases[0].index.status, 'pending', 'a recent save is still being indexed');
  assert.equal(fake.calls.length, 1);

  await stall(3);
  await tick();
  const index = await settled(s => s.knowledgeBases[0].index);
  assert.equal(index.status, 'ready');
  assert.equal(fake.calls.length, 2);
  assert.equal((await store.knowledge.list('demo', base.id)).length, 2);
});

test('An OpenAI error stays on the base and "Indexar de novo" retries it', async t => {
  const fake = fakeEmbed();
  fake.fail = 'A OpenAI recusou a chave.';
  const { request, settled, store } = await start(t, fake.embed);
  const { base } = await request('/api/ai/kb-create', { name: 'Horários', sources });
  const failed = await settled(s => s.knowledgeBases[0].index);
  assert.equal(failed.status, 'error');
  assert.equal(failed.error, 'A OpenAI recusou a chave.');
  assert.deepEqual(await store.knowledge.list('demo', base.id), []);

  fake.fail = '';
  const retry = await request('/api/ai/kb-index', { id: base.id });
  assert.equal(retry.status, 200);
  assert.equal(retry.base.index.status, 'pending');
  assert.equal(retry.base.indexKey, undefined);
  assert.equal((await settled(s => s.knowledgeBases[0].index)).status, 'ready');
  assert.equal((await store.knowledge.list('demo', base.id)).length, 2);
  assert.equal((await request('/api/ai/kb-index', { id: 'nenhuma' })).status, 404);
});

test('Publishing an agent indexes its pasted sources; unpublish and delete remove the vectors', async t => {
  const fake = fakeEmbed();
  const { request, settled, store } = await start(t, fake.embed);
  const { agent } = await request('/api/agents/create', { name: 'Atendimento' });
  const { agent: saved } = await request('/api/agents/save', { ...agent, knowledge: [{ title: 'Endereço', text: 'Ficamos na Rua das Flores, 10.' }] });
  const { agent: published } = await request('/api/agents/publish', { id: saved.id, revision: saved.revision });
  assert.equal(published.published.index.status, 'pending');
  const ready = await settled(s => s.agents[0].published.index);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.chunks, 1);
  assert.match(fake.calls[0][0], /^Base: Atendimento · Fonte: Endereço\n/);
  assert.equal((await store.knowledge.list('demo', `agent:${saved.id}`)).length, 1);

  const { agent: off } = await request('/api/agents/unpublish', { id: published.id, revision: published.revision });
  assert.deepEqual(await store.knowledge.list('demo', `agent:${saved.id}`), []);

  const { agent: bare } = await request('/api/agents/save', { ...off, knowledge: [] });
  const { agent: again } = await request('/api/agents/publish', { id: bare.id, revision: bare.revision });
  assert.equal(again.published.index, undefined, 'no pasted sources, nothing to index');

  const { agent: withSources } = await request('/api/agents/save', { ...again, knowledge: [{ title: 'Horário', text: 'Abrimos às 9h.' }] });
  const { agent: third } = await request('/api/agents/publish', { id: withSources.id, revision: withSources.revision });
  assert.equal((await settled(s => s.agents[0].published.index)).status, 'ready');
  assert.equal((await store.knowledge.list('demo', `agent:${saved.id}`)).length, 1);
  assert.equal((await request('/api/agents/delete', { id: third.id, revision: third.revision })).status, 200);
  assert.deepEqual(await store.knowledge.list('demo', `agent:${saved.id}`), []);
});

test('settleIndex never marks ready a base edited or deleted during the run', () => {
  const at = '2026-11-30T12:00:00.000Z';
  const ready = { status: 'ready', chunks: 1, model, at };
  const base = { id: 'b1', name: 'Loja', sources: [{ id: 's1', title: 'Trocas', text: 'Até 30 dias.' }], index: { status: 'pending', at } };
  const item = { kind: 'base', id: 'b1', key: null };
  const { signature } = indexTarget({ knowledgeBases: [base] }, item);

  const same = { knowledgeBases: [structuredClone(base)] };
  assert.deepEqual(settleIndex(same, item, signature, ready), ready);
  assert.deepEqual(same.knowledgeBases[0].index, ready);

  const edited = { knowledgeBases: [{ ...structuredClone(base), sources: [{ id: 's1', title: 'Trocas', text: 'Até 60 dias.' }] }] };
  settleIndex(edited, item, signature, ready);
  assert.deepEqual(edited.knowledgeBases[0].index, { status: 'pending', at }, 'the newer save keeps its pending mark');
  const renamed = { knowledgeBases: [{ ...structuredClone(base), name: 'Loja nova', index: { status: 'error', error: 'x', at } }] };
  settleIndex(renamed, item, signature, { ...ready, at: '2026-11-30T12:05:00.000Z' });
  assert.equal(renamed.knowledgeBases[0].index.status, 'pending');
  const described = { knowledgeBases: [{ ...structuredClone(base), description: 'Só a descrição mudou' }] };
  assert.equal(settleIndex(described, item, signature, ready).status, 'ready', 'the description is not embedded');

  assert.equal(settleIndex({ knowledgeBases: [] }, item, signature, ready), null);

  const agent = { id: 'a1', published: { name: 'Vendas', knowledge: [{ title: 'Preço', text: 'R$ 10.' }], index: { status: 'pending', at } } };
  const agentItem = { kind: 'agent', id: 'a1', key: null };
  const target = indexTarget({ agents: [agent] }, agentItem);
  assert.equal(target.base.id, 'agent:a1');
  assert.equal(settleIndex({ agents: [{ ...agent, published: null }] }, agentItem, target.signature, ready), null, 'unpublished meanwhile');
  assert.equal(settleIndex({ agents: [{ ...agent, published: { ...agent.published, knowledge: [] } }] }, agentItem, target.signature, ready), null, 'republished without pasted sources');
});

const idle = () => new Promise(resolve => setTimeout(resolve, 10));

test('A base deleted while it is being indexed keeps no vectors; one edited meanwhile ends indexed with the new text', async t => {
  const fake = fakeEmbed();
  const { request, settled, store, state } = await start(t, fake.embed);
  let held = fake.hold();
  const { base } = await request('/api/ai/kb-create', { name: 'Temporária', sources });
  await held.arrived;
  await request('/api/ai/kb-delete', { id: base.id });
  // Let the run write its vectors after the deletion, then settle and clean them.
  const original = store.knowledge.removeBase.bind(store.knowledge);
  let cleaned = false;
  store.knowledge.removeBase = async (...args) => { const out = await original(...args); if (args.length === 2) cleaned = true; return out; };
  held.release();
  for (let i = 0; i < 200 && !cleaned; i++) await idle();
  store.knowledge.removeBase = original;
  assert.ok(cleaned, 'the run noticed the deletion');
  assert.deepEqual(await store.knowledge.list('demo', base.id), [], 'what the run wrote after the deletion is removed');
  assert.equal((await state()).knowledgeBases.length, 0);

  held = fake.hold();
  const { base: kept } = await request('/api/ai/kb-create', { name: 'Políticas', sources });
  await held.arrived;
  const changed = [{ ...kept.sources[0], text: 'Trocas em até 60 dias.' }, kept.sources[1]];
  await request('/api/ai/kb-save', { id: kept.id, name: 'Políticas', sources: changed });
  const between = (await state()).knowledgeBases[0].index;
  held.release();
  assert.equal(between.status, 'pending');
  const index = await settled(s => s.knowledgeBases[0].index);
  assert.equal(index.status, 'ready');
  assert.match(fake.calls.at(-1).join('\n'), /60 dias/, 'the second pass embedded the new text');
  const [trocas] = (await store.knowledge.list('demo', kept.id)).filter(row => row.id.startsWith(`${kept.id}:${kept.sources[0].id}:`));
  assert.equal(trocas.hash, chunkHash('Base: Políticas · Fonte: Trocas\nTrocas em até 60 dias.'));
});

test('Publishing an unchanged agent retries a failed index or indexes one published before the feature', async t => {
  const fake = fakeEmbed();
  fake.fail = 'A OpenAI recusou a chave.';
  const { request, settled, store } = await start(t, fake.embed);
  const { agent } = await request('/api/agents/create', { name: 'Suporte' });
  const { agent: saved } = await request('/api/agents/save', { ...agent, knowledge: [{ title: 'Garantia', text: 'Um ano de garantia.' }] });
  const { agent: published } = await request('/api/agents/publish', { id: saved.id, revision: saved.revision });
  const failed = await settled(s => s.agents[0].published.index);
  assert.equal(failed.status, 'error');
  assert.equal(failed.error, 'A OpenAI recusou a chave.');

  fake.fail = '';
  const { agent: retried } = await request('/api/agents/publish', { id: published.id, revision: published.revision });
  assert.equal(retried.version, published.version, 'same version, only the index runs again');
  assert.equal(retried.published.index.status, 'pending');
  assert.equal((await settled(s => s.agents[0].published.index)).status, 'ready');
  assert.equal((await store.knowledge.list('demo', `agent:${saved.id}`)).length, 1);
  const calls = fake.calls.length;
  const { agent: again } = await request('/api/agents/publish', { id: retried.id, revision: retried.revision });
  assert.equal(again.revision, retried.revision, 'a ready index is not redone');
  assert.equal(fake.calls.length, calls);

  // An agent published before the vector index existed: pasted sources and no `index`.
  await store.change('demo', s => { delete s.agents[0].published.index; });
  await store.knowledge.removeBase('demo', `agent:${saved.id}`);
  const { agent: legacy } = await request('/api/agents/publish', { id: again.id, revision: again.revision });
  assert.equal(legacy.version, again.version);
  assert.equal(legacy.published.index.status, 'pending');
  assert.equal((await settled(s => s.agents[0].published.index)).status, 'ready');
  assert.equal((await store.knowledge.list('demo', `agent:${saved.id}`)).length, 1);
});

// Tarefa 6: what the screens say about the index.
test('The base card says how the base is searched: indexed, indexing, or by words with "Indexar de novo"', async () => {
  const { kbIndexBadge } = await import('../ui/agent-hub.js');
  const { setLanguage } = await import('../ui/i18n.js');
  const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const retry = /<button[^>]*data-kb-index="b1"[^>]*>Indexar de novo<\/button>/;
  const at = '2026-11-30T12:00:00Z';

  const ready = kbIndexBadge({ id: 'b1', index: { status: 'ready', chunks: 42, model, at } });
  assert.equal(text(ready), 'Indexada · 42 trechos · busca por significado');
  assert.doesNotMatch(ready, /data-kb-index=/);
  assert.equal(text(kbIndexBadge({ id: 'b1', index: { status: 'ready', chunks: 1, model, at } })), 'Indexada · 1 trecho · busca por significado');

  const pending = kbIndexBadge({ id: 'b1', index: { status: 'pending', at } });
  assert.equal(text(pending), 'Indexando…');
  assert.doesNotMatch(pending, /data-kb-index=/);

  const failed = kbIndexBadge({ id: 'b1', index: { status: 'error', error: 'migração do banco vetorial não aplicada', at } });
  assert.equal(text(failed), 'Busca por palavras · migração do banco vetorial não aplicada Indexar de novo');
  assert.match(failed, retry);
  assert.match(kbIndexBadge({ id: 'b1', index: { status: 'error', error: '<b>x</b>', at } }), /&lt;b&gt;x&lt;\/b&gt;/);

  // A base saved before the vector index existed has no `index` at all.
  const legacy = kbIndexBadge({ id: 'b1' });
  assert.equal(text(legacy), 'Busca por palavras · ainda não indexada Indexar de novo');
  assert.match(legacy, retry);

  setLanguage('es');
  try {
    assert.equal(text(kbIndexBadge({ id: 'b1', index: { status: 'ready', chunks: 42, model, at } })), 'Indexada · 42 fragmentos · búsqueda por significado');
    assert.equal(text(kbIndexBadge({ id: 'b1', index: { status: 'pending', at } })), 'Indexando…');
    assert.equal(text(kbIndexBadge({ id: 'b1' })), 'Búsqueda por palabras · aún no indexada Indexar de nuevo');
    assert.equal(text(kbIndexBadge({ id: 'b1', index: { status: 'error', error: 'conecte a OpenAI de quem salvou a base (Visão da agência → Configurações → OpenAI)' } })),
      'Búsqueda por palabras · conecte OpenAI de quien guardó la base (Vista de la agencia → Configuración → OpenAI) Indexar de nuevo');
  } finally { setLanguage('pt'); }
});

test('The Activity tab names the search of each run and the editor asks to publish again an unindexed agent', async () => {
  const { retrievalLabels } = await import('../ui/ai-data.js');
  const { needsReindex } = await import('../ui/agents-data.js');
  const { default: es } = await import('../ui/locales/es.js');
  assert.deepEqual(retrievalLabels, { hybrid: 'Busca por significado', lexical: 'Busca por palavras', all: 'Base inteira' });
  for (const label of Object.values(retrievalLabels)) assert.ok(es[label], `${label} sem espanhol`);

  const knowledge = [{ title: 'Garantia', text: 'Um ano de garantia.' }];
  const agent = published => ({ id: 'a1', published });
  assert.equal(needsReindex(agent(null)), false);
  assert.equal(needsReindex(agent({ keyed: true, knowledge: [] })), false, 'no pasted sources, nothing to index');
  assert.equal(needsReindex(agent({ keyed: true, knowledge })), true, 'published before the feature');
  assert.equal(needsReindex(agent({ keyed: true, knowledge, index: { status: 'error', error: 'x' } })), true);
  assert.equal(needsReindex(agent({ keyed: true, knowledge, index: { status: 'pending' } })), false);
  assert.equal(needsReindex(agent({ keyed: true, knowledge, index: { status: 'ready', chunks: 1 } })), false);
  assert.equal(needsReindex(agent({ knowledge })), true, 'published before the key and the index: publishing again makes a version with both');
});
