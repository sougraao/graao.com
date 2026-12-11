import { readFile } from 'node:fs/promises';
import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { NEXT_ROUTE } from './next-route.mjs';
import { portalCookie } from '../client-portal.mjs';

const base = '/rede-social';
const site = new URL('https://graao.com');
const business = 'https://gestordenegocios.graao.com';
const photo = new URL('../rede-social/media/encontro.webp', import.meta.url);
const pages = new Set([base, base + '/cadastro', base + '/recuperar', base + '/nova-senha']);
const assets = new Map([
  [base + '/acesso.css', ['text/css; charset=utf-8', new URL('../rede-social/acesso.css', import.meta.url)]],
  [base + '/identidade.css', ['text/css; charset=utf-8', new URL('../rede-social/identidade.css', import.meta.url)]],
  [base + '/acesso.js', ['application/javascript; charset=utf-8', new URL('../rede-social/acesso.js', import.meta.url)]],
  [base + '/media/encontro.webp', ['image/webp', photo]],
]);
for (const file of ['varela-round.woff2', 'pt-sans-400.woff2', 'pt-sans-700.woff2', 'arimo.woff2']) {
  assets.set(base + '/media/fonts/' + file, ['font/woff2', new URL('../rede-social/media/fonts/' + file, import.meta.url)]);
}
for (const file of ['motion/motion.css', 'motion/motion.js', 'moments/moments.js', 'moments/lib.js', 'moments/cursor-spotlight/moment.css', 'moments/cursor-spotlight/moment.js']) {
  const type = file.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8';
  assets.set(base + '/assets/' + file, [type, new URL('../rede-social/assets/' + file, import.meta.url)]);
}
const postModes = new Map([
  ['entrar', base],
  ['cadastro', base + '/cadastro'],
  ['recuperar', base + '/recuperar'],
  ['nova-senha', base + '/nova-senha'],
  ['google', base],
  ['sair', base],
]);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const loopback = url => ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);

function readConfig(env) {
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

export function isGraaoSocialPortal(workspace, url, env) {
  const config = readConfig(env);
  return config.portal && workspace === config.workspace
    && (loopback(url) || url.origin === site.origin || url.origin === 'https://www.graao.com');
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
  return {
    auth: client.auth,
    hasSession: () => [...jar.keys()].some(key => key === name || /^\.\d+$/.test(key.slice(name.length)) && key.startsWith(name)),
    isRecovery: id => jar.get(recoveryName) === id,
    markRecovery: id => write(recoveryName, id, { maxAge: 900 }),
    clearRecovery: () => write(recoveryName, '', { maxAge: 0 }),
  };
}

function userError(error, fallback) {
  if (error?.status === 429) return ['limite', 429];
  if (error?.code === 'email_not_confirmed') return ['confirmar', 403];
  return [fallback, fallback === 'entrada' ? 401 : 400];
}

function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function readableName(user) {
  const name = user.user_metadata?.full_name;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : user.email.split('@')[0].slice(0, 80);
}

async function inputOf(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) return null;
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if ((req.headers['content-type'] || '').startsWith('application/json')) {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

const accountPage = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sua conta · graao</title><link rel="stylesheet" href="/rede-social/identidade.css"><link rel="stylesheet" href="/rede-social/acesso.css"><main class="wrap"><section class="access-panel"><div class="access-content"><a class="wordmark" href="/rede-social">graao<span>.</span></a><h1>Sua conta está pronta</h1><p class="access-description">A comunidade inicial ainda está sendo preparada.</p><form action="/rede-social/auth/sair" method="post"><button type="submit" class="action primary">Sair</button></form></div></section></main></html>';

export function createSocialAccessRoutes({ env = process.env, openPortal, closePortal, authFetch } = {}) {
  const source = new URL('../rede-social/index.html', import.meta.url);

  return async function socialAccess({ req, res, p, method, url, send, json, goTo }) {
    const config = readConfig(env);
    const path = p.replace(/\/$/, '') || '/';
    const reading = method === 'GET' || method === 'HEAD';
    const socialHost = url.origin === site.origin;
    const alias = url.origin === 'https://www.graao.com';
    const local = loopback(url);
    if (config.cutover && reading && (socialHost || alias) && (path === '/app' || path === '/painel')) {
      const query = new URLSearchParams(url.searchParams);
      query.delete('__path');
      return goTo(business + path + (query.size ? '?' + query : ''));
    }
    if (config.cutover && reading && alias && (path === '/' || path === '/login' || pages.has(path))) {
      return goTo(site.origin + (path === '/login' ? '/' : path));
    }
    const activeHome = config.cutover && socialHost && (path === '/' || path === '/login');
    const portalEntry = config.portal ? '/api/client-portal/' + config.workspace + '/entrada-social' : '';
    const portalLogout = config.portal ? '/api/client-portal/' + config.workspace + '/logout' : '';
    const isPortalLogout = path === portalLogout && method === 'POST' && (socialHost || alias || local);
    if (!activeHome && path !== base && !path.startsWith(base + '/') && path !== portalEntry && !isPortalLogout) return NEXT_ROUTE;
    if (!socialHost && !alias && !local) {
      if (url.origin === business && reading && pages.has(path)) return goTo(site.origin + path);
      return send(404, 'text/plain; charset=utf-8', 'Página indisponível.');
    }

    const asset = assets.get(path);
    if (asset && reading) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return send(200, asset[0], method === 'HEAD' ? '' : await readFile(asset[1]));
    }
    const flag = (target, key, value) => target + '?' + new URLSearchParams({ [key]: value });
    const redirectError = value => goTo(flag(base, 'erro', value));
    const origin = url;
    const client = config.configured ? secureClient(req, res, origin, config, authFetch) : null;
    if (isPortalLogout) {
      if (req.headers.origin && req.headers.origin !== origin.origin || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
        return json({ erro: 'falha' }, 403);
      }
      const token = portalCookie(req, res, config.workspace, undefined, !local);
      if (token && closePortal) await closePortal(config.workspace, token);
      portalCookie(req, res, config.workspace, '', !local);
      if (client?.hasSession()) await client.auth.signOut({ scope: 'local' });
      client?.clearRecovery();
      return json({ ok: true });
    }
    if (reading && (activeHome || pages.has(path))) {
      if (path === base + '/nova-senha') {
        const user = client?.hasSession() ? (await client.auth.getUser()).data.user : null;
        if (!user || !client.isRecovery(user.id)) return goTo(flag(base + '/recuperar', 'erro', 'retorno'));
      } else if ((activeHome || path === base) && client?.hasSession()) {
        const { data } = await client.auth.getUser();
        if (data.user?.email_confirmed_at) return goTo(base + '/inicio');
      }
      const markup = method === 'HEAD' ? '' : await readFile(source, 'utf8');
      return send(200, 'text/html; charset=utf-8', local ? markup.replace('href="' + business + '"', 'href="/app"') : markup);
    }
    if (reading && (path === base + '/inicio' || path === portalEntry)) {
      const user = client?.hasSession() ? (await client.auth.getUser()).data.user : null;
      if (!user?.email_confirmed_at || !validEmail(user.email)) return goTo(base);
      if (client.isRecovery(user.id)) return goTo(base + '/nova-senha');
      if (path === base + '/inicio' && portalEntry) return goTo(portalEntry);
      if (path === portalEntry && openPortal && method === 'GET') {
        const previous = portalCookie(req, res, config.workspace, undefined, !local);
        const token = await openPortal(config, { email: user.email, name: readableName(user) }, previous);
        if (token) {
          portalCookie(req, res, config.workspace, token, !local);
          return goTo('/portal/' + encodeURIComponent(config.workspace) + '#comunidade=' + config.community);
        }
      }
      return send(200, 'text/html; charset=utf-8', method === 'HEAD' ? '' : accountPage);
    }
    if (method === 'GET' && [base + '/retorno', base + '/retorno/senha'].includes(path)) {
      const code = url.searchParams.get('code');
      if (!client || !code || code.length > 768) return redirectError('retorno');
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (error || !data.user?.email_confirmed_at) return redirectError('retorno');
      if (path.endsWith('/senha') && data.redirectType !== 'recovery') return redirectError('retorno');
      client.clearRecovery();
      if (data.redirectType === 'recovery') {
        client.markRecovery(data.user.id);
        return goTo(base + '/nova-senha');
      }
      return goTo(base + '/inicio');
    }

    const op = path.slice((base + '/auth/').length);
    const fallback = postModes.get(op);
    if (!path.startsWith(base + '/auth/') || !fallback || method !== 'POST') return send(404, 'text/plain; charset=utf-8', 'Página indisponível.');
    // Mesmo site não basta: os outros subdomínios são de produtos ou portais distintos.
    if (req.headers.origin && req.headers.origin !== origin.origin || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
      return json({ erro: 'falha' }, 403);
    }
    const useJson = (req.headers.accept || '').includes('application/json');
    const finish = (result, status = 200) => useJson ? json(result, status)
      : goTo(result.url || flag(fallback, result.erro ? 'erro' : 'ok', result.erro || result.ok));
    if (!client) return finish({ erro: 'config' }, 503);

    if (op === 'google') {
      try {
        const settings = await (authFetch || fetch)(config.project + '/auth/v1/settings', {
          headers: { apikey: config.key }, signal: AbortSignal.timeout(5000),
        });
        if (!settings.ok || !(await settings.json()).external?.google) return finish({ erro: 'google' }, 503);
      } catch { return finish({ erro: 'google' }, 503); }
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: origin.origin + base + '/retorno', skipBrowserRedirect: true },
      });
      return error || !data.url ? finish({ erro: 'google' }, 503) : finish({ url: data.url });
    }
    if (op === 'sair') {
      await client.auth.signOut({ scope: 'local' });
      client.clearRecovery();
      if (config.portal) portalCookie(req, res, config.workspace, '', !local);
      return finish({ url: base });
    }
    const input = await inputOf(req);
    if (!input || typeof input !== 'object' || Array.isArray(input)) return finish({ erro: 'falha' }, 400);
    const email = typeof input.email === 'string' ? input.email.trim() : '';
    const password = typeof input.senha === 'string' ? input.senha : '';
    if (op !== 'nova-senha' && !validEmail(email)) return finish({ erro: 'entrada' }, 400);
    if ((op === 'cadastro' || op === 'nova-senha') && Buffer.byteLength(password, 'utf8') > 72) {
      return finish({ erro: 'senha_longa' }, 400);
    }
    if (op !== 'recuperar' && (password.length < (op === 'entrar' ? 1 : 8) || password.length > 128)) return finish({ erro: 'entrada' }, 400);

    if (op === 'entrar') {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) { const [erro, status] = userError(error, 'entrada'); return finish({ erro }, status); }
      if (!data.user?.email_confirmed_at) {
        await client.auth.signOut({ scope: 'local' });
        return finish({ erro: 'confirmar' }, 403);
      }
      client.clearRecovery();
      return finish({ url: base + '/inicio' });
    }
    if (op === 'cadastro') {
      const name = typeof input.nome === 'string' ? input.nome.trim() : '';
      if (!name || name.length > 80) return finish({ erro: 'falha' }, 400);
      const { error } = await client.auth.signUp({
        email, password, options: { data: { full_name: name }, emailRedirectTo: origin.origin + base + '/retorno' },
      });
      if (error && !['email_exists', 'user_already_exists'].includes(error.code)) {
        const [erro, status] = userError(error, 'falha'); return finish({ erro }, status);
      }
      return finish({ ok: 'cadastro' });
    }
    if (op === 'recuperar') {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: origin.origin + base + '/retorno/senha' });
      if (error && error.code !== 'user_not_found') { const [erro, status] = userError(error, 'falha'); return finish({ erro }, status); }
      return finish({ ok: 'link' });
    }
    const { data } = await client.auth.getUser();
    if (!data.user || !client.isRecovery(data.user.id)) return finish({ erro: 'retorno' }, 403);
    const { error } = await client.auth.updateUser({ password });
    if (error) { const [erro, status] = userError(error, 'falha'); return finish({ erro }, status); }
    await client.auth.signOut({ scope: 'local' });
    client.clearRecovery();
    return finish({ url: flag(base, 'ok', 'senha') });
  };
}
