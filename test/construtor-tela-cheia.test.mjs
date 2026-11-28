import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = async file => (await readFile(new URL(`../ui/${file}`, import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (source, selector) => [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, selectors]) => selectors.split(',').some(sel => sel.trim() === selector)).map(([, , body]) => body).join(';');

// A plataforma roda com html{zoom:.9}: 100dvh dentro dela vale 90% da tela. O construtor media a altura pela janela
// (calc(100dvh - 96px)) e sobrava uma faixa vazia embaixo; agora ele ocupa o espaço que a tela dá a ele.
test('o construtor com IA ocupa a altura da tela sem medir a janela', async () => {
  const builder = await css('studio-builder.css');
  const vb = rule(builder, '.vb');
  assert.doesNotMatch(vb, /\b100d?vh\b/, '.vb não pode tirar a altura de 100dvh/100vh: o zoom de 90% encolhe esse valor');
  assert.match(vb, /flex:\s*1/, '.vb cresce até o fim da tela');
  const shell = rule(builder, '.screen:has(> .studio-shell > .vb) > .studio-shell');
  assert.match(shell, /display:\s*flex/);
  assert.match(shell, /flex:\s*1/);
});

// A caixa do construtor (.studio-shell) não pode encolher abaixo do que ele ocupa: senão o .vb transborda e a linha
// do rodapé, que vem logo depois da caixa, fica por cima da prévia (tela estreita, chat e prévia empilhados) ou do
// fim dos painéis (janela baixa, abaixo dos 520px mínimos).
test('o construtor não transborda a própria caixa em tela estreita ou baixa', async () => {
  const builder = await css('studio-builder.css');
  const [desktop, narrow] = builder.split(/@media\s*\(max-width:\s*900px\)/);
  const shell = '.screen:has(> .studio-shell > .vb) > .studio-shell';
  assert.match(rule(desktop, shell), /min-height:\s*520px/, 'em janela baixa a caixa guarda os 520px e a tela rola');
  assert.doesNotMatch(rule(desktop, '.vb'), /min-height:\s*520px/, 'o mínimo fica na caixa, não no .vb que transborda dela');
  assert.match(rule(narrow, shell), /flex:\s*1 0 auto/, 'empilhado, a caixa cresce com o conteúdo e nunca encolhe');
});

test('uma resposta que não é JSON vira um aviso legível, não "Unexpected token <"', async () => {
  const { responseData } = await import('../ui/resposta-da-api.js');
  const page = new Response('<!DOCTYPE html><html><body>An error occurred</body></html>', { status: 504, headers: { 'Content-Type': 'text/html' } });
  const data = await responseData(page);
  assert.equal(typeof data.error, 'string');
  assert.doesNotMatch(data.error, /Unexpected token|JSON/);
  assert.match(data.error, /servidor/i);

  const json = new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
  assert.deepEqual(await responseData(json), { ok: true });

  const { default: es } = await import('../ui/locales/es.js');
  assert.ok(data.error in es, 'o aviso tem tradução para espanhol');
});

// Um arquivo do front-end cujo nome começa com "api" (/api-response.js) cai nas rotas da API e volta 404,
// e o app inteiro para de abrir. O módulo precisa ser servido como os outros.
test('o servidor entrega o módulo que lê as respostas da API', async t => {
  const { makeServer } = await import('../server.mjs');
  const { server, host } = makeServer({ allowLocalAccess: true, auth: null, dbPath: ':memory:', port: 0, socialScheduler: false });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://${host}:${server.address().port}/resposta-da-api.js`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /export async function responseData/);
});
