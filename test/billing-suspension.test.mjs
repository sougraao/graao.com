import test from 'node:test';
import assert from 'node:assert/strict';
import { accountLifecycle, blankAgency, executeAgency, hydrateAgency, restoreFromBilling, suspendForBilling } from '../agency-model.mjs';
import { requireAgencyCommand } from '../authorization.mjs';
import { dayIn, planBilling } from './helpers/asaas.mjs';

// Sem pagamento nos dias que a agência deu, a varredura desiste da assinatura no Asaas e pausa a subconta.
const endUnpaid = async c => { await c.deliver(c.event('subscription.payment_failed', { retryNumber: 1 })); await c.sweepLate(3); };
const removed = c => c.gateway.calls.filter(call => call.method === 'DELETE' && call.path.startsWith('/subscriptions/')).map(call => call.path.split('/').pop());

test('Agência nova liga a suspensão; agência existente continua desligada; o prazo vai de 1 a 90 dias', () => {
  assert.deepEqual(blankAgency().saas.autoSuspend, { enabled: true, days: 3 });
  const old = blankAgency(); delete old.saas.autoSuspend;
  assert.deepEqual(hydrateAgency(old).saas.autoSuspend, { enabled: false, days: 3 });
  const tries = blankAgency(); tries.saas.autoSuspend = { enabled: true, maxRetry: 4, retryEvery: 2 };
  assert.deepEqual(hydrateAgency(tries).saas.autoSuspend, { enabled: true, days: 8 }, 'as tentativas de antes viram o mesmo prazo em dias');
  const agency = blankAgency();
  const set = data => executeAgency(agency, { type: 'saas-suspension', data }, { actor: 'Dono' });
  set({ enabled: 'on', days: 90 });
  assert.deepEqual(agency.saas.autoSuspend, { enabled: true, days: 90 });
  for (const days of [0, 91, 'x', 1.5]) assert.throws(() => set({ enabled: true, days }), /prazo/i);
  set({ enabled: '', days: 3 });
  assert.equal(agency.saas.autoSuspend.enabled, false);
  assert.throws(() => requireAgencyCommand({ settings: false }, { type: 'saas-suspension' }, agency), error => error.status === 403);
});

test('A cobrança só pausa conta ativa e só desfaz a própria pausa', () => {
  const agency = blankAgency();
  agency.accounts.demo = { status: 'Active', name: 'Loja' };
  assert.equal(suspendForBilling(agency, 'demo'), true);
  assert.equal(suspendForBilling(agency, 'demo'), false);
  assert.deepEqual([accountLifecycle(agency, 'demo').status, accountLifecycle(agency, 'demo').suspendedBy], ['Paused', 'billing']);
  assert.match(accountLifecycle(agency, 'demo').suspendedReason, /Pagamento do plano não confirmado/);
  assert.equal(restoreFromBilling(agency, 'demo'), true);
  assert.equal(accountLifecycle(agency, 'demo').status, 'Active');
  const manual = status => executeAgency(agency, { type: 'account-meta', id: 'demo', data: { status, suspendedReason: 'Contrato', plan: '' } }, { accountIds: ['demo'], actor: 'Dono' });
  manual('Paused');
  assert.equal(restoreFromBilling(agency, 'demo'), false, 'pausa da agência fica');
  executeAgency(agency, { type: 'account-reactivate', id: 'demo', data: {} }, { accountIds: ['demo'], actor: 'Dono' });
  suspendForBilling(agency, 'demo');
  manual('Closed');
  assert.equal(restoreFromBilling(agency, 'demo'), false, 'encerrada nunca volta sozinha');
  assert.equal(suspendForBilling(agency, 'desconhecida'), false);
});

test('A assinatura é um link do Asaas, mensal e no cartão; em atraso, não gera outra', async t => {
  const c = await planBilling(t);
  const body = c.gateway.calls.find(call => call.path === '/checkouts').body;
  assert.deepEqual([body.billingTypes, body.chargeTypes, body.subscription, body.minutesToExpire], [['CREDIT_CARD'], ['RECURRENT'], { cycle: 'MONTHLY', nextDueDate: dayIn(7) }, 1440]);
  assert.deepEqual([body.items[0].value, body.externalReference], [297, 'graao?workspace=demo&planId=' + c.planId]);
  await c.paid();
  await c.deliver(c.event('subscription.payment_failed', { retryNumber: 1 }));
  assert.equal((await c.account()).billing.status, 'PastDue');
  assert.equal((await c.subscribe()).status, 409);
});

test('Recusa deixa em atraso, avisa uma vez por tentativa e a renovação limpa', async t => {
  const c = await planBilling(t);
  await c.paid();
  await c.deliver(c.event('subscription.payment_failed', { retryNumber: 1 }));
  await c.deliver(c.event('subscription.payment_failed', { retryNumber: 1 }));
  await c.deliver(c.event('subscription.payment_failed', { retryNumber: 2 }));
  let account = await c.account();
  assert.deepEqual([account.status, account.billing.status, account.billing.failures.map(item => item.retryNumber)], ['Active', 'PastDue', [1, 2]]);
  const toRui = c.mails.filter(mail => mail.to === 'rui@agencia.com');
  assert.deepEqual(toRui.map(mail => mail.idempotency), ['plan-failed-subs_1-1-rui@agencia.com', 'plan-failed-subs_1-2-rui@agencia.com']);
  assert.match(toRui[0].text, /Pro/);
  assert.match(toRui[0].text, /https:\/\/www\.asaas\.com\/i\//, 'a fatura em aberto, para pagar com outro cartão');
  assert.match(toRui[0].text, /3 dias/);
  assert.equal((await c.send('/api/state?workspace=demo')).body.billingNotice, 'past_due');
  await c.paid('card_2');
  account = await c.account();
  assert.deepEqual([account.billing.status, account.billing.failures], ['Active', []]);
  assert.equal((await c.send('/api/state?workspace=demo')).body.billingNotice, undefined);
});

test('Sem pagamento nos dias dados, a varredura cancela no Asaas e pausa; com a opção desligada, nada', async t => {
  const on = await planBilling(t);
  await on.paid();
  await on.deliver(on.event('subscription.payment_failed', { retryNumber: 1 }));
  await on.sweepLate(2);
  assert.deepEqual([(await on.account()).status, removed(on)], ['Active', []], 'ainda no prazo');
  await on.sweepLate(3);
  assert.deepEqual([(await on.account()).status, (await on.account()).suspendedBy, (await on.account()).billing.status, removed(on)], ['Paused', 'billing', 'Cancelled', ['subs_1']]);
  assert.equal((await on.store.load('agency')).billing.clientsPastDue, undefined, 'ninguém mais atrasado: a varredura deixa de olhar');
  const off = await planBilling(t, { enabled: false });
  await off.paid();
  await endUnpaid(off);
  assert.deepEqual([(await off.account()).status, (await off.account()).billing.status, removed(off)], ['Active', 'PastDue', []]);
});

test('Contestação do pagamento cancela a assinatura no Asaas e pausa a subconta', async t => {
  const c = await planBilling(t);
  await c.paid();
  await c.deliver({ event: 'checkout.disputed', data: { payment: { id: 'card_1', amount: 29700 }, checkout: { status: 'UNDER_DISPUTE' } } });
  assert.deepEqual([(await c.account()).status, (await c.account()).billing.status, removed(c)], ['Paused', 'Cancelled', ['subs_1']]);
});

test('Cancelamento pela agência ou pelo cliente no portal não suspende', async t => {
  for (const cancelledDueTo of [null]) {
    const c = await planBilling(t);
    await c.paid();
    await c.deliver(c.event('subscription.cancelled', { subscription: { cancelledDueTo } }));
    assert.equal((await c.account()).status, 'Active', String(cancelledDueTo));
  }
});

test('Aviso da assinatura antiga não suspende a nova, nem um atrasado reabre a cancelada', async t => {
  const c = await planBilling(t);
  await c.paid();
  await c.send('/api/asaas/agency/cancel', { workspace: 'demo' });
  await c.paid('card_9');
  assert.equal((await c.account()).billing.status, 'Cancelled');
  assert.equal((await c.subscribe()).status, 200);
  const fresh = (await c.account()).billing.checkoutId;
  assert.notEqual(fresh, c.checkout);
  await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: fresh });
  await c.deliver(c.event('subscription.cancelled'));
  assert.deepEqual([(await c.account()).status, (await c.account()).billing.status], ['Active', 'Active']);
});

test('Pagar desfaz a pausa da cobrança; conta encerrada continua encerrada e o dinheiro entra no livro', async t => {
  const c = await planBilling(t);
  await c.paid();
  await endUnpaid(c);
  await c.subscribe();
  const fresh = (await c.account()).billing.checkoutId;
  await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: fresh });
  assert.deepEqual([(await c.account()).status, (await c.account()).suspendedBy], ['Active', '']);
  await c.action({ type: 'account-meta', id: 'demo', data: { plan: c.planId, status: 'Closed' } });
  await c.paid('card_3', { subscriptionId: 'subs_2', checkoutId: fresh });
  assert.equal((await c.account()).status, 'Closed');
  assert.equal((await c.rows('agency')).filter(row => row.kind === 'plan_payment').length, 3);
});

async function suspended(t) {
  const c = await planBilling(t);
  await c.paid();
  await endUnpaid(c);
  const person = async (role, email) => (await c.action({ type: 'save', key: 'users', data: { first: 'Lia', last: 'Melo', email, role, accounts: ['demo'] } })).body.result;
  const admin = { 'X-Go-User': await person('Account Admin', 'lia@loja.com') }, user = { 'X-Go-User': await person('Account User', 'caio@loja.com') };
  return { ...c, admin, user, pay: headers => c.send('/api/billing/reactivate?workspace=demo', {}, headers) };
}
const creations = c => c.gateway.calls.filter(call => call.path === '/checkouts').length;

test('Administrador da subconta pausada por cobrança recebe o link, sem novo teste, e o mesmo na segunda vez', async t => {
  const c = await suspended(t);
  const seen = await c.send('/api/state?workspace=demo', undefined, c.admin);
  assert.deepEqual([seen.status, seen.body.code, seen.body.account.canReactivate], [403, 'ACCOUNT_SUSPENDED', true]);
  const first = await c.pay(c.admin);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.match(first.body.url, /^https:\/\/asaas\.com\/checkoutSession\//);
  const before = creations(c);
  assert.equal((await c.pay(c.admin)).body.url, first.body.url);
  assert.equal(creations(c), before, 'reaproveita o link pendente');
  const call = c.gateway.calls.filter(item => item.path === '/checkouts').at(-1);
  assert.equal(call.body.subscription.nextDueDate, dayIn(0), 'sem teste: a primeira cobrança é hoje');
  assert.doesNotMatch(JSON.stringify(first.body), /webhookSecret|keySealed/);
  const fresh = (await c.account()).billing.checkoutId;
  await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: fresh });
  assert.equal((await c.account()).status, 'Active');
  assert.equal((await c.send('/api/state?workspace=demo', undefined, c.admin)).status, 200);
  assert.equal((await c.pay(c.admin)).status, 409, 'conta ativa não precisa');
});

test('Quem não administra, pausa manual e conta encerrada não reativam', async t => {
  const c = await suspended(t);
  assert.equal((await c.pay(c.user)).status, 403);
  assert.notEqual((await c.send('/api/state?workspace=demo', undefined, c.user)).body.account.canReactivate, true);
  await c.action({ type: 'account-reactivate', id: 'demo', data: {} });
  for (const status of ['Paused', 'Closed']) {
    await c.action({ type: 'account-meta', id: 'demo', data: { plan: c.planId, status, suspendedReason: 'Contrato' } });
    assert.equal((await c.pay(c.admin)).status, 403, status);
    assert.notEqual((await c.send('/api/state?workspace=demo', undefined, c.admin)).body.account.canReactivate, true);
  }
  assert.equal((await c.send('/api/billing/reactivate?workspace=nao-existe', {}, c.admin)).status, 403);
  assert.equal((await c.send('/api/billing/reactivate?workspace=demo', undefined, c.admin)).status, 405);
});

test('Sem plano ou sem gateway da agência, manda falar com a agência', async t => {
  const c = await suspended(t);
  await c.send('/api/asaas/agency/disconnect', {});
  const off = await c.pay(c.admin);
  assert.deepEqual([off.status, /Fale com a sua agência/.test(off.body.error)], [409, true]);
  const other = await suspended(t);
  await other.action({ type: 'delete', key: 'plans', id: other.planId });
  const noPlan = await other.pay(other.admin);
  assert.deepEqual([noPlan.status, /Fale com a sua agência/.test(noPlan.body.error)], [409, true]);
});

test('Depois de reativar, a devolução e o pagamento tardio da assinatura antiga ainda entram no livro', async t => {
  const c = await suspended(t);
  await c.pay(c.admin);
  const fresh = (await c.account()).billing.checkoutId;
  await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: fresh });
  await c.deliver({ event: 'checkout.disputed', data: { payment: { id: 'card_1', amount: 29700 }, checkout: { status: 'UNDER_DISPUTE' } } });
  await c.deliver({ event: 'checkout.refunded', data: { payment: { id: 'card_1', amount: 29700 } } });
  let rows = await c.rows('agency');
  assert.deepEqual(rows.map(row => [row.kind, row.amount_cents, row.provider_ref]).sort(), [['dispute_lost', -29700, 'card_1'], ['dispute_opened', 0, 'card_1'], ['plan_payment', 29700, 'card_1'], ['plan_payment', 29700, 'card_2']]);
  await c.paid('card_9');
  rows = await c.rows('agency');
  assert.equal(rows.length, 5);
  assert.deepEqual([(await c.account()).status, (await c.account()).billing.checkoutId], ['Active', fresh]);
});

test('Pagar um link que foi trocado também reativa, e a assinatura paga vira a atual', async t => {
  const c = await suspended(t);
  await c.pay(c.admin);
  const mine = (await c.account()).billing.checkoutId;
  assert.equal((await c.subscribe()).status, 200, 'a agência gera outro link');
  const other = (await c.account()).billing.checkoutId;
  assert.notEqual(other, mine);
  await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: mine });
  const account = await c.account();
  assert.deepEqual([account.status, account.billing.checkoutId, account.billing.status, account.billing.subscriptionId], ['Active', mine, 'Active', 'subs_2']);
  assert.equal(account.billing.payments.length, 1);
  assert.ok(account.billing.previous.some(item => item.checkoutId === other), 'o link não pago continua conhecido');
  assert.equal(account.billing.previous.some(item => item.checkoutId === mine), false);
  assert.equal((await c.rows('agency')).filter(row => row.kind === 'plan_payment').length, 2);
  assert.equal((await c.subscribe()).status, 409);
});

test('Pagamento em dobro avisa a agência uma vez e não troca a assinatura ativa', async t => {
  const c = await suspended(t);
  await c.pay(c.admin);
  const mine = (await c.account()).billing.checkoutId;
  await c.subscribe();
  const other = (await c.account()).billing.checkoutId;
  await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: other });
  c.mails.length = 0;
  await c.paid('card_3', { subscriptionId: 'subs_3', checkoutId: mine });
  await c.paid('card_3', { subscriptionId: 'subs_3', checkoutId: mine });
  assert.equal((await c.account()).billing.checkoutId, other);
  assert.equal((await c.rows('agency')).filter(row => row.kind === 'plan_payment').length, 3, 'o dinheiro entra no livro');
  assert.deepEqual([...new Set(c.mails.map(mail => mail.to))], ['rui@agencia.com']);
  assert.equal(new Set(c.mails.map(mail => mail.idempotency)).size, 1);
  assert.match(c.mails[0].text, /subs_3/);
});

test('O link de reativar não reaproveita o da agência, que pode ter teste grátis', async t => {
  const c = await suspended(t);
  await c.subscribe();
  const fromAgency = (await c.account()).billing;
  const { body } = await c.pay(c.admin);
  assert.notEqual(body.url, fromAgency.url);
  assert.equal((await c.pay(c.admin)).body.url, body.url);
});

test('Se o pagamento chega enquanto outro link é gerado, a assinatura paga fica', async t => {
  const c = await suspended(t);
  await c.pay(c.admin);
  const mine = (await c.account()).billing.checkoutId;
  let paid;
  c.gateway.state.beforeCreate = async () => { c.gateway.state.beforeCreate = null; paid = await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: mine }); };
  const late = await c.subscribe();
  assert.equal(paid.status, 200);
  assert.equal(late.status, 409);
  assert.deepEqual([(await c.account()).status, (await c.account()).billing.checkoutId, (await c.account()).billing.status], ['Active', mine, 'Active']);
});

test('Se o pagamento chega enquanto o cliente gera outro link, a conta já está ativa', async t => {
  const c = await suspended(t);
  await c.subscribe();
  const agencyLink = (await c.account()).billing.checkoutId;
  c.gateway.state.beforeCreate = async () => { c.gateway.state.beforeCreate = null; await c.paid('card_2', { subscriptionId: 'subs_2', checkoutId: agencyLink }); };
  assert.equal((await c.pay(c.admin)).status, 409);
  assert.deepEqual([(await c.account()).status, (await c.account()).billing.checkoutId], ['Active', agencyLink]);
});
