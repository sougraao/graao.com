// A sessão do login da rede social (Supabase), usada pelas rotas do login e pelas da rede.
import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';

export const site = new URL('https://graao.com');
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const loopback = url => ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);

export function readConfig(env) {
  const project = String(env.GRAAO_SOCIAL_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(env.GRAAO_SOCIAL_SUPABASE_PUBLISHABLE_KEY || '');
  const workspace = String(env.GRAAO_SOCIAL_WORKSPACE || '');
  const community = String(env.GRAAO_SOCIAL_COMMUNITY || '');
  const configured = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project) && /^sb_publishable_[\w-]+$/.test(key);
  const portal = /^[A-Za-z0-9_-]{1,70}$/.test(workspace) && uuid.test(community);
  return {
    project, key, workspace, community, configured, portal,
    cutover: env.GRAAO_SOCIAL_APEX === '1' && configured && portal,
  };
}

function secureClient(req, res, origin, config, authFetch) {
  const jar = new Map(parseCookieHeader(req.headers.cookie || '').map(({ name, value }) => [name, value]));
  const secure = origin.protocol === 'https:';
  const name = (secure ? '__Host-' : '') + 'graao_social_auth';
  const recoveryName = name + '_recovery';
  const write = (key, value, options) => {
    const headers = [res.getHeader('Set-Cookie') || []].flat().filter(line => !line.startsWith(key + '='));
    res.setHeader('Set-Cookie', [...headers, serializeCookieHeader(key, value, {
      ...options, domain: undefined, path: '/', secure, httpOnly: true, sameSite: 'lax',
    })]);
    if (options.maxAge === 0) jar.delete(key);
    else jar.set(key, value);
  };
  const client = createServerClient(config.project, config.key, {
    cookieOptions: { name, httpOnly: true, secure, sameSite: 'lax', path: '/' },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value: value || '' })),
      setAll: (updates) => { for (const entry of updates) write(entry.name, entry.value, entry.options); },
    },
    ...(authFetch ? { global: { fetch: authFetch } } : {}),
  });
  let current;
  return {
    auth: client.auth,
    // Uma ida ao Supabase por pedido, mesmo quando as rotas da rede e as do login perguntam quem é.
    current: () => current ||= client.auth.getUser().then(({ data }) => data.user),
    hasSession: () => [...jar.keys()].some(key => key === name || /^\.\d+$/.test(key.slice(name.length)) && key.startsWith(name)),
    isRecovery: id => jar.get(recoveryName) === id,
    markRecovery: id => write(recoveryName, id, { maxAge: 900 }),
    clearRecovery: () => write(recoveryName, '', { maxAge: 0 }),
  };
}

export function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function readableName(user) {
  const name = user.user_metadata?.full_name;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : user.email.split('@')[0].slice(0, 80);
}

/** @param {{ env?: Record<string, string | undefined>, authFetch?: typeof fetch }} options */
export function createSocialSession({ env = process.env, authFetch } = {}) {
  const clients = new WeakMap();
  const client = (req, res, url) => {
    const config = readConfig(env);
    if (!config.configured) return null;
    if (!clients.has(req)) clients.set(req, secureClient(req, res, url, config, authFetch));
    return clients.get(req);
  };
  return {
    config: () => readConfig(env),
    client,
    /** Quem entrou, com o e-mail confirmado e fora da troca de senha. Senão, null. */
    async user(req, res, url) {
      const open = client(req, res, url), user = open?.hasSession() ? await open.current() : null;
      if (!user?.email_confirmed_at || !validEmail(user.email) || open.isRecovery(user.id)) return null;
      return { id: user.id, email: user.email, name: readableName(user) };
    },
  };
}
