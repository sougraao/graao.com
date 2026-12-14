// Execuções terminadas dos workflows em tabela própria: os dois bancos (SQLite local, Supabase com fetch simulado) e a cópia do SQLite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { copyWorkflowRuns, createSqliteStore, createSupabaseStore } from '../storage.mjs';

const iso = ms => new Date(ms).toISOString();
const run = (n, extra = {}) => ({ id: `run-${String(n).padStart(4, '0')}`, workflowId: 'w1', contactId: 'c1', status: 'Completed', created: iso(Date.UTC(2026, 10, 1) + n * 1000),
  finished: iso(Date.UTC(2026, 10, 1) + n * 1000 + 500), results: ['Enviou e-mail: ok'], graph: { nodes: [] }, ...extra });
const ids = page => page.runs.map(r => r.id);

test('SQLite: one row per id, separated by sub-account, without the graph', async () => {
  const { runs } = createSqliteStore(':memory:');
  await runs.append('demo', [run(1), run(2)]);
  await runs.append('demo', [run(2, { status: 'Failed' }), run(3)]);
  await runs.append('outra', [run(4)]);
  const page = await runs.page('demo');
  assert.deepEqual(ids(page), [run(3).id, run(2).id, run(1).id], 'newest first, no duplicates');
  assert.equal(page.runs[1].status, 'Completed', 'the first copy of an id is kept');
  assert.equal('graph' in page.runs[0], false);
  assert.deepEqual(ids(await runs.page('outra')), [run(4).id]);
});

test('SQLite: pages follow the cursor without skipping runs created in the same instant', async () => {
  const { runs } = createSqliteStore(':memory:');
  const created = iso(Date.now());
  await runs.append('demo', Array.from({ length: 7 }, (_, n) => run(n, { created })));
  const seen = [];
  for (let before = ''; ;) {
    const page = await runs.page('demo', { limit: 3, before });
    seen.push(...ids(page));
    if (!page.next) break;
    before = page.next;
  }
  assert.equal(seen.length, 7);
  assert.equal(new Set(seen).size, 7);
});

test("SQLite: filters by workflowId, contactId and status ('active' never shows in the table; 'problem' = Failed or an error result)", async () => {
  const { runs } = createSqliteStore(':memory:');
  await runs.append('demo', [run(1), run(2, { workflowId: 'w2' }), run(3, { contactId: 'c2' }), run(4, { status: 'Failed', results: [] }),
    run(5, { results: ['Enviar WhatsApp: erro: sem saldo'] }), run(6, { status: 'Cancelled' })]);
  assert.deepEqual(ids(await runs.page('demo', { workflowId: 'w2' })), [run(2).id]);
  assert.deepEqual(ids(await runs.page('demo', { contactId: 'c2' })), [run(3).id]);
  assert.deepEqual(ids(await runs.page('demo', { status: 'problem' })), [run(5).id, run(4).id]);
  assert.deepEqual(ids(await runs.page('demo', { status: 'Cancelled' })), [run(6).id]);
  assert.deepEqual(ids(await runs.page('demo', { status: 'active' })), []);
  await assert.rejects(runs.page('demo', { before: 'lixo' }), { code: 'BAD_CURSOR' });
});

test("SQLite: contact(ws, 'c1', '') clears contact_id and data.contactId; contact(ws, 'c1', 'c9') reassigns", async () => {
  const { runs } = createSqliteStore(':memory:');
  await runs.append('demo', [run(1), run(2, { contactId: 'c2' })]);
  await runs.append('outra', [run(3)]);
  await runs.contact('demo', 'c1', 'c9');
  assert.deepEqual((await runs.page('demo', { contactId: 'c9' })).runs.map(r => [r.id, r.contactId]), [[run(1).id, 'c9']]);
  assert.deepEqual(ids(await runs.page('demo', { contactId: 'c1' })), []);
  await runs.contact('demo', 'c9', '');
  const all = (await runs.page('demo')).runs;
  assert.deepEqual(all.map(r => r.contactId), ['c2', '']);
  assert.deepEqual(ids(await runs.page('outra', { contactId: 'c1' })), [run(3).id], 'other sub-accounts are untouched');
});

test('SQLite: prune drops rows older than the date; removeWorkspace drops a sub-account', async () => {
  const { runs } = createSqliteStore(':memory:');
  await runs.append('demo', [run(1, { created: '2025-01-01T00:00:00.000Z' }), run(2, { created: '2026-06-01T00:00:00.000Z' })]);
  await runs.append('outra', [run(3)]);
  await runs.prune('2026-01-01T00:00:00.000Z');
  assert.deepEqual(ids(await runs.page('demo')), [run(2).id]);
  await runs.removeWorkspace('demo');
  assert.deepEqual(ids(await runs.page('demo')), []);
  assert.deepEqual(ids(await runs.page('outra')), [run(3).id]);
});

const supabase = request => createSupabaseStore({ projectUrl: 'https://test.supabase.co', publishableKey: 'k', storageKey: 'a'.repeat(64), request });

test('Supabase (simulated fetch): append sends batches of 500 and ignores duplicates; page, contact and prune use the table', async () => {
  const calls = [];
  const { runs } = supabase(async (url, options) => {
    calls.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), method: options.method, body: options.body && JSON.parse(options.body), headers: options.headers });
    if (options.method === 'GET') return Response.json([3, 2, 1].map(n => ({ data: storedOf(run(n)) })));
    return new Response(null, { status: options.method === 'POST' ? 201 : 204 });
  });
  const storedOf = ({ graph, ...rest }) => rest;
  await runs.append('demo', Array.from({ length: 501 }, (_, n) => run(n + 1)).concat(run(900, { status: 'Failed', finished: 'x', results: [] })));
  assert.deepEqual(calls.map(c => c.body.length), [500, 2]);
  assert.equal(calls[0].path, '/rest/v1/go_workflow_runs');
  assert.equal(calls[0].query.on_conflict, 'workspace,id');
  assert.match(calls[0].headers.Prefer, /resolution=ignore-duplicates/);
  assert.deepEqual(Object.keys(calls[0].body[0]).sort(), ['contact_id', 'created_at', 'data', 'finished_at', 'id', 'problem', 'status', 'workflow_id', 'workspace']);
  assert.equal(calls[0].body[0].problem, false);
  assert.equal(calls[0].body[0].finished_at, run(1).finished);
  const failed = calls[1].body[1];
  assert.deepEqual([failed.problem, failed.finished_at, 'graph' in failed.data], [true, null, false]);
  calls.length = 0;
  const before = `2026-11-20T10:00:00.000Z_${run(9).id}`;
  const page = await runs.page('demo', { workflowId: 'w1', contactId: 'c1', status: 'problem', limit: 2, before });
  assert.deepEqual(calls[0].query, { select: 'data', workspace: 'eq.demo', workflow_id: 'eq.w1', contact_id: 'eq.c1', problem: 'eq.true', order: 'created_at.desc,id.desc', limit: '3',
    or: `(created_at.lt."2026-11-20T10:00:00.000Z",and(created_at.eq."2026-11-20T10:00:00.000Z",id.lt."${run(9).id}"))` });
  assert.equal(page.runs.length, 2);
  assert.equal(page.next, `${page.runs[1].created}_${page.runs[1].id}`);
  await runs.page('demo', { status: 'active' });
  assert.equal(calls[1].query.status, 'in.(Running,Waiting)');
  await runs.page('demo', { status: 'Cancelled' });
  assert.equal(calls[2].query.status, 'eq.Cancelled');
  await runs.contact('demo', 'c1', '');
  assert.deepEqual([calls[3].path, calls[3].method, calls[3].body], ['/rest/v1/rpc/go_workflow_runs_contact', 'POST', { p_workspace: 'demo', p_from: 'c1', p_to: '' }]);
  await runs.prune('2025-11-01T00:00:00.000Z');
  assert.deepEqual([calls[4].method, calls[4].query], ['DELETE', { created_at: 'lt.2025-11-01T00:00:00.000Z' }]);
  await runs.removeWorkspace('demo');
  assert.deepEqual([calls[5].method, calls[5].query], ['DELETE', { workspace: 'eq.demo' }]);
  assert.ok(calls.every(call => call.headers['X-Go-Storage-Key'] === 'a'.repeat(64)));
});

test('Supabase (simulated fetch): a missing table becomes runs_unavailable and is remembered for 5 minutes', async () => {
  for (const code of ['PGRST205', 'PGRST202', '42501']) {
    let calls = 0, at = 1_000_000;
    const { runs } = createSupabaseStore({ projectUrl: 'https://test.supabase.co', publishableKey: 'k', storageKey: 'a'.repeat(64), clock: () => at,
      async request() { calls++; return Response.json({ code }, { status: code === '42501' ? 401 : 404 }); } });
    await assert.rejects(runs.append('demo', [run(1)]), { code: 'runs_unavailable' });
    await assert.rejects(runs.page('demo'), { code: 'runs_unavailable' });
    assert.equal(calls, 1, `${code}: remembered`);
    at += 6 * 60_000;
    await assert.rejects(runs.contact('demo', 'a', 'b'), { code: 'runs_unavailable' });
    assert.equal(calls, 2, `${code}: checked again after five minutes`);
  }
});

test('copyWorkflowRuns copies every row to another store and says how many', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'graao-runs-'));
  const source = createSqliteStore(join(dir, 'go.sqlite'));
  await source.runs.append('demo', [run(1), run(2, { status: 'Failed', results: [] })]);
  await source.runs.append('outra', [run(3)]);
  const target = createSqliteStore(':memory:');
  const db = new DatabaseSync(join(dir, 'go.sqlite'), { readOnly: true });
  assert.equal(await copyWorkflowRuns(db, target), 3);
  db.close();
  assert.deepEqual(ids(await target.runs.page('demo')), [run(2).id, run(1).id]);
  assert.deepEqual(ids(await target.runs.page('demo', { status: 'problem' })), [run(2).id]);
  assert.deepEqual(ids(await target.runs.page('outra')), [run(3).id]);
  const old = new DatabaseSync(':memory:');
  assert.equal(await copyWorkflowRuns(old, target), 0);
  old.close();
  source.close?.();
  rmSync(dir, { recursive: true, force: true });
});

test("contact with an empty 'from', or 'from' equal to 'to', changes nothing (SQLite) and calls nothing (Supabase)", async () => {
  const { runs } = createSqliteStore(':memory:');
  await runs.append('demo', [run(1), run(2, { contactId: '' })]);
  await runs.contact('demo', '', 'c9');
  await runs.contact('demo', 'c1', 'c1');
  assert.deepEqual((await runs.page('demo')).runs.map(r => [r.id, r.contactId]), [[run(2).id, ''], [run(1).id, 'c1']], 'contactless runs are not stamped');
  let calls = 0;
  const remote = supabase(async () => { calls++; return new Response(null, { status: 204 }); }).runs;
  await remote.contact('demo', '', 'c9');
  await remote.contact('demo', 'c1', 'c1');
  assert.equal(calls, 0);
});
