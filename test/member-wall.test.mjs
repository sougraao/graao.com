import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore, isDocument } from '../storage.mjs';
import { SATELLITE_KINDS } from '../account-purge.mjs';
import { makeCommunity } from '../community.mjs';
import { blank } from '../model.mjs';
import { pushCommand } from '../push-model.mjs';
import { makeMemberWall } from '../member-wall.mjs';

// A server with communities in the demo sub-account. Members sign in by the link sent to their e-mail (the e-mail
// service is a stand-in that keeps the messages), so each one has a member account (etapa 2).
async function setup(t) {
  const store = createSqliteStore(':memory:'), sent = [];
  const mail = { mailKey: 'test-key', from: 'portal@graao.example', publicOrigin: 'https://www.graao.example',
    request: async (url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ id: 'mail' }); } };
  const { server, host } = makeServer({ store, auth: null, allowLocalAccess: true, port: 0, socialScheduler: false, portalOptions: mail });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body, headers = {}) => {
    const response = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
  };
  const portal = (ws = 'demo') => `/api/client-portal/${ws}`;
  const as = cookie => ({ Cookie: cookie });
  const signIn = async (email, name = '', ws = 'demo') => {
    const issued = await call(`${portal(ws)}/admin?workspace=${ws}`, { action: 'invite', email, name, sendEmail: true });
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    const token = sent.at(-1).text.match(/#access=([\w-]{43})/)[1];
    const entered = await call(`${portal(ws)}/exchange`, { token });
    assert.equal(entered.status, 200, JSON.stringify(entered.body));
    return entered.cookie.split(';')[0];
  };
  const save = async (data, ws = 'demo') => {
    const saved = await call(`/api/action?workspace=${ws}`, { type: 'save', key: 'communities', data });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    return saved.body.id;
  };
  const act = (group, body, cookie, ws = 'demo') => call(`${portal(ws)}/community/${group}`, body, as(cookie));
  const member = async (ws, email) => (await store.load(`portal-${ws}`)).members.find(row => row.email === email);
  const workspace = async name => (await call('/api/workspaces', { name })).body.id;
  const profile = (cookie, body, ws = 'demo') => call(`${portal(ws)}/profile`, body, as(cookie));
  const wall = (ownerId, cookie, query = '', ws = 'demo') => call(`${portal(ws)}/wall/${ownerId}${query}`, undefined, as(cookie));
  const write = (ownerId, body, cookie, ws = 'demo') => call(`${portal(ws)}/wall/${ownerId}`, body, as(cookie));
  const unread = (cookie, ws = 'demo') => call(`${portal(ws)}/wall`, undefined, as(cookie));
  const staff = async () => (await call(`${portal()}/admin-enter`, {})).cookie.split(';')[0];
  return { base, store, call, signIn, save, act, member, workspace, profile, wall, write, unread, staff };
}

// Ana and Bia (and whoever else is named) share Clube; Caio is only in Outra, which holds the word "golpe".
async function crew(h, more = []) {
  const group = await h.save({ name: 'Clube', visibility: 'public' });
  const other = await h.save({ name: 'Outra', visibility: 'public', moderation: { keywords: 'golpe' } });
  const cookies = {}, ids = {};
  for (const name of ['Ana', 'Bia', ...more]) {
    cookies[name] = await h.signIn(`${name.toLowerCase()}@exemplo.test`, name);
    await h.act(group, { action: 'join' }, cookies[name]);
  }
  cookies.Caio = await h.signIn('caio@exemplo.test', 'Caio');
  await h.act(other, { action: 'join' }, cookies.Caio);
  for (const name of Object.keys(cookies)) ids[name] = (await h.member('demo', `${name.toLowerCase()}@exemplo.test`)).id;
  return { group, other, cookies, ids };
}

test('A member with a community in common writes a scrap; one without, or on their own wall, cannot', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h);
  const sent = await h.write(ids.Ana, { action: 'scrap', body: 'Oi, Ana!' }, cookies.Bia);
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const page = (await h.wall(ids.Ana, cookies.Ana)).body;
  assert.deepEqual(page.scraps.map(row => [row.body, row.author.name, row.author.id, row.own]), [['Oi, Ana!', 'Bia', ids.Bia, false]]);
  assert.equal(sent.body.scraps[0].own, true, 'the author knows the scrap is theirs (no Responder on it)');
  const outsider = await h.write(ids.Ana, { action: 'scrap', body: 'Oi' }, cookies.Caio);
  assert.equal(outsider.status, 403);
  assert.equal(outsider.body.error, 'Você precisa participar de uma comunidade com esta pessoa.');
  assert.equal((await h.wall(ids.Ana, cookies.Caio)).status, 404, 'the outsider does not see the wall either');
  const self = await h.write(ids.Ana, { action: 'scrap', body: 'Oi, eu' }, cookies.Ana);
  assert.equal(self.status, 403);
  assert.equal(self.body.error, 'Você não pode escrever no seu próprio perfil.');
});

test('A closed wall refuses scraps but keeps testimonials and fans', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h);
  assert.equal((await h.profile(cookies.Ana, { action: 'save', name: 'Ana', wallOpen: false })).status, 200);
  const refused = await h.write(ids.Ana, { action: 'scrap', body: 'Oi' }, cookies.Bia);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'Este mural não recebe recados.');
  assert.equal((await h.write(ids.Ana, { action: 'testimonial', body: 'Pessoa incrível' }, cookies.Bia)).status, 200);
  const fan = await h.write(ids.Ana, { action: 'fan' }, cookies.Bia);
  assert.equal(fan.status, 200);
  assert.equal(fan.body.open, false);
  assert.equal(fan.body.fan, true);
});

test('A scrap with a keyword of any community in the sub-account is held: only its author and the team see it', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h);
  const mine = await h.write(ids.Ana, { action: 'scrap', body: 'Olha esse GOLPE' }, cookies.Bia);
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.scraps.map(row => [row.body, row.held]), [['Olha esse GOLPE', 'Em análise']]);
  const owner = (await h.wall(ids.Ana, cookies.Ana)).body;
  assert.deepEqual(owner.scraps, []);
  assert.equal(owner.unread, 0);
  assert.equal((await h.unread(cookies.Ana)).body.unread, 0);
  const team = (await h.wall(ids.Ana, await h.staff())).body;
  assert.deepEqual(team.scraps.map(row => row.held), ['Palavra-chave: golpe']);
});

test('Anti-spam holds a scrap with more than two links even when no community turned it on', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h);
  await h.write(ids.Ana, { action: 'scrap', body: 'https://a.test https://b.test https://c.test' }, cookies.Bia);
  assert.deepEqual((await h.wall(ids.Ana, cookies.Ana)).body.scraps, []);
  assert.deepEqual((await h.wall(ids.Ana, await h.staff())).body.scraps.map(row => row.held), ['Anti-spam: muitos links']);
});

test('The owner, the author and the team delete a scrap; another member cannot', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h, ['Duda']);
  const scrapOf = async () => (await h.write(ids.Ana, { action: 'scrap', body: 'Oi' }, cookies.Bia)).body.scraps[0].id;
  const first = await scrapOf();
  const stranger = await h.write(ids.Ana, { action: 'scrap-delete', id: first }, cookies.Duda);
  assert.equal(stranger.status, 403);
  assert.equal(stranger.body.error, 'Você não pode apagar este recado.');
  for (const who of [cookies.Ana, cookies.Bia, await h.staff()]) {
    const id = await scrapOf();
    assert.equal((await h.write(ids.Ana, { action: 'scrap-delete', id }, who)).status, 200);
    assert.ok(!(await h.wall(ids.Ana, cookies.Ana)).body.scraps.some(row => row.id === id));
  }
});

test('A member who left every community in common can no longer write, become a fan or report; what they wrote stays', async t => {
  const h = await setup(t);
  const { group, cookies, ids } = await crew(h);
  const scrap = (await h.write(ids.Ana, { action: 'scrap', body: 'Antes de sair' }, cookies.Bia)).body.scraps[0].id;
  await h.act(group, { action: 'leave' }, cookies.Bia);
  for (const body of [{ action: 'scrap', body: 'Depois' }, { action: 'fan' }, { action: 'scrap-report', id: scrap, reason: 'x' }, { action: 'testimonial', body: 'Depois' }]) {
    const answer = await h.write(ids.Ana, body, cookies.Bia);
    assert.equal(answer.status, 403, body.action);
  }
  assert.deepEqual((await h.wall(ids.Ana, cookies.Ana)).body.scraps.map(row => row.body), ['Antes de sair']);
});

test('A wall keeps the 500 most recent scraps', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h);
  await h.write(ids.Ana, { action: 'scrap', body: 'primeiro' }, cookies.Bia);
  await h.store.change('mural-demo', doc => {
    doc.walls[ids.Ana].scraps = Array.from({ length: 500 }, (_, n) => ({ id: `s${n}`, authorId: ids.Bia, body: `velho ${n}`,
      created: new Date(Date.UTC(2026, 0, 1) + n * 60e3).toISOString(), reports: [] }));
  });
  await h.write(ids.Ana, { action: 'scrap', body: 'novo' }, cookies.Bia);
  const scraps = (await h.store.load('mural-demo')).walls[ids.Ana].scraps;
  assert.equal(scraps.length, 500);
  assert.ok(!scraps.some(row => row.id === 's0'), 'the oldest left');
  assert.ok(scraps.some(row => row.body === 'novo'));
  const page = (await h.wall(ids.Ana, cookies.Ana)).body;
  assert.equal(page.scraps.length, 20);
  assert.equal(page.scraps[0].body, 'novo');
  assert.equal(page.moreScraps, true);
  assert.equal((await h.wall(ids.Ana, cookies.Ana, '?offset=480')).body.moreScraps, false);
});

test('A testimonial waits for the owner: one per author, accept shows it, refuse removes it', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h, ['Duda']);
  await h.write(ids.Ana, { action: 'testimonial', body: 'Ótima pessoa' }, cookies.Bia);
  const again = (await h.write(ids.Ana, { action: 'testimonial', body: 'Pessoa incrível' }, cookies.Bia)).body;
  assert.deepEqual([again.myTestimonial.body, again.myTestimonial.status], ['Pessoa incrível', 'pending']);
  assert.deepEqual(again.pending, [], 'only the owner gets the pending list');
  let owner = (await h.wall(ids.Ana, cookies.Ana)).body;
  assert.deepEqual(owner.pending.map(row => [row.body, row.author.name]), [['Pessoa incrível', 'Bia']]);
  assert.deepEqual(owner.testimonials, []);
  assert.deepEqual((await h.wall(ids.Ana, cookies.Duda)).body.testimonials, []);
  owner = (await h.write(ids.Ana, { action: 'testimonial-accept', id: owner.pending[0].id }, cookies.Ana)).body;
  assert.deepEqual(owner.testimonials.map(row => row.body), ['Pessoa incrível']);
  assert.deepEqual((await h.wall(ids.Ana, cookies.Duda)).body.testimonials.map(row => row.body), ['Pessoa incrível']);
  // Editing sends it back to the owner; the owner may remove an accepted one later.
  await h.write(ids.Ana, { action: 'testimonial', body: 'Pessoa incrível demais' }, cookies.Bia);
  owner = (await h.wall(ids.Ana, cookies.Ana)).body;
  assert.deepEqual([owner.testimonials.length, owner.pending.length], [0, 1]);
  owner = (await h.write(ids.Ana, { action: 'testimonial-accept', id: owner.pending[0].id }, cookies.Ana)).body;
  owner = (await h.write(ids.Ana, { action: 'testimonial-delete', id: owner.testimonials[0].id }, cookies.Ana)).body;
  assert.deepEqual(owner.testimonials, []);
  await h.write(ids.Ana, { action: 'testimonial', body: 'Gente boa' }, cookies.Duda);
  owner = (await h.wall(ids.Ana, cookies.Ana)).body;
  owner = (await h.write(ids.Ana, { action: 'testimonial-refuse', id: owner.pending[0].id }, cookies.Ana)).body;
  assert.deepEqual(owner.pending, []);
  assert.equal((await h.wall(ids.Ana, cookies.Duda)).body.myTestimonial, null);
  const other = await h.write(ids.Ana, { action: 'testimonial-accept', id: 'nope' }, cookies.Bia);
  assert.equal(other.status, 403, 'only the owner accepts');
});

test('Fans: a second toggle undoes the first; the page lists 6 and every fan with fans=all', async t => {
  const h = await setup(t);
  const fans = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7'];
  const { cookies, ids } = await crew(h, fans);
  for (const name of fans) await h.write(ids.Ana, { action: 'fan' }, cookies[name]);
  let page = (await h.wall(ids.Ana, cookies.Bia)).body;
  assert.deepEqual([page.fans.count, page.fans.list.length, page.fan], [7, 6, false]);
  assert.equal((await h.wall(ids.Ana, cookies.Bia, '?fans=all')).body.fans.list.length, 7);
  page = (await h.write(ids.Ana, { action: 'fan' }, cookies.F1)).body;
  assert.deepEqual([page.fans.count, page.fan], [6, false]);
});

test('Unread counts scraps and testimonials since the last visit, never the owner own nor held ones; seen clears it', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h);
  assert.deepEqual((await h.unread(cookies.Ana)).body, { memberId: ids.Ana, unread: 0 });
  await h.write(ids.Ana, { action: 'scrap', body: 'Oi' }, cookies.Bia);
  await h.write(ids.Ana, { action: 'testimonial', body: 'Gente boa' }, cookies.Bia);
  await h.write(ids.Ana, { action: 'scrap', body: 'um golpe' }, cookies.Bia);
  await h.write(ids.Bia, { action: 'scrap', body: 'Oi, Bia' }, cookies.Ana);
  assert.equal((await h.unread(cookies.Ana)).body.unread, 2);
  assert.equal((await h.wall(ids.Ana, cookies.Ana)).body.unread, 2);
  assert.equal((await h.write(ids.Ana, { action: 'seen' }, cookies.Ana)).status, 200);
  assert.equal((await h.unread(cookies.Ana)).body.unread, 0);
  assert.equal((await h.unread(cookies.Bia)).body.unread, 1);
});

test('A profile seen in one sub-account never shows the wall of another', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h);
  await h.write(ids.Ana, { action: 'scrap', body: 'Só na demo' }, cookies.Bia);
  await h.write(ids.Ana, { action: 'fan' }, cookies.Bia);
  const w2 = await h.workspace('Academia Dois');
  const there = await h.save({ name: 'Turma', visibility: 'public' }, w2);
  const ana = await h.signIn('ana@exemplo.test', 'Ana', w2), edu = await h.signIn('edu@exemplo.test', 'Edu', w2);
  await h.act(there, { action: 'join' }, ana, w2);
  await h.act(there, { action: 'join' }, edu, w2);
  const anaThere = (await h.member(w2, 'ana@exemplo.test')).id;
  const page = (await h.wall(anaThere, edu, '', w2)).body;
  assert.deepEqual([page.scraps, page.fans.count], [[], 0]);
});

test('A scrap from a member who deleted the profile keeps the registration name, never part of the e-mail', async t => {
  const h = await setup(t);
  const { group, ids, cookies } = await crew(h);
  const joao = await h.signIn('joao.silva1985@example.test');
  await h.act(group, { action: 'join' }, joao);
  await h.write(ids.Ana, { action: 'scrap', body: 'Oi, Ana' }, joao);
  assert.equal((await h.profile(joao, { action: 'delete' })).status, 200);
  const page = (await h.wall(ids.Ana, cookies.Ana)).body;
  assert.deepEqual(page.scraps.map(row => row.author.name), ['Membro']);
  assert.doesNotMatch(JSON.stringify(page), /joao|silva1985/);
});

test('The team queue lists held and reported scraps and testimonials; release shows them, delete removes them', async t => {
  const h = await setup(t);
  const { cookies, ids } = await crew(h, ['Duda']);
  const admin = body => h.call('/api/client-portal/demo/wall-admin?workspace=demo', body);
  assert.deepEqual((await admin()).body.items, []);
  // With the clock stopped, as on a fast machine, the three writes land in the same millisecond: the queue must still
  // come newest first.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await h.write(ids.Ana, { action: 'scrap', body: 'um golpe' }, cookies.Bia);
  const fine = (await h.write(ids.Ana, { action: 'scrap', body: 'Oi' }, cookies.Bia)).body.scraps[0].id;
  assert.equal((await h.write(ids.Ana, { action: 'scrap-report', id: fine, reason: 'chato' }, cookies.Duda)).body.scraps.find(row => row.id === fine).reported, true);
  await h.write(ids.Ana, { action: 'testimonial', body: 'golpe de mestre' }, cookies.Duda);
  let queue = (await admin()).body.items;
  assert.deepEqual(queue.map(row => [row.kind, row.body, row.owner, row.ownerId, row.author, row.held, row.reports.map(report => [report.name, report.reason])]), [
    ['testimonial', 'golpe de mestre', 'Ana', ids.Ana, 'Duda', 'Palavra-chave: golpe', []],
    ['scrap', 'Oi', 'Ana', ids.Ana, 'Bia', '', [['Duda', 'chato']]],
    ['scrap', 'um golpe', 'Ana', ids.Ana, 'Bia', 'Palavra-chave: golpe', []]]);
  queue = (await admin({ ownerId: ids.Ana, kind: 'scrap', id: queue[2].id, action: 'release' })).body.items;
  assert.equal(queue.length, 2);
  assert.ok((await h.wall(ids.Ana, cookies.Ana)).body.scraps.some(row => row.body === 'um golpe'), 'released: the owner sees it');
  queue = (await admin({ ownerId: ids.Ana, kind: 'scrap', id: fine, action: 'release' })).body.items;
  assert.deepEqual(queue.map(row => row.kind), ['testimonial']);
  assert.equal((await h.wall(ids.Ana, cookies.Duda)).body.scraps.find(row => row.id === fine).reported, false, 'kept, reports cleared');
  queue = (await admin({ ownerId: ids.Ana, kind: 'testimonial', id: queue[0].id, action: 'delete' })).body.items;
  assert.deepEqual(queue, []);
  assert.equal((await h.wall(ids.Ana, cookies.Duda)).body.myTestimonial, null);
  assert.equal((await admin({ ownerId: ids.Ana, kind: 'scrap', id: 'nope', action: 'delete' })).status, 404);
});

test('A community moderator cannot reach the profiles queue', async t => {
  const h = await setup(t);
  const { group, cookies, ids } = await crew(h);
  assert.equal((await h.call(`/api/client-portal/demo/community-admin/${group}?workspace=demo`, { action: 'member', memberId: ids.Ana, role: 'moderator' })).status, 200);
  // The same data behind a server that knows no team account: only the portal session of the member is there.
  // (The first server closes the shared database; this one leaves it open.)
  const { server, host } = makeServer({ store: Object.assign(Object.create(h.store), { close() {} }), auth: { user: async () => null, session: async () => null, hasSession: () => false }, allowLocalAccess: false, port: 0, socialScheduler: false });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const locked = async (path, body) => (await fetch(`http://${host}:${server.address().port}${path}`, body === undefined ? { headers: { Cookie: cookies.Ana } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookies.Ana }, body: JSON.stringify(body) })).status;
  assert.equal(await locked(`/api/client-portal/demo/wall/${ids.Bia}`), 200, 'the member session works on this server');
  assert.equal(await locked('/api/client-portal/demo/wall-admin?workspace=demo'), 401);
  assert.equal(await locked('/api/client-portal/demo/wall-admin?workspace=demo', { ownerId: ids.Bia, kind: 'scrap', id: 'x', action: 'delete' }), 401);
});

test('The mural document goes with the sub-account', () => {
  assert.equal(isDocument('mural-abc'), true);
  assert.ok(SATELLITE_KINDS.includes('mural'));
});

test('A new scrap asks for a push to the owner contact; push-contact queues only with a subscription', async () => {
  const store = createSqliteStore(':memory:');
  await store.insert('demo', { ...blank('Academia'), communities: [{ id: 'g1', name: 'Clube', active: true, moderation: { keywords: ['golpe'] } }] });
  await store.insert('community-demo', { profile: { name: 'Comunidades' }, groups: { g1: { members: { ana: { status: 'active' }, bia: { status: 'active' } }, posts: [] } } });
  const calls = [];
  const wall = makeMemberWall({ store, community: makeCommunity({ store }),
    clientPortal: { directory: async () => ({ members: [{ id: 'ana', name: 'Ana', contactId: 'c-ana' }, { id: 'bia', name: 'Bia' }] }) },
    accounts: { wallOpen: async () => true }, change: async (workspace, command) => { calls.push([workspace, command]); } });
  await wall.act('demo', { id: 'bia' }, 'ana', { action: 'scrap', body: 'Oi, Ana!' });
  await wall.act('demo', { id: 'bia' }, 'ana', { action: 'testimonial', body: 'Gente boa' });
  assert.deepEqual(calls, [
    ['demo', { type: 'push-contact', data: { contactId: 'c-ana', title: 'Novo recado de Bia', body: 'Oi, Ana!', url: '/portal/demo#perfil=ana', tag: 'mural-ana' } }],
    ['demo', { type: 'push-contact', data: { contactId: 'c-ana', title: 'Novo depoimento de Bia', body: 'Aceite ou recuse no seu perfil.', url: '/portal/demo#perfil=ana', tag: 'mural-ana' } }]]);
  // A held scrap stays quiet; the team releasing it sends the push that did not go out.
  calls.length = 0;
  const held = (await wall.act('demo', { id: 'bia' }, 'ana', { action: 'scrap', body: 'Um golpe' })).scraps[0];
  assert.deepEqual(calls, []);
  await wall.moderate('demo', { ownerId: 'ana', kind: 'scrap', id: held.id, action: 'release' });
  assert.deepEqual(calls.map(([, command]) => [command.data.title, command.data.body]), [['Novo recado de Bia', 'Um golpe']]);
  const s = { pushSubscriptions: [] }, item = { contactId: 'c-ana', title: 'T', body: 'B', url: '/u', tag: 't' };
  assert.equal(pushCommand(s, 'push-contact', item, { now: () => 1 }), 0);
  assert.equal((s.workflowOutbox || []).length, 0);
  s.pushSubscriptions.push({ kind: 'contact', contactId: 'c-ana', endpoint: 'https://push.test/1', p256dh: 'x', auth: 'y' });
  assert.equal(pushCommand(s, 'push-contact', item, { now: () => 1 }), 1);
  assert.deepEqual(s.workflowOutbox, [{ kind: 'push', target: 'contact', ...item }]);
});

test('The wall screen is served to the portal', async t => {
  const h = await setup(t);
  const served = await fetch(`${h.base}/portal-wall.js`);
  assert.equal(served.status, 200);
  assert.match(served.headers.get('content-type'), /javascript/);
  assert.match(await served.text(), /export function wallPart/);
});
