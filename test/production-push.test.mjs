import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { makeServer } from '../server.mjs';
import { vapidKeys } from '../web-push.mjs';
import { AGENCY_ID, blankAgency, productionPushAdd, productionPushGone } from '../agency-model.mjs';
import { createSqliteStore } from '../storage.mjs';

// Spec 9 e critério 13.12: uma inscrição por pessoa vale para a agência inteira.
const b64u = buffer => Buffer.from(buffer).toString('base64url');
let seq = 0;
function device(tail = `d${++seq}`) {
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, subscription: { endpoint: `https://push.example.test/send/${tail}`, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } } };
}
function decrypt(body, { ecdh, auth }) {
  const salt = body.subarray(0, 16), idlen = body[20], server = body.subarray(21, 21 + idlen), data = body.subarray(21 + idlen);
  const shared = ecdh.computeSecret(server);
  const ikm = Buffer.from(hkdfSync('sha256', shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), server]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).subarray(0, -1).toString('utf8');
}
const due = '2027-12-15T13:00:00.000Z';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function setup(t, options = {}) {
  const pushed = [], keys = vapidKeys();
  const pushRequest = async (endpoint, options) => { pushed.push({ endpoint, body: options.body }); return { ok: !endpoint.endsWith('/gone'), status: endpoint.endsWith('/gone') ? 410 : 201 }; };
  const { server, host } = makeServer({ dbPath: ':memory:', port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, pushRequest, pushEnv: { WEB_PUSH_PUBLIC_KEY: keys.publicKey, WEB_PUSH_PRIVATE_KEY: keys.privateKey }, ...options });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections?.(); }));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body, headers = {}) => {
    const r = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  await call('/api/state?workspace=demo');
  const as = id => (id ? { 'X-Go-User': id } : {});
  const user = async (role, extra = {}) => (await call('/api/agency/action', { type: 'save', key: 'users', data: { first: role, last: 'X', email: `${++seq}@example.test`, role, ...extra } })).body.result;
  const subscribe = async (phone, userId) => call('/api/production/push', { action: 'subscribe', subscription: phone.subscription, app: 'agency' }, as(userId));
  const demand = async (workspace, data, userId) => call(`/api/action?workspace=${workspace}`, { type: 'demand-save', data: { title: 'Post de Natal', flowId: 'flow-general', due, ...data } }, as(userId));
  const got = async (phone, count = 1) => {
    for (let i = 0; i < 100 && pushed.filter(row => row.endpoint === phone.subscription.endpoint).length < count; i++) await pause(20);
    return pushed.filter(row => row.endpoint === phone.subscription.endpoint).map(row => JSON.parse(decrypt(row.body, phone)));
  };
  const outra = (await call('/api/agency/accounts', { name: 'Outra Loja' })).body.result;
  return { call, user, subscribe, demand, got, outra, pushed };
}

test('Uma inscrição recebe avisos de duas subcontas', async t => {
  const { user, subscribe, demand, got, outra } = await setup(t);
  const bia = await user('Agency User');
  const phone = device();
  assert.equal((await subscribe(phone, bia)).status, 200);
  assert.equal((await demand('demo', { people: { 'gen-briefing': bia } })).status, 200);
  assert.equal((await demand(outra, { title: 'Banner', people: { 'gen-briefing': bia } })).status, 200);
  const list = await got(phone, 2);
  assert.deepEqual(list.map(row => row.title).sort(), ['Sua vez: Banner', 'Sua vez: Post de Natal']);
  assert.ok(list.some(row => row.url.startsWith(`/app?workspace=${outra}#production/`)));
});

test('Quem perdeu a Produção na subconta não recebe', async t => {
  const { user, subscribe, demand, got, outra, pushed } = await setup(t);
  const lia = await user('Account User', { accounts: ['demo'], production: true });
  const phone = device();
  await subscribe(phone, lia);
  await demand(outra, { people: { 'gen-briefing': lia } });
  await demand('demo', { title: 'Na demo', people: { 'gen-briefing': lia } });
  const list = await got(phone, 1);
  await pause(150);
  assert.deepEqual(list.map(row => row.title), ['Sua vez: Na demo']);
  assert.equal(pushed.filter(row => row.endpoint === phone.subscription.endpoint).length, 1);
});

test('O dono recebe pelo personId owner', async t => {
  const { user, subscribe, demand, got } = await setup(t);
  const bia = await user('Agency User');
  const phone = device();
  await subscribe(phone);
  assert.equal((await demand('demo', { owner: 'owner' }, bia)).status, 200);
  assert.deepEqual((await got(phone)).map(row => row.title), ['Sua vez: Post de Natal']);
});

test('410 tira o aparelho da lista', async t => {
  const { call, subscribe, demand, user, pushed } = await setup(t);
  const bia = await user('Agency User');
  const gone = device('gone'), kept = device();
  await subscribe(gone);
  await subscribe(kept);
  await demand('demo', { owner: 'owner' }, bia);
  for (let i = 0; i < 100 && pushed.length < 2; i++) await pause(20);
  let left = [];
  for (let i = 0; i < 100; i++) {
    const on = async phone => (await call('/api/production/push', { action: 'status', endpoint: phone.subscription.endpoint })).body.on;
    left = [await on(gone), await on(kept)];
    if (!left[0]) break;
    await pause(20);
  }
  assert.deepEqual(left, [false, true]);
});

test('Falha ao gravar a agência num aviso não perde os outros itens do lote', async t => {
  // Os itens saem da fila antes do envio (workflow-outbox-take): um erro no meio do lote não pode levar os seguintes junto.
  const raw = createSqliteStore(':memory:');
  let failAgency = false;
  const store = new Proxy(raw, { get(target, key) {
    if (key === 'change') return (id, ...rest) => {
      if (failAgency && id === AGENCY_ID) { failAgency = false; return Promise.reject(new Error('Supabase fora do ar')); }
      return target.change(id, ...rest);
    };
    const value = target[key];
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  const { user, subscribe, demand, got } = await setup(t, { store });
  const bia = await user('Agency User'), caio = await user('Agency User');
  await subscribe(device('gone'), bia);
  const phone = device();
  await subscribe(phone, caio);
  // Um aviso da Bia já na fila: o aparelho dela responde 410 e tirar o aparelho grava a agência, que falha.
  await raw.change('demo', s => { s.workflowOutbox = [...(s.workflowOutbox || []), { kind: 'production-push', personId: bia, title: 'Sua vez: Antiga', body: 'x', url: '/app', tag: 'x' }]; });
  failAgency = true;
  assert.equal((await demand('demo', { people: { 'gen-briefing': caio } })).status, 200);
  assert.deepEqual((await got(phone)).map(row => row.title), ['Sua vez: Post de Natal']);
});

test('Menção no Chat interno chega ao aparelho de quem foi citado e lê o chat', async t => {
  const { call, user, subscribe, got, pushed } = await setup(t);
  await call('/api/agency/action', { type: 'profile', data: { first: 'Dona', last: 'Ana', email: 'ana@example.test', handle: 'ana' } });
  const diana = await user('Account User', { accounts: ['demo'], permissionMode: 'restricted', permissions: ['team-chat'], handle: 'diana' });
  const caio = await user('Account User', { accounts: ['demo'], permissionMode: 'restricted', permissions: ['conversations'], handle: 'caio' });
  const dianaPhone = device(), caioPhone = device();
  await subscribe(dianaPhone, diana);
  await subscribe(caioPhone, caio);
  // A marca para o Caio é forjada: ele não lê o Chat interno, então a menção vira texto e o aviso não sai.
  const sent = await call('/api/action?workspace=demo', { type: 'team-message', data: { body: `@diana confere? @[caio](pessoa:${caio}) também` } });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.deepEqual((await got(dianaPhone)).map(row => [row.title, row.url]), [['Dona Ana mencionou você no Chat interno', '/app?workspace=demo#conversations']]);
  await pause(150);
  assert.equal(pushed.filter(row => row.endpoint === caioPhone.subscription.endpoint).length, 0);
});

test('Aviso de menção do chat na fila só sai para quem ainda lê o Chat interno', async t => {
  const raw = createSqliteStore(':memory:');
  const { call, user, subscribe, got, pushed } = await setup(t, { store: raw });
  const bia = await user('Agency User');
  const lia = await user('Account User', { accounts: ['demo'], permissionMode: 'restricted', permissions: ['conversations', 'production'] }); // Produção sim, Chat interno não
  const biaPhone = device(), liaPhone = device();
  await subscribe(biaPhone, bia);
  await subscribe(liaPhone, lia);
  // Avisos gravados antes de o dono tirar o Chat interno da Lia: o servidor confere de novo na hora de mandar.
  const item = personId => ({ kind: 'chat-push', personId, title: 'Dona mencionou você no Chat interno', body: 'oi', url: '/app?workspace=demo#conversations', tag: `chat-${personId}` });
  await raw.change('demo', s => { s.workflowOutbox = [...(s.workflowOutbox || []), item(lia), item(bia)]; });
  assert.equal((await call('/api/action?workspace=demo', { type: 'team-message', data: { body: 'bom dia' } })).status, 200);
  assert.deepEqual((await got(biaPhone)).map(row => row.body), ['oi']);
  await pause(150);
  assert.equal(pushed.filter(row => row.endpoint === liaPhone.subscription.endpoint).length, 0);
});

test('Inscrição de mensagens da subconta não recebe production-push', async t => {
  const { call, user, subscribe, demand, got, pushed } = await setup(t);
  const bia = await user('Agency User');
  const team = device(), mine = device();
  assert.equal((await call('/api/push/subscribe?workspace=demo', { subscription: team.subscription, app: 'agency' })).status, 200);
  await subscribe(mine);
  await demand('demo', { owner: 'owner' }, bia);
  await got(mine);
  await pause(150);
  assert.equal(pushed.filter(row => row.endpoint === team.subscription.endpoint).length, 0);
});

test('A resposta da agência não traz os aparelhos; desligar tira o aparelho', async t => {
  const { call, subscribe } = await setup(t);
  const phone = device();
  await subscribe(phone);
  const agency = (await call('/api/agency')).body.agency;
  assert.equal('productionPush' in agency, false);
  assert.equal((await call('/api/production/push', { action: 'status', endpoint: phone.subscription.endpoint })).body.on, true);
  assert.equal((await call('/api/production/push', { action: 'subscribe', subscription: { endpoint: 'x' } })).status, 400);
  assert.equal((await call('/api/production/push', { action: 'unsubscribe', endpoint: phone.subscription.endpoint })).body.removed, true);
  assert.equal((await call('/api/production/push', { action: 'status', endpoint: phone.subscription.endpoint })).body.on, false);
});

test('Sexto aparelho da pessoa derruba o mais antigo', () => {
  const agency = blankAgency();
  const row = (personId, n) => ({ id: `r${n}`, personId, endpoint: `https://push.example.test/${personId}/${n}`, p256dh: 'p', auth: 'a', created: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString() });
  for (let n = 1; n <= 6; n++) productionPushAdd(agency, row('u1', n));
  assert.deepEqual(agency.productionPush.map(r => r.id), ['r2', 'r3', 'r4', 'r5', 'r6']);
  // O mesmo aparelho de novo (outra pessoa entrou nele) troca a linha.
  productionPushAdd(agency, { ...row('u2', 7), endpoint: 'https://push.example.test/u1/3' });
  assert.deepEqual(agency.productionPush.map(r => [r.personId, r.endpoint.slice(-4)]), [['u1', 'u1/2'], ['u1', 'u1/4'], ['u1', 'u1/5'], ['u1', 'u1/6'], ['u2', 'u1/3']]);
  productionPushGone(agency, ['https://push.example.test/u1/2']);
  assert.equal(agency.productionPush.length, 4);
  // No máximo 1.000 no total: saem os mais antigos.
  for (let n = 0; n < 1100; n++) productionPushAdd(agency, row(`p${n}`, 100 + n));
  assert.equal(agency.productionPush.length, 1000);
  assert.equal(agency.productionPush.at(-1).personId, 'p1099');
});
