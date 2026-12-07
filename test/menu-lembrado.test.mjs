// O menu lateral lembra, no navegador, se ficou expandido ou recolhido: uma escolha para a agência e outra para
// as subcontas. No celular o menu expandido cobre a tela, então ali ele abre sempre recolhido e não guarda nada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { moveNavItem, orderedNavItems, rememberNav, savedNav } from '../ui/sidebar.js';

function browser(width) {
  const saved = new Map();
  const previous = { innerWidth: globalThis.innerWidth, localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage') };
  globalThis.innerWidth = width;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, String(value)) } });
  return { saved, restore() {
    globalThis.innerWidth = previous.innerWidth;
    if (previous.localStorage) Object.defineProperty(globalThis, 'localStorage', previous.localStorage); else delete globalThis.localStorage;
  } };
}

test('agência e subcontas guardam cada uma a última escolha do menu', t => {
  const { saved, restore } = browser(1440);
  t.after(restore);
  assert.equal(savedNav('agencia', true), true);
  assert.equal(savedNav('subconta', false), false);
  rememberNav('agencia', false);
  rememberNav('subconta', true);
  assert.equal(savedNav('agencia', true), false);
  assert.equal(savedNav('subconta', false), true);
  assert.deepEqual([...saved], [['go.nav.agencia', 'closed'], ['go.nav.subconta', 'open']]);
});

test('no celular o menu abre recolhido e o clique não muda a escolha guardada', t => {
  const { saved, restore } = browser(390);
  t.after(restore);
  saved.set('go.nav.subconta', 'open');
  assert.equal(savedNav('subconta', false), false);
  rememberNav('subconta', false);
  assert.equal(saved.get('go.nav.subconta'), 'open');
});

test('sem acesso ao armazenamento o menu usa o padrão', t => {
  const { restore } = browser(1440);
  t.after(restore);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('bloqueado'); } });
  assert.equal(savedNav('agencia', true), true);
  assert.doesNotThrow(() => rememberNav('agencia', false));
});

test('a ordem pessoal ignora menus indisponíveis e acrescenta módulos novos', () => {
  const menus = ['#dashboard', '#conversations', '#contacts', '#settings'].map(href => ({ href }));
  const saved = ['#launchpad', '#contacts', '#conversations', '#contacts'];
  assert.deepEqual(orderedNavItems(menus, saved).map(item => item.href), ['#contacts', '#conversations', '#dashboard', '#settings']);
  assert.deepEqual(orderedNavItems(menus, []), menus);
});

test('o arraste reposiciona o item entre menus sem alterar a lista de origem', () => {
  const menus = ['#dashboard', '#conversations', '#contacts', '#settings'];
  assert.deepEqual(moveNavItem(menus, '#settings', '#dashboard', false), ['#settings', '#dashboard', '#conversations', '#contacts']);
  assert.deepEqual(moveNavItem(menus, '#dashboard', '#settings', true), ['#conversations', '#contacts', '#settings', '#dashboard']);
  assert.deepEqual(moveNavItem(menus, '#dashboard', '#contacts', false), ['#conversations', '#dashboard', '#contacts', '#settings']);
  assert.equal(moveNavItem(menus, '#dashboard', '#conversations', false), menus);
  assert.equal(moveNavItem(menus, '#dashboard', '#dashboard', true), menus);
  assert.equal(moveNavItem(menus, '#dashboard', '#agency/dashboard', true), menus);
});
