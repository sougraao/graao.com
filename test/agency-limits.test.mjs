// Limites dos planos da agência (desenho de 30/11, seção 5.4, tabela de 09/12/2026): a trava fica no servidor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apiLimiter, planCommand, requirePlan } from '../agency-billing-model.mjs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';

const paid = plan => ({ status: 'Active', plan, subscription: { id: 'subs_x', status: 'Active' } });
const refusal = (fn, feature, needs) => assert.throws(fn, error => {
  assert.deepEqual([error.status, error.code, error.feature, error.needs], [403, 'PLAN_LIMIT', feature, needs]);
  return true;
});

test('requirePlan: subcontas e usuários contam o que já existe e recusam o próximo acima do limite', () => {
  requirePlan(paid('Starter'), 'subaccount', { usage: { subaccounts: 2 } });
  refusal(() => requirePlan(paid('Starter'), 'subaccount', { usage: { subaccounts: 3 } }), 'subaccount', 'Growth');
  refusal(() => requirePlan(paid('Growth'), 'subaccount', { usage: { subaccounts: 15 } }), 'subaccount', 'Agency Pro');
  // Acima do Agency Pro não há plano no site: é o sob medida.
  refusal(() => requirePlan(paid('Agency Pro'), 'subaccount', { usage: { subaccounts: 50 } }), 'subaccount', 'Enterprise');
  requirePlan(paid('Starter'), 'user', { usage: { users: 9 } });
  refusal(() => requirePlan(paid('Starter'), 'user', { usage: { users: 10 } }), 'user', 'Growth');
});

test('requirePlan: apps com a marca e repasse a partir do Growth; modo SaaS e criação pela API só no Agency Pro', () => {
  for (const feature of ['desktop', 'mobile', 'rebilling']) {
    refusal(() => requirePlan(paid('Starter'), feature), feature, 'Growth');
    requirePlan(paid('Growth'), feature);
  }
  for (const feature of ['saas', 'apiCreate']) {
    refusal(() => requirePlan(paid('Starter'), feature), feature, 'Agency Pro');
    refusal(() => requirePlan(paid('Growth'), feature), feature, 'Agency Pro');
    requirePlan(paid('Agency Pro'), feature);
  }
});

test('requirePlan: a raiz não tem limite, o teste antigo vale Agency Pro e plano vazio vale Starter', () => {
  requirePlan({ status: 'Exempt' }, 'saas', { usage: { subaccounts: 900 } });
  requirePlan({ status: 'Exempt' }, 'subaccount', { usage: { subaccounts: 900 } });
  requirePlan({ status: 'Trial', subscription: null, plan: '' }, 'saas');
  requirePlan({ status: 'Trial', subscription: null }, 'subaccount', { usage: { subaccounts: 49 } });
  refusal(() => requirePlan({ status: 'Active', plan: '' }, 'desktop'), 'desktop', 'Growth');
  refusal(() => requirePlan({ status: 'Trial', plan: 'Starter', subscription: { trial: true, status: 'Trial' } }, 'saas'), 'saas', 'Agency Pro');
  // Feature vazia (comando que não liga nada) passa sempre.
  requirePlan(paid('Starter'), '');
});

test('requirePlan: a mensagem diz o limite do plano atual e o plano que resolve', () => {
  assert.throws(() => requirePlan(paid('Starter'), 'subaccount', { usage: { subaccounts: 3 } }), /Starter.*3 subcontas.*Growth/);
  assert.throws(() => requirePlan(paid('Agency Pro'), 'subaccount', { usage: { subaccounts: 50 } }), /Agency Pro.*50 subcontas.*sob medida/);
  assert.throws(() => requirePlan(paid('Growth'), 'saas'), /Agency Pro/);
});

test('planCommand: só ligar e criar travam; desligar nunca', () => {
  const agency = {
    accounts: { a: { status: 'Active' }, b: { status: 'Paused' }, c: { status: 'Closed', trash: { status: 'Active' } }, d: { status: 'Closed', trash: { status: 'Paused' } } },
    users: [{ id: 'u1' }]
  };
  const of = command => planCommand(agency, command);
  assert.equal(of({ type: 'saas-mode', data: { enabled: true } }), 'saas');
  assert.equal(of({ type: 'saas-mode', data: { enabled: false } }), '');
  assert.equal(of({ type: 'saas-suspension', data: { enabled: 'on', maxRetry: 3, retryEvery: 3 } }), 'saas');
  assert.equal(of({ type: 'saas-suspension', data: { enabled: false } }), '');
  assert.equal(of({ type: 'saas-account', id: 'a', data: { enabled: true } }), 'saas');
  assert.equal(of({ type: 'saas-account', id: 'a', data: { enabled: false } }), '');
  assert.equal(of({ type: 'saas-rebilling', data: {} }), 'rebilling');
  assert.equal(of({ type: 'rebill-account', id: 'a', data: { products: ['ai'] } }), 'rebilling');
  assert.equal(of({ type: 'rebill-account', id: 'a', data: { products: [] } }), '');
  assert.equal(of({ type: 'sub-feature', id: 'x', data: { account: 'a', field: 'rebill', value: true } }), 'rebilling');
  assert.equal(of({ type: 'sub-feature', id: 'x', data: { account: 'a', field: 'rebill', value: false } }), '');
  assert.equal(of({ type: 'sub-feature', id: 'x', data: { account: 'a', field: 'on', value: true } }), '');
  for (const type of ['desktop-app', 'desktop-app-publish']) assert.equal(of({ type, data: {} }), 'desktop');
  for (const type of ['mobile-app', 'mobile-app-icon', 'mobile-app-publish']) assert.equal(of({ type, data: {} }), 'mobile');
  assert.equal(of({ type: 'account-reactivate', id: 'b' }), 'subaccount');
  assert.equal(of({ type: 'account-reactivate', id: 'a' }), '', 'já ativa não soma');
  assert.equal(of({ type: 'account-meta', id: 'b', data: { status: 'Active' } }), 'subaccount');
  assert.equal(of({ type: 'account-meta', id: 'a', data: { status: 'Active' } }), '');
  assert.equal(of({ type: 'account-meta', id: 'a', data: { status: 'Paused' } }), '');
  assert.equal(of({ type: 'account-restore', id: 'c' }), 'subaccount', 'volta da lixeira ativa');
  assert.equal(of({ type: 'account-restore', id: 'd' }), '', 'volta da lixeira pausada');
  assert.equal(of({ type: 'save', key: 'users', data: { email: 'x@y.z' } }), 'user');
  assert.equal(of({ type: 'save', key: 'users', id: 'u1', data: { email: 'x@y.z' } }), '', 'editar não soma');
  assert.equal(of({ type: 'save', key: 'plans', data: {} }), '');
  assert.equal(of({ type: 'company', data: {} }), '');
});

test('apiLimiter: N chamadas por minuto por agência, e o minuto seguinte libera', () => {
  const wait = apiLimiter();
  const t0 = Date.parse('2026-12-09T12:00:00Z');
  for (let i = 0; i < 60; i++) assert.equal(wait('agency-a', 60, t0 + i), 0);
  assert.equal(wait('agency-a', 60, t0 + 30000), 30, 'segundos até liberar');
  assert.equal(wait('agency-b', 60, t0 + 100), 0, 'cada agência tem a sua conta');
  assert.equal(wait('agency-a', 60, t0 + 60001), 0);
  assert.equal(wait('agency-a', null, t0 + 60002), 0, 'sem limite (raiz)');
});

// ---- No servidor ----------------------------------------------------------------------------
const LINE = { number: '5500000000000', instance: 'graao-verify', secret: 'segredo-de-teste' };
const people = { root: { id: 'root-owner', email: 'dona@graao.test' }, nova: { id: 'u1', email: 'nova@agencia.test' } };

async function boot(t, billing) {
  const store = createSqliteStore(':memory:');
  const auth = {
    user: async req => people[req.headers['x-test-user']] || null,
    hasSession: req => Boolean(people[req.headers['x-test-user']]),
    session: async req => people[req.headers['x-test-user']] || null
  };
  const { server, host, ready } = makeServer({ store, auth, agencyOwnerId: 'root-owner', allowLocalAccess: false, port: 0, socialScheduler: false, phoneVerify: LINE });
  await ready;
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body, who = 'nova', headers = {}) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...(who && { 'x-test-user': who }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  assert.equal((await call('/api/agency')).status, 200);
  const set = fields => store.change('agency-u1', state => { Object.assign(state.billing, fields); });
  if (billing) await set(billing);
  const action = (type, data = {}, extra = {}, who) => call('/api/agency/action', { type, data, ...extra }, who);
  const create = name => call('/api/agency/accounts', { name });
  return { store, call, set, action, create };
}
const limited = (r, feature, needs) => {
  assert.equal(r.status, 403, JSON.stringify(r.body));
  assert.deepEqual([r.body.code, r.body.feature, r.body.needs], ['PLAN_LIMIT', feature, needs]);
};

test('Starter cria a 3ª subconta ativa e recusa a 4ª; reativar uma pausada acima do limite também é recusado', async t => {
  const s = await boot(t, paid('Starter'));
  const ids = [];
  for (const name of ['Um', 'Dois', 'Três']) {
    const r = await s.create(name);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    ids.push(r.body.result);
  }
  limited(await s.create('Quatro'), 'subaccount', 'Growth');
  assert.equal((await s.action('account-meta', { status: 'Paused' }, { id: ids[0] })).status, 200, 'pausar sempre pode');
  const quatro = await s.create('Quatro');
  assert.equal(quatro.status, 200, 'pausada não conta');
  limited(await s.action('account-reactivate', {}, { id: ids[0] }), 'subaccount', 'Growth');
  limited(await s.action('account-meta', { status: 'Active' }, { id: ids[0] }), 'subaccount', 'Growth');
  const agency = await s.store.load('agency-u1');
  assert.equal(agency.accounts[ids[0]].status, 'Paused', 'nada mudou');
});

test('Subir de plano em outra instância vale na hora para criar subconta (o plano não sai do cache)', async t => {
  const s = await boot(t, paid('Starter'));
  for (const name of ['Um', 'Dois', 'Três']) assert.equal((await s.create(name)).status, 200);
  limited(await s.create('Quatro'), 'subaccount', 'Growth');
  assert.equal((await s.call('/api/agency')).status, 200, 'a agência volta ao cache');
  // O aviso do AbacatePay gravou o Growth por outra instância: este servidor não soube.
  await s.set({ plan: 'Growth' });
  const r = await s.create('Quatro');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // A assinatura de subconta também lê o plano de novo: no Agency Pro ela passa da trava (e para no AbacatePay, que não
  // está conectado neste teste).
  limited(await s.call('/api/abacatepay/agency/subscribe', { workspace: r.body.result }), 'saas', 'Agency Pro');
  assert.equal((await s.call('/api/agency')).status, 200);
  await s.set({ plan: 'Agency Pro' });
  const sub = await s.call('/api/abacatepay/agency/subscribe', { workspace: r.body.result });
  assert.notEqual(sub.body?.code, 'PLAN_LIMIT', JSON.stringify(sub.body));
});

test('Starter recusa apps com a marca, repasse e modo SaaS; desligar o modo SaaS é aceito', async t => {
  const s = await boot(t, paid('Starter'));
  limited(await s.action('desktop-app', { appName: 'Minha Agência' }), 'desktop', 'Growth');
  limited(await s.action('desktop-app-publish'), 'desktop', 'Growth');
  limited(await s.action('mobile-app-publish'), 'mobile', 'Growth');
  limited(await s.action('saas-rebilling', { ai: 2 }), 'rebilling', 'Growth');
  limited(await s.action('saas-mode', { enabled: true }), 'saas', 'Agency Pro');
  const off = await s.action('saas-mode', { enabled: false });
  assert.equal(off.status, 200, JSON.stringify(off.body));
});

test('Growth recusa o modo SaaS e a assinatura de subconta com o Agency Pro como saída', async t => {
  const s = await boot(t, paid('Growth'));
  limited(await s.action('saas-mode', { enabled: true }), 'saas', 'Agency Pro');
  const sub = (await s.create('Cliente')).body.result;
  limited(await s.call('/api/abacatepay/agency/subscribe', { workspace: sub }), 'saas', 'Agency Pro');
  const desktop = await s.action('desktop-app', { appName: 'Minha Agência' });
  assert.notEqual(desktop.status, 403, JSON.stringify(desktop.body));
});

test('Agency Pro, o teste antigo e a raiz ligam o modo SaaS', async t => {
  for (const billing of [paid('Agency Pro'), { status: 'Trial', plan: '', subscription: null, trialEndsAt: new Date(Date.now() + 86400000 * 5).toISOString() }]) {
    const s = await boot(t, billing);
    const r = await s.action('saas-mode', { enabled: true });
    assert.equal(r.status, 200, `${billing.status}: ${JSON.stringify(r.body)}`);
  }
  const s = await boot(t);
  const root = await s.action('saas-mode', { enabled: true }, {}, 'root');
  assert.equal(root.status, 200, JSON.stringify(root.body));
});

test('Usuários: Starter tem 10 com o dono; o 11º é recusado e editar quem já existe segue', async t => {
  const s = await boot(t, paid('Starter'));
  await s.store.change('agency-u1', state => {
    for (let i = 0; i < 9; i++) state.users.push({ id: `m${i}`, first: 'Pessoa', last: String(i), email: `p${i}@agencia.test`, role: 'Agency User', loginEnabled: true });
  });
  const data = { first: 'Nova', last: 'Pessoa', email: 'nova.pessoa@agencia.test', role: 'Agency User' };
  limited(await s.action('save', data, { key: 'users' }), 'user', 'Growth');
  const edit = await s.action('save', { first: 'Pessoa', last: 'Zero', email: 'p0@agencia.test', role: 'Agency User' }, { key: 'users', id: 'm0' });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
});

test('API: o Starter faz 60 chamadas por minuto; a 61ª recebe 429', async t => {
  const s = await boot(t, paid('Starter'));
  const key = await s.action('api-key', { name: 'Integração' });
  assert.equal(key.status, 200, JSON.stringify(key.body));
  const auth = { Authorization: `Bearer ${key.body.result.secret}` };
  for (let i = 0; i < 60; i++) {
    const r = await s.call('/api/v1/subaccounts', undefined, null, auth);
    assert.equal(r.status, 200, `chamada ${i + 1}: ${JSON.stringify(r.body)}`);
  }
  const over = await s.call('/api/v1/subaccounts', undefined, null, auth);
  assert.equal(over.status, 429);
  assert.equal(over.body.code, 'RATE_LIMIT');
  assert.ok(over.body.retryAfter > 0 && over.body.retryAfter <= 60);
});

test('Despublicar os apps nunca é travado e devolve o Starter às escolhas de quem já publicou', async t => {
  const s = await boot(t, paid('Growth'));
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal((await s.action('desktop-app', { icon: PNG })).status, 200);
  assert.equal((await s.action('desktop-app-publish')).status, 200);
  assert.equal((await s.action('mobile-app-icon', { icon: PNG })).status, 200);
  assert.equal((await s.action('mobile-app-publish')).status, 200);
  assert.deepEqual((await s.call('/api/billing/agency')).body.fit.Starter, ['desktop', 'mobile']);
  // Mesmo num plano que não tem os apps, tirar do ar é aceito.
  await s.set({ plan: 'Starter' });
  for (const type of ['desktop-app-unpublish', 'mobile-app-unpublish']) {
    assert.equal(planCommand({}, { type }), '', type);
    const r = await s.action(type);
    assert.equal(r.status, 200, `${type} ${JSON.stringify(r.body)}`);
  }
  assert.deepEqual((await s.call('/api/billing/agency')).body.fit.Starter, []);
});
