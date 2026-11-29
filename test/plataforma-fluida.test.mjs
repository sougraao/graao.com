// Visual fluido em toda a plataforma (2026-11-29): navegação, tabelas, campos, cartões e títulos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glass = readFileSync(resolve(root, 'ui/liquid-glass.css'), 'utf8').replace(/\r\n/g, '\n');
// Só regras fora de @media: os blocos de acessibilidade e celular sobrescrevem de propósito.
const top = glass.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*{(?:[^{}]*{[^{}]*})*[^{}]*}/g, '');
/** Seletores de uma lista, separados só nas vírgulas de fora dos parênteses. */
const parts = list => {
  const out = []; let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === ',' && !depth) { out.push(cur); cur = ''; continue; }
    if (ch === '(') depth++; if (ch === ')') depth--;
    cur += ch;
  }
  return [...out, cur].map(part => part.replace(/\s+/g, ' ').trim());
};
/** Corpo da última regra que casa (a última vence na cascata): texto exato do seletor ou função sobre a lista. */
const rule = pick => {
  const hit = typeof pick === 'string' ? list => parts(list).includes(':root:root ' + pick) : pick;
  let found;
  for (const match of top.matchAll(/([^{}]+){([^{}]*)}/g)) if (hit(match[1].trim())) found = match[2];
  assert.ok(found !== undefined, `regra para ${pick}`);
  return found;
};

test('O item ativo da barra lateral é uma pílula preenchida com a cor da marca', () => {
  const css = rule('.g-side .nav-link.current');
  assert.match(css, /background:var\(--g-brand-fill\)/);
  assert.match(css, /color:var\(--g-brand-on\)/);
  assert.match(css, /border-radius:var\(--r-pill\)/);
  assert.match(rule('.g-side .nav-link.current svg'), /color:var\(--g-brand-on\)/);
  assert.match(rule('.g-side .nav-link'), /transition:/);
});

test('A tabela de registros não tem linhas verticais e as tags são pílulas', () => {
  assert.match(rule('.bui-rec-td'), /border-right:0/);
  assert.match(rule('.bui-rec-tag'), /border-radius:var\(--r-pill\)/);
  const card = rule('.bui-card.bui-rec');
  assert.match(card, /border-radius:var\(--r-card\)/);
  assert.match(card, /box-shadow:var\(--g-card-shadow\)/);
});

test('Campos e seletores têm canto mais redondo e anel da marca no foco', () => {
  assert.match(rule(list => list.includes('textarea') && !list.includes(':focus')), /border-radius:var\(--r-group\)/);
  assert.match(rule('.g-select-trigger'), /border-radius:var\(--r-group\)/);
  assert.match(rule(list => list.includes('textarea') && list.includes(':focus')), /box-shadow:var\(--g-focus\)/);
});

test('Cartões do pipeline e escolhas sobem ao passar o mouse, exceto com movimento reduzido', () => {
  assert.match(rule('.deal'), /box-shadow:var\(--g-card-shadow\)/);
  const hover = rule(':is(.deal,.choice):hover');
  assert.match(hover, /transform:translateY\(-2px\)/);
  assert.match(hover, /box-shadow:var\(--g-card-shadow-hover\)/);
  assert.match(glass, /prefers-reduced-motion:reduce\)\{[^}]*:is\(\.deal,\.choice\):hover\{transform:none\}/);
});

test('O título da página ganha um traço curto na cor da marca', () => {
  const css = rule('.page-head h1::after');
  assert.match(css, /content:""/);
  assert.match(css, /background:var\(--g-brand-fill\)/);
  assert.match(css, /border-radius:var\(--r-pill\)/);
});
