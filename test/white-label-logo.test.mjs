// White Label, 03/12 (graao.com/app, Mídia Sudoeste): o ícone da aba continuava o gato do graao, e o logotipo
// horizontal da agência era recortado num quadrado (object-fit: cover) no menu, no carregamento e nas configurações.
// Agora o logotipo vira o ícone da aba, inteiro e centralizado num quadrado transparente, e aparece na proporção dele.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { faviconFit, logoFavicon } from '../ui/icons.js';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const logo = `/asset/${'e'.repeat(64)}.png`;

/** Image e canvas de mentira: guardam o que foi desenhado. */
function fakeDrawing({ width = 480, height = 120 } = {}) {
  const drawn = [];
  const images = [];
  class Img {
    constructor() { images.push(this); }
    set src(value) { this.url = value; this.naturalWidth = width; this.naturalHeight = height; }
    get src() { return this.url; }
  }
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: (...args) => drawn.push(args) }), toDataURL: type => `data:${type};base64,QUFB` };
  return { Img, canvas, drawn, images };
}

test('o logotipo entra inteiro no quadrado do ícone, centralizado e sem esticar', () => {
  assert.deepEqual(faviconFit(480, 120), { x: 0, y: 24, w: 64, h: 16 }, 'horizontal: largura toda, centralizado na altura');
  assert.deepEqual(faviconFit(100, 100), { x: 0, y: 0, w: 64, h: 64 });
  assert.deepEqual(faviconFit(60, 240), { x: 24, y: 0, w: 16, h: 64 }, 'vertical: altura toda, centralizado na largura');
});

test('logoFavicon desenha o logotipo num PNG quadrado de 64 px', async () => {
  const { Img, canvas, drawn, images } = fakeDrawing();
  const doc = { createElement: tag => (tag === 'canvas' ? canvas : null) };
  const pending = logoFavicon(logo, { doc, Img });
  assert.equal(images[0].src, logo);
  assert.equal(drawn.length, 0, 'só desenha depois de a imagem carregar');
  images[0].onload();
  assert.equal(await pending, 'data:image/png;base64,QUFB');
  assert.deepEqual([canvas.width, canvas.height], [64, 64]);
  assert.deepEqual(drawn[0].slice(1), [0, 24, 64, 16]);
});

test('logoFavicon recusa a imagem que não carrega', async () => {
  const { Img, canvas, images } = fakeDrawing();
  const pending = logoFavicon(logo, { doc: { createElement: () => canvas }, Img });
  images[0].onerror();
  await assert.rejects(pending);
});

test('com a marca guardada, o app.html já abre com o logotipo no ícone da aba', () => {
  const app = read('ui/app.html');
  const head = [...app.slice(0, app.indexOf('</head>')).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(code => code.includes('graao.marca'));
  const run = ({ saved, link }) => {
    const { Img, canvas, drawn, images } = fakeDrawing();
    const document = { documentElement: { dataset: {} }, title: 'graao', createElement: tag => (tag === 'canvas' ? canvas : null), querySelector: selector => (selector === 'link[rel="icon"]' ? link : null) };
    vm.runInContext(head, vm.createContext({ document, localStorage: { getItem: () => saved }, Image: Img }));
    for (const image of images) image.onload?.();
    return { drawn, images };
  };
  const link = { dataset: {}, attrs: { href: '/favicon.svg' }, getAttribute(key) { return this.attrs[key]; }, setAttribute(key, value) { this.attrs[key] = value; } };
  const { drawn } = run({ saved: JSON.stringify({ name: 'Mídia Sudoeste', logo }), link });
  assert.deepEqual(drawn[0].slice(1), [0, 24, 64, 16]);
  assert.equal(link.attrs.href, 'data:image/png;base64,QUFB');
  assert.equal(link.dataset.graaoFavicon, '/favicon.svg', 'o app ainda sabe voltar ao gato');

  const painted = { dataset: { graaoFavicon: '/favicon.svg' }, attrs: { href: 'data:image/png;base64,APP' }, getAttribute(key) { return this.attrs[key]; }, setAttribute(key, value) { this.attrs[key] = value; } };
  run({ saved: JSON.stringify({ name: 'Mídia Sudoeste', logo }), link: painted });
  assert.equal(painted.attrs.href, 'data:image/png;base64,APP', 'se o app já pintou o ícone, o script não troca de novo');

  const none = run({ saved: JSON.stringify({ name: 'Mídia Sudoeste', logo: '' }), link: { ...link, dataset: {}, attrs: { href: '/favicon.svg' } } });
  assert.equal(none.images.length, 0, 'sem logotipo, fica o gato');
});

test('o app troca o ícone da aba pelo logotipo da agência nas subcontas e volta ao gato no painel da agência', () => {
  const graao = read('ui/graao.js');
  assert.match(graao, /export function setFaviconLogo\(/);
  assert.match(graao, /logoFavicon\(faviconLogo\)/);
  assert.match(read('ui/app.js'), /setFaviconLogo\(mobileShell\.active\(\) \? '' : c\.agency\?\.logo\)/);
  assert.match(read('ui/agency.js'), /setFaviconLogo\(domainBrand\(\)\?\.logo \|\| ''\)/, 'no domínio da agência, o logotipo dela');
});

test('o logotipo aparece na proporção dele: nada de recorte em quadrado', () => {
  const css = ['ui/graao.css', 'ui/agency.css', 'ui/verify.css'].map(read).join('\n');
  const rules = selector => [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, sel]) => sel.split(',').some(s => s.trim().endsWith(selector))).map(([, , body]) => body).join(';');
  for (const selector of ['.boot-logo', '.ag-logo', '.ag-logo-preview img', '.vf-brand-logo', '.side-avatar-logo img']) {
    const body = rules(selector);
    assert.ok(body, selector);
    assert.doesNotMatch(body, /object-fit:\s*cover/, `${selector} não recorta`);
    assert.match(body, /object-fit:\s*contain/, `${selector} mostra a imagem inteira`);
  }
  for (const selector of ['.boot .boot-logo', '.g-side .logo .ag-logo', '.vf-brand-logo']) {
    assert.match(rules(selector), /width:\s*auto/, `${selector}: a largura segue a proporção do logotipo`);
  }
});
