import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ana, bia, redeApp } from './helpers/rede-app.mjs';

const gone = /Este convite não vale mais\. Peça outro a quem convidou você\./;
const codesOf = async (app, person) => (await app.db.rpc('go_rede_invites_of', { p_person: person.id })).map(row => row.code);
const kept = response => response.headers.getSetCookie().find(line => line.startsWith('graao_social_convite='));

test('convites: o link mostra quem convidou e nada além de nome e foto', async t => {
  const app = await redeApp(t);
  const { person } = await app.join(ana, 'ana.souza', { name: 'Ana <b>Souza</b>' });
  await app.db.rpc('go_rede_person_update', { p_id: person.id, p: { city: 'Recife', headline: 'Só para quem entrou' } });
  const [code] = await codesOf(app, person), response = await app.get('/convite/' + code), html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Ana &lt;b&gt;Souza&lt;\/b&gt; convidou você para o graao/);
  for (const secret of ['<b>Souza', ana.email, 'ana.souza', 'Recife', 'Só para quem entrou', person.id, '1990']) assert.ok(!html.includes(secret), secret);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(kept(response), new RegExp(`^graao_social_convite=${code};.*Max-Age=604800;.*HttpOnly`));
});

test('convites: código usado, inexistente, malformado ou de conta suspensa responde igual', async t => {
  const app = await redeApp(t);
  const { person } = await app.join(ana, 'ana.souza');
  const [first, second] = await codesOf(app, person);
  await app.join(bia, 'bia', { invite: first });
  const pages = [await app.get('/convite/' + first), await app.get('/convite/2222222222'), await app.get('/convite/%3Cscript%3E')];
  await app.db.sql("update public.go_rede_people set status = 'suspended' where handle = 'ana.souza'");
  pages.push(await app.get('/convite/' + second));
  const bodies = new Set();
  for (const page of pages) {
    const html = await page.text();
    assert.equal(page.status, 404);
    assert.match(html, gone);
    assert.equal(kept(page), undefined);
    bodies.add(html);
  }
  assert.equal(bodies.size, 1, 'a página não conta qual dos casos aconteceu');
});

test('convites: abrir o link não gasta o convite', async t => {
  const app = await redeApp(t), code = await app.code();
  await app.get('/convite/' + code);
  const visit = await app.get('/convite/' + code);
  assert.match(await visit.text(), /Seu lugar no graao está guardado/);
  const cookie = `${await app.signIn(ana)}; ${app.cookiesOf(visit)}`;
  assert.equal((await app.post('/api/rede/cadastro', app.registration, cookie)).status, 200);
});

test('convites: criar conta sem convite responde 403 e não chega ao Supabase', async t => {
  const app = await redeApp(t);
  const account = { nome: 'Caio Lima', email: 'caio@example.test', senha: 'senha-de-teste' };
  for (const cookie of ['', 'graao_social_convite=2222222222']) {
    const refused = await app.post('/rede-social/auth/cadastro', account, cookie);
    assert.deepEqual([refused.status, await refused.json()], [403, { erro: 'convite' }]);
  }
  assert.deepEqual(app.calls, []);
  const visit = await app.get('/convite/' + await app.code());
  assert.equal((await app.post('/rede-social/auth/cadastro', account, app.cookiesOf(visit))).status, 200);
  assert.equal(app.calls.at(-1).path, '/auth/v1/signup');
  assert.ok(await app.signIn(ana), 'quem já tem conta entra como antes');
});

test('convites: com a rede desligada, criar conta segue como hoje', async t => {
  const app = await redeApp(t, { rede: '0' });
  assert.equal((await app.post('/rede-social/auth/cadastro', { nome: 'Caio', email: 'caio@example.test', senha: 'senha-de-teste' })).status, 200);
  assert.equal((await app.get('/convite/2222222222')).status, 404);
});

test('convites: a conta criada pelo Google sem convite para nas boas-vindas', async t => {
  const app = await redeApp(t), cookie = await app.signIn(ana);
  const html = await (await app.get('/rede-social/boas-vindas', cookie)).text();
  assert.match(html, /<div class="field" data-invite>/, 'o campo do código aparece');
  assert.equal(await app.db.rpc('go_rede_person_by_auth', { p_auth: ana.id }), null);
});

test('convites: as boas-vindas mostram quem convidou quando o código veio do link', async t => {
  const app = await redeApp(t);
  const { person } = await app.join(ana, 'ana.souza');
  const visit = await app.get('/convite/' + (await codesOf(app, person))[0]);
  const html = await (await app.get('/rede-social/boas-vindas', `${await app.signIn(bia)}; ${app.cookiesOf(visit)}`)).text();
  assert.match(html, /<strong>Ana Souza<\/strong> convidou você\. O nome de Ana vai aparecer no seu perfil\./);
  assert.match(html, /<div class="field" data-invite hidden>/);
});

test('convites: cada pessoa vê só os próprios 5 convites', async t => {
  const app = await redeApp(t);
  const first = await app.join(ana, 'ana.souza'), codes = await codesOf(app, first.person);
  const second = await app.join(bia, 'bia', { invite: codes[0] });
  const mine = await (await app.get('/api/rede/convites', first.cookie)).json();
  assert.equal(mine.open, true);
  assert.deepEqual(mine.items.map(item => item.url).filter(Boolean), codes.slice(1).map(code => `${app.base}/convite/${code}`).sort());
  assert.deepEqual(mine.items.filter(item => item.guest).map(item => [item.guest.name, item.url]), [['Bia Reis', undefined]]);
  const hers = await (await app.get('/api/rede/convites', second.cookie)).json();
  assert.equal(hers.items.length, 5);
  for (const code of codes) assert.ok(!JSON.stringify(hers).includes(code));
  const page = await (await app.get('/convites', first.cookie)).text();
  assert.match(page, /Bia Reis/);
  assert.equal((await app.get('/convites')).headers.get('location'), '/rede-social');
  assert.equal((await app.get('/api/rede/convites')).status, 401);
});

test('convites: antes da abertura os convites aparecem sem link', async t => {
  const app = await redeApp(t, { convites: '0' });
  const { cookie, person } = await app.join(ana, 'ana.souza'), codes = await codesOf(app, person);
  const body = await (await app.get('/api/rede/convites', cookie)).text();
  assert.deepEqual([JSON.parse(body).open, JSON.parse(body).items.length], [false, 5]);
  const page = await (await app.get('/convites', cookie)).text();
  assert.match(page, /Seus 5 convites abrem em breve\. Avisamos por aqui\./);
  for (const code of codes) assert.ok(!body.includes(code) && !page.includes(code));
  assert.equal((await app.get('/convite/' + codes[0])).status, 404);
});

test('convites: adivinhar código tem limite por conexão, e link bom não conta', async t => {
  const app = await redeApp(t), from = ip => ({ 'x-forwarded-for': ip }), good = '/convite/' + await app.code();
  for (let visit = 0; visit < 30; visit++) assert.equal((await app.get(good, '', from('203.0.113.8'))).status, 200);
  for (let visit = 0; visit < 20; visit++) assert.equal((await app.get('/convite/2222222222', '', from('203.0.113.7'))).status, 404);
  assert.equal((await app.get(good, '', from('203.0.113.7'))).status, 429);
  assert.equal((await app.get(good, '', from('203.0.113.8'))).status, 200);
});

test('convites: quem não completou o cadastro não vê convites', async t => {
  const app = await redeApp(t), cookie = await app.signIn(ana);
  assert.equal((await app.get('/convites', cookie)).headers.get('location'), '/rede-social/boas-vindas');
  const refused = await app.get('/api/rede/convites', cookie);
  assert.deepEqual([refused.status, (await refused.json()).error], [403, 'Complete o seu cadastro para continuar.']);
});

test('convites: criar conta sem convite leva à tela do código, e o código leva ao convite', async t => {
  const app = await redeApp(t), code = await app.code();
  assert.equal((await app.get('/rede-social/cadastro')).headers.get('location'), '/convite');
  const ask = await app.get('/convite');
  assert.equal(ask.status, 200);
  assert.match(await ask.text(), /name="codigo"/);
  const typed = await app.get('/convite?codigo=' + encodeURIComponent(`https://graao.com/convite/${code.toUpperCase()}`));
  assert.equal(typed.headers.get('location'), '/convite/' + code);
  const wrong = await app.get('/convite?codigo=abc');
  assert.equal(wrong.status, 404);
  assert.match(await wrong.text(), gone);
  const visit = await app.get('/convite/' + code);
  assert.equal((await app.get('/rede-social/cadastro', app.cookiesOf(visit))).status, 200);
});
