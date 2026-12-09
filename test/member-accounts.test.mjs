import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { makeCommunity } from '../community.mjs';
import { createAccountPurge } from '../account-purge.mjs';
import { blank, execute } from '../model.mjs';
import { makeClientPortal } from '../client-portal.mjs';

// A server with communities in the demo sub-account (and others created by the agency). Members sign in by the link
// sent to their e-mail (the e-mail service is a stand-in that keeps the messages); `share` is the link the team copies.
async function setup(t, { store = createSqliteStore(':memory:'), r2 = null } = {}) {
  const sent = [];
  const mail = { mailKey: 'test-key', from: 'portal@graao.example', publicOrigin: 'https://www.graao.example',
    request: async (url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ id: 'mail' }); } };
  const { server, host } = makeServer({ store, auth: null, allowLocalAccess: true, port: 0, socialScheduler: false, r2, portalOptions: mail });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body, headers = {}) => {
    const response = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
  };
  const portal = (ws = 'demo') => `/api/client-portal/${ws}`;
  const enter = async (body, ws) => {
    const issued = await call(`${portal(ws)}/admin?workspace=${ws}`, body);
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    const token = body.sendEmail ? sent.at(-1).text.match(/#access=([\w-]{43})/)[1] : issued.body.accessPath.split('#access=')[1];
    const entered = await call(`${portal(ws)}/exchange`, { token });
    assert.equal(entered.status, 200, JSON.stringify(entered.body));
    return entered.cookie.split(';')[0];
  };
  const signIn = (email, name = '', ws = 'demo') => enter({ action: 'invite', email, name, sendEmail: true }, ws);
  const share = (email, name = '', ws = 'demo') => enter({ action: 'invite', email, name }, ws);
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
  const profile = (cookie, body, id = '', ws = 'demo') => call(`${portal(ws)}/profile${id ? `/${id}` : ''}`, body, as(cookie));
  const mine = cookie => call(`${portal()}/my-communities`, undefined, as(cookie));
  const pass = (cookie, body) => call(`${portal()}/switch`, body, as(cookie));
  return { base, store, sent, call, portal, signIn, share, save, act, view, admin, member, workspace, profile, mine, pass };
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

// Review C1b: the team cannot point a linked member's e-mail at an address it controls. The portal never rewrites a
// member's e-mail; a link asked for through the contact (whose e-mail the team can edit) goes to the member's own
// e-mail, and a link the team copies never reaches the account.
test('A team that edits the contact e-mail of a linked member never gets a link into the member account', async t => {
  const h = await setup(t);
  const contact = (await h.call('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Ana', email: 'ana@exemplo.test' } })).body.id;
  const portalAdmin = body => h.call(`${h.portal()}/admin?workspace=demo`, body);
  assert.equal((await portalAdmin({ action: 'invite', contactId: contact, sendEmail: true })).status, 200);
  const token = h.sent.at(-1).text.match(/#access=([\w-]{43})/)[1];
  assert.equal((await h.call(`${h.portal()}/exchange`, { token })).status, 200);
  const linked = await h.member('demo', 'ana@exemplo.test');
  assert.ok(linked.profileId);
  const edited = await h.call('/api/action?workspace=demo', { type: 'save', key: 'contacts', id: contact, data: { name: 'Ana', email: 'equipe@exemplo.test' } });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  for (const action of ['invite', 'magic']) {
    assert.equal((await portalAdmin({ action, contactId: contact, sendEmail: true })).status, 200);
    assert.deepEqual(h.sent.at(-1).to, ['ana@exemplo.test'], `${action} goes to the member e-mail, not the edited contact`);
  }
  assert.equal((await portalAdmin({ action: 'login', memberId: linked.id })).status, 200);
  assert.deepEqual(h.sent.at(-1).to, ['ana@exemplo.test']);
  const rows = (await h.store.load('portal-demo')).members.filter(row => row.contactId === contact);
  assert.deepEqual(rows.map(row => [row.id, row.email, row.profileId]), [[linked.id, 'ana@exemplo.test', linked.profileId]]);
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
  const community = makeCommunity({ store, onMembership: async (workspace, memberIds) => { changed.push([workspace, ...memberIds]); } });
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

test('Profile visibility: a common active community in this workspace, or the team', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('W2 Academia');
  const a = await h.save({ name: 'A', visibility: 'public' }), b = await h.save({ name: 'B', visibility: 'public' });
  const z = await h.save({ name: 'Zeta Remota', visibility: 'public' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana'), bia = await h.signIn('bia@exemplo.test', 'Bia');
  const caio = await h.signIn('caio@exemplo.test', 'Caio'), dora = await h.signIn('dora@exemplo.test', 'Dora');
  const ana2 = await h.signIn('ana@exemplo.test', 'Ana', w2);
  for (const who of [ana, bia, dora]) await h.act(a, { action: 'join' }, who);
  await h.act(b, { action: 'join' }, caio);
  await h.act(z, { action: 'join' }, ana2, w2);
  const anaId = (await h.member('demo', 'ana@exemplo.test')).id, doraId = (await h.member('demo', 'dora@exemplo.test')).id;
  assert.equal((await h.admin({ action: 'member', memberId: doraId, status: 'banned' }, a)).status, 200);
  assert.equal((await h.profile(bia, undefined, anaId)).status, 200);
  const hidden = await h.profile(caio, undefined, anaId);
  assert.deepEqual([hidden.status, hidden.body.error], [404, 'Perfil indisponível.']);
  assert.equal((await h.profile(dora, undefined, anaId)).status, 404, 'banned does not count');
  const seen = (await h.profile(bia, undefined, anaId)).body;
  assert.deepEqual([seen.memberId, seen.mine, seen.name], [anaId, false, 'Ana']);
  assert.ok(Date.parse(seen.memberSince));
  assert.deepEqual(seen.groups.map(row => [row.name, row.common]), [['A', true]]);
  const text = JSON.stringify(seen);
  assert.ok(!text.includes('W2 Academia') && !text.includes('Zeta Remota') && !text.includes('@'));
  for (const key of ['email', 'id', 'profileId', 'wallOpen']) assert.ok(!(key in seen), key);
  assert.equal((await h.profile(ana, undefined, anaId)).body.mine, true);
  const staff = (await h.call(`${h.portal()}/admin-enter`, {})).cookie.split(';')[0];
  assert.equal((await h.profile(staff, undefined, anaId)).status, 200, 'the team sees every member');
  for (const body of [undefined, { action: 'save', name: 'Equipe' }]) {
    const refused = await h.profile(staff, body);
    assert.deepEqual([refused.status, refused.body.error], [403, 'Perfil indisponível para a equipe.']);
  }
});

test('Editing the profile updates the name shown in every workspace of the index', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('Academia Dois');
  const here = await h.save({ name: 'Aqui', visibility: 'public' }), there = await h.save({ name: 'Lá', visibility: 'public' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana'), ana2 = await h.signIn('ana@exemplo.test', 'Ana Dois', w2);
  await h.act(here, { action: 'join' }, ana);
  await h.act(there, { action: 'join' }, ana2, w2);
  assert.equal((await h.profile(ana, { action: 'save', name: '' })).status, 400);
  const saved = await h.profile(ana, { action: 'save', name: 'Ana Nova', headline: 'Corredora', city: 'Recife', interests: ['Corrida'], link: 'https://ana.test', wallOpen: false });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual([saved.body.mine, saved.body.name, saved.body.headline, saved.body.wallOpen, saved.body.photoUpload], [true, 'Ana Nova', 'Corredora', false, false]);
  assert.deepEqual((await h.view(there, ana2, w2)).members.map(row => row.name), ['Ana Nova']);
  assert.deepEqual((await h.view(here, ana)).members.map(row => row.name), ['Ana Nova']);
  assert.equal((await h.member(w2, 'ana@exemplo.test')).name, 'Ana Dois', 'the registration keeps its name');
  const mine = (await h.profile(ana)).body;
  assert.deepEqual([mine.city, mine.interests, mine.link], ['Recife', ['Corrida'], 'https://ana.test']);
});

test('Photo upload: checks the type and the size, needs R2, and is served by a random key', async t => {
  const puts = [], removed = [];
  const r2 = { put: async (key, body, type) => { puts.push([key, type, body.length]); }, remove: async key => { removed.push(key); }, downloadUrl: key => `https://r2.example.test/${key}` };
  const h = await setup(t, { r2 });
  const ana = await h.signIn('ana@exemplo.test', 'Ana');
  const { profileId } = await h.member('demo', 'ana@exemplo.test');
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
  const up = data => h.profile(ana, { action: 'photo', data });
  assert.equal((await h.profile(ana)).body.photoUpload, true);
  const first = await up(`data:image/png;base64,${png.toString('base64')}`);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.match(first.body.photo, /^\/fotos-perfil\/[A-Za-z0-9_-]{22}\.jpg$/);
  assert.ok(!first.body.photo.includes(profileId));
  const key = `profiles/${first.body.photo.slice(14, 36)}.jpg`;
  assert.deepEqual(puts, [[key, 'image/png', png.length]]);
  const served = await fetch(h.base + first.body.photo, { redirect: 'manual' });
  assert.deepEqual([served.status, served.headers.get('location')], [302, `https://r2.example.test/${key}`]);
  const second = await up(`data:image/jpeg;base64,${jpeg.toString('base64')}`);
  assert.equal(second.status, 200);
  assert.deepEqual(removed, [key], 'the old photo leaves R2');
  assert.equal((await h.member('demo', 'ana@exemplo.test')).display.photo, second.body.photo);
  assert.equal((await up('data:text/plain;base64,aGVsbG8=')).status, 400);
  assert.equal((await up(`data:image/png;base64,${Buffer.concat([png, Buffer.alloc(301 * 1024)]).toString('base64')}`)).status, 400);
  assert.equal((await h.profile(ana, { action: 'delete' })).status, 200);
  assert.ok(removed.includes(`profiles/${second.body.photo.slice(14, 36)}.jpg`), 'deleting the profile removes its photo');
  const bare = await setup(t);
  const bob = await bare.signIn('bob@exemplo.test', 'Bob');
  const refused = await bare.profile(bob, { action: 'photo', data: `data:image/png;base64,${png.toString('base64')}` });
  assert.deepEqual([refused.status, refused.body.error], [409, 'A troca de foto não está disponível.']);
  assert.equal((await bare.profile(bob)).body.photoUpload, false);
  assert.equal((await fetch(`${bare.base}/fotos-perfil/abcdefghijklmnopqrstuv.jpg`, { redirect: 'manual' })).status, 404);
});

test('Deleting the profile clears the copies, and a new sign-in creates a new account', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('Academia Dois');
  const here = await h.save({ name: 'Aqui', visibility: 'public' }), there = await h.save({ name: 'Lá', visibility: 'public' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana Cadastro'), ana2 = await h.signIn('ana@exemplo.test', 'Ana Dois', w2);
  await h.act(here, { action: 'join' }, ana);
  await h.act(there, { action: 'join' }, ana2, w2);
  await h.act(here, { action: 'post', title: 'Oi', body: 'Texto' }, ana);
  await h.profile(ana, { action: 'save', name: 'Ana Perfil' });
  const { profileId } = await h.member('demo', 'ana@exemplo.test');
  const gone = await h.profile(ana, { action: 'delete' });
  assert.deepEqual([gone.status, gone.body], [200, { deleted: true }]);
  assert.equal(await h.store.profiles.byEmail('ana@exemplo.test'), null);
  assert.deepEqual(await h.store.profiles.memberships(profileId), []);
  const community = await h.view(here, ana);
  assert.equal(community.profiles, false, 'no new account until the next sign-in');
  assert.deepEqual(community.members.map(row => row.name), ['Ana Cadastro']);
  assert.deepEqual(community.posts.map(post => [post.title, post.author.name]), [['Oi', 'Ana Cadastro']]);
  assert.deepEqual((await h.view(there, ana2, w2)).members.map(row => row.name), ['Ana Dois']);
  assert.deepEqual([(await h.profile(ana)).status, (await h.profile(ana)).body.error], [409, 'Seu perfil ainda não está disponível.']);
  await h.signIn('ana@exemplo.test');
  const again = await h.member('demo', 'ana@exemplo.test');
  assert.ok(again.profileId);
  assert.notEqual(again.profileId, profileId);
});

test('A profile lists each community with its photo, and related communities carry theirs', async () => {
  const community = makeCommunity({ store: createSqliteStore(':memory:') });
  const s = blank(), png = 'data:image/png;base64,iVBORw0KGgo=';
  const cover = execute(s, { type: 'save', key: 'files', data: { name: 'capa.png', data: png } });
  const clube = execute(s, { type: 'save', key: 'communities', data: { name: 'Clube', visibility: 'public', coverFileId: cover } });
  const corrida = execute(s, { type: 'save', key: 'communities', data: { name: 'Corrida', visibility: 'public', related: [clube] } });
  const portal = { members: [{ id: 'ana', name: 'Ana', email: 'ana@x.test' }] };
  for (const id of [clube, corrida]) await community.act('w', s, portal, { id: 'ana' }, id, { action: 'join' });
  const { groups } = await community.profileGroups('w', s, 'ana', '');
  assert.deepEqual(groups.map(row => [row.name, row.cover]), [['Clube', png], ['Corrida', '']]);
  const view = await community.read('w', s, portal, { id: 'ana' }, corrida, {});
  assert.deepEqual(view.group.related, [{ id: clube, name: 'Clube', cover: png }]);
});

test('Community payloads carry member ids for profile links, never for the team', async () => {
  const store = createSqliteStore(':memory:');
  const community = makeCommunity({ store });
  const s = blank();
  const id = execute(s, { type: 'save', key: 'communities', data: { name: 'Clube', visibility: 'public' } });
  const portal = { members: [{ id: 'ana', name: 'Ana', email: 'ana@x.test' }, { id: 'bia', name: 'Bia', email: 'bia@x.test' }] };
  for (const memberId of ['ana', 'bia']) await community.act('w', s, portal, { id: memberId }, id, { action: 'join' });
  const posted = await community.act('w', s, portal, { id: 'ana' }, id, { action: 'post', title: 'Oi', body: 'Texto' });
  await community.act('w', s, portal, { id: 'bia' }, id, { action: 'comment', postId: posted.posts[0].id, body: 'Olá' });
  await community.admin('w', s, portal, id, { action: 'post', title: 'Equipe', body: 'Aviso' });
  await community.act('w', s, portal, { id: 'bia' }, id, { action: 'testimonial', body: 'Ótimo' });
  const queue = await community.admin('w', s, portal, id, null);
  await community.admin('w', s, portal, id, { action: 'testimonial-approve', testimonialId: queue.testimonials[0].id });
  const view = await community.read('w', s, portal, { id: 'ana' }, id, {});
  const mine = view.posts.find(post => post.title === 'Oi');
  assert.deepEqual([mine.author.memberId, mine.comments[0].author.memberId], ['ana', 'bia']);
  assert.equal(view.posts.find(post => post.title === 'Equipe').author.memberId, undefined);
  assert.deepEqual(view.members.map(row => row.memberId), ['ana', 'bia']);
  assert.ok(view.leaderboard.top.length && view.leaderboard.top.every(row => ['ana', 'bia'].includes(row.memberId)));
  assert.deepEqual(view.testimonials.approved.map(row => row.memberId), ['bia']);
  assert.deepEqual(await community.profileGroups('w', s, 'bia', 'ana'), { common: true, groups: [{ id, name: 'Clube', cover: '', common: true }] });
});

const gone = 'Esta comunidade não está mais disponível.';

test('My communities: current workspace first, others grouped, nothing for the team', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('W2 Academia');
  const a = await h.save({ name: 'A', visibility: 'public' });
  await h.save({ name: 'B', visibility: 'public' });
  const p = await h.save({ name: 'P', visibility: 'private' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana'), ana2 = await h.signIn('ana@exemplo.test', 'Ana', w2);
  await h.act(a, { action: 'join' }, ana);
  await h.act(p, { action: 'join' }, ana2, w2);
  await h.call('/api/action', { type: 'save', key: 'communities', id: a, data: { name: 'A Nova' } });
  const listed = await h.mine(ana);
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.deepEqual(listed.body, {
    current: [{ communityId: a, name: 'A Nova', status: 'active' }],
    others: [{ workspaceName: 'W2 Academia', items: [{ workspaceId: w2, communityId: p, name: 'P', status: 'requested' }] }]
  });
  const staff = (await h.call(`${h.portal()}/admin-enter`, {})).cookie.split(';')[0];
  const refused = await h.mine(staff);
  assert.deepEqual([refused.status, refused.body.error], [403, 'Entre no portal para ver suas comunidades.']);
  assert.equal((await h.pass(staff, { workspaceId: w2, communityId: p })).status, 403);
});

test('Pass: opens the destination signed in, once, for 2 minutes', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('W2 Academia');
  const a = await h.save({ name: 'A', visibility: 'public' }), p = await h.save({ name: 'P', visibility: 'private' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana'), ana2 = await h.signIn('ana@exemplo.test', 'Ana', w2);
  await h.act(a, { action: 'join' }, ana);
  await h.act(p, { action: 'join' }, ana2, w2);
  const passed = await h.pass(ana, { workspaceId: w2, communityId: p });
  assert.equal(passed.status, 200, JSON.stringify(passed.body));
  const { url } = passed.body;
  assert.match(url, new RegExp(`^https?://[^/]+/portal/${w2}#access=[A-Za-z0-9_-]{43}&comunidade=${p}$`));
  const { profileId } = await h.member('demo', 'ana@exemplo.test');
  assert.ok(!url.includes('@') && !url.includes(profileId));
  const token = url.split('#access=')[1].split('&')[0];
  const entered = await h.call(`${h.portal(w2)}/exchange`, { token });
  assert.equal(entered.status, 200);
  assert.equal((await h.view(p, entered.cookie.split(';')[0], w2)).membership.status, 'requested', 'signed in as Ana there');
  assert.equal((await h.call(`${h.portal(w2)}/exchange`, { token })).status, 401, 'single use');
  const stale = await makeClientPortal({ store: h.store }).passLink(w2, (await h.member(w2, 'ana@exemplo.test')).id, Date.now() - 121000);
  assert.equal((await h.call(`${h.portal(w2)}/exchange`, { token: stale })).status, 401, 'two minutes');
});

test('Pass refusals remove the stale row', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('W2 Academia');
  const a = await h.save({ name: 'A', visibility: 'public' });
  const ids = {};
  for (const name of ['P', 'Q', 'R', 'S', 'T']) ids[name] = await h.save({ name, visibility: 'public' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana'), ana2 = await h.signIn('ana@exemplo.test', 'Ana', w2);
  await h.act(a, { action: 'join' }, ana);
  for (const name of ['P', 'Q', 'R', 'S']) await h.act(ids[name], { action: 'join' }, ana2, w2);
  const { profileId } = await h.member('demo', 'ana@exemplo.test');
  const rows = async () => (await h.store.profiles.memberships(profileId)).filter(row => row.workspaceId === w2).map(row => row.communityName);
  const refused = async (body, status, message) => {
    const answer = await h.pass(ana, body);
    assert.deepEqual([answer.status, answer.body.error], [status, message]);
  };
  assert.deepEqual(await rows(), ['P', 'Q', 'R', 'S']);
  await refused({ workspaceId: 'demo', communityId: a }, 400, 'Abra esta comunidade pelo portal atual.');
  await refused({ workspaceId: w2, communityId: ids.T }, 404, 'Comunidade não encontrada.');
  await h.call(`/api/action?workspace=${w2}`, { type: 'save', key: 'communities', id: ids.P, data: { active: false } });
  await refused({ workspaceId: w2, communityId: ids.P }, 410, gone);
  assert.deepEqual(await rows(), ['Q', 'R', 'S'], 'inactive community');
  assert.equal((await h.call('/api/agency/action', { type: 'account-meta', id: w2, data: { status: 'Paused' } })).status, 200);
  await refused({ workspaceId: w2, communityId: ids.Q }, 410, gone);
  assert.deepEqual(await rows(), ['R', 'S'], 'sub-account paused');
  await h.call('/api/agency/action', { type: 'account-meta', id: w2, data: { status: 'Active' } });
  const ana2Id = (await h.member(w2, 'ana@exemplo.test')).id;
  assert.equal((await h.call(`${h.portal(w2)}/admin?workspace=${w2}`, { action: 'revoke', id: ana2Id })).status, 200);
  await refused({ workspaceId: w2, communityId: ids.R }, 410, gone);
  assert.deepEqual(await rows(), ['S'], 'member revoked there');
  await h.call(`${h.portal(w2)}/admin?workspace=${w2}`, { action: 'reactivate', id: ana2Id });
  assert.equal((await h.call(`${h.portal(w2)}/admin?workspace=${w2}`, { action: 'settings', title: '', introduction: '', color: '#123456', enabled: false })).status, 200);
  await refused({ workspaceId: w2, communityId: ids.S }, 410, gone);
  assert.deepEqual(await rows(), [], 'portal turned off');
});

test('Pass limit: 20 per hour per account', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('W2 Academia');
  const p = await h.save({ name: 'P', visibility: 'public' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana'), ana2 = await h.signIn('ana@exemplo.test', 'Ana', w2);
  await h.act(p, { action: 'join' }, ana2, w2);
  for (let n = 0; n < 20; n++) assert.equal((await h.pass(ana, { workspaceId: w2, communityId: p })).status, 200, `pass ${n + 1}`);
  const blocked = await h.pass(ana, { workspaceId: w2, communityId: p });
  assert.deepEqual([blocked.status, blocked.body.error], [429, 'Muitas trocas de comunidade em pouco tempo. Aguarde alguns minutos.']);
});

test('The profile screens are served to the portal', async t => {
  const h = await setup(t);
  const served = await fetch(`${h.base}/portal-profile.js`);
  assert.equal(served.status, 200);
  assert.match(served.headers.get('content-type'), /javascript/);
  assert.match(await served.text(), /export function profilePage/);
});

test('The portal greets and posts as the account name and photo, and back to the registration after deleting', async t => {
  const h = await setup(t);
  const ana = await h.signIn('ana@exemplo.test', 'Ana Cadastro');
  await h.profile(ana, { action: 'save', name: 'Ana Conta' });
  const home = (await h.call(`${h.portal()}/home`, undefined, { Cookie: ana })).body;
  assert.equal(home.member.name, 'Ana Conta');
  await h.profile(ana, { action: 'delete' });
  const after = (await h.call(`${h.portal()}/home`, undefined, { Cookie: ana })).body;
  assert.equal(after.member.name, 'Ana Cadastro');
});

test('A link the team copies (never sent to the e-mail) never reaches the member account', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('Concorrente');
  const group = await h.save({ name: 'Clube Secreto', visibility: 'public' });
  const ana = await h.signIn('ana@exemplo.test', 'Ana');
  await h.act(group, { action: 'join' }, ana);
  // The team of another sub-account knows only Ana's e-mail and copies a link for it.
  const team = await h.share('ana@exemplo.test', 'Ana', w2);
  assert.equal((await h.member(w2, 'ana@exemplo.test')).profileId, undefined, 'no account from a copied link');
  assert.equal((await h.call(`${h.portal(w2)}/my-communities`, undefined, { Cookie: team })).status, 403);
  assert.equal((await h.call(`${h.portal(w2)}/switch`, { workspaceId: 'demo', communityId: group }, { Cookie: team })).status, 403);
  // A member already linked, opened through a copied link, gets no account powers either.
  const copied = await h.share('ana@exemplo.test', 'Ana');
  assert.equal((await h.call(`${h.portal()}/my-communities`, undefined, { Cookie: copied })).status, 403);
  assert.equal((await h.call(`${h.portal()}/switch`, { workspaceId: 'demo', communityId: group }, { Cookie: copied })).status, 403);
  assert.equal((await h.profile(copied, { action: 'save', name: 'Outra Pessoa' })).status, 403);
  assert.equal((await h.store.profiles.byEmail('ana@exemplo.test')).name, 'Ana', 'the account stays as it was');
  // Her own sign-in by e-mail keeps everything working.
  assert.equal((await h.mine(ana)).status, 200);
});

test('A deleted profile leaves no copy in a sub-account where the member has no community', async t => {
  const h = await setup(t);
  const w2 = await h.workspace('Cursos');
  const ana = await h.signIn('ana@exemplo.test', 'Ana Cadastro');
  await h.profile(ana, { action: 'save', name: 'Apelido' });
  const ana2 = await h.signIn('ana@exemplo.test', 'Ana Cadastro', w2);
  assert.equal((await h.member(w2, 'ana@exemplo.test')).display?.name, 'Apelido', 'the copy came with the sign-in');
  await h.profile(ana, { action: 'delete' });
  const home = await h.call(`${h.portal(w2)}/home`, undefined, { Cookie: ana2 });
  assert.equal(home.body.profiles, false);
  const row = await h.member(w2, 'ana@exemplo.test');
  assert.deepEqual([row.profileId, row.display], [undefined, undefined], 'the copy goes on the next visit');
});

test('A bulk add syncs the account index in one pass, not once per member', async t => {
  const h = await setup(t);
  const group = await h.save({ name: 'Turma', visibility: 'public' });
  await h.signIn('ana@exemplo.test', 'Ana');
  for (let i = 0; i < 12; i++) await h.call(`${h.portal()}/admin?workspace=demo`, { action: 'invite', email: `aluno${i}@exemplo.test` });
  const ids = (await h.store.load('portal-demo')).members.map(row => row.id);
  const loads = [], original = h.store.load;
  h.store.load = (id, ...rest) => { loads.push(id); return original.call(h.store, id, ...rest); };
  const added = await h.admin({ action: 'add', memberIds: ids }, group);
  h.store.load = original;
  assert.equal(added.status, 200, JSON.stringify(added.body));
  // The welcome trigger already reads the portal once per new member; the index sync adds at most a couple of reads.
  const reads = loads.filter(id => id === 'portal-demo').length;
  assert.ok(reads <= ids.length + 3, `the portal was read ${reads} times for ${ids.length} members`);
  assert.deepEqual(await index(h.store, (await h.member('demo', 'ana@exemplo.test')).profileId), [['Demo Workspace', 'Turma', 'active']]);
});
