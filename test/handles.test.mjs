import test from 'node:test';
import assert from 'node:assert/strict';
import { assignHandles, blankAgency, claimHandle, executeAgency, handleOwners } from '../agency-model.mjs';
import { startBilling } from './helpers/abacate.mjs';
import { createSqliteStore } from '../storage.mjs';

// Spec 5.0: identificador único por agência, num espaço só para pessoas e clientes.
const person = (first, last, extra = {}) => ({ first, last, email: `${first}.${last}${Math.random()}@example.test`.toLowerCase(), role: 'Agency User', ...extra });
const saveUser = (agency, data, id) => executeAgency(agency, { type: 'save', key: 'users', id, data }, { actor: 'Teste' });
const statusOf = fn => { try { fn(); return 0; } catch (e) { return e.status; } };
const errorOf = fn => { try { fn(); return null; } catch (e) { return e; } };

test('save de pessoa sem identificador gera um a partir do nome', () => {
  const agency = blankAgency();
  const luiz = saveUser(agency, person('Luiz', 'Costa'));
  assert.equal(agency.users.find(u => u.id === luiz).handle, 'luiz');
  const prado = saveUser(agency, person('Luiz', 'Prado'));
  assert.equal(agency.users.find(u => u.id === prado).handle, 'luiz-prado');
});

test('save com identificador de outra pessoa responde 409 com sugestão', () => {
  const agency = blankAgency();
  saveUser(agency, person('Luiz', 'Costa'));
  const e = errorOf(() => saveUser(agency, person('Luiz', 'Prado', { handle: 'luiz' })));
  assert.equal(e?.status, 409);
  assert.equal(e.message, '@luiz já é de Luiz Costa. Que tal @luiz-prado?');
});

test('identificador digitado com arroba, acento e espaço é normalizado', () => {
  const agency = blankAgency();
  const id = saveUser(agency, person('Luiz', 'Costa', { handle: '@Luíz Costa' }));
  assert.equal(agency.users.find(u => u.id === id).handle, 'luiz-costa');
});

test('editar pessoa sem mandar identificador mantém o atual', () => {
  const agency = blankAgency();
  const id = saveUser(agency, person('Luiz', 'Costa', { handle: 'lc' }));
  const row = agency.users.find(u => u.id === id);
  saveUser(agency, { first: 'Luiz', last: 'Costa', email: row.email, role: row.role }, id);
  assert.equal(agency.users.find(u => u.id === id).handle, 'lc');
  saveUser(agency, { first: 'Luiz', last: 'Costa', email: row.email, role: row.role, handle: 'lc' }, id);
  assert.equal(agency.users.find(u => u.id === id).handle, 'lc');
});

test('account-meta: identificador de pessoa responde 409; sem identificador mantém o atual', () => {
  const agency = blankAgency();
  agency.accounts.w1 = { name: 'Soci', status: 'Active', handle: 'soci' };
  saveUser(agency, person('Luiz', 'Costa'));
  const meta = data => executeAgency(agency, { type: 'account-meta', id: 'w1', data: { status: 'Active', ...data } }, { accountIds: ['w1'], actor: 'Teste' });
  assert.equal(statusOf(() => meta({ handle: 'luiz' })), 409);
  meta({ address: 'Rua 1' });
  assert.equal(agency.accounts.w1.handle, 'soci');
  meta({ handle: 'soci-store' });
  assert.equal(agency.accounts.w1.handle, 'soci-store');
});

test('profile com identificador reservado responde 400', () => {
  const agency = blankAgency();
  const e = errorOf(() => executeAgency(agency, { type: 'profile', data: { first: 'Ana', last: 'Dona', email: 'ana@example.test', handle: 'equipe' } }, { actor: 'Teste' }));
  assert.equal(e?.status, 400);
  assert.match(e.message, /reservado/);
  executeAgency(agency, { type: 'profile', data: { first: 'Ana', last: 'Dona', email: 'ana@example.test', handle: 'ana' } }, { actor: 'Teste' });
  assert.equal(agency.profile.handle, 'ana');
  assert.deepEqual(handleOwners(agency).get('ana'), { kind: 'pessoa', id: 'owner', name: 'Ana Dona' });
});

test('assignHandles dá identificador a quem não tem, sem repetir', () => {
  const agency = blankAgency();
  Object.assign(agency.profile, { first: 'Luiz', last: 'Dono', name: 'Luiz Dono' });
  agency.users.push({ id: 'u1', first: 'Luiz', last: 'Costa', created: '2026-01-01' }, { id: 'u2', first: 'Luiz', last: 'Costa', created: '2026-01-02' });
  agency.accounts.w1 = { name: 'Luiz', created: '2026-01-01' };
  agency.accounts.w2 = { name: 'Padaria', created: '2026-01-02', trash: { at: '2026-02-01' } };
  assert.equal(assignHandles(agency), true);
  const all = [agency.profile.handle, ...agency.users.map(u => u.handle), ...Object.values(agency.accounts).map(m => m.handle)];
  assert.deepEqual(all, ['luiz', 'luiz-costa', 'luiz-2', 'luiz-3', 'padaria']);
  assert.equal(assignHandles(agency), false);
});

test('claimHandle com fallback devolve sugestão livre no lugar do erro', () => {
  const agency = blankAgency();
  agency.accounts.w1 = { name: 'Padaria', handle: 'padaria' };
  assert.equal(claimHandle(agency, 'padaria', { kind: 'cliente', id: 'w2', name: 'Padaria', fallback: true }), 'padaria-2');
  assert.equal(claimHandle(agency, 'padaria', { kind: 'cliente', id: 'w1', name: 'Padaria' }), 'padaria');
  assert.equal(claimHandle(agency, '', { kind: 'cliente', id: 'w2', name: 'Padaria' }), 'padaria-2');
});

test('criar subconta sem identificador grava um a partir do nome', async t => {
  const b = await startBilling(t);
  await b.state();
  const created = await b.send('/api/agency/accounts', { name: 'Padaria' });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(b.store.load('agency').accounts[created.body.result].handle, 'padaria');
});

test('duas subcontas criadas ao mesmo tempo com o mesmo nome recebem identificadores diferentes', async t => {
  const b = await startBilling(t);
  await b.state();
  const [one, two] = await Promise.all([b.send('/api/agency/accounts', { name: 'Padaria' }), b.send('/api/agency/accounts', { name: 'Padaria' })]);
  assert.equal(one.status, 200);
  assert.equal(two.status, 200);
  const accounts = b.store.load('agency').accounts;
  assert.deepEqual([accounts[one.body.result].handle, accounts[two.body.result].handle].sort(), ['padaria', 'padaria-2']);
});

test('criar subconta com identificador ocupado responde 409 e não cria nada', async t => {
  const b = await startBilling(t);
  await b.state();
  await b.send('/api/agency/accounts', { name: 'Padaria' });
  const before = b.store.list().length;
  const refused = await b.send('/api/agency/accounts', { name: 'Outra Padaria', handle: 'padaria' });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /@padaria já é de Padaria/);
  assert.equal(b.store.list().length, before);
});

test('painel da agência preenche identificadores de agência antiga e grava', async t => {
  const store = createSqliteStore(':memory:');
  const old = blankAgency();
  old.users.push({ id: 'u-bia', first: 'Bia', last: 'Lima', email: 'bia@example.test', role: 'Agency User', created: '2026-01-01' });
  store.insert('agency', old);
  const b = await startBilling(t, { store });
  const seen = await b.send('/api/agency');
  assert.equal(seen.status, 200, JSON.stringify(seen.body));
  assert.ok(seen.body.agency.profile.handle);
  assert.equal(seen.body.agency.users.find(u => u.id === 'u-bia').handle, 'bia');
  assert.ok(seen.body.agency.accounts.demo.handle);
  const saved = store.load('agency');
  assert.equal(saved.users.find(u => u.id === 'u-bia').handle, 'bia');
  assert.ok(saved.accounts.demo.handle);
});
