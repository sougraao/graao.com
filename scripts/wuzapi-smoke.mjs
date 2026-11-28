// Teste de ponta a ponta contra um WuzAPI de verdade, pelo mesmo código que o app usa:
// servidor, criar instância, webhook, QR Code, status e excluir. Não envia mensagem a ninguém.
//
//   WUZAPI_BASE_URL=https://whatsapp.seudominio.com.br WUZAPI_ADMIN_TOKEN=... node scripts/wuzapi-smoke.mjs
import { createHash } from 'node:crypto';
import { createWhatsAppHandler } from '../whatsapp.mjs';

const baseUrl = (process.env.WUZAPI_BASE_URL || '').replace(/\/+$/, ''), adminToken = process.env.WUZAPI_ADMIN_TOKEN || '';
if (!baseUrl || !adminToken) {
  console.error('Defina WUZAPI_BASE_URL e WUZAPI_ADMIN_TOKEN.');
  process.exit(2);
}

const workspace = `smoke${Date.now().toString(36)}`, agencyId = 'smoke';
const instance = `graao_${workspace}`;
// O mesmo token que o app deriva para a instância (whatsapp.mjs).
const token = createHash('sha256').update(`graao:wuzapi:v1:${adminToken}:${instance}`).digest('hex');
const rows = new Map();
const missing = () => Object.assign(new Error('not found'), { status: 404 });
const store = {
  load: id => { if (!rows.has(id)) throw missing(); return structuredClone(rows.get(id)); },
  insert: (id, row) => { rows.set(id, structuredClone(row)); },
  change: (id, mutate) => { const row = store.load(id); mutate(row); rows.set(id, row); }
};
const calls = [];
const request = async (url, init) => {
  const res = await fetch(url, init);
  calls.push({ path: new URL(url).pathname, method: init?.method || 'GET', status: res.status });
  return res;
};
const handler = createWhatsAppHandler({ store, secret: 'wuzapi-smoke', request, wuzapiBaseUrl: baseUrl, wuzapiAdminToken: adminToken });
const common = { payload: async req => req.body, publicOrigin: 'https://smoke.invalid', listWorkspaces: async () => [{ id: workspace }], requireActiveAccount: async () => {}, json: data => data };
const agency = (op, method = 'GET', body = {}) => handler.handleAgencyApi({ ...common, req: { body }, url: new URL(`http://x/api/whatsapp/agency/${op}`), method, who: { agencyId } });
const sub = (op, method = 'GET', body = {}) => handler.handleWorkspaceApi({ ...common, req: { body }, url: new URL(`http://x/api/whatsapp/workspace/${op}`), method, agencyId, workspaceId: workspace });

let failed = false;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'ERRO'} ${label}${detail ? ` (${detail})` : ''}`);
  if (!ok) failed = true;
}

try {
  const server = await agency('server');
  check('servidor no ar e chave aceita', server.ok, server.ok ? `versão ${server.version}, ${server.latencyMs} ms` : server.error);
  if (!server.ok) process.exit(1);

  let live = await sub('connect', 'POST');
  check('instância criada', calls.some(c => c.path === '/admin/users' && c.method === 'POST' && c.status < 300));
  check('webhook aceito', calls.some(c => c.path === '/webhook' && c.method === 'POST' && c.status < 300));
  // O endereço que o WuzAPI guardou tem de ser o que o app aceita (segredo da subconta incluído).
  const hook = await fetch(`${baseUrl}/webhook`, { headers: { token } }).then(res => res.json()).catch(() => ({}));
  check('webhook registrado é o que o app aceita', Boolean(hook?.data?.webhook) && hook.data.webhook === live.webhookUrl, hook?.data?.webhook ? '' : 'sem webhook');
  // O primeiro QR depende do servidor do WhatsApp: dá até 30 s.
  for (let i = 0; i < 10 && !live.qrcode; i++) {
    await new Promise(done => setTimeout(done, 3000));
    live = await sub('status');
  }
  check('QR Code recebido', /^data:image\//.test(live.qrcode || ''), live.error || live.status);
  // As operações da vigia, no servidor real: listar e conferir o webhook.
  const [target] = await handler.guardOps.guardTargets(agencyId, [workspace]);
  const all = await handler.guardOps.liveAll(target.creds);
  check('vigia: lista as instâncias', all.has(target.sub.instanceName));
  check('vigia: webhook certo não é mexido', await handler.guardOps.repairWebhook(target, common.publicOrigin) === false);
  await fetch(`${baseUrl}/webhook`, { method: 'POST', headers: { token, 'Content-Type': 'application/json' }, body: JSON.stringify({ webhookurl: 'https://errado.invalid/x', events: ['Message'] }) });
  check('vigia: webhook trocado é consertado', await handler.guardOps.repairWebhook(target, common.publicOrigin) === true && await handler.guardOps.repairWebhook(target, common.publicOrigin) === false);
  const now = await agency('server');
  check('instância aparece no servidor', now.instances === 1);
} catch (err) {
  check('sem exceção', false, err.message);
} finally {
  try {
    const view = await agency('remove-instance', 'POST', { workspace });
    const after = await agency('server');
    check('instância de teste excluída', !view.subaccounts[workspace].hasInstance && after.instances === 0);
  } catch (err) {
    check('instância de teste excluída', false, `${err.message} Apague ${instance} no painel /dashboard do WuzAPI.`);
  }
}
process.exit(failed ? 1 : 0);
