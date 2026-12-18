import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gameAddress } from '../rede/game.mjs';
import { gameRequest } from '../rede-social/app/agencia.js';
import { ana, redeApp } from './helpers/rede-app.mjs';

const withGame = { env: { GRAAO_REDE_JOGO: 'https://jogo.example' } };

test('jogo: quem entrou vê A agência num iframe, e a página só aceita o endereço do jogo', async t => {
  const { get, join } = await redeApp(t, withGame), { cookie } = await join(ana, 'ana.souza');
  const page = await get('/agencia', cookie), html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /<iframe[^>]*data-game[^>]*src="https:\/\/jogo\.example\/\?tema=classico"/);
  assert.match(html, /<iframe[^>]*sandbox="allow-scripts allow-same-origin"/);
  assert.match(html, /<iframe[^>]*title="[^"]+"/);
  assert.match(html, /href="\/agencia" aria-current="page"/);
  const policy = page.headers.get('content-security-policy');
  assert.match(policy, /(^|; )frame-src https:\/\/jogo\.example(;|$)/);
  assert.match(policy, /frame-ancestors 'none'/);
});

test('jogo: só abre para quem entrou e concluiu o cadastro', async t => {
  const { get, signIn } = await redeApp(t, withGame);
  assert.deepEqual([(await get('/agencia')).status, (await get('/agencia')).headers.get('location')], [303, '/rede-social']);
  const halfway = await get('/agencia', await signIn(ana));
  assert.deepEqual([halfway.status, halfway.headers.get('location')], [303, '/rede-social/boas-vindas']);
});

test('jogo: o menu leva até ele nas outras páginas, sem mudar a política delas', async t => {
  const { get, join } = await redeApp(t, withGame), { cookie } = await join(ana, 'ana.souza');
  const page = await get('/convites', cookie), html = await page.text();
  assert.equal(html.match(/href="\/agencia"/g).length, 2, 'no alto e no celular');
  assert.doesNotMatch(page.headers.get('content-security-policy'), /jogo\.example/);
});

test('jogo: sem endereço, nem a página nem o menu aparecem', async t => {
  const { get, join } = await redeApp(t), { cookie } = await join(ana, 'ana.souza');
  assert.equal((await get('/agencia', cookie)).status, 404);
  assert.doesNotMatch(await (await get('/convites', cookie)).text(), /\/agencia/);
});

test('jogo: o endereço precisa ser seguro e de fora do graao', () => {
  for (const wrong of [undefined, '', 'jogo', 'javascript:alert(1)', 'http://jogo.example', 'https://graao.com/jogo', 'https://www.graao.com']) {
    assert.equal(gameAddress(wrong), null, String(wrong));
  }
  assert.equal(gameAddress('https://jogo.example/a/').href, 'https://jogo.example/a/?tema=classico');
  assert.equal(gameAddress('http://localhost:4180').origin, 'http://localhost:4180');
});

test('jogo: a altura acompanha o jogo, dentro de um limite', () => {
  const at = { top: 100, from: 76, to: 800 };
  assert.deepEqual(gameRequest({ de: 'a-agencia', tipo: 'altura', altura: 924 }, at), { height: 924 });
  assert.deepEqual(gameRequest({ de: 'a-agencia', tipo: 'altura', altura: 1e9 }, at), { height: 6000 });
  for (const odd of ['900px;color:red', NaN, undefined, -5]) assert.deepEqual(gameRequest({ de: 'a-agencia', tipo: 'altura', altura: odd }, at), { height: 200 });
  for (const stranger of [null, 'altura', { tipo: 'altura', altura: 900 }, { de: 'a-agencia', tipo: 'outro' }]) assert.deepEqual(gameRequest(stranger, at), {});
});

test('jogo: a página rola só quando o pedaço pedido está fora da tela', () => {
  const show = (topo, base, top = 100) => gameRequest({ de: 'a-agencia', tipo: 'mostrar', topo, base }, { top, from: 76, to: 800 });
  assert.deepEqual(show(0, 400), {}, 'já está à vista');
  assert.deepEqual(show(0, 100, -500), { scroll: -576 }, 'acima da tela');
  assert.deepEqual(show(600, 900), { scroll: 200 }, 'abaixo da tela');
  assert.deepEqual(show(600, 2000), { scroll: 624 }, 'maior que a tela: para no começo');
});
