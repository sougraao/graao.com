import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY_AGENCY, KEY_SHOP, dayIn, metadataIn, startBilling } from './helpers/asaas.mjs';
import { saveFiscal } from './helpers/fiscal.mjs';

const LINK = /^https:\/\/asaas\.com\/checkoutSession\/show\?id=bill_/;

test('Uma subconta conecta o Asaas, cobra uma fatura e o aviso baixa o pagamento uma vez', async t => {
  const b = await startBilling(t);
  assert.equal((await b.send('/api/asaas/workspace/charge?workspace=demo', { invoiceId: 'x' })).status, 404);
  await b.send('/api/action?workspace=demo', saveFiscal);
  assert.equal((await b.send('/api/asaas/workspace/connect?workspace=demo', { apiKey: '$aact_prod_chave_errada_0000' })).status, 400, 'chave recusada não é guardada');
  const connected = await b.send('/api/asaas/workspace/connect?workspace=demo', { apiKey: KEY_SHOP });
  assert.equal(connected.status, 200);
  assert.deepEqual([connected.body.connected, connected.body.storeName, connected.body.webhookStatus], [true, 'Loja Teste', 'manual']);
  assert.equal(JSON.stringify(connected.body).includes(KEY_SHOP), false, 'a chave nunca volta');
  const conn = connected.body;

  const contact = (await b.save('contacts', { name: 'Ana', email: 'ana@example.com' })).body.state.contacts.at(-1);
  const invoice = (await b.save('invoices', { title: 'Consultoria de novembro para a Ana', contactId: contact.id, value: 250, due: '2026-11-30', status: 'Draft' })).body.state.invoices.at(-1);
  const charged = await b.send('/api/asaas/workspace/charge?workspace=demo', { invoiceId: invoice.id });
  assert.equal(charged.status, 200);
  assert.match(charged.body.payment.url, LINK);
  const sent = b.gateway.checkouts.get(charged.body.payment.checkoutId);
  assert.deepEqual([sent.billingTypes, sent.chargeTypes, sent.minutesToExpire, sent.items[0].value, sent.items[0].name.length <= 30], [['PIX', 'CREDIT_CARD'], ['DETACHED'], 1440, 250, true]);
  assert.deepEqual(metadataIn(sent), { workspace: 'demo', invoiceId: invoice.id });
  assert.ok(Date.parse(charged.body.payment.expiresAt) - Date.now() > 23 * 3600000, 'o link vale 24 horas');
  const again = await b.send('/api/asaas/workspace/charge?workspace=demo', { invoiceId: invoice.id });
  assert.equal(again.body.payment.checkoutId, charged.body.payment.checkoutId, 'o link pendente é reaproveitado');
  assert.equal((await b.state()).invoices.find(row => row.id === invoice.id).status, 'Open');

  const paid = { event: 'checkout.completed', data: { checkout: { id: charged.body.payment.checkoutId, paidAmount: 25000, receiptUrl: 'https://www.asaas.com/comprovantes/1' }, payerInformation: { method: 'PIX' } } };
  assert.equal((await b.deliver(conn, paid, { secret: 'f'.repeat(48) })).status, 401, 'o segredo prova quem manda');
  const delivered = await b.deliver(conn, paid, { id: 'evt_pago' });
  assert.deepEqual([delivered.status, delivered.body.handled], [200, true]);
  assert.equal((await b.deliver(conn, paid, { id: 'evt_pago' })).body.duplicate, true, 'o reenvio é ignorado');
  let s = await b.state();
  const row = s.invoices.find(item => item.id === invoice.id);
  assert.deepEqual([row.status, row.payment.receiptUrl], ['Paid', 'https://www.asaas.com/comprovantes/1']);
  const txs = s.transactions.filter(tx => tx.invoiceId === invoice.id);
  assert.deepEqual(txs.map(tx => tx.method), ['Pix']);

  await b.deliver(conn, { event: 'checkout.refunded', data: { checkout: { id: charged.body.payment.checkoutId } } });
  s = await b.state();
  assert.equal(s.transactions.find(tx => tx.invoiceId === invoice.id).status, 'Refunded');
  assert.equal((await b.send('/api/asaas/workspace/charge?workspace=demo', { invoiceId: invoice.id })).status, 409, 'fatura paga não é cobrada de novo');
});

test('O link de 24 horas vencido dá lugar a outro, e o antigo é cancelado no Asaas', async t => {
  const b = await startBilling(t), conn = await b.connect();
  const contactId = (await b.save('contacts', { name: 'Bia', email: 'bia@example.com' })).body.id;
  const invoiceId = (await b.save('invoices', { title: 'Projeto', contactId, value: 90, due: '2026-12-01', status: 'Open' })).body.id;
  const first = (await b.send('/api/asaas/workspace/charge?workspace=demo', { invoiceId })).body.payment;
  await b.store.change('demo', state => { state.invoices.find(row => row.id === invoiceId).payment.expiresAt = new Date(Date.now() + 60000).toISOString(); });
  const second = (await b.send('/api/asaas/workspace/charge?workspace=demo', { invoiceId })).body.payment;
  assert.notEqual(second.checkoutId, first.checkoutId, 'faltando poucos minutos, já vem um novo');
  assert.equal(b.gateway.checkouts.get(first.checkoutId).status, 'CANCELED');
  assert.deepEqual(second.replaced, [first.checkoutId]);
  assert.ok(conn.connected);
});

test('Uma loja com o Asaas manda o comprador para a página de pagamento e o aviso paga o pedido', async t => {
  const b = await startBilling(t), conn = await b.connect();
  const mug = (await b.save('products', { name: 'Caneca', price: 59.9, kind: 'One time', active: true })).body.state.products.at(-1);
  const shop = (await b.save('stores', { name: 'Loja', active: true, items: [{ productId: mug.id }], shipping: { mode: 'none', pickup: true }, payment: { method: 'Asaas' } })).body.state.stores.at(-1);
  const order = await b.send(`/api/store/demo/${shop.id}/checkout`, { items: [{ productId: mug.id, qty: 1 }], name: 'Bia', email: 'bia@example.com', delivery: 'pickup' });
  assert.equal(order.status, 201);
  assert.match(order.body.payUrl, LINK);
  let s = await b.state();
  const placed = s.orders.at(-1);
  const checkoutId = s.invoices.find(item => item.id === placed.invoiceId).payment.checkoutId;
  await b.deliver(conn, { event: 'checkout.completed', data: { checkout: { id: checkoutId, paidAmount: Math.round(placed.total * 100) }, payerInformation: { method: 'CARD' } } });
  s = await b.state();
  assert.equal(s.orders.at(-1).status, 'Paid');
  assert.equal(s.invoices.find(item => item.id === placed.invoiceId).status, 'Paid');
  assert.equal(s.transactions.find(tx => tx.invoiceId === placed.invoiceId).method, 'Card');
});

test('A agência cobra um plano SaaS como assinatura do Asaas e acompanha o ciclo', async t => {
  const b = await startBilling(t);
  const before = await b.send('/api/agency');
  assert.equal(before.body.agency.asaas.connected, false);
  const plan = (await b.send('/api/agency/action', { type: 'save', key: 'plans', data: { name: 'Pro', price: 297, trialDays: 7 } })).body.result;
  assert.equal((await b.send('/api/asaas/agency/subscribe', { workspace: 'demo' })).status, 409, 'a agência precisa conectar');
  await b.send('/api/agency/action', saveFiscal);
  const conn = (await b.send('/api/asaas/agency/connect', { apiKey: KEY_AGENCY })).body;
  assert.equal(conn.storeName, 'Agência Teste');
  assert.equal((await b.send('/api/asaas/agency/subscribe', { workspace: 'demo' })).status, 400, 'a subconta precisa de um plano');
  await b.send('/api/agency/action', { type: 'account-meta', id: 'demo', data: { plan, status: 'Active' } });
  const subscribed = await b.send('/api/asaas/agency/subscribe', { workspace: 'demo' });
  assert.equal(subscribed.status, 200);
  const billing = subscribed.body.agency.accounts.demo.billing;
  assert.equal(billing.status, 'Pending');
  assert.match(billing.url, LINK);
  const sent = b.gateway.checkouts.get(billing.checkoutId);
  assert.deepEqual([sent.subscription, sent.billingTypes, sent.items[0].value], [{ cycle: 'MONTHLY', nextDueDate: dayIn(7) }, ['CREDIT_CARD'], 297]);

  // O cliente cadastra o cartão: a assinatura nasce com a primeira cobrança no fim do teste.
  b.gateway.sign(billing.checkoutId, { subscriptionId: 'subs_1', paymentId: 'pay_1' });
  await b.deliver(conn, { event: 'SUBSCRIPTION_CREATED', subscription: b.gateway.subscriptions.get('subs_1') });
  let meta = (await b.send('/api/agency')).body.agency.accounts.demo.billing;
  assert.deepEqual([meta.status, meta.subscriptionId], ['Trial', 'subs_1']);
  // No fim do teste o cartão é cobrado: confirmado agora, recebido um mês depois.
  const payment = b.gateway.setPayment('pay_1', { status: 'CONFIRMED', value: 297, netValue: 288 });
  await b.deliver(conn, { event: 'PAYMENT_CONFIRMED', payment });
  await b.deliver(conn, { event: 'PAYMENT_RECEIVED', payment: { ...payment, status: 'RECEIVED' } });
  meta = (await b.send('/api/agency')).body.agency.accounts.demo.billing;
  assert.deepEqual([meta.status, meta.payments.length, meta.payments[0].amount], ['Active', 1, 297]);
  assert.deepEqual((await b.rows('agency')).map(row => [row.kind, row.amount_cents, row.fee_cents]), [['plan_payment', 29700, 900]]);
  assert.equal((await b.send('/api/asaas/agency/subscribe', { workspace: 'demo' })).status, 409, 'uma assinatura viva por subconta');

  const cancelled = await b.send('/api/asaas/agency/cancel', { workspace: 'demo' });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.agency.accounts.demo.billing.status, 'Cancelled');
  assert.deepEqual([b.gateway.calls.at(-1).method, b.gateway.calls.at(-1).path], ['DELETE', '/subscriptions/subs_1']);
  assert.equal(JSON.stringify((await b.send('/api/asaas/agency/status')).body).includes(KEY_AGENCY), false);
});

test('Assinatura paga na hora (sem teste) chega pelo CHECKOUT_PAID; um pagamento de outra coisa da mesma conta é ignorado', async t => {
  const b = await startBilling(t), conn = await b.connect('agency');
  const plan = (await b.send('/api/agency/action', { type: 'save', key: 'plans', data: { name: 'Pro', price: 297, trialDays: 0 } })).body.result;
  await b.send('/api/agency/action', { type: 'account-meta', id: 'demo', data: { plan, status: 'Active' } });
  const { checkoutId } = (await b.send('/api/asaas/agency/subscribe', { workspace: 'demo' })).body.agency.accounts.demo.billing;
  b.gateway.sign(checkoutId, { subscriptionId: 'subs_9', paymentId: 'pay_9' });
  const foreign = b.gateway.setPayment('pay_x', { status: 'RECEIVED', value: 10, subscription: 'subs_outra' });
  b.gateway.setSubscription('subs_outra', { externalReference: 'contrato-99' });
  assert.equal((await b.deliver(conn, { event: 'PAYMENT_RECEIVED', payment: foreign })).body.handled, false);
  assert.equal((await b.deliver(conn, { event: 'CHECKOUT_PAID', checkout: { id: checkoutId } })).body.handled, true);
  const meta = (await b.send('/api/agency')).body.agency.accounts.demo.billing;
  assert.deepEqual([meta.status, meta.subscriptionId, meta.payments.map(item => item.id)], ['Active', 'subs_9', ['pay_9']]);
});

test('Plano SaaS que vence sem pagamento manda a fatura para a agência pagar com outro cartão', async t => {
  const b = await startBilling(t), conn = await b.connect('agency');
  const plan = (await b.send('/api/agency/action', { type: 'save', key: 'plans', data: { name: 'Pro', price: 297, trialDays: 0 } })).body.result;
  await b.send('/api/agency/action', { type: 'account-meta', id: 'demo', data: { plan, status: 'Active' } });
  const { checkoutId } = (await b.send('/api/asaas/agency/subscribe', { workspace: 'demo' })).body.agency.accounts.demo.billing;
  b.gateway.sign(checkoutId, { subscriptionId: 'subs_1', paymentId: 'pay_1' });
  await b.deliver(conn, { event: 'CHECKOUT_PAID', checkout: { id: checkoutId } });
  const late = b.gateway.setPayment('pay_2', { subscription: 'subs_1', status: 'OVERDUE', value: 297, invoiceUrl: 'https://www.asaas.com/i/pay_2' });
  await b.deliver(conn, { event: 'PAYMENT_OVERDUE', payment: late });
  const meta = (await b.send('/api/agency')).body.agency.accounts.demo.billing;
  assert.deepEqual([meta.status, meta.payUrl], ['PastDue', 'https://www.asaas.com/i/pay_2']);
  assert.equal((await b.store.load('agency')).billing.clientsPastDue, true);
});
