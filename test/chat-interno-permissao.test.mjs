// Chat interno separado das conversas com clientes (03/12): o dono da agência dá a alguém da equipe (um designer, por
// exemplo) só o chat com os colegas, sem nenhuma conversa de cliente. Spec: docs/superpowers/specs/2026-12-03-chat-interno-separado-design.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankAgency, hydrateAgency, userAccess } from '../agency-model.mjs';
import { effectiveAccess, hasModule, requireWorkspaceCommand, workspaceView } from '../authorization.mjs';
import { blank, execute } from '../model.mjs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { subAccountModules } from '../ui/agency-data.js';

const user = (id, role, extra = {}) => ({ id, first: id.toUpperCase(), last: 'Silva', email: `${id}@x.com`, role, accounts: ['demo'], ...extra });
const denied = (fn, status) => assert.throws(fn, error => error.status === status);

function agencyWith(users) {
  const agency = blankAgency();
  agency.accounts = { demo: { status: 'Active' } };
  agency.users = users;
  return agency;
}
const accessOf = (modules, mode = 'restricted') => {
  const agency = agencyWith([user('u1', 'Account User', { permissionMode: mode, permissions: modules })]);
  return effectiveAccess(agency, userAccess(agency, 'u1'), 'demo');
};

/** Uma subconta com um lead, a conversa dele, uma mensagem da equipe e dois avisos de automação (um novo, um antigo). */
function workspace() {
  const s = blank('Estúdio');
  s.contacts.push({ id: 'c1', name: 'Lead Pago', phone: '+5511999990000', email: 'lead@x.com', tags: [], custom: {} });
  s.threads.push({ id: 't1', contactId: 'c1', status: 'open' });
  s.messages.push({ id: 'm1', contactId: 'c1', channel: 'WhatsApp', direction: 'inbound', body: 'Quero comprar' });
  s.teamMessages.push(
    { id: 'tm1', author: 'Ana', body: 'Bom dia, equipe' },
    { id: 'tm2', author: 'Automação', kind: 'automation', body: 'Lead pago: Lead Pago' },
    { id: 'tm3', author: 'Automação', body: 'Novo depoimento: Lead Pago' }
  );
  return s;
}

test('Chat interno é um módulo próprio, logo depois de Conversas com clientes', () => {
  const keys = subAccountModules.map(([key]) => key);
  const at = keys.indexOf('conversations');
  assert.deepEqual(subAccountModules.slice(at, at + 2), [['conversations', 'Conversas com clientes'], ['team-chat', 'Chat interno']]);
});

test('Designer só com Chat interno: recebe só as mensagens da equipe, sem avisos nem conversas', () => {
  const designer = accessOf(['team-chat']);
  const { state } = workspaceView(designer, workspace());
  assert.deepEqual(state.teamMessages.map(m => m.author), ['Ana']);
  assert.deepEqual(state.messages, []);
  assert.deepEqual(state.threads, []);
  assert.deepEqual(state.contacts, [], 'nem o nome do lead chega por causa do chat');
  assert.doesNotThrow(() => requireWorkspaceCommand(designer, { type: 'team-message', data: { body: 'oi' } }));
  denied(() => requireWorkspaceCommand(designer, { type: 'message', data: {} }), 403);
});

test('Só Conversas com clientes: sem Chat interno nem avisos', () => {
  const atendente = accessOf(['conversations']);
  const { state } = workspaceView(atendente, workspace());
  assert.deepEqual(state.teamMessages, []);
  assert.equal(state.messages.length, 1);
  denied(() => requireWorkspaceCommand(atendente, { type: 'team-message', data: { body: 'oi' } }), 403);
});

test('Com as duas, os avisos das automações continuam no Chat interno', () => {
  const { state } = workspaceView(accessOf(['conversations', 'team-chat']), workspace());
  assert.deepEqual(state.teamMessages.map(m => m.id), ['tm1', 'tm2', 'tm3']);
  const full = workspaceView(accessOf([], 'inherit'), workspace()).state;
  assert.equal(full.teamMessages.length, 3, 'acesso total vê tudo');
});

test('Plano SaaS sem team-chat não corta o Chat interno', () => {
  const agency = agencyWith([user('u1', 'Agency User', { permissionMode: 'inherit' }), user('u2', 'Account User', { permissionMode: 'restricted', permissions: ['contacts'] })]);
  agency.plans = [{ id: 'p1', modules: ['contacts'] }];
  agency.accounts = { demo: { plan: 'p1', status: 'Active' } };
  for (const id of ['', 'u1']) {
    const access = effectiveAccess(agency, userAccess(agency, id), 'demo');
    assert.equal(hasModule(access, 'team-chat'), true, `${id || 'dono'} tem o Chat interno`);
    assert.equal(hasModule(access, 'conversations'), false, 'o plano continua cortando as conversas com clientes');
  }
  assert.equal(hasModule(effectiveAccess(agency, userAccess(agency, 'u2'), 'demo'), 'team-chat'), false, 'o plano não dá o chat a quem não tem');
});

test('Aviso de automação grava kind automation', () => {
  const s = blank();
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Avisar', active: true, triggers: [{ type: 'contact_created' }], steps: [{ type: 'internal_notification', config: { body: 'novo lead' } }] } });
  execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana', email: 'ana@x.test', tags: [], custom: {} } });
  const last = s.teamMessages.at(-1);
  assert.equal(last.author, 'Automação');
  assert.equal(last.kind, 'automation');
  assert.equal(last.body, 'Avisar: novo lead');
});

test('Quem tinha Conversas ganha o Chat interno uma vez só', () => {
  const state = { ...blankAgency(), users: [
    { id: 'a', role: 'Account User', permissionMode: 'restricted', permissions: ['conversations', 'contacts'] },
    { id: 'b', role: 'Account User', permissionMode: 'inherit', permissions: ['conversations'] },
    { id: 'c', role: 'Account User', permissionMode: 'restricted', permissions: ['contacts'] },
    { id: 'd', role: 'Agency User' }
  ] };
  delete state.teamChatSplit; // agência de antes da mudança
  hydrateAgency(state);
  assert.deepEqual(state.users.map(u => u.permissions), [['conversations', 'contacts', 'team-chat'], ['conversations', 'team-chat'], ['contacts'], undefined]);
  assert.equal(state.users[1].permissionMode, 'inherit', 'o modo de acesso não muda');
  assert.equal(state.teamChatSplit, true);
  hydrateAgency(state); // carregada de novo antes de salvar
  assert.equal(state.users[0].permissions.filter(p => p === 'team-chat').length, 1);
  state.users[0].permissions = ['conversations']; // o dono desmarcou o Chat interno depois
  hydrateAgency(state);
  assert.deepEqual(state.users[0].permissions, ['conversations']);
});

test('Agência nova já nasce com o Chat interno separado', () => assert.equal(blankAgency().teamChatSplit, true));

test('A rota ao vivo aceita quem tem só o Chat interno e devolve só o chat', async t => {
  const people = {
    dona: { id: 'u1', email: 'dona@agencia.test', name: 'Dona' },
    designer: { id: 'u2', email: 'designer@agencia.test', name: 'Designer' },
    vendas: { id: 'u3', email: 'vendas@agencia.test', name: 'Vendas' }
  };
  const store = createSqliteStore(':memory:');
  const auth = {
    user: async req => people[req.headers['x-test-user']] || null,
    hasSession: req => Boolean(people[req.headers['x-test-user']]),
    session: async req => people[req.headers['x-test-user']] || null
  };
  const { server, host, ready } = makeServer({ store, auth, agencyOwnerId: 'root-owner', allowLocalAccess: false, port: 0, socialScheduler: false });
  await ready;
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, who, body) => {
    const r = await fetch(base + path, body === undefined ? { headers: { 'x-test-user': who } }
      : { method: 'POST', headers: { 'x-test-user': who, 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };

  assert.equal((await call('/api/agency', 'dona')).status, 200);
  const created = await call('/api/workspaces', 'dona', { name: 'Estúdio' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ws = created.body.id;
  const member = (email, permissions) => ({ first: 'Pessoa', last: 'Equipe', email, role: 'Account User', loginEnabled: true, accounts: [ws], permissionMode: 'restricted', permissions });
  for (const [email, permissions] of [['designer@agencia.test', ['team-chat']], ['vendas@agencia.test', ['contacts']]]) {
    const saved = await call('/api/agency/action', 'dona', { type: 'save', key: 'users', data: member(email, permissions) });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
  }
  await store.change('agency-u1', state => { for (const row of state.users) delete row.invitePending; });
  const seeded = workspace();
  await store.change(ws, s => { for (const key of ['contacts', 'threads', 'messages', 'teamMessages']) s[key] = seeded[key]; });

  const live = await call(`/api/conversations/live?workspace=${ws}`, 'designer');
  assert.equal(live.status, 200, JSON.stringify(live.body));
  assert.deepEqual(live.body.state.teamMessages.map(m => m.author), ['Ana']);
  assert.deepEqual(live.body.state.messages, []);
  assert.deepEqual(live.body.state.contacts, []);
  assert.deepEqual(live.body.state.threads, []);
  assert.equal((await call(`/api/conversations/live?workspace=${ws}`, 'vendas')).status, 403, 'sem nenhum dos dois, nada');
});
