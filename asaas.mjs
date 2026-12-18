// Asaas: the payment gateway. The agency connects one account to bill its SaaS plans (subscriptions) and each sub-account
// may connect its own account to collect invoices and store orders (hosted checkout, valid for 24 hours).
// API keys are sealed with GO_STORAGE_KEY in a row of their own. Asaas does not sign its webhooks: each connection has a
// secret that Asaas sends back in the asaas-access-token header.
// Asaas speaks of payments; the rest of the app speaks of a charge (checkout.*) or of a subscription (subscription.*).
// `translate` turns one into the other, so the models do not know which gateway is behind them.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { execute } from './model.mjs';
import { chargedInvoice, disputeCharge, refundCharge, settleCharge, settleOrphanInstalment } from './gateway-events.mjs';
import { postFact } from './ledger-model.mjs';
import { AGENCY_ID, restoreFromBilling, suspendForBilling } from './agency-model.mjs';
import { agencyPlans, linkAlive } from './ui/agency-data.js';

export const ASAAS_API = 'https://api.asaas.com/v3';
export const ASAAS_SANDBOX = 'https://api-sandbox.asaas.com/v3';
export const webhookEvents = ['CHECKOUT_PAID', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_OVERDUE', 'PAYMENT_REFUNDED',
  'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE', 'PAYMENT_AWAITING_CHARGEBACK_REVERSAL', 'SUBSCRIPTION_CREATED', 'SUBSCRIPTION_INACTIVATED', 'SUBSCRIPTION_DELETED'];
const AGENCY_SCOPE = 'agency';
const PAID = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']);
// What makes the sub-account pause: nobody paid in time or the payment was disputed (the agency or the client cancelling is not this).
const suspendingReasons = new Set(['max_payment_retries_exceeded', 'dispute_opened']);
const methodNames = { PIX: 'Pix', CARD: 'Card', BOLETO: 'Boleto' };
const methodOf = type => type === 'CREDIT_CARD' || type === 'DEBIT_CARD' ? 'CARD' : type === 'PIX' || type === 'BOLETO' ? type : '';
const DAY = 86400000, LINK_MINUTES = 1440;

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const rowId = agencyId => `asaas-${agencyId}`;
const stamp = () => new Date().toISOString();
const cents = value => Math.round(Number(value || 0) * 100);
const clean = (value, limit = 200) => String(value ?? '').replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, '').trim().slice(0, limit);

// ---- Dates: Asaas writes days and times of São Paulo, without the zone --------------------
const dayAfter = days => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + days * DAY));
const momentOf = day => {
  const at = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(day || '') ? `${day}T00:00:00-03:00` : '');
  return Number.isFinite(at) ? new Date(at).toISOString() : '';
};
/** The same day next month, or its last day when that month is shorter. */
function nextMonth(day) {
  const [, y, m, d] = String(day || '').match(/^(\d{4})-(\d{2})-(\d{2})/)?.map(Number) || [];
  if (!y) return '';
  return new Date(Date.UTC(y, m, Math.min(d, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
}

// ---- What we ask Asaas to keep in externalReference (200 characters) ----------------------
const refOf = metadata => `graao?${new URLSearchParams(metadata)}`;
const metadataOf = ref => String(ref || '').startsWith('graao?') ? Object.fromEntries(new URLSearchParams(String(ref).slice(6))) : null;

function deriveKey(secret) {
  const material = typeof secret === 'string' && secret.trim() ? secret.trim() : 'graao-local-dev-asaas-seal-key-do-not-use-without-env';
  return createHash('sha256').update(material).digest();
}
function seal(secret, aad, plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  cipher.setAAD(Buffer.from(aad));
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${enc.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}`;
}
function unseal(secret, aad, sealed) {
  const parts = String(sealed || '').split('.');
  if (parts.length !== 3) return '';
  try {
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret), Buffer.from(parts[0], 'base64url'));
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(parts[1], 'base64url')), decipher.final()]).toString('utf8');
  } catch { return ''; }
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a || '')), right = Buffer.from(String(b || ''));
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}

const blankRow = () => ({ profile: { name: 'Asaas' }, agency: null, subaccounts: {}, seen: [] });
function normalizeConn(raw) {
  if (!raw || typeof raw !== 'object' || !raw.keySealed) return null;
  return {
    keySealed: String(raw.keySealed), last4: String(raw.last4 || '').slice(-4), storeName: String(raw.storeName || '').slice(0, 120), devMode: Boolean(raw.devMode),
    webhookSecret: typeof raw.webhookSecret === 'string' && raw.webhookSecret.length >= 32 ? raw.webhookSecret : randomBytes(24).toString('hex'),
    webhookStatus: ['registered', 'manual', 'failed'].includes(raw.webhookStatus) ? raw.webhookStatus : 'manual',
    webhookEvents: Array.isArray(raw.webhookEvents) ? raw.webhookEvents.filter(item => webhookEvents.includes(item)) : [],
    webhookError: String(raw.webhookError || '').slice(0, 240), connectedAt: String(raw.connectedAt || '')
  };
}
function normalizeRow(raw) {
  const row = { ...blankRow(), ...(raw && typeof raw === 'object' ? raw : {}) };
  row.profile = { name: 'Asaas' };
  row.agency = normalizeConn(row.agency);
  const subs = row.subaccounts && typeof row.subaccounts === 'object' ? row.subaccounts : {};
  row.subaccounts = Object.fromEntries(Object.entries(subs).map(([id, conn]) => [id, normalizeConn(conn)]).filter(([, conn]) => conn));
  row.seen = Array.isArray(row.seen) ? row.seen.filter(id => typeof id === 'string').slice(-300) : [];
  return row;
}
const connOf = (row, scope) => scope === AGENCY_SCOPE ? row.agency : row.subaccounts[scope] || null;
const aadOf = (agencyId, scope) => `${rowId(agencyId)}:${scope}`;
const webhookPath = (agencyId, scope) => `/api/asaas/webhook/${encodeURIComponent(agencyId)}/${encodeURIComponent(scope)}`;
const isPublic = url => /^https:\/\//i.test(url);

function resolvePath(url) {
  let raw = url.searchParams.get('__path') || url.pathname;
  if (!raw.startsWith('/')) raw = `/${raw}`;
  return raw.replace(/\/+/g, '/');
}
async function rawBody(req, limit = 512000) {
  let size = 0; const chunks = [];
  for await (const part of req) { size += part.length; if (size > limit) throw fail('Request is too large.', 413); chunks.push(part); }
  return Buffer.concat(chunks);
}

export function createAsaasHandler({ store, secret = process.env.GO_STORAGE_KEY, request = fetch }) {
  async function loadRow(agencyId) {
    try { return normalizeRow(await store.load(rowId(agencyId))); }
    catch (err) { if (err?.status !== 404) throw err; }
    await store.insert(rowId(agencyId), blankRow());
    return normalizeRow(await store.load(rowId(agencyId)));
  }
  async function changeRow(agencyId, mutate) {
    await loadRow(agencyId);
    let updated;
    await store.change(rowId(agencyId), raw => {
      const row = normalizeRow(raw);
      const result = mutate(row);
      updated = normalizeRow(row);
      Object.assign(raw, updated);
      return result;
    });
    return updated;
  }

  // The key says where it works: the sandbox has its own address and its own keys.
  const sandbox = apiKey => apiKey.startsWith('$aact_hmlg_');
  /** @param {string} apiKey @param {string} path @param {{ method?: string, body?: object, query?: object }} [options] */
  async function call(apiKey, path, { method = 'GET', body, query } = {}) {
    const qs = query ? `?${new URLSearchParams(query)}` : '';
    const init = { method, headers: { Accept: 'application/json', 'User-Agent': 'graao', access_token: apiKey }, signal: AbortSignal.timeout(15000) };
    if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    let res;
    try { res = await request(`${sandbox(apiKey) ? ASAAS_SANDBOX : ASAAS_API}${path}${qs}`, init); }
    catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw fail('O Asaas não respondeu a tempo.', 504);
      throw fail(`Não foi possível falar com o Asaas: ${err?.message || 'erro de rede'}.`, 502);
    }
    const text = await res.text().catch(() => '');
    let parsed = {};
    try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = {}; }
    if (!res.ok || parsed.errors?.length) {
      const message = parsed.errors?.map(item => item?.description).filter(Boolean).join(' ') || `HTTP ${res.status}`;
      throw Object.assign(fail(res.status === 401 ? `Chave do Asaas recusada: ${message}` : `Asaas: ${message}`, res.status === 401 ? 400 : 502), { gateway: message, missing: res.status === 404 });
    }
    return parsed;
  }
  const rowsOf = found => Array.isArray(found?.data) ? found.data : [];
  const orNull = promise => promise.catch(err => { if (err.missing) return null; throw err; });
  const keyOf = (row, agencyId, scope) => {
    const conn = connOf(row, scope);
    const key = conn && unseal(secret, aadOf(agencyId, scope), conn.keySealed);
    if (!key) throw fail(scope === AGENCY_SCOPE ? 'Conecte o Asaas da agência em Configurações → Asaas.' : 'Conecte o Asaas desta subconta em Configurações → Asaas.', 409);
    return key;
  };
  const apiKeyOf = async (agencyId, scope) => keyOf(await loadRow(agencyId), agencyId, scope);

  function view(row, agencyId, scope, publicOrigin) {
    const conn = connOf(row, scope), webhookUrl = `${publicOrigin}${webhookPath(agencyId, scope)}`;
    if (!conn) return { connected: false, webhookUrl, events: webhookEvents };
    return {
      connected: true, storeName: conn.storeName, last4: conn.last4, devMode: conn.devMode, connectedAt: conn.connectedAt,
      webhookStatus: conn.webhookStatus, webhookError: conn.webhookError, events: webhookEvents,
      webhookOutdated: conn.webhookStatus === 'failed' || (conn.webhookStatus === 'registered' && webhookEvents.some(event => !conn.webhookEvents.includes(event))),
      webhookUrl, webhookSecret: conn.webhookSecret
    };
  }

  // ---- Connection and webhook ---------------------------------------------------------------
  const listWebhooks = async (apiKey, url) => rowsOf(await call(apiKey, '/webhooks', { query: { limit: 100 } })).filter(item => item?.url === url && item.id);
  const removeWebhook = (apiKey, id) => call(apiKey, `/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
  // Asaas accepts few webhooks per account and pauses the one that fails too often: the one with our address is updated
  // (which also resumes the queue), and a new one is only created when there is none.
  async function registerWebhook(apiKey, scope, url, authToken, email) {
    const body = { name: `graao · ${scope === AGENCY_SCOPE ? 'agência' : 'subconta'}`, url, email, enabled: true, interrupted: false, apiVersion: 3, authToken, sendType: 'SEQUENTIALLY', events: webhookEvents };
    const [mine, ...extra] = await listWebhooks(apiKey, url);
    if (mine) await call(apiKey, `/webhooks/${encodeURIComponent(mine.id)}`, { method: 'PUT', body });
    else await call(apiKey, '/webhooks', { method: 'POST', body });
    for (const item of extra) await removeWebhook(apiKey, item.id).catch(err => console.warn(`Asaas: webhook repetido não removido (${err.gateway || err.message}).`));
    return { webhookEvents, webhookStatus: 'registered', webhookError: '' };
  }
  async function refreshWebhook(agencyId, scope, publicOrigin) {
    const row = await loadRow(agencyId), conn = connOf(row, scope), apiKey = keyOf(row, agencyId, scope);
    const url = `${publicOrigin}${webhookPath(agencyId, scope)}`;
    if (!isPublic(url)) throw fail('O endereço do app não é HTTPS público; cadastre o webhook no painel do Asaas.');
    const { email } = await call(apiKey, '/myAccount/commercialInfo/');
    const registered = await registerWebhook(apiKey, scope, url, conn.webhookSecret, email);
    const updated = await changeRow(agencyId, current => { Object.assign(connOf(current, scope) || {}, registered); });
    return view(updated, agencyId, scope, publicOrigin);
  }
  async function connect(agencyId, scope, apiKeyRaw, publicOrigin) {
    const apiKey = typeof apiKeyRaw === 'string' ? apiKeyRaw.trim() : '';
    if (!/^\$aact_\S{12,400}$/.test(apiKey)) throw fail('Cole a chave de API do Asaas. Ela começa com $aact_ e é criada em Integrações → Chaves de API.');
    const account = await call(apiKey, '/myAccount/commercialInfo/');
    const webhookSecret = randomBytes(24).toString('hex');
    const url = `${publicOrigin}${webhookPath(agencyId, scope)}`;
    let webhook = { webhookEvents: [], webhookStatus: 'manual', webhookError: 'O endereço do app não é HTTPS público; cadastre o webhook no painel do Asaas quando publicar.' };
    if (isPublic(url)) {
      try { webhook = await registerWebhook(apiKey, scope, url, webhookSecret, account.email); }
      catch (err) { webhook = { webhookEvents: [], webhookStatus: 'failed', webhookError: err.gateway || err.message }; }
    }
    const row = await changeRow(agencyId, current => {
      const conn = { keySealed: seal(secret, aadOf(agencyId, scope), apiKey), last4: apiKey.slice(-4), storeName: clean(account.tradingName || account.companyName || account.name, 120),
        devMode: sandbox(apiKey), webhookSecret, ...webhook, connectedAt: stamp() };
      if (scope === AGENCY_SCOPE) current.agency = conn; else current.subaccounts[scope] = conn;
    });
    return view(row, agencyId, scope, publicOrigin);
  }
  async function disconnect(agencyId, scope, publicOrigin) {
    const before = await loadRow(agencyId), url = `${publicOrigin}${webhookPath(agencyId, scope)}`;
    // Without the connection every notice would be refused: Asaas would retry, pause the queue and write to the owner.
    if (connOf(before, scope)?.webhookStatus === 'registered') {
      try {
        const apiKey = keyOf(before, agencyId, scope);
        for (const item of await listWebhooks(apiKey, url)) await removeWebhook(apiKey, item.id);
      } catch (err) { console.warn(`Asaas: webhook não removido ao desconectar (${err.gateway || err.message}).`); }
    }
    const row = await changeRow(agencyId, current => { if (scope === AGENCY_SCOPE) current.agency = null; else delete current.subaccounts[scope]; });
    return view(row, agencyId, scope, publicOrigin);
  }

  // ---- Checkout: the hosted page where the customer pays, open for 24 hours -----------------
  /**
   * `nextDueDate` (day of the first charge) makes it a monthly subscription, which Asaas only takes on card.
   * @param {string} apiKey @param {{ name: string, amount: number, metadata: object, completionUrl: string, returnUrl: string, nextDueDate?: string }} details
   */
  async function openCheckout(apiKey, { name, amount, metadata, completionUrl, returnUrl, nextDueDate = '' }) {
    const price = cents(amount);
    if (!(price > 0)) throw fail('O valor da cobrança precisa ser maior que zero.');
    const title = clean(name) || 'Cobrança', at = Date.now();
    const body = { billingTypes: nextDueDate ? ['CREDIT_CARD'] : ['PIX', 'CREDIT_CARD'], chargeTypes: [nextDueDate ? 'RECURRENT' : 'DETACHED'], minutesToExpire: LINK_MINUTES,
      externalReference: refOf(metadata), callback: { successUrl: completionUrl, cancelUrl: returnUrl, expiredUrl: returnUrl },
      items: [{ name: title.slice(0, 30), description: title.slice(0, 150), quantity: 1, value: price / 100 }], ...(nextDueDate && { subscription: { cycle: 'MONTHLY', nextDueDate } }) };
    const created = await call(apiKey, '/checkouts', { method: 'POST', body });
    if (!created?.id) throw fail('O Asaas não devolveu o link de pagamento.', 502);
    const id = String(created.id);
    return { provider: 'asaas', checkoutId: id, url: String(created.link || `https://${sandbox(apiKey) ? 'sandbox.' : ''}asaas.com/checkoutSession/show?id=${encodeURIComponent(id)}`),
      amount: price / 100, devMode: sandbox(apiKey), createdAt: new Date(at).toISOString(), expiresAt: new Date(at + LINK_MINUTES * 60000).toISOString() };
  }
  async function createCheckout(agencyId, scope, details) {
    return { ...await openCheckout(await apiKeyOf(agencyId, scope), details), status: 'PENDING' };
  }
  const cancelCheckout = (agencyId, scope, id) => apiKeyOf(agencyId, scope).then(apiKey => call(apiKey, `/checkouts/${encodeURIComponent(id)}/cancel`, { method: 'POST' }))
    .catch(err => console.warn(`Asaas: link antigo não cancelado (${err.gateway || err.message}).`));

  // ---- Sub-account: invoices and store orders ----------------------------------------------
  /** @param {string} agencyId @param {string} workspaceId @param {string} invoiceId @param {string} publicOrigin @param {{ returnUrl?: string, completionUrl?: string }} [pages] */
  async function chargeInvoice(agencyId, workspaceId, invoiceId, publicOrigin, { returnUrl, completionUrl } = {}) {
    const state = await store.load(workspaceId);
    const invoice = state.invoices?.find(item => item.id === invoiceId);
    if (!invoice) throw fail('Fatura não encontrada.', 404);
    if (invoice.status === 'Paid') throw fail('Esta fatura já está paga.', 409);
    if (invoice.status === 'Void') throw fail('Esta fatura foi cancelada.', 409);
    if (invoice.payment?.status === 'MISMATCH') throw fail('Esta fatura recebeu um pagamento com valor diferente. Dê baixa manual ou crie outra fatura.', 409);
    if (['REFUNDED', 'DISPUTED'].includes(invoice.payment?.status)) throw fail('O pagamento desta fatura foi devolvido ou contestado. Crie outra fatura para cobrar de novo.', 409);
    const old = invoice.payment?.provider === 'asaas' && invoice.payment.status === 'PENDING' ? invoice.payment : null;
    if (linkAlive(old) && old.amount === invoice.value) return old;
    const back = `${publicOrigin}/app#payments`;
    const created = await createCheckout(agencyId, workspaceId, { name: invoice.title, amount: invoice.value, returnUrl: returnUrl || back, completionUrl: completionUrl || back, metadata: { workspace: workspaceId, invoiceId } });
    // A Pix made in the replaced link may still be paid: its id stays, so the money finds the invoice.
    const payment = { ...created, ...(old && { replaced: [...(old.replaced || []), old.checkoutId].slice(-20) }) };
    await store.change(workspaceId, current => {
      const row = current.invoices.find(item => item.id === invoiceId);
      if (!row) throw fail('Fatura não encontrada.', 404);
      row.payment = payment;
      if (row.status === 'Draft') row.status = 'Open';
      row.updated = stamp();
    });
    // Still open for a few minutes: closed, so nobody pays twice.
    if (Date.parse(old?.expiresAt || '') > Date.now()) await cancelCheckout(agencyId, workspaceId, old.checkoutId);
    return payment;
  }

  // ---- Agency: SaaS plans billed as subscriptions -------------------------------------------
  async function subscribe(agencyId, workspaceId, plan, publicOrigin, { trial: withTrial = true } = {}) {
    const apiKey = await apiKeyOf(agencyId, AGENCY_SCOPE);
    if (!plan) throw fail('Atribua um plano SaaS a esta subconta antes de gerar a assinatura.');
    if (!(cents(plan.price) > 0)) throw fail('O plano precisa ter um preço maior que zero.');
    const trialDays = withTrial ? Math.min(90, Math.max(0, Math.round(Number(plan.trialDays) || 0))) : 0;
    const checkout = await openCheckout(apiKey, { name: plan.name, amount: plan.price, completionUrl: `${publicOrigin}/app`, returnUrl: `${publicOrigin}/app`,
      metadata: { workspace: workspaceId, planId: plan.id }, nextDueDate: dayAfter(trialDays) });
    return { ...checkout, status: 'Pending', planId: plan.id, planName: plan.name, subscriptionId: '', updatedAt: stamp(), payments: [] };
  }
  // ---- Sub-account: monthly subscription of a signed document -------------------------------
  const subscribeWorkspace = (agencyId, scope, details) => createCheckout(agencyId, scope, { ...details, nextDueDate: dayAfter(0) });
  // Removing the subscription also removes its open charges.
  const removeSubscription = (apiKey, id) => orNull(call(apiKey, `/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  async function cancelSubscription(agencyId, billing) {
    if (billing?.subscriptionId) await removeSubscription(await apiKeyOf(agencyId, AGENCY_SCOPE), billing.subscriptionId);
  }
  const booked = (billing, id) => Boolean(id) && (billing.payments || []).some(item => item.id === id);
  function bookPlanPayment(agency, accountId, billing, data, devMode) {
    const pay = data?.payment || {}, id = String(pay.id || ''), paidCents = Math.round(Number(pay.paidAmount || 0));
    if (!id || booked(billing, id)) return;
    billing.payments = [...(billing.payments || []), { id, amount: paidCents / 100, at: stamp(), receiptUrl: String(pay.receiptUrl || ''), ...(devMode ? { test: true } : { booked: true }) }].slice(-24);
    if (paidCents > 0 && !devMode) postFact(agency, { layer: 'agency', kind: 'plan_payment', key: `plan:asaas:${id}`, workspaceId: accountId, amountCents: paidCents, feeCents: Number.isInteger(pay.platformFee) ? pay.platformFee : null,
      method: methodNames[data?.subscription?.method] || '', provider: 'asaas', ref: id, source: { type: 'plan', id: billing.planId || '' }, at: stamp(), detail: { plan: billing.planName || '' } });
  }
  // A subscription that was already replaced: its money still counts, the account and the new subscription do not change.
  function latePayment(agency, event, data, { checkoutId, subscriptionId, devMode }) {
    for (const [accountId, meta] of Object.entries(agency.accounts || {})) {
      const billing = meta?.billing?.previous?.find(item => (checkoutId && item.checkoutId === checkoutId) || (subscriptionId && item.subscriptionId === subscriptionId));
      if (!billing) continue;
      const signed = event === 'subscription.completed' || event === 'subscription.trial_started', current = meta.billing, pays = String(data?.payment?.id || '');
      if (booked(billing, pays)) return { accountId, effect: '' };
      // The customer signed in a link that had been replaced, and nothing else is being charged: that is the subscription.
      if (signed && billing.status !== 'Cancelled' && ['Pending', 'Cancelled'].includes(current.status)) {
        const { previous, history: _history, failures: _failures, url: _url, ...kept } = current;
        meta.billing = { ...billing, previous: [...previous.filter(item => item !== billing), kept].slice(-12) };
        return subscriptionEvent(agency, event, data, { devMode });
      }
      if (event === 'subscription.completed') bookPlanPayment(agency, accountId, billing, data, devMode);
      // Two subscriptions being charged: the agency has to cancel one of them.
      const twice = signed && billing.status !== 'Cancelled' && ['Active', 'Trial', 'PastDue'].includes(current.status);
      return { accountId, effect: twice ? 'duplicate' : '', name: meta.name || accountId, plan: billing.planName || '', subscriptionId: subscriptionId || billing.subscriptionId || '' };
    }
    return { accountId: '', effect: '' };
  }
  // Applies a subscription event to the sub-account's billing record, with the payment in the ledger.
  function subscriptionEvent(agency, event, data, { devMode = false } = {}) {
    const checkoutId = String(data?.checkout?.id || ''), subscriptionId = String(data?.subscription?.id || '');
    const entry = Object.entries(agency.accounts || {}).find(([, meta]) => meta?.billing?.provider === 'asaas'
      && ((checkoutId && meta.billing.checkoutId === checkoutId) || (subscriptionId && meta.billing.subscriptionId === subscriptionId)));
    if (!entry) return latePayment(agency, event, data, { checkoutId, subscriptionId, devMode });
    const [accountId, meta] = entry, billing = meta.billing, reason = String(data?.subscription?.cancelledDueTo || '');
    const answer = (effect, notify = 0) => ({ accountId, effect, notify, name: meta.name || accountId, plan: billing.planName || '', subscriptionId: billing.subscriptionId });
    if (event !== 'subscription.cancelled') {
      // A card payment is told twice: when confirmed and when the money arrives, a month later. The second one says
      // nothing new, and by then the next charge may already be late.
      if (booked(billing, String(data?.payment?.id || ''))) return answer('');
      // The card refused still on the checkout page: there is no subscription yet.
      if (event === 'subscription.payment_failed' && billing.status === 'Pending') return answer('');
      // The trial does not undo what was paid.
      if (event === 'subscription.trial_started' && billing.payments?.length) return answer('');
    }
    if (subscriptionId) billing.subscriptionId = subscriptionId;
    let effect = '', notify = 0;
    // Deliveries can come out of order: what is cancelled stays cancelled (a new subscription is another record).
    if (event === 'subscription.cancelled' || billing.status === 'Cancelled') billing.status = 'Cancelled';
    else billing.status = { 'subscription.payment_failed': 'PastDue', 'subscription.trial_started': 'Trial' }[event] || 'Active';
    billing.history = [...(billing.history || []), { at: stamp(), event, detail: clean(reason, 200) }].slice(-100);
    billing.method = methodNames[data?.subscription?.method] || billing.method || '';
    if (event === 'subscription.completed') {
      billing.lastPaidAt = stamp();
      effect = 'paid';
      bookPlanPayment(agency, accountId, billing, data, devMode);
    }
    if (event === 'subscription.trial_started') effect = 'trial';
    if (billing.status === 'PastDue') {
      effect = 'past_due';
      billing.payUrl = String(data?.payment?.invoiceUrl || billing.payUrl || '');
      // The hourly sweep only opens the agencies that have someone late (expireUnpaid).
      agency.billing = { ...agency.billing, clientsPastDue: true };
      const retryNumber = Math.max(1, Math.round(Number(data?.retryNumber) || (billing.failures?.length || 0) + 1));
      if (!(billing.failures || []).some(item => item.retryNumber === retryNumber)) {
        billing.failures = [...(billing.failures || []), { at: stamp(), retryNumber }].slice(-40);
        notify = retryNumber;
      }
    } else delete billing.payUrl;
    if (billing.status === 'Active') billing.failures = [];
    if (['Active', 'Trial'].includes(billing.status)) restoreFromBilling(agency, accountId);
    if (event === 'subscription.cancelled') {
      effect = 'ended';
      if (agency.saas?.autoSuspend?.enabled && suspendingReasons.has(reason)) suspendForBilling(agency, accountId);
    }
    if (billing.status === 'Cancelled') billing.cancelledAt ||= stamp();
    billing.updatedAt = stamp();
    return answer(effect, notify);
  }
  // A refund or dispute of a plan's payment.
  function planReversal(agency, charge, event) {
    const billings = Object.entries(agency.accounts || {}).flatMap(([id, meta]) => meta?.billing ? [meta.billing, ...(meta.billing.previous || [])].map(item => [id, item]) : []);
    const [accountId, billing] = billings.find(([, item]) => booked(item, charge.paymentId)) || [];
    if (!billing) return '';
    const payment = billing.payments.find(item => item.id === charge.paymentId);
    const back = event === 'checkout.refunded', opened = charge.status === 'UNDER_DISPUTE';
    if (back && payment.refunded) return accountId;
    const kind = back ? payment.disputed ? 'dispute_lost' : 'refund' : opened ? 'dispute_opened' : 'dispute_won';
    if (back) payment.refunded = true;
    else payment.disputed = opened;
    if (!payment.test && !charge.devMode) postFact(agency, { layer: 'agency', kind, key: `${back ? 'refund' : kind}:asaas:${payment.id}`, workspaceId: accountId, amountCents: back ? -Math.round(payment.amount * 100) : 0,
      provider: 'asaas', ref: payment.id, source: { type: 'plan', id: billing.planId || '' }, at: stamp(), detail: { plan: billing.planName || '' } });
    return accountId;
  }
  /**
   * Asaas keeps charging a subscription that nobody pays. When the agency pauses who does not pay, the plan that stayed
   * late for the days it chose is cancelled there and the sub-account is paused. Returns who was paused.
   */
  async function expireUnpaid(agencyId, { loadAgency, changeAgency, now = new Date() }) {
    const late = agency => Object.entries(agency.accounts || {}).filter(([, meta]) => meta?.billing?.provider === 'asaas' && meta.billing.status === 'PastDue');
    const agency = await loadAgency(agencyId), policy = agency.saas.autoSuspend, paused = [];
    for (const [accountId, { billing }] of policy.enabled ? late(agency) : []) {
      const since = Date.parse(billing.failures?.[0]?.at || billing.updatedAt);
      if (!(now.getTime() - since >= policy.days * DAY)) continue;
      await cancelSubscription(agencyId, billing);
      await changeAgency(agencyId, current => {
        const still = current.accounts[accountId]?.billing;
        if (still?.status !== 'PastDue' || still.checkoutId !== billing.checkoutId) return;
        subscriptionEvent(current, 'subscription.cancelled', { checkout: { id: billing.checkoutId }, subscription: { id: billing.subscriptionId, cancelledDueTo: 'max_payment_retries_exceeded' } });
        paused.push(accountId);
      });
    }
    await changeAgency(agencyId, current => { if (!late(current).length) delete current.billing?.clientsPastDue; });
    return paused;
  }

  // ---- The graao charging its agencies: the plan is a subscription in the root's own Asaas account ------------
  const platformKey = async () => {
    try { return await apiKeyOf(AGENCY_ID, AGENCY_SCOPE); }
    catch (err) { throw err.status === 409 ? fail('O graao ainda não ligou a cobrança. Tente de novo mais tarde.', 409) : err; }
  };
  const platformPrice = plan => {
    const found = agencyPlans.find(([name]) => name === plan);
    if (!found) throw fail('Plano desconhecido.');
    return Number(found[1]);
  };
  /** @param {string} targetAgencyId @param {string} plan @param {{ trialDays?: number, publicOrigin?: string }} [options] */
  async function subscribeAgency(targetAgencyId, plan, { trialDays = 0, publicOrigin } = {}) {
    if (!targetAgencyId || targetAgencyId === AGENCY_ID) throw fail('A raiz do graao não é cobrada.');
    if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 15) throw fail('Os dias de teste vão de 0 a 15.');
    const amount = platformPrice(plan);
    const { devMode: _devMode, ...checkout } = await openCheckout(await platformKey(), { name: `graao ${plan}`, amount, completionUrl: `${publicOrigin}/app?assinatura=ok`, returnUrl: `${publicOrigin}/app`,
      metadata: { agency: targetAgencyId, plan }, nextDueDate: dayAfter(trialDays) });
    return { ...checkout, plan, trial: trialDays > 0, status: 'Pending', subscriptionId: '' };
  }
  /** What Asaas knows of a subscription: it exists after the card was accepted on the checkout page. Null before that. */
  async function readSubscription(apiKey, { subscriptionId = '', checkoutId = '' }) {
    if (!subscriptionId && checkoutId) {
      const charges = rowsOf(await orNull(call(apiKey, '/payments', { query: { checkoutSession: checkoutId, limit: 100 } })));
      subscriptionId = charges.find(item => item.subscription)?.subscription || '';
    }
    const found = subscriptionId ? await orNull(call(apiKey, `/subscriptions/${encodeURIComponent(subscriptionId)}`)) : null;
    if (!found?.id) return null;
    const payments = rowsOf(await orNull(call(apiKey, `/subscriptions/${encodeURIComponent(subscriptionId)}/payments`, { query: { limit: 100 } }))).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    const paid = payments.findLast(item => PAID.has(item.status)) || null, open = payments.find(item => item.status === 'PENDING');
    const trialing = !paid && open && open.dueDate > dayAfter(0) && !payments.some(item => item.status === 'OVERDUE');
    return { subscriptionId: String(found.id), checkoutId: String(found.checkoutSession || checkoutId || ''), method: methodOf(found.billingType), externalReference: found.externalReference, paid,
      cancelled: Boolean(found.deleted) || ['INACTIVE', 'EXPIRED'].includes(found.status), nextChargeAt: momentOf(open?.dueDate || nextMonth(paid?.dueDate)), trialEndsAt: trialing ? momentOf(open.dueDate) : '' };
  }
  // PENDING: nobody signed yet. UNPAID: signed, but the charge was not paid (or is still being analysed).
  async function readAgencySubscription({ subscriptionId = '', checkoutId = '' } = {}) {
    const found = await readSubscription(await platformKey(), { subscriptionId, checkoutId });
    if (!found) return { status: 'PENDING', nextChargeAt: null, trialEndsAt: null, subscriptionId: '' };
    return { status: found.cancelled ? 'CANCELLED' : found.paid ? 'ACTIVE' : found.trialEndsAt ? 'TRIAL' : 'UNPAID', nextChargeAt: found.nextChargeAt || null, trialEndsAt: found.trialEndsAt || null, subscriptionId: found.subscriptionId };
  }
  async function cancelAgencySubscription(subscriptionId) {
    if (subscriptionId) await removeSubscription(await platformKey(), subscriptionId);
  }
  async function changeAgencyPlan(subscriptionId, plan) {
    const value = platformPrice(plan);
    await call(await platformKey(), `/subscriptions/${encodeURIComponent(subscriptionId)}`, { method: 'PUT', body: { value, description: `graao ${plan}`, updatePendingPayments: true } });
  }
  // The agency a subscription or its charge belongs to: the current one first, then the ones it replaced. Never the root.
  async function findPlatformAgency({ checkoutId = '', subscriptionId = '' }) {
    const filters = [];
    if (checkoutId) filters.push({ billing: { subscription: { checkoutId } } }, { billing: { previous: [{ checkoutId }] } });
    if (subscriptionId) filters.push({ billing: { subscription: { subscriptionId } } }, { billing: { previous: [{ subscriptionId }] } });
    for (const filter of filters) {
      const found = await store.findAgency(filter);
      if (found?.id && found.id !== AGENCY_ID) return found.id;
    }
    return '';
  }

  // ---- Webhook: from what Asaas says to what the app understands ----------------------------
  // The payment with what its notice may leave out: the checkout it came from and our reference. Null when it is not
  // ours, because the same Asaas account may charge for other things.
  async function ownPayment(apiKey, payment) {
    if (payment.externalReference && !metadataOf(payment.externalReference)) return null;
    let own = payment;
    if (!own.checkoutSession) {
      const full = await orNull(call(apiKey, `/payments/${encodeURIComponent(own.id)}`));
      own = { ...own, checkoutSession: full?.checkoutSession, externalReference: own.externalReference || full?.externalReference };
    }
    if (own.subscription && (!own.checkoutSession || !own.externalReference)) {
      const sub = await orNull(call(apiKey, `/subscriptions/${encodeURIComponent(own.subscription)}`));
      own = { ...own, checkoutSession: own.checkoutSession || sub?.checkoutSession, externalReference: own.externalReference || sub?.externalReference };
    }
    return own.checkoutSession || own.subscription || metadataOf(own.externalReference) ? own : null;
  }
  const feeOf = payment => typeof payment.netValue === 'number' && typeof payment.value === 'number' ? Math.max(0, cents(payment.value) - cents(payment.netValue)) : null;
  const receiptOf = payment => String(payment.transactionReceiptUrl || payment.invoiceUrl || '');
  const chargeFrom = (payment, devMode, status = 'PAID') => ({ checkoutId: String(payment.checkoutSession || ''), paymentId: String(payment.id || ''), subscriptionId: String(payment.subscription || ''), status,
    metadata: metadataOf(payment.externalReference), method: methodNames[methodOf(payment.billingType)] || 'Pix', receiptUrl: receiptOf(payment),
    paidCents: typeof payment.value === 'number' ? cents(payment.value) : null, feeCents: feeOf(payment), devMode });
  const subscriptionFrom = (payment, extra = {}) => ({
    payment: { id: String(payment.id || ''), paidAmount: cents(payment.value), platformFee: feeOf(payment), receiptUrl: receiptOf(payment), invoiceUrl: String(payment.invoiceUrl || '') },
    subscription: { id: String(payment.subscription || ''), status: 'ACTIVE', method: methodOf(payment.billingType), nextChargeAt: momentOf(nextMonth(payment.dueDate)), ...extra },
    checkout: { id: String(payment.checkoutSession || '') }, metadata: metadataOf(payment.externalReference) });
  const paidStep = (payment, devMode) => payment.subscription ? { event: 'subscription.completed', data: subscriptionFrom(payment) } : { event: 'checkout.completed', charge: chargeFrom(payment, devMode) };
  // A subscription that was just signed: paid today, or with the first charge at the end of the trial.
  async function signedSteps(apiKey, ids, devMode) {
    const found = await readSubscription(apiKey, ids);
    if (!found || found.cancelled) return [];
    if (found.paid) return [paidStep({ ...found.paid, subscription: found.subscriptionId, checkoutSession: found.checkoutId, externalReference: found.externalReference }, devMode)];
    if (!found.trialEndsAt) return [];
    return [{ event: 'subscription.trial_started', data: { subscription: { id: found.subscriptionId, status: 'ACTIVE', method: found.method, nextChargeAt: found.trialEndsAt, trialEndsAt: found.trialEndsAt },
      checkout: { id: found.checkoutId }, metadata: metadataOf(found.externalReference) } }];
  }
  /** Returns the steps to apply: [{ event, charge | data, cancel? }]. Empty when there is nothing to do. */
  async function translate(apiKey, body, devMode) {
    const name = body.event;
    if (name === 'CHECKOUT_PAID') {
      const checkoutId = String(body.checkout?.id || '');
      if (!checkoutId) return [];
      const payments = rowsOf(await orNull(call(apiKey, '/payments', { query: { checkoutSession: checkoutId, limit: 100 } }))), subscriptionId = payments.find(item => item.subscription)?.subscription;
      if (subscriptionId) return signedSteps(apiKey, { checkoutId, subscriptionId }, devMode);
      return payments.filter(item => PAID.has(item.status)).map(item => paidStep({ ...item, checkoutSession: checkoutId }, devMode));
    }
    if (name.startsWith('SUBSCRIPTION_')) {
      const sub = body.subscription || {};
      if (!sub.id || (sub.externalReference && !metadataOf(sub.externalReference))) return [];
      const ids = { subscriptionId: String(sub.id), checkoutId: String(sub.checkoutSession || '') };
      if (name === 'SUBSCRIPTION_CREATED') return signedSteps(apiKey, ids, devMode);
      return [{ event: 'subscription.cancelled', data: { subscription: { id: ids.subscriptionId, status: 'CANCELLED' }, checkout: { id: ids.checkoutId } } }];
    }
    const payment = body.payment?.id ? await ownPayment(apiKey, body.payment) : null;
    if (!payment) return [];
    if (name === 'PAYMENT_CONFIRMED' || name === 'PAYMENT_RECEIVED') return [paidStep(payment, devMode)];
    if (name === 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED' || name === 'PAYMENT_OVERDUE') {
      // The charge becomes late after the card was refused: being late does not count as another refusal.
      return payment.subscription ? [{ event: 'subscription.payment_failed', data: { ...subscriptionFrom(payment), ...(name === 'PAYMENT_OVERDUE' && { retryNumber: 1 }) } }] : [];
    }
    if (name === 'PAYMENT_REFUNDED') return [{ event: 'checkout.refunded', charge: chargeFrom(payment, devMode, 'REFUNDED') }];
    if (name === 'PAYMENT_AWAITING_CHARGEBACK_REVERSAL') return [{ event: 'checkout.disputed', charge: chargeFrom(payment, devMode) }];
    // Who disputes one charge would dispute the next one: the subscription ends with it.
    return [{ event: 'checkout.disputed', charge: chargeFrom(payment, devMode, 'UNDER_DISPUTE') },
      ...(payment.subscription ? [{ event: 'subscription.cancelled', cancel: String(payment.subscription), data: subscriptionFrom(payment, { status: 'CANCELLED', cancelledDueTo: 'dispute_opened' }) }] : [])];
  }

  // Asaas repeats every answer that is not 2xx and, after 15 failures in a row, pauses the account's queue: a write
  // conflict asks for the repetition (503), and what will never work (a sub-account that is gone) is accepted and ignored.
  async function handleWebhook(input) {
    try { return await receive(input); }
    catch (err) { if (err?.status === 409) throw fail('Conflito de gravação. Repita o envio.', 503); throw err; }
  }
  async function receive({ req, url, json, listWorkspaces, changeAgency, onSubscription, onInvoicePaid, onWalletTopup, onWalletReversal, onPlatformEvent }) {
    const match = resolvePath(url).match(/^\/api\/asaas\/webhook\/([^/]+)\/([^/]+)$/);
    if (!match) throw fail('Webhook inválido.', 404);
    const agencyId = decodeURIComponent(match[1]), scope = decodeURIComponent(match[2]);
    const raw = await rawBody(req);
    let row;
    try { row = normalizeRow(await store.load(rowId(agencyId))); }
    catch (err) { if (err.status === 404) throw fail('Webhook não autorizado.', 401); throw err; }
    const conn = connOf(row, scope);
    if (!conn || !safeEqual(conn.webhookSecret, req.headers['asaas-access-token'])) throw fail('Webhook não autorizado.', 401);
    let body;
    try { body = JSON.parse(raw.toString('utf8')); } catch { throw fail('Invalid JSON request.', 400); }
    const name = String(body?.event || ''), deliveryId = String(body?.id || ''), devMode = conn.devMode;
    if (deliveryId && row.seen.includes(deliveryId)) return json({ ok: true, duplicate: true });
    if (!webhookEvents.includes(name)) return json({ ok: true, handled: false, event: name });

    async function ofAgency({ event, charge = null, data = null }) {
      const checkoutId = String(charge?.checkoutId || data?.checkout?.id || ''), subscriptionId = String(charge?.subscriptionId || data?.subscription?.id || '');
      // The root's own account also collects the agencies' plans: their notices belong to the agency that pays, not to the root's sub-accounts.
      const platformId = onPlatformEvent && agencyId === AGENCY_ID && subscriptionId ? await findPlatformAgency({ checkoutId, subscriptionId }) : '';
      if (platformId) { await onPlatformEvent(platformId, event, data || {}, { devMode, charge }); return true; }
      if (data) {
        let result = { accountId: '', effect: '' };
        await changeAgency(agencyId, agency => { result = subscriptionEvent(agency, event, data, { devMode }); });
        if (result.accountId && onSubscription) await onSubscription(agencyId, result, event, data).catch(err => console.error(`Assinatura (${result.accountId}): ${err.message}`));
        return Boolean(result.accountId);
      }
      if (subscriptionId) {
        let account = '';
        await changeAgency(agencyId, agency => { account = planReversal(agency, charge, event); });
        return Boolean(account);
      }
      // A sub-account's wallet recharge, paid into the agency's Asaas account.
      if (!checkoutId) return false;
      const recharge = { ...charge, workspace: String(charge.metadata?.walletTopup || '') };
      return Boolean(event === 'checkout.completed' ? await onWalletTopup?.(agencyId, recharge) : await onWalletReversal?.(agencyId, { ...recharge, event }));
    }
    async function ofWorkspace({ event, charge = null, data = null }) {
      let handled = false;
      if (data) {
        const pay = data.payment || {}, method = methodNames[data.subscription.method] || '';
        await store.change(scope, state => {
          handled = execute(state, { type: 'document-subscription', data: { event, checkoutId: data.checkout.id, documentId: data.metadata?.workspace === scope ? data.metadata.documentId : '', subscriptionId: data.subscription.id, paymentId: pay.id || '',
            feeCents: pay.platformFee, devMode, amount: (pay.paidAmount || 0) / 100, method, receiptUrl: pay.receiptUrl || '' } }, { workspace: scope });
          if (!handled && event === 'subscription.completed') handled = settleOrphanInstalment(state, { metadata: data.metadata, paymentId: pay.id, paidCents: pay.paidAmount, feeCents: pay.platformFee, method: method || 'Card', devMode }, scope);
        });
        return handled;
      }
      let invoice = null;
      await store.change(scope, state => {
        const target = chargedInvoice(state, charge, scope);
        // When Asaas does not say the checkout: the one the invoice has or, without an invoice, the payment itself.
        const known = { ...charge, checkoutId: charge.checkoutId || target?.payment?.checkoutId || charge.paymentId };
        if (event === 'checkout.refunded') { handled = refundCharge(state, known, scope); return; }
        if (event === 'checkout.disputed') { handled = disputeCharge(state, known, scope); return; }
        const payment = target?.payment?.checkoutId === known.checkoutId ? target.payment : null;
        // The money of a card payment arriving a month after it was confirmed.
        if (name === 'PAYMENT_RECEIVED' && payment?.status === 'PAID') { handled = true; return; }
        // Confirmed again after a dispute is how Asaas says that the dispute was won.
        if (payment?.status === 'DISPUTED') { handled = disputeCharge(state, known, scope); return; }
        invoice = settleCharge(state, known, scope);
      });
      if (invoice && onInvoicePaid) await onInvoicePaid(scope, structuredClone(invoice)).catch(() => {});
      return handled || Boolean(invoice);
    }

    if (scope !== AGENCY_SCOPE && !(await listWorkspaces(agencyId)).some(w => w.id === scope)) return json({ ok: true, handled: false, event: name, reason: 'Subconta não encontrada.' });
    const apiKey = keyOf(row, agencyId, scope);
    let handled = false;
    for (const step of await translate(apiKey, body, devMode)) {
      const done = await (scope === AGENCY_SCOPE ? ofAgency(step) : ofWorkspace(step));
      if (done && step.cancel) await removeSubscription(apiKey, step.cancel);
      handled ||= done;
    }
    if (deliveryId) await changeRow(agencyId, current => { current.seen = [...current.seen, deliveryId].slice(-300); });
    return json({ ok: true, handled, event: name });
  }

  return {
    status: async (agencyId, scope, publicOrigin) => view(await loadRow(agencyId), agencyId, scope, publicOrigin),
    connected: async (agencyId, scope) => Boolean(connOf(await loadRow(agencyId), scope)),
    connect, disconnect, refreshWebhook, createCheckout, chargeInvoice, subscribe, subscribeWorkspace, cancelSubscription, expireUnpaid, handleWebhook,
    subscribeAgency, readAgencySubscription, cancelAgencySubscription, changeAgencyPlan,
    AGENCY_SCOPE
  };
}
