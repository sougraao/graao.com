// Rotas da rede social do graao: boas-vindas, cadastro e os arquivos das telas. Só em graao.com e no endereço local.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { serializeCookieHeader, parseCookieHeader } from '@supabase/ssr';
import { clientIp, makeLimit } from '../rede/limit.mjs';
import { refusal, refusalOf, suggestHandle } from '../rede/people.mjs';
import { loopback, site } from '../rede/session.mjs';
import { esc } from '../rede-social/app/base.js';
import { renderWelcome } from '../rede-social/app/boas-vindas.js';
import { NEXT_ROUTE } from './next-route.mjs';

const base = '/rede-social', welcome = base + '/boas-vindas', start = base + '/inicio';
const html = 'text/html; charset=utf-8';
const types = { css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', webmanifest: 'application/manifest+json; charset=utf-8' };
const underage = () => refusal('A rede social do graao é para maiores de 18 anos.', 403, 'underage');

export function createRedeRoutes({ root, session, people, invites, payload, enabled = false }) {
  const screens = resolve(root, 'rede-social', 'app');
  const registerLimit = makeLimit(10), handleLimit = makeLimit(60);

  const cookie = (req, res, url, name) => {
    const secure = url.protocol === 'https:', full = (secure ? '__Host-' : '') + name;
    return {
      read: () => parseCookieHeader(req.headers.cookie || '').find(row => row.name === full)?.value || '',
      write: (value, maxAge) => res.appendHeader('Set-Cookie', serializeCookieHeader(full, value, { path: '/', httpOnly: true, secure, sameSite: 'lax', maxAge })),
    };
  };
  const ageCookie = (...at) => cookie(...at, 'graao_social_idade');
  const inviteCookie = (...at) => cookie(...at, 'graao_social_convite');

  async function signedIn(req, res, url) {
    const user = await session.user(req, res, url);
    return user ? { user, ...await people.of(user.id) } : { user: null, person: null, state: 'out' };
  }

  async function page(res, title, main, status = 200) {
    const template = await readFile(resolve(screens, 'porta.html'), 'utf8');
    res.writeHead(status, { 'Content-Type': html });
    res.end(template.replace('{{title}}', () => esc(title)).replace('{{{main}}}', () => main));
  }
  const notice = (res, title, message, status, more = '') => page(res, title, `<section class="box"><h1>${esc(title)}</h1><p>${esc(message)}</p>${more}</section>`, status);

  // Quem ainda não pode entrar vê a página certa. Devolve true quando já respondeu.
  async function stopped(res, state, goTo) {
    if (state === 'ready') return false;
    if (state === 'suspended') await notice(res, 'Conta suspensa', refusalOf('suspended').message, 403, '<form class="buttons" action="/rede-social/auth/sair" method="post"><button class="button">Sair</button></form>');
    else goTo(state === 'out' ? base : welcome);
    return true;
  }

  // Um nome de usuário livre a partir do nome, ou só a sugestão quando o primeiro já tem dono.
  async function handleFor(name) {
    const handle = suggestHandle(name);
    return await people.isFree(handle) ? handle : suggestHandle(name.slice(0, 20) + ' ' + String(Date.now()).slice(-4));
  }

  async function api({ req, res, path, method, url, json }) {
    if (method === 'POST' && (req.headers.origin && req.headers.origin !== url.origin || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']))) {
      throw refusal('Abra graao.com para continuar.', 403);
    }
    const ip = clientIp(req);
    const limited = limit => {
      if (limit.full(ip)) throw refusal('Muitas tentativas a partir desta conexão. Aguarde um minuto.', 429);
      limit.hit(ip);
    };
    if (path === '/api/rede/cadastro' && method === 'POST') limited(registerLimit);
    if (path === '/api/rede/nome-livre') limited(handleLimit);
    const { user, state } = await signedIn(req, res, url);
    if (!user) throw refusal('Entre para continuar.', 401);

    if (path === '/api/rede/cadastro' && method === 'POST') {
      const input = await payload(req), age = ageCookie(req, res, url), kept = inviteCookie(req, res, url);
      if (state === 'new' && age.read()) throw underage();
      try { await people.register(user.id, input, String(input.invite || '') || kept.read()); }
      catch (problem) {
        // Guarda só que esta pessoa não tem idade, nunca a data, para não aceitar outra data em seguida.
        if (problem.code === 'underage') age.write('1', 86400);
        throw problem;
      }
      if (kept.read()) kept.write('', 0);
      return json({ url: start });
    }
    if (path === '/api/rede/nome-livre' && method === 'GET') {
      try {
        const free = await people.isFree(url.searchParams.get('handle') || '');
        return json(free ? { free } : { free, error: refusalOf('handle_taken').message });
      } catch (problem) {
        if (!problem.rede) throw problem;
        return json({ free: false, error: problem.message });
      }
    }
    throw refusal('Página não encontrada.', 404);
  }

  async function screen({ req, res, path, url, goTo }) {
    const { user, state } = await signedIn(req, res, url);
    if (path === welcome && ['new', 'terms'].includes(state)) {
      const host = state === 'new' ? await invites.view(inviteCookie(req, res, url).read()) : null;
      const handle = state === 'new' ? await handleFor(user.name) : '';
      return page(res, 'Boas-vindas', renderWelcome({ state, name: user.name, handle, host }));
    }
    if (await stopped(res, state, goTo)) return;
    return path === welcome ? goTo(start) : NEXT_ROUTE;
  }

  return async function redeRoute({ req, res, p, method, url, send, json, goTo }) {
    if (!loopback(url) && url.origin !== site.origin && url.origin !== 'https://www.graao.com') return NEXT_ROUTE;
    const path = p.replace(/\/$/, '') || '/', reading = method === 'GET' || method === 'HEAD';
    const file = path.match(/^\/rede-social\/app\/([a-z-]+)\.(css|js|svg|webmanifest)$/);
    if (file && reading) {
      const bytes = await readFile(resolve(screens, file[1] + '.' + file[2])).catch(() => null);
      if (!bytes) return send(404, 'text/plain; charset=utf-8', 'Página indisponível.');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return send(200, types[file[2]], method === 'HEAD' ? '' : bytes);
    }
    if (!enabled) return NEXT_ROUTE;

    const asApi = path.startsWith('/api/rede/');
    const { portal, workspace } = session.config();
    const guarded = path === welcome || path === start || portal && path === `/api/client-portal/${workspace}/entrada-social`;
    if (!asApi && !(reading && guarded)) return NEXT_ROUTE;
    try {
      if (asApi) return await api({ req, res, path, method, url, json });
      // Sem login, a entrada atual decide para onde levar (inclusive quem está trocando a senha).
      if (path !== welcome && !await session.user(req, res, url)) return NEXT_ROUTE;
      return await screen({ req, res, path, url, goTo });
    } catch (problem) {
      const down = problem.code === 'rede_unavailable';
      if (!down && !problem.rede) throw problem;
      if (down) console.error(`Rede social: ${problem.message}`);
      const message = down ? 'A rede social está em manutenção.' : problem.message;
      return asApi ? json({ error: message, ...(problem.code && { code: problem.code }) }, problem.status) : notice(res, 'graao', message, problem.status);
    }
  };
}
