import test from 'node:test';
import assert from 'node:assert/strict';
import { dayIn, metadataIn, startBilling } from './helpers/asaas.mjs';
import { createSqliteStore, createSupabaseStore } from '../storage.mjs';

const DAY = 86400000, HOUR = 3600000;
const LINE = { number: '5500000000000', instance: 'graao-verify', secret: 'segredo-de-teste' };
const people = {
  root: { id: 'root-owner', email: 'dona@graao.test' },
  nova: { id: 'u1', email: 'nova@agencia.test' },
  convidado: { id: 'u2', email: 'convidado@agencia.test' },
  outra: { id: 'u3', email: 'outra@agencia.test' }
};
const auth = {
  user: async req => people[req.headers['x-test-user']] || null,
  hasSession: req => Boolean(people[req.headers['x-test-user']]),
  session: async req => people[req.headers['x-test-user']] || null
};
const dayAt = day => new Date(`${day}T00:00:00-03:00`).toISOString();
const ddmm = at => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(at));

// O graao com o Asaas ligado na raiz, a linha de confirmação no ar e a agência da "nova" já criada pelo primeiro login.
async function boot(t) {
  const mails = [];
  const documentMail = { configured: true, linkOf: () => '', email: async (to, message, key) => { mails.push({ to, ...message, key }); return 'e-mail enviado'; } };
  const b = await startBilling(t, { documentMail, server: { auth, agencyOwnerId: 'root-owner', phoneVerify: LINE }, headers: { 'x-test-user': 'root' } });
  const conn = await b.connect('agency');
  await b.store.change('agency', state => { state.profile.email = 'dona@graao.test'; });
  const as = who => (path, body) => b.send(path, body, { 'x-test-user': who });
  const nova = as('nova');
  assert.equal((await nova('/api/agency')).status, 200);
  const set = (fields, id = 'agency-u1') => b.store.change(id, state => { Object.assign(state.billing, fields); });
  const billing = async (id = 'agency-u1') => (await b.store.load(id)).billing;
  const event = (name, checkoutId, { subscriptionId = `subs_${checkoutId}`, subscription = {}, ...rest } = {}) =>
    ({ event: name, data: { subscription: { id: subscriptionId, status: name === 'subscription.cancelled' ? 'CANCELLED' : 'ACTIVE', method: 'CARD', ...subscription }, checkout: { id: checkoutId, frequency: 'SUBSCRIPTION' }, ...rest } });
  const deliver = async (value, options) => { const r = await b.deliver(conn, value, options); assert.equal(r.status, 200, JSON.stringify(r.body)); return r; };
  const calls = path => b.gateway.calls.filter(call => call.path === path);
  const removed = () => b.gateway.calls.filter(call => call.method === 'DELETE' && call.path.startsWith('/subscriptions/')).map(call => call.path.split('/').pop());
  return { ...b, conn, mails, as, nova, set, billing, event, deliver, calls, removed };
}
const subscribe = async (b, plan, who = b.nova) => {
  const r = await who('/api/billing/agency/subscribe', { plan });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.url;
};
// Uma assinatura com o cartão já cadastrado (teste ou ativa), sem passar pela tela.
const card = (status, extra = {}) => ({ status, plan: 'Growth', subscription: { provider: 'asaas', checkoutId: 'bill_card', subscriptionId: 'subs_card', url: '', plan: 'Growth', amount: 297, trial: true, status: status === 'Trial' ? 'Trial' : 'Active', createdAt: '' }, ...extra });

test('Assinar devolve o link do Asaas; quem volta sem cadastrar vê o plano de novo, com o mesmo link e nada cobrado (Review Focus 1)', async t => {
  const b = await boot(t);
  await b.set({ status: 'PlanRequired' });
  assert.equal((await b.nova('/api/workspaces')).body.code, 'PLAN_REQUIRED');
  const url = await subscribe(b, 'Growth');
  assert.match(url, /^https:\/\/asaas\.com\/checkoutSession\/show\?id=bill_/);
  // De volta sem cadastrar: a tela pergunta o estado (o gateway só uma vez a cada 10 s) e o plano continua pedido.
  const back = await b.nova('/api/billing/agency');
  await b.nova('/api/billing/agency');
  assert.deepEqual([back.status, back.body.status, back.body.subscription.status, back.body.plan], [200, 'PlanRequired', 'Pending', 'Growth']);
  assert.equal(b.calls('/payments').length, 1);
  assert.equal(await subscribe(b, 'Growth'), url, 'o mesmo link');
  const creates = b.calls('/checkouts');
  assert.equal(creates.length, 1);
  assert.deepEqual([creates[0].body.subscription.nextDueDate, creates[0].body.billingTypes, metadataIn(creates[0].body)], [dayIn(15), ['CREDIT_CARD'], { agency: 'agency-u1', plan: 'Growth' }]);
  const saved = await b.billing();
  assert.deepEqual([saved.status, saved.plan, saved.subscription.status, saved.subscription.trial, saved.payments || []], ['PlanRequired', 'Growth', 'Pending', true, []]);
  assert.deepEqual(await b.rows('platform'), []);
  assert.equal((await b.nova('/api/workspaces')).body.code, 'PLAN_REQUIRED');
});

test('Volta do Asaas antes do aviso: a consulta ao gateway libera o app', async t => {
  const b = await boot(t);
  await b.set({ status: 'PlanRequired' });
  await subscribe(b, 'Starter');
  const { checkoutId } = (await b.billing()).subscription;
  const ends = dayAt(dayIn(15));
  b.gateway.sign(checkoutId, { subscriptionId: 'subs_volta' });
  const view = await b.nova('/api/billing/agency');
  assert.deepEqual([view.body.status, view.body.trialEndsAt, view.body.plan], ['Trial', ends, 'Starter']);
  assert.equal((await b.nova('/api/workspaces')).status, 200);
  assert.equal((await b.billing()).subscription.subscriptionId, 'subs_volta');
});

test('Trocar de plano antes de cadastrar e pagar os links: fica uma assinatura e as outras são canceladas na API (Review Focus 2)', async t => {
  const b = await boot(t);
  await b.set({ status: 'PlanRequired' });
  const links = [await subscribe(b, 'Growth'), await subscribe(b, 'Starter'), await subscribe(b, 'Growth')];
  assert.equal(new Set(links).size, 3);
  const saved = await b.billing();
  assert.deepEqual(saved.previous.map(item => [item.plan, item.status]), [['Growth', 'Pending'], ['Starter', 'Pending']]);
  assert.deepEqual([saved.plan, saved.subscription.url], ['Growth', links[2]]);
  const [first, second, current] = [...saved.previous, saved.subscription].map(item => item.checkoutId);
  // O cartão cadastrado no link atual e, depois, nos dois antigos.
  for (const checkoutId of [current, first, second]) await b.deliver(b.event('subscription.trial_started', checkoutId, { payment: { id: `p_${checkoutId}`, amount: 0 } }));
  assert.deepEqual(b.removed(), [`subs_${first}`, `subs_${second}`]);
  const after = await b.billing();
  assert.deepEqual([after.status, after.plan, after.subscription.checkoutId, after.subscription.status], ['Trial', 'Growth', current, 'Trial']);
  assert.deepEqual(after.previous.map(item => item.status), ['Cancelled', 'Cancelled']);
  assert.equal(b.mails.length, 0, 'nada foi cobrado: não há o que devolver');
});

test('trial_started libera o app; o pagamento confirmado lança o plan_payment uma vez, e o recebido um mês depois não repete; reembolso', async t => {
  const b = await boot(t);
  await b.set({ status: 'PlanRequired' });
  await subscribe(b, 'Growth');
  const { checkoutId } = (await b.billing()).subscription;
  await b.deliver(b.event('subscription.trial_started', checkoutId, { payment: { id: 'p0', amount: 0 } }));
  assert.equal((await b.nova('/api/workspaces')).status, 200);
  const paid = b.event('subscription.completed', checkoutId, { payment: { id: 'pay_1', amount: 29700, platformFee: 500, receiptUrl: 'https://asaas.com/r/1' } });
  await b.deliver(paid);
  await b.deliver(b.event('checkout.completed', checkoutId, { payment: { id: 'pay_1', amount: 29700, platformFee: 500, receiptUrl: 'https://asaas.com/r/1' } }));
  const rows = await b.rows('platform');
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].key, rows[0].kind, rows[0].agency_id, rows[0].workspace_id, rows[0].amount_cents, rows[0].fee_cents, rows[0].method, rows[0].detail],
    ['agency:platform:asaas:pay_1', 'plan_payment', 'agency', 'agency-u1', 29700, 500, 'Card', { agency: 'agency-u1', plan: 'Growth' }]);
  const view = (await b.nova('/api/billing/agency')).body;
  assert.equal(view.status, 'Active');
  assert.deepEqual(view.payments[view.payments.length - 1], { at: view.payments.at(-1).at, amount: 297, refunded: false, receiptUrl: 'https://asaas.com/r/1' });
  // Reembolso: o contrário entra uma vez, com a regra de chave da entrega 1, e a agência não é bloqueada.
  const refund = { event: 'checkout.refunded', data: { payment: { id: 'pay_1', amount: 29700 } } };
  await b.deliver(refund);
  await b.deliver(refund);
  const after = await b.rows('platform');
  assert.equal(after.length, 2);
  const back = after.find(row => row.kind === 'refund');
  assert.deepEqual([back.key, back.amount_cents], ['agency:platform:refund:asaas:pay_1', -29700]);
  assert.equal((await b.billing()).status, 'Active');
});

test('Agência bloqueada assina sem teste, cobrada hoje; o gateway confirmando libera o app', async t => {
  const b = await boot(t);
  await b.set({ ...card('Blocked'), blockedReason: 'payment_failed', blockedAt: new Date().toISOString(), everPaid: true });
  await b.store.change('agency-u1', state => { state.billing.subscription.status = 'Cancelled'; });
  await subscribe(b, 'Starter');
  const [create] = b.calls('/checkouts');
  assert.deepEqual([create.body.subscription.nextDueDate, create.body.items[0].value], [dayIn(0), 97]);
  const saved = await b.billing();
  assert.deepEqual([saved.subscription.trial, saved.previous.map(item => item.checkoutId)], [false, ['bill_card']]);
  b.gateway.sign(saved.subscription.checkoutId, { subscriptionId: 'subs_hoje' });
  const view = await b.nova('/api/billing/agency');
  assert.deepEqual([view.body.status, view.body.plan, view.body.blockedReason], ['Active', 'Starter', '']);
  assert.equal((await b.nova('/api/workspaces')).status, 200);
});

test('Link antigo pago depois do atual: a antiga é cancelada na API, o dinheiro entra no livro e o dono do graao é avisado', async t => {
  const b = await boot(t);
  await b.set({ status: 'Blocked', blockedReason: 'cancelled', everPaid: true });
  await subscribe(b, 'Starter');
  await subscribe(b, 'Growth');
  const saved = await b.billing();
  const [old, current] = [saved.previous[0].checkoutId, saved.subscription.checkoutId];
  await b.deliver(b.event('subscription.completed', current, { payment: { id: 'pay_unl', amount: 29700 } }));
  await b.deliver(b.event('subscription.completed', old, { payment: { id: 'pay_old', amount: 9700 } }));
  assert.deepEqual(b.removed(), [`subs_${old}`]);
  const after = await b.billing();
  assert.deepEqual([after.status, after.plan, after.subscription.checkoutId], ['Active', 'Growth', current]);
  const rows = await b.rows('platform');
  assert.deepEqual(rows.map(row => [row.key, row.amount_cents]).sort(), [['agency:platform:asaas:pay_old', 9700], ['agency:platform:asaas:pay_unl', 29700]]);
  assert.deepEqual(b.mails.map(mail => [mail.to, mail.key]), [['dona@graao.test', `agency-plan-twice-subs_${old}`]]);
  assert.match(b.mails[0].text, /R\$ 97/);
});

test('Recusa: quem nunca pagou é bloqueado com e-mail; quem já pagou fica em atraso com um e-mail por tentativa', async t => {
  const b = await boot(t);
  await b.set({ status: 'PlanRequired' });
  await subscribe(b, 'Growth');
  const { checkoutId } = (await b.billing()).subscription, subscriptionId = `subs_${checkoutId}`;
  await b.deliver(b.event('subscription.trial_started', checkoutId));
  await b.deliver(b.event('subscription.payment_failed', checkoutId));
  assert.deepEqual([(await b.billing()).status, (await b.billing()).blockedReason], ['Blocked', 'payment_failed']);
  assert.deepEqual(b.mails.map(mail => mail.key), [`agency-plan-blocked-${subscriptionId}-nova@agencia.test`]);
  await b.deliver(b.event('subscription.completed', checkoutId, { payment: { id: 'pay_1', amount: 29700 } }));
  const failed = b.event('subscription.payment_failed', checkoutId, { retryNumber: 2, payment: { id: 'pay_2' } });
  await b.deliver(failed, { id: 'evt_recusa' });
  await b.deliver(failed, { id: 'evt_recusa' });
  assert.equal((await b.billing()).status, 'PastDue');
  assert.equal((await b.nova('/api/workspaces')).status, 200, 'em atraso o acesso continua');
  assert.deepEqual(b.mails.map(mail => mail.key).slice(1), [`agency-plan-failed-${subscriptionId}-1-nova@agencia.test`]);
});

test('Convidado sem a permissão de configurações recebe 403; plano desconhecido é 400', async t => {
  const b = await boot(t);
  await b.store.change('agency-u1', state => {
    state.billing.status = 'PlanRequired';
    state.users.push({ id: 'm2', first: 'Con', last: 'Vidado', email: 'convidado@agencia.test', role: 'Agency User', loginEnabled: true });
  });
  const guest = b.as('convidado');
  assert.equal((await guest('/api/billing/agency/subscribe', { plan: 'Starter' })).status, 403);
  assert.equal((await guest('/api/billing/agency')).status, 403);
  assert.equal((await b.nova('/api/billing/agency/subscribe', { plan: 'Ouro' })).status, 400);
  assert.equal(b.calls('/checkouts').length, 0);
});

test('Mudar de plano: descer para o Starter com 5 subcontas ativas é recusado com subaccounts:2; subir troca no Asaas e libera na hora', async t => {
  const b = await boot(t);
  await b.set({ ...card('Active'), everPaid: true });
  await b.store.change('agency-u1', state => {
    for (let n = 1; n <= 6; n++) state.accounts[`ws-${n}`] = { name: `Cliente ${n}`, status: n === 6 ? 'Paused' : 'Active' };
  });
  b.gateway.setSubscription('subs_card', {});
  const refused = await b.nova('/api/billing/agency/change', { plan: 'Starter' });
  assert.deepEqual([refused.status, refused.body.code, refused.body.fit], [409, 'PLAN_DOES_NOT_FIT', ['subaccounts:2']]);
  const up = await b.nova('/api/billing/agency/change', { plan: 'Agency Pro' });
  assert.deepEqual([up.status, up.body.plan], [200, 'Agency Pro']);
  const [change] = b.gateway.calls.filter(call => call.method === 'PUT');
  assert.deepEqual([change.path, change.body.value], ['/subscriptions/subs_card', 497]);
  assert.equal((await b.billing()).subscription.plan, 'Agency Pro');
  assert.equal((await b.nova('/api/billing/agency/change', { plan: 'Agency Pro' })).status, 409, 'o mesmo plano');
  await b.set({ status: 'PlanRequired', subscription: null });
  assert.equal((await b.nova('/api/billing/agency/subscribe', { plan: 'Starter' })).body.code, 'PLAN_DOES_NOT_FIT', 'assinar também precisa caber');
});

test('Cancelar no teste e manter; cancelado de novo, a varredura cancela no Asaas 2 h antes do fim e bloqueia', async t => {
  const b = await boot(t);
  const ends = new Date(Date.now() + 10 * DAY).toISOString();
  await b.set(card('Trial', { trialEndsAt: ends }));
  const cancel = await b.nova('/api/billing/agency/cancel', {});
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  assert.equal(cancel.body.cancelAt, new Date(Date.parse(ends) - 2 * HOUR).toISOString());
  const keep = await b.nova('/api/billing/agency/keep', {});
  assert.deepEqual([keep.status, keep.body.cancelAt], [200, '']);
  assert.equal((await b.nova('/api/billing/agency/keep', {})).status, 409, 'nada a desfazer');
  await b.nova('/api/billing/agency/cancel', {});
  assert.equal((await b.nova('/api/workspaces')).status, 200, 'até a data tudo funciona');
  await b.sweep(new Date(Date.parse(ends) - HOUR));
  assert.deepEqual(b.removed(), ['subs_card']);
  const after = await b.billing();
  assert.deepEqual([after.status, after.blockedReason, after.cancelAt], ['Blocked', 'cancelled', '']);
  assert.equal((await b.nova('/api/workspaces')).body.code, 'AGENCY_BLOCKED');
  assert.deepEqual(b.mails.map(mail => mail.key), ['agency-plan-blocked-subs_card-nova@agencia.test']);
  assert.equal((await b.nova('/api/billing/agency/keep', {})).status, 409);
});

test('Cancelar sem a data da próxima cobrança pergunta ao Asaas', async t => {
  const b = await boot(t);
  await b.set({ ...card('Active'), everPaid: true });
  const next = dayAt(dayIn(20));
  b.gateway.setSubscription('subs_card', { checkoutSession: 'bill_card' });
  b.gateway.setPayment('pay_a', { subscription: 'subs_card', status: 'CONFIRMED', dueDate: dayIn(-10) });
  b.gateway.setPayment('pay_b', { subscription: 'subs_card', status: 'PENDING', dueDate: dayIn(20) });
  const cancel = await b.nova('/api/billing/agency/cancel', {});
  assert.equal(cancel.body.cancelAt, new Date(Date.parse(next) - 2 * HOUR).toISOString());
  b.gateway.subscriptions.delete('subs_card');
  await b.set({ cancelAt: '' });
  await b.store.change('agency-u1', state => { state.billing.subscription.nextChargeAt = ''; });
  assert.equal((await b.nova('/api/billing/agency/cancel', {})).status, 409);
});

test('Varredura: o teste antigo ganha o piso de 7 dias uma vez só, é bloqueado depois dele e não é bloqueado quando o gateway diz que há teste', async t => {
  const b = await boot(t);
  const t0 = new Date();
  await b.set({ status: 'Trial', trialEndsAt: new Date(t0.getTime() - DAY).toISOString(), subscription: null });
  const outra = b.as('outra');
  await outra('/api/agency');
  await b.set({ status: 'Trial', trialEndsAt: new Date(t0.getTime() + 2 * DAY).toISOString(), subscription: null }, 'agency-u3');
  await subscribe(b, 'Starter', outra);
  assert.equal(b.calls('/checkouts')[0].body.subscription.nextDueDate, dayIn(2), 'os dias que faltam');
  const pending = (await b.billing('agency-u3')).subscription;
  assert.deepEqual([pending.trialDays, (await outra('/api/workspaces')).status], [2, 200]);

  await b.sweep(t0);
  const floor = new Date(t0.getTime() + 7 * DAY).toISOString();
  assert.deepEqual([(await b.billing()).status, (await b.billing()).trialEndsAt, (await b.billing('agency-u3')).trialEndsAt], ['Trial', floor, floor]);
  await b.sweep(new Date(t0.getTime() + 2 * HOUR));
  assert.equal((await b.billing()).trialEndsAt, floor, 'a segunda passada não estende de novo');

  await b.sweep(new Date(t0.getTime() + 5 * DAY));
  const warned = b.mails.filter(mail => /acaba em/.test(mail.subject));
  assert.deepEqual(warned.map(mail => mail.to).sort(), ['nova@agencia.test', 'outra@agencia.test']);
  assert.match(warned[0].text, /escolha um plano/i);

  const gatewayEnd = dayAt(dayIn(20));
  b.gateway.sign(pending.checkoutId, { subscriptionId: 'subs_outra', paymentId: 'pay_outra' });
  b.gateway.setPayment('pay_outra', { dueDate: dayIn(20) });
  await b.sweep(new Date(t0.getTime() + 7 * DAY + HOUR));
  const [blocked, other] = [await b.billing(), await b.billing('agency-u3')];
  assert.deepEqual([blocked.status, blocked.blockedReason], ['Blocked', 'trial_ended']);
  assert.deepEqual([other.status, other.trialEndsAt, other.subscription.status], ['Trial', gatewayEnd, 'Trial']);
  assert.ok(b.mails.some(mail => mail.key === 'agency-plan-blocked-agency-u1-nova@agencia.test'));
  assert.ok(!b.mails.some(mail => mail.to === 'outra@agencia.test' && /bloque/i.test(mail.subject)));
});

test('Aviso 3 dias antes do fim do teste com cartão: data e valor da cobrança, enviado uma vez', async t => {
  const b = await boot(t);
  const t0 = new Date(), ends = new Date(t0.getTime() + 2.5 * DAY).toISOString();
  await b.set(card('Trial', { trialEndsAt: ends }));
  await b.sweep(t0);
  await b.sweep(new Date(t0.getTime() + 2 * HOUR));
  assert.equal(b.mails.length, 1);
  const [mail] = b.mails;
  assert.equal(mail.to, 'nova@agencia.test');
  assert.match(mail.subject, /acaba em 3 dias/);
  assert.ok(mail.text.includes(`No dia ${ddmm(ends)} cobramos R$ 297 no cartão`), mail.text);
  assert.equal((await b.billing()).warned.trial, `agency-trial-${ends}`);
});

test('A raiz vê a própria cobrança, não assina nem cancela, e a varredura não toca nela', async t => {
  const b = await boot(t);
  const root = b.as('root');
  const view = await root('/api/billing/agency');
  assert.deepEqual([view.status, view.body.status], [200, 'Exempt']);
  for (const op of ['subscribe', 'change', 'cancel', 'keep']) assert.equal((await root(`/api/billing/agency/${op}`, { plan: 'Starter' })).status, 409, op);
  const before = JSON.stringify({ ...(await b.store.load('agency')).billing, sweptAt: '', legacyFloorAt: '' });
  await b.sweep(new Date(Date.now() + 400 * DAY));
  assert.equal(JSON.stringify({ ...(await b.store.load('agency')).billing, sweptAt: '', legacyFloorAt: '' }), before);
  assert.equal(b.calls('/checkouts').length, 0);
});

test('O cron de /api/social/cron roda a varredura no máximo uma vez por hora', async t => {
  const b = await boot(t);
  const secret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron-plano-teste';
  t.after(() => { if (secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = secret; });
  const cron = () => b.send('/api/social/cron', undefined, { Authorization: 'Bearer cron-plano-teste' });
  assert.equal((await cron()).status, 200);
  const first = (await b.store.load('agency')).billing;
  assert.ok(first.sweptAt && first.legacyFloorAt);
  assert.equal((await cron()).status, 200);
  assert.equal((await b.store.load('agency')).billing.sweptAt, first.sweptAt);
  assert.equal(await b.sweep(new Date(Date.parse(first.sweptAt) + 30 * 60000)), false);
});

test('listAgencyBilling: só as agências, com cobrança, empresa e responsável, no SQLite e no Supabase', async () => {
  const store = createSqliteStore(':memory:');
  store.insert('agency', { billing: { status: 'Exempt' }, company: { name: 'graao' }, profile: { name: 'Dona', email: 'dona@graao.test' } });
  store.insert('agency-u1', { billing: { status: 'Trial' }, company: { name: 'Nova' }, profile: { name: 'Nova', email: 'nova@agencia.test' } });
  store.insert('demo', { profile: { name: 'Loja' } });
  assert.deepEqual(await store.listAgencyBilling(), [
    { id: 'agency', billing: { status: 'Exempt' }, company: { name: 'graao' }, profile: { name: 'Dona', email: 'dona@graao.test' } },
    { id: 'agency-u1', billing: { status: 'Trial' }, company: { name: 'Nova' }, profile: { name: 'Nova', email: 'nova@agencia.test' } }]);
  const asked = [];
  const request = async url => { asked.push(Object.fromEntries(url.searchParams)); return Response.json(asked.length === 1 ? [{ id: 'agency-u1', billing: { status: 'Trial' }, company: { name: 'Nova' }, profile: { name: 'Nova', email: 'n@a.test' } }] : []); };
  const supa = createSupabaseStore({ projectUrl: 'https://abc.supabase.co', publishableKey: 'pk', storageKey: 'a'.repeat(64), request });
  assert.deepEqual((await supa.listAgencyBilling()).map(row => row.id), ['agency-u1']);
  assert.equal(asked[0].select, 'id,billing:state->billing,company:state->company,profile:state->profile');
  assert.equal(asked[0].or, '(id.eq.agency,id.like.agency-*)');
});

// ---- Ajuste manual do dono do graao (página Plataforma) ----
test('Cortesia: cancela a assinatura viva no Asaas, libera o app e a varredura não bloqueia', async t => {
  const b = await boot(t);
  const root = b.as('root');
  await b.set(card('Trial', { trialEndsAt: new Date(Date.now() + 2 * DAY).toISOString() }));
  const out = await root('/api/platform/agencies/courtesy', { agencyId: 'agency-u1', plan: 'Agency Pro', reason: 'Parceiro do lançamento' });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual([out.body.agency.status, out.body.agency.plan, out.body.agency.courtesy], ['Courtesy', 'Agency Pro', { plan: 'Agency Pro', reason: 'Parceiro do lançamento' }]);
  assert.deepEqual(b.removed(), ['subs_card']);
  const saved = await b.billing();
  assert.deepEqual([saved.status, saved.subscription.status, saved.courtesy.by], ['Courtesy', 'Cancelled', 'dona@graao.test']);
  assert.equal((await b.nova('/api/workspaces')).status, 200);
  await b.sweep(new Date(Date.now() + 30 * DAY));
  assert.equal((await b.billing()).status, 'Courtesy');
  assert.equal(b.mails.length, 0);
  const rows = [...((await b.store.load('agency')).audit || []), ...((await b.store.audit.page('agency', {}))?.entries || [])];
  assert.ok(rows.some(row => row.action === 'Cortesia do plano' && /Parceiro do lançamento/.test(row.details || '')), 'a auditoria da raiz registra a cortesia');
});

test('Encerrar a cortesia bloqueia e a assinatura nova vem sem teste (Review Focus 4)', async t => {
  const b = await boot(t);
  const root = b.as('root');
  await b.set({ status: 'Courtesy', plan: 'Growth', courtesy: { plan: 'Growth', reason: 'teste', by: 'dona@graao.test', at: '' } });
  assert.equal((await root('/api/platform/agencies/end-courtesy', { agencyId: 'agency-u1' })).status, 200);
  const blocked = await b.nova('/api/workspaces');
  assert.deepEqual([blocked.status, blocked.body.code], [402, 'AGENCY_BLOCKED']);
  assert.deepEqual([(await b.billing()).blockedReason, (await b.billing()).courtesy], ['courtesy_ended', null]);
  await subscribe(b, 'Starter');
  const [create] = b.calls('/checkouts');
  assert.deepEqual([create.body.subscription.nextDueDate, create.body.billingTypes], [dayIn(0), ['CREDIT_CARD']]);
  assert.equal((await root('/api/platform/agencies/end-courtesy', { agencyId: 'agency-u1' })).status, 409, 'já não está em cortesia');
});

test('Plataforma das agências: só o dono do graao; motivo obrigatório; a lista mascara o celular', async t => {
  const b = await boot(t);
  const root = b.as('root');
  await b.set({ status: 'Trial', trialEndsAt: new Date(Date.now() + 5 * DAY).toISOString(), phone: '5531981234567', phoneVerifiedAt: new Date().toISOString() });
  assert.equal((await b.nova('/api/platform/agencies')).status, 404);
  assert.equal((await b.nova('/api/platform/agencies/courtesy', { agencyId: 'agency-u1', plan: 'Growth', reason: 'eu mesma' })).status, 404);
  assert.equal((await root('/api/platform/agencies/courtesy', { agencyId: 'agency-u1', plan: 'Growth', reason: '  ' })).status, 400);
  assert.equal((await root('/api/platform/agencies/courtesy', { agencyId: 'agency-u1', plan: 'Ouro', reason: 'parceiro' })).status, 400);
  assert.equal((await root('/api/platform/agencies/courtesy', { agencyId: 'agency', plan: 'Growth', reason: 'parceiro' })).status, 409);
  assert.equal((await root('/api/platform/agencies/courtesy', { agencyId: 'agency-nao-existe', plan: 'Growth', reason: 'parceiro' })).status, 404);
  const list = await root('/api/platform/agencies');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.agencies.map(row => [row.id, row.status, row.phone, row.email]), [['agency-u1', 'Trial', '•••• 4567', 'nova@agencia.test']]);
  assert.doesNotMatch(JSON.stringify(list.body), /5531981234567/);
  assert.equal((await b.billing()).status, 'Trial', 'nada mudou com os pedidos recusados');
});

test('Reler do Asaas aplica a leitura; sem assinatura é 409', async t => {
  const b = await boot(t);
  const root = b.as('root');
  await b.set({ status: 'PlanRequired' });
  assert.equal((await root('/api/platform/agencies/resync', { agencyId: 'agency-u1' })).status, 409);
  await subscribe(b, 'Growth');
  const { checkoutId } = (await b.billing()).subscription;
  const ends = dayAt(dayIn(15));
  b.gateway.sign(checkoutId, { subscriptionId: 'subs_resync' });
  const out = await root('/api/platform/agencies/resync', { agencyId: 'agency-u1' });
  assert.deepEqual([out.status, out.body.gateway, out.body.effect, out.body.agency.status, out.body.agency.trialEndsAt], [200, 'TRIAL', 'trial', 'Trial', ends]);
});

// ---- O que muda com o Asaas: link de 24 horas, fatura em aberto e o prazo de 24 dias ----
test('Link de 24 horas vencido: a tela não mostra mais o link e assinar de novo gera outro', async t => {
  const b = await boot(t);
  await b.set({ status: 'PlanRequired' });
  const url = await subscribe(b, 'Growth');
  assert.equal((await b.nova('/api/billing/agency')).body.pending.url, url);
  await b.store.change('agency-u1', state => { state.billing.subscription.expiresAt = new Date(Date.now() - 1000).toISOString(); });
  assert.equal((await b.nova('/api/billing/agency')).body.pending, null);
  assert.notEqual(await subscribe(b, 'Growth'), url);
});

test('Atrasada: a agência vê a fatura para pagar com outro cartão; 24 dias depois a varredura cancela no Asaas e bloqueia', async t => {
  const b = await boot(t);
  await b.set({ ...card('Active'), everPaid: true });
  b.gateway.setSubscription('subs_card', { checkoutSession: 'bill_card' });
  await b.deliver(b.event('subscription.payment_failed', 'bill_card', { subscriptionId: 'subs_card', payment: { id: 'pay_late' } }));
  const view = (await b.nova('/api/billing/agency')).body;
  assert.deepEqual([view.status, view.payUrl], ['PastDue', 'https://www.asaas.com/i/pay_late']);
  assert.match(b.mails.at(-1).text, /https:\/\/www\.asaas\.com\/i\/pay_late/);
  const since = Date.parse((await b.billing()).failures[0].at);
  await b.sweep(new Date(since + 23 * DAY));
  assert.deepEqual([(await b.billing()).status, b.removed()], ['PastDue', []]);
  await b.sweep(new Date(since + 24 * DAY + HOUR));
  const after = await b.billing();
  assert.deepEqual([after.status, after.blockedReason, after.subscription.status, b.removed()], ['Blocked', 'payment_failed', 'Cancelled', ['subs_card']]);
  assert.equal((await b.nova('/api/billing/agency')).body.payUrl, '', 'a fatura de uma assinatura cancelada não vale mais');
});

test('Bloqueada por falta de pagamento, assinar de novo troca a assinatura que seguia cobrando', async t => {
  const b = await boot(t);
  await b.set({ ...card('Blocked'), blockedReason: 'payment_failed', blockedAt: new Date().toISOString() });
  await b.store.change('agency-u1', state => { state.billing.subscription.status = 'Trial'; });
  b.gateway.setSubscription('subs_card', { checkoutSession: 'bill_card' });
  await subscribe(b, 'Starter');
  const saved = await b.billing();
  assert.deepEqual([b.removed(), saved.previous.map(item => [item.subscriptionId, item.status])], [['subs_card'], [['subs_card', 'Cancelled']]]);
  await b.deliver(b.event('subscription.cancelled', 'bill_card', { subscriptionId: 'subs_card' }));
  assert.equal((await b.billing()).subscription.checkoutId, saved.subscription.checkoutId, 'o aviso da antiga não mexe na nova');
});
