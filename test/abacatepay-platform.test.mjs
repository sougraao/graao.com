import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createAbacatePayHandler, signBody } from '../abacatepay.mjs';
import { startBilling } from './helpers/abacate.mjs';

const SECRET = 'abacate-seal-secret-for-the-tests-32';
const ORIGIN = 'https://app.graao.com';

// The graao root's own AbacatePay connection, and a handler on the same store talking to the fake gateway.
async function platform(t, { connected = true } = {}) {
  const b = await startBilling(t);
  const conn = connected ? await b.connect('agency') : null;
  const abacate = createAbacatePayHandler({ store: b.store, secret: SECRET, request: b.gateway.request });
  return { ...b, conn, abacate };
}
const createCalls = b => b.gateway.calls.filter(call => call.path === '/v2/subscriptions/create');

// Delivers a webhook straight to the handler, with the dependencies of the route under test.
async function deliver(p, event, deps = {}) {
  const raw = JSON.stringify({ id: `log_${Math.random()}`, apiVersion: 2, devMode: false, ...event });
  const req = Object.assign(Readable.from([Buffer.from(raw)]), { headers: { 'x-webhook-signature': signBody(raw) } });
  const url = new URL(`${p.conn.webhookUrl}?webhookSecret=${p.conn.webhookSecret}`);
  let out;
  await p.abacate.handleWebhook({ req, url, json: value => { out = value; return value; }, listWorkspaces: async () => [], changeAgency: async () => {}, ...deps });
  return out;
}
const rootAccounts = p => JSON.stringify(p.store.load('agency').accounts || {});

test('Assinar com teste cria o produto t15 uma vez, só cartão, com a política de tentativas', async t => {
  const p = await platform(t);
  const first = await p.abacate.subscribeAgency('agency-x', 'Unlimited', { trialDays: 15, publicOrigin: ORIGIN });
  await p.abacate.subscribeAgency('agency-x', 'Unlimited', { trialDays: 15, publicOrigin: ORIGIN, attempt: 1 });
  assert.equal(p.gateway.products.size, 1);
  const product = p.gateway.products.get('graao-agency-unlimited-t15');
  assert.deepEqual([product.trialDays, product.cycle, product.price], [15, 'MONTHLY', 29700]);
  const [call] = createCalls(p);
  assert.deepEqual(call.body.methods, ['CARD']);
  assert.deepEqual(call.body.retryPolicy, { maxRetry: 8, retryEvery: 3 });
  assert.deepEqual(call.body.metadata, { agency: 'agency-x', plan: 'Unlimited' });
  assert.equal(call.body.completionUrl, `${ORIGIN}/app?assinatura=ok`);
  assert.equal(call.body.returnUrl, `${ORIGIN}/app`);
  assert.equal(call.body.items[0].id, 'graao-agency-unlimited-t15');
  assert.equal(call.body.externalId, 'graao-agency-agency-x-unlimited-t15-0');
  assert.deepEqual({ ...first, checkoutId: '', url: '', createdAt: '' }, { provider: 'abacatepay', checkoutId: '', url: '', plan: 'Unlimited', amount: 297, trial: true, status: 'Pending', subscriptionId: '', createdAt: '' });
  assert.match(first.checkoutId, /^bill_/);
});

test('Sem teste usa cartão e Pix e o produto sem sufixo', async t => {
  const p = await platform(t);
  const sub = await p.abacate.subscribeAgency('agency-x', 'Starter', { publicOrigin: ORIGIN });
  const [call] = createCalls(p);
  assert.deepEqual(call.body.methods, ['CARD', 'PIX']);
  assert.equal(call.body.items[0].id, 'graao-agency-starter');
  assert.equal(call.body.externalId, 'graao-agency-agency-x-starter-full-0');
  assert.deepEqual([sub.trial, sub.amount], [false, 97]);
});

test('Teste antigo assinando antes do fim: produto com os dias que faltam, só cartão', async t => {
  const p = await platform(t);
  await p.abacate.subscribeAgency('agency-x', 'Agency Pro', { trialDays: 6, publicOrigin: ORIGIN });
  const [call] = createCalls(p);
  assert.equal(call.body.items[0].id, 'graao-agency-agency-pro-t6');
  assert.deepEqual(call.body.methods, ['CARD']);
  assert.equal(call.body.externalId, 'graao-agency-agency-x-agency-pro-t6-0');
});

test('Dois cliques com a mesma tentativa dão o mesmo link; outra tentativa dá outro', async t => {
  const p = await platform(t);
  const [a, b] = await Promise.all([1, 2].map(() => p.abacate.subscribeAgency('agency-x', 'Starter', { publicOrigin: ORIGIN })));
  assert.equal(a.checkoutId, b.checkoutId);
  const c = await p.abacate.subscribeAgency('agency-x', 'Starter', { publicOrigin: ORIGIN, attempt: 1 });
  assert.notEqual(c.checkoutId, a.checkoutId);
});

test('A raiz nunca é cobrada, plano e dias inválidos são recusados', async t => {
  const p = await platform(t);
  for (const [id, plan, opts] of [['agency', 'Starter', {}], ['agency-x', 'Ouro', {}], ['agency-x', 'Starter', { trialDays: 16 }], ['agency-x', 'Starter', { trialDays: -1 }]]) {
    await assert.rejects(p.abacate.subscribeAgency(id, plan, { publicOrigin: ORIGIN, ...opts }), { status: 400 });
  }
  assert.equal(createCalls(p).length, 0);
});

test('Sem conexão na raiz: 409 com a frase do graao', async t => {
  const p = await platform(t, { connected: false });
  await assert.rejects(p.abacate.subscribeAgency('agency-x', 'Starter', { publicOrigin: ORIGIN }), { status: 409, message: 'O graao ainda não ligou a cobrança. Tente de novo mais tarde.' });
  await assert.rejects(p.abacate.readAgencySubscription({ checkoutId: 'bill_1' }), { status: 409 });
});

test('readAgencySubscription: PENDING, TRIAL, ACTIVE e CANCELLED', async t => {
  const p = await platform(t);
  const { checkoutId } = await p.abacate.subscribeAgency('agency-x', 'Unlimited', { trialDays: 15, publicOrigin: ORIGIN });
  assert.equal((await p.abacate.readAgencySubscription({ checkoutId })).status, 'PENDING');
  assert.equal((await p.abacate.readAgencySubscription({ subscriptionId: 'subs_9' })).status, 'PENDING', 'não achada');
  const future = new Date(Date.now() + 5 * 86400000).toISOString(), next = new Date(Date.now() + 20 * 86400000).toISOString();
  p.gateway.setSubscription('subs_1', { checkoutId, trialEndsAt: future, nextChargeAt: next });
  assert.deepEqual(await p.abacate.readAgencySubscription({ checkoutId }), { status: 'TRIAL', nextChargeAt: next, trialEndsAt: future, subscriptionId: 'subs_1' });
  p.gateway.setSubscription('subs_1', { trialEndsAt: new Date(Date.now() - 86400000).toISOString() });
  assert.equal((await p.abacate.readAgencySubscription({ subscriptionId: 'subs_1' })).status, 'ACTIVE');
  p.gateway.setSubscription('subs_1', { status: 'CANCELLED' });
  assert.equal((await p.abacate.readAgencySubscription({ subscriptionId: 'subs_1', checkoutId })).status, 'CANCELLED');
});

test('changeAgencyPlan manda o id do produto sem teste do plano novo', async t => {
  const p = await platform(t);
  p.gateway.setSubscription('subs_1', {});
  await p.abacate.changeAgencyPlan('subs_1', 'Agency Pro');
  await p.abacate.changeAgencyPlan('subs_1', 'Agency Pro');
  const calls = p.gateway.calls.filter(c => c.path === '/v2/subscriptions/change-plan');
  assert.equal(calls.length, 2);
  assert.equal(p.gateway.productIds.get(calls[1].body.items[0].productId), 'graao-agency-agency-pro');
  assert.deepEqual([calls[1].body.id, calls[1].body.items[0].quantity], ['subs_1', 1]);
  assert.equal(p.gateway.products.get('graao-agency-agency-pro').trialDays, undefined);
  assert.equal(p.gateway.products.get('graao-agency-agency-pro').price, 49700);
});

test('cancelAgencySubscription cancela e não chama o gateway sem assinatura', async t => {
  const p = await platform(t);
  await p.abacate.cancelAgencySubscription('subs_1');
  await p.abacate.cancelAgencySubscription('');
  assert.equal(p.gateway.calls.filter(c => c.path === '/v2/subscriptions/cancel').length, 1);
});

test('trial_started de um checkout da agência-x chega a onPlatformEvent e não toca as subcontas da raiz', async t => {
  const p = await platform(t);
  p.store.insert('agency-x', { billing: { subscription: { checkoutId: 'bill_x', status: 'Pending' } } });
  const before = rootAccounts(p), seen = [];
  const event = { event: 'subscription.trial_started', data: { subscription: { id: 'subs_x', status: 'ACTIVE' }, checkout: { id: 'bill_x', frequency: 'SUBSCRIPTION', metadata: { agency: 'agency-x' } } } };
  const out = await deliver(p, event, { onPlatformEvent: async (...args) => { seen.push(args); }, onSubscription: async () => assert.fail('subconta') });
  assert.equal(out.handled, true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], 'agency-x');
  assert.equal(seen[0][1], 'subscription.trial_started');
  assert.equal(seen[0][2].subscription.id, 'subs_x');
  assert.equal(seen[0][3].devMode, false);
  assert.equal(rootAccounts(p), before);
});

test('Acha a agência pelo checkout anterior e pelo id da assinatura; a metadata não decide; sem agência segue o caminho de hoje', async t => {
  const p = await platform(t);
  p.store.insert('agency-old', { billing: { subscription: { checkoutId: 'bill_new' }, previous: [{ checkoutId: 'bill_old', subscriptionId: 'subs_old' }] } });
  p.store.insert('agency-sub', { billing: { subscription: { checkoutId: 'bill_s', subscriptionId: 'subs_s' } } });
  const seen = [], onPlatformEvent = async (id, event) => { seen.push([id, event]); };
  const sub = (id, checkout) => ({ event: 'subscription.renewed', data: { subscription: { id, status: 'ACTIVE' }, ...(checkout && { checkout: { id: checkout, frequency: 'SUBSCRIPTION', metadata: { agency: 'agency-sub' } } }) } });
  await deliver(p, sub('subs_1', 'bill_old'), { onPlatformEvent });
  await deliver(p, sub('subs_old'), { onPlatformEvent });
  await deliver(p, sub('subs_s'), { onPlatformEvent });
  assert.deepEqual(seen, [['agency-old', 'subscription.renewed'], ['agency-old', 'subscription.renewed'], ['agency-sub', 'subscription.renewed']]);
  let local = 0;
  await deliver(p, sub('subs_none', 'bill_none'), { onPlatformEvent, changeAgency: async () => { local++; } });
  assert.equal(seen.length, 3);
  assert.equal(local, 1);
});

test('Reembolso e contestação de uma cobrança da agência chegam a onPlatformEvent com a cobrança', async t => {
  const p = await platform(t);
  p.store.insert('agency-x', { billing: { subscription: { checkoutId: 'bill_x' } } });
  const seen = [];
  const onPlatformEvent = async (...args) => { seen.push(args); };
  for (const name of ['checkout.refunded', 'checkout.disputed']) {
    const out = await deliver(p, { event: name, data: { checkout: { id: 'bill_x', frequency: 'SUBSCRIPTION', status: 'REFUNDED', amount: 9700, paidAmount: 9700, updatedAt: '2026-12-01T00:00:00Z' } } }, { onPlatformEvent, changeAgency: async () => assert.fail('raiz') });
    assert.equal(out.handled, true);
  }
  assert.deepEqual(seen.map(a => [a[0], a[1]]), [['agency-x', 'checkout.refunded'], ['agency-x', 'checkout.disputed']]);
  assert.deepEqual([seen[0][3].charge.checkoutId, seen[0][3].charge.paidCents], ['bill_x', 9700]);
});

test('Aviso de subconta SaaS da raiz continua indo para a assinatura da subconta', async t => {
  const p = await platform(t);
  let called = 0;
  const out = await deliver(p, { event: 'subscription.renewed', data: { subscription: { id: 'subs_z', status: 'ACTIVE' }, checkout: { id: 'bill_z', frequency: 'SUBSCRIPTION' } } },
    { onPlatformEvent: async () => assert.fail('plataforma'), changeAgency: async (id, mutate) => { called++; mutate({ accounts: {} }); } });
  assert.equal(called, 1);
  assert.equal(out.handled, false);
});
