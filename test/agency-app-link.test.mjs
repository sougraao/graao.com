// O link de instalação dos apps da agência (desktop e móvel) saía com o endereço em que o painel estava aberto
// (www.graao.com), mesmo com o domínio White Label da agência no ar; o campo "Domínio (opcional)" do app desktop era
// salvo e nada o usava (3/12/2026). O link usa o domínio White Label da agência, e o endereço aberto só sem ele.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appOrigin } from '../ui/app-link.js';
import { desktopPage } from '../ui/agency-desktop.js';
import { createMobileCreator } from '../ui/agency-mobile.js';

const published = { appName: 'soci', title: 'Tudo num lugar', subtitle: 'Entre para começar', icon: '/x.png', status: 'published', version: 1, publishedAt: '2026-12-03T22:58:37.000Z' };
const agency = domain => ({ company: { domain }, desktopApp: { ...published } });

test('o endereço dos apps é o domínio White Label da agência; sem ele, o endereço aberto', () => {
  assert.equal(appOrigin('soci.app.br', 'https://www.graao.com'), 'https://soci.app.br');
  assert.equal(appOrigin('', 'https://www.graao.com'), 'https://www.graao.com');
  assert.equal(appOrigin(undefined, 'http://localhost:4317/'), 'http://localhost:4317');
});

test('app desktop: o link para instalar sai com o domínio da agência', () => {
  const html = desktopPage(agency('soci.app.br'), 'https://www.graao.com', 'agency-f6');
  assert.match(html, /<input readonly value="https:\/\/soci\.app\.br\/desktop\/agency-f6\/">/);
  assert.match(html, /href="https:\/\/soci\.app\.br\/desktop\/agency-f6\/"/, 'o Abrir também');
  assert.match(html, /data-id="https:\/\/soci\.app\.br\/desktop\/agency-f6\/"/, 'e o Copiar link');
  assert.doesNotMatch(html, /www\.graao\.com\/desktop/);
  assert.doesNotMatch(html, /name="domain"/, 'o campo de domínio próprio do app, que nada usava, sai');
  assert.match(html, /soci\.app\.br/);
  assert.match(html, /href="#agency\/settings\/company"/, 'leva ao White Label para trocar o domínio');
});

test('app desktop sem domínio White Label: o link usa o endereço aberto e a tela diz onde configurar', () => {
  const html = desktopPage(agency(''), 'https://www.graao.com', 'agency-f6');
  assert.match(html, /<input readonly value="https:\/\/www\.graao\.com\/desktop\/agency-f6\/">/);
  assert.match(html, /href="#agency\/settings\/company"/);
});

test('app móvel: o link de instalação sai com o domínio da agência', t => {
  // O criador ouve a troca de # do navegador ao nascer: aqui, o mínimo para ele existir fora do navegador.
  const stubs = { location: { hash: '' }, addEventListener: () => {} };
  for (const [key, value] of Object.entries(stubs)) if (!(key in globalThis)) { globalThis[key] = value; t.after(() => { delete globalThis[key]; }); }
  let domain = 'soci.app.br';
  const creator = createMobileCreator({ getApp: () => ({ status: 'published' }), agencyId: () => 'agency-f6', origin: () => appOrigin(domain, 'https://www.graao.com'),
    head: () => '', act: async () => {}, flash: () => {}, rerender: () => {} });
  assert.equal(creator.link(), 'https://soci.app.br/mobile/agency-f6/');
  domain = '';
  assert.equal(creator.link(), 'https://www.graao.com/mobile/agency-f6/', 'segue o domínio salvo depois');
});
