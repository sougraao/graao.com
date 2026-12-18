// Estado da agência perante o graao: celular confirmado, teste, plano pago, bloqueio.
// Puro: o servidor decide quando gravar; aqui só as regras.
export const TRIAL_DAYS = 15;
import { planCounted, planFeatureText, planLimits, planName, planNeeds } from './ui/agency-data.js';
const DAY = 86400000;
// Quanto tempo o graao espera o plano atrasado antes de cancelar a assinatura: o Asaas, sozinho, nunca desiste.
export const PAST_DUE_DAYS = 24;
const STATUSES = ['Unverified', 'PlanRequired', 'Trial', 'Active', 'PastDue', 'Courtesy', 'Blocked', 'Exempt'];

/** Preenche os campos da cobrança sem mexer em plano, carteira e recarga. */
export function hydrateBilling(billing, { root = false } = {}) {
  const b = billing || {};
  b.status = root ? 'Exempt' : STATUSES.includes(b.status) ? b.status : 'Unverified';
  b.trialEndsAt ??= '';
  b.extended ??= false;
  b.subscription ??= null;
  b.failures ??= [];
  b.phone ??= '';
  b.phoneVerifiedAt ??= '';
  b.referredBy ??= null;
  b.blockedAt ??= '';
  b.blockedReason ??= '';
  b.verify ??= null;
  b.cancelAt ??= '';
  b.everPaid ??= false;
  b.previous ??= [];
  b.courtesy ??= null;
  b.warned ??= {};
  // O Unlimited virou Growth (09/12/2026): o nome antigo gravado passa a ler como o novo.
  const rename = item => { if (item?.plan && planName(item.plan) && item.plan !== planName(item.plan)) item.plan = planName(item.plan); };
  for (const item of [b, b.subscription, b.courtesy, ...b.previous]) rename(item);
  return b;
}

export function startTrial(billing, now) {
  billing.status = 'Trial';
  billing.trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY).toISOString();
}

/** Celular confirmado: quem esperava o celular passa a esperar o plano. Os outros estados ficam como estão. */
export function confirmPhone(billing, now) {
  if (billing.status === 'Unverified') billing.status = 'PlanRequired';
}

/** Teste antigo (de antes dos planos): sem assinatura, ou com o checkout aberto e nada pago; ainda com tudo liberado. */
export const legacyTrial = billing => billing?.status === 'Trial' && (!billing.subscription || billing.subscription.status === 'Pending');

/** Plano que vale para os limites: null = sem limite (raiz). */
export function effectivePlan(billing) {
  if (billing?.status === 'Exempt') return null;
  if (legacyTrial(billing)) return 'Agency Pro';
  return billing?.plan || '';
}

const GATES = { Unverified: 'PHONE_REQUIRED', PlanRequired: 'PLAN_REQUIRED', Blocked: 'AGENCY_BLOCKED' };

export function agencyAccess(billing, now) {
  const status = billing?.status || 'Unverified';
  const gate = GATES[status] || '';
  const end = status === 'Trial' && billing.trialEndsAt ? Date.parse(billing.trialEndsAt) : NaN;
  const daysLeft = Number.isFinite(end) ? Math.max(0, Math.ceil((end - now.getTime()) / DAY)) : null;
  return { status, canUse: !gate, daysLeft, gate, plan: effectivePlan(billing) ?? billing?.plan ?? '' };
}

/** O que o uso atual da agência tem que o plano não libera; vazio quando cabe. */
export function planFit(plan, usage) {
  const limit = planLimits[plan];
  if (!limit) return [];
  const out = [];
  for (const key of ['subaccounts', 'users']) if (usage[key] > limit[key]) out.push(`${key}:${usage[key] - limit[key]}`);
  for (const key of ['saas', 'rebilling', 'desktop', 'mobile']) if (usage[key] && !limit[key]) out.push(key);
  return out;
}

/**
 * Uso da agência: subcontas ativas (fora da lixeira), usuários com login (o dono e a equipe da agência e dos clientes),
 * SaaS, repasse de carteira e apps com a marca publicados.
 */
export function usageOf(agency) {
  const metas = Object.values(agency?.accounts || {});
  const subaccounts = metas.filter(m => (m?.status || 'Active') === 'Active' && !m?.trash).length;
  const rebilling = Object.values(agency?.saas?.rebill || {}).some(list => list?.length)
    || Object.values(agency?.subFeatures || {}).some(f => f?.rebill?.length);
  return { subaccounts, users: 1 + (agency?.users || []).length, saas: Boolean(agency?.saas?.enabled), rebilling,
    desktop: agency?.desktopApp?.status === 'published', mobile: agency?.mobileApp?.status === 'published' };
}

// ---- Limites do plano (desenho, seção 5.4) --------------------------------------------------
// A regra de qual plano libera é planNeeds (ui/agency-data.js), a mesma que a tela usa para os selos.

/**
 * Recusa com 403 PLAN_LIMIT quando o plano da agência não deixa ligar ou criar `feature`. `needs` é o menor plano que deixa
 * (ou 'Enterprise', o sob medida). A raiz (plano efetivo null) nunca trava; plano vazio ou desconhecido vale Starter.
 * @param {object} billing
 * @param {'subaccount'|'user'|'desktop'|'mobile'|'rebilling'|'saas'|'apiCreate'|''} feature
 * @param {{ usage?: object }} [options]
 */
export function requirePlan(billing, feature, { usage } = {}) {
  const current = effectivePlan(billing);
  const needs = planNeeds(current, feature, usage);
  if (!needs) return;
  const plan = planLimits[current] ? current : 'Starter';
  const [key, noun] = planCounted[feature] || [];
  const next = needs === 'Enterprise' ? 'Fale com a gente para um plano sob medida.' : `Mude para o ${needs}${key ? ` para ter até ${planLimits[needs][key]}` : ''}.`;
  const message = key ? `O plano ${plan} permite até ${planLimits[plan][key]} ${noun}. ${next}` : `${planFeatureText[feature]} não está no plano ${plan}. ${next}`;
  throw Object.assign(new Error(message), { status: 403, code: 'PLAN_LIMIT', feature, needs });
}

const on = value => value === true || value === 'on' || value === 'true';
/**
 * O que um comando da agência liga ou cria, para `requirePlan`; '' quando não liga nada (inclusive desligar).
 * @param {object} agency  o documento da agência, antes do comando
 * @param {{ type?: string, key?: string, id?: string, data?: object }} command
 */
export function planCommand(agency, command) {
  const { type = '', key = '', id = '', data = {} } = command || {};
  const d = data && typeof data === 'object' ? data : {};
  const meta = agency?.accounts?.[id];
  const active = meta => (meta?.status || 'Active') === 'Active' && !meta?.trash;
  switch (type) {
    case 'desktop-app': case 'desktop-app-publish': return 'desktop';
    case 'mobile-app': case 'mobile-app-icon': case 'mobile-app-publish': return 'mobile';
    case 'saas-rebilling': return 'rebilling';
    case 'rebill-account': return Array.isArray(d.products) && d.products.length ? 'rebilling' : '';
    case 'sub-feature': return d.field === 'rebill' && on(d.value) ? 'rebilling' : '';
    case 'saas-mode': case 'saas-suspension': case 'saas-account': return on(d.enabled) ? 'saas' : '';
    case 'account-reactivate': return meta && !active(meta) ? 'subaccount' : '';
    case 'account-meta': return meta && d.status === 'Active' && !active(meta) ? 'subaccount' : '';
    case 'account-restore': return meta?.trash && (meta.trash.status || 'Active') === 'Active' ? 'subaccount' : '';
    case 'save': return key === 'users' && !(agency?.users || []).some(user => user.id === id) ? 'user' : '';
    default: return '';
  }
}

/**
 * Chamadas de API e MCP por minuto, por agência, nesta instância do servidor. `wait(agencyId, perMinute, now)` conta a
 * chamada e devolve 0 quando ela pode seguir, ou os segundos até a janela do minuto liberar. perMinute vazio = sem limite.
 */
export function apiLimiter() {
  const windows = new Map();
  return (agencyId, perMinute, now = Date.now()) => {
    if (!perMinute) return 0;
    const hit = windows.get(agencyId);
    if (!hit || hit.reset <= now) {
      if (windows.size > 5000) windows.clear();
      windows.set(agencyId, { count: 1, reset: now + 60000 });
      return 0;
    }
    return ++hit.count <= perMinute ? 0 : Math.max(1, Math.ceil((hit.reset - now) / 1000));
  };
}

/** Chamadas por minuto do plano da agência; null na raiz. */
export function apiPerMinute(billing) {
  const plan = effectivePlan(billing);
  if (plan === null) return null;
  return (planLimits[plan] || planLimits.Starter).apiPerMinute;
}

/** A fatura do Asaas que falta pagar, para quem quer pagar com outro cartão; '' quando o plano está em dia. */
export const payUrlOf = billing => billing?.status === 'PastDue' || (billing?.status === 'Blocked' && billing.blockedReason === 'payment_failed' && billing.subscription?.status !== 'Cancelled')
  ? billing.subscription?.payUrl || '' : '';

/**
 * O que a tela da agência pode ver da própria cobrança (sem hash do código, sem celular inteiro).
 * @param {object} billing
 * @param {Date|number} now
 * @param {{ usage?: object }} [options]
 */
export function publicBilling(billing, now, { usage } = {}) {
  const { status, daysLeft, plan } = agencyAccess(billing, now);
  const sub = billing?.subscription;
  const phone = String(billing?.phone || '');
  const view = {
    status, trialEndsAt: billing?.trialEndsAt || '', extended: Boolean(billing?.extended), daysLeft, plan,
    phone: phone ? `•••• ${phone.slice(-4)}` : '',
    subscription: sub ? { status: sub.status || '', planId: sub.planId || '', nextChargeAt: sub.nextChargeAt || '', cancelAt: sub.cancelAt || '' } : null,
    effectivePlan: effectivePlan(billing), cancelAt: billing?.cancelAt || '', nextChargeAt: sub?.nextChargeAt || '',
    blockedReason: billing?.blockedReason || '', everPaid: Boolean(billing?.everPaid), payUrl: payUrlOf(billing),
    courtesy: billing?.courtesy ? { plan: billing.courtesy.plan || '', reason: billing.courtesy.reason || '' } : null
  };
  if (usage) view.fit = Object.fromEntries(Object.keys(planLimits).map(name => [name, planFit(name, usage)]));
  return view;
}

// ---- Avisos do Asaas -------------------------------------------------------------------
const whole = value => Number.isInteger(value) ? value : null;
const METHODS = { CARD: 'Card', PIX: 'Pix' };
const iso = (value, fallback = '') => Number.isFinite(Date.parse(value || '')) ? new Date(value).toISOString() : fallback;

/** Bloqueia a agência: o acesso acaba na hora. */
function block(billing, reason, now) {
  billing.status = 'Blocked';
  billing.blockedAt = now.toISOString();
  billing.blockedReason = reason;
  if (billing.subscription) billing.subscription.status = 'Cancelled';
  return { effect: 'blocked' };
}

/** Guarda o pagamento na cobrança da agência; false quando o id já estava lá. O de teste (devMode) fica marcado. */
export function recordPayment(billing, payment, now) {
  const list = billing.payments ||= [];
  if (payment.id && list.some(item => item.id === payment.id)) return false;
  list.push({ id: payment.id, at: now.toISOString(), amount: payment.cents / 100, cents: payment.cents, refunded: false,
    ...(payment.receiptUrl && { receiptUrl: payment.receiptUrl }), ...(payment.test && { test: true }) });
  billing.payments = list.slice(-100);
  return true;
}

/** O pagamento de um aviso `completed` com valor; null nos outros (teste, falha, cancelamento). */
export function planPaymentOf(event, data) {
  const name = String(event || '').replace(/^subscription\./, '');
  const cents = whole(data?.payment?.paidAmount) ?? whole(data?.payment?.amount) ?? 0;
  if (name !== 'completed' || !(cents > 0)) return null;
  return { id: String(data?.payment?.id || ''), cents, feeCents: whole(data?.checkout?.platformFee) ?? whole(data?.payment?.platformFee),
    method: METHODS[data?.subscription?.method] || '', receiptUrl: String(data?.payment?.receiptUrl || '') };
}

/** Começa o teste com cartão: a data do gateway, ou os dias da assinatura (teste antigo assinando com os dias que faltam). */
function startCardTrial(billing, sub, endsAt, now) {
  const days = Number.isInteger(sub.trialDays) && sub.trialDays > 0 ? sub.trialDays : TRIAL_DAYS;
  billing.status = 'Trial';
  billing.trialEndsAt = iso(endsAt, new Date(now.getTime() + days * DAY).toISOString());
  billing.blockedAt = '';
  billing.blockedReason = '';
  sub.status = 'Trial';
}

/**
 * Aplica um aviso do Asaas à cobrança da agência (muda `billing` no lugar).
 * A ordem de chegada não é garantida: o que já terminou não volta, e o teste não desfaz o pago.
 */
export function platformEvent(billing, event, data, now, { test = false } = {}) {
  const name = String(event || '').replace(/^subscription\./, '');
  let sub = billing.subscription;
  const ids = [data?.checkout?.id, data?.subscription?.id].filter(Boolean);
  const same = item => Boolean(item) && ids.some(id => id === item.checkoutId || id === item.subscriptionId);
  if (billing.status === 'Exempt') return { effect: 'ignored' };
  if (!same(sub)) {
    const old = (billing.previous || []).find(same);
    const starts = ['trial_started', 'completed'].includes(name);
    const alive = sub && !['Cancelled', 'Pending'].includes(sub.status) && ['Trial', 'Active', 'PastDue'].includes(billing.status);
    if (old && starts && !alive && old.status !== 'Cancelled' && (!sub || sub.status === 'Pending') && billing.status !== 'Courtesy' && data?.subscription?.status !== 'CANCELLED') {
      // O link antigo foi pago primeiro, com a assinatura nova ainda pendente: o antigo passa a ser o atual.
      billing.previous = [...(billing.previous || []).filter(item => item !== old), ...(sub ? [sub] : [])].slice(-12);
      billing.subscription = sub = old;
      if (old.plan) billing.plan = old.plan;
    } else if (old && starts && alive) {
      return { effect: 'duplicate', cancelSubscriptionId: old.subscriptionId || data?.subscription?.id || '' };
    } else return { effect: 'ignored' };
  }
  const gateway = data?.subscription || {};
  const paymentId = String(data?.payment?.id || '');
  if (name !== 'cancelled') {
    // O cartão avisa duas vezes: na confirmação e, um mês depois, quando o dinheiro cai. O segundo aviso não diz nada novo.
    if (paymentId && (billing.payments || []).some(item => item.id === paymentId)) return { effect: '' };
    // Cartão recusado ainda na página do Asaas: não há assinatura, e a agência pode tentar de novo pelo mesmo link.
    if (name === 'payment_failed' && sub.status === 'Pending') return { effect: '' };
  }
  if (gateway.id) sub.subscriptionId = gateway.id;
  billing.history = [...(billing.history || []), { at: now.toISOString(), event: `subscription.${name}`, detail: String(gateway.cancelledDueTo || '').slice(0, 200) }].slice(-100);
  if (name === 'cancelled') return cancelled(billing, sub, gateway, now);
  const payment = planPaymentOf(name, data);
  if (payment && test) payment.test = true;
  const paid = Boolean(payment);

  if (gateway.status === 'CANCELLED' && sub.status !== 'Cancelled') {
    // O fim chegou antes do aviso `cancelled`: o dinheiro conta e a decisão é a mesma do aviso de cancelamento.
    const fresh = paid && recordPayment(billing, payment, now);
    if (fresh) billing.everPaid = true;
    const before = billing.status;
    const out = cancelled(billing, sub, gateway, now);
    sub.status = 'Cancelled';
    if (before === 'PlanRequired' && billing.status === 'Blocked') Object.assign(billing, { status: before, blockedAt: '' });
    return fresh ? { ...out, payment } : out;
  }
  if (sub.status === 'Cancelled') {
    // Já cancelada: não reativa, mas o dinheiro que entrou conta.
    if (paid && recordPayment(billing, payment, now)) { billing.everPaid = true; return { effect: 'ignored', payment }; }
    return { effect: 'ignored' };
  }
  if (paid) {
    const fresh = recordPayment(billing, payment, now);
    billing.status = 'Active';
    billing.everPaid = true;
    billing.failures = [];
    billing.blockedAt = '';
    billing.blockedReason = '';
    sub.status = 'Active';
    delete sub.payUrl;
    if (gateway.nextChargeAt) sub.nextChargeAt = iso(gateway.nextChargeAt, sub.nextChargeAt || '');
    return fresh ? { effect: 'active', payment } : { effect: 'active' };
  }
  // Teste: o aviso próprio ou uma cobrança de valor zero numa assinatura em teste.
  if (name === 'trial_started' || (name === 'completed' && sub.trial)) {
    if (billing.everPaid || billing.status === 'Active') return { effect: '' };
    billing.status = 'Trial';
    startCardTrial(billing, sub, gateway.trialEndsAt || gateway.nextChargeAt, now);
    return { effect: 'trial' };
  }
  if (name === 'payment_failed') {
    if (data?.payment?.invoiceUrl) sub.payUrl = String(data.payment.invoiceUrl);
    if (billing.status === 'Blocked') return { effect: 'ignored' };
    if (!billing.everPaid) {
      // A primeira cobrança recusada fecha a agência, mas a fatura segue aberta no Asaas: a assinatura continua viva.
      const keep = sub.status;
      const out = block(billing, 'payment_failed', now);
      sub.status = keep;
      return out;
    }
    const retry = Math.max(1, Math.round(Number(data?.retryNumber) || billing.failures.length + 1));
    billing.status = 'PastDue';
    const out = { effect: 'past_due' };
    if (!billing.failures.some(item => item.retryNumber === retry)) {
      billing.failures = [...billing.failures, { at: now.toISOString(), retryNumber: retry }].slice(-40);
      out.notify = retry;
    }
    return out;
  }
  return { effect: 'ignored' };
}

function cancelled(billing, sub, gateway, now) {
  if (billing.status === 'Blocked') return { effect: 'ignored' };
  const reason = String(gateway.cancelledDueTo || '');
  if (reason === 'max_payment_retries_exceeded') return block(billing, 'payment_failed', now);
  if (reason === 'dispute_opened') return block(billing, 'dispute', now);
  if (/reembolso/i.test(reason) || (billing.payments || []).at(-1)?.refunded) return block(billing, 'cancelled', now);
  if (billing.cancelAt && Date.parse(billing.cancelAt) <= now.getTime()) return block(billing, 'cancelled', now);
  if (sub.status === 'Cancelled') return { effect: 'ignored' };
  const end = billing.status === 'Trial' && billing.trialEndsAt ? billing.trialEndsAt : sub.nextChargeAt || new Date(now.getTime() + 30 * DAY).toISOString();
  if (Date.parse(end) <= now.getTime()) return block(billing, 'cancelled', now);
  billing.cancelAt = end;
  sub.status = 'Cancelled';
  return { effect: 'scheduled_end' };
}

/** Reembolso ou disputa de um pagamento do plano; marca `refunded` uma vez só (mesma regra do planReversal). */
export function platformRefund(billing, charge, event) {
  const none = { kind: '', paymentId: '', cents: 0 };
  const payment = (billing.payments || []).find(item => item.id && item.id === charge.paymentId && (charge.devMode || !item.test));
  if (!payment) return none;
  const back = event === 'checkout.refunded', opened = charge.status === 'UNDER_DISPUTE';
  if (back && payment.refunded) return none;
  // O Asaas também avisa a disputa perdida como estorno.
  const kind = back ? payment.disputed ? 'dispute_lost' : 'refund' : opened ? 'dispute_opened' : 'dispute_won';
  if (back) payment.refunded = true;
  else payment.disputed = opened;
  return { kind, paymentId: payment.id, cents: payment.cents ?? Math.round(payment.amount * 100) };
}

/**
 * Bloqueio decidido pelo graao (varredura, fim da cortesia, cancelamento agendado). Apaga o cancelamento agendado.
 * Um link que nunca foi pago continua valendo: pagar depois ainda libera a agência.
 */
export function blockAgency(billing, reason, now) {
  const sub = billing.subscription;
  const keep = sub?.status === 'Pending';
  block(billing, reason, now);
  if (keep) sub.status = 'Pending';
  billing.cancelAt = '';
  return { effect: 'blocked' };
}

/**
 * Aplica o que o Asaas diz da assinatura atual quando o aviso não chegou (volta do cartão, varredura, botão Reler).
 * `read`: { status: 'PENDING'|'TRIAL'|'ACTIVE'|'UNPAID'|'CANCELLED', subscriptionId, nextChargeAt, trialEndsAt }.
 * ACTIVE quer dizer que há pagamento confirmado; UNPAID não muda nada aqui, porque quem decide é o aviso de atraso.
 * Não lança pagamento: o dinheiro entra no livro só pelo aviso, que traz o id do pagamento.
 */
export function applyGatewayRead(billing, read, now) {
  const sub = billing?.subscription;
  if (!sub || ['Exempt', 'Courtesy'].includes(billing.status)) return { effect: 'ignored' };
  const status = String(read?.status || '').toUpperCase();
  const own = () => { if (read.subscriptionId) sub.subscriptionId = read.subscriptionId; };
  if (status === 'TRIAL') {
    if (billing.everPaid || billing.status === 'Active' || sub.status === 'Cancelled') return { effect: '' };
    own();
    startCardTrial(billing, sub, read.trialEndsAt || read.nextChargeAt, now);
    return { effect: 'trial' };
  }
  if (status === 'ACTIVE') {
    if (sub.status === 'Cancelled' || billing.status === 'Active') return { effect: '' };
    own();
    Object.assign(billing, { status: 'Active', everPaid: true, failures: [], blockedAt: '', blockedReason: '' });
    sub.status = 'Active';
    if (read.nextChargeAt) sub.nextChargeAt = iso(read.nextChargeAt, sub.nextChargeAt || '');
    return { effect: 'active' };
  }
  if (status === 'CANCELLED') {
    if (billing.status === 'PlanRequired') { sub.status = 'Cancelled'; return { effect: '' }; }
    own();
    return cancelled(billing, sub, {}, now);
  }
  return { effect: '' };
}

/** Primeira varredura: teste antigo com menos de 7 dias (ou sem data) ganha 7 dias a partir de agora. Devolve se mexeu. */
export function legacyFloor(billing, now) {
  if (!legacyTrial(billing)) return false;
  const floor = now.getTime() + 7 * DAY;
  const end = Date.parse(billing.trialEndsAt);
  if (Number.isFinite(end) && end >= floor) return false;
  billing.trialEndsAt = new Date(floor).toISOString();
  return true;
}

const NO_SWEEP = ['Courtesy', 'Exempt', 'Blocked', 'PlanRequired', 'Unverified'];

/** O que a varredura horária deve fazer com a agência; não altera a cobrança. */
export function sweepDue(billing, now) {
  const t = now.getTime();
  const late = billing.status === 'PastDue' ? billing.failures?.[0]?.at
    : billing.status === 'Blocked' && billing.blockedReason === 'payment_failed' && billing.subscription?.subscriptionId && billing.subscription.status !== 'Cancelled' ? billing.blockedAt : '';
  if (t - Date.parse(late || '') >= PAST_DUE_DAYS * DAY) return { action: 'give_up' };
  if (NO_SWEEP.includes(billing.status)) return { action: '' };
  const cancelAt = Date.parse(billing.cancelAt);
  if (Number.isFinite(cancelAt) && cancelAt <= t) return { action: 'cancel_now' };
  if (billing.status !== 'Trial') return { action: '' };
  const end = Date.parse(billing.trialEndsAt);
  if (!Number.isFinite(end)) return { action: '' };
  if (legacyTrial(billing)) {
    if (end <= t) return { action: billing.subscription ? 'check_gateway' : 'block_trial' };
  } else if (end + DAY <= t) return { action: 'check_gateway' };
  const left = end - t;
  const key = 'agency-trial-' + billing.trialEndsAt;
  if (left > 0 && left <= 3 * DAY && billing.warned?.trial !== key && !billing.cancelAt) return { action: 'warn_trial', key };
  return { action: '' };
}
