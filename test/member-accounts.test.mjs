import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { makeCommunity } from '../community.mjs';
import { createAccountPurge } from '../account-purge.mjs';
import { blank, execute } from '../model.mjs';

// A server with communities in the demo sub-account (and others created by the agency); members sign in by the invite link.
async function setup(t, { store = createSqliteStore(':memory:') } = {}) {
  const { server, host } = makeServer({ store, auth: null, allowLocalAccess: true, port: 0, socialScheduler: false });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body, headers = {}) => {
    const response = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
  };
  const portal = (ws = 'demo') => `/api/client-portal/${ws}`;
  const signIn = async (email, name = '', ws = 'demo') => {
    const { body } = await call(`${portal(ws)}/admin?workspace=${ws}`, { action: 'invite', email, name });
    const token = body.accessPath.split('#access=')[1];
    const entered = await call(`${portal(ws)}/exchange`, { token });
    assert.equal(entered.status, 200, JSON.stringify(entered.body));
    return entered.cookie.split(';')[0];
  };
  const save = async (data, ws = 'demo') => {
    const saved = await call(`/api/action?workspace=${ws}`, { type: 'save', key: 'communities', data });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    return saved.body.id;
  };
  const as = cookie => ({ Cookie: cookie });
  const act = (group, body, cookie, ws = 'demo') => call(`${portal(ws)}/community/${group}`, body, as(cookie));
  const view = async (group, cookie, ws = 'demo') => (await call(`${portal(ws)}/community/${group}`, undefined, as(cookie))).body.community;
  const admin = (body, group = '', ws = 'demo') => call(`${portal(ws)}/community-admin${group ? `/${group}` : ''}?workspace=${ws}`, body);
  const member = async (ws, email) => (await store.load(`portal-${ws}`)).members.find(row => row.email === email);
  const workspace = async name => {
    const created = await call('/api/workspaces', { name });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    return created.body.id;
  };
  return { store, call, portal, signIn, save, act, view, admin, member, workspace };
}

const index = async (store, profileId) => (await store.profiles.memberships(profileId)).map(row => [row.workspaceName, row.communityName, row.status]);

test('Signing in creates one account, reused in another workspace with the same e-mail', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('Academia Dois');
  await h.signIn('ana@exemplo.test', 'Ana');
  await h.signIn('ana@exemplo.test', 'Ana de Novo', w2);
  const [a, b] = [await h.member('demo', 'ana@exemplo.test'), await h.member(w2, 'ana@exemplo.test')];
  assert.ok(a.profileId);
  assert.equal(a.profileId, b.profileId);
  const account = await h.store.profiles.byEmail('ana@exemplo.test');
  assert.equal(account.id, a.profileId);
  assert.equal(account.name, 'Ana');
  assert.deepEqual(b.display, { name: 'Ana', photo: '' }, 'the account name, not the second registration');
});

test('Staff sessions never create an account and get profiles: false', async t => {
  const h = await setup(t);
  const group = await h.save({ name: 'Clube', visibility: 'public' });
  const entered = await h.call(`${h.portal()}/admin-enter`, {});
  assert.equal(entered.status, 200, JSON.stringify(entered.body));
  const staff = entered.cookie.split(';')[0];
  const home = (await h.call(`${h.portal()}/home`, undefined, { Cookie: staff })).body;
  assert.equal(home.signedIn, true);
  assert.equal(home.profiles, false);
  assert.equal((await h.view(group, staff)).profiles, false);
  const members = (await h.store.load('portal-demo')).members;
  assert.ok(members.length);
  for (const row of members) {
    assert.equal(row.profileId, undefined);
    assert.equal(await h.store.profiles.byEmail(row.email), null);
  }
});

test('Account name and photo replace the portal name in the community, never the registration', async t => {
  const h = await setup(t);
  await h.store.profiles.create({ email: 'ana@exemplo.test', name: 'Ana Perfil', photo: '/fotos-perfil/abcdefghijklmnopqrstuv.jpg' });
  const group = await h.save({ name: 'Clube', visibility: 'public' });
  const ana = await h.signIn('ana@exemplo.test', 'Ana Cadastro');
  await h.act(group, { action: 'join' }, ana);
  await h.act(group, { action: 'post', title: 'Oi', body: 'Texto' }, ana);
  const community = await h.view(group, ana);
  assert.equal(community.profiles, true);
  assert.deepEqual(community.members.map(row => [row.name, row.photo]), [['Ana Perfil', '/fotos-perfil/abcdefghijklmnopqrstuv.jpg']]);
  assert.equal(community.posts[0].author.name, 'Ana Perfil');
  const dashboard = (await h.call(`${h.portal()}/admin`)).body;
  assert.equal(dashboard.members.find(row => row.email === 'ana@exemplo.test').name, 'Ana Cadastro');
});

test('Changing the registration e-mail keeps the same account', async t => {
  const h = await setup(t);
  await h.signIn('ana@exemplo.test', 'Ana');
  const before = await h.member('demo', 'ana@exemplo.test');
  assert.ok(before.profileId);
  await h.store.change('portal-demo', doc => { doc.members.find(row => row.id === before.id).email = 'ana.nova@exemplo.test'; });
  await h.signIn('ana.nova@exemplo.test');
  const after = await h.member('demo', 'ana.nova@exemplo.test');
  assert.equal(after.id, before.id);
  assert.equal(after.profileId, before.profileId);
  assert.equal(await h.store.profiles.byEmail('ana.nova@exemplo.test'), null, 'no second account');
});

test('Memberships index follows join, request, leave and the team approval', async t => {
  const h = await setup(t);
  const place = (await h.store.load('demo')).profile.name;
  const open = await h.save({ name: 'Pública', visibility: 'public' });
  const closed = await h.save({ name: 'Privada', visibility: 'private' });
  const ana = await h.signIn('ana@exemplo.test', 'Ana');
  const { id: memberId, profileId } = await h.member('demo', 'ana@exemplo.test');
  assert.deepEqual(await index(h.store, profileId), []);
  await h.act(open, { action: 'join' }, ana);
  await h.act(closed, { action: 'join' }, ana);
  assert.deepEqual(await index(h.store, profileId), [[place, 'Privada', 'requested'], [place, 'Pública', 'active']]);
  await h.act(open, { action: 'leave' }, ana);
  assert.deepEqual(await index(h.store, profileId), [[place, 'Privada', 'requested']]);
  const approved = await h.admin({ action: 'member', memberId, status: 'active', role: 'member' }, closed);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.deepEqual(await index(h.store, profileId), [[place, 'Privada', 'active']]);
  const row = (await h.store.profiles.memberships(profileId))[0];
  assert.deepEqual([row.workspaceId, row.communityId, row.memberId], ['demo', closed, memberId]);
});

test('The plan invoice and its payment reach the membership hook and rows', async () => {
  const store = createSqliteStore(':memory:');
  const changed = [];
  const community = makeCommunity({ store, onMembership: async (workspace, memberId) => { changed.push([workspace, memberId]); } });
  const s = blank();
  s.profile = { ...s.profile, name: 'Loja' };
  const id = execute(s, { type: 'save', key: 'communities', data: { name: 'VIP', access: 'paid', trialDays: 0, plans: [{ name: 'Mensal', price: 39, interval: 'month' }] } });
  await store.insert('w', s);
  const planId = s.communities[0].plans[0].id;
  const rows = async () => (await community.membershipRows('w', s, 'ana')).map(row => [row.workspaceName, row.communityName, row.status, row.memberId]);
  assert.deepEqual(await rows(), []);
  await community.markPlanPending('w', id, 'ana', 'inv1');
  assert.deepEqual(await rows(), [['Loja', 'VIP', 'pending', 'ana']]);
  await community.grantPlan('w', s, { communityId: id, planId, memberId: 'ana' }, 'inv1');
  assert.deepEqual(await rows(), [['Loja', 'VIP', 'active', 'ana']]);
  assert.deepEqual(changed, [['w', 'ana'], ['w', 'ana']]);
});

test('Without the profile tables everything else works', async t => {
  const store = createSqliteStore(':memory:');
  const missing = async () => { throw Object.assign(new Error('Sem a tabela de perfis.'), { code: 'profiles_unavailable' }); };
  store.profiles = new Proxy({}, { get: (_, key) => key === 'then' ? undefined : missing });
  const h = await setup(t, { store });
  const group = await h.save({ name: 'Clube', visibility: 'public' });
  const ana = await h.signIn('ana@exemplo.test', 'Ana');
  assert.equal((await h.act(group, { action: 'join' }, ana)).status, 200);
  assert.equal((await h.act(group, { action: 'post', title: 'Oi', body: 'Texto' }, ana)).status, 200);
  const community = await h.view(group, ana);
  assert.equal(community.posts.length, 1);
  assert.equal(community.profiles, false);
  const home = await h.call(`${h.portal()}/home`, undefined, { Cookie: ana });
  assert.equal(home.status, 200);
  assert.equal(home.body.profiles, false);
  assert.equal((await h.member('demo', 'ana@exemplo.test')).profileId, undefined);
});

test('Deleting the sub-account drops its index rows', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('Outra Loja');
  const here = await h.save({ name: 'Aqui', visibility: 'public' });
  const there = await h.save({ name: 'Lá', visibility: 'public' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana'), ana2 = await h.signIn('ana@exemplo.test', 'Ana', w2);
  await h.act(here, { action: 'join' }, ana);
  await h.act(there, { action: 'join' }, ana2, w2);
  const { profileId } = await h.member('demo', 'ana@exemplo.test');
  assert.equal((await h.store.profiles.memberships(profileId)).length, 2);
  await createAccountPurge({ store: h.store }).local(w2);
  assert.deepEqual((await h.store.profiles.memberships(profileId)).map(row => row.workspaceId), ['demo']);
});
