// A telefonia saiu do graao (01/12/2026). Este script libera na Twilio os números que as subcontas compraram,
// para a conta parar de cobrar o aluguel mensal. O estado das subcontas não muda: os números antigos ficam no
// histórico, só deixam de existir na Twilio.
//
//   node --env-file-if-exists=.env.local scripts/liberar-numeros-twilio.mjs            → prévia (não apaga nada)
//   node --env-file-if-exists=.env.local scripts/liberar-numeros-twilio.mjs --aplicar  → libera cada número
//
// Usa o mesmo banco do servidor: Supabase quando as variáveis estão configuradas, senão o SQLite local
// (GO_DB_PATH ou .data/go.sqlite). Precisa de TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN. Rodar de novo é seguro:
// a Twilio responde 404 para um número que já saiu, e isso conta como liberado.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSqliteStore, isDocument, supabaseFromEnv } from '../storage.mjs';

const API = 'https://api.twilio.com/2010-04-01/Accounts';

/** Lists (and with apply: true, releases) every Twilio number saved in the sub-accounts. */
export async function releaseNumbers({ store, request = fetch, env = process.env, apply = false }) {
  const sid = env.TWILIO_ACCOUNT_SID, token = env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) throw new Error('Defina TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN.');
  const auth = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
  const rows = [];
  for (const { id } of await store.list()) {
    if (isDocument(id)) continue;
    const state = await store.load(id);
    for (const number of state?.phone?.numbers || []) {
      const row = { workspace: id, number: number.number || '', sid: number.sid || '', released: false };
      rows.push(row);
      if (!apply) continue;
      if (!row.sid) { row.error = 'sem o identificador da Twilio'; continue; }
      const response = await request(`${API}/${encodeURIComponent(sid)}/IncomingPhoneNumbers/${encodeURIComponent(row.sid)}.json`,
        { method: 'DELETE', headers: { Authorization: auth }, signal: AbortSignal.timeout(15000) }).catch(problem => ({ ok: false, status: 0, problem }));
      if (response.ok || response.status === 404) row.released = true;
      else row.error = response.status ? `Twilio respondeu ${response.status}` : `sem resposta da Twilio (${response.problem?.message || 'erro de rede'})`;
    }
  }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const apply = process.argv.includes('--aplicar');
  const store = supabaseFromEnv() || createSqliteStore(resolve(process.env.GO_DB_PATH || resolve(import.meta.dirname, '..', '.data', 'go.sqlite')));
  try {
    const rows = await releaseNumbers({ store, apply });
    for (const row of rows) console.log(`${row.workspace}\t${row.number}\t${row.sid}\t${apply ? (row.released ? 'liberado' : `erro: ${row.error}`) : 'será liberado'}`);
    const released = rows.filter(row => row.released).length;
    console.log(apply ? `Total: ${rows.length} número(s), ${released} liberado(s).` : `Total: ${rows.length} número(s). Nada foi apagado; rode de novo com --aplicar.`);
    process.exitCode = apply && released < rows.length ? 1 : 0;
  } catch (problem) {
    console.error(problem.message);
    process.exitCode = 1;
  } finally {
    store.close?.();
  }
}
