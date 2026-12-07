// O Cloudflare guarda .js e .css no navegador por 4 horas, por cima do max-age=0 da Vercel. Depois de um deploy, o
// navegador juntava o app.js novo com um graao-chat.js antigo, e o Pergunte ao <subconta> abria o chat da agência
// (3/12/2026). O HTML do app sai sem cache e com o commit em cada endereço: um deploy novo pede tudo de novo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { versionAssets } from '../asset-version.mjs';
import { makeServer, staticFiles } from '../server.mjs';

const html = `<!doctype html><html><head>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="preload" href="/fonts/plus-jakarta-sans.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/graao-chat.css">
    <script type="module" src="/app.js"></script>
    <script type="module" src="/graao.js"></script>
  </head><body></body></html>`;
const files = new Map([
  ['/app.js', 'text/javascript; charset=utf-8'], ['/graao.js', 'text/javascript; charset=utf-8'],
  ['/graao-chat.js', 'text/javascript; charset=utf-8'], ['/locales/es.js', 'text/javascript; charset=utf-8'],
  ['/style.css', 'text/css; charset=utf-8'], ['/favicon.svg', 'image/svg+xml']
]);

test('com um commit, módulos e estilos do app levam a versão no endereço', () => {
  const out = versionAssets(html, 'f7e55e6', files);
  assert.match(out, /<script type="module" src="\/app\.js\?v=f7e55e6"><\/script>/);
  assert.match(out, /<script type="module" src="\/graao\.js\?v=f7e55e6"><\/script>/);
  assert.match(out, /<link rel="stylesheet" href="\/style\.css\?v=f7e55e6"><link rel="stylesheet" href="\/graao-chat\.css\?v=f7e55e6">/);
  assert.match(out, /href="\/favicon\.svg"/, 'o favicon fica como está');
  assert.match(out, /href="\/fonts\/plus-jakarta-sans\.woff2"/, 'a fonte fica como está');

  const map = /<script type="importmap">(.*?)<\/script>/.exec(out);
  assert.ok(map, 'o mapa de módulos entra no HTML');
  assert.ok(out.indexOf('type="importmap"') < out.indexOf('type="module"'), 'o mapa vem antes do primeiro módulo');
  assert.deepEqual(JSON.parse(map[1]), { imports: {
    '/app.js': '/app.js?v=f7e55e6', '/graao.js': '/graao.js?v=f7e55e6',
    '/graao-chat.js': '/graao-chat.js?v=f7e55e6', '/locales/es.js': '/locales/es.js?v=f7e55e6'
  } }, 'todo módulo servido, também os importados de dentro de outro (import(\'./graao-chat.js\'))');
});

test('sem commit (máquina local), o HTML fica como está', () => {
  assert.equal(versionAssets(html, 'local', files), html);
  assert.equal(versionAssets(html, '', files), html);
});

test('o app servido leva a versão em todos os módulos que o servidor entrega', async t => {
  const { server, host } = makeServer({ allowLocalAccess: true, auth: null, dbPath: ':memory:', port: 0, build: 'abc1234' });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const r = await fetch(`http://${host}:${server.address().port}/app`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store', 'o HTML nunca fica em cache: é ele que diz a versão');
  const text = await r.text();
  assert.match(text, /<script type="module" src="\/app\.js\?v=abc1234"><\/script>/);
  const imports = JSON.parse(/<script type="importmap">(.*?)<\/script>/.exec(text)[1]).imports;
  const modules = [...staticFiles].filter(([, type]) => type.startsWith('text/javascript')).map(([path]) => path);
  assert.deepEqual(Object.keys(imports).sort(), modules.sort());
  assert.equal(imports['/graao-chat.js'], '/graao-chat.js?v=abc1234');
  assert.doesNotMatch(text, /href="\/[\w./-]+\.css"/, 'nenhum estilo sem versão');
});
