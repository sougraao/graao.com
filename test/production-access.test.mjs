import test from 'node:test';
import assert from 'node:assert/strict';
import { blankAgency, executeAgency, userAccess } from '../agency-model.mjs';
import { effectiveAccess, hasModule, requireWorkspaceCommand, workspaceView } from '../authorization.mjs';
import { canProduce, isProductionAdmin, personOf, productionPeople } from '../production-access.mjs';
import { collections, subAccountModules } from '../ui/agency-data.js';
import { blank } from '../model.mjs';

const user = (id, role, extra = {}) => ({ id, first: id.toUpperCase(), last: 'Silva', email: `${id}@x.com`, role, accounts: [], ...extra });

function agencyWith(users = [], accounts = { demo: { status: 'Active' }, outra: { status: 'Active' } }) {
  const agency = blankAgency();
  agency.profile.name = 'Dona da Agência';
  agency.accounts = accounts;
  agency.users = users;
  return agency;
}

const produces = (agency, id, workspace = 'demo') => hasModule(effectiveAccess(agency, userAccess(agency, id), workspace), 'production');
const denied = (fn, status) => assert.throws(fn, error => error.status === status);

test('O módulo Produção existe e a caixa "Acessa a Produção" está no cadastro de usuários', () => {
  assert.ok(subAccountModules.some(([key, label]) => key === 'production' && label === 'Produção'));
  assert.ok(collections.users.fields.some(([key, label, type]) => key === 'production' && label === 'Acessa a Produção' && type === 'check'));
});

test('Plano SaaS sem production não esconde a Produção da equipe', () => {
  const agency = agencyWith([user('u1', 'Agency User', { permissionMode: 'inherit' })]);
  agency.plans = [{ id: 'p1', modules: ['contacts'] }];
  agency.accounts = { demo: { plan: 'p1', status: 'Active' } };
  for (const id of ['', 'u1']) {
    const access = effectiveAccess(agency, userAccess(agency, id), 'demo');
    assert.equal(hasModule(access, 'production'), true, `${id || 'dono'} vê a Produção`);
    assert.equal(hasModule(access, 'contacts'), true);
    assert.equal(hasModule(access, 'marketing'), false, 'o plano continua cortando os outros módulos');
  }
  // Um plano que lista a Produção também não a dá a quem não tem.
  agency.plans = [{ id: 'p1', modules: ['contacts', 'production'] }];
  agency.users.push(user('u2', 'Account User', { permissionMode: 'inherit', accounts: ['demo'] }));
  assert.equal(produces(agency, 'u2'), false);
});

test('Subconta que não está ativa não dá a Produção a ninguém', () => {
  const agency = agencyWith([user('u1', 'Agency Admin')]);
  for (const status of ['Paused', 'Closed']) {
    agency.accounts.demo = { status };
    assert.equal(produces(agency, ''), false, status);
    assert.equal(produces(agency, 'u1'), false, status);
    assert.equal(canProduce(agency, 'owner', 'demo'), false, status);
  }
});

test('Account User com inherit não vê; com a caixa marcada vê só nas suas subcontas', () => {
  const agency = agencyWith([
    user('u1', 'Account User', { permissionMode: 'inherit', accounts: ['demo'] }),
    user('u2', 'Account Admin', { accounts: ['demo'] }),
    user('u3', 'Account User', { permissionMode: 'inherit', accounts: ['demo'], production: true }),
    user('u4', 'Account User', { permissionMode: 'none', accounts: ['demo'], production: true })
  ]);
  const inherit = userAccess(agency, 'u1');
  assert.equal(inherit.modules, null);
  assert.equal(inherit.production, false);
  assert.equal(hasModule(inherit, 'production'), false, 'módulos nulos não dão a Produção a uma função de conta');
  assert.equal(produces(agency, 'u1'), false);
  assert.equal(produces(agency, 'u2'), false, 'nem o administrador de conta a recebe por herança');
  assert.equal(userAccess(agency, 'u3').production, true);
  assert.equal(produces(agency, 'u3'), true);
  assert.equal(produces(agency, 'u3', 'outra'), false, 'fora das suas subcontas não vê');
  assert.equal(canProduce(agency, 'u3', 'demo'), true);
  assert.equal(canProduce(agency, 'u3', 'outra'), false);
  assert.equal(produces(agency, 'u4'), true, 'a caixa vale qualquer que seja o modo de acesso');
});

test('Agency User restrito sem production não vê', () => {
  const agency = agencyWith([
    user('u1', 'Agency User', { permissionMode: 'restricted', permissions: ['contacts'] }),
    user('u2', 'Agency User', { permissionMode: 'restricted', permissions: ['contacts', 'production'] }),
    user('u3', 'Agency User', { permissionMode: 'none', production: true }),
    user('u4', 'Agency Admin', { production: false })
  ]);
  assert.equal(userAccess(agency, 'u1').production, false);
  assert.equal(produces(agency, 'u1'), false);
  assert.equal(canProduce(agency, 'u1', 'demo'), false);
  assert.equal(produces(agency, 'u2'), true);
  assert.equal(produces(agency, 'u3'), false, 'a caixa não vale para funções de agência');
  assert.equal(produces(agency, 'u4'), true, 'função de agência sem restrição vê, mesmo com a caixa desmarcada');
  assert.equal(userAccess(agency, '').production, true);
});

test('workspaceView nunca mostra productionOutbox; sem Produção não mostra demands', () => {
  const state = { ...blank(), demands: [{ id: 'd1', title: 'Post' }], productionFlows: [{ id: 'f1' }], productionTeam: { owner: 'owner', flows: {} }, demandSeq: 7, productionFlowsVersion: 'v9',
    productionOutbox: [{ demandId: 'd1', at: '2026-11-30T00:00:00.000Z' }] };
  const open = workspaceView({ modules: null, production: true }, state).state;
  assert.equal('productionOutbox' in open, false);
  assert.deepEqual(open.demands, state.demands);
  assert.deepEqual(open.productionFlows, state.productionFlows);
  assert.deepEqual(open.productionTeam, state.productionTeam);
  assert.equal(open.demandSeq, 7);
  assert.equal('ledgerOutbox' in open, false);
  const closed = workspaceView({ modules: null, production: false }, state).state;
  // Nem a contagem de demandas nem a versão dos fluxos saem para quem não tem a Produção.
  for (const key of ['productionOutbox', 'demands', 'productionFlows', 'productionTeam', 'demandSeq', 'productionFlowsVersion']) assert.equal(key in closed, false, key);
  assert.ok(closed.contacts, 'o resto continua visível');
  const restricted = workspaceView({ modules: ['contacts'], production: true }, state).state;
  assert.equal('productionOutbox' in restricted, false);
  assert.deepEqual(restricted.demands, state.demands);
  assert.deepEqual(restricted.productionTeam, state.productionTeam);
  const without = workspaceView({ modules: ['contacts', 'production'] }, state).state;
  assert.equal('productionOutbox' in without, false);
  assert.notDeepEqual(without.demands, state.demands, 'a lista de módulos sozinha não abre a Produção');
  assert.deepEqual(without.productionTeam, blank().productionTeam, 'só a equipe vazia de blank()');
});

test('requireWorkspaceCommand recusa demand-move sem Produção', () => {
  const commands = ['demand-save', 'demand-move', 'demand-comment', 'demand-checklist', 'demand-delete', 'demand-plan', 'production-team-save'];
  for (const type of commands) {
    denied(() => requireWorkspaceCommand({ modules: null, production: false }, { type }), 403);
    denied(() => requireWorkspaceCommand({ modules: null }, { type }), 403);
    denied(() => requireWorkspaceCommand({ modules: ['production'] }, { type }), 403);
    assert.doesNotThrow(() => requireWorkspaceCommand({ modules: [], production: true }, { type }), type);
  }
});

test('save genérico de demands é recusado (Unknown operation)', () => {
  for (const key of ['demands', 'productionTeam', 'productionFlows', 'productionOutbox']) {
    for (const type of ['save', 'delete']) {
      assert.throws(() => requireWorkspaceCommand({ modules: null, production: true }, { type, key, id: 'd1', data: {} }),
        error => error.status === 400 && error.message === 'Unknown operation.', `${type} ${key}`);
    }
  }
});

test('productionPeople: dono primeiro, sem quem não tem acesso à subconta', () => {
  const agency = agencyWith([
    user('u1', 'Account User', { accounts: ['outra'], production: true }),
    user('u2', 'Agency User'),
    user('u3', 'Account User', { accounts: ['demo'] }),
    user('u4', 'Account Admin', { accounts: ['demo'], production: true }),
    user('u5', 'Agency User', { permissionMode: 'restricted', permissions: ['contacts'] })
  ]);
  assert.deepEqual(productionPeople(agency, 'demo'), [
    { id: 'owner', name: 'Dona da Agência', role: 'Agency Owner' },
    { id: 'u2', name: 'U2 Silva', role: 'Agency User' },
    { id: 'u4', name: 'U4 Silva', role: 'Account Admin' }
  ]);
  assert.deepEqual(productionPeople(agency, 'outra').map(p => p.id), ['owner', 'u1', 'u2']);
  agency.accounts.demo.status = 'Paused';
  assert.deepEqual(productionPeople(agency, 'demo'), []);
});

test('canProduce: o dono é "owner"; id desconhecido ou removido não produz', () => {
  const agency = agencyWith([user('u1', 'Agency User')]);
  assert.equal(canProduce(agency, 'owner', 'demo'), true);
  assert.equal(canProduce(agency, 'u1', 'demo'), true);
  assert.equal(canProduce(agency, 'sumiu', 'demo'), false);
  assert.equal(canProduce(agency, '', 'demo'), false);
  assert.equal(canProduce(agency, undefined, 'demo'), false);
  agency.users = [];
  assert.equal(canProduce(agency, 'u1', 'demo'), false, 'removido da agência');
  agency.accounts.demo = { status: 'Closed', trash: { at: '2026-11-30T00:00:00.000Z', by: 'Ana' } };
  assert.equal(canProduce(agency, 'owner', 'demo'), false, 'na lixeira');
});

test('personOf e isProductionAdmin', () => {
  assert.equal(personOf({ userId: 'u1' }), 'u1');
  assert.equal(personOf({ userId: '' }), 'owner');
  assert.equal(personOf({}), 'owner');
  for (const role of ['Agency Owner', 'Agency Admin', 'Account Admin']) assert.equal(isProductionAdmin({ userId: 'u1', role }), true, role);
  for (const role of ['Agency User', 'Account User']) assert.equal(isProductionAdmin({ userId: 'u1', role }), false, role);
  assert.equal(isProductionAdmin({ ...userAccess(agencyWith(), ''), userId: '' }), true, 'o dono como a sessão o monta');
  assert.equal(isProductionAdmin({ userId: '', role: 'Agency Owner' }), true, 'o dono sem userId, pelo papel');
  assert.equal(isProductionAdmin(undefined), false);
});

test('Quem não tem papel (sistema, chave de API) não é administrador da Produção', () => {
  assert.equal(isProductionAdmin({ modules: null }), false);
  assert.equal(isProductionAdmin({ agencyId: 'agency', modules: null, scopes: [] }), false);
  assert.equal(isProductionAdmin({ userId: '' }), false);
});

test('Funções de agência nunca guardam production: true', () => {
  const agency = agencyWith();
  const save = data => executeAgency(agency, { type: 'save', key: 'users', data }, { accountIds: ['demo', 'outra'], actor: 'Ana' });
  const row = id => agency.users.find(u => u.id === id);
  const base = n => ({ first: `P${n}`, last: 'Silva', email: `p${n}@x.com` });
  for (const [n, role] of ['Agency Owner', 'Agency Admin', 'Agency User'].entries()) {
    assert.equal(row(save({ ...base(n), role, production: true })).production, false, role);
  }
  const marked = save({ ...base(7), role: 'Account User', accounts: ['demo'], production: true });
  assert.equal(row(marked).production, true);
  assert.equal(row(save({ ...base(8), role: 'Account Admin', accounts: ['demo'], production: 'on' })).production, true);
  assert.equal(row(save({ ...base(9), role: 'Account User', accounts: ['demo'] })).production, false);
  // Virar função de agência apaga a caixa.
  executeAgency(agency, { type: 'save', key: 'users', id: marked, data: { ...base(7), role: 'Agency User', production: true } }, { accountIds: ['demo'], actor: 'Ana' });
  assert.equal(row(marked).production, false);
  // A Produção pode ser marcada nas permissões de módulos e nos planos.
  const restricted = save({ ...base(10), role: 'Agency User', permissions: ['contacts', 'production'] });
  assert.deepEqual(row(restricted).permissions, ['contacts', 'production']);
});
