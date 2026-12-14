// Rotas da rede social do graao: boas-vindas, cadastro e os arquivos das telas. Só em graao.com e no endereço local.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { serializeCookieHeader, parseCookieHeader } from '@supabase/ssr';
import { portalCookie } from '../client-portal.mjs';
import { clientIp, makeLimit } from '../rede/limit.mjs';
import { readCode } from '../rede/invites.mjs';
import { appPage, gatePage } from '../rede/page.mjs';
import { refusal, refusalOf, suggestHandle } from '../rede/people.mjs';
import { loopback, site } from '../rede/session.mjs';
import { readPhoto } from '../rede/photo.mjs';
import { renderGame } from '../rede-social/app/agencia.js';
import { esc, photoUrl } from '../rede-social/app/base.js';
import { renderWelcome } from '../rede-social/app/boas-vindas.js';
import { renderAccount } from '../rede-social/app/conta.js';
import { renderAskCode, renderInvitation, renderInvites } from '../rede-social/app/convites.js';
import { renderCard, renderProfile, renderProfileForm } from '../rede-social/app/perfil.js';
import { NEXT_ROUTE } from './next-route.mjs';

const base = '/rede-social', welcome = base + '/boas-vindas', start = base + '/inicio', signUp = base + '/cadastro';
const html = 'text/html; charset=utf-8';
const types = { css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', webmanifest: 'application/manifest+json; charset=utf-8' };
const onSite = url => loopback(url) || url.origin === site.origin || url.origin === 'https://www.graao.com';
const tooMany = () => refusal('Muitas tentativas a partir desta conexão. Aguarde um minuto.', 429);
const underage = () => refusal('A rede social do graao é para maiores de 18 anos.', 403, 'underage');

export function createRedeRoutes({ root, session, people, invites, accessLog, payload, r2 = null, redirectToR2, enabled = false, game = null, portal = null }) {
  const screens = resolve(root, 'rede-social', 'app');
  const registerLimit = makeLimit(10), handleLimit = makeLimit(60), codeLimit = makeLimit(20);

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
    if (!user) return { user: null, person: null, state: 'out' };
    const found = await people.of(user.id);
    if (found.person) await accessLog.note(found.person.id, clientIp(req));
    return { user, ...found };
  }

  // Quem convidou com este código, ou null. Só os códigos errados contam no limite de tentativas.
  async function hostOf(req, code) {
    if (!code) return null;
    const ip = clientIp(req);
    if (codeLimit.full(ip)) throw tooMany();
    const host = await invites.view(code);
    if (!host) codeLimit.hit(ip);
    return host;
  }

  function write(res, status, markup) {
    res.writeHead(status, { 'Content-Type': html, 'X-Robots-Tag': 'noindex' });
    res.end(markup);
  }
  const inside = (res, view, status = 200) => write(res, status, appPage({ ...view, game: Boolean(game) }));
  const page = (res, title, main, status = 200) => write(res, status, gatePage({ title, main }));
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
      if (limit.full(ip)) throw tooMany();
      limit.hit(ip);
    };
    if (path === '/api/rede/cadastro' && method === 'POST') limited(registerLimit);
    if (path === '/api/rede/nome-livre') limited(handleLimit);
    const { user, person, state } = await signedIn(req, res, url);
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
    // Baixar e apagar valem também para quem está suspenso ou ainda não aceitou os termos novos.
    if (person && path === '/api/rede/meus-dados' && method === 'GET') return download(res, await people.exportOf(person, user.email));
    if (person && path === '/api/rede/apagar' && method === 'POST') return json(await removeAccount(req, res, url, user, person, await payload(req)));
    if (state === 'suspended') throw refusalOf('suspended');
    if (state !== 'ready') throw refusal('Complete o seu cadastro para continuar.', 403);

    if (path === '/api/rede/convites' && method === 'GET') return json(await invitesOf(person, url));
    if (path === '/api/rede/perfil' && method === 'POST') {
      const { handle } = await people.save(person.id, await payload(req));
      return json({ url: '/perfil/' + handle });
    }
    if (path === '/api/rede/foto' && method === 'POST') return json({ photo: photoUrl(await changePhoto(person, (await payload(req)).data)) });
    throw refusal('Página não encontrada.', 404);
  }

  function download(res, data) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="graao-meus-dados.json"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    res.end(JSON.stringify(data, null, 2));
  }

  // Apaga o perfil e a foto, fecha as sessões da rede e do portal e tira o nome da pessoa do que ela escreveu.
  // O login do Supabase continua: ele também serve ao Gestor de negócios.
  async function removeAccount(req, res, url, user, person, input) {
    if (String(input?.handle ?? '').trim().toLowerCase() !== person.handle) throw refusal('Digite o seu nome de usuário para confirmar.', 400, 'handle');
    const { photo } = await people.remove(person);
    await dropPhoto(photo);
    const { portal: community, workspace } = session.config(), secure = !loopback(url);
    if (community && portal) {
      const token = portalCookie(req, res, workspace, undefined, secure);
      if (token) await portal.signOut(workspace, token).catch(problem => console.error(`Rede social (portal): ${problem.message}`));
      portalCookie(req, res, workspace, '', secure);
      const memberId = await portal.memberOf(workspace, { email: user.email });
      if (memberId) await portal.updateMember(workspace, memberId, { display: { name: 'Conta apagada', photo: '' } });
    }
    const client = session.client(req, res, url);
    await client.auth.signOut({ scope: 'local' });
    client.clearRecovery();
    return { url: base };
  }

  // Grava a foto nova (ou nenhuma, para tirar) e apaga a anterior.
  async function changePhoto(person, data) {
    let path = '';
    if (data) {
      if (!r2) throw refusal('A troca de foto não está disponível.', 409);
      const { bytes, type, problem } = readPhoto(data);
      if (problem) throw refusal(problem);
      path = `rede/fotos/${randomBytes(16).toString('base64url')}.jpg`;
      await r2.put(path, bytes, type);
    }
    await people.setPhoto(person.id, path);
    await dropPhoto(person.photo);
    return path;
  }
  async function dropPhoto(path) {
    if (path && r2) await r2.remove(path).catch(problem => console.error(`Rede social (foto): ${problem.message}`));
  }

  async function profile(res, person, path, url) {
    const handle = path.slice('/perfil/'.length), seen = /^[\w.]{3,30}$/.test(handle) ? await people.view(person.id, handle) : null;
    if (!seen) return inside(res, { title: 'Perfil', person, current: '', main: '<section class="box"><h1>Perfil não encontrado.</h1><p>Confira o endereço ou peça o link de novo.</p></section>' }, 404);
    const editing = seen.mine && url.searchParams.get('editar') === '1';
    return inside(res, { title: editing ? 'Editar perfil' : seen.name, person, current: seen.mine ? 'perfil' : '', side: renderCard(seen),
      main: editing ? renderProfileForm(seen, { photoUpload: Boolean(r2) }) : renderProfile(seen) });
  }

  // A política da página libera um iframe só: o do jogo.
  function playGame(res, person) {
    res.setHeader('Content-Security-Policy', String(res.getHeader('Content-Security-Policy')).replace(/frame-src [^;]+/, 'frame-src ' + game.origin));
    return inside(res, { title: 'A agência', person, current: 'agencia', main: renderGame(game.href) });
  }

  // Os convites da pessoa com o link pronto. Antes da abertura, o código nem sai do servidor.
  async function invitesOf(person, url) {
    const { open, items } = await invites.of(person), origin = loopback(url) ? url.origin : site.origin;
    return { open, items: items.map(({ code, usedAt, guest }) => ({ usedAt, guest, ...(open && !usedAt && { url: `${origin}/convite/${code}` }) })) };
  }

  // /convite: a pessoa digita o código. /convite/<código>: quem convidou, com o código guardado por 7 dias.
  async function invitation({ req, res, path, url, goTo }) {
    const typed = path === '/convite' ? url.searchParams.get('codigo') : path.slice('/convite/'.length);
    if (typed === null) return page(res, 'Convite', renderAskCode());
    const code = readCode(typed), host = await hostOf(req, code || 'x');
    if (!host) throw refusalOf('invite_invalid');
    if (path === '/convite') return goTo('/convite/' + code);
    inviteCookie(req, res, url).write(code, 7 * 86400);
    return page(res, 'Convite', renderInvitation({ host, next: await session.user(req, res, url) ? start : signUp }));
  }

  async function screen({ req, res, path, url, goTo }) {
    const { user, person, state } = await signedIn(req, res, url);
    if (path === welcome && ['new', 'terms'].includes(state)) {
      const host = state === 'new' ? await hostOf(req, inviteCookie(req, res, url).read()) : null;
      const handle = state === 'new' ? await handleFor(user.name) : '';
      return page(res, 'Boas-vindas', renderWelcome({ state, name: user.name, handle, host }));
    }
    if (await stopped(res, state, goTo)) return;
    if (path === welcome) return goTo(start);
    if (path.startsWith('/perfil/')) return profile(res, person, path, url);
    if (path === '/convites') return inside(res, { title: 'Convites', person, current: 'convites', main: renderInvites(await invitesOf(person, url)) });
    if (path === '/agencia') return playGame(res, person);
    if (path === '/configuracoes') return inside(res, { title: 'Conta', person, current: 'configuracoes', main: renderAccount(person) });
    return NEXT_ROUTE;
  }

  /** Por que a conta não pode ser criada agora: sem um convite que vale, ninguém cria login pela rede. */
  async function signUpRefusal(req, res, url) {
    try { return await hostOf(req, inviteCookie(req, res, url).read()) ? null : { erro: 'convite', status: 403 }; }
    catch (problem) { return problem.status === 429 ? { erro: 'limite', status: 429 } : { erro: 'falha', status: 503 }; }
  }

  async function redeRoute({ req, res, p, method, url, send, json, goTo }) {
    if (!onSite(url)) return NEXT_ROUTE;
    const path = p.replace(/\/$/, '') || '/', reading = method === 'GET' || method === 'HEAD';
    const file = path.match(/^\/rede-social\/app\/([a-z-]+)\.(css|js|svg|webmanifest)$/);
    if (file && reading) {
      const bytes = await readFile(resolve(screens, file[1] + '.' + file[2])).catch(() => null);
      if (!bytes) return send(404, 'text/plain; charset=utf-8', 'Página indisponível.');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return send(200, types[file[2]], method === 'HEAD' ? '' : bytes);
    }
    // Os termos valem com a rede ligada ou não: a entrada atual também leva até eles.
    if (path === base + '/termos' && reading) return send(200, html, method === 'HEAD' ? '' : await readFile(resolve(root, 'rede-social', 'termos.html')));
    if (!enabled) return NEXT_ROUTE;

    const photo = path.match(/^\/rede-social\/foto\/([\w-]{22}\.jpg)$/);
    if (photo && reading) return redirectToR2(res, 'rede/fotos/' + photo[1]);

    const asApi = path.startsWith('/api/rede/');
    const { portal, workspace } = session.config();
    const invite = path === '/convite' || path.startsWith('/convite/'), member = path === '/convites' || path === '/configuracoes' || path.startsWith('/perfil/') || Boolean(game) && path === '/agencia';
    const guarded = invite || member || path === welcome || path === signUp || path === start || portal && path === `/api/client-portal/${workspace}/entrada-social`;
    if (!asApi && !(reading && guarded)) return NEXT_ROUTE;
    // Os cookies valem só para graao.com: o link com www recomeça lá.
    if (!asApi && url.origin === 'https://www.graao.com') return goTo(site.origin + p + (invite ? url.search : ''));
    try {
      if (asApi) return await api({ req, res, path, method, url, json });
      // Sem login, a entrada atual decide para onde levar (inclusive quem está trocando a senha).
      if (invite) return await invitation({ req, res, path, url, goTo });
      if (path === signUp) return await hostOf(req, inviteCookie(req, res, url).read()) ? NEXT_ROUTE : goTo('/convite');
      if (path !== welcome && !member && !await session.user(req, res, url)) return NEXT_ROUTE;
      return await screen({ req, res, path, url, goTo });
    } catch (problem) {
      const down = problem.code === 'rede_unavailable';
      if (!down && !problem.rede) throw problem;
      if (down) console.error(`Rede social: ${problem.message}`);
      const message = down ? 'A rede social está em manutenção.' : problem.message;
      return asApi ? json({ error: message, ...(problem.code && { code: problem.code }) }, problem.status)
        : notice(res, invite ? 'Convite' : 'graao', message, problem.status, invite && !down ? '<p class="buttons"><a class="button" href="/convite">Digitar outro código</a></p>' : '');
    }
  }
  /** O portal da comunidade da rede, em qualquer endereço, só abre para quem tem o cadastro em dia. Outra subconta passa. */
  async function gate(req, res, url, workspace) {
    const config = session.config();
    if (!config.portal || workspace !== config.workspace) return true;
    if (!onSite(url)) return false;
    try { return (await signedIn(req, res, url)).state === 'ready'; }
    catch (problem) {
      console.error(`Rede social: ${problem.message}`);
      return false;
    }
  }

  return Object.assign(redeRoute, { signUpRefusal, gate });
}
