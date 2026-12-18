import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { blank } from '../model.mjs';
import { publicBilling } from '../agency-billing-model.mjs';
import { hash } from '../agency-model.mjs';

const WS = '11111111-2222-4333-8444-555555555555';
const PAGE = '66666666-7777-4888-9999-aaaaaaaaaaaa';
const people = {
  root: { id: 'root-owner', email: 'dona@graao.test' },
  nova: { id: 'u1', email: 'nova@agencia.test' },
  convidado: { id: 'u2', email: 'convidado@agencia.test' }
};

const LINE = { number: '5500000000000', instance: 'graao-verify', secret: 'segredo-de-teste' };

async function boot(t, options = {}) {
  const store = createSqliteStore(':memory:');
  const auth = {
    user: async req => people[req.headers['x-test-user']] || null,
    hasSession: req => Boolean(people[req.headers['x-test-user']]),
    session: async req => people[req.headers['x-test-user']] || null
  };
  const { server, host, ready } = makeServer({ store, auth, agencyOwnerId: 'root-owner', allowLocalAccess: false, port: 0, socialScheduler: false, phoneVerify: LINE, ...options });
  await ready;
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const get = async (path, who, headers = {}) => {
    const r = await fetch(base + path, { headers: { ...(who && { 'x-test-user': who }), ...headers } });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const post = async (path, body, who) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...(who && { 'x-test-user': who }) }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { store, get, post };
}

test('Agência nova fica fechada até confirmar o celular, mas vê a própria tela de agência', async t => {
  const { get } = await boot(t);
  const agency = await get('/api/agency', 'nova');
  assert.equal(agency.status, 200, JSON.stringify(agency.body));
  assert.equal(agency.body.billing.status, 'Unverified');
  assert.equal(agency.body.gate?.code, 'PHONE_REQUIRED', 'a tela da agência diz ao app para mostrar a confirmação');
  const blocked = await get('/api/workspaces', 'nova');
  assert.equal(blocked.status, 402);
  assert.equal(blocked.body.code, 'PHONE_REQUIRED');
  assert.equal(blocked.body.billing.status, 'Unverified');
});

test('A agência do graao é isenta e segue aberta', async t => {
  const { get } = await boot(t);
  const workspaces = await get('/api/workspaces', 'root');
  assert.equal(workspaces.status, 200, JSON.stringify(workspaces.body));
  assert.equal((await get('/api/agency', 'root')).body.billing.status, 'Exempt');
});

test('Convidado de agência ainda não ativada recebe o aviso do responsável', async t => {
  const { store, get } = await boot(t);
  await get('/api/agency', 'nova');
  await store.change('agency-u1', state => {
    state.users.push({ id: 'm2', first: 'Con', last: 'Vidado', email: 'convidado@agencia.test', role: 'Agency User', loginEnabled: true });
  });
  const denied = await get('/api/workspaces', 'convidado');
  assert.equal(denied.status, 402);
  assert.equal(denied.body.code, 'AGENCY_NOT_ACTIVE');
  assert.equal(denied.body.error, 'A agência ainda não foi ativada pelo responsável.');
});

test('Página pública de subconta de agência sem celular confirmado continua no ar', async t => {
  const { store, get } = await boot(t);
  await get('/api/agency', 'nova');
  const page = { id: PAGE, name: 'Oferta', active: true, slug: 'oferta', blocks: [] };
  await store.insert(WS, { ...blank(), agencyId: 'agency-u1', pages: [page] });
  await store.change('agency-u1', state => { state.accounts[WS] = { name: 'Cliente', status: 'Active' }; });
  const view = await get(`/api/view/p/${WS}/${PAGE}`);
  assert.equal(view.status, 200, JSON.stringify(view.body));
});

// Põe a agência de teste no estado pedido e dá a ela uma chave de API.
async function withKey(store, get, status) {
  await get('/api/agency', 'nova');
  const secret = 'go_chave-de-teste';
  await store.change('agency-u1', state => {
    state.billing.status = status;
    state.apiKeys.push({ id: 'k1', name: 'Teste', hash: hash(secret), last4: 'este', created: '', lastUsed: '' });
    state.accounts[WS] = { name: 'Cliente', status: 'Active' };
  });
  await store.insert(WS, { ...blank(), agencyId: 'agency-u1' });
  return { Authorization: `Bearer ${secret}` };
}

test('Convidado de agência esperando o plano também recebe o aviso do responsável', async t => {
  const { store, get } = await boot(t);
  await get('/api/agency', 'nova');
  await store.change('agency-u1', state => {
    state.billing.status = 'PlanRequired';
    state.users.push({ id: 'm2', first: 'Con', last: 'Vidado', email: 'convidado@agencia.test', role: 'Agency User', loginEnabled: true });
  });
  const denied = await get('/api/workspaces', 'convidado');
  assert.deepEqual([denied.status, denied.body.code], [402, 'AGENCY_NOT_ACTIVE']);
  await store.change('agency-u1', state => { state.billing.status = 'Blocked'; });
  const blocked = await get('/api/workspaces', 'convidado');
  assert.deepEqual([blocked.status, blocked.body.code, blocked.body.error], [402, 'AGENCY_BLOCKED', 'A agência está bloqueada. Fale com o responsável.']);
});

test('Agência esperando o plano recebe PLAN_REQUIRED', async t => {
  const { store, get } = await boot(t);
  await get('/api/agency', 'nova');
  await store.change('agency-u1', state => { state.billing.status = 'PlanRequired'; });
  const denied = await get('/api/workspaces', 'nova');
  assert.deepEqual([denied.status, denied.body.code, denied.body.error], [402, 'PLAN_REQUIRED', 'Escolha o plano e cadastre o cartão para começar o teste grátis.']);
});

test('Chave de API de agência bloqueada ou sem plano recebe 402; a da raiz segue', async t => {
  const { store, get } = await boot(t);
  const headers = await withKey(store, get, 'Blocked');
  const blocked = await get('/api/v1/subaccounts', null, headers);
  assert.deepEqual([blocked.status, blocked.body.code], [402, 'AGENCY_BLOCKED']);
  await store.change('agency-u1', state => { state.billing.status = 'PlanRequired'; });
  assert.equal((await get('/api/v1/subaccounts', null, headers)).body.code, 'PLAN_REQUIRED');
  await store.change('agency-u1', state => { state.billing.status = 'Active'; });
  assert.equal((await get('/api/v1/subaccounts', null, headers)).status, 200);
});

test('Formulário público da subconta de agência bloqueada continua respondendo', async t => {
  const { store, get } = await boot(t);
  await get('/api/agency', 'nova');
  const page = { id: PAGE, name: 'Oferta', active: true, slug: 'oferta', blocks: [] };
  await store.insert(WS, { ...blank(), agencyId: 'agency-u1', pages: [page] });
  await store.change('agency-u1', state => { state.billing.status = 'Blocked'; state.accounts[WS] = { name: 'Cliente', status: 'Active' }; });
  assert.equal((await get(`/api/view/p/${WS}/${PAGE}`)).status, 200);
});

test('O comando billing-plan não existe mais', async t => {
  const { get, post } = await boot(t, { phoneVerify: { number: '', instance: '', secret: '' } });
  await get('/api/agency', 'nova');
  const refused = await post('/api/agency/action', { type: 'billing-plan', data: { plan: 'Starter' } }, 'nova');
  assert.notEqual(refused.status, 200);
});

test('Na Vercel, sem Asaas na raiz, o primeiro login responde SIGNUP_CLOSED', async t => {
  const { get } = await boot(t, { platformEnv: { VERCEL: '1' } });
  const closed = await get('/api/agency', 'nova');
  assert.deepEqual([closed.status, closed.body.code], [503, 'SIGNUP_CLOSED']);
  assert.equal((await get('/api/agency', 'root')).status, 200);
});

test('Sem a linha de confirmação, a agência que já existe segue aberta', async t => {
  const { store, get } = await boot(t, { phoneVerify: { number: '', instance: '', secret: '' } });
  const agency = await get('/api/agency', 'nova');
  assert.equal(agency.status, 200, JSON.stringify(agency.body));
  assert.equal((await store.load('agency-u1')).billing.status, 'Unverified');
  assert.equal(agency.body.gate, null);
  const list = await get('/api/workspaces', 'nova');
  assert.equal(list.status, 200, JSON.stringify(list.body));
});

test('Sem a linha de confirmação no ar, o cadastro de agência nova fica fechado', async t => {
  const { store, get } = await boot(t, { phoneVerify: { number: '', instance: '', secret: '' }, signupOpen: false });
  const closed = await get('/api/agency', 'nova');
  assert.equal(closed.status, 503);
  assert.equal(closed.body.code, 'SIGNUP_CLOSED');
  await assert.rejects(async () => store.load('agency-u1'), /not found/i, 'nenhuma agência foi criada');
  const root = await get('/api/agency', 'root');
  assert.equal(root.status, 200, 'a agência do graao continua entrando');
});

test('A cobrança pública não mostra o celular inteiro', () => {
  const view = publicBilling({ status: 'Trial', trialEndsAt: '2026-12-16T12:00:00.000Z', extended: false, plan: 'Starter', phone: '5531981234567', subscription: { id: 'sub_x', status: 'ACTIVE', planId: 'starter', nextChargeAt: '2027-01-01', cancelAt: '', secret: 'x' }, verify: { hash: 'h' } }, new Date('2026-12-13T12:00:00Z'));
  assert.deepEqual(view, { status: 'Trial', trialEndsAt: '2026-12-16T12:00:00.000Z', extended: false, daysLeft: 3, plan: 'Starter', phone: '•••• 4567',
    subscription: { status: 'ACTIVE', planId: 'starter', nextChargeAt: '2027-01-01', cancelAt: '' },
    effectivePlan: 'Starter', cancelAt: '', nextChargeAt: '2027-01-01', blockedReason: '', everPaid: false, payUrl: '', courtesy: null });
});
