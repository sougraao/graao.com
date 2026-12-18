import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createAsaasHandler } from '../asaas.mjs';
import { dayIn, metadataIn, noticeOf, referenceOf, startBilling } from './helpers/asaas.mjs';

const SECRET = 'asaas-seal-secret-for-the-tests-32';
const ORIGIN = 'https://app.graao.com';
const at = day => new Date(`${day}T00:00:00-03:00`).toISOString();

// The graao root's own Asaas connection, and a handler on the same store talking to the fake gateway.
async function platform(t, { connected = true } = {}) {
  const b = await startBilling(t);
  const conn = connected ? await b.connect('agency') : null;
  const asaas = createAsaasHandler({ store: b.store, secret: SECRET, request: b.gateway.request });
  return { ...b, conn, asaas };
}
const created = p => p.gateway.calls.filter(call => call.path === '/checkouts');

// Delivers a notice straight to the handler, with the dependencies of the route under test.
let seq = 0;
async function deliver(p, fact, deps = {}) {
  const raw = JSON.stringify({ id: `evt_platform_${++seq}`, ...noticeOf(p.gateway, fact) });
  const req = Object.assign(Readable.from([Buffer.from(raw)]), { headers: { 'asaas-access-token': p.conn.webhookSecret } });
  let out;
  await p.asaas.handleWebhook({ req, url: new URL(p.conn.webhookUrl), json: value => { out = value; return value; }, listWorkspaces: async () => [], changeAgency: async () => {}, ...deps });
  return out;
}
const rootAccounts = p => JSON.stringify(p.store.load('agency').accounts || {});

test('Assinar com teste: link de assinatura mensal no cartão, primeira cobrança no fim do teste', async t => {
  const p = await platform(t);
  const first = await p.asaas.subscribeAgency('agency-x', 'Growth', { trialDays: 15, publicOrigin: ORIGIN });
  const [call] = created(p);
  assert.deepEqual([call.body.billingTypes, call.body.chargeTypes, call.body.subscription], [['CREDIT_CARD'], ['RECURRENT'], { cycle: 'MONTHLY', nextDueDate: dayIn(15) }]);
  assert.deepEqual([call.body.items[0].name, call.body.items[0].value], ['graao Growth', 297]);
  assert.deepEqual(metadataIn(call.body), { agency: 'agency-x', plan: 'Growth' });
  assert.deepEqual(call.body.callback, { successUrl: `${ORIGIN}/app?assinatura=ok`, cancelUrl: `${ORIGIN}/app`, expiredUrl: `${ORIGIN}/app` });
  assert.deepEqual({ ...first, checkoutId: '', url: '', createdAt: '', expiresAt: '' }, { provider: 'asaas', checkoutId: '', url: '', amount: 297, plan: 'Growth', trial: true, status: 'Pending', subscriptionId: '', createdAt: '', expiresAt: '' });
  assert.match(first.checkoutId, /^bill_/);
});

test('Sem teste a primeira cobrança é hoje; teste antigo usa os dias que faltam', async t => {
  const p = await platform(t);
  const sub = await p.asaas.subscribeAgency('agency-x', 'Starter', { publicOrigin: ORIGIN });
  await p.asaas.subscribeAgency('agency-x', 'Agency Pro', { trialDays: 6, publicOrigin: ORIGIN });
  assert.deepEqual(created(p).map(call => call.body.subscription.nextDueDate), [dayIn(0), dayIn(6)]);
  assert.deepEqual([sub.trial, sub.amount], [false, 97]);
});

test('A raiz nunca é cobrada, plano e dias inválidos são recusados', async t => {
  const p = await platform(t);
  for (const [id, plan, opts] of [['agency', 'Starter', {}], ['agency-x', 'Ouro', {}], ['agency-x', 'Starter', { trialDays: 16 }], ['agency-x', 'Starter', { trialDays: -1 }]]) {
    await assert.rejects(p.asaas.subscribeAgency(id, plan, { publicOrigin: ORIGIN, ...opts }), { status: 400 });
  }
  assert.equal(created(p).length, 0);
});

test('Sem conexão na raiz: 409 com a frase do graao', async t => {
  const p = await platform(t, { connected: false });
  await assert.rejects(p.asaas.subscribeAgency('agency-x', 'Starter', { publicOrigin: ORIGIN }), { status: 409, message: 'O graao ainda não ligou a cobrança. Tente de novo mais tarde.' });
  await assert.rejects(p.asaas.readAgencySubscription({ checkoutId: 'bill_1' }), { status: 409 });
});

test('readAgencySubscription: PENDING, TRIAL, ACTIVE, UNPAID e CANCELLED', async t => {
  const p = await platform(t);
  const { checkoutId } = await p.asaas.subscribeAgency('agency-x', 'Growth', { trialDays: 15, publicOrigin: ORIGIN });
  assert.equal((await p.asaas.readAgencySubscription({ checkoutId })).status, 'PENDING', 'ninguém cadastrou o cartão');
  assert.equal((await p.asaas.readAgencySubscription({ subscriptionId: 'subs_9' })).status, 'PENDING', 'não achada');
  p.gateway.sign(checkoutId, { subscriptionId: 'subs_1', paymentId: 'pay_1' });
  assert.deepEqual(await p.asaas.readAgencySubscription({ checkoutId }), { status: 'TRIAL', nextChargeAt: at(dayIn(15)), trialEndsAt: at(dayIn(15)), subscriptionId: 'subs_1' });
  p.gateway.setPayment('pay_1', { status: 'OVERDUE', dueDate: dayIn(-1) });
  assert.equal((await p.asaas.readAgencySubscription({ subscriptionId: 'subs_1' })).status, 'UNPAID');
  p.gateway.setPayment('pay_1', { status: 'CONFIRMED' });
  const paid = await p.asaas.readAgencySubscription({ subscriptionId: 'subs_1' });
  assert.deepEqual([paid.status, paid.trialEndsAt], ['ACTIVE', null]);
  p.gateway.setSubscription('subs_1', { status: 'INACTIVE', deleted: true });
  assert.equal((await p.asaas.readAgencySubscription({ subscriptionId: 'subs_1', checkoutId })).status, 'CANCELLED');
});

test('Trocar de plano muda o valor da assinatura e das cobranças em aberto; cancelar apaga a assinatura', async t => {
  const p = await platform(t);
  p.gateway.setSubscription('subs_1', { value: 297 });
  await p.asaas.changeAgencyPlan('subs_1', 'Agency Pro');
  const [put] = p.gateway.calls.filter(call => call.method === 'PUT');
  assert.deepEqual([put.path, put.body], ['/subscriptions/subs_1', { value: 497, description: 'graao Agency Pro', updatePendingPayments: true }]);
  await p.asaas.cancelAgencySubscription('subs_1');
  await p.asaas.cancelAgencySubscription('');
  await p.asaas.cancelAgencySubscription('subs_que_nao_existe');
  assert.deepEqual(p.gateway.calls.filter(call => call.method === 'DELETE').map(call => call.path), ['/subscriptions/subs_1', '/subscriptions/subs_que_nao_existe']);
});

test('O cartão cadastrado no link de uma agência chega a onPlatformEvent e não toca as subcontas da raiz', async t => {
  const p = await platform(t);
  const { checkoutId } = await p.asaas.subscribeAgency('agency-x', 'Growth', { trialDays: 15, publicOrigin: ORIGIN });
  p.store.insert('agency-x', { billing: { subscription: { checkoutId, status: 'Pending' } } });
  p.gateway.sign(checkoutId, { subscriptionId: 'subs_x', paymentId: 'pay_x' });
  const before = rootAccounts(p), seen = [];
  const out = await deliver(p, { event: 'SUBSCRIPTION_CREATED', subscription: p.gateway.subscriptions.get('subs_x') }, { onPlatformEvent: async (...args) => { seen.push(args); }, onSubscription: async () => assert.fail('subconta') });
  assert.equal(out.handled, true);
  assert.deepEqual(seen.map(([id, event, data, extra]) => [id, event, data.subscription.id, data.subscription.trialEndsAt, extra.devMode]), [['agency-x', 'subscription.trial_started', 'subs_x', at(dayIn(15)), false]]);
  assert.equal(rootAccounts(p), before);
});

test('Acha a agência pelo checkout anterior e pelo id da assinatura; sem agência segue para as subcontas da raiz', async t => {
  const p = await platform(t);
  p.store.insert('agency-old', { billing: { subscription: { checkoutId: 'bill_new' }, previous: [{ checkoutId: 'bill_old', subscriptionId: 'subs_old' }] } });
  p.store.insert('agency-sub', { billing: { subscription: { checkoutId: 'bill_s', subscriptionId: 'subs_s' } } });
  const seen = [], onPlatformEvent = async (id, event) => { seen.push([id, event]); };
  const paid = (subscriptionId, checkoutId) => ({ event: 'subscription.completed', data: { subscription: { id: subscriptionId }, checkout: { id: checkoutId }, payment: { id: `pay_${subscriptionId}`, amount: 9700 }, metadata: { agency: 'agency-sub' } } });
  await deliver(p, paid('subs_1', 'bill_old'), { onPlatformEvent });
  await deliver(p, paid('subs_old'), { onPlatformEvent });
  await deliver(p, paid('subs_s'), { onPlatformEvent });
  assert.deepEqual(seen, [['agency-old', 'subscription.completed'], ['agency-old', 'subscription.completed'], ['agency-sub', 'subscription.completed']]);
  let local = 0;
  await deliver(p, paid('subs_none', 'bill_none'), { onPlatformEvent, changeAgency: async () => { local++; } });
  assert.deepEqual([seen.length, local], [3, 1]);
});

test('Estorno e contestação de uma mensalidade da agência chegam a onPlatformEvent com o pagamento', async t => {
  const p = await platform(t);
  p.store.insert('agency-x', { billing: { subscription: { checkoutId: 'bill_x', subscriptionId: 'subs_x' } } });
  p.gateway.setPayment('pay_x', { subscription: 'subs_x', checkoutSession: 'bill_x', externalReference: referenceOf({ agency: 'agency-x', plan: 'Starter' }) });
  const seen = [], onPlatformEvent = async (...args) => { seen.push(args); };
  for (const name of ['checkout.refunded', 'checkout.disputed']) {
    const out = await deliver(p, { event: name, data: { payment: { id: 'pay_x', amount: 9700 }, checkout: { status: 'UNDER_DISPUTE' } } }, { onPlatformEvent, changeAgency: async () => assert.fail('raiz') });
    assert.equal(out.handled, true);
  }
  assert.deepEqual(seen.map(a => [a[0], a[1], a[3].charge?.paymentId, a[3].charge?.paidCents]), [['agency-x', 'checkout.refunded', 'pay_x', 9700], ['agency-x', 'checkout.disputed', 'pay_x', 9700], ['agency-x', 'subscription.cancelled', undefined, undefined]]);
  assert.equal(seen[2][2].subscription.cancelledDueTo, 'dispute_opened', 'quem contesta uma cobrança contestaria a próxima');
  assert.deepEqual(p.gateway.calls.filter(call => call.method === 'DELETE').map(call => call.path), ['/subscriptions/subs_x']);
});

test('Aviso de subconta SaaS da raiz continua indo para a assinatura da subconta', async t => {
  const p = await platform(t);
  let called = 0;
  const out = await deliver(p, { event: 'subscription.completed', data: { subscription: { id: 'subs_z' }, checkout: { id: 'bill_z' }, payment: { id: 'pay_z', amount: 100 } } },
    { onPlatformEvent: async () => assert.fail('plataforma'), changeAgency: async (_id, mutate) => { called++; mutate({ accounts: {} }); } });
  assert.deepEqual([called, out.handled], [1, false]);
});
