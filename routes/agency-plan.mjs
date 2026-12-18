// O plano da agência no graao (/api/billing/agency...): ver a cobrança, assinar, mudar de plano, cancelar e manter.
// Também os avisos do Asaas da raiz sobre os planos das agências (onPlatformEvent) e a varredura de hora em hora
// (sweep), que avisa do fim do teste, cancela na data marcada e bloqueia. Quem é a agência vem da sessão, nunca do navegador.
import { PAST_DUE_DAYS, TRIAL_DAYS, agencyAccess, applyGatewayRead, blockAgency, hydrateBilling, legacyFloor, legacyTrial, planFit, planPaymentOf,
  platformEvent, platformRefund, payUrlOf, publicBilling, recordPayment, sweepDue, usageOf } from '../agency-billing-model.mjs';
import { requireCapability } from '../authorization.mjs';
import { postFact } from '../ledger-model.mjs';
import { phoneKey } from '../phone-verify.mjs';
import { agencyPlans, linkAlive, planName } from '../ui/agency-data.js';
import { NEXT_ROUTE } from './next-route.mjs';

const HOUR = 3600000;
const READ_EVERY = 10000;
const ADMIN_ROLES = ['Agency Owner', 'Agency Admin'];

const priceOf = plan => agencyPlans.find(([name]) => name === plan)?.[1] ?? 0;
const money = value => `R$ ${Number.isInteger(value) ? value : Number(value || 0).toFixed(2).replace('.', ',')}`;
const dayMonth = (at, timeZone) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone }).format(new Date(at));

/** O que a tela Plano e cobrança vê: a cobrança pública, o que cabe em cada plano, os pagamentos e o link pendente. */
export function planView(agency, now) {
  const billing = agency.billing, sub = billing.subscription;
  return {
    ...publicBilling(billing, now, { usage: usageOf(agency) }),
    // Atrasada: até quando a fatura pode ser paga antes de a varredura cancelar a assinatura.
    blockAt: billing.status === 'PastDue' && billing.failures?.[0]?.at ? new Date(Date.parse(billing.failures[0].at) + PAST_DUE_DAYS * 86400000).toISOString() : null,
    pending: sub?.status === 'Pending' && linkAlive(sub) ? { plan: sub.plan || '', url: sub.url, trial: Boolean(sub.trial) } : null,
    payments: (billing.payments || []).filter(item => !item.test).slice(-24)
      .map(item => ({ at: item.at, amount: item.amount, refunded: Boolean(item.refunded), ...(item.receiptUrl && { receiptUrl: item.receiptUrl }) }))
  };
}

export function createAgencyPlanRoutes(deps) {
  const { AGENCY_ID, asaas, accessContext, verifiedUser, changeAgency, loadFresh, payload, publicBase, documentMail, mailSent, recordAudit, error, store, platformOwner } = deps;
  const lastRead = new Map();
  // A última varredura desta instância: o cron chama a cada minuto e, dentro da hora, nem o banco é lido.
  let sweptHere = 0;

  // ---- E-mails ----------------------------------------------------------------------------
  const admins = agency => [...new Set([agency.profile?.email, ...(agency.users || []).filter(user => ADMIN_ROLES.includes(user.role)).map(user => user.email)]
    .filter(Boolean).map(email => String(email).toLowerCase()))];
  async function mailAll(to, key, subject, text) {
    let sent = 0;
    for (const email of to) {
      const outcome = await documentMail.email(email, { subject, text }, `${key}-${email}`).catch(problem => problem.message);
      if (mailSent(outcome)) sent++;
      else console.warn(`Plano da agência (${key}): ${outcome}`);
    }
    return sent === to.length;
  }
  const BLOCKED = {
    payment_failed: (plan, payUrl) => `O pagamento do plano ${plan} não entrou e o acesso ao graao ficou fechado.\n\n${payUrl ? `Pague com outro cartão por esta fatura: ${payUrl}` : 'Abra o graao e escolha um plano em Plano e cobrança'}. Assim que o pagamento entrar, tudo volta a funcionar.`,
    cancelled: plan => `A assinatura do plano ${plan} terminou e o acesso ao graao ficou fechado.\n\nPara voltar, abra o graao e escolha um plano. Seus dados continuam guardados.`,
    trial_ended: () => 'O seu teste grátis do graao terminou e o acesso ficou fechado.\n\nPara continuar, abra o graao, escolha um plano e cadastre o cartão. Seus dados continuam guardados.',
    dispute: plan => `O pagamento do plano ${plan} foi contestado no cartão e o acesso ao graao ficou fechado.\n\nResponda este e-mail para resolver.`
  };
  async function mailBlocked(id) {
    const agency = await loadFresh(id), billing = agency.billing;
    const text = (BLOCKED[billing.blockedReason] || BLOCKED.cancelled)(billing.plan || 'do graao', payUrlOf(billing));
    await mailAll(admins(agency), `agency-plan-blocked-${billing.subscription?.subscriptionId || id}`, 'Sua agência no graao foi bloqueada', text);
  }
  async function mailFailed(id, retry) {
    const agency = await loadFresh(id), billing = agency.billing;
    const payUrl = payUrlOf(billing), limit = Date.parse(billing.failures[0]?.at || '') + PAST_DUE_DAYS * 24 * HOUR;
    await mailAll(admins(agency), `agency-plan-failed-${billing.subscription?.subscriptionId || id}-${retry}`, 'Pagamento do plano do graao recusado',
      `O pagamento do plano ${billing.plan} não entrou.\n\n${payUrl ? `Pague com outro cartão por esta fatura: ${payUrl}` : 'Confira a fatura em Plano e cobrança'}.\n\nO graao continua funcionando até ${dayMonth(limit, agency.company?.timezone || 'America/Sao_Paulo')}. Se a fatura continuar em aberto, a assinatura é cancelada.`);
  }

  // ---- Livro da plataforma: o dinheiro dos planos entra na raiz, na camada platform ---------
  const toLedger = (targetId, fact) => changeAgency(AGENCY_ID, root => {
    postFact(root, { layer: 'platform', provider: 'asaas', workspaceId: targetId, source: { type: 'agency-plan', id: targetId }, at: new Date().toISOString(), ...fact });
  });
  const planPayment = (targetId, payment, plan) => toLedger(targetId, { kind: 'plan_payment', key: `platform:asaas:${payment.id}`, amountCents: payment.cents,
    feeCents: payment.feeCents ?? null, method: payment.method || '', ref: payment.id, detail: { agency: targetId, plan } });

  /** Um aviso do Asaas da raiz sobre o plano de uma agência (asaas.mjs já achou a agência). */
  async function onPlatformEvent(targetId, event, data, { devMode = false, charge = null } = {}) {
    const now = new Date();
    if (event.startsWith('checkout.')) {
      /** @type {any} */ let refund = null;
      let plan = '';
      await changeAgency(targetId, agency => { refund = platformRefund(agency.billing, charge || {}, event); plan = agency.billing.plan || ''; });
      if (!refund?.kind || devMode) return;
      const back = ['refund', 'dispute_lost'].includes(refund.kind);
      await toLedger(targetId, { kind: refund.kind, key: `platform:${back ? 'refund' : refund.kind}:asaas:${refund.paymentId}`, amountCents: back ? -refund.cents : 0,
        ref: refund.paymentId, detail: { agency: targetId, plan } });
      return;
    }
    let out = { effect: '' }, plan = '';
    await changeAgency(targetId, agency => { out = platformEvent(agency.billing, event, data, now, { test: devMode }); plan = agency.billing.plan || ''; });
    if (out.payment && !devMode) await planPayment(targetId, out.payment, plan);
    if (out.effect === 'duplicate') return duplicate(targetId, event, data, out.cancelSubscriptionId, devMode);
    if (out.effect === 'blocked') await mailBlocked(targetId);
    if (out.notify) await mailFailed(targetId, out.notify);
  }

  // Um link antigo pago com outra assinatura já valendo: a antiga é cancelada; se cobrou, o dono do graao devolve.
  async function duplicate(targetId, event, data, subscriptionId, devMode) {
    if (subscriptionId) await asaas.cancelAgencySubscription(subscriptionId);
    const ids = [data?.checkout?.id, data?.subscription?.id].filter(Boolean);
    const payment = planPaymentOf(event, data);
    /** @type {any} */ let old = null;
    let company = '', fresh = false;
    await changeAgency(targetId, agency => {
      const item = agency.billing.previous.find(row => ids.some(id => id === row.checkoutId || id === row.subscriptionId));
      if (item) { item.status = 'Cancelled'; item.subscriptionId ||= subscriptionId; old = { ...item }; }
      if (payment) fresh = recordPayment(agency.billing, { ...payment, ...(devMode && { test: true }) }, new Date());
      company = agency.company?.name || targetId;
    });
    if (!fresh || devMode) return;
    await planPayment(targetId, payment, old?.plan || '');
    const root = await loadFresh(AGENCY_ID);
    const to = [root.profile?.email].filter(Boolean).map(email => String(email).toLowerCase());
    if (!to.length) return console.warn(`Plano pago em dobro (${targetId}, ${subscriptionId}): o graao não tem e-mail no perfil.`);
    const text = `A agência ${company} (${targetId}) pagou ${money(payment.cents / 100)} do plano ${old?.plan || ''} num link antigo, depois de já ter outra assinatura valendo.\n\n` +
      `A assinatura antiga (${subscriptionId}) já foi cancelada no Asaas. Se for o caso, devolva esse pagamento (${payment.id}) no painel do Asaas.`;
    for (const email of to) {
      const outcome = await documentMail.email(email, { subject: `Plano pago em dobro: ${company}`, text }, `agency-plan-twice-${subscriptionId}`).catch(problem => problem.message);
      if (!mailSent(outcome)) console.warn(`Plano pago em dobro (${targetId}): ${outcome}`);
    }
  }

  // ---- Rotas ------------------------------------------------------------------------------
  async function context(req, res) {
    const { who } = await accessContext(req, await verifiedUser(req, res), { gate: false });
    requireCapability(who, 'settings', 'Seu usuário não pode ver nem mudar o plano da agência.');
    return who;
  }
  const notCharged = () => error('A raiz do graao não tem plano.', 409);
  const doesNotFit = fit => Object.assign(error('O uso atual da agência não cabe neste plano.', 409), { code: 'PLAN_DOES_NOT_FIT', fit });
  const pickPlan = body => { const plan = planName(body?.plan); if (!plan) throw error('Plano desconhecido.', 400); return plan; };
  const sameSub = (a, b) => (a?.checkoutId || '') === (b?.checkoutId || '');

  // De volta do Asaas antes do aviso: pergunta ao gateway (no máximo a cada 10 s por agência) e aplica.
  async function readBack(id, agency) {
    const billing = agency.billing, sub = billing.subscription;
    if (sub?.status !== 'Pending' || !['PlanRequired', 'Blocked', 'Trial'].includes(billing.status)) return agency;
    const at = Date.now();
    if (at - (lastRead.get(id) || 0) < READ_EVERY) return agency;
    lastRead.set(id, at);
    if (lastRead.size > 5000) lastRead.clear();
    let read;
    try { read = await asaas.readAgencySubscription({ subscriptionId: sub.subscriptionId, checkoutId: sub.checkoutId }); }
    catch (problem) { console.warn(`Plano da agência (${id}): não deu para ler a assinatura. ${problem.message}`); return agency; }
    if (read.status === 'PENDING') return agency;
    let effect = '';
    await changeAgency(id, current => { if (sameSub(current.billing.subscription, sub)) effect = applyGatewayRead(current.billing, read, new Date()).effect; });
    if (effect === 'blocked') await mailBlocked(id);
    return loadFresh(id);
  }

  async function view({ req, res, json }) {
    const who = await context(req, res);
    const agency = await loadFresh(who.agencyId);
    return json(planView(who.agencyId === AGENCY_ID ? agency : await readBack(who.agencyId, agency), new Date()));
  }

  async function subscribe({ req, res, json }) {
    const who = await context(req, res);
    if (who.agencyId === AGENCY_ID) throw notCharged();
    const plan = pickPlan(await payload(req));
    const id = who.agencyId, agency = await loadFresh(id), billing = agency.billing, now = new Date();
    const legacy = legacyTrial(billing);
    if (billing.status === 'Unverified') throw error('Confirme o celular antes de escolher o plano.', 409);
    if (billing.status === 'Courtesy') throw error('A agência está em cortesia do graao. Fale com o graao para mudar o plano.', 409);
    if (!legacy && !['PlanRequired', 'Blocked'].includes(billing.status)) throw error('A agência já tem um plano. Use Mudar de plano.', 409);
    const fit = planFit(plan, usageOf(agency));
    if (fit.length) throw doesNotFit(fit);
    const daysLeft = agencyAccess(billing, now).daysLeft;
    const trialDays = legacy ? Math.max(0, Math.min(TRIAL_DAYS, daysLeft ?? TRIAL_DAYS)) : billing.status === 'PlanRequired' && !billing.everPaid ? TRIAL_DAYS : 0;
    const seen = billing.subscription;
    // Quem volta sem cadastrar o cartão recebe o mesmo link: nada novo é criado no Asaas.
    if (seen?.status === 'Pending' && linkAlive(seen) && seen.plan === plan && Boolean(seen.trial) === trialDays > 0) return json({ url: seen.url });
    const created = await asaas.subscribeAgency(id, plan, { trialDays, publicOrigin: publicBase(req) });
    // Bloqueada por falta de pagamento, a assinatura antiga segue cobrando no Asaas: a nova toma o lugar dela.
    const alive = seen?.subscriptionId && seen.status !== 'Cancelled' ? seen.subscriptionId : '';
    // Dois cliques ao mesmo tempo: fica o primeiro link gravado.
    const url = await changeAgency(id, current => {
      const b = current.billing, now2 = b.subscription;
      if (!sameSub(now2, seen)) return now2?.status === 'Pending' && now2.plan === plan ? now2.url : '';
      if (now2) b.previous = [...b.previous, { ...now2, ...(alive && { status: 'Cancelled' }) }].slice(-12);
      b.subscription = { ...created, ...(trialDays > 0 && { trialDays }) };
      b.plan = plan;
      return created.url;
    });
    if (!url) throw error('A cobrança da agência mudou enquanto o link era criado. Abra Plano e cobrança de novo.', 409);
    if (alive && url === created.url) await asaas.cancelAgencySubscription(alive).catch(problem => console.error(`Plano da agência (${id}): assinatura antiga ${alive} não cancelada. ${problem.message}`));
    await recordAudit(who, 'Plano escolhido', plan, trialDays > 0 ? `teste de ${trialDays} dias` : 'sem teste');
    return json({ url });
  }

  async function change({ req, res, json }) {
    const who = await context(req, res);
    if (who.agencyId === AGENCY_ID) throw notCharged();
    const plan = pickPlan(await payload(req));
    const id = who.agencyId, agency = await loadFresh(id), billing = agency.billing, sub = billing.subscription;
    if (!['Trial', 'Active', 'PastDue'].includes(billing.status) || legacyTrial(billing) || !sub?.subscriptionId || sub.status === 'Cancelled') {
      throw error('A agência ainda não tem uma assinatura para mudar. Escolha um plano primeiro.', 409);
    }
    if (plan === billing.plan) throw error('A agência já está neste plano.', 409);
    const fit = planFit(plan, usageOf(agency));
    if (fit.length) throw doesNotFit(fit);
    await asaas.changeAgencyPlan(sub.subscriptionId, plan);
    const from = billing.plan;
    await changeAgency(id, current => {
      const b = current.billing;
      b.plan = plan;
      if (b.subscription && sameSub(b.subscription, sub)) Object.assign(b.subscription, { plan, amount: priceOf(plan) });
      b.history = [...(b.history || []), { at: new Date().toISOString(), event: 'agency.plan_changed', detail: `${from} → ${plan}` }].slice(-100);
    });
    await recordAudit(who, 'Plano mudado', plan, `antes: ${from}`);
    return json(planView(await loadFresh(id), new Date()));
  }

  async function cancel({ req, res, json }) {
    const who = await context(req, res);
    if (who.agencyId === AGENCY_ID) throw notCharged();
    const id = who.agencyId, agency = await loadFresh(id), billing = agency.billing, sub = billing.subscription;
    if (!['Trial', 'Active', 'PastDue'].includes(billing.status) || legacyTrial(billing) || !sub || sub.status === 'Cancelled') {
      throw error('Não há assinatura para cancelar.', 409);
    }
    if (billing.cancelAt) return json(planView(agency, new Date()));
    let end = billing.status === 'Trial' ? billing.trialEndsAt : sub.nextChargeAt;
    let next = '';
    if (!end && billing.status !== 'Trial' && sub.subscriptionId) {
      const read = await asaas.readAgencySubscription({ subscriptionId: sub.subscriptionId }).catch(() => null);
      next = end = read?.nextChargeAt || '';
    }
    if (!Number.isFinite(Date.parse(end || ''))) throw error('Não deu para saber a data da próxima cobrança. Tente de novo mais tarde.', 409);
    // A varredura roda de hora em hora: o cancelamento no Asaas sai antes da cobrança.
    const cancelAt = new Date(Date.parse(end) - 2 * HOUR).toISOString();
    await changeAgency(id, current => {
      const b = current.billing;
      if (!sameSub(b.subscription, sub)) return;
      b.cancelAt = cancelAt;
      if (next) b.subscription.nextChargeAt = new Date(next).toISOString();
    });
    await recordAudit(who, 'Cancelamento do plano agendado', billing.plan, cancelAt);
    return json(planView(await loadFresh(id), new Date()));
  }

  async function keep({ req, res, json }) {
    const who = await context(req, res);
    if (who.agencyId === AGENCY_ID) throw notCharged();
    const id = who.agencyId;
    const kept = await changeAgency(id, current => {
      const b = current.billing;
      if (!b.cancelAt || b.status === 'Blocked' || b.subscription?.status === 'Cancelled') return false;
      b.cancelAt = '';
      return true;
    });
    if (!kept) throw error('Não há cancelamento para desfazer.', 409);
    const agency = await loadFresh(id);
    await recordAudit(who, 'Cancelamento do plano desfeito', agency.billing.plan);
    return json(planView(agency, new Date()));
  }

  // ---- Varredura de hora em hora ----------------------------------------------------------
  async function warnTrial(id, key, now) {
    const agency = await loadFresh(id), billing = agency.billing;
    const tz = agency.company?.timezone || 'America/Sao_Paulo';
    const left = Math.max(1, Math.ceil((Date.parse(billing.trialEndsAt) - now.getTime()) / (24 * HOUR)));
    const day = dayMonth(billing.trialEndsAt, tz);
    const text = legacyTrial(billing)
      ? `O seu teste grátis do graao acaba no dia ${day}.\n\nPara continuar usando, escolha um plano e cadastre o cartão em Plano e cobrança.`
      : `No dia ${day} cobramos ${money(billing.subscription?.amount || priceOf(billing.plan))} no cartão pelo plano ${billing.plan}.\n\nPara mudar de plano ou cancelar, abra Plano e cobrança no graao.`;
    const sent = await mailAll(admins(agency), key, `Seu teste do graao acaba em ${left} ${left === 1 ? 'dia' : 'dias'}`, text);
    if (sent) await changeAgency(id, current => { if (current.billing.trialEndsAt === billing.trialEndsAt) current.billing.warned = { ...current.billing.warned, trial: key }; });
  }

  async function sweepOne(id, raw, now) {
    const billing = hydrateBilling(structuredClone(raw || {}), { root: false });
    const due = sweepDue(billing, now);
    if (!due.action) return;
    const still = action => current => sweepDue(current.billing, now).action === action;
    if (due.action === 'warn_trial') return warnTrial(id, due.key, now);
    let effect = '';
    if (due.action === 'cancel_now') {
      if (billing.subscription?.subscriptionId) await asaas.cancelAgencySubscription(billing.subscription.subscriptionId);
      await changeAgency(id, current => { if (still('cancel_now')(current)) effect = blockAgency(current.billing, 'cancelled', now).effect; });
    } else if (due.action === 'give_up') {
      // O prazo para pagar acabou: sem isto o Asaas criaria uma fatura nova por mês, para sempre.
      if (billing.subscription?.subscriptionId) await asaas.cancelAgencySubscription(billing.subscription.subscriptionId);
      await changeAgency(id, current => {
        if (!still('give_up')(current)) return;
        if (current.billing.status === 'PastDue') effect = blockAgency(current.billing, 'payment_failed', now).effect;
        else current.billing.subscription.status = 'Cancelled';
      });
    } else if (due.action === 'block_trial') {
      await changeAgency(id, current => { if (still('block_trial')(current)) effect = blockAgency(current.billing, 'trial_ended', now).effect; });
    } else if (due.action === 'check_gateway') {
      const sub = billing.subscription;
      const read = await asaas.readAgencySubscription({ subscriptionId: sub.subscriptionId, checkoutId: sub.checkoutId });
      await changeAgency(id, current => {
        if (!still('check_gateway')(current) || !sameSub(current.billing.subscription, sub)) return;
        if (read.status !== 'PENDING') effect = applyGatewayRead(current.billing, read, now).effect;
        else if (legacyTrial(current.billing)) effect = blockAgency(current.billing, 'trial_ended', now).effect;
      });
    }
    if (effect === 'blocked') await mailBlocked(id);
  }

  /** A varredura da cobrança das agências: no máximo uma vez por hora. Devolve se rodou. */
  async function sweep(now = new Date()) {
    const at = now.getTime();
    if (sweptHere && at >= sweptHere && at - sweptHere < HOUR) return false;
    let due = false, first = false;
    await store.change(AGENCY_ID, state => {
      state.billing ??= {};
      const billing = state.billing;
      const last = Date.parse(billing.sweptAt || '');
      if (Number.isFinite(last) && now.getTime() >= last && now.getTime() - last < HOUR) return;
      billing.sweptAt = now.toISOString();
      if (!billing.legacyFloorAt) { billing.legacyFloorAt = now.toISOString(); first = true; }
      due = true;
    });
    sweptHere = at;
    if (!due) return false;
    const all = await store.listAgencyBilling(), rows = all.filter(row => row.id !== AGENCY_ID);
    // Os planos SaaS que os clientes das agências (e da raiz) não pagaram no prazo que cada uma deu.
    for (const row of all) {
      if (!row.billing?.clientsPastDue) continue;
      try { await asaas.expireUnpaid(row.id, { loadAgency: loadFresh, changeAgency, now }); }
      catch (problem) { console.error(`Planos das subcontas (${row.id}): ${problem.message}`); }
    }
    // Primeira passada: o teste antigo com menos de 7 dias ganha 7 dias, para dar tempo de escolher o plano.
    if (first) {
      for (const row of rows) {
        if (!legacyTrial(row.billing)) continue;
        try { await changeAgency(row.id, current => { legacyFloor(current.billing, now); }); }
        catch (problem) { console.error(`Cobrança (${row.id}): ${problem.message}`); }
      }
    }
    for (const row of first ? await store.listAgencyBilling() : rows) {
      if (row.id === AGENCY_ID) continue;
      try { await sweepOne(row.id, row.billing, now); }
      catch (problem) { console.error(`Cobrança (${row.id}): ${problem.message}`); }
    }
    return true;
  }

  // ---- Ajuste manual do dono do graao (página Plataforma) ---------------------------------
  const PLATFORM = /^\/api\/platform\/agencies(?:\/(courtesy|end-courtesy|resync|release-phone))?$/;
  function agencyRow({ id, billing: raw, company, profile }, now) {
    const billing = hydrateBilling(structuredClone(raw || {}), { root: false });
    const view = publicBilling(billing, now);
    return { id, name: company?.name || '', owner: profile?.name || '', email: profile?.email || '', phone: view.phone, status: view.status,
      plan: billing.plan || '', effectivePlan: view.effectivePlan, trialEndsAt: view.trialEndsAt, nextChargeAt: view.nextChargeAt, cancelAt: view.cancelAt,
      blockedReason: view.blockedReason, courtesy: view.courtesy, hasSubscription: Boolean(billing.subscription) };
  }
  async function targetOf(body) {
    const id = String(body?.agencyId || '');
    if (id === AGENCY_ID) throw notCharged();
    if (!/^agency-[\w-]{1,120}$/.test(id)) throw error('Agência não encontrada.', 404);
    try { return { id, agency: await loadFresh(id) }; }
    catch (problem) { if (problem.status === 404) throw error('Agência não encontrada.', 404); throw problem; }
  }
  const note = (billing, event, detail, now) => {
    billing.history = [...(billing.history || []), { at: now.toISOString(), event, detail: String(detail).slice(0, 200) }].slice(-100);
  };

  async function platform({ req, res, p, method, json }) {
    const op = p.match(PLATFORM)[1] || '';
    if (method !== (op ? 'POST' : 'GET')) throw error('Method not allowed.', 405);
    const session = await platformOwner(req, res);
    const now = new Date();
    if (!op) return json({ agencies: (await store.listAgencyBilling()).filter(row => row.id !== AGENCY_ID).map(row => agencyRow(row, now)) });
    const body = await payload(req);
    const { who } = await accessContext(req, await verifiedUser(req, res), { gate: false });
    const { id, agency } = await targetOf(body);
    const name = agency.company?.name || id;
    const answer = async extra => { const fresh = await loadFresh(id); return json({ ...extra, agency: agencyRow({ id, ...fresh }, new Date()) }); };

    if (op === 'courtesy') {
      const plan = planName(body?.plan);
      if (!plan) throw error('Plano desconhecido.', 400);
      const reason = String(body?.reason || '').trim();
      if (reason.length < 3 || reason.length > 200) throw error('Escreva o motivo da cortesia, de 3 a 200 caracteres.', 400);
      // Quem ganha cortesia não pode continuar sendo cobrado: a assinatura viva é cancelada antes.
      const sub = agency.billing.subscription;
      if (sub?.subscriptionId && sub.status !== 'Cancelled') await asaas.cancelAgencySubscription(sub.subscriptionId);
      await changeAgency(id, current => {
        const b = current.billing;
        if (b.subscription) b.subscription.status = 'Cancelled';
        Object.assign(b, { status: 'Courtesy', plan, courtesy: { plan, reason, by: session.email || who.name || '', at: now.toISOString() }, cancelAt: '', blockedAt: '', blockedReason: '' });
        note(b, 'platform.courtesy', `${plan}: ${reason}`, now);
      });
      await recordAudit(who, 'Cortesia do plano', name, `${plan} · ${reason}`);
      return answer({});
    }
    if (op === 'end-courtesy') {
      if (agency.billing.status !== 'Courtesy') throw error('Esta agência não está em cortesia.', 409);
      // Vai para a tela de pagamento, sem teste: a próxima assinatura cobra no mesmo dia.
      await changeAgency(id, current => {
        const b = current.billing;
        if (b.subscription) b.previous = [...b.previous, b.subscription].slice(-12);
        Object.assign(b, { status: 'Blocked', blockedReason: 'courtesy_ended', blockedAt: now.toISOString(), subscription: null, courtesy: null, cancelAt: '' });
        note(b, 'platform.courtesy_ended', agency.billing.courtesy?.reason || '', now);
      });
      await recordAudit(who, 'Cortesia encerrada', name, agency.billing.courtesy?.reason || '');
      return answer({});
    }
    if (op === 'resync') {
      const sub = agency.billing.subscription;
      if (!sub) throw error('Esta agência não tem assinatura no Asaas.', 409);
      let read;
      try { read = await asaas.readAgencySubscription({ subscriptionId: sub.subscriptionId, checkoutId: sub.checkoutId }); }
      catch (problem) { console.warn(`Reler cobrança (${id}): ${problem.message}`); throw error('O Asaas não permite consultar a assinatura.', 409); }
      let effect = '';
      if (read.status !== 'PENDING') {
        await changeAgency(id, current => { if (sameSub(current.billing.subscription, sub)) effect = applyGatewayRead(current.billing, read, now).effect; });
      }
      if (effect === 'blocked') await mailBlocked(id);
      await recordAudit(who, 'Cobrança relida do Asaas', name, `${read.status}${effect ? ` → ${effect}` : ''}`);
      return answer({ gateway: read.status, effect });
    }
    // release-phone: o número volta a poder confirmar outra conta (o mesmo que Liberar um número, pela linha da lista).
    const phone = agency.billing.phone;
    if (!phone) throw error('Esta agência não confirmou um celular.', 409);
    let released = false;
    try { await store.change(phoneKey(phone), lock => { if (lock.owner === id && !lock.released) { lock.released = now.toISOString(); released = true; } }); }
    catch (problem) { if (problem.status !== 404) throw problem; }
    await recordAudit(who, 'Celular liberado', name, released ? 'liberado' : 'não estava preso');
    return answer({ released });
  }

  async function route(ctx) {
    const { p, method } = ctx;
    if (PLATFORM.test(p)) return platform(ctx);
    if (p === '/api/billing/agency') {
      if (method !== 'GET') throw error('Method not allowed.', 405);
      return view(ctx);
    }
    const op = p.match(/^\/api\/billing\/agency\/(subscribe|change|cancel|keep)$/)?.[1];
    if (!op) return NEXT_ROUTE;
    if (method !== 'POST') throw error('Method not allowed.', 405);
    return { subscribe, change, cancel, keep }[op](ctx);
  }

  return { route, onPlatformEvent, sweep };
}
