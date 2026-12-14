// GET /api/workflows/runs: o histórico de execuções (ativas do documento primeiro, depois a tabela), sem o grafo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../model.mjs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';

const iso = ms => new Date(ms).toISOString();
const NOW = Date.now();
const run = (id, status, extra = {}) => ({ id, name: 'Fluxo', workflowId: 'w1', contactId: 'c1', status, created: iso(NOW - 60 * 86400000 + id.charCodeAt(0) * 1000),
  results: [], steps: 1, graph: { nodes: [{ id: 'n1' }] }, ...extra });

async function serve(t, { runs = [], table = [], wrap = s => s } = {}) {
  const base = createSqliteStore(':memory:');
  base.insert('demo', Object.assign(blank(), { runs, workflows: [{ id: 'w1', name: 'Fluxo', allowReentry: true }] }));
  if (table.length) await base.runs.append('demo', table);
  const store = wrap(base);
  const { server, host, ready } = makeServer({ store, auth: null, allowLocalAccess: true, port: 0, socialScheduler: false });
  await ready;
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://${host}:${server.address().port}`;
  return { store: base, url, get: async path => { const r = await fetch(url + path); return { status: r.status, headers: r.headers, body: await r.json().catch(() => ({})) }; } };
}
const ids = rows => rows.map(r => r.id);

test('the route lists active runs first, then archived, without repeating an id', async t => {
  // 'd' finished a minute ago: still in the document (grace) and, by another server, already in the table.
  const recent = iso(NOW - 60_000);
  const { get } = await serve(t, {
    runs: [run('a', 'Running', { created: iso(NOW - 1000) }), run('d', 'Completed', { created: recent, finished: recent })],
    table: [run('b', 'Completed'), run('c', 'Completed'), run('d', 'Completed', { created: recent, finished: recent })]
  });
  const page = await get('/api/workflows/runs?workspace=demo');
  assert.equal(page.status, 200);
  assert.deepEqual(ids(page.body.runs), ['a', 'd', 'c', 'b']);
  assert.equal(new Set(ids(page.body.runs)).size, 4);
  assert.ok(page.body.runs.every(r => !('graph' in r)), 'the graph never goes to the list');
  assert.equal(page.body.partial, undefined);
});

test('the route without the table pages the document', async t => {
  const { get } = await serve(t, { runs: ['a', 'b', 'c'].map(id => run(id, 'Completed')), wrap: s => ({ ...s, runs: undefined }) });
  const first = await get('/api/workflows/runs?workspace=demo&limit=2');
  assert.deepEqual(ids(first.body.runs), ['c', 'b']);
  assert.ok(first.body.next);
  const second = await get(`/api/workflows/runs?workspace=demo&limit=2&before=${encodeURIComponent(first.body.next)}`);
  assert.deepEqual(ids(second.body.runs), ['a']);
  assert.equal(second.body.next, '');
  assert.ok(first.body.runs.every(r => !('graph' in r)));
});

test('the route with the table failing (500) answers the document with partial: true', async t => {
  const { get } = await serve(t, { runs: [run('a', 'Running', { created: iso(NOW - 1000) })],
    wrap: s => ({ ...s, runs: { ...s.runs, page: async () => { throw Object.assign(new Error('boom'), { status: 500 }); } } }) });
  const originalError = console.error; console.error = () => {};
  try {
    const page = await get('/api/workflows/runs?workspace=demo');
    assert.equal(page.status, 200);
    assert.equal(page.body.partial, true);
    assert.deepEqual(ids(page.body.runs), ['a']);
  } finally { console.error = originalError; }
});

test('an empty, absent or huge limit is clamped to a page', async t => {
  const { get } = await serve(t, { table: ['a', 'b', 'c'].map(id => run(id, 'Completed')) });
  for (const q of ['', '&limit=', '&limit=0', '&limit=abc', '&limit=999999']) {
    const page = await get(`/api/workflows/runs?workspace=demo${q}`);
    assert.equal(page.status, 200, q);
    assert.deepEqual(ids(page.body.runs), ['c', 'b', 'a'], q);
  }
});

test('a bad cursor answers 400 with code BAD_CURSOR and requestId', async t => {
  const { get } = await serve(t);
  const page = await get('/api/workflows/runs?workspace=demo&before=lixo');
  assert.equal(page.status, 400);
  assert.equal(page.body.code, 'BAD_CURSOR');
  assert.match(page.body.requestId, /^[0-9a-f]{12}$/);
  assert.equal(page.body.requestId, page.headers.get('x-request-id'));
});

test('a user without the automation module gets 403', async t => {
  const people = { dona: { id: 'u1', email: 'dona@agencia.test', name: 'Dona' }, vendas: { id: 'u3', email: 'vendas@agencia.test', name: 'Vendas' } };
  const store = createSqliteStore(':memory:');
  const auth = { user: async req => people[req.headers['x-test-user']] || null, hasSession: req => Boolean(people[req.headers['x-test-user']]), session: async req => people[req.headers['x-test-user']] || null };
  const { server, host, ready } = makeServer({ store, auth, agencyOwnerId: 'root-owner', allowLocalAccess: false, port: 0, socialScheduler: false });
  await ready;
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, who, body) => {
    const r = await fetch(base + path, body === undefined ? { headers: { 'x-test-user': who } }
      : { method: 'POST', headers: { 'x-test-user': who, 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  assert.equal((await call('/api/agency', 'dona')).status, 200);
  const ws = (await call('/api/workspaces', 'dona', { name: 'Estúdio' })).body.id;
  const member = { first: 'Pessoa', last: 'Equipe', email: 'vendas@agencia.test', role: 'Account User', loginEnabled: true, accounts: [ws], permissionMode: 'restricted', permissions: ['contacts'] };
  assert.equal((await call('/api/agency/action', 'dona', { type: 'save', key: 'users', data: member })).status, 200);
  await store.change('agency-u1', state => { for (const row of state.users) delete row.invitePending; });
  assert.equal((await call(`/api/workflows/runs?workspace=${ws}`, 'vendas')).status, 403);
  assert.equal((await call(`/api/workflows/runs?workspace=${ws}`, 'dona')).status, 200);
});

test('the cron applies a queued contact erase even when the sub-account has no active workflow (LGPD)', async t => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron-test';
  t.after(() => { process.env.CRON_SECRET = previous || ''; });
  const { store, url } = await serve(t, { table: [run('a', 'Completed', { contactId: 'c9' })] });
  store.change('demo', s => { s.runsOutbox = [{ id: 'op1', from: 'c9', to: '' }]; });
  const answer = await fetch(`${url}/api/social/cron`, { headers: { Authorization: 'Bearer cron-test' } });
  assert.equal(answer.status, 200);
  const [row] = (await store.runs.page('demo', {})).runs;
  assert.equal(row.contactId, '', 'the archived run lost the contact');
  assert.deepEqual(store.load('demo').runsOutbox, []);
});
