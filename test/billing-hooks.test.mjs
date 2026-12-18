import test from 'node:test';
import assert from 'node:assert/strict';
import { createAsaasHandler, webhookEvents } from '../asaas.mjs';
import { createSqliteStore } from '../storage.mjs';
import { fakeAsaas, KEY_SHOP, sandboxKey, startBilling } from './helpers/asaas.mjs';

const ORIGIN = 'https://app.graao.test';
const URL_DEMO = `${ORIGIN}/api/asaas/webhook/agency/demo`;
function setup(t) {
  const store = createSqliteStore(':memory:'), gateway = fakeAsaas();
  t.after(() => store.close());
  const asaas = createAsaasHandler({ store, secret: 'seal-secret-with-more-than-32-chars!', request: gateway.request });
  return { store, gateway, asaas, calls: () => gateway.calls.filter(call => call.path.startsWith('/webhooks')).map(call => call.method) };
}

test('Conexão nova cadastra o webhook com o segredo no cabeçalho e os avisos de que o graao precisa', async t => {
  const { gateway, asaas, store } = setup(t);
  const view = await asaas.connect('agency', 'demo', KEY_SHOP, ORIGIN);
  const [hook] = gateway.webhooks;
  for (const event of ['CHECKOUT_PAID', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_REFUNDED', 'PAYMENT_OVERDUE', 'PAYMENT_CHARGEBACK_REQUESTED', 'SUBSCRIPTION_CREATED', 'SUBSCRIPTION_DELETED']) assert.ok(webhookEvents.includes(event), event);
  assert.deepEqual([hook.url, hook.events, hook.enabled, hook.interrupted, hook.sendType, hook.email], [URL_DEMO, webhookEvents, true, false, 'SEQUENTIALLY', 'dono@asaas.test']);
  assert.equal(hook.authToken, store.load('asaas-agency').subaccounts.demo.webhookSecret);
  assert.deepEqual([view.webhookStatus, view.webhookOutdated, view.devMode, view.storeName], ['registered', false, false, 'Loja Teste']);
  assert.equal(JSON.stringify(view).includes(KEY_SHOP), false, 'a chave nunca volta');
});

test('A chave de teste fala com o sandbox do Asaas; chave fora do formato nem chega a ele', async t => {
  const { gateway, asaas } = setup(t);
  await assert.rejects(asaas.connect('agency', 'demo', 'abc_dev_123456789012345', ORIGIN), /começa com \$aact_/);
  assert.equal(gateway.calls.length, 0);
  await assert.rejects(asaas.connect('agency', 'demo', '$aact_prod_chave_que_nao_existe', ORIGIN), /Chave do Asaas recusada/);
  const view = await asaas.connect('agency', 'demo', sandboxKey(KEY_SHOP), ORIGIN);
  assert.equal(view.devMode, true);
  assert.ok(gateway.calls.filter(call => call.auth).every(call => call.host === (call.auth.includes('_hmlg_') ? 'api-sandbox.asaas.com' : 'api.asaas.com')));
});

test('Conectar de novo atualiza o webhook que já existe (o que também retoma a fila pausada) e apaga os repetidos', async t => {
  const { gateway, asaas, calls } = setup(t);
  await asaas.connect('agency', 'demo', KEY_SHOP, ORIGIN);
  gateway.webhooks.push({ id: 'webh_repetido', url: URL_DEMO, events: [] }, { id: 'webh_outro', url: 'https://loja.example/hook', events: ['PAYMENT_RECEIVED'] });
  gateway.webhooks[0].interrupted = true;
  gateway.calls.length = 0;
  await asaas.connect('agency', 'demo', KEY_SHOP, ORIGIN);
  assert.deepEqual(calls(), ['GET', 'PUT', 'DELETE']);
  assert.deepEqual(gateway.webhooks.map(row => [row.id, row.interrupted]), [[gateway.webhooks[0].id, false], ['webh_outro', undefined]], 'o aviso de outro sistema fica');
});

test('Se o Asaas recusar o webhook, a conexão fica e a tela mostra o erro; atualizar tenta de novo com o mesmo segredo', async t => {
  const { gateway, asaas, store } = setup(t);
  gateway.state.failWebhooks = true;
  const view = await asaas.connect('agency', 'demo', KEY_SHOP, ORIGIN);
  assert.deepEqual([view.connected, view.webhookStatus, view.webhookOutdated, view.webhookError], [true, 'failed', true, 'Limite de webhooks atingido.']);
  await assert.rejects(asaas.refreshWebhook('agency', 'demo', ORIGIN), /Limite de webhooks/);
  gateway.state.failWebhooks = false;
  const secret = store.load('asaas-agency').subaccounts.demo.webhookSecret;
  const fixed = await asaas.refreshWebhook('agency', 'demo', ORIGIN);
  assert.deepEqual([fixed.webhookStatus, fixed.webhookOutdated, gateway.webhooks[0].authToken], ['registered', false, secret]);
});

test('Desconectar apaga o webhook no Asaas, que senão ficaria batendo e pausaria a fila', async t => {
  const { gateway, asaas } = setup(t);
  await asaas.connect('agency', 'demo', KEY_SHOP, ORIGIN);
  gateway.webhooks.push({ id: 'webh_outro', url: 'https://loja.example/hook' });
  const view = await asaas.disconnect('agency', 'demo', ORIGIN);
  assert.equal(view.connected, false);
  assert.deepEqual(gateway.webhooks.map(row => row.id), ['webh_outro']);
});

test('Atualizar exige conexão e endereço público, e a rota exige permissão', async t => {
  const c = setup(t);
  await assert.rejects(c.asaas.refreshWebhook('agency', 'demo', ORIGIN), error => error.status === 409);
  await c.asaas.connect('agency', 'demo', KEY_SHOP, ORIGIN);
  await assert.rejects(c.asaas.refreshWebhook('agency', 'demo', 'http://localhost:1'), /HTTPS/);
  const b = await startBilling(t);
  const conn = await b.connect();
  assert.equal(conn.webhookStatus, 'manual', 'endereço local não cadastra webhook');
  assert.equal((await b.send('/api/asaas/workspace/refresh-webhook?workspace=demo', {})).status, 400, 'a rota existe e responde o motivo');
  const user = (await b.send('/api/agency/action', { type: 'save', key: 'users', data: { first: 'Lia', last: 'Melo', email: 'lia@example.test', role: 'Account User', accounts: ['demo'], permissionMode: 'restricted', permissions: ['contacts'] } })).body.result;
  assert.equal((await b.send('/api/asaas/workspace/refresh-webhook?workspace=demo', {}, { 'X-Go-User': user })).status, 403);
});

test('O aviso só entra com o segredo certo, uma vez por id, e o de outra conta do Asaas é ignorado', async t => {
  const b = await startBilling(t), conn = await b.connect();
  const notice = { id: 'evt_x', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_alheio', status: 'RECEIVED', value: 50, externalReference: 'pedido-42-do-outro-sistema' } };
  const post = (body, token) => fetch(conn.webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { 'asaas-access-token': token }) }, body: JSON.stringify(body) });
  assert.equal((await post(notice)).status, 401);
  assert.equal((await post(notice, 'f'.repeat(48))).status, 401);
  const first = await (await post(notice, conn.webhookSecret)).json();
  assert.deepEqual([first.ok, first.handled], [true, false], 'a mesma conta cobra outras coisas: o graao não mexe');
  assert.equal((await (await post(notice, conn.webhookSecret)).json()).duplicate, true);
  assert.equal((await (await post({ id: 'evt_y', event: 'ACCOUNT_STATUS_UPDATED' }, conn.webhookSecret)).json()).handled, false);
});
