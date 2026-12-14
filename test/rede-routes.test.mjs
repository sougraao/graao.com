import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NEXT_ROUTE } from '../routes/next-route.mjs';
import { createPortalRoutes } from '../routes/portal.mjs';
import { createRedeRoutes } from '../routes/rede.mjs';
import { redeError } from '../rede/db.mjs';
import { ana, bia, redeApp } from './helpers/rede-app.mjs';

const start = '/rede-social/inicio', welcome = '/rede-social/boas-vindas', direct = '/api/client-portal/demo/entrada-social';
const count = async db => (await db.sql('select 1 from public.go_rede_people')).length;

test('rede: com a rede ligada, o início leva quem não se cadastrou às boas-vindas', async t => {
  const { get, signIn } = await redeApp(t);
  const cookie = await signIn(ana), response = await get(start, cookie);
  assert.deepEqual([response.status, response.headers.get('location')], [303, welcome]);
  const page = await get(welcome, cookie), html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /name="name"[^>]*value="Ana Souza"/);
  assert.match(html, /name="handle"[^>]*value="ana\.souza"/);
  assert.match(html, /name="invite"/);
  assert.equal((await get(welcome)).headers.get('location'), '/rede-social');
});

test('rede: a entrada direta do portal também exige o cadastro', async t => {
  const { get, signIn, members } = await redeApp(t);
  const response = await get(direct, await signIn(ana));
  assert.deepEqual([response.status, response.headers.get('location')], [303, welcome]);
  assert.deepEqual(await members(), []);
});

test('rede: depois do cadastro a pessoa segue para a comunidade', async t => {
  const { get, post, signIn, code, registration, members } = await redeApp(t);
  const cookie = await signIn(ana);
  const response = await post('/api/rede/cadastro', { ...registration, invite: await code() }, cookie);
  assert.deepEqual([response.status, await response.json()], [200, { url: start }]);
  assert.equal((await get(start, cookie)).headers.get('location'), direct);
  const entry = await get(direct, cookie);
  assert.match(entry.headers.get('location'), /^\/portal\/demo#comunidade=/);
  assert.deepEqual((await members()).map(row => row.email), [ana.email]);
  assert.equal((await get(welcome, cookie)).headers.get('location'), start, 'quem já se cadastrou não volta às boas-vindas');
});

test('rede: menor de 18 anos não é cadastrado e a data não é guardada', async t => {
  const { db, post, signIn, code, registration, cookiesOf } = await redeApp(t);
  const cookie = await signIn(ana), invite = await code();
  const response = await post('/api/rede/cadastro', { ...registration, birthDate: '2015-01-01', invite }, cookie);
  assert.deepEqual([response.status, await response.json()], [403, { error: 'A rede social do graao é para maiores de 18 anos.', code: 'underage' }]);
  assert.equal(await count(db), 0);
  const line = response.headers.getSetCookie().find(value => value.startsWith('graao_social_idade='));
  assert.match(line, /HttpOnly/);
  assert.match(line, /Max-Age=86400/);
  assert.doesNotMatch(line, /2015/);
  const again = await post('/api/rede/cadastro', { ...registration, invite }, cookie + '; ' + cookiesOf(response));
  assert.equal(again.status, 403);
  assert.equal(await count(db), 0);
});

test('rede: o convite vem do cookie ou do campo, e o campo ganha', async t => {
  const { db, post, signIn, code, registration } = await redeApp(t);
  const cookie = await signIn(ana), kept = await code(), typed = await code();
  const response = await post('/api/rede/cadastro', { ...registration, invite: 'https://graao.com/convite/' + typed.toUpperCase() }, `${cookie}; graao_social_convite=${kept}`);
  assert.equal(response.status, 200);
  assert.match(response.headers.getSetCookie().find(line => line.startsWith('graao_social_convite=')), /Max-Age=0/);
  assert.deepEqual((await db.sql('select code from public.go_rede_invites where used_by is not null')).map(row => row.code), [typed]);
});

test('rede: o convite guardado no cookie conclui o cadastro sem o campo', async t => {
  const { post, signIn, code, registration } = await redeApp(t);
  assert.equal((await post('/api/rede/cadastro', registration, `${await signIn(ana)}; graao_social_convite=${await code()}`)).status, 200);
});

test('rede: sem convite o cadastro responde 403 e diz qual campo corrigir', async t => {
  const { db, post, signIn, registration } = await redeApp(t);
  const response = await post('/api/rede/cadastro', registration, await signIn(ana));
  assert.deepEqual([response.status, await response.json()], [403, { error: 'O graao é só para quem recebe convite. Peça o seu a quem já está na rede.', code: 'invite_required' }]);
  assert.equal(await count(db), 0);
});

test('rede: nome de usuário livre, em uso e inválido', async t => {
  const { get, join } = await redeApp(t);
  const { cookie } = await join(ana, 'ana.souza');
  const free = async handle => (await get('/api/rede/nome-livre?handle=' + encodeURIComponent(handle), cookie)).json();
  assert.deepEqual(await free('bia'), { free: true });
  assert.deepEqual(await free('Ana.Souza'), { free: false, error: 'Este nome de usuário já está em uso.' });
  assert.deepEqual(await free('orkut'), { free: false, error: 'Este nome de usuário não está disponível.' });
});

test('rede: sem a migração a pessoa vê a manutenção e não entra', async t => {
  const { get, post, signIn, registration, members } = await redeApp(t, { dbFactory: () => ({ rpc: async () => { throw redeError('PGRST202'); } }) });
  const cookie = await signIn(ana);
  for (const path of [start, direct, welcome]) {
    const response = await get(path, cookie);
    assert.equal(response.status, 503, path);
    assert.match(await response.text(), /A rede social está em manutenção\./);
  }
  const saved = await post('/api/rede/cadastro', registration, cookie);
  assert.deepEqual([saved.status, (await saved.json()).error], [503, 'A rede social está em manutenção.']);
  assert.deepEqual(await members(), []);
});

test('rede: conta suspensa vê o aviso e não entra', async t => {
  const { db, get, join, members } = await redeApp(t);
  const { cookie } = await join(ana, 'ana.souza');
  await db.sql("update public.go_rede_people set status = 'suspended'");
  for (const path of [start, direct, welcome]) {
    const response = await get(path, cookie);
    assert.equal(response.status, 403, path);
    assert.match(await response.text(), /Sua conta está suspensa\. Para pedir revisão, escreva para o suporte\./);
  }
  assert.deepEqual(await members(), []);
});

test('rede: termos novos pedem só o aceite', async t => {
  const { db, get, post, join } = await redeApp(t);
  const { cookie } = await join(ana, 'ana.souza');
  await db.sql("update public.go_rede_people set terms_version = '2026-01'");
  assert.equal((await get(start, cookie)).headers.get('location'), welcome);
  const html = await (await get(welcome, cookie)).text();
  assert.match(html, /name="acceptTerms"/);
  assert.doesNotMatch(html, /name="birthDate"|name="invite"/);
  assert.equal((await post('/api/rede/cadastro', { acceptTerms: true }, cookie)).status, 200);
  assert.equal((await get(start, cookie)).headers.get('location'), direct);
});

test('rede: com a rede desligada nada muda', async t => {
  const { get, signIn } = await redeApp(t, { rede: '0' });
  const cookie = await signIn(ana);
  assert.equal((await get(welcome, cookie)).status, 404);
  assert.equal((await get(start, cookie)).headers.get('location'), direct);
  assert.match(await (await get('/rede-social')).text(), /Um lugar para reencontrar pessoas/);
});

test('rede: ligada, a entrada e os arquivos são os do visual novo', async t => {
  const { get } = await redeApp(t);
  const html = await (await get('/rede-social')).text();
  assert.match(html, /A rede social da galera do marketing/);
  for (const id of ['access-form', 'google-form', 'form-status', 'password', 'password-toggle', 'submit-button', 'name-field', 'email-field', 'forgot-link', 'switch-link', 'switch-prompt', 'google-options', 'password-hint']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  for (const [, path] of html.matchAll(/(?:href|src)="(\/rede-social\/[^"]+\.(?:css|js|woff2|webp|webmanifest))"/g)) assert.equal((await get(path)).status, 200, path);
  assert.equal((await get('/rede-social/app/../../server.mjs')).status, 404);
  assert.equal((await get('/rede-social/app/entrar.html')).status, 404);
});

test('rede: em outro domínio as rotas não existem', async () => {
  const route = createRedeRoutes({ root: '.', session: { user: () => assert.fail('não deve olhar a sessão') }, enabled: true });
  for (const origin of ['https://agencia.com.br', 'https://gestordenegocios.graao.com']) {
    for (const path of [welcome, '/api/rede/cadastro', '/convites', '/perfil/ana']) {
      assert.equal(await route({ req: { headers: {} }, res: {}, p: path, method: 'GET', url: new URL(origin + path) }), NEXT_ROUTE);
    }
  }
});

test('rede: sem login a API responde 401, e de outro site responde 403', async t => {
  const { post, registration } = await redeApp(t);
  const response = await post('/api/rede/cadastro', registration);
  assert.deepEqual([response.status, (await response.json()).error], [401, 'Entre para continuar.']);
  assert.equal((await post('/api/rede/cadastro', registration, '', { 'sec-fetch-site': 'same-site' })).status, 403);
});

test('rede: uma sessão antiga do portal da rede passa pelas boas-vindas', async t => {
  const { get, join, signIn, post } = await redeApp(t);
  const old = await get('/portal/demo', 'graao_portal=sessao-antiga');
  assert.deepEqual([old.status, old.headers.get('location')], [303, start]);
  assert.equal((await get('/portal/demo', await signIn(ana))).headers.get('location'), start);
  const { cookie } = await join(ana, 'ana.souza');
  const page = await get('/portal/demo', cookie);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /identidade\.css/);
  assert.equal((await post('/api/client-portal/demo/exchange', { token: 'x'.repeat(43) })).status, 403);
});

test('rede: a API do portal da rede também exige o cadastro', async t => {
  const { db, get, join, signIn } = await redeApp(t);
  const refused = await get('/api/client-portal/demo/my-communities', await signIn(ana));
  assert.deepEqual([refused.status, (await refused.json()).error], [403, 'Entre por graao.com para participar.']);
  const { cookie } = await join(ana, 'ana.souza');
  const entry = await get(direct, cookie), portal = entry.headers.getSetCookie().find(line => line.startsWith('graao_portal=')).split(';')[0];
  assert.equal((await get('/api/client-portal/demo/my-communities', `${cookie}; ${portal}`)).status, 200);
  await db.sql("update public.go_rede_people set status = 'suspended'");
  assert.equal((await get('/api/client-portal/demo/my-communities', `${cookie}; ${portal}`)).status, 403, 'suspender fecha a comunidade na hora');
});

test('rede: o portal da rede não aceita entrada só por e-mail', async t => {
  const { post, env } = await redeApp(t);
  const refused = await post(`/api/client-portal/demo/community-visit/${env.GRAAO_SOCIAL_COMMUNITY}`, { email: 'caio@example.test' });
  assert.deepEqual([refused.status, (await refused.json()).error], [403, 'Entre por graao.com para participar.']);
});

test('rede: os portais das outras subcontas não mudam', async t => {
  const { env, get, post } = await redeApp(t), community = env.GRAAO_SOCIAL_COMMUNITY;
  env.GRAAO_SOCIAL_WORKSPACE = 'outra-subconta';
  assert.equal((await get('/portal/demo')).status, 200);
  assert.equal((await get('/api/client-portal/demo/my-communities')).status, 401);
  assert.notEqual((await post(`/api/client-portal/demo/community-visit/${community}`, { email: 'caio@example.test' })).status, 403);
});

test('rede: com a rede desligada o portal da rede segue como hoje', async t => {
  const { env, get } = await redeApp(t, { rede: '0' });
  assert.equal((await get('/portal/demo')).status, 200);
  assert.equal((await get(`/api/client-portal/demo/community-visit/${env.GRAAO_SOCIAL_COMMUNITY}`)).status, 200);
});

test('rede: cada acesso guarda o IP de quem entrou', async t => {
  const { db, get, join } = await redeApp(t);
  const { cookie } = await join(ana, 'ana.souza');
  await db.sql('delete from public.go_rede_access_log');
  assert.equal((await get('/convites', cookie, { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })).status, 200);
  assert.equal((await get('/portal/demo', cookie, { 'x-forwarded-for': '203.0.113.8' })).status, 200);
  assert.equal((await get('/convites', cookie, { 'x-forwarded-for': 'isto não é um ip'.normalize('NFD').replace(/[^\x20-\x7e]/g, '') })).status, 200);
  const rows = await db.sql('select host(ip) as ip from public.go_rede_access_log order by ip');
  assert.deepEqual(rows.map(row => row.ip), ['203.0.113.7', '203.0.113.8']);
});

test('rede: a equipe da subconta entra no portal sem cadastro na rede, e quem não é da equipe não', async () => {
  const visit = async workspaceAccess => {
    let status = 0;
    const route = createPortalRoutes({ root: '.', ready: null, portalApi: /^$/, portalPage: /^\/portal\/([\w-]+)$/, clientPortal: {}, auth: { hasSession: () => true },
      publicAccountPolicy: async () => true, workspaceAccess, isSocialPortal: () => false, redeGate: async () => false });
    const url = new URL('https://gestordenegocios.graao.com/portal/demo');
    const res = { setHeader() {}, writeHead: (code, headers) => { status = [code, headers.Location]; }, end() {} };
    await route({ req: { headers: {} }, res, p: url.pathname, method: 'GET', url, proto: 'https', send: code => { status = code; } });
    return status;
  };
  assert.equal(await visit(async () => ({})), 200);
  assert.deepEqual(await visit(async () => { throw new Error('sem acesso'); }), [303, 'https://graao.com/rede-social/inicio']);
});

const bucket = () => {
  const removed = [];
  return { removed, put: async () => {}, remove: async key => { removed.push(key); }, downloadUrl: key => 'https://arquivos.example/' + key };
};
const jpeg = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]).toString('base64')}`;

test('os termos abrem sem login', async t => {
  for (const rede of ['1', '0']) {
    const { get } = await redeApp(t, { rede }), page = await get('/rede-social/termos');
    assert.equal(page.status, 200, rede);
    assert.match(await page.text(), /<h1>Termos de uso da rede social do graao<\/h1>/);
  }
  const { readFile } = await import('node:fs/promises');
  for (const file of ['rede-social/index.html', 'rede-social/app/entrar.html']) {
    const entry = await readFile(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(entry, /href="\/rede-social\/termos"/, file);
    assert.match(entry, /href="\/privacidade"/, file);
  }
});

test('a conta mostra o que dá para fazer com os dados', async t => {
  const { get, join } = await redeApp(t), { cookie } = await join(ana, 'ana.souza');
  const page = await get('/configuracoes', cookie), text = await page.text();
  assert.equal(page.status, 200);
  assert.match(text, /href="\/api\/rede\/meus-dados"/);
  assert.match(text, /Seu perfil e sua foto são apagados agora e não voltam\. O que você escreveu na comunidade continua lá, sem esta conta\. O seu login do graao continua valendo, porque também serve ao Gestor de negócios\./);
  assert.match(text, /data-delete/);
  assert.equal((await get('/configuracoes')).headers.get('location'), '/rede-social');
});

test('baixar meus dados só entrega os dados de quem pediu', async t => {
  const { get, post, join } = await redeApp(t), mine = await join(ana, 'ana.souza'), hers = await join(bia, 'bia.reis');
  await post('/api/rede/perfil', { name: 'Bia Reis', headline: 'Frase da Bia', city: 'Natal', about: {}, privacy: {} }, hers.cookie);
  const file = await get('/api/rede/meus-dados', mine.cookie);
  assert.equal(file.status, 200);
  assert.match(file.headers.get('content-disposition'), /^attachment; filename="graao-meus-dados\.json"$/);
  assert.equal(file.headers.get('cache-control'), 'no-store');
  const text = await file.text(), data = JSON.parse(text);
  assert.equal(data.conta.email, ana.email);
  assert.equal(data.conta.nomeDeUsuario, 'ana.souza');
  for (const other of [bia.email, 'bia.reis', 'Frase da Bia', 'Natal', hers.person.id]) assert.ok(!text.includes(other), other);
  assert.equal((await get('/api/rede/meus-dados')).status, 401);
});

test('apagar pede o próprio nome de usuário', async t => {
  const { db, post, join } = await redeApp(t), mine = await join(ana, 'ana.souza');
  await join(bia, 'bia.reis');
  for (const handle of ['bia.reis', '', undefined]) {
    const refused = await post('/api/rede/apagar', { handle }, mine.cookie);
    assert.deepEqual([refused.status, (await refused.json()).error], [400, 'Digite o seu nome de usuário para confirmar.']);
  }
  assert.equal((await db.rpc('go_rede_person_by_auth', { p_auth: ana.id })).status, 'active');
});

test('apagar limpa o perfil, a foto e as sessões, e preserva o login', async t => {
  const r2 = bucket(), app = await redeApp(t, { r2 }), { calls, get, post, join, members } = app;
  const mine = await join(ana, 'ana.souza'), hers = await join(bia, 'bia.reis');
  const { photo } = await (await post('/api/rede/foto', { data: jpeg }, mine.cookie)).json();
  const entry = await get(direct, mine.cookie), portal = entry.headers.getSetCookie().find(line => line.startsWith('graao_portal=')).split(';')[0];
  const done = await post('/api/rede/apagar', { handle: ' Ana.Souza ' }, `${mine.cookie}; ${portal}`);
  assert.deepEqual([done.status, await done.json()], [200, { url: '/rede-social' }]);
  assert.deepEqual(r2.removed, ['rede/fotos/' + photo.split('/').pop()]);
  const expired = done.headers.getSetCookie();
  assert.ok(expired.some(line => line.startsWith('graao_portal=;') && /Max-Age=0/.test(line)), 'cookie do portal expirado');
  assert.ok(expired.some(line => line.startsWith('graao_social_auth=;') && /Max-Age=0/.test(line)), 'cookie da rede expirado');
  assert.equal((await get('/perfil/ana.souza', hers.cookie)).status, 404);
  assert.equal((await members()).find(member => member.email === ana.email)?.display?.name, 'Conta apagada');
  assert.notEqual((await get('/api/client-portal/demo/my-communities', `${hers.cookie}; ${portal}`)).status, 200, 'a sessão do portal de quem apagou acabou');
  assert.ok(!calls.some(call => call.path.includes('/auth/v1/admin')));
  assert.equal((await post('/rede-social/auth/entrar', { email: ana.email, senha: 'x' })).status, 200, 'o login continua');
});
