// Entrada de visitante: quem abre o link de uma comunidade sem sessão no portal vê quem ela é e recebe por e-mail
// um link de acesso que abre nela.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';

async function start(t, portalOptions) {
  const { server, host } = makeServer({ allowLocalAccess: true, auth: null, dbPath: ':memory:', port: 0, socialScheduler: false, portalOptions });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body, headers = {}) => {
    const r = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.get('set-cookie'), body: await r.json() };
  };
  const save = async (key, data, id) => { const r = await call('/api/action?workspace=demo', { type: 'save', key, id, data }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.id; };
  return { call, save };
}

const mailer = deliveries => ({ publicOrigin: 'https://graao.example', from: 'portal@graao.example', mailKey: 'example-key',
  async request(url, options) { assert.equal(url, 'https://api.resend.com/emails'); deliveries.push(JSON.parse(options.body)); return Response.json({ id: 'mail' }); } });

test('Visitante de comunidade pública: prévia sem conteúdo, link por e-mail que abre na comunidade e limites contra abuso', async t => {
  const deliveries = [];
  const { call, save } = await start(t, mailer(deliveries));
  const portal = '/api/client-portal/demo';
  const group = await save('communities', { name: 'GraaoClub', description: 'Tecnologia e criatividade', visibility: 'public' });

  const preview = await call(`${portal}/community-visit/${group}`);
  assert.equal(preview.status, 200);
  assert.equal(preview.body.emailReady, true);
  assert.deepEqual([preview.body.community.name, preview.body.community.visibility, preview.body.community.memberCount, preview.body.community.access], ['GraaoClub', 'public', 0, 'free']);
  for (const hidden of ['posts', 'members', 'channels', 'plans', 'questions']) assert.equal(preview.body.community[hidden], undefined, hidden);
  assert.equal((await call(`${portal}/community-visit/00000000-0000-4000-8000-000000000000`)).status, 404);

  assert.equal((await call(`${portal}/community-visit/${group}`, { email: 'sem-arroba' })).status, 400);
  const sent = await call(`${portal}/community-visit/${group}`, { name: 'Bia', email: 'Bia@Example.test' });
  assert.deepEqual([sent.status, sent.body], [200, { sent: true }]);
  assert.equal(deliveries.length, 1);
  assert.deepEqual(deliveries[0].to, ['bia@example.test']);
  assert.equal(deliveries[0].subject, 'Seu link para entrar em GraaoClub');
  assert.match(deliveries[0].text, /expira em 24 horas/);
  const [, token, target] = deliveries[0].text.match(/https:\/\/graao\.example\/portal\/demo#access=([\w-]+)&comunidade=([\w-]+)/);
  assert.equal(target, group);

  const cookie = (await call(`${portal}/exchange`, { token })).cookie.split(';')[0];
  const home = (await call(`${portal}/home`, undefined, { Cookie: cookie })).body;
  assert.equal(home.signedIn, true);
  assert.equal(home.member.name, 'Bia');
  assert.equal((await call(`${portal}/community/${group}`, undefined, { Cookie: cookie })).body.community.membership, null);
  const joined = await call(`${portal}/community/${group}`, { action: 'join' }, { Cookie: cookie });
  assert.equal(joined.body.community.membership.status, 'active');
  assert.equal((await call(`${portal}/community-visit/${group}`)).body.community.memberCount, 1);

  // The same address again: a new link until three are waiting, then nothing more is sent (the answer does not change).
  for (let n = 0; n < 4; n++) assert.deepEqual((await call(`${portal}/community-visit/${group}`, { email: 'bia@example.test' })).body, { sent: true });
  assert.equal(deliveries.length, 4);
  const members = (await call(`${portal}/admin`)).body.members;
  assert.equal(members.filter(row => row.email === 'bia@example.test').length, 1, 'the same person, not a new member');

  // A client whose access was revoked gets no link from the visitor form.
  await call(`${portal}/admin`, { action: 'revoke', id: members[0].id });
  assert.deepEqual((await call(`${portal}/community-visit/${group}`, { email: 'bia@example.test' })).body, { sent: true });
  assert.equal(deliveries.length, 4);

  // An inactive community is not shown to visitors.
  await save('communities', { active: false }, group);
  assert.equal((await call(`${portal}/community-visit/${group}`)).status, 404);

  // Ten requests per connection every ten minutes (seven so far, the refused address included).
  const other = await save('communities', { name: 'Outra', visibility: 'private' });
  for (const email of ['c1@example.test', 'c2@example.test', 'c3@example.test']) assert.equal((await call(`${portal}/community-visit/${other}`, { email })).status, 200);
  assert.equal((await call(`${portal}/community-visit/${other}`, { email: 'c4@example.test' })).status, 429);
});

test('Visitante de comunidade privada pede para entrar; sem e-mail configurado o formulário não aparece', async t => {
  const deliveries = [];
  const { call, save } = await start(t, mailer(deliveries));
  const portal = '/api/client-portal/demo';
  const group = await save('communities', { name: 'Círculo', visibility: 'private' });
  await call(`${portal}/community-visit/${group}`, { name: 'Caio', email: 'caio@example.test' });
  const token = deliveries[0].text.match(/#access=([\w-]+)/)[1];
  const cookie = (await call(`${portal}/exchange`, { token })).cookie.split(';')[0];
  const asked = (await call(`${portal}/community/${group}`, { action: 'join' }, { Cookie: cookie })).body.community;
  assert.equal(asked.membership.status, 'requested');
  assert.equal(asked.posts, undefined);

  const quiet = await start(t, {});
  const closed = await quiet.save('communities', { name: 'Sem e-mail' });
  assert.equal((await quiet.call(`${portal}/community-visit/${closed}`)).body.emailReady, false);
  const refused = await quiet.call(`${portal}/community-visit/${closed}`, { email: 'x@example.test' });
  assert.deepEqual([refused.status, refused.body.error], [503, 'A entrada por e-mail ainda não está disponível. Peça o acesso à equipe.']);
});
