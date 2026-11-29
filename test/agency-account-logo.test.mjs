// Logo das subcontas no seletor "Trocar para uma subconta": a versão vai no overview da agência e a imagem sai de
// /api/agency/account-logo, vinda da marca padrão ou, sem ela, do logo do perfil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSqliteStore } from '../storage.mjs';
import { accountLogo } from '../agency-model.mjs';
import { makeServer } from '../server.mjs';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const png = `data:image/png;base64,${PNG}`;

test('accountLogo prefers the default brand board and falls back to the profile logo', () => {
  assert.equal(accountLogo({ brandBoards: [{ logo: 'https://a.test/x.png' }, { isDefault: true, logo: png }] }), png);
  assert.equal(accountLogo({ brandBoards: [], profile: { logoFileId: 'f1' }, files: [{ id: 'f1', data: png }] }), png);
  assert.equal(accountLogo({ profile: { logoFileId: 'f1' }, files: [{ id: 'f1', data: 'data:application/pdf;base64,AAAA' }] }), '');
  assert.equal(accountLogo({}), '');
});

test('the agency overview carries the logo version and the route serves the image', async t => {
  const { server, host } = makeServer({ store: createSqliteStore(':memory:'), auth: null, allowLocalAccess: true, port: 0, socialScheduler: false });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const demo = async () => (await (await fetch(`${base}/api/agency`)).json()).overview.accounts.find(a => a.id === 'demo');

  assert.equal((await fetch(`${base}/api/state?workspace=demo`)).status, 200);
  assert.equal((await demo()).logo, '', 'no logo yet');
  assert.equal((await fetch(`${base}/api/agency/account-logo?id=demo`)).status, 404);

  assert.equal((await post('/api/action?workspace=demo', { type: 'save', key: 'brandBoards', data: { name: 'Demo', logo: png } })).status, 200);
  const version = (await demo()).logo;
  assert.match(version, /^[0-9a-f]{12}$/);
  const image = await fetch(`${base}/api/agency/account-logo?id=demo&v=${version}`);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(PNG, 'base64'));
  assert.equal((await fetch(`${base}/api/agency/account-logo?id=..%2Fx`)).status, 404);
  // O seletor de dentro da subconta pede as versões de todas as subcontas visíveis de uma vez.
  assert.deepEqual((await (await fetch(`${base}/api/agency/account-logos`)).json()).logos, { demo: version });
});
