// Regras puras das execuções dos workflows (ui/workflow-runs-data.js): arquivar, resumir, paginar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendRunPage, archive, isActive, isProblem, localRunsPage, newestRuns, runPageOf, runPageOptions, runsTotal, storedRun, workflowSummary } from '../ui/workflow-runs-data.js';

const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const run = (id, status, workflowId, contactId, extra = {}) => ({ id, status, workflowId, contactId, created: new Date(T0).toISOString(), results: [], graph: { nodes: [] }, ...extra });
// What ui/automation.js counted before this change, for the same runs.
const legacySummary = runs => {
  const map = new Map();
  for (const r of runs) {
    const x = map.get(r.workflowId) || { total: 0, active: 0, review: false };
    x.total++;
    if (['Running', 'Waiting'].includes(r.status)) x.active++;
    if (r.status === 'Failed' || r.results?.some(result => /: (no linked contact|sem contato|erro: .*|campo removido|campo inválido)$/.test(result))) x.review = true;
    map.set(r.workflowId, x);
  }
  return map;
};

test('archive moves finished runs into the counters and out of the document', () => {
  const s = { runs: [run('a', 'Completed', 'w1', 'c1'), run('b', 'Failed', 'w1', 'c2'), run('c', 'Waiting', 'w1', 'c3')], workflows: [{ id: 'w1', allowReentry: false }] };
  archive(s, s.runs.filter(r => !isActive(r)));
  assert.deepEqual(s.runs.map(r => r.id), ['c']);
  assert.equal(s.workflowStats.w1.done, 2);
  assert.equal(s.workflowStats.w1.problems, 1);
  assert.deepEqual(s.workflowEntered.w1.sort(), ['c1', 'c2']);
});

test('archive keeps entered contacts unique and ignores workflows that allow reentry', () => {
  const s = { runs: [run('a', 'Completed', 'w1', 'c1'), run('b', 'Completed', 'w1', 'c1'), run('c', 'Completed', 'w2', 'c1')], workflows: [{ id: 'w1', allowReentry: false }, { id: 'w2', allowReentry: true }] };
  archive(s, [...s.runs]);
  assert.deepEqual(s.workflowEntered.w1, ['c1']);
  assert.equal(s.workflowEntered.w2, undefined);
  assert.equal(s.workflowStats.w2.done, 1);
  assert.equal(s.workflowStats.w1.lastAt, new Date(T0).toISOString());
});

test('workflowSummary matches what the screen counted before, with or without archived runs', () => {
  const runs = [
    run('a', 'Completed', 'w1', 'c1'), run('b', 'Failed', 'w1', 'c2'), run('c', 'Waiting', 'w1', 'c3'), run('d', 'Running', 'w1', 'c4'),
    run('e', 'Completed', 'w2', 'c1', { results: ['Enviar: sem contato'] }), run('f', 'Completed', 'w2', 'c2'), run('g', 'Completed', 'w3', 'c3')
  ];
  const whole = workflowSummary({ runs: structuredClone(runs), workflows: [] });
  assert.deepEqual(whole, legacySummary(runs));
  const half = { runs: structuredClone(runs), workflows: [{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }] };
  archive(half, half.runs.filter(r => !isActive(r) && r.id !== 'g'));
  assert.ok(half.runs.length < runs.length);
  assert.deepEqual(workflowSummary(half), legacySummary(runs));
  assert.deepEqual(workflowSummary({ runs: [] }), new Map());
});

test('storedRun drops graph and keeps everything else', () => {
  const stored = storedRun(run('a', 'Completed', 'w1', 'c1', { extra: 1 }));
  assert.equal('graph' in stored, false);
  assert.equal(stored.extra, 1);
  assert.equal(stored.status, 'Completed');
  assert.equal(storedRun({ id: 'x', created: 'lixo' }).created, new Date(Date.parse(storedRun({ id: 'x', created: 'lixo' }).created)).toISOString());
});

test('runPageOptions rejects a malformed cursor with 400', () => {
  assert.throws(() => runPageOptions({ before: 'x' }), { status: 400, code: 'BAD_CURSOR' });
  const options = runPageOptions({ workflowId: 'w1', status: 'nonsense', before: '2026-12-01T10:00:00.000Z_abc', limit: 9999 });
  assert.deepEqual(options.cursor, { created: '2026-12-01T10:00:00.000Z', id: 'abc' });
  assert.equal(options.limit, 100);
  assert.equal(runPageOptions({ status: 'problem' }).status, 'problem');
  assert.equal(runPageOptions({ status: 'Failed' }).status, 'Failed');
});

test('runPageOf cuts the extra row and points to the next page', () => {
  const rows = [1, 2, 3, 4].map(n => run(`r${n}`, 'Completed', 'w1', 'c1'));
  const page = runPageOf(rows, 3);
  assert.equal(page.runs.length, 3);
  assert.equal(page.next, `${rows[2].created}_r3`);
  assert.equal(runPageOf(rows.slice(0, 2), 3).next, '');
});

test('localRunsPage pages newest first and filters by workflow, contact and status', () => {
  const runs = Array.from({ length: 7 }, (_, n) => run(`r${n}`, n === 4 ? 'Failed' : 'Completed', n % 2 ? 'w2' : 'w1', n < 3 ? 'c1' : 'c2'));
  const s = { runs };
  const seen = [];
  let before = '';
  for (let guard = 0; guard < 10; guard++) {
    const page = localRunsPage(s, { limit: 3, before });
    assert.ok(page.runs.length <= 3);
    seen.push(...page.runs.map(r => r.id));
    if (!page.next) break;
    before = page.next;
  }
  assert.equal(seen.length, 7);
  assert.equal(new Set(seen).size, 7);
  assert.deepEqual(localRunsPage(s, { workflowId: 'w2' }).runs.map(r => r.workflowId), ['w2', 'w2', 'w2']);
  assert.equal(localRunsPage(s, { contactId: 'c1' }).runs.length, 3);
  assert.deepEqual(localRunsPage(s, { status: 'problem' }).runs.map(r => r.id), ['r4']);
  assert.equal(localRunsPage(s, { status: 'Completed' }).runs.length, 6);
  const mixed = { runs: [run('a', 'Running', 'w1', 'c1'), run('b', 'Waiting', 'w1', 'c1'), run('c', 'Completed', 'w1', 'c1')] };
  assert.equal(localRunsPage(mixed, { status: 'active' }).runs.length, 2);
});

test('runs without a valid created date do not break paging or archiving', () => {
  const s = { runs: [run('a', 'Completed', 'w1', 'c1', { created: undefined }), run('b', 'Completed', 'w1', 'c2', { created: 'lixo' }), run('c', 'Completed', 'w1', 'c3')], workflows: [] };
  const first = localRunsPage(s, { limit: 2 });
  assert.equal(first.runs[0].id, 'c');
  assert.match(first.next, /^\d{4}-\d\d-\d\dT[\d:.]+Z_/);
  const second = localRunsPage(s, { limit: 2, before: first.next });
  assert.equal(first.runs.length + second.runs.length, 3);
  archive(s, [...s.runs]);
  assert.equal(s.workflowStats.w1.done, 3);
  assert.equal(s.workflowStats.w1.lastAt, new Date(T0).toISOString());
});

test('screen totals stay the same after half the runs are archived', () => {
  const runs = [
    run('a', 'Completed', 'w1', 'c1'), run('b', 'Failed', 'w1', 'c2'), run('c', 'Waiting', 'w1', 'c3'), run('d', 'Running', 'w2', 'c4'),
    run('e', 'Completed', 'w2', 'c1'), run('f', 'Canceled', 'w2', 'c2'), run('g', 'Completed', 'w3', 'c3'), run('h', 'Completed', 'w3', 'c4')
  ];
  const before = { runs: structuredClone(runs), workflows: [] };
  const after = { runs: structuredClone(runs), workflows: [{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }] };
  archive(after, after.runs.filter(r => !isActive(r)).slice(0, 3));
  assert.equal(after.runs.length, runs.length - 3);
  const screen = s => {
    const summary = workflowSummary(s);
    // Overview cards, the workflow list columns, the "Revisar" tab, Relatórios and the agency panel.
    return { total: [...summary.values()].reduce((n, row) => n + row.total, 0), active: s.runs.filter(isActive).length,
      review: [...summary].filter(([, row]) => row.review).map(([id]) => id).sort(), panel: runsTotal(s), rows: Object.fromEntries(summary) };
  };
  assert.deepEqual(screen(after), screen(before));
  assert.equal(runsTotal(before), runs.length);
  assert.equal(runsTotal(after), runs.length);
  assert.equal(runsTotal({}), 0);
});

test('appendRunPage skips runs already shown when one moved from the document to the table between pages', () => {
  const first = [run('a', 'Waiting', 'w1', 'c1'), run('b', 'Completed', 'w1', 'c2')];
  // "b" was in the document on page 1; by page 2 it was drained into the table and comes again.
  const second = [run('b', 'Completed', 'w1', 'c2'), run('c', 'Completed', 'w1', 'c3')];
  assert.deepEqual(appendRunPage(first, second).map(r => r.id), ['a', 'b', 'c']);
  assert.deepEqual(appendRunPage([], second).map(r => r.id), ['b', 'c']);
  assert.deepEqual(appendRunPage(first, []).map(r => r.id), ['a', 'b']);
});

test('newestRuns reads page 1 by date: an old Waiting run from the document goes below newer finished ones', () => {
  const at = minutes => new Date(T0 + minutes * 60000).toISOString();
  // Page 1 as the route sends it: the document runs first, then the table rows.
  const page = [run('w', 'Waiting', 'w1', 'c1', { created: at(0) }), run('a', 'Completed', 'w1', 'c2', { created: at(30) }),
    run('c', 'Completed', 'w1', 'c3', { created: at(20) }), run('b', 'Completed', 'w1', 'c4', { created: at(20) }), run('z', 'Completed', 'w1', 'c5', { created: 'never' })];
  assert.deepEqual(newestRuns(page).map(r => r.id), ['a', 'c', 'b', 'w', 'z']);
  assert.deepEqual(newestRuns([...page].reverse()).map(r => r.id), ['a', 'c', 'b', 'w', 'z']);
  assert.deepEqual(page.map(r => r.id), ['w', 'a', 'c', 'b', 'z'], 'the list given is not changed');
  assert.deepEqual(newestRuns(page).slice(0, 2).map(r => r.id), ['a', 'c']);
});
