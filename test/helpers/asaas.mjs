// A stand-in for api.asaas.com/v3 and a server wired to it, for the billing tests.
import { makeServer } from '../../server.mjs';
import { createSqliteStore } from '../../storage.mjs';
import { saveFiscal } from './fiscal.mjs';

export const KEY_AGENCY = '$aact_prod_agencykey_0000aaaa';
export const KEY_SHOP = '$aact_prod_shopkey_0000bbbb';
export const sandboxKey = key => key.replace('_prod_', '_hmlg_');

const DAY = 86400000;
/** A day of São Paulo, `days` from now, the way Asaas writes it. */
export const dayIn = days => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + days * DAY));
export const referenceOf = metadata => metadata ? `graao?${new URLSearchParams(metadata)}` : null;
export const metadataIn = body => Object.fromEntries(new URLSearchParams(String(body.externalReference).replace(/^graao\?/, '')));

export function fakeAsaas({ devMode = false } = {}) {
  const calls = [], checkouts = new Map(), payments = new Map(), subscriptions = new Map(), webhooks = [];
  const state = { failWebhooks: false };
  let seq = 0;
  const ok = data => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const bad = (status, description, code = 'invalid_action') => new Response(status === 404 ? '' : JSON.stringify({ errors: [{ code, description }] }), { status });
  const list = rows => ok({ object: 'list', hasMore: false, totalCount: rows.length, limit: 100, offset: 0, data: rows });
  const refused = body => !body.billingTypes?.length ? 'Informe as formas de pagamento.'
    : body.items.some(item => !item.name || item.name.length > 30 || item.description?.length > 150 || !(item.value > 0)) ? 'Item inválido.'
    : !(body.minutesToExpire >= 10 && body.minutesToExpire <= 1440) ? 'O tempo de expiração vai de 10 a 1440 minutos.'
    : !body.callback?.successUrl || !body.callback.cancelUrl ? 'O callback deve ser informado.'
    : body.externalReference?.length > 200 ? 'A referência externa tem até 200 caracteres.'
    : body.chargeTypes.includes('RECURRENT') && (body.billingTypes.join() !== 'CREDIT_CARD' || !body.subscription?.nextDueDate) ? 'Assinatura só no cartão e com a data da primeira cobrança.' : '';
  async function request(url, init = {}) {
    const u = new URL(url), method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null, auth = init.headers?.access_token || '', path = u.pathname.replace(/^\/v3/, '');
    calls.push({ path, method, body, auth, host: u.host, query: Object.fromEntries(u.searchParams) });
    const keys = [KEY_AGENCY, KEY_SHOP], known = u.host === 'api-sandbox.asaas.com' ? keys.map(sandboxKey) : u.host === 'api.asaas.com' ? keys : [];
    if (!known.includes(auth)) return bad(401, 'A chave de API fornecida é inválida', 'invalid_access_token');
    if (!init.headers['User-Agent']) return bad(400, 'O cabeçalho User-Agent é obrigatório.');
    if (path === '/myAccount/commercialInfo/') return ok({ name: auth.includes('agency') ? 'Agência Teste' : 'Loja Teste', email: 'dono@asaas.test', cpfCnpj: '00000000000', status: 'APPROVED' });
    if (path === '/checkouts' && method === 'POST') {
      const problem = refused(body);
      if (problem) return bad(400, problem);
      await state.beforeCreate?.();
      const id = `bill_${++seq}`, row = { id, link: `https://asaas.com/checkoutSession/show?id=${id}`, status: 'ACTIVE', ...body };
      checkouts.set(id, row);
      return ok(row);
    }
    const [, kind, id, rest] = path.split('/').map(decodeURIComponent);
    if (kind === 'checkouts' && rest === 'cancel') { const row = checkouts.get(id); if (!row) return bad(404); row.status = 'CANCELED'; return ok(row); }
    if (kind === 'payments') {
      if (!id) return list([...payments.values()].filter(row => row.checkoutSession === u.searchParams.get('checkoutSession')));
      return payments.has(id) ? ok(payments.get(id)) : bad(404);
    }
    if (kind === 'subscriptions') {
      const row = subscriptions.get(id);
      if (!row) return bad(404);
      if (rest === 'payments') return list([...payments.values()].filter(item => item.subscription === id));
      if (method === 'PUT') Object.assign(row, body);
      if (method === 'DELETE') { Object.assign(row, { status: 'INACTIVE', deleted: true }); return ok({ deleted: true, id }); }
      return ok(row);
    }
    if (kind === 'webhooks') {
      if (state.failWebhooks) return bad(400, 'Limite de webhooks atingido.');
      if (method === 'GET') return list(webhooks);
      if (method === 'POST') { const row = { id: `webh_${++seq}`, ...body }; webhooks.push(row); return ok(row); }
      const at = webhooks.findIndex(row => row.id === id);
      if (at < 0) return bad(404);
      if (method === 'DELETE') { webhooks.splice(at, 1); return ok({ deleted: true, id }); }
      return ok(Object.assign(webhooks[at], body));
    }
    return bad(404);
  }
  const setPayment = (id, fields) => { const row = { object: 'payment', id, subscription: null, checkoutSession: null, externalReference: null, status: 'PENDING', dueDate: dayIn(0), billingType: 'CREDIT_CARD', ...payments.get(id), ...fields }; payments.set(id, row); return row; };
  const setSubscription = (id, fields) => { const row = { object: 'subscription', id, status: 'ACTIVE', billingType: 'CREDIT_CARD', checkoutSession: null, externalReference: null, deleted: false, ...subscriptions.get(id), ...fields }; subscriptions.set(id, row); return row; };
  /** The customer signs the subscription of a checkout: paid at once, or with the first charge on `nextDueDate` (the trial). */
  const sign = (checkoutId, { subscriptionId = `subs_${checkoutId}`, paymentId = `pay_${checkoutId}`, status } = {}) => {
    const { subscription, items, externalReference } = checkouts.get(checkoutId), later = subscription.nextDueDate > dayIn(0);
    setSubscription(subscriptionId, { checkoutSession: checkoutId, externalReference, value: items[0].value, nextDueDate: subscription.nextDueDate });
    setPayment(paymentId, { subscription: subscriptionId, checkoutSession: checkoutId, value: items[0].value, netValue: items[0].value, dueDate: subscription.nextDueDate, status: status || (later ? 'PENDING' : 'CONFIRMED') });
    return { subscriptionId, paymentId };
  };
  return { request, calls, checkouts, payments, subscriptions, setPayment, setSubscription, sign, webhooks, state, devMode };
}

/**
 * What Asaas sends when something happens. The tests tell the fact in the app's words (checkout.* for a charge,
 * subscription.* for a subscription, amounts in cents) and this writes the notice. A payment's notice does not bring its
 * checkout, as in the Asaas examples: whoever receives it has to ask.
 */
export function noticeOf(gateway, { event, data = {}, ...native }) {
  if (/^[A-Z_]+$/.test(event)) return { event, ...native };
  const { checkout = {}, payment = {}, subscription = null } = data, metadata = data.metadata || checkout.metadata;
  const subscriptionId = subscription?.id || null, id = payment.id || `pay_${subscriptionId || ''}${checkout.id || ''}`;
  const amount = payment.paidAmount ?? payment.amount ?? checkout.paidAmount ?? checkout.amount, fee = payment.platformFee ?? checkout.platformFee;
  const send = (name, status) => {
    const method = data.payerInformation?.method || subscription?.method || 'PIX';
    const row = gateway.setPayment(id, { ...gateway.payments.get(id), status, subscription: subscriptionId || gateway.payments.get(id)?.subscription || null, checkoutSession: checkout.id || gateway.payments.get(id)?.checkoutSession || null,
      ...(metadata && { externalReference: referenceOf(metadata) }), ...(amount !== undefined && { value: amount / 100, netValue: (amount - (fee || 0)) / 100 }),
      ...((data.payerInformation || subscription) && { billingType: method === 'CARD' ? 'CREDIT_CARD' : method }), ...(payment.dueDate && { dueDate: payment.dueDate }),
      ...((payment.receiptUrl || checkout.receiptUrl) && { transactionReceiptUrl: payment.receiptUrl || checkout.receiptUrl }), invoiceUrl: `https://www.asaas.com/i/${id}` });
    const { checkoutSession: _checkoutSession, ...told } = row;
    return { event: name, payment: told };
  };
  if (event === 'checkout.completed') return send('PAYMENT_RECEIVED', 'RECEIVED');
  if (event === 'checkout.refunded') return send('PAYMENT_REFUNDED', 'REFUNDED');
  if (event === 'checkout.disputed') return checkout.status === 'PAID' ? send('PAYMENT_AWAITING_CHARGEBACK_REVERSAL', 'AWAITING_CHARGEBACK_REVERSAL') : send('PAYMENT_CHARGEBACK_REQUESTED', 'CHARGEBACK_REQUESTED');
  if (event === 'subscription.completed') return send('PAYMENT_CONFIRMED', 'CONFIRMED');
  if (event === 'subscription.payment_failed') return data.retryNumber > 1 ? send('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PENDING') : send('PAYMENT_OVERDUE', 'OVERDUE');
  if (event === 'subscription.trial_started') {
    const days = subscription.trialDays || 15;
    const row = gateway.setSubscription(subscriptionId, { checkoutSession: checkout.id, externalReference: referenceOf(metadata) });
    gateway.setPayment(`first_${subscriptionId}`, { subscription: subscriptionId, checkoutSession: checkout.id, value: 1, dueDate: dayIn(days) });
    return { event: 'SUBSCRIPTION_CREATED', subscription: row };
  }
  if (event === 'subscription.cancelled') return { event: 'SUBSCRIPTION_DELETED', subscription: gateway.setSubscription(subscriptionId, { status: 'INACTIVE', deleted: true, checkoutSession: checkout.id || null }) };
  throw new Error(`O Asaas não tem aviso para ${event}.`);
}

let events = 0;
/** Posts a notice to the webhook of a connection (what /connect answers). */
export async function deliverTo(gateway, conn, fact, { secret = conn.webhookSecret, id = `evt_${++events}` } = {}) {
  const r = await fetch(conn.webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': secret }, body: JSON.stringify({ id, dateCreated: '2026-12-11 12:00:00', ...noticeOf(gateway, fact) }) });
  return { status: r.status, body: await r.json().catch(() => null) };
}

/**
 * A local server with the fake gateway. `rows(layer)` sends what is waiting and reads the ledger. `server` adds options
 * to makeServer (a login, the phone line) and `headers` goes with every `send` (who is asking); `sweep` is the hourly sweep.
 */
export async function startBilling(t, { devMode = false, documentMail, store = createSqliteStore(':memory:'), server: options = {}, headers: fixed = {} } = {}) {
  const gateway = fakeAsaas({ devMode });
  const { server, host, agencyBillingSweep } = makeServer({ allowLocalAccess: true, auth: null, store, port: 0, socialScheduler: false,
    openAISecret: 'asaas-seal-secret-for-the-tests-32', asaasRequest: gateway.request, ...(documentMail && { documentMail }), ...options });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections?.(); }));
  const base = `http://${host}:${server.address().port}`;
  const send = async (path, body, extra = {}) => {
    const headers = { ...fixed, ...extra };
    const r = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const save = (key, data, id) => send('/api/action?workspace=demo', { type: 'save', key, id, data });
  const state = async () => (await send('/api/state?workspace=demo')).body.state;
  const connect = async (scope = 'workspace') => {
    const path = scope === 'agency' ? '/api/asaas/agency/connect' : '/api/asaas/workspace/connect?workspace=demo', key = scope === 'agency' ? KEY_AGENCY : KEY_SHOP;
    await send(scope === 'agency' ? '/api/agency/action' : '/api/action?workspace=demo', saveFiscal);
    const { body } = await send(path, { apiKey: devMode ? sandboxKey(key) : key });
    return body;
  };
  const deliver = (conn, fact, options) => deliverTo(gateway, conn, fact, options);
  async function rows(layer = 'account', agencyId = 'agency') {
    for (let i = 0; i < 60; i++) {
      const waiting = store.list().some(({ id }) => { try { return store.load(id).ledgerOutbox?.length; } catch { return false; } });
      if (!waiting) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    return (await store.ledgerList({ layer, agencyId, from: '2000-01-01T00:00:00.000Z', to: '2100-01-01T00:00:00.000Z', limit: 1000 })).rows;
  }
  const sum = async (layer, agencyId) => (await rows(layer, agencyId)).reduce((total, row) => total + row.amount_cents, 0);
  return { base, store, gateway, send, save, state, connect, deliver, rows, sum, sweep: agencyBillingSweep };
}

/** A sub-account with a SaaS plan and its subscription created (not paid yet). */
export async function planBilling(t, { enabled = true, ...options } = {}) {
  const mails = [];
  const documentMail = { configured: true, linkOf: () => '', email: async (to, message, idempotency) => { mails.push({ to, ...message, idempotency }); return 'e-mail enviado'; } };
  const b = await startBilling(t, { documentMail, ...options }), conn = await b.connect('agency');
  const action = body => b.send('/api/agency/action', body);
  await action({ type: 'saas-suspension', data: { enabled, days: 3 } });
  const planId = (await action({ type: 'save', key: 'plans', data: { name: 'Pro', price: 297, trialDays: 7 } })).body.result;
  await action({ type: 'account-meta', id: 'demo', data: { plan: planId, status: 'Active' } });
  await action({ type: 'save', key: 'users', data: { first: 'Rui', last: 'Dono', email: 'rui@agencia.com', role: 'Agency Admin' } });
  const subscribe = () => b.send('/api/asaas/agency/subscribe', { workspace: 'demo' });
  const created = await subscribe();
  if (created.status !== 200) throw new Error(JSON.stringify(created.body));
  const account = async () => (await b.send('/api/agency')).body.agency.accounts.demo;
  const checkout = (await account()).billing.checkoutId;
  const event = (name, { subscriptionId = 'subs_1', checkoutId = checkout, subscription = {}, ...rest } = {}) =>
    ({ event: name, data: { subscription: { id: subscriptionId, method: 'CARD', ...subscription }, checkout: { id: checkoutId }, ...rest } });
  const deliver = value => b.deliver(conn, value);
  const paid = (id = 'card_1', extra = {}) => deliver(event('subscription.completed', { payment: { id, amount: 29700, platformFee: 900 }, ...extra }));
  /** The plan stopped being paid `days` ago and the hourly sweep runs. */
  const sweepLate = async days => {
    const billing = (await b.store.load('agency')).accounts.demo.billing;
    return b.sweep(new Date(Date.parse(billing.failures[0].at) + days * DAY + 1000));
  };
  return { ...b, conn, mails, action, subscribe, account, event, deliver, paid, checkout, planId, sweepLate };
}
