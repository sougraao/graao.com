// Vetores das bases de conhecimento dos agentes (store.knowledge): SQLite e Supabase com `request` falso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSqliteStore, createSupabaseStore } from '../storage.mjs';

const chunk = (id, baseId, embedding, extra = {}) => ({ id, baseId, sourceId: 's1', ord: 0, hash: `h-${id}`, model: 'm1', embedding, ...extra });
const supabase = request => createSupabaseStore({ projectUrl: 'https://test.supabase.co', publishableKey: 'k', storageKey: 'a'.repeat(64), request }).knowledge;

test('SQLite: search ranks by cosine, respects bases and model', async () => {
  const { knowledge } = createSqliteStore(':memory:');
  await knowledge.upsert('ws', [chunk('b1:s1:0', 'b1', [1, 0, 0]), chunk('b1:s1:1', 'b1', [0, 1, 0]), chunk('b2:s1:0', 'b2', [0, 1, 0.1]), chunk('b1:s1:2', 'b1', [0, 1, 0], { model: 'm2' })]);
  const found = await knowledge.search('ws', { bases: ['b1', 'b2'], embedding: [0, 1, 0], model: 'm1', limit: 5 });
  assert.deepEqual(found.map(r => r.id), ['b1:s1:1', 'b2:s1:0', 'b1:s1:0']);
  assert.ok(Math.abs(found[0].similarity - 1) < 1e-6);
  assert.deepEqual(Object.keys(found[0]).sort(), ['baseId', 'hash', 'id', 'similarity']);
  assert.deepEqual((await knowledge.search('ws', { bases: ['b2'], embedding: [0, 1, 0], model: 'm1', limit: 5 })).map(r => r.id), ['b2:s1:0']);
  assert.equal((await knowledge.search('ws', { bases: ['b1', 'b2'], embedding: [0, 1, 0], model: 'm1', limit: 1 })).length, 1);
  assert.deepEqual(await knowledge.search('outra', { bases: ['b1'], embedding: [0, 1, 0], model: 'm1', limit: 5 }), []);
});

test('SQLite: upsert replaces, list, removeBase keeps listed ids, removeWorkspace is scoped', async () => {
  const { knowledge } = createSqliteStore(':memory:');
  await knowledge.upsert('ws', [chunk('b1:s1:0', 'b1', [1, 0]), chunk('b1:s1:1', 'b1', [0, 1]), chunk('b2:s1:0', 'b2', [1, 1])]);
  await knowledge.upsert('ws', [chunk('b1:s1:0', 'b1', [1, 0], { hash: 'novo' })]);
  await knowledge.upsert('outra', [chunk('b1:s1:0', 'b1', [1, 0])]);
  assert.deepEqual((await knowledge.list('ws', 'b1')).sort((a, b) => a.id.localeCompare(b.id)), [{ id: 'b1:s1:0', hash: 'novo', model: 'm1' }, { id: 'b1:s1:1', hash: 'h-b1:s1:1', model: 'm1' }]);
  await knowledge.removeBase('ws', 'b1', ['b1:s1:0']);
  assert.deepEqual((await knowledge.list('ws', 'b1')).map(r => r.id), ['b1:s1:0']);
  assert.equal((await knowledge.list('ws', 'b2')).length, 1);
  await knowledge.removeBase('ws', 'b1');
  assert.deepEqual(await knowledge.list('ws', 'b1'), []);
  await knowledge.removeWorkspace('ws');
  assert.deepEqual(await knowledge.list('ws', 'b2'), []);
  assert.equal((await knowledge.list('outra', 'b1')).length, 1);
});

test('Supabase: a project without the table answers knowledge_unavailable', async () => {
  const knowledge = supabase(async () => Response.json({ code: 'PGRST205' }, { status: 404 }));
  await assert.rejects(knowledge.search('ws', { bases: ['b1'], embedding: [1], model: 'm', limit: 3 }), { code: 'knowledge_unavailable' });
});

test('Supabase: list reads a base past the 1000 rows PostgREST returns per request', async () => {
  const pages = [];
  const ids = Array.from({ length: 1003 }, (_, n) => `b1:s1:${String(n).padStart(4, '0')}`);
  const knowledge = supabase(async url => {
    const query = Object.fromEntries(url.searchParams);
    pages.push(query);
    // The server caps every answer at max-rows = 1000, whatever limit is asked.
    const start = Number(query.offset || 0), size = Math.min(Number(query.limit || 1000), 1000);
    return Response.json(ids.slice(start, start + size).map(id => ({ id, hash: 'h', model: 'm' })));
  });
  const rows = await knowledge.list('ws', 'b1');
  assert.equal(rows.length, 1003);
  assert.deepEqual(rows.map(row => row.id), ids);
  assert.deepEqual(pages.map(query => [query.order, query.limit, query.offset]), [['id.asc', '1000', '0'], ['id.asc', '1000', '1000']]);

  // removeBase sees the stale rows past the first 1000 too.
  pages.length = 0;
  const deletes = [];
  const removing = supabase(async (url, options) => {
    if (options.method === 'DELETE') { deletes.push(url.searchParams.get('id')); return new Response(null, { status: 204 }); }
    const query = Object.fromEntries(url.searchParams), start = Number(query.offset || 0);
    return Response.json(ids.slice(start, start + 1000).map(id => ({ id, hash: 'h', model: 'm' })));
  });
  await removing.removeBase('ws', 'b1', ids.slice(0, 1000));
  assert.deepEqual(deletes, [`in.(${ids.slice(1000).map(id => `"${id}"`).join(',')})`]);
});

test('Supabase: search, upsert, list and removals use the Data API', async () => {
  const calls = [];
  let stale = [];
  const knowledge = supabase(async (url, options) => {
    calls.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), method: options.method, body: options.body && JSON.parse(options.body), headers: options.headers });
    if (url.pathname.endsWith('/rpc/go_kb_search')) return Response.json([{ id: 'b1:s1:0', base_id: 'b1', hash: 'h', similarity: 0.8 }]);
    if (options.method === 'GET') return Response.json([{ id: 'b1:s1:0', hash: 'h', model: 'm' }, ...stale]);
    return new Response(null, { status: options.method === 'POST' ? 201 : 204 });
  });
  assert.deepEqual(await knowledge.search('ws', { bases: ['b1', 'b2'], embedding: [0.1, 0.2], model: 'm', limit: 20 }), [{ id: 'b1:s1:0', baseId: 'b1', hash: 'h', similarity: 0.8 }]);
  assert.deepEqual([calls[0].method, calls[0].path, calls[0].body], ['POST', '/rest/v1/rpc/go_kb_search', { p_workspace: 'ws', p_bases: ['b1', 'b2'], p_embedding: '[0.1,0.2]', p_model: 'm', p_limit: 20 }]);
  const rows = Array.from({ length: 501 }, (_, n) => chunk(`b1:s1:${n}`, 'b1', [0.5, 0.25]));
  await knowledge.upsert('ws', rows);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].path, '/rest/v1/go_kb_chunks');
  assert.equal(calls[1].query.on_conflict, 'workspace,id');
  assert.equal(calls[1].headers.Prefer, 'resolution=merge-duplicates,return=minimal');
  assert.deepEqual([calls[1].body.length, calls[2].body.length], [500, 1]);
  assert.deepEqual(calls[1].body[0], { workspace: 'ws', id: 'b1:s1:0', base_id: 'b1', source_id: 's1', ord: 0, hash: 'h-b1:s1:0', model: 'm1', embedding: '[0.5,0.25]' });
  assert.deepEqual(await knowledge.list('ws', 'b1'), [{ id: 'b1:s1:0', hash: 'h', model: 'm' }]);
  assert.deepEqual(calls[3].query, { select: 'id,hash,model', workspace: 'eq.ws', base_id: 'eq.b1', order: 'id.asc', limit: '1000', offset: '0' });
  await knowledge.removeBase('ws', 'b1', ['b1:s1:0']);
  assert.equal(calls.length, 5, 'nothing stale: only the list call, no delete');
  stale = Array.from({ length: 101 }, (_, n) => ({ id: n === 0 ? 'b1:"x"' : `b1:old:${n}`, hash: 'h', model: 'm' }));
  await knowledge.removeBase('ws', 'b1', ['b1:s1:0']);
  assert.equal(calls.length, 8);
  assert.deepEqual([calls[5].method, calls[6].method, calls[7].method], ['GET', 'DELETE', 'DELETE']);
  assert.deepEqual(calls[6].query, { workspace: 'eq.ws', base_id: 'eq.b1', id: `in.("b1:\\"x\\"",${stale.slice(1, 100).map(r => `"${r.id}"`).join(',')})` });
  assert.deepEqual(calls[7].query, { workspace: 'eq.ws', base_id: 'eq.b1', id: 'in.("b1:old:100")' });
  await knowledge.removeBase('ws', 'b1');
  assert.deepEqual(calls[8].query, { workspace: 'eq.ws', base_id: 'eq.b1' });
  await knowledge.removeWorkspace('ws');
  assert.deepEqual([calls[9].method, calls[9].query], ['DELETE', { workspace: 'eq.ws' }]);
});

test('The migration has no global approximate index: the search is exact over the bases of one sub-account', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../supabase/migrations/20261201120000_go_kb_chunks.sql', import.meta.url), 'utf8');
  const statements = sql.split('\n').filter(line => !line.startsWith('--')).join('\n');
  assert.doesNotMatch(statements, /using\s+(hnsw|ivfflat)/i);
  assert.match(statements, /create index go_kb_chunks_base on public\.go_kb_chunks \(workspace, base_id\);/);
  assert.match(statements, /where c\.workspace = p_workspace and c\.base_id = any \(p_bases\)/);
});
