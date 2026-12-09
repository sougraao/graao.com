import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanProfileInput, publicProfile } from '../member-profiles.mjs';
import { createSqliteStore, createSupabaseStore } from '../storage.mjs';

const supabase = request => createSupabaseStore({ projectUrl: 'https://abc.supabase.co', publishableKey: 'pk', storageKey: 'a'.repeat(64), request });

test('cleanProfileInput validates and trims', () => {
  assert.throws(() => cleanProfileInput({ name: ' ' }), /Escreva o seu nome/);
  assert.throws(() => cleanProfileInput({ name: 'Ana', link: 'http://x.test' }), /https:\/\//);
  assert.throws(() => cleanProfileInput({ name: 'Ana', interests: ['a', 'b', 'c', 'd', 'e', 'f'] }), /até 5/);
  const row = cleanProfileInput({ name: 'Ana', headline: 'x'.repeat(130), interests: ['Corrida', ' ', 'y'.repeat(40)], wallOpen: false });
  assert.deepEqual([row.headline.length, row.interests, row.wallOpen], [120, ['Corrida', 'y'.repeat(30)], false]);
  assert.equal(cleanProfileInput({ name: 'Ana' }).wallOpen, true);
  assert.equal(cleanProfileInput({ name: 'Ana', link: 'https://ana.test/x' }).link, 'https://ana.test/x');
});

test('publicProfile never carries the account id or the e-mail', () => {
  const view = publicProfile({ id: 'p1', email: 'ana@exemplo.test', name: 'Ana', photo: '', headline: 'Oi', city: '', occupation: '', interests: [], link: '', wallOpen: true });
  assert.ok(!('id' in view) && !('email' in view));
  assert.equal(view.headline, 'Oi');
});

test('SQLite profiles: one account per e-mail, memberships replaced per workspace', async () => {
  const { profiles } = createSqliteStore(':memory:');
  const a = await profiles.create({ email: 'Ana@Exemplo.test', name: 'Ana', photo: '' });
  const again = await profiles.create({ email: 'ana@exemplo.test', name: 'Outra', photo: '' });
  assert.equal(again.id, a.id); assert.equal(again.name, 'Ana'); assert.equal(a.wallOpen, true);
  assert.equal(a.email, 'ana@exemplo.test');
  assert.deepEqual(a.interests, []);
  const updated = await profiles.update(a.id, { headline: 'Corredora', interests: ['Corrida'], wallOpen: false });
  assert.deepEqual([updated.headline, updated.interests, updated.wallOpen], ['Corredora', ['Corrida'], false]);
  assert.equal((await profiles.byId(a.id)).headline, 'Corredora');
  await profiles.replaceMemberships(a.id, 'w1', [{ communityId: 'c1', memberId: 'm1', status: 'active', communityName: 'Clube', workspaceName: 'Loja', joinedAt: '2026-12-01T00:00:00.000Z' }]);
  await profiles.replaceMemberships(a.id, 'w2', [{ communityId: 'c9', memberId: 'm9', status: 'requested', communityName: 'Outra', workspaceName: 'Academia', joinedAt: '' }]);
  assert.deepEqual((await profiles.memberships(a.id)).map(row => [row.workspaceName, row.communityId, row.status, row.memberId]), [['Academia', 'c9', 'requested', 'm9'], ['Loja', 'c1', 'active', 'm1']]);
  await profiles.replaceMemberships(a.id, 'w1', []);
  assert.deepEqual((await profiles.memberships(a.id)).map(row => row.communityId), ['c9']);
  await profiles.removeMembership(a.id, 'w2', 'c9');
  assert.deepEqual(await profiles.memberships(a.id), []);
  await profiles.replaceMemberships(a.id, 'w2', [{ communityId: 'c9', memberId: 'm9', status: 'active', communityName: 'Outra', workspaceName: 'Academia', joinedAt: '' }]);
  await profiles.removeWorkspace('w2');
  assert.deepEqual(await profiles.memberships(a.id), []);
  await profiles.replaceMemberships(a.id, 'w3', [{ communityId: 'c3', memberId: 'm3', status: 'active', communityName: 'C', workspaceName: 'W', joinedAt: '' }]);
  await profiles.remove(a.id);
  assert.equal(await profiles.byEmail('ana@exemplo.test'), null);
  assert.deepEqual(await profiles.memberships(a.id), [], 'removing the account takes its index rows');
});

test('Supabase profiles answer profiles_unavailable without the migration', async () => {
  const store = supabase(async () => Response.json({ code: 'PGRST205' }, { status: 404 }));
  await assert.rejects(() => store.profiles.byEmail('a@b.test'), { code: 'profiles_unavailable' });
  await assert.rejects(() => store.profiles.memberships('11111111-1111-4111-8111-111111111111'), { code: 'profiles_unavailable' });
});

test('Supabase profiles send the expected PostgREST calls', async () => {
  const asked = [];
  const row = { id: '11111111-1111-4111-8111-111111111111', email: 'ana@exemplo.test', name: 'Ana', photo: '', headline: '', city: '', occupation: '', interests: [], link: '', wall_open: true, created_at: '2026-12-08T00:00:00Z', updated_at: '2026-12-08T00:00:00Z' };
  const store = supabase(async (url, options) => {
    const { pathname, searchParams } = new URL(url);
    asked.push({ path: pathname.split('/').pop(), method: options.method, query: Object.fromEntries(searchParams), prefer: options.headers.Prefer || '', body: options.body ? JSON.parse(options.body) : null });
    return options.method === 'GET' && pathname.endsWith('go_member_profiles') ? Response.json([row]) : options.method === 'GET' ? Response.json([]) : new Response(null, { status: 201 });
  });
  const created = await store.profiles.create({ email: 'Ana@Exemplo.test', name: 'Ana', photo: '' });
  assert.equal(created.id, row.id); assert.equal(created.wallOpen, true);
  const insert = asked.find(call => call.method === 'POST');
  assert.equal(insert.query.on_conflict, 'email');
  assert.match(insert.prefer, /resolution=ignore-duplicates/);
  assert.equal(insert.body[0].email, 'ana@exemplo.test');
  asked.length = 0;
  await store.profiles.replaceMemberships(row.id, 'w1', [{ communityId: 'c1', memberId: 'm1', status: 'active', communityName: 'Clube', workspaceName: 'Loja', joinedAt: '' }]);
  assert.deepEqual(asked.map(call => [call.path, call.method]), [['go_member_communities', 'DELETE'], ['go_member_communities', 'POST']]);
  assert.deepEqual([asked[0].query.profile_id, asked[0].query.workspace_id], [`eq.${row.id}`, 'eq.w1']);
  assert.deepEqual(Object.keys(asked[1].body[0]).sort(), ['community_id', 'community_name', 'joined_at', 'member_id', 'profile_id', 'status', 'updated_at', 'workspace_id', 'workspace_name']);
  assert.equal(asked[1].body[0].joined_at, null, 'an empty date goes as null');
});

test('The migration creates both tables with RLS and the provisioning gives the server key access', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261208120000_go_member_profiles.sql', import.meta.url), 'utf8');
  for (const table of ['go_member_profiles', 'go_member_communities']) {
    assert.match(sql, new RegExp(`create table public\.${table}`));
    assert.match(sql, new RegExp(`alter table public\.${table} enable row level security`));
  }
  assert.match(sql, /email text not null unique/);
  assert.match(sql, /primary key \(profile_id, workspace_id, community_id\)/);
  assert.match(sql, /\(workspace_id, community_id\)/);
  const policies = readFileSync(new URL('../supabase/provision-storage.sql', import.meta.url), 'utf8');
  for (const table of ['go_member_profiles', 'go_member_communities']) for (const op of ['read', 'insert', 'update', 'delete']) assert.match(policies, new RegExp(`create policy ${table}_${op} on public\.${table}`));
  assert.match(policies.trim(), /commit;$/);
});
