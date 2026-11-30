import test from 'node:test';
import assert from 'node:assert/strict';
import { TRIAL_DAYS, agencyAccess, confirmPhone, effectivePlan, hydrateBilling, legacyTrial, planFit, publicBilling, startTrial, usageOf } from '../agency-billing-model.mjs';
import { AGENCY_ID, blankAgency, hydrateAgency } from '../agency-model.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const base = hydrateBilling({}, { root: false });
const pick = ({ canUse, gate }) => ({ canUse, gate });

test('Agência nova nasce sem celular confirmado; a raiz é isenta', () => {
  assert.equal(TRIAL_DAYS, 15);
  const fresh = hydrateBilling({ plan: 'Starter', wallet: [{ id: 'w' }] }, { root: false });
  assert.equal(fresh.status, 'Unverified');
  assert.equal(fresh.plan, 'Starter');
  assert.deepEqual(fresh.wallet, [{ id: 'w' }]);
  assert.deepEqual([fresh.trialEndsAt, fresh.extended, fresh.subscription, fresh.failures, fresh.phone, fresh.referredBy, fresh.verify], ['', false, null, [], '', null, null]);
  assert.equal(hydrateBilling({ status: 'Trial' }, { root: true }).status, 'Exempt');
  assert.equal(hydrateBilling({ status: 'Active' }, { root: false }).status, 'Active');
});

test('Confirmar começa 15 dias de teste', () => {
  const b = hydrateBilling({}, { root: false });
  startTrial(b, new Date('2026-12-01T12:00:00Z'));
  assert.deepEqual([b.status, b.trialEndsAt], ['Trial', '2026-12-16T12:00:00.000Z']);
  assert.equal(agencyAccess(b, new Date('2026-12-13T12:00:00Z')).daysLeft, 3);
  assert.equal(agencyAccess(b, new Date('2026-12-13T12:00:00Z')).canUse, true);
});

test('Sem celular ou bloqueada não usa; teste vencido ainda usa até a varredura', () => {
  assert.deepEqual(pick(agencyAccess(hydrateBilling({}, { root: false }), now)), { canUse: false, gate: 'PHONE_REQUIRED' });
  assert.deepEqual(pick(agencyAccess({ ...base, status: 'Blocked' }, now)), { canUse: false, gate: 'AGENCY_BLOCKED' });
  const expired = agencyAccess({ ...base, status: 'Trial', trialEndsAt: '2026-01-01T00:00:00.000Z' }, now);
  assert.equal(expired.canUse, true);
  assert.equal(expired.daysLeft, 0);
  assert.deepEqual(pick(agencyAccess({ ...base, status: 'Exempt' }, now)), { canUse: true, gate: '' });
  assert.equal(agencyAccess({ ...base, status: 'Active', plan: 'Agency Pro' }, now).plan, 'Agency Pro');
});

test('A agência raiz carregada pelo id fica isenta; as outras esperam o celular', () => {
  assert.equal(hydrateAgency(blankAgency(), AGENCY_ID).billing.status, 'Exempt');
  assert.equal(hydrateAgency(blankAgency(), 'agency-123').billing.status, 'Unverified');
  const old = blankAgency(); old.billing = { plan: 'Unlimited', wallet: [], autoRecharge: { enabled: false, threshold: 10, amount: 25 } };
  assert.equal(hydrateAgency(old, 'agency-123').billing.plan, 'Unlimited');
});

test('Confirmar o celular leva a PlanRequired e não mexe nos outros estados', () => {
  const b = hydrateBilling({}, { root: false });
  confirmPhone(b, now);
  assert.equal(b.status, 'PlanRequired');
  const t = hydrateBilling({ status: 'Trial', trialEndsAt: 'x' }, { root: false });
  confirmPhone(t, now);
  assert.deepEqual([t.status, t.trialEndsAt], ['Trial', 'x']);
});

test('PlanRequired não usa; Courtesy usa', () => {
  assert.deepEqual(pick(agencyAccess({ ...base, status: 'PlanRequired' }, now)), { canUse: false, gate: 'PLAN_REQUIRED' });
  assert.deepEqual(pick(agencyAccess({ ...base, status: 'Courtesy' }, now)), { canUse: true, gate: '' });
});

test('Plano efetivo: raiz sem limite, teste antigo como Agency Pro, demais pelo plano', () => {
  assert.equal(effectivePlan({ ...base, status: 'Exempt' }), null);
  assert.equal(effectivePlan({ status: 'Trial', subscription: null, plan: 'Starter' }), 'Agency Pro');
  assert.equal(effectivePlan({ status: 'Trial', subscription: { trial: true }, plan: 'Starter' }), 'Starter');
  assert.equal(effectivePlan({ status: 'Active', subscription: { id: 's' }, plan: 'Unlimited' }), 'Unlimited');
  assert.equal(legacyTrial({ status: 'Trial', subscription: null }), true);
  assert.equal(legacyTrial({ status: 'Trial', subscription: { trial: true } }), false);
  assert.equal(legacyTrial({ status: 'Active', subscription: null }), false);
  assert.equal(agencyAccess({ status: 'Trial', subscription: null, plan: 'Starter' }, now).plan, 'Agency Pro');
});

test('Cabe no plano: lista o que impede', () => {
  const use = { subaccounts: 5, saas: true, rebilling: false, desktop: false };
  assert.deepEqual(planFit('Starter', use), ['subaccounts:2', 'saas']);
  assert.deepEqual(planFit('Unlimited', { ...use, rebilling: true, desktop: true }), ['saas']);
  assert.deepEqual(planFit('Agency Pro', { subaccounts: 99, saas: true, rebilling: true, desktop: true }), []);
  assert.deepEqual(planFit('Starter', { subaccounts: 3, saas: false, rebilling: true, desktop: true }), ['rebilling', 'desktop']);
});

test('hydrateBilling aceita os novos estados e os campos novos', () => {
  assert.equal(hydrateBilling({ status: 'PlanRequired' }, { root: false }).status, 'PlanRequired');
  assert.equal(hydrateBilling({ status: 'Courtesy' }, { root: false }).status, 'Courtesy');
  assert.equal(hydrateBilling({ status: 'Courtesy' }, { root: true }).status, 'Exempt');
  const b = hydrateBilling({}, { root: false });
  assert.deepEqual([b.cancelAt, b.everPaid, b.previous, b.courtesy, b.warned], ['', false, [], null, {}]);
});

test('Uso da agência: subcontas ativas, SaaS, repasse e app desktop', () => {
  const agency = { accounts: { a: { status: 'Active' }, b: {}, c: { status: 'Paused' }, d: { status: 'Closed' }, e: { status: 'Active', trash: '2026-01-01' } },
    saas: { enabled: true, rebill: { a: ['sms'] } }, subFeatures: { x: { on: {}, rebill: [] } }, desktopApp: { status: 'draft' } };
  assert.deepEqual(usageOf(agency), { subaccounts: 2, saas: true, rebilling: true, desktop: false });
  assert.deepEqual(usageOf({ accounts: { a: {} }, saas: { enabled: false, rebill: {} }, subFeatures: { x: { rebill: ['a'] } }, desktopApp: { status: 'published' } }), { subaccounts: 1, saas: false, rebilling: true, desktop: true });
  assert.deepEqual(usageOf({}), { subaccounts: 0, saas: false, rebilling: false, desktop: false });
});

test('A cobrança pública traz plano efetivo, datas, cortesia e o que cabe', () => {
  const b = hydrateBilling({ status: 'Courtesy', plan: 'Starter', courtesy: { plan: 'Unlimited', reason: 'parceiro' }, everPaid: true, cancelAt: '2027-02-01', blockedReason: 'x', subscription: { status: 'ACTIVE', nextChargeAt: '2027-01-01' } }, { root: false });
  const v = publicBilling(b, now, { usage: { subaccounts: 5, saas: false, rebilling: false, desktop: false } });
  assert.deepEqual([v.effectivePlan, v.cancelAt, v.nextChargeAt, v.blockedReason, v.everPaid, v.courtesy], ['Starter', '2027-02-01', '2027-01-01', 'x', true, { plan: 'Unlimited', reason: 'parceiro' }]);
  assert.deepEqual(v.fit, { Starter: ['subaccounts:2'], Unlimited: [], 'Agency Pro': [] });
  assert.equal('fit' in publicBilling(b, now), false);
});
