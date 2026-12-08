// Enter envia a mensagem do Chat interno (08/12): antes o campo era um textarea comum e o Enter só quebrava a linha.
// Segue os outros chats do graao (Pergunte ao Graao, widget do site, agentes): Shift+Enter quebra a linha, a
// composição de acentos (IME) não envia e no toque (celular) o Enter do teclado virtual continua quebrando a linha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { teamEnterSends } from '../ui/inbox.js';

const field = selector => ({ matches: s => s === selector });
const chatField = field('form[data-form="team-message"] textarea');
const key = (extra = {}) => ({ key: 'Enter', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, target: chatField, ...extra });

test('Enter no campo do Chat interno envia', () => {
  assert.equal(teamEnterSends(key()), true);
});

test('Shift+Enter, Ctrl/Alt/Cmd+Enter e a composição de acentos não enviam', () => {
  for (const extra of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }]) {
    assert.equal(teamEnterSends(key(extra)), false, JSON.stringify(extra));
  }
});

test('No toque o Enter quebra a linha', () => {
  assert.equal(teamEnterSends(key(), true), false);
});

test('Outras teclas e outros campos não enviam', () => {
  assert.equal(teamEnterSends(key({ key: 'a' })), false);
  assert.equal(teamEnterSends(key({ target: field('form[data-form="message"] textarea') })), false);
  assert.equal(teamEnterSends(key({ target: {} })), false);
  assert.equal(teamEnterSends(key({ target: null })), false);
});

test('app.js liga o Enter ao envio do Chat interno, sem enviar campo vazio', () => {
  const app = readFileSync(new URL('../ui/app.js', import.meta.url), 'utf8');
  assert.match(app, /import \{[^}]*\bteamEnterSends\b[^}]*\} from '\.\/inbox\.js'/);
  assert.match(app, /teamEnterSends\(e,matchMedia\('\(pointer: coarse\)'\)\.matches\)\)\{e\.preventDefault\(\);if\(e\.target\.value\.trim\(\)\)e\.target\.form\.requestSubmit\(\)/);
});
