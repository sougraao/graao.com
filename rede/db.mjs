// As funções go_rede_* do banco da rede social, pela Data API do Supabase.

/** @param {string} code @param {number} status */
const failure = (code, status, message = code) => Object.assign(new Error(message), { code, status });

/** O erro do Postgres em um código que as rotas entendem. P0001 é uma recusa escrita nas funções. */
export function redeError(code, message) {
  if (code === 'P0001') return failure(message, 409);
  return failure('rede_unavailable', 503, `O banco da rede social não respondeu (${code || 'sem conexão'}).`);
}

/** keyHeader: X-Go-Storage-Key (a chave da rede, no site) ou X-Go-Sotaque-Key (a chave própria do worker do Sotaque). */
export function createRedeDb({ projectUrl, publishableKey, storageKey, keyHeader = 'X-Go-Storage-Key', request = fetch }) {
  const base = new URL(projectUrl);
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base.origin) || !publishableKey || !/^[a-f0-9]{64}$/.test(storageKey || '')) {
    throw new Error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and the provisioned GO_STORAGE_KEY.');
  }
  return {
    async rpc(name, args = {}) {
      let response;
      try {
        response = await request(new URL('/rest/v1/rpc/' + name, base), {
          method: 'POST',
          headers: { apikey: publishableKey, [keyHeader]: storageKey, Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(args),
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
      } catch { throw redeError(); }
      if (!response.ok) {
        const { code, message } = await response.json().catch(() => ({})) || {};
        throw redeError(code || response.status, message);
      }
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    },
  };
}

/** Sem as variáveis, ou com uma errada, a rede mostra manutenção e o resto do graao segue no ar. */
export function redeDbFromEnv(env = process.env) {
  try { return createRedeDb({ projectUrl: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY, storageKey: env.GO_STORAGE_KEY }); }
  catch (problem) {
    console.error(`Rede social: ${problem.message}`);
    return { rpc: async () => { throw redeError(); } };
  }
}
