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
