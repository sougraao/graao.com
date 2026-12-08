// O endereço do portal do cliente saía com o do graao (www.graao.com/portal/<subconta>) no painel, no QR Code, nos
// links de acesso e nos e-mails, mesmo com o domínio White Label da agência no ar (3/12/2026). Para os clientes, o
// portal usa o domínio da agência; sem ele, o endereço de sempre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { makeClientPortal } from '../client-portal.mjs';
import { createSqliteStore } from '../storage.mjs';

test('portal: o painel, o link mágico e o e-mail de acesso saem com o domínio da agência', async () => {
  const store = createSqliteStore(':memory:');
  const { ready } = makeServer({ store, auth: null, allowLocalAccess: true, port: 0, socialScheduler: false });
  await ready;
  const sent = [];
  let domain = 'https://soci.app.br';
  const portal = makeClientPortal({ store, publicOrigin: 'https://www.graao.example', from: 'portal@graao.example', mailKey: 'example-key',
    request: async (url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ id: 'mail-id' }); },
    linkOrigin: async () => domain });
  const state = await store.load('demo');
  assert.equal((await portal.admin('demo', state)).mailOrigin, 'https://soci.app.br', 'o endereço e o QR Code do painel');
  assert.equal((await portal.admin('demo', state, { action: 'magic', email: 'aluno@example.test' })).mailOrigin, 'https://soci.app.br', 'o link mágico');
  await portal.admin('demo', state, { action: 'invite', email: 'aluno@example.test', sendEmail: true });
  assert.match(sent[0].text, /Acesse: https:\/\/soci\.app\.br\/portal\/demo#access=[\w-]{43}/, 'o convite por e-mail');
  assert.equal((await portal.admin('demo', state, { action: 'settings', color: '#b71889', enabled: true })).mailOrigin, 'https://soci.app.br');
  domain = '';
  assert.equal((await portal.admin('demo', state)).mailOrigin, 'https://www.graao.example', 'sem domínio, o endereço de sempre');
});

test('portal: o servidor lê o domínio White Label da agência dona da subconta', async t => {
  const store = createSqliteStore(':memory:');
  const { server, host, ready } = makeServer({ store, auth: null, allowLocalAccess: true, port: 0, socialScheduler: false,
    portalOptions: { publicOrigin: 'https://www.graao.example' } });
  await ready;
  await store.change('agency', state => { state.company = { ...state.company, domain: 'soci.app.br' }; });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://${host}:${server.address().port}/api/client-portal/demo/admin`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.mailOrigin, 'https://soci.app.br');
  assert.equal(body.path, '/portal/demo');
});
