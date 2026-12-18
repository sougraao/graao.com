import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSqliteStore, createSupabaseStore } from '../storage.mjs';

// Spec 7.1: a tabela go_production_index, que recebe upsert por key e apaga linhas.
const row = (workspace, demand, extra = {}) => ({ key: `${workspace}:${demand}`, agency_id: 'agency', workspace_id: workspace, demand_id: demand, code: 'D-0001', title: 'Post',
  flow_id: 'flow-post', flow_name: 'Post para redes', kind: 'post', step_id: 'post-pauta', step_name: 'Pauta', phase: 'todo', person_id: 'u1', owner_id: 'owner',
  step_due: '2026-12-07T13:00:00.000Z', due: '2026-12-15T13:00:00.000Z', post_status: 'draft', closed_at: null, updated_at: '2026-12-01T12:00:00.000Z', ...extra });
const keys = page => page.rows.map(r => r.key);

test('upsert troca a linha pela key', async t => {
  const store = createSqliteStore(':memory:'); t.after(() => store.close());
  await store.productionUpsert([row('w1', 'd1'), row('w1', 'd2')]);
  await store.productionUpsert([row('w1', 'd1', { title: 'Novo título', phase: 'doing', step_id: 'post-redacao' })]);
  const { rows, next } = await store.productionList({ agencyId: 'agency', open: false });
  assert.deepEqual(rows.map(r => [r.key, r.title, r.phase]), [['w1:d1', 'Novo título', 'doing'], ['w1:d2', 'Post', 'todo']]);
  assert.equal(next, '');
  assert.deepEqual(rows[0], row('w1', 'd1', { title: 'Novo título', phase: 'doing', step_id: 'post-redacao' }));
  await store.productionUpsert([]);
});

test('remove e replace', async t => {
  const store = createSqliteStore(':memory:'); t.after(() => store.close());
  await store.productionUpsert([row('w1', 'd1'), row('w1', 'd2'), row('w2', 'd1')]);
  await store.productionRemove(['w1:d1', 'w9:nada']);
  assert.deepEqual(keys(await store.productionList({ agencyId: 'agency' })).sort(), ['w1:d2', 'w2:d1']);
  await store.productionReplace('w1', [row('w1', 'd7')]);
  assert.deepEqual(keys(await store.productionList({ agencyId: 'agency' })).sort(), ['w1:d7', 'w2:d1']);
  await store.productionReplace('w2', []);
  assert.deepEqual(keys(await store.productionList({ agencyId: 'agency' })), ['w1:d7']);
  await store.productionRemove([]);
});

test('list filtra por agência, pessoa ou dono, abertas, subcontas; pagina pelo cursor', async t => {
  const store = createSqliteStore(':memory:'); t.after(() => store.close());
  await store.productionUpsert([
    row('w1', 'a', { step_due: '2026-12-03T13:00:00.000Z' }),
    row('w1', 'b', { step_due: '2026-12-02T13:00:00.000Z', person_id: 'u2' }),
    row('w2', 'c', { step_due: '2026-12-02T13:00:00.000Z', owner_id: 'u1' }),
    row('w2', 'd', { phase: 'done', person_id: '', closed_at: '2026-12-01T00:00:00.000Z' }),
    row('w3', 'e', { agency_id: 'agency-2' })
  ]);
  const list = async query => keys(await store.productionList({ agencyId: 'agency', ...query }));
  assert.deepEqual(await list({}), ['w1:b', 'w2:c', 'w1:a'], 'abertas, por prazo da etapa e depois key');
  assert.deepEqual(await list({ open: false }), ['w1:b', 'w2:c', 'w1:a', 'w2:d']);
  assert.deepEqual(await list({ personId: 'u1' }), ['w2:c', 'w1:a']);
  assert.deepEqual(await list({ ownerId: 'u1' }), ['w2:c']);
  assert.deepEqual(await list({ workspaceIds: ['w1'] }), ['w1:b', 'w1:a']);
  assert.deepEqual(await list({ workspaceIds: [] }), [], 'nenhuma subconta liberada: nada');
  assert.deepEqual(keys(await store.productionList({ agencyId: 'agency-2' })), ['w3:e']);
  await assert.rejects(() => store.productionList({ agencyId: 'agency', personId: 'u1', ownerId: 'u1' }), error => error.status === 400);
  const seen = [];
  let after = '', pages = 0;
  do { const page = await store.productionList({ agencyId: 'agency', limit: 2, after }); seen.push(...keys(page)); after = page.next; pages++; } while (after && pages < 9);
  assert.deepEqual(seen, ['w1:b', 'w2:c', 'w1:a']);
  assert.equal(pages, 2);
  await assert.rejects(() => store.productionList({ agencyId: 'agency', after: 'lixo' }), error => error.status === 400);
});

function supabase(answer = () => new Response('[]', { status: 200 })) {
  const calls = [];
  const store = createSupabaseStore({ projectUrl: 'https://abc.supabase.co', publishableKey: 'pk', storageKey: 'a'.repeat(64),
    request: async (url, init) => { calls.push({ url: new URL(url), init }); return answer(new URL(url), init); } });
  return { store, calls };
}

test('No Supabase: upsert com merge, remove, replace e a leitura filtrada', async () => {
  const { store, calls } = supabase(url => new Response(JSON.stringify(url.searchParams.get('select') ? [row('w1', 'a', { step_due: '2026-12-03T13:00:00+00:00', closed_at: null })] : []), { status: 200 }));
  await store.productionUpsert([row('w1', 'a')]);
  const [post] = calls;
  assert.equal(post.url.pathname, '/rest/v1/go_production_index');
  assert.equal(post.init.method, 'POST');
  assert.equal(post.url.searchParams.get('on_conflict'), 'key');
  assert.match(post.init.headers.Prefer, /resolution=merge-duplicates/);
  assert.equal(post.init.headers['X-Go-Storage-Key'], 'a'.repeat(64));
  assert.equal(JSON.parse(post.init.body)[0].key, 'w1:a');
  await store.productionRemove(['w1:a', 'w1:b,"c"']);
  assert.equal(calls[1].init.method, 'DELETE');
  assert.equal(calls[1].url.searchParams.get('key'), 'in.("w1:a","w1:b,\\"c\\"")');
  await store.productionReplace('w1', [row('w1', 'z')]);
  assert.equal(calls[2].init.method, 'DELETE');
  assert.equal(calls[2].url.searchParams.get('workspace_id'), 'eq.w1');
  assert.equal(calls[3].init.method, 'POST');
  const page = await store.productionList({ agencyId: 'agency', workspaceIds: ['w1', 'w2'], personId: 'u1', limit: 1, after: '2026-12-02T13:00:00.000Z|w0:x' });
  const q = calls[4].url.searchParams;
  assert.equal(q.get('agency_id'), 'eq.agency');
  assert.equal(q.get('workspace_id'), 'in.("w1","w2")');
  assert.equal(q.get('person_id'), 'eq.u1');
  assert.equal(q.get('phase'), 'neq.done');
  assert.equal(q.get('order'), 'step_due.asc,key.asc');
  assert.equal(q.get('limit'), '2');
  assert.match(q.get('or'), /step_due\.gt\.2026-12-02T13:00:00\.000Z,and\(step_due\.eq\.2026-12-02T13:00:00\.000Z,key\.gt\."w0:x"\)/);
  assert.equal(page.rows[0].step_due, '2026-12-03T13:00:00.000Z', 'datas voltam em ISO');
  const before = calls.length;
  assert.deepEqual(await store.productionList({ agencyId: 'agency', workspaceIds: [] }), { rows: [], next: '' });
  await store.productionUpsert([]);
  await store.productionRemove([]);
  assert.equal(calls.length, before, 'nada a fazer não chama o banco');
});

test('Supabase sem a tabela: production_unavailable', async () => {
  const { store } = supabase(() => new Response(JSON.stringify({ code: 'PGRST205' }), { status: 404 }));
  await assert.rejects(() => store.productionUpsert([row('w1', 'a')]), error => error.code === 'production_unavailable');
  await assert.rejects(() => store.productionList({ agencyId: 'agency' }), error => error.code === 'production_unavailable');
});

test('A migração cria a tabela, os índices e dá acesso à chave de servidor', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261201130000_go_production_index.sql', import.meta.url), 'utf8');
  assert.match(sql, /create table public\.go_production_index/i);
  for (const index of ['\\(agency_id, person_id, phase, step_due\\)', '\\(agency_id, owner_id, phase, step_due\\)', '\\(workspace_id\\)']) assert.match(sql, new RegExp(index));
  assert.match(sql, /enable row level security/i);
  assert.doesNotMatch(sql, /trigger/i, 'a tabela muda: sem gatilho de imutável');
  const policies = readFileSync(new URL('../supabase/provision-storage.sql', import.meta.url), 'utf8');
  for (const name of ['go_production_read', 'go_production_insert', 'go_production_update', 'go_production_delete']) assert.match(policies, new RegExp(`create policy ${name} on public\\.go_production_index`));
});

test('rows lê linhas por key, abertas e fechadas, só da agência', async t => {
  const store = createSqliteStore(':memory:'); t.after(() => store.close());
  await store.productionUpsert([row('w1', 'a'), row('w1', 'b', { phase: 'done', closed_at: '2026-12-02T12:00:00.000Z' }), row('w2', 'c', { agency_id: 'outra' })]);
  assert.deepEqual((await store.productionRows('agency', ['w1:a', 'w1:b', 'w2:c', 'w9:nada'])).map(r => r.key).sort(), ['w1:a', 'w1:b']);
  assert.deepEqual(await store.productionRows('agency', []), []);
});

test('No Supabase: rows pede as keys da agência', async () => {
  const { store, calls } = supabase(() => new Response(JSON.stringify([row('w1', 'a', { step_due: '2026-12-03T13:00:00+00:00' })]), { status: 200 }));
  const rows = await store.productionRows('agency', ['w1:a', 'w1:"b"']);
  const q = calls[0].url.searchParams;
  assert.equal(q.get('agency_id'), 'eq.agency');
  assert.equal(q.get('key'), 'in.("w1:a","w1:\\"b\\"")');
  assert.equal(rows[0].step_due, '2026-12-03T13:00:00.000Z');
  assert.deepEqual(await store.productionRows('agency', []), []);
  assert.equal(calls.length, 1);
});

// Onda A: eventos de produção (go_production_events), só inclusão e leitura por agência.
const fact = (key, extra = {}) => ({ key, agency_id: 'agency', workspace_id: 'w1', demand_id: 'a', person_id: 'u1', event: 'moved', at: '2027-01-10T12:00:00.000Z', ...extra });

test('No Supabase: eventos entram sem duplicar e a leitura filtra agência, subcontas, pessoa, evento e período', async () => {
  const { store, calls } = supabase(url => new Response(JSON.stringify(url.searchParams.get('select') ? [fact('w1:a:1', { at: '2027-01-10T12:00:00+00:00' })] : []), { status: 200 }));
  await store.productionEventsAppend([fact('w1:a:1', { minutes: -3 })]);
  const [post] = calls;
  assert.equal(post.url.pathname, '/rest/v1/go_production_events');
  assert.equal(post.url.searchParams.get('on_conflict'), 'key');
  assert.match(post.init.headers.Prefer, /resolution=ignore-duplicates/);
  const body = JSON.parse(post.init.body)[0];
  assert.deepEqual([body.key, body.minutes, body.phase_from, body.at], ['w1:a:1', 0, '', '2027-01-10T12:00:00.000Z']);
  const page = await store.productionEventsList({ agencyId: 'agency', workspaceIds: ['w1', 'w"2'], personId: 'u1', events: ['moved', 'closed'],
    from: '2027-01-01T00:00:00.000Z', to: '2027-02-01T00:00:00.000Z', limit: 1, after: '2027-01-05T00:00:00.000Z|w0:x' });
  const q = calls[1].url.searchParams;
  assert.equal(q.get('agency_id'), 'eq.agency');
  assert.equal(q.get('workspace_id'), 'in.("w1","w\\"2")');
  assert.equal(q.get('person_id'), 'eq.u1');
  assert.equal(q.get('event'), 'in.("moved","closed")');
  assert.equal(q.get('order'), 'at.asc,key.asc');
  assert.equal(q.get('limit'), '2');
  assert.match(q.get('and'), /at\.gte\.2027-01-01T00:00:00\.000Z,at\.lt\.2027-02-01T00:00:00\.000Z,or\(at\.gt\.2027-01-05T00:00:00\.000Z,and\(at\.eq\.2027-01-05T00:00:00\.000Z,key\.gt\."w0:x"\)\)/);
  assert.equal(page.rows[0].at, '2027-01-10T12:00:00.000Z', 'datas voltam em ISO');
  await store.productionEventsRemoveWorkspace('w1');
  assert.equal(calls[2].init.method, 'DELETE');
  assert.equal(calls[2].url.searchParams.get('workspace_id'), 'eq.w1');
  await store.productionEventsPrune('2025-01-01T00:00:00.000Z');
  assert.equal(calls[3].url.searchParams.get('at'), 'lt.2025-01-01T00:00:00.000Z');
  const before = calls.length;
  assert.deepEqual(await store.productionEventsList({ agencyId: 'agency', workspaceIds: [] }), { rows: [], next: '' });
  await store.productionEventsAppend([]);
  assert.equal(calls.length, before, 'nada a fazer não chama o banco');
});

test('Supabase sem a tabela de eventos: production_events_unavailable', async () => {
  const { store } = supabase(() => new Response(JSON.stringify({ code: 'PGRST205' }), { status: 404 }));
  await assert.rejects(() => store.productionEventsAppend([fact('k')]), error => error.code === 'production_events_unavailable');
  await assert.rejects(() => store.productionEventsList({ agencyId: 'agency' }), error => error.code === 'production_events_unavailable');
});

test('A migração dos eventos cria a tabela sem update para ninguém e o provisionamento só lê, inclui e apaga', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261216120000_go_production_events.sql', import.meta.url), 'utf8');
  assert.match(sql, /create table public\.go_production_events/i);
  for (const index of ['\\(agency_id, at, key\\)', '\\(agency_id, person_id, at\\)', '\\(workspace_id, at\\)']) assert.match(sql, new RegExp(index));
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.go_production_events from public, anon, authenticated, service_role/i);
  assert.doesNotMatch(sql, /grant[^;]*update[^;]*go_production_events/i);
  const policies = readFileSync(new URL('../supabase/provision-storage.sql', import.meta.url), 'utf8');
  for (const name of ['go_production_events_read', 'go_production_events_insert', 'go_production_events_delete']) assert.match(policies, new RegExp(`create policy ${name} on public\\.go_production_events`));
  assert.doesNotMatch(policies, /create policy \w+ on public\.go_production_events for update/);
  assert.match(policies, /grant select, insert, delete on table public\.go_production_events to anon;/);
});
