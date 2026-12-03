import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Um botão com data-sp-x sem valor tem dataset.spX === '' (falso). Testar "if (ds.spX)" faz o clique não fazer nada,
// como aconteceu com Excluir na seleção de posts. Para esses, o clique precisa usar hasAttribute ou "!== undefined".
test('Botões do planejador social sem valor no data-sp-* respondem ao clique', () => {
  const source = readFileSync(new URL('../ui/social.js', import.meta.url), 'utf8');
  const valueless = new Set([...source.matchAll(/data-sp-([a-z-]+)[ >]/g)].map(m => m[1]));
  assert.ok(valueless.has('bulk-delete'), 'the bulk delete button is one of them');
  const camel = name => 'sp' + name.replace(/(^|-)([a-z])/g, (_, __, ch) => ch.toUpperCase());
  const broken = [...valueless].filter(name => new RegExp(`if \\(ds\\.${camel(name)}\\)`).test(source));
  assert.deepEqual(broken, [], 'these buttons are checked with a truthy dataset value and never fire');
});
