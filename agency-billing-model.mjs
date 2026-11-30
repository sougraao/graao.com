// Estado da agência perante o graao: celular confirmado, teste, plano pago, bloqueio.
// Puro: o servidor decide quando gravar; aqui só as regras.
export const TRIAL_DAYS = 15;
import { planLimits } from './ui/agency-data.js';
const DAY = 86400000;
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

/** Teste antigo (de antes dos planos): sem assinatura, ainda com tudo liberado. */
export const legacyTrial = billing => billing?.status === 'Trial' && !billing.subscription;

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
  if (usage.subaccounts > limit.subaccounts) out.push(`subaccounts:${usage.subaccounts - limit.subaccounts}`);
  for (const key of ['saas', 'rebilling', 'desktop']) if (usage[key] && !limit[key]) out.push(key);
  return out;
}

/** Uso da agência: subcontas ativas (fora da lixeira), SaaS, repasse de carteira e app desktop publicado. */
export function usageOf(agency) {
  const metas = Object.values(agency?.accounts || {});
  const subaccounts = metas.filter(m => (m?.status || 'Active') === 'Active' && !m?.trash).length;
  const rebilling = Object.values(agency?.saas?.rebill || {}).some(list => list?.length)
    || Object.values(agency?.subFeatures || {}).some(f => f?.rebill?.length);
  return { subaccounts, saas: Boolean(agency?.saas?.enabled), rebilling, desktop: agency?.desktopApp?.status === 'published' };
}

/** O que a tela da agência pode ver da própria cobrança (sem hash do código, sem celular inteiro). */
export function publicBilling(billing, now, { usage } = {}) {
  const { status, daysLeft, plan } = agencyAccess(billing, now);
  const sub = billing?.subscription;
  const phone = String(billing?.phone || '');
  const view = {
    status, trialEndsAt: billing?.trialEndsAt || '', extended: Boolean(billing?.extended), daysLeft, plan,
    phone: phone ? `•••• ${phone.slice(-4)}` : '',
    subscription: sub ? { status: sub.status || '', planId: sub.planId || '', nextChargeAt: sub.nextChargeAt || '', cancelAt: sub.cancelAt || '' } : null,
    effectivePlan: effectivePlan(billing), cancelAt: billing?.cancelAt || '', nextChargeAt: sub?.nextChargeAt || '',
    blockedReason: billing?.blockedReason || '', everPaid: Boolean(billing?.everPaid),
    courtesy: billing?.courtesy ? { plan: billing.courtesy.plan || '', reason: billing.courtesy.reason || '' } : null
  };
  if (usage) view.fit = Object.fromEntries(Object.keys(planLimits).map(name => [name, planFit(name, usage)]));
  return view;
}
