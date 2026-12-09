import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';

// A portal with communities: the team saves groups, members sign in by the invite link.
async function setup(t) {
  const store = createSqliteStore(':memory:');
  const { server, host } = makeServer({ store, auth: null, allowLocalAccess: true, port: 0, socialScheduler: false });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body, headers = {}) => {
    const response = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
  };
  const portal = '/api/client-portal/demo';
  const signIn = async (email, name = '') => {
    const { body } = await call(`${portal}/admin`, { action: 'invite', email, name });
    const token = body.accessPath.split('#access=')[1];
    return (await call(`${portal}/exchange`, { token })).cookie.split(';')[0];
  };
  const save = data => call('/api/action', { type: 'save', key: 'communities', data });
  const update = (id, data) => call('/api/action', { type: 'save', key: 'communities', id, data });
  const as = cookie => ({ Cookie: cookie });
  const act = (group, body, cookie) => call(`${portal}/community/${group}`, body, as(cookie));
  const view = async (group, cookie) => (await call(`${portal}/community/${group}`, undefined, as(cookie))).body.community;
  const admin = (body, group = '') => call(`${portal}/community-admin${group ? `/${group}` : ''}`, body);
  const visit = async group => (await call(`${portal}/community-visit/${group}`)).body.community;
  return { base, call, save, update, signIn, act, view, admin, visit };
}
export { setup };

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

test('Group view carries the personality, the ficha and the luck of the day', async t => {
  const { save, update, signIn, act, view, admin, visit } = await setup(t);
  const b = (await save({ name: 'B' })).body.id, c = (await save({ name: 'C' })).body.id;
  const a = (await save({ name: 'A', style: 'nostalgic', pattern: 'dots', category: 'Música', luck: { enabled: true, phrases: ['Só esta'] }, related: [b, c] })).body.id;
  await update(c, { active: false });
  const ana = await signIn('ana@example.test'), bia = await signIn('bia@example.test');
  await act(a, { action: 'join' }, ana);
  let community = await view(a, ana);
  assert.deepEqual([community.group.style, community.group.pattern, community.group.discussionLayout, community.group.category], ['nostalgic', 'dots', 'forum', 'Música']);
  assert.deepEqual(community.group.related.map(row => row.name), ['B']);
  assert.ok(Date.parse(community.group.createdAt));
  assert.equal(community.group.createdBy, 'Demo Workspace');
  assert.equal(community.luck, 'Só esta');
  assert.ok(Date.parse(community.membership.joinedAt), 'membro desde');
  assert.deepEqual(community.moderators, []);
  await act(a, { action: 'join' }, bia);
  const biaId = (await admin(undefined, a)).body.members.find(row => row.name === 'bia').id;
  await admin({ action: 'member', memberId: biaId, status: 'active', role: 'moderator' }, a);
  community = await view(a, ana);
  assert.deepEqual(community.moderators, ['bia']);
  const preview = await visit(a);
  assert.deepEqual([preview.style, preview.pattern, preview.category], ['nostalgic', 'dots', 'Música']);
  assert.equal(preview.posts, undefined);
});

test('Forum order follows the last reply, before the 100 cut', async t => {
  const { save, signIn, act, view, admin } = await setup(t);
  const a = (await save({ name: 'Fórum', discussionLayout: 'forum' })).body.id;
  const ana = await signIn('ana@example.test');
  await act(a, { action: 'join' }, ana);
  const first = await admin({ action: 'post', title: 'Tópico 0', body: 'O mais antigo' }, a);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const oldestId = first.body.posts.find(post => post.title === 'Tópico 0').id;
  for (let n = 1; n <= 100; n++) await admin({ action: 'post', title: `Tópico ${n}`, body: 'Texto' }, a);
  const oldest = (await view(a, ana)).posts.find(post => post.title === 'Tópico 0');
  assert.equal(oldest, undefined, 'without a reply the oldest topic is past the cut');
  await pause(5);
  assert.equal((await act(a, { action: 'comment', postId: oldestId, body: 'Resposta nova' }, ana)).status, 200);
  const community = await view(a, ana);
  assert.equal(community.posts.length, 100);
  assert.equal(community.posts[0].id, oldestId);
  assert.ok(community.posts[0].activity > community.posts[0].created);
});

test('A modern group keeps the feed order and no luck', async t => {
  const { save, signIn, act, view } = await setup(t);
  const b = (await save({ name: 'Moderna' })).body.id;
  const ana = await signIn('ana@example.test');
  await act(b, { action: 'join' }, ana);
  const p1 = (await act(b, { action: 'post', title: 'Primeira', body: 'Texto' }, ana)).body.community.posts[0].id;
  await pause(5);
  await act(b, { action: 'post', title: 'Segunda', body: 'Texto' }, ana);
  await pause(5);
  await act(b, { action: 'comment', postId: p1, body: 'Comentário' }, ana);
  const community = await view(b, ana);
  assert.deepEqual(community.posts.map(post => post.title), ['Segunda', 'Primeira']);
  assert.equal(community.luck, '');
  assert.equal(community.group.discussionLayout, 'feed');
  assert.equal(community.group.style, 'modern');
});

test('Testimonials: one per member, editing goes back to pending, only approved show', async t => {
  const { save, signIn, act, view, admin } = await setup(t);
  const g = (await save({ name: 'Clube' })).body.id;
  const ana = await signIn('ana@example.test'), bia = await signIn('bia@example.test'), caio = await signIn('caio@example.test');
  for (const who of [ana, bia]) await act(g, { action: 'join' }, who);
  assert.equal((await act(g, { action: 'testimonial', body: 'Quero escrever' }, caio)).status, 403, 'only members write');
  assert.equal((await act(g, { action: 'testimonial', body: '' }, ana)).status, 400);
  await act(g, { action: 'testimonial', body: 'Texto' }, ana);
  await act(g, { action: 'testimonial', body: 'Texto novo' }, ana);
  let staff = (await admin(undefined, g)).body;
  assert.deepEqual(staff.testimonials.map(row => [row.name, row.body, row.status]), [['ana', 'Texto novo', 'pending']]);
  assert.equal((await view(g, bia)).testimonials.count, 0);
  assert.equal((await admin({ action: 'testimonial-approve', testimonialId: staff.testimonials[0].id }, g)).status, 200);
  assert.deepEqual((await view(g, bia)).testimonials.approved.map(row => [row.name, row.body]), [['ana', 'Texto novo']]);
  assert.equal((await view(g, bia)).group.testimonialCount, 1);
  await act(g, { action: 'testimonial', body: 'Mudei' }, ana);
  assert.equal((await view(g, bia)).testimonials.count, 0, 'editing goes back to pending');
  assert.deepEqual((await view(g, ana)).testimonials.mine, { body: 'Mudei', status: 'pending' });
  assert.deepEqual((await view(g, bia)).testimonials.pending, [], 'a plain member sees no queue');
  const review = await act(g, { action: 'testimonial-review', testimonialId: staff.testimonials[0].id, decision: 'approve' }, bia);
  assert.equal(review.status, 403);
  assert.match(review.body.error, /Somente moderadores/);
  const biaId = (await admin(undefined, g)).body.members.find(row => row.name === 'bia').id;
  await admin({ action: 'member', memberId: biaId, status: 'active', role: 'moderator' }, g);
  const queue = (await view(g, bia)).testimonials.pending;
  assert.deepEqual(queue.map(row => row.body), ['Mudei']);
  assert.equal((await act(g, { action: 'testimonial-review', testimonialId: queue[0].id, decision: 'approve' }, bia)).status, 200);
  assert.equal((await view(g, ana)).testimonials.count, 1);
  await act(g, { action: 'testimonial', body: 'x'.repeat(601) }, bia);
  staff = (await admin(undefined, g)).body;
  assert.equal(staff.testimonials.find(row => row.name === 'bia').body.length, 600);
  assert.equal(staff.testimonials[0].status, 'pending', 'pending first');
  await admin({ action: 'testimonial-reject', testimonialId: staff.testimonials[0].id }, g);
  assert.equal((await admin(undefined, g)).body.testimonials.find(row => row.name === 'bia').status, 'rejected');
  await act(g, { action: 'testimonial-delete' }, ana);
  assert.equal((await view(g, ana)).testimonials.mine, null);
  assert.equal((await admin({ action: 'testimonial-approve', testimonialId: 'nada' }, g)).status, 404);
});

test('Visitors see up to 3 approved testimonials, first name only', async t => {
  const { save, signIn, act, admin, visit } = await setup(t);
  const g = (await save({ name: 'Clube' })).body.id;
  for (const [email, name] of [['ana@example.test', 'Ana Maria Souza'], ['bia@example.test', 'Bia Lima'], ['carla@example.test', 'Carla'], ['dora@example.test', 'Dora Reis']]) {
    const who = await signIn(email, name);
    await act(g, { action: 'join' }, who);
    await act(g, { action: 'testimonial', body: `Gosto muito, ${name}` }, who);
    await pause(5);
  }
  for (const row of (await admin(undefined, g)).body.testimonials) await admin({ action: 'testimonial-approve', testimonialId: row.id }, g);
  const preview = await visit(g);
  assert.equal(preview.testimonials.length, 3);
  assert.deepEqual(preview.testimonials.map(row => row.name), ['Dora', 'Carla', 'Bia']);
  assert.ok(preview.testimonials.every(row => !('photo' in row) && !row.name.includes(' ')));
});

test('A visitor never sees part of the e-mail of a member without a name: the testimonial is signed Membro', async t => {
  const { save, signIn, act, admin, visit } = await setup(t);
  const g = (await save({ name: 'Clube' })).body.id;
  const who = await signIn('joao.silva1985@example.test');
  await act(g, { action: 'join' }, who);
  await act(g, { action: 'testimonial', body: 'Muito bom' }, who);
  for (const row of (await admin(undefined, g)).body.testimonials) await admin({ action: 'testimonial-approve', testimonialId: row.id }, g);
  const preview = await visit(g);
  assert.deepEqual(preview.testimonials, [{ name: 'Membro', body: 'Muito bom' }]);
});

test('New portal files are served', async t => {
  const { base } = await setup(t);
  for (const file of ['/portal-community-forum.js', '/portal-community-personality.js']) assert.equal((await fetch(base + file)).status, 200, file);
});
