// White Label em graao.com/app, 03/12: com a marca da agência configurada (nome, logotipo e cor), o carregamento ainda
// mostrava o gato, "Abrindo o graao…" e as frases do graao. Em graao.com a página não sabe de quem é a conta antes de
// /api/state; agora a marca da última abertura fica guardada neste navegador e o app.html a usa já no primeiro desenho.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { bootScreen, rememberBrand, forgetBrand } from '../ui/icons.js';

const app = readFileSync(new URL('../ui/app.html', import.meta.url), 'utf8');
const logo = `/asset/${'d'.repeat(64)}.png`;
const scripts = [...app.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(code => code.includes('marca'));

/** Troca um global durante o teste e devolve o original no fim (o npm test roda todos os arquivos num processo só). */
function swapGlobal(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  t.after(() => { if (original) Object.defineProperty(globalThis, name, original); else delete globalThis[name]; });
}

/** O app.html antes do JavaScript do app: o <html>, o título da aba e a tela de carregamento estática. */
function openPage({ saved, dataset = {} } = {}) {
  const storage = new Map(saved === undefined ? [] : [['graao.marca', saved]]);
  const node = tag => ({ tag, className: '', textContent: '', src: '', alt: null });
  const boot = { className: 'boot', kids: ['gato', 'frase'], replaceChildren(...kids) { this.kids = kids; } };
  const document = {
    documentElement: { dataset },
    title: 'graao',
    querySelector: selector => (selector === '#app > .boot' ? boot : null),
    createElement: node
  };
  const localStorage = { getItem: key => storage.get(key) ?? null };
  const context = vm.createContext({ document, localStorage });
  for (const code of scripts) vm.runInContext(code, context);
  return { dataset, document, boot };
}

test('o app.html tem um script que lê a marca guardada e outro que redesenha o carregamento', () => {
  assert.equal(scripts.length, 2, 'um no <head> (antes do primeiro desenho) e um logo depois do #app');
  const head = app.slice(0, app.indexOf('</head>'));
  assert.ok(head.includes(scripts[0]), 'a marca entra no <html> antes das folhas de estilo');
});

test('com a marca guardada, graao.com/app abre com o logotipo e o nome da agência, sem o gato nem as frases', () => {
  const { dataset, document, boot } = openPage({ saved: JSON.stringify({ name: 'MIDI', logo }) });
  assert.deepEqual({ ...dataset }, { marca: 'conta', marcaNome: 'MIDI', marcaLogo: logo });
  assert.equal(document.title, 'MIDI');
  assert.equal(boot.className, 'boot boot-live boot-marca', 'boot-live esconde o gato do .boot::before');
  assert.deepEqual(boot.kids.map(k => [k.tag, k.className, k.textContent || k.src]), [['img', 'boot-logo', logo], ['strong', 'boot-title', 'Abrindo MIDI…']]);
  assert.equal(boot.kids[0].alt, '');
});

test('um logotipo fora do padrão fica de fora; sem marca guardada ou com lixo, o carregamento segue o do graao', () => {
  const bad = openPage({ saved: JSON.stringify({ name: 'MIDI', logo: 'javascript:alert(1)' }) });
  assert.equal(bad.dataset.marcaLogo, undefined);
  assert.deepEqual(bad.boot.kids.map(k => k.tag), ['strong']);

  for (const saved of [undefined, '{quebrado', JSON.stringify({ logo }), JSON.stringify({ name: '   ' })]) {
    const page = openPage({ saved });
    assert.deepEqual({ ...page.dataset }, {}, String(saved));
    assert.equal(page.document.title, 'graao');
    assert.deepEqual(page.boot.kids, ['gato', 'frase']);
  }
});

test('no domínio da agência vale a marca que o servidor montou, não a guardada', () => {
  const server = { marca: 'agencia', marcaNome: 'Agência do Domínio' };
  const { dataset, boot } = openPage({ saved: JSON.stringify({ name: 'MIDI', logo }), dataset: { ...server } });
  assert.deepEqual({ ...dataset }, server);
  assert.deepEqual(boot.kids, ['gato', 'frase'], 'o servidor já trocou a tela estática (white-label.mjs brandedPage)');
});

test('o carregamento desenhado pelo app usa a marca guardada', t => {
  swapGlobal(t, 'document', { documentElement: { dataset: { marca: 'conta', marcaNome: 'MIDI', marcaLogo: logo } }, querySelectorAll: () => [] });
  const html = bootScreen('Abrindo o graao…');
  assert.match(html, new RegExp(`<img class="boot-logo" src="${logo}" alt="">`));
  assert.match(html, /Abrindo MIDI…/);
  assert.doesNotMatch(html, /g-gato|boot-quip|graao/);
  const css = readFileSync(new URL('../ui/graao.css', import.meta.url), 'utf8');
  assert.match(css, /:root\[data-marca=conta\] \.boot::before/, 'o gato estático some antes de o script redesenhar a tela');
  assert.match(css, /:root\[data-marca=conta\] \.boot:not\(\.boot-marca\) \.boot-title\{visibility:hidden\}/, 'nem o "Abrindo o graao…" estático aparece');
});

test('o app guarda o nome e o logotipo da agência, esquece a agência sem nome próprio e limpa ao sair', t => {
  const storage = new Map();
  swapGlobal(t, 'localStorage', { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) });
  rememberBrand({ name: 'MIDI', logo });
  assert.deepEqual(JSON.parse(storage.get('graao.marca')), { name: 'MIDI', logo });
  rememberBrand({ name: 'Minha agência', logo });
  assert.equal(storage.has('graao.marca'), false, 'subconta pessoal ou agência sem nome: volta o graao');
  for (const name of ['graao', 'GO Workspace', 'My Agency']) {
    rememberBrand({ name: 'MIDI', logo });
    rememberBrand({ name, logo: '' });
    assert.equal(storage.has('graao.marca'), false, `a agência do próprio graao (${name}) carrega com o gato`);
  }
  rememberBrand({ name: 'MIDI', logo: '' });
  assert.deepEqual(JSON.parse(storage.get('graao.marca')), { name: 'MIDI', logo: '' });
  forgetBrand();
  assert.equal(storage.has('graao.marca'), false);
  rememberBrand({ name: 'MIDI', logo: '' });
  assert.ok(storage.has('graao.marca'), 'depois de sair, a próxima abertura guarda de novo');
});
