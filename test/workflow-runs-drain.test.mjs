// Execuções terminadas saem do documento só depois de gravadas na tabela; exclusão e mesclagem de contato chegam à
// tabela pela fila runsOutbox; um contato já arquivado num fluxo sem reentrada continua recusado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceView } from '../authorization.mjs';
import { blank, execute } from '../model.mjs';
import { createSqliteStore } from '../storage.mjs';
import { createRunLog, RUNS_GRACE_MS } from '../workflow-runs.mjs';

const DAY = 86400000;
const iso = ms => new Date(ms).toISOString();
const run = (id, status, extra = {}) => ({ id, name: 'Fluxo', workflowId: 'w1', contactId: 'c1', status, created: iso(Date.UTC(2026, 10, 1) + id.charCodeAt(0) * 1000),
  results: [], steps: 1, graph: { nodes: [] }, ...extra });
const ids = rows => rows.map(row => row.id).sort();

/** A local store with one sub-account; `spy` lets a test break or slow down the table. */
function setup(s, spy = {}) {
  const store = createSqliteStore(':memory:');
  store.insert('demo', s);
  const wrapped = { ...store, runs: { ...store.runs, ...spy } };
  return { store, wrapped, log: createRunLog({ store: wrapped }), table: async query => (await store.runs.page('demo', query)).runs };
}
const withRuns = (runs, workflows = [{ id: 'w1', name: 'Fluxo', allowReentry: false }]) => Object.assign(blank(), { runs, workflows });

test('drain copies finished runs and only then takes them out; active runs stay', async () => {
  const { store, log, table } = setup(withRuns([run('a', 'Completed'), run('b', 'Failed', { contactId: 'c2' }), run('c', 'Waiting'), run('d', 'Running', { contactId: 'c3' })]));
  await log.drain('demo', store.load('demo'));
  assert.deepEqual(ids(await table()), ['a', 'b']);
  assert.ok((await table()).every(row => !('graph' in row)), 'the graph does not go to the table');
  const s = store.load('demo');
  assert.deepEqual(ids(s.runs), ['c', 'd']);
  assert.deepEqual([s.workflowStats.w1.done, s.workflowStats.w1.problems], [2, 1]);
  assert.deepEqual(s.workflowEntered.w1.sort(), ['c1', 'c2']);
});

test('drain with a failing append leaves the document untouched', async () => {
  const before = withRuns([run('a', 'Completed'), run('c', 'Waiting')]);
  before.runsOutbox = [{ id: 'op1', from: 'c9', to: '' }];
  const { store, log, table } = setup(before, { append: async () => { throw Object.assign(new Error('Supabase 500'), { status: 500 }); } });
  const snapshot = JSON.stringify(store.load('demo'));
  await assert.rejects(log.drain('demo', store.load('demo')), /Supabase 500/);
  assert.equal(JSON.stringify(store.load('demo')), snapshot);
  assert.deepEqual(await table(), []);
});

test('a contact operation that fails keeps every run and the queue in the document', async () => {
  const before = withRuns([run('a', 'Completed')]);
  before.runsOutbox = [{ id: 'op1', from: 'c1', to: '' }];
  const { store, log } = setup(before, { contact: async () => { throw new Error('rede caiu'); } });
  const snapshot = JSON.stringify(store.load('demo'));
  await assert.rejects(log.drain('demo', store.load('demo')), /rede caiu/);
  assert.equal(JSON.stringify(store.load('demo')), snapshot);
});

test('a run that finishes between the copy and the change leaves on the next drain', async () => {
  let store;
  const ctx = setup(withRuns([run('a', 'Completed'), run('c', 'Waiting')]), {
    async append(workspace, rows) {
      await store.runs.append(workspace, rows);
      // The engine, meanwhile: the waiting run ends.
      store.change('demo', s => { s.runs.find(row => row.id === 'c').status = 'Completed'; });
    }
  });
  store = ctx.store;
  await ctx.log.drain('demo', store.load('demo'));
  assert.deepEqual(ids(store.load('demo').runs), ['c'], 'only what was copied left');
  assert.deepEqual(ids(await ctx.table()), ['a']);
  await ctx.log.drain('demo', store.load('demo'));
  assert.deepEqual(store.load('demo').runs, []);
  assert.deepEqual(ids(await ctx.table()), ['a', 'c']);
  assert.equal(store.load('demo').workflowStats.w1.done, 2);
});

test('drain twice does not duplicate rows nor double the counters', async () => {
  const { store, log, table } = setup(withRuns([run('a', 'Completed'), run('b', 'Failed'), run('c', 'Running')]));
  const stale = store.load('demo');
  // Two servers with the same copy of the document (the cron and the history screen).
  await Promise.all([log.drain('demo', stale), log.drain('demo', structuredClone(stale))]);
  await log.drain('demo', stale);
  assert.deepEqual(ids(await table()), ['a', 'b']);
  const s = store.load('demo');
  assert.deepEqual([s.workflowStats.w1.done, s.workflowStats.w1.problems], [2, 1]);
  assert.deepEqual(s.workflowEntered.w1, ['c1']);
  assert.deepEqual(ids(s.runs), ['c']);
});

test('deleting a contact clears it in the table, in active runs and in workflowEntered', async () => {
  const s = withRuns([]);
  const ana = execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana', email: 'ana@exemplo.test', tags: [], custom: {} } });
  s.runs = [run('a', 'Completed', { contactId: ana }), run('b', 'Running', { contactId: ana }), run('k', 'Completed', { contactId: 'outro' })];
  const { store, log, table } = setup(s);
  await log.drain('demo', store.load('demo'));
  assert.deepEqual(store.load('demo').workflowEntered.w1.sort(), [ana, 'outro'].sort());

  store.change('demo', state => execute(state, { type: 'delete', key: 'contacts', id: ana }));
  let doc = store.load('demo');
  assert.equal(doc.runs.find(row => row.id === 'b').contactId, '', 'the active run loses the contact at once');
  assert.deepEqual(doc.workflowEntered.w1, ['outro']);
  assert.equal(doc.runsOutbox.length, 1);
  assert.deepEqual([doc.runsOutbox[0].from, doc.runsOutbox[0].to], [ana, '']);
  assert.ok(doc.runsOutbox[0].id);

  await log.drain('demo', doc);
  assert.deepEqual(await table({ contactId: ana }), []);
  assert.equal((await table()).find(row => row.id === 'a').contactId, '');
  assert.equal((await table()).find(row => row.id === 'k').contactId, 'outro', 'other contacts are untouched');
  doc = store.load('demo');
  assert.deepEqual(doc.runsOutbox, []);
});

test('a contact deleted after the copy and before the change is cleared on the next drain', async () => {
  const s = withRuns([]);
  const ana = execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana', email: 'ana@exemplo.test', tags: [], custom: {} } });
  s.runs = [run('a', 'Completed', { contactId: ana })];
  let store;
  const ctx = setup(s, {
    async append(workspace, rows) {
      await store.runs.append(workspace, rows);
      store.change('demo', state => execute(state, { type: 'delete', key: 'contacts', id: ana }));
    }
  });
  store = ctx.store;
  await ctx.log.drain('demo', store.load('demo'));
  assert.deepEqual(store.load('demo').workflowEntered.w1 || [], [], 'the deleted contact is not put back in the list');
  assert.equal(store.load('demo').runsOutbox.length, 1, 'the deletion waits for the next drain');
  await ctx.log.drain('demo', store.load('demo'));
  assert.deepEqual(await ctx.table({ contactId: ana }), []);
  assert.deepEqual(store.load('demo').runsOutbox, []);
});

test('merging contacts moves archived runs to the kept contact', async () => {
  const s = blank();
  s.workflows = [{ id: 'w1', name: 'Fluxo', allowReentry: false }];
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Novo lead', active: true, triggers: [{ type: 'contact_created' }], steps: [{ type: 'merge_contact', config: { by: 'phone', keep: 'this' } }] } });
  const first = execute(s, { type: 'save', key: 'contacts', data: { name: 'Rita', phone: '(11) 96666-0000', tags: [], custom: {} } });
  s.runs.push(run('a', 'Completed', { contactId: first }));
  const { store, log, table } = setup(s);
  await log.drain('demo', store.load('demo'));
  assert.deepEqual(ids(await table({ contactId: first })).includes('a'), true);

  let late;
  store.change('demo', state => { late = execute(state, { type: 'save', key: 'contacts', data: { name: 'Rita Lima', phone: '+5511966660000', tags: [], custom: {} } }); });
  let doc = store.load('demo');
  assert.deepEqual(doc.contacts.map(row => row.id), [late], 'the later contact kept');
  assert.deepEqual(doc.workflowEntered.w1, [late]);
  // The merge first; the removal of the duplicate also queues a clean-up, which then finds nothing left.
  assert.deepEqual(doc.runsOutbox.map(op => [op.from, op.to]), [[first, late], [first, '']]);

  await log.drain('demo', doc);
  assert.deepEqual(await table({ contactId: first }), []);
  assert.ok(ids(await table({ contactId: late })).includes('a'));
  doc = store.load('demo');
  assert.deepEqual(doc.runsOutbox, []);
});

test('a contact already archived in a no-reentry workflow is refused again', async () => {
  const s = blank();
  const flow = execute(s, { type: 'save', key: 'workflows', data: { name: 'Boas-vindas', active: true, allowReentry: false, triggers: [{ type: 'contact_tag', config: { change: 'added', tag: 'nunca' } }],
    steps: [{ type: 'add_note', config: { body: 'Olá' } }] } });
  const ana = execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana', email: 'ana@exemplo.test', tags: [], custom: {} } });
  execute(s, { type: 'workflow-enroll', id: flow, data: { contactId: ana } });
  assert.equal(s.runs.find(row => row.workflowId === flow).status, 'Completed');
  const { store, log } = setup(s);
  await log.drain('demo', store.load('demo'), Date.now() + RUNS_GRACE_MS);
  assert.deepEqual(store.load('demo').runs, []);
  assert.throws(() => store.change('demo', state => execute(state, { type: 'workflow-enroll', id: flow, data: { contactId: ana } })), { status: 409 });
  // A workflow that allows reentry still accepts the contact.
  store.change('demo', state => { state.workflows.find(row => row.id === flow).allowReentry = true; });
  assert.ok(store.change('demo', state => execute(state, { type: 'workflow-enroll', id: flow, data: { contactId: ana } })));
});

test('without the table nothing changes and the 20000 cap still applies', async () => {
  const runs = [run('a', 'Completed'), run('c', 'Waiting')];
  const missing = async () => { throw Object.assign(new Error('sem tabela'), { code: 'runs_unavailable' }); };
  for (const spy of [{ append: missing, contact: missing, page: missing, prune: missing }, null]) {
    const s = withRuns(structuredClone(runs));
    s.runsOutbox = [{ id: 'op1', from: 'c1', to: '' }];
    const ctx = setup(s, spy || {});
    if (!spy) ctx.wrapped.runs = undefined;
    const snapshot = JSON.stringify(ctx.store.load('demo'));
    await ctx.log.drain('demo', ctx.store.load('demo'));
    assert.equal(JSON.stringify(ctx.store.load('demo')), snapshot);
    const page = await ctx.log.read('demo', {});
    assert.deepEqual(ids(page.runs), ['a', 'c'], 'the history comes from the document');
    assert.equal(page.partial, undefined);
    await ctx.log.sweep(Date.now());
  }

  const s = blank();
  const flow = execute(s, { type: 'save', key: 'workflows', data: { name: 'Teto', active: true, triggers: [{ type: 'contact_tag', config: { change: 'added', tag: 'nunca' } }], steps: [{ type: 'add_note', config: { body: 'Olá' } }] } });
  const ana = execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana', email: 'ana@exemplo.test', tags: [], custom: {} } });
  s.runs = Array.from({ length: 20000 }, (_, n) => ({ id: `r${n}`, workflowId: 'velho', contactId: '', status: 'Completed', created: iso(Date.UTC(2026, 0, 1) + n), results: [] }));
  execute(s, { type: 'workflow-enroll', id: flow, data: { contactId: ana } });
  assert.equal(s.runs.length, 20000);
  assert.equal(s.runs.at(-1).workflowId, flow);
});

test('read lists the active runs of the document first, then the table, without repeating an id', async () => {
  const { store, log } = setup(withRuns([run('a', 'Completed'), run('b', 'Completed'), run('c', 'Waiting'), run('d', 'Running', { workflowId: 'w2' })]));
  const page = await log.read('demo', {});
  assert.deepEqual(page.runs.map(row => row.id), ['d', 'c', 'b', 'a']);
  assert.deepEqual(ids(store.load('demo').runs), ['c', 'd'], 'reading also drains');
  assert.deepEqual((await log.read('demo', { workflowId: 'w2' })).runs.map(row => row.id), ['d']);
  assert.deepEqual((await log.read('demo', { status: 'active' })).runs.map(row => row.id), ['d', 'c']);
  const first = await log.read('demo', { limit: 1 });
  assert.deepEqual(first.runs.map(row => row.id), ['d', 'c', 'b']);
  const second = await log.read('demo', { limit: 1, before: first.next });
  assert.deepEqual(second.runs.map(row => row.id), ['a'], 'later pages only bring the table');
  await assert.rejects(log.read('demo', { before: 'lixo' }), { code: 'BAD_CURSOR' });
});

test('read: a run copied to the table but still in the document appears once', async () => {
  const s = withRuns([run('a', 'Completed'), run('c', 'Waiting')]);
  const { store, log } = setup(s, {
    // Another server copied 'c' and the change has not reached this document yet: same id in both places.
    async page(workspace, query) { await store.runs.append(workspace, [{ ...run('c', 'Completed') }]); return store.runs.page(workspace, query); }
  });
  const page = await log.read('demo', {});
  assert.deepEqual(page.runs.map(row => row.id), ['c', 'a']);
});

test('read with the table failing answers the document with partial: true', async () => {
  const { log } = setup(withRuns([run('a', 'Completed'), run('c', 'Waiting')]), { page: async () => { throw Object.assign(new Error('Supabase 503'), { status: 503 }); } });
  const page = await log.read('demo', {});
  assert.equal(page.partial, true);
  assert.deepEqual(page.runs.map(row => row.id), ['c'], 'what is still in the document');
});

test('sweep runs once per day and drops rows past 365 days', async () => {
  const now = Date.UTC(2026, 11, 9, 12);
  const calls = [];
  const { store, log, table } = setup(withRuns([]), { async prune(before) { calls.push(before); return store.runs.prune(before); } });
  await store.runs.append('demo', [run('a', 'Completed', { created: iso(now - 400 * DAY) }), run('b', 'Completed', { created: iso(now - 10 * DAY) })]);
  await log.sweep(now);
  await log.sweep(now + 60_000);
  assert.deepEqual(calls, [iso(now - 365 * DAY)]);
  assert.deepEqual(ids(await table()), ['b']);
  await log.sweep(now + DAY);
  assert.equal(calls.length, 2);
});

test('a finished run with a delivery in flight waits RUNS_GRACE_MS in the document and leaves with the result line', async () => {
  const now = Date.UTC(2026, 11, 9, 12);
  const fresh = run('e', 'Completed', { created: iso(now - 60_000), finished: iso(now - 1000), results: ['Enviar e-mail: na fila'] });
  const { store, log, table } = setup(withRuns([fresh]));
  await log.drain('demo', store.load('demo'), now);
  assert.deepEqual(ids(store.load('demo').runs), ['e'], 'just finished: stays');
  assert.deepEqual(await table(), []);
  // The background delivery answers after the run finished.
  store.change('demo', s => execute(s, { type: 'workflow-outbox-result', data: { results: [{ runId: 'e', kind: 'email', text: 'erro: caixa cheia' }] } }));
  await log.drain('demo', store.load('demo'), now + RUNS_GRACE_MS - 2000);
  assert.deepEqual(ids(store.load('demo').runs), ['e'], 'still inside the grace');
  await log.drain('demo', store.load('demo'), now + RUNS_GRACE_MS);
  assert.deepEqual(store.load('demo').runs, []);
  const [row] = await table({ status: 'problem' });
  assert.equal(row.id, 'e');
  assert.ok(row.results.includes('E-mail: erro: caixa cheia'));
  assert.equal(store.load('demo').workflowStats.w1.problems, 1);
});

test('a run past the grace drains; without a valid finished date the creation date counts', async () => {
  const now = Date.UTC(2026, 11, 9, 12);
  const { store, table } = setup(withRuns([
    run('a', 'Completed', { created: iso(now - 20 * 60_000), finished: iso(now - RUNS_GRACE_MS - 1000) }),
    run('b', 'Failed', { created: iso(now - 30 * 60_000), finished: 'x' }),
    run('c', 'Canceled', { created: iso(now - 60_000) })
  ]));
  let notified = 0;
  const log2 = createRunLog({ store, notify: id => { if (id === 'demo') notified++; } });
  await log2.drain('demo', store.load('demo'), now);
  assert.deepEqual(ids(await table()), ['a', 'b']);
  assert.deepEqual(ids(store.load('demo').runs), ['c']);
  assert.equal(notified, 1, 'open screens are told once');
  await log2.drain('demo', store.load('demo'), now);
  assert.equal(notified, 1, 'nothing moved, no event');
});

test('a member with only automation sees workflowStats; nobody receives runsOutbox nor workflowEntered', async () => {
  const s = withRuns([]);
  s.workflowStats = { w1: { done: 3, problems: 1, lastAt: '2026-11-01T00:00:00.000Z' } };
  s.workflowEntered = { w1: ['c1'] };
  s.runsOutbox = [{ id: 'op1', from: 'c1', to: '' }];
  const member = workspaceView({ modules: ['automation'] }, s).state, admin = workspaceView({ modules: null }, s).state;
  assert.deepEqual(member.workflowStats, s.workflowStats);
  assert.deepEqual(workspaceView({ modules: ['contacts'] }, s).state.workflowStats, {}, 'without automation: no counters');
  for (const view of [member, admin]) {
    assert.equal('runsOutbox' in view, false);
    assert.equal('workflowEntered' in view, false);
  }
});

test('deleting a contact stamps finished on the canceled run, so it waits the grace like the others', async () => {
  const s = withRuns([]);
  const ana = execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana', email: 'ana@exemplo.test', tags: [], custom: {} } });
  s.runs = [run('w', 'Waiting', { contactId: ana, created: iso(Date.now() - 60 * DAY) })];
  execute(s, { type: 'delete', key: 'contacts', id: ana });
  const [canceled] = s.runs;
  assert.equal(canceled.status, 'Canceled');
  assert.ok(Date.now() - Date.parse(canceled.finished) < 60_000, 'finished is now');
  const { store, log, table } = setup(s);
  await log.drain('demo', store.load('demo'));
  assert.deepEqual(ids(store.load('demo').runs), ['w'], 'just canceled: stays inside the grace');
  assert.deepEqual(await table(), []);
});
