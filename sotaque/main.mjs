// O processo do worker do Sotaque, no container ao lado do WuzAPI (deploy/sotaque/). Sobe um servidor HTTP só na rede
// interna do Docker:
//   POST /wuzapi/<segredo>  webhook da instância do Sotaque no WuzAPI
//   GET  /saude             saúde da fila (go_sotaque_health), para o healthcheck do container
//
// Variáveis: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SOTAQUE_CHAVE_BANCO; R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY, SOTAQUE_R2_BUCKET; OPENAI_API_KEY; WUZAPI_BASE_URL, SOTAQUE_WUZAPI_TOKEN,
// SOTAQUE_WEBHOOK_SECRET; SOTAQUE_PORTA (8090); SOTAQUE_AUDIOS_DIA, SOTAQUE_SEGUNDOS_DIA, SOTAQUE_TEXTOS_DIA,
// SOTAQUE_ORCAMENTO_MENSAL_USD.
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRedeDb } from '../rede/db.mjs';
import { createR2 } from '../r2-storage.mjs';
import { createSotaqueAI } from './ai.mjs';
import { makeLearners } from './learners.mjs';
import { makeQueue } from './queue.mjs';
import { limitsFromEnv } from './tutor.mjs';
import { createSotaqueWhatsApp } from './whatsapp.mjs';
import { createWorker } from './worker.mjs';

const MAX_BODY = 2 * 1024 * 1024; // o webhook traz os dados de download, não o arquivo

/** Lê o corpo do webhook: JSON, ou formulário com o JSON em jsonData (o WuzAPI aceita os dois). */
export async function readWebhookBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('grande demais'), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (/application\/x-www-form-urlencoded/i.test(req.headers['content-type'] || '')) {
    return JSON.parse(new URLSearchParams(raw).get('jsonData') || 'null');
  }
  return JSON.parse(raw || 'null');
}

export function createSotaqueServer({ worker, queue, secretPath = '/wuzapi/' }) {
  return createServer(async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    const path = new URL(req.url, 'http://sotaque').pathname;
    if (req.method === 'GET' && path === '/saude') {
      try { return reply(200, await queue.health()); }
      catch { return reply(503, { ok: false }); }
    }
    if (req.method === 'POST' && path.startsWith(secretPath)) {
      let body;
      try { body = await readWebhookBody(req); }
      catch (error) { return reply(error.status || 400, { ok: false }); }
      let secret;
      try { secret = decodeURIComponent(path.slice(secretPath.length)); } catch { return reply(401, { ok: false }); }
      const { status } = await worker.webhook(secret, body);
      return reply(status, { ok: status === 200 });
    }
    reply(404, { ok: false });
  });
}

/** O que o worker exige para subir: o segredo do webhook, um teto mensal de IA (sem ele a conta não teria limite) e a
 * chave própria do banco. A chave do worker só abre o Sotaque; a da rede e do Gestor nunca vai para a VPS. */
export function requiredEnv(env) {
  const secret = env.SOTAQUE_WEBHOOK_SECRET || '';
  if (secret.length < 24) throw new Error('Sotaque: defina SOTAQUE_WEBHOOK_SECRET com 24 caracteres ou mais.');
  if (!(Number(env.SOTAQUE_ORCAMENTO_MENSAL_USD) > 0)) throw new Error('Sotaque: defina SOTAQUE_ORCAMENTO_MENSAL_USD, o teto de custo de IA no mês, em dólares.');
  if (!/^[a-f0-9]{64}$/.test(env.SOTAQUE_CHAVE_BANCO || '')) throw new Error('Sotaque: defina SOTAQUE_CHAVE_BANCO, a chave própria do banco (64 caracteres hexadecimais, provision-sotaque.sql).');
  return { secret };
}

async function main(env = process.env) {
  const { secret } = requiredEnv(env);
  const db = createRedeDb({ projectUrl: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY, storageKey: env.SOTAQUE_CHAVE_BANCO, keyHeader: 'X-Go-Sotaque-Key' });
  const workerId = `${hostname()}-${process.pid}`;
  const queue = makeQueue({ db, worker: workerId });
  const limits = limitsFromEnv(env);
  const worker = createWorker({
    queue,
    learners: makeLearners({ db }),
    ai: createSotaqueAI({ apiKey: env.OPENAI_API_KEY }),
    wa: createSotaqueWhatsApp({ baseUrl: env.WUZAPI_BASE_URL, token: env.SOTAQUE_WUZAPI_TOKEN }),
    r2: createR2({ accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.SOTAQUE_R2_BUCKET }),
    secret, limits, budgetMicros: limits.budgetMicros, workerId,
  });
  const port = Number(env.SOTAQUE_PORTA) || 8090;
  const server = createSotaqueServer({ worker, queue });
  server.listen(port, () => console.log(JSON.stringify({ worker: workerId, etapa: 'inicio', porta: port })));
  worker.start();
  const shutdown = async () => {
    server.close();
    await worker.stop();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(JSON.stringify({ etapa: 'falha_inicio', erro: error.message }));
    process.exit(1);
  });
}
