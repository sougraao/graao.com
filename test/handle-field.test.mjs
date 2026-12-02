import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFieldHtml } from '../ui/handle-field.js';

test('handleFieldHtml monta o campo com prefixo @ e origem do nome', () => {
  const html = handleFieldHtml({ value: 'soci', from: 'name' });
  assert.match(html, /name="handle"/);
  assert.match(html, /value="soci"/);
  assert.match(html, /data-handle-from="name"/);
  assert.match(html, />@</);
  assert.match(html, /maxlength="30"/);
  assert.match(html, /Identificador/);
  assert.doesNotMatch(html, /data-handle-person/);
  assert.match(handleFieldHtml({ from: 'first last', person: true }), /data-handle-person/);
});

test('handleFieldHtml escapa o valor', () => {
  const html = handleFieldHtml({ value: '"><script>', from: 'name' });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&quot;&gt;&lt;script&gt;/);
});

test('a dica do Identificador não estica o campo vizinho da mesma linha', async () => {
  // label é grid: sem align-content, a linha mais alta (com a dica) estica o input do lado (visto no print de Criar subconta).
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../ui/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.field-grid>label\{align-content:start\}/);
});
