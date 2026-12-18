import test from 'node:test';
import assert from 'node:assert/strict';
import { PAST_DUE_DAYS, TRIAL_DAYS, agencyAccess, applyGatewayRead, blockAgency, confirmPhone, effectivePlan, hydrateBilling, legacyFloor, legacyTrial, planFit, planPaymentOf, platformEvent, platformRefund, payUrlOf, publicBilling, startTrial, sweepDue, usageOf } from '../agency-billing-model.mjs';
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
  // O plano do meio se chamava Unlimited até 09/12/2026: o nome antigo gravado lê como Growth.
  const old = blankAgency(); old.billing = { plan: 'Unlimited', wallet: [], autoRecharge: { enabled: false, threshold: 10, amount: 25 },
    subscription: { plan: 'Unlimited', checkoutId: 'c' }, previous: [{ plan: 'Unlimited', checkoutId: 'p' }] };
  old.referrals = [{ id: 'r', plan: 'Pro' }, { id: 's', plan: 'Unlimited' }];
  const read = hydrateAgency(old, 'agency-123');
  assert.deepEqual([read.billing.plan, read.billing.subscription.plan, read.billing.previous[0].plan], ['Growth', 'Growth', 'Growth']);
  assert.deepEqual(read.referrals.map(r => r.plan), ['Agency Pro', 'Growth']);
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
  assert.equal(effectivePlan({ status: 'Active', subscription: { id: 's' }, plan: 'Growth' }), 'Growth');
  assert.equal(legacyTrial({ status: 'Trial', subscription: null }), true);
  assert.equal(legacyTrial({ status: 'Trial', subscription: { trial: true } }), false);
  assert.equal(legacyTrial({ status: 'Active', subscription: null }), false);
  assert.equal(agencyAccess({ status: 'Trial', subscription: null, plan: 'Starter' }, now).plan, 'Agency Pro');
});

test('Cabe no plano: lista o que impede', () => {
  const use = { subaccounts: 5, saas: true, rebilling: false, desktop: false };
  assert.deepEqual(planFit('Starter', use), ['subaccounts:2', 'saas']);
  assert.deepEqual(planFit('Growth', { ...use, rebilling: true, desktop: true }), ['saas']);
  assert.deepEqual(planFit('Agency Pro', { subaccounts: 50, users: 200, saas: true, rebilling: true, desktop: true, mobile: true }), []);
  // Nada é ilimitado: o Agency Pro também tem teto de subcontas e de usuários, e o Starter não tem os apps com a marca.
  assert.deepEqual(planFit('Agency Pro', { subaccounts: 51, users: 201 }), ['subaccounts:1', 'users:1']);
  assert.deepEqual(planFit('Growth', { subaccounts: 15, users: 51, mobile: true }), ['users:1']);
  assert.deepEqual(planFit('Starter', { subaccounts: 1, users: 10, mobile: true }), ['mobile']);
  assert.deepEqual(planFit('Starter', { subaccounts: 3, saas: false, rebilling: true, desktop: true }), ['rebilling', 'desktop']);
});

test('hydrateBilling aceita os novos estados e os campos novos', () => {
  assert.equal(hydrateBilling({ status: 'PlanRequired' }, { root: false }).status, 'PlanRequired');
  assert.equal(hydrateBilling({ status: 'Courtesy' }, { root: false }).status, 'Courtesy');
  assert.equal(hydrateBilling({ status: 'Courtesy' }, { root: true }).status, 'Exempt');
  const b = hydrateBilling({}, { root: false });
  assert.deepEqual([b.cancelAt, b.everPaid, b.previous, b.courtesy, b.warned], ['', false, [], null, {}]);
});

test('Uso da agência: subcontas ativas, usuários, SaaS, repasse e apps com a marca', () => {
  const agency = { accounts: { a: { status: 'Active' }, b: {}, c: { status: 'Paused' }, d: { status: 'Closed' }, e: { status: 'Active', trash: '2026-01-01' } },
    saas: { enabled: true, rebill: { a: ['sms'] } }, subFeatures: { x: { on: {}, rebill: [] } }, desktopApp: { status: 'draft' }, users: [{ id: 'u1' }, { id: 'u2' }] };
  assert.deepEqual(usageOf(agency), { subaccounts: 2, users: 3, saas: true, rebilling: true, desktop: false, mobile: false });
  assert.deepEqual(usageOf({ accounts: { a: {} }, saas: { enabled: false, rebill: {} }, subFeatures: { x: { rebill: ['a'] } }, desktopApp: { status: 'published' }, mobileApp: { status: 'published' } }), { subaccounts: 1, users: 1, saas: false, rebilling: true, desktop: true, mobile: true });
  assert.deepEqual(usageOf({}), { subaccounts: 0, users: 1, saas: false, rebilling: false, desktop: false, mobile: false });
});

test('A cobrança pública traz plano efetivo, datas, cortesia e o que cabe', () => {
  const b = hydrateBilling({ status: 'Courtesy', plan: 'Starter', courtesy: { plan: 'Growth', reason: 'parceiro' }, everPaid: true, cancelAt: '2027-02-01', blockedReason: 'x', subscription: { status: 'ACTIVE', nextChargeAt: '2027-01-01' } }, { root: false });
  const v = publicBilling(b, now, { usage: { subaccounts: 5, saas: false, rebilling: false, desktop: false } });
  assert.deepEqual([v.effectivePlan, v.cancelAt, v.nextChargeAt, v.blockedReason, v.everPaid, v.courtesy], ['Starter', '2027-02-01', '2027-01-01', 'x', true, { plan: 'Growth', reason: 'parceiro' }]);
  assert.deepEqual(v.fit, { Starter: ['subaccounts:2'], Growth: [], 'Agency Pro': [] });
  assert.equal('fit' in publicBilling(b, now), false);
});

// ---- Avisos do Asaas ----
const DAYMS = 86400000;
const sub = (extra = {}) => ({ provider: 'asaas', checkoutId: 'bill_1', url: '', plan: 'Starter', amount: 9700, trial: true, status: 'Pending', subscriptionId: '', createdAt: '2026-12-01', ...extra });
const mk = (status = 'PlanRequired', { sub: subExtra, ...rest } = {}) => hydrateBilling({ status, subscription: sub(subExtra), ...rest }, { root: false });
const payload = ({ amount = 9700, status = 'ACTIVE', pay = 'pay_1', ...extra } = {}) => ({
  subscription: { id: 'subs_1', method: 'CARD', status, ...extra.subscription },
  checkout: { id: 'bill_1', platformFee: 80, ...extra.checkout },
  payment: { id: pay, amount, paidAmount: amount || null, receiptUrl: 'https://r/1', ...extra.payment },
  ...(extra.retryNumber ? { retryNumber: extra.retryNumber } : {})
});

test('trial_started: Trial, 15 dias a partir de agora, guarda o id da assinatura', () => {
  const b = mk();
  assert.deepEqual(platformEvent(b, 'subscription.trial_started', payload({ amount: 0 }), now), { effect: 'trial' });
  assert.deepEqual([b.status, b.trialEndsAt, b.subscription.subscriptionId, b.subscription.status], ['Trial', new Date(now.getTime() + 15 * DAYMS).toISOString(), 'subs_1', 'Trial']);
});

test('trial_started usa a data da próxima cobrança quando o aviso traz', () => {
  const b = mk();
  platformEvent(b, 'trial_started', payload({ amount: 0, subscription: { nextChargeAt: '2026-12-20T00:00:00.000Z' } }), now);
  assert.equal(b.trialEndsAt, '2026-12-20T00:00:00.000Z');
});

test('completed de valor zero em assinatura de teste vale como trial_started', () => {
  const b = mk();
  assert.equal(platformEvent(b, 'completed', payload({ amount: 0 }), now).effect, 'trial');
  assert.deepEqual([b.status, b.everPaid], ['Trial', false]);
  const direct = mk('PlanRequired', { sub: { trial: false } });
  assert.equal(platformEvent(direct, 'completed', payload({ amount: 0 }), now).effect, 'ignored');
  assert.equal(direct.status, 'PlanRequired');
});

test('completed e completed com valor pago: Active, everPaid, limpa falhas, devolve o pagamento', () => {
  const b = mk('PastDue', { failures: [{ at: 'x', retryNumber: 1 }] });
  const out = platformEvent(b, 'subscription.completed', payload(), now);
  assert.deepEqual(out, { effect: 'active', payment: { id: 'pay_1', cents: 9700, feeCents: 80, method: 'Card', receiptUrl: 'https://r/1' } });
  assert.deepEqual([b.status, b.everPaid, b.failures, b.subscription.status], ['Active', true, [], 'Active']);
  assert.equal(platformEvent(mk(), 'completed', payload({ subscription: { method: 'PIX' } }), now).payment.method, 'Pix');
});

test('O mesmo pagamento avisado de novo (confirmado e depois recebido) não muda nada', () => {
  const b = mk();
  assert.ok(platformEvent(b, 'completed', payload(), now).payment);
  const again = platformEvent(b, 'completed', payload(), now);
  assert.deepEqual(again, { effect: '' });
  assert.equal(b.payments.length, 1);
});

test('trial_started depois de completed mantém Active', () => {
  const b = mk();
  platformEvent(b, 'completed', payload(), now);
  assert.equal(platformEvent(b, 'trial_started', payload({ amount: 0 }), now).effect, '');
  assert.deepEqual([b.status, b.subscription.status], ['Active', 'Active']);
});

test('payment_failed: sem pagamento anterior bloqueia; com pagamento fica em atraso e avisa uma vez por tentativa', () => {
  const first = mk('Trial', { sub: { status: 'Trial' } });
  assert.equal(platformEvent(first, 'payment_failed', payload({ amount: 0, payment: { invoiceUrl: 'https://www.asaas.com/i/1' } }), now).effect, 'blocked');
  assert.deepEqual([first.status, first.blockedReason, first.subscription.status, first.subscription.payUrl], ['Blocked', 'payment_failed', 'Trial', 'https://www.asaas.com/i/1']);
  const page = mk('PlanRequired');
  assert.deepEqual(platformEvent(page, 'payment_failed', payload({ amount: 0 }), now), { effect: '' }, 'cartão recusado na página do Asaas: dá para tentar de novo');
  assert.equal(page.status, 'PlanRequired');
  const b = mk('Active', { everPaid: true, sub: { status: 'Active' } });
  assert.deepEqual(platformEvent(b, 'payment_failed', { ...payload(), retryNumber: 1 }, now), { effect: 'past_due', notify: 1 });
  assert.equal(b.status, 'PastDue');
  assert.deepEqual(platformEvent(b, 'payment_failed', { ...payload(), retryNumber: 1 }, now), { effect: 'past_due' });
  assert.equal(platformEvent(b, 'payment_failed', { ...payload(), retryNumber: 2 }, now).notify, 2);
});

test('cancelled por tentativas, disputa ou pelo próprio graao bloqueia na hora', () => {
  const run = (billing, due) => [platformEvent(billing, 'cancelled', payload({ subscription: { cancelledDueTo: due } }), now), billing.status, billing.blockedReason];
  assert.deepEqual(run(mk('Active'), 'max_payment_retries_exceeded'), [{ effect: 'blocked' }, 'Blocked', 'payment_failed']);
  assert.deepEqual(run(mk('Active'), 'dispute_opened'), [{ effect: 'blocked' }, 'Blocked', 'dispute']);
  assert.deepEqual(run(mk('Active', { cancelAt: '2026-12-09T00:00:00.000Z' }), null), [{ effect: 'blocked' }, 'Blocked', 'cancelled']);
});

test('cancelled com reembolso pedido no portal ou último pagamento devolvido bloqueia na hora', () => {
  const b = mk('Active');
  const out = platformEvent(b, 'cancelled', payload({ subscription: { cancelledDueTo: 'Cancelada pelo Reembolso pedido pelo cliente no portal' } }), now);
  assert.deepEqual([out.effect, b.status, b.blockedReason], ['blocked', 'Blocked', 'cancelled']);
  const paid = mk('Active', { payments: [{ id: 'pay_1', at: '2026-12-01', amount: 97, refunded: true }] });
  assert.equal(platformEvent(paid, 'cancelled', payload({ subscription: { cancelledDueTo: 'outro' } }), now).effect, 'blocked');
});

test('cancelled por outro motivo agenda o fim: fim do teste, próxima cobrança ou 30 dias', () => {
  const trial = mk('Trial', { trialEndsAt: '2026-12-20T00:00:00.000Z' });
  const out = platformEvent(trial, 'cancelled', payload({ subscription: { cancelPolicy: 'NEXT_CYCLE', cancelledDueTo: 'Cancelada pelo cliente no portal' } }), now);
  assert.deepEqual([out, trial.status, trial.cancelAt, trial.subscription.status], [{ effect: 'scheduled_end' }, 'Trial', '2026-12-20T00:00:00.000Z', 'Cancelled']);
  const active = mk('Active', { sub: { nextChargeAt: '2027-01-05T00:00:00.000Z' } });
  platformEvent(active, 'cancelled', payload(), now);
  assert.equal(active.cancelAt, '2027-01-05T00:00:00.000Z');
  const none = mk('Active');
  platformEvent(none, 'cancelled', payload(), now);
  assert.equal(none.cancelAt, new Date(now.getTime() + 30 * DAYMS).toISOString());
});

test('Fora de ordem: depois de cancelled nada reativa, nem o status CANCELLED do aviso', () => {
  const b = mk('Active');
  platformEvent(b, 'cancelled', payload(), now);
  assert.equal(platformEvent(b, 'trial_started', payload({ amount: 0 }), now).effect, 'ignored');
  assert.equal(platformEvent(b, 'cancelled', payload(), now).effect, 'ignored');
  assert.deepEqual([b.status, b.subscription.status], ['Active', 'Cancelled']);
  const late = mk('Trial', { trialEndsAt: '2026-12-20T00:00:00.000Z' });
  assert.equal(platformEvent(late, 'completed', payload({ status: 'CANCELLED' }), now).effect, 'scheduled_end');
  assert.deepEqual([late.status, late.subscription.status, late.cancelAt], ['Trial', 'Cancelled', '2026-12-20T00:00:00.000Z']);
});

test('Link antigo pago com a assinatura atual viva: duplicate com o id da antiga; sem casar, ignored', () => {
  const b = mk('Trial', { sub: { status: 'Trial' }, previous: [sub({ checkoutId: 'bill_old', subscriptionId: 'subs_old', status: 'Pending' })] });
  const out = platformEvent(b, 'completed', { subscription: { id: 'subs_old' }, checkout: { id: 'bill_old' }, payment: { id: 'p9', amount: 9700 } }, now);
  assert.deepEqual(out, { effect: 'duplicate', cancelSubscriptionId: 'subs_old' });
  assert.equal(b.status, 'Trial');
  assert.equal(platformEvent(b, 'completed', { checkout: { id: 'bill_zzz' }, payment: { id: 'p', amount: 1 } }, now).effect, 'ignored');
  assert.equal(platformEvent(hydrateBilling({}, { root: false }), 'completed', payload(), now).effect, 'ignored');
});

test('platformRefund marca refunded uma vez e distingue disputa', () => {
  const b = mk('Active');
  platformEvent(b, 'completed', payload(), now);
  const charge = { checkoutId: 'bill_1', paymentId: 'pay_1', status: 'REFUNDED' };
  assert.deepEqual(platformRefund(b, charge, 'checkout.refunded'), { kind: 'refund', paymentId: 'pay_1', cents: 9700 });
  assert.equal(b.payments[0].refunded, true);
  assert.equal(platformRefund(b, charge, 'checkout.refunded').kind, '');
  const d = mk('Active');
  platformEvent(d, 'completed', payload(), now);
  assert.equal(platformRefund(d, { paymentId: 'pay_1', status: 'UNDER_DISPUTE' }, 'checkout.disputed').kind, 'dispute_opened');
  assert.equal(platformRefund(d, { paymentId: 'pay_1', status: 'PAID' }, 'checkout.disputed').kind, 'dispute_won');
  assert.equal(platformRefund(d, { paymentId: 'pay_1', status: 'UNDER_DISPUTE' }, 'checkout.disputed').kind, 'dispute_opened');
  assert.equal(platformRefund(d, { paymentId: 'pay_1', status: 'REFUNDED' }, 'checkout.refunded').kind, 'dispute_lost', 'o Asaas avisa a disputa perdida como estorno');
  assert.equal(platformRefund(d, { checkoutId: 'bill_1', paymentId: 'pay_x', status: 'REFUNDED' }, 'checkout.refunded').kind, '', 'outro pagamento do mesmo link');
});

test('completed com a assinatura CANCELLED antes do aviso cancelled: agenda o fim, registra o pagamento e o aviso tardio é ignorado', () => {
  const b = mk('Active', { everPaid: true });
  const out = platformEvent(b, 'completed', payload({ status: 'CANCELLED', subscription: { cancelPolicy: 'NEXT_CYCLE' } }), now);
  assert.deepEqual([out.effect, out.payment.id, b.status, b.subscription.status], ['scheduled_end', 'pay_1', 'Active', 'Cancelled']);
  assert.equal(b.cancelAt, new Date(now.getTime() + 30 * DAYMS).toISOString());
  const kept = b.cancelAt;
  assert.equal(platformEvent(b, 'cancelled', payload({ status: 'CANCELLED' }), now).effect, 'ignored');
  assert.equal(b.cancelAt, kept);
  assert.equal(b.payments.length, 1);
});

test('Aviso CANCELLED com reembolso bloqueia; agência esperando plano continua PlanRequired', () => {
  const b = mk('Active');
  const out = platformEvent(b, 'completed', payload({ status: 'CANCELLED', subscription: { cancelledDueTo: 'Cancelada pelo reembolso pedido pelo cliente no portal' } }), now);
  assert.deepEqual([out.effect, b.status, b.blockedReason], ['blocked', 'Blocked', 'cancelled']);
  const wait = mk('PlanRequired');
  const res = platformEvent(wait, 'completed', payload({ status: 'CANCELLED', subscription: { cancelledDueTo: 'dispute_opened' } }), now);
  assert.deepEqual([res.effect, res.payment.id, wait.status, wait.everPaid], ['blocked', 'pay_1', 'PlanRequired', true]);
});

test('Link antigo pago primeiro com o novo pendente: o antigo vira o atual e o novo vai para previous; o outro pago depois é duplicate', () => {
  const b = hydrateBilling({ status: 'PlanRequired', plan: 'Starter', subscription: sub({ checkoutId: 'bill_starter', plan: 'Starter' }),
    previous: [sub({ checkoutId: 'bill_unl', plan: 'Growth', amount: 29700 })] }, { root: false });
  const out = platformEvent(b, 'completed', { subscription: { id: 'subs_unl', method: 'CARD', status: 'ACTIVE' }, checkout: { id: 'bill_unl' }, payment: { id: 'pu', amount: 29700 } }, now);
  assert.deepEqual([out.effect, out.payment.id, out.payment.cents, b.status, b.plan, b.subscription.checkoutId, b.subscription.subscriptionId], ['active', 'pu', 29700, 'Active', 'Growth', 'bill_unl', 'subs_unl']);
  assert.deepEqual(b.previous.map(item => item.checkoutId), ['bill_starter']);
  const dup = platformEvent(b, 'trial_started', { subscription: { id: 'subs_starter' }, checkout: { id: 'bill_starter' }, payment: { id: 'ps', amount: 0 } }, now);
  assert.deepEqual(dup, { effect: 'duplicate', cancelSubscriptionId: 'subs_starter' });
  assert.equal(platformEvent(b, 'completed', { subscription: { id: 'subs_starter' }, checkout: { id: 'bill_starter' }, payment: { id: 'ps', amount: 9700 } }, now).effect, 'duplicate');
  assert.equal(b.subscription.checkoutId, 'bill_unl');
});

test('Teste antigo com assinatura pendente: o link antigo pago é adotado, não duplicate', () => {
  const b = hydrateBilling({ status: 'Trial', trialEndsAt: '2026-12-20T00:00:00.000Z', plan: 'Starter', subscription: sub({ checkoutId: 'bill_starter', plan: 'Starter' }),
    previous: [sub({ checkoutId: 'bill_unl', plan: 'Growth', amount: 29700 })] }, { root: false });
  const out = platformEvent(b, 'completed', { subscription: { id: 'subs_unl', method: 'CARD', status: 'ACTIVE' }, checkout: { id: 'bill_unl' }, payment: { id: 'pu', amount: 29700 } }, now);
  assert.deepEqual([out.effect, out.payment.id, b.status, b.plan, b.subscription.checkoutId], ['active', 'pu', 'Active', 'Growth', 'bill_unl']);
  assert.deepEqual(b.previous.map(item => item.checkoutId), ['bill_starter']);
  assert.deepEqual(platformEvent(b, 'trial_started', { subscription: { id: 'subs_starter' }, checkout: { id: 'bill_starter' }, payment: { id: 'ps', amount: 0 } }, now), { effect: 'duplicate', cancelSubscriptionId: 'subs_starter' });
});

test('Teste antigo inclui assinatura ainda Pending e mantém Agency Pro', () => {
  const pending = { status: 'Trial', subscription: { status: 'Pending' } };
  assert.equal(legacyTrial(pending), true);
  assert.equal(effectivePlan(pending), 'Agency Pro');
  assert.equal(legacyTrial({ status: 'Trial', subscription: { status: 'Trial' } }), false);
});

const sweepNow = new Date('2026-12-01T12:00:00Z');
const trialOf = (extra = {}, subExtra) => hydrateBilling({ status: 'Trial', subscription: subExtra === undefined ? sub({ status: 'Trial' }) : subExtra, ...extra }, { root: false });
const iso = ms => new Date(sweepNow.getTime() + ms).toISOString();

test('legacyFloor: teste antigo vencido ganha 7 dias e a varredura no mesmo instante não age', () => {
  const b = trialOf({ trialEndsAt: '2026-01-01T00:00:00.000Z' }, null);
  assert.equal(legacyFloor(b, sweepNow), true);
  assert.equal(b.trialEndsAt, iso(7 * DAYMS));
  assert.deepEqual(sweepDue(b, sweepNow), { action: '' });
});

test('legacyFloor: não mexe em teste antigo com 7 dias ou mais, em teste com cartão nem em outros estados', () => {
  const far = trialOf({ trialEndsAt: iso(8 * DAYMS) }, null);
  assert.equal(legacyFloor(far, sweepNow), false);
  assert.equal(far.trialEndsAt, iso(8 * DAYMS));
  const card = trialOf({ trialEndsAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(legacyFloor(card, sweepNow), false);
  assert.equal(card.trialEndsAt, '2026-01-01T00:00:00.000Z');
  assert.equal(legacyFloor(mk('Active'), sweepNow), false);
});

test('legacyFloor: data vazia conta como vencida', () => {
  const b = trialOf({ trialEndsAt: '' }, null);
  assert.equal(legacyFloor(b, sweepNow), true);
  assert.equal(b.trialEndsAt, iso(7 * DAYMS));
});

test('sweepDue: plano em atraso há 24 dias desiste (o Asaas nunca desiste sozinho), bloqueado com assinatura viva também', () => {
  assert.equal(PAST_DUE_DAYS, 24);
  const late = days => mk('PastDue', { sub: { status: 'Active', subscriptionId: 'subs_1' }, failures: [{ at: iso(-days * DAYMS), retryNumber: 1 }] });
  assert.deepEqual(sweepDue(late(23), sweepNow), { action: '' });
  assert.deepEqual(sweepDue(late(24), sweepNow), { action: 'give_up' });
  const blocked = (sub, days = 25) => mk('Blocked', { blockedReason: 'payment_failed', blockedAt: iso(-days * DAYMS), sub });
  assert.deepEqual(sweepDue(blocked({ status: 'Trial', subscriptionId: 'subs_1' }), sweepNow), { action: 'give_up' });
  assert.deepEqual(sweepDue(blocked({ status: 'Trial', subscriptionId: 'subs_1' }, 10), sweepNow), { action: '' });
  assert.deepEqual(sweepDue(blocked({ status: 'Cancelled', subscriptionId: 'subs_1' }), sweepNow), { action: '' }, 'já cancelada');
  assert.deepEqual(sweepDue(blocked({ status: 'Pending' }), sweepNow), { action: '' }, 'sem assinatura no Asaas');
});

test('payUrlOf: a fatura em aberto só aparece em atraso ou bloqueada pela falta de pagamento', () => {
  const at = (status, extra = {}) => payUrlOf(mk(status, { sub: { status: 'Active', payUrl: 'https://www.asaas.com/i/1' }, ...extra }));
  assert.equal(at('PastDue'), 'https://www.asaas.com/i/1');
  assert.equal(at('Blocked', { blockedReason: 'payment_failed' }), 'https://www.asaas.com/i/1');
  assert.equal(at('Blocked', { blockedReason: 'cancelled' }), '');
  assert.equal(at('Active'), '');
});

test('sweepDue: cancelAt vencido cancela, em Active também', () => {
  assert.deepEqual(sweepDue(mk('Active', { cancelAt: iso(-1000) }), sweepNow), { action: 'cancel_now' });
  assert.deepEqual(sweepDue(trialOf({ cancelAt: iso(0), trialEndsAt: iso(10 * DAYMS) }), sweepNow), { action: 'cancel_now' });
  assert.deepEqual(sweepDue(mk('Active', { cancelAt: iso(DAYMS) }), sweepNow), { action: '' });
});

test('sweepDue: teste antigo vencido bloqueia, ou consulta o gateway se há assinatura Pending', () => {
  assert.deepEqual(sweepDue(trialOf({ trialEndsAt: iso(-1000) }, null), sweepNow), { action: 'block_trial' });
  assert.deepEqual(sweepDue(trialOf({ trialEndsAt: iso(-1000) }, sub()), sweepNow), { action: 'check_gateway' });
});

test('sweepDue: teste com cartão só consulta o gateway 1 dia depois do fim', () => {
  assert.deepEqual(sweepDue(trialOf({ trialEndsAt: iso(-DAYMS) }), sweepNow), { action: 'check_gateway' });
  assert.deepEqual(sweepDue(trialOf({ trialEndsAt: iso(-DAYMS + 1000) }), sweepNow), { action: '' });
});

test('sweepDue: Courtesy, Exempt, Blocked, PlanRequired e Unverified não fazem nada, mesmo vencidos', () => {
  for (const status of ['Courtesy', 'Exempt', 'Blocked', 'PlanRequired', 'Unverified']) {
    const b = hydrateBilling({ status, cancelAt: iso(-DAYMS), trialEndsAt: iso(-5 * DAYMS), subscription: null }, { root: false });
    assert.deepEqual(sweepDue(b, sweepNow), { action: '' }, status);
  }
});

test('sweepDue: aviso a 3 dias do fim, uma vez só', () => {
  const b = trialOf({ trialEndsAt: iso(3 * DAYMS) });
  const key = 'agency-trial-' + b.trialEndsAt;
  assert.deepEqual(sweepDue(b, sweepNow), { action: 'warn_trial', key });
  b.warned.trial = key;
  assert.deepEqual(sweepDue(b, sweepNow), { action: '' });
  assert.deepEqual(sweepDue(trialOf({ trialEndsAt: iso(3 * DAYMS + 1000) }), sweepNow), { action: '' });
});

test('sweepDue: teste cancelado não recebe aviso e a varredura não altera a cobrança', () => {
  const b = trialOf({ trialEndsAt: iso(2 * DAYMS), cancelAt: iso(2 * DAYMS) });
  const before = JSON.stringify(b);
  assert.deepEqual(sweepDue(b, sweepNow), { action: '' });
  assert.equal(JSON.stringify(b), before);
});

test('sweepDue: trialEndsAt vazio ou inválido não dispara ação por data', () => {
  assert.deepEqual(sweepDue(trialOf({ trialEndsAt: '' }), sweepNow), { action: '' });
  assert.deepEqual(sweepDue(trialOf({ trialEndsAt: 'x' }, null), sweepNow), { action: '' });
});

test('sweepDue: um teste novo (outra data de fim) recebe o próprio aviso', () => {
  const b = trialOf({ trialEndsAt: iso(2 * DAYMS), warned: { trial: 'agency-trial-' + iso(5 * DAYMS) } });
  assert.deepEqual(sweepDue(b, sweepNow), { action: 'warn_trial', key: 'agency-trial-' + iso(2 * DAYMS) });
});

// ---- Pagamento, teste com os dias que faltam e leitura do gateway ----
test('planPaymentOf: só completed e completed com valor; o recibo fica guardado no pagamento', () => {
  assert.deepEqual(planPaymentOf('subscription.completed', payload()), { id: 'pay_1', cents: 9700, feeCents: 80, method: 'Card', receiptUrl: 'https://r/1' });
  assert.equal(planPaymentOf('subscription.trial_started', payload()), null);
  assert.equal(planPaymentOf('completed', payload({ amount: 0 })), null);
  const b = mk();
  platformEvent(b, 'completed', payload(), now);
  assert.equal(b.payments[0].receiptUrl, 'https://r/1');
});

test('trial_started de assinatura com os dias que faltam (teste antigo) usa esses dias', () => {
  const b = mk('Trial', { sub: { trialDays: 4 } });
  platformEvent(b, 'trial_started', payload({ amount: 0 }), now);
  assert.equal(b.trialEndsAt, new Date(now.getTime() + 4 * DAYMS).toISOString());
});

test('applyGatewayRead: TRIAL começa o teste com a data lida', () => {
  const b = mk();
  const out = applyGatewayRead(b, { status: 'TRIAL', trialEndsAt: '2026-12-25T12:00:00.000Z', nextChargeAt: null, subscriptionId: 'subs_9' }, now);
  assert.equal(out.effect, 'trial');
  assert.deepEqual([b.status, b.trialEndsAt, b.subscription.status, b.subscription.subscriptionId], ['Trial', '2026-12-25T12:00:00.000Z', 'Trial', 'subs_9']);
});

test('applyGatewayRead: ACTIVE numa assinatura sem teste ainda pendente ativa, sem lançar pagamento', () => {
  const b = mk('Blocked', { sub: { trial: false }, blockedReason: 'payment_failed', blockedAt: '2026-12-01T00:00:00.000Z' });
  assert.deepEqual(applyGatewayRead(b, { status: 'ACTIVE', subscriptionId: 'subs_2', nextChargeAt: '2027-01-10T12:00:00.000Z', trialEndsAt: null }, now), { effect: 'active' });
  assert.deepEqual([b.status, b.everPaid, b.blockedReason, b.blockedAt, b.subscription.status, b.subscription.subscriptionId, b.subscription.nextChargeAt, b.payments || []],
    ['Active', true, '', '', 'Active', 'subs_2', '2027-01-10T12:00:00.000Z', []]);
});

test('applyGatewayRead: UNPAID não muda nada (quem decide é o aviso de atraso); ACTIVE no teste quer dizer que pagou', () => {
  const b = mk('Trial', { sub: { status: 'Trial', subscriptionId: 'subs_1' }, trialEndsAt: new Date(now.getTime() - 2 * DAYMS).toISOString() });
  const before = JSON.stringify(b);
  assert.deepEqual(applyGatewayRead(b, { status: 'UNPAID', subscriptionId: 'subs_1', nextChargeAt: null, trialEndsAt: null }, now), { effect: '' });
  assert.equal(JSON.stringify(b), before);
  assert.deepEqual(applyGatewayRead(b, { status: 'ACTIVE', subscriptionId: 'subs_1', nextChargeAt: null, trialEndsAt: null }, now), { effect: 'active' });
  assert.equal(b.status, 'Active');
});

test('applyGatewayRead: CANCELLED decide como o aviso de cancelamento; esperando o plano só marca a assinatura', () => {
  const trial = mk('Trial', { sub: { status: 'Trial', subscriptionId: 'subs_1' }, trialEndsAt: new Date(now.getTime() + 5 * DAYMS).toISOString() });
  assert.equal(applyGatewayRead(trial, { status: 'CANCELLED', subscriptionId: 'subs_1' }, now).effect, 'scheduled_end');
  assert.equal(trial.cancelAt, trial.trialEndsAt);
  const ended = mk('Trial', { sub: { status: 'Trial' }, trialEndsAt: new Date(now.getTime() - DAYMS).toISOString() });
  assert.equal(applyGatewayRead(ended, { status: 'CANCELLED', subscriptionId: 'subs_1' }, now).effect, 'blocked');
  assert.deepEqual([ended.status, ended.blockedReason], ['Blocked', 'cancelled']);
  const waiting = mk();
  assert.deepEqual(applyGatewayRead(waiting, { status: 'CANCELLED', subscriptionId: 'subs_1' }, now), { effect: '' });
  assert.deepEqual([waiting.status, waiting.subscription.status, waiting.cancelAt], ['PlanRequired', 'Cancelled', '']);
});

test('applyGatewayRead: PENDING não muda nada; raiz, cortesia e agência sem assinatura ficam de fora', () => {
  const b = mk();
  assert.deepEqual(applyGatewayRead(b, { status: 'PENDING', subscriptionId: '' }, now), { effect: '' });
  assert.equal(b.status, 'PlanRequired');
  assert.equal(applyGatewayRead(hydrateBilling({ subscription: sub() }, { root: true }), { status: 'TRIAL', subscriptionId: 's' }, now).effect, 'ignored');
  assert.equal(applyGatewayRead(mk('Courtesy'), { status: 'TRIAL', subscriptionId: 's' }, now).effect, 'ignored');
  assert.equal(applyGatewayRead(hydrateBilling({ status: 'Trial' }, { root: false }), { status: 'TRIAL', subscriptionId: 's' }, now).effect, 'ignored');
});

test('blockAgency: bloqueia e apaga o cancelamento agendado; um link nunca pago continua valendo', () => {
  const live = mk('Trial', { sub: { status: 'Trial' }, cancelAt: '2026-12-09T10:00:00.000Z' });
  assert.deepEqual(blockAgency(live, 'cancelled', now), { effect: 'blocked' });
  assert.deepEqual([live.status, live.blockedReason, live.blockedAt, live.cancelAt, live.subscription.status], ['Blocked', 'cancelled', now.toISOString(), '', 'Cancelled']);
  const legacy = mk('Trial');
  blockAgency(legacy, 'trial_ended', now);
  assert.deepEqual([legacy.status, legacy.blockedReason, legacy.subscription.status], ['Blocked', 'trial_ended', 'Pending']);
  assert.equal(platformEvent(legacy, 'trial_started', payload({ amount: 0 }), now).effect, 'trial', 'o link pago depois vale');
});
