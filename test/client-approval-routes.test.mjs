import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { createClientApprovalRoutes } from '../routes/client-approval.mjs';
import { NEXT_ROUTE } from '../routes/next-route.mjs';
import { can } from '../authorization.mjs';

// Spec 2026-12-16-aprovacao-cliente-design.md, seção 6 e critério 9.
const ID = 'demo';
const ahead = days => new Date(Math.floor((Date.now() + days * 864e5) / 60_000) * 60_000).toISOString();

function setup({ role = 'Agency Owner' } = {}) {
  const state = blank('Padaria Sol');
  state.productionFlows = presetFlows();
  state.profile.timezone = 'UTC';
  const secrets = { profile: { name: 'Social Planner' } };
  const person = { id: 'owner', name: 'Dona', admin: true };
  const run = command => execute(state, command, { workspace: ID });
  const id = run({ type: 'demand-save', data: { title: 'Logo nova', flowId: 'flow-general', due: ahead(5) }, person });
  for (const to of ['gen-revisao', 'gen-aprovacao']) run({ type: 'demand-move', id, data: { from: state.demands[0].stepId, to }, person });
  const error = (message, status) => Object.assign(new Error(message), { status });
  const deps = {
    error, spaceId: /^demo$/, privateSpace: /^$/, workspaceSegment: '(demo)', root: process.cwd(),
    store: { load: async () => state },
    payload: async req => req.body,
    workspaceAccess: async () => ({ role, userId: role === 'Agency Owner' ? '' : 'u2', agencyId: 'agency', production: true }),
    socialRow: async () => secrets,
    socialSecrets: async (_, mutate) => mutate(secrets),
    change: async (_, command) => ({ id: run(command), state }),
    clientBase: async () => 'https://app.test',
    publicAccountPolicy: async () => true,
    whatsapp: { sendWorkspaceText: async () => ({ sent: true }) }, accountIsActive: async () => true, AGENCY_ID: 'agency'
  };
  const route = createClientApprovalRoutes(deps);
  const call = async (p, body, method = 'POST') => {
    let out, status = 200;
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
    try {
      out = await route({ req: { headers: { 'x-forwarded-for': '1.2.3.4' }, body, socket: {} }, res, p, method, id: ID,
        json: value => value, send: (code, type, body) => ({ code, type, body: String(body), headers: res.headers }) });
    } catch (problem) { status = problem.status || 500; out = { error: problem.message }; }
    return { status, out };
  };
  return { state, secrets, call, demandId: id };
}

test('Gerar, abrir, decidir e desativar um link de item', async () => {
  const { state, secrets, call, demandId } = setup();
  const made = await call('/api/production/approval', { action: 'create', scope: 'item', demandId, lang: 'pt', days: 30 });
  assert.equal(made.status, 200);
  const [, linkId, token] = made.out.url.match(/^https:\/\/app\.test\/aprovar\/demo\/(al_[a-f0-9]{12})#([a-f0-9]{64})$/);
  assert.ok(!JSON.stringify(secrets).includes(token), 'o segredo não fica guardado');
  assert.ok(state.demands[0].sentToClientAt, 'gerar o link marca Enviado ao cliente');

  const wrong = await call('/api/client-approval', { action: 'view', linkId, token: 'f'.repeat(64) });
  assert.equal(wrong.status, 404);
  const view = await call('/api/client-approval', { action: 'view', linkId, token, first: true });
  assert.equal(view.status, 200);
  assert.equal(view.out.items[0].status, 'waiting');
  assert.equal(secrets.approvalLinks[0].opens, 1);

  const decided = await call('/api/client-approval', { action: 'decide', linkId, token, key: view.out.items[0].key, round: 1, decision: 'approved', name: 'Ana' });
  assert.equal(decided.status, 200);
  assert.equal(state.demands[0].stepId, 'gen-entregue');

  const list = await call('/api/production/approval', { action: 'list' });
  assert.equal(list.out.links.length, 1);
  assert.equal(list.out.links[0].hash, undefined);
  await call('/api/production/approval', { action: 'revoke', linkId });
  assert.equal((await call('/api/client-approval', { action: 'view', linkId, token })).status, 404);
});

test('Página do cliente: cabeçalhos de privacidade; outros caminhos seguem adiante', async () => {
  const { call } = setup();
  const page = await call('/aprovar/demo/al_0123456789ab', undefined, 'GET');
  assert.equal(page.out.code, 200);
  assert.equal(page.out.headers['Referrer-Policy'], 'no-referrer');
  assert.match(page.out.headers['X-Robots-Tag'], /noindex/);
  assert.match(page.out.body, /client-approve\.js/);
  assert.equal((await call('/aprovar/demo', undefined, 'GET')).out, NEXT_ROUTE, 'o link antigo continua com a rota antiga');
  assert.equal((await call('/api/production/mine', undefined, 'GET')).out, NEXT_ROUTE);
});

test('Sem a capacidade clientLinks a equipe lista, mas não gera', async () => {
  assert.equal(can({ role: 'Agency User' }, 'clientLinks'), false);
  assert.equal(can({ role: 'Agency Admin' }, 'clientLinks'), true);
  assert.equal(can({}, 'clientLinks'), false);
  const { call, demandId } = setup({ role: 'Agency User' });
  assert.equal((await call('/api/production/approval', { action: 'list' })).out.canLink, false);
  assert.equal((await call('/api/production/approval', { action: 'create', scope: 'item', demandId })).status, 403);
});

test('Link mal formado e excesso de pedidos', async () => {
  const { call } = setup();
  assert.equal((await call('/api/client-approval', { action: 'view', linkId: '../x', token: 'a'.repeat(64) })).status, 404);
  let last;
  for (let i = 0; i < 61; i++) last = await call('/api/client-approval', { action: 'view', linkId: 'al_000000000000', token: 'a'.repeat(64) });
  assert.equal(last.status, 429);
});
