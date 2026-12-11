import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createSocialAccessRoutes } from '../routes/social-access.mjs';
import { NEXT_ROUTE } from '../routes/next-route.mjs';
import { makeClientPortal } from '../client-portal.mjs';
import { createSqliteStore } from '../storage.mjs';

const project = 'https://socialtest.supabase.co';
const root = fileURLToPath(new URL('..', import.meta.url));
const workspace = 'demo';
const community = '12345678-aaaa-4bbb-8ccc-123456789abc';
const person = { id: '5c34d555-7b3b-4d8c-8fe5-04875179bd90', email: 'ana@example.test', email_confirmed_at: '2026-12-10T15:00:00Z', user_metadata: { full_name: 'Ana' }, aud: 'authenticated', role: 'authenticated' };
const secret = 'A'.repeat(43);
const cookieHeader = lines => lines.filter(line => !line.includes('Max-Age=0')).map(line => line.split(';')[0]).join('; ');

function fixtureAuth(data, google, calls) {
  const token = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const expiration = Math.floor(Date.now() / 1000) + 3600;
  const session = {
    access_token: token({ alg: 'HS256', typ: 'JWT' }) + '.' + token({ sub: data.id, exp: expiration, aud: 'authenticated' }) + '.fake',
    refresh_token: 'local-test-refresh', token_type: 'bearer', expires_in: 3600, user: data,
  };
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ path: url.pathname, query: url.searchParams, body, method: init?.method || 'GET' });
    if (url.pathname.endsWith('/token')) return Response.json(session);
    if (url.pathname.endsWith('/user')) return Response.json(data);
    if (url.pathname.endsWith('/settings')) return Response.json({ external: { google } });
    if (url.pathname.endsWith('/signup')) return Response.json({ ...data, email_confirmed_at: null, identities: [] });
    if (url.pathname.endsWith('/recover') || url.pathname.endsWith('/logout')) return Response.json({});
    assert.fail('Unexpected Supabase request ' + url);
  };
}

async function setup(t, { google = true, data = person } = {}) {
  const calls = [], visits = [], closed = [];
  const route = createSocialAccessRoutes({
    root,
    env: {
      GRAAO_SOCIAL_SUPABASE_URL: project, GRAAO_SOCIAL_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_fixture',
      GRAAO_SOCIAL_WORKSPACE: workspace, GRAAO_SOCIAL_COMMUNITY: community, GRAAO_SOCIAL_APEX: '1',
    },
    authFetch: fixtureAuth(data, google, calls),
    openPortal(config, user, previous) { visits.push({ config, user, previous }); return secret; },
    closePortal(id, token) { closed.push({ id, token }); },
  });
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://' + req.headers.host);
      const send = (status, type, data) => { res.writeHead(status, { 'content-type': type }); res.end(data); };
      const json = (data, status = 200) => send(status, 'application/json', JSON.stringify(data));
      const goTo = (location) => { res.writeHead(303, { location }); res.end(); };
      if (await route({ req, res, p: url.pathname, method: req.method, url, send, json, goTo }) === NEXT_ROUTE) send(404, 'text/plain', 'legacy');
    } catch (error) {
      res.writeHead(500);
      res.end(error.message);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, cookie) => fetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const post = (operation, body = {}, headers = {}) => fetch(base + '/rede-social/auth/' + operation, {
    method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', accept: 'application/json', origin: base, ...headers },
    body: JSON.stringify(body),
  });
  return { base, get, post, visits, calls, closed };
}

test('cadastro e recuperação enviam retornos PKCE e preservam a confirmação de e-mail', async t => {
  const { base, get, post, calls } = await setup(t);
  assert.match(await (await get('/rede-social')).text(), /Entre na rede social/);
  const style = await get('/rede-social/identidade.css');
  assert.equal(style.status, 200);
  assert.match(style.headers.get('content-type'), /^text\/css/);
  assert.equal((await get('/')).status, 404);
  const signup = await post('cadastro', { nome: 'Ana', email: person.email, senha: 'uma-senha-local' });
  assert.deepEqual(await signup.json(), { ok: 'cadastro' });
  assert.match(signup.headers.get('set-cookie'), /code-verifier.*HttpOnly/);
  assert.equal(calls[0].query.get('redirect_to'), base + '/rede-social/retorno');
  assert.equal(calls[0].body.code_challenge_method, 's256');
  assert.ok(calls[0].body.code_challenge);
  const recovery = await post('recuperar', { email: person.email });
  assert.deepEqual(await recovery.json(), { ok: 'link' });
  assert.equal(calls[1].query.get('redirect_to'), base + '/rede-social/retorno/senha');
  const reentered = await get('/rede-social/retorno/senha?code=valid-code', cookieHeader(recovery.headers.getSetCookie()));
  assert.equal(reentered.headers.get('location'), '/rede-social/nova-senha');
});

test('cadastro respeita o limite em bytes das senhas do Supabase', async t => {
  const { post, calls } = await setup(t);
  const details = { nome: 'Ana', email: person.email };
  const ascii = await post('cadastro', { ...details, senha: 'a'.repeat(73) });
  const unicode = await post('cadastro', { ...details, senha: 'á'.repeat(37) });
  for (const response of [ascii, unicode]) {
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { erro: 'senha_longa' });
  }
  assert.equal(calls.length, 0);
  const allowed = await post('cadastro', { ...details, senha: 'á'.repeat(36) });
  assert.deepEqual(await allowed.json(), { ok: 'cadastro' });
  assert.equal(calls.length, 1);
});

test('a conta confirmada segue para o portal, com sessão separada e logout conjunto', async t => {
  const { base, get, post, visits, closed } = await setup(t);
  assert.equal((await get('/rede-social/inicio')).headers.get('location'), '/rede-social');
  const login = await post('entrar', { email: person.email, senha: 'uma-senha-local' });
  const cookies = login.headers.getSetCookie();
  assert.deepEqual(await login.json(), { url: '/rede-social/inicio' });
  assert.match(cookies.join('\n'), /graao_social_auth.*HttpOnly/);
  const signed = cookieHeader(cookies);
  assert.equal((await get('/rede-social/inicio', signed)).headers.get('location'), '/api/client-portal/demo/entrada-social');
  const entry = await get('/api/client-portal/demo/entrada-social', signed);
  assert.equal(entry.headers.get('location'), '/portal/demo#comunidade=' + community);
  assert.deepEqual(visits.map(({ user }) => user), [{ email: person.email, name: 'Ana' }]);
  const logout = await fetch(base + '/api/client-portal/demo/logout', {
    method: 'POST', headers: { cookie: signed + '; graao_portal=' + secret },
  });
  assert.deepEqual(await logout.json(), { ok: true });
  assert.deepEqual(closed, [{ id: workspace, token: secret }]);
  assert.match(logout.headers.getSetCookie().join('\n'), /graao_portal=.*Max-Age=0/);
});

test('Google inicia PKCE e o callback fecha a sessão', async t => {
  const { post, get, base, calls } = await setup(t);
  const google = await post('google');
  assert.equal(google.status, 200);
  const url = new URL((await google.json()).url);
  assert.equal(url.origin, project);
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(url.searchParams.get('redirect_to'), base + '/rede-social/retorno');
  assert.ok(url.searchParams.get('code_challenge'));
  const result = await get('/rede-social/retorno?code=provider-code', cookieHeader(google.headers.getSetCookie()));
  assert.equal(result.headers.get('location'), '/rede-social/inicio');
  assert.equal(calls.at(-1).body.auth_code, 'provider-code');
  assert.ok(calls.at(-1).body.code_verifier);
});

test('sem confirmação e de outro domínio, nenhuma sessão do portal é criada', async t => {
  const { post, visits, calls } = await setup(t, { google: false, data: { ...person, email_confirmed_at: null } });
  assert.equal((await post('google')).status, 503);
  const blocked = await post('entrar', { email: person.email, senha: 'uma-senha-local' }, { origin: 'https://gestordenegocios.graao.com' });
  assert.equal(blocked.status, 403);
  assert.equal(calls.length, 1);
  const unconfirmed = await post('entrar', { email: person.email, senha: 'uma-senha-local' });
  assert.deepEqual(await unconfirmed.json(), { erro: 'confirmar' });
  assert.deepEqual(visits, []);
});

test('o login social reutiliza o membro do portal e respeita acesso revogado', async () => {
  const store = createSqliteStore(':memory:');
  const portal = makeClientPortal({ store });
  const address = { email: 'ana@example.test', name: 'Ana' };
  const token = await portal.verifiedSocialSession(workspace, address);
  const first = await portal.session(workspace, token);
  assert.equal(first.verified, true);
  assert.equal(first.staff, false);
  assert.equal(first.member.email, address.email);
  assert.equal(await portal.verifiedSocialSession(workspace, address, token), token);
  await store.change('portal-' + workspace, doc => { doc.members[0].revokedAt = new Date().toISOString(); });
  await assert.rejects(portal.verifiedSocialSession(workspace, address), error => error.status === 403);
  assert.equal((await store.load('portal-' + workspace)).members.length, 1);
});

test('a troca do domínio só afeta a entrada principal e os caminhos antigos do Gestor', async () => {
  const env = {
    GRAAO_SOCIAL_SUPABASE_URL: project, GRAAO_SOCIAL_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_fixture',
    GRAAO_SOCIAL_WORKSPACE: workspace, GRAAO_SOCIAL_COMMUNITY: community, GRAAO_SOCIAL_APEX: '1',
  };
  const route = createSocialAccessRoutes({ root, env });
  async function request(address) {
    const url = new URL(address);
    return route({
      req: { headers: {} }, res: {}, p: url.pathname, method: 'GET', url,
      send: (status, _type, body) => ({ status, body }), goTo: redirect => ({ redirect }),
    });
  }
  const landing = await request('https://graao.com/');
  assert.match(landing.body, /Entre na rede social/);
  assert.deepEqual(await request('https://graao.com/app?workspace=demo&__path=/app'), {
    redirect: 'https://gestordenegocios.graao.com/app?workspace=demo',
  });
  for (const url of ['https://gestordenegocios.graao.com/login', 'https://graao.com/api/auth/callback/google', 'https://graao.com/portal/demo']) {
    assert.equal(await request(url), NEXT_ROUTE);
  }
  env.GRAAO_SOCIAL_APEX = '0';
  assert.equal(await request('https://graao.com/'), NEXT_ROUTE);
});
