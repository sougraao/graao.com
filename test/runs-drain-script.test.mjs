// Script de passagem das execuções (scripts/runs-drain.mjs): simulação não muda nada; --apply move as terminadas; repetir não move nada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../model.mjs';
import { createSqliteStore } from '../storage.mjs';
import { drainAll, pendingRuns } from '../scripts/runs-drain.mjs';

const NOW = Date.parse('2026-12-10T12:00:00.000Z');
const ago = minutes => new Date(NOW - minutes * 60_000).toISOString();
const run = (id, status, minutes) => ({ id, status, workflowId: 'w1', contactId: 'c1', created: ago(minutes + 1), finished: status === 'Running' ? '' : ago(minutes), results: [], graph: { nodes: [] } });

function setup(t) {
  const store = createSqliteStore(':memory:'); t.after(() => store.close());
  const a = blank('Loja'); a.workflows.push({ id: 'w1', name: 'Fluxo', allowReentry: true });
  a.runs.push(run('r1', 'Completed', 120), run('r2', 'Failed', 60), run('r3', 'Completed', 2), run('r4', 'Running', 300));
  store.insert('loja', a);
  store.insert('vazia', blank('Vazia'));
  store.insert('agency', blank('Agência'));
  const page = async () => (await store.runs.page('loja', { limit: 100 })).runs.map(r => r.id).sort();
  return { store, page };
}

test('pendingRuns counts only finished runs past the grace', () => {
  const state = { runs: [run('a', 'Completed', 120), run('b', 'Completed', 2), run('c', 'Waiting', 500)] };
  assert.equal(pendingRuns(state, NOW), 1);
  assert.equal(pendingRuns({}, NOW), 0);
});

test('dry run changes nothing; --apply moves every finished run; a second --apply moves zero', async t => {
  const { store, page } = setup(t);
  const before = JSON.stringify(await store.load('loja'));
  const dry = await drainAll({ store, dryRun: true, at: NOW, log() {} });
  assert.deepEqual({ accounts: dry.accounts, moved: dry.moved, failed: dry.failed }, { accounts: 2, moved: 2, failed: [] });
  assert.equal(JSON.stringify(await store.load('loja')), before);
  assert.deepEqual(await page(), []);

  const applied = await drainAll({ store, dryRun: false, at: NOW, log() {} });
  assert.equal(applied.moved, 2);
  assert.deepEqual(await page(), ['r1', 'r2']);
  assert.deepEqual((await store.load('loja')).runs.map(r => r.id).sort(), ['r3', 'r4']);

  const again = await drainAll({ store, dryRun: false, at: NOW, log() {} });
  assert.equal(again.moved, 0);
  assert.deepEqual(await page(), ['r1', 'r2']);
});

test('a workspace that fails is logged, the others go on, and the report names it', async t => {
  const { store } = setup(t);
  const b = blank('Outra'); b.runs.push(run('x1', 'Completed', 120)); store.insert('outra', b);
  const append = store.runs.append;
  store.runs.append = async (workspace, rows) => { if (workspace === 'loja') throw new Error('boom'); return append(workspace, rows); };
  const lines = [];
  const report = await drainAll({ store, dryRun: false, at: NOW, log: line => lines.push(line) });
  assert.deepEqual(report.failed, ['loja']);
  assert.equal(report.moved, 1);
  assert.ok(lines.some(line => line.includes('loja') && line.includes('boom')));
});

test('without the runs table the script refuses to pretend', async () => {
  const report = await drainAll({ store: { list: () => [{ id: 'a' }], load: () => ({ runs: [] }) }, dryRun: false, log() {} }).catch(error => error);
  assert.match(String(report.message || report), /tabela|runs/);
});
