// store.profiles: a conta única do membro e o índice das comunidades de que participa, nas duas lojas, com as mesmas
// respostas. No Supabase são as tabelas da migração 20261208120000_go_member_profiles.sql; sem ela, toda chamada lança
// { code: 'profiles_unavailable' } (optionalTable em storage.mjs) e o portal esconde perfil e seletor.
import { randomUUID } from 'node:crypto';

const emailOf = value => String(value || '').trim().toLowerCase();
const isUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
const fields = ['name', 'photo', 'headline', 'city', 'occupation', 'interests', 'link', 'wallOpen'];
const column = { wallOpen: 'wall_open' };
const iso = value => value ? new Date(value).toISOString() : '';

const profileFrom = row => row && ({ id: row.id, email: row.email, name: row.name || '', photo: row.photo || '', headline: row.headline || '', city: row.city || '',
  occupation: row.occupation || '', interests: typeof row.interests === 'string' ? JSON.parse(row.interests) : row.interests || [], link: row.link || '',
  wallOpen: Boolean(row.wall_open), createdAt: iso(row.created_at), updatedAt: iso(row.updated_at) });
const rowFrom = row => ({ profileId: row.profile_id, workspaceId: row.workspace_id, communityId: row.community_id, memberId: row.member_id, status: row.status,
  communityName: row.community_name || '', workspaceName: row.workspace_name || '', joinedAt: iso(row.joined_at), updatedAt: iso(row.updated_at) });
const rowTo = (profileId, workspaceId, row, at) => ({ profile_id: profileId, workspace_id: workspaceId, community_id: String(row.communityId), member_id: String(row.memberId),
  status: row.status, community_name: String(row.communityName || ''), workspace_name: String(row.workspaceName || ''), joined_at: row.joinedAt || null, updated_at: at });
const changes = input => Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [column[key] || key, input[key]]));

/** A conta e o índice no banco local. */
export function sqliteProfiles(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS go_member_profiles (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '',
      headline TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', occupation TEXT NOT NULL DEFAULT '', interests TEXT NOT NULL DEFAULT '[]', link TEXT NOT NULL DEFAULT '',
      wall_open INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS go_member_communities (profile_id TEXT NOT NULL, workspace_id TEXT NOT NULL, community_id TEXT NOT NULL, member_id TEXT NOT NULL,
      status TEXT NOT NULL, community_name TEXT NOT NULL DEFAULT '', workspace_name TEXT NOT NULL DEFAULT '', joined_at TEXT, updated_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, workspace_id, community_id)) STRICT;
    CREATE INDEX IF NOT EXISTS go_member_communities_group ON go_member_communities (workspace_id, community_id);`);
  const byId = db.prepare('SELECT * FROM go_member_profiles WHERE id = ?');
  const byEmail = db.prepare('SELECT * FROM go_member_profiles WHERE email = ?');
  const insert = db.prepare(`INSERT INTO go_member_profiles (id, email, name, photo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`);
  const list = db.prepare('SELECT * FROM go_member_communities WHERE profile_id = ? ORDER BY workspace_name, community_name, community_id');
  const add = db.prepare(`INSERT INTO go_member_communities (profile_id, workspace_id, community_id, member_id, status, community_name, workspace_name, joined_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET member_id = excluded.member_id, status = excluded.status, community_name = excluded.community_name,
    workspace_name = excluded.workspace_name, joined_at = excluded.joined_at, updated_at = excluded.updated_at`);
  const clearWorkspace = db.prepare('DELETE FROM go_member_communities WHERE profile_id = ? AND workspace_id = ?');
  const transaction = work => {
    db.exec('BEGIN IMMEDIATE');
    try { work(); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  return {
    async byId(id) { return profileFrom(byId.get(String(id))) || null; },
    async byEmail(email) { return profileFrom(byEmail.get(emailOf(email))) || null; },
    async create({ email, name = '', photo = '' }) {
      const at = new Date().toISOString();
      insert.run(randomUUID(), emailOf(email), String(name), String(photo), at, at);
      return profileFrom(byEmail.get(emailOf(email)));
    },
    async update(id, input) {
      const set = { ...changes(input), updated_at: new Date().toISOString() };
      if (set.interests) set.interests = JSON.stringify(set.interests);
      if (set.wall_open !== undefined) set.wall_open = set.wall_open ? 1 : 0;
      db.prepare(`UPDATE go_member_profiles SET ${Object.keys(set).map(key => `${key} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(set), String(id));
      return profileFrom(byId.get(String(id))) || null;
    },
    async remove(id) {
      transaction(() => {
        db.prepare('DELETE FROM go_member_communities WHERE profile_id = ?').run(String(id));
        db.prepare('DELETE FROM go_member_profiles WHERE id = ?').run(String(id));
      });
    },
    async memberships(profileId) { return list.all(String(profileId)).map(rowFrom); },
    async replaceMemberships(profileId, workspaceId, rows) {
      const at = new Date().toISOString();
      transaction(() => {
        clearWorkspace.run(String(profileId), String(workspaceId));
        for (const row of rows) add.run(...Object.values(rowTo(String(profileId), String(workspaceId), row, at)));
      });
    },
    async removeMembership(profileId, workspaceId, communityId) {
      db.prepare('DELETE FROM go_member_communities WHERE profile_id = ? AND workspace_id = ? AND community_id = ?').run(String(profileId), String(workspaceId), String(communityId));
    },
    async removeWorkspace(workspaceId) { db.prepare('DELETE FROM go_member_communities WHERE workspace_id = ?').run(String(workspaceId)); }
  };
}

/** A conta e o índice nas tabelas do Supabase. `call` é o optionalTable('member profiles', 'profiles_unavailable') da loja. */
export function supabaseProfiles(call) {
  const minimal = { Prefer: 'return=minimal' };
  const read = async (table, query) => (await call(table, { select: '*', ...query }, {})).json();
  const one = async query => profileFrom((await read('go_member_profiles', query))[0]) || null;
  const drop = (table, query) => call(table, query, { method: 'DELETE', headers: minimal });
  return {
    async byId(id) { return isUuid(id) ? one({ id: `eq.${id}` }) : null; },
    async byEmail(email) { return one({ email: `eq.${emailOf(email)}` }); },
    async create({ email, name = '', photo = '' }) {
      const at = new Date().toISOString();
      await call('go_member_profiles', { on_conflict: 'email' }, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: [{ id: randomUUID(), email: emailOf(email), name: String(name), photo: String(photo), created_at: at, updated_at: at }] });
      return one({ email: `eq.${emailOf(email)}` });
    },
    async update(id, input) {
      if (!isUuid(id)) return null;
      await call('go_member_profiles', { id: `eq.${id}` }, { method: 'PATCH', headers: minimal, body: { ...changes(input), updated_at: new Date().toISOString() } });
      return one({ id: `eq.${id}` });
    },
    async remove(id) {
      if (!isUuid(id)) return;
      await drop('go_member_communities', { profile_id: `eq.${id}` });
      await drop('go_member_profiles', { id: `eq.${id}` });
    },
    async memberships(profileId) {
      if (!isUuid(profileId)) return [];
      return (await read('go_member_communities', { profile_id: `eq.${profileId}`, order: 'workspace_name.asc,community_name.asc,community_id.asc' })).map(rowFrom);
    },
    async replaceMemberships(profileId, workspaceId, rows) {
      if (!isUuid(profileId)) return;
      await drop('go_member_communities', { profile_id: `eq.${profileId}`, workspace_id: `eq.${workspaceId}` });
      const at = new Date().toISOString();
      if (rows.length) await call('go_member_communities', { on_conflict: 'profile_id,workspace_id,community_id' }, { method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: rows.map(row => rowTo(profileId, String(workspaceId), row, at)) });
    },
    async removeMembership(profileId, workspaceId, communityId) {
      if (isUuid(profileId)) await drop('go_member_communities', { profile_id: `eq.${profileId}`, workspace_id: `eq.${workspaceId}`, community_id: `eq.${communityId}` });
    },
    async removeWorkspace(workspaceId) { await drop('go_member_communities', { workspace_id: `eq.${workspaceId}` }); }
  };
}
