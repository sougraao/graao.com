import test from 'node:test';
import assert from 'node:assert/strict';
import { keywordMatch, keywordRule, normalizeText } from '../keyword-match.mjs';

// Keyword triggers (Instagram Direct, Messenger, comments): a list of words, how to compare them, and words that rule a message out.
const m = (config, text) => keywordMatch(config, text);

test('Whole word does not match inside another word', () => {
  assert.equal(m({ keyword: 'oi', match: 'word' }, 'Boi bravo').matched, false);
  assert.equal(m({ keyword: 'oi', match: 'word' }, 'Oi, tudo bem?').matched, true);
  assert.equal(m({ keyword: 'quero saber', match: 'word' }, 'Eu QUERO SABER mais').matched, true);
});

test('Accents, case and punctuation do not matter', () => {
  assert.equal(m({ keyword: 'preco', match: 'equals' }, ' Preço!! ').matched, true);
  assert.equal(m({ keyword: 'Preço', match: 'word' }, 'qual o preco?').matched, true);
  assert.equal(normalizeText('  Ação   RÁPIDA '), 'acao rapida');
});

test('Starts with, contains, any message and exclusions', () => {
  assert.equal(m({ keyword: 'quero', match: 'starts' }, 'quero o link').matched, true);
  assert.equal(m({ keyword: 'quero', match: 'starts' }, 'eu quero').matched, false);
  assert.equal(m({ keyword: 'oi', match: 'contains' }, 'boi').matched, true);
  assert.deepEqual(m({ keyword: '' }, 'qualquer coisa'), { matched: true, strength: 0, keyword: '' });
  assert.equal(m({ keyword: 'link', match: 'word', exclude: 'não quero' }, 'não quero o link').matched, false);
  assert.equal(m({ keyword: '', exclude: 'spam' }, 'isso é SPAM').matched, false, 'exclusions also hold for "any message"');
});

test('A list matches on any word, with the strength of its operator', () => {
  assert.deepEqual(m({ keyword: 'QUERO\nLINK, PREÇO', match: 'word' }, 'manda o link'), { matched: true, strength: 3, keyword: 'link' });
  assert.equal(m({ keyword: '👍', match: 'equals' }, '👍').strength, 4);
  assert.equal(m({ keyword: 'quero', match: 'starts' }, 'quero').strength, 2);
  assert.equal(m({ keyword: 'quero', match: 'contains' }, 'quero').strength, 1);
  assert.deepEqual(m({ keyword: 'quero', match: 'word' }, 'nada a ver'), { matched: false, strength: 0, keyword: '' });
});

test('A keyword without a match operator keeps matching by contains', () => {
  assert.deepEqual(keywordRule({ keyword: 'QUERO, link' }), { keywords: ['QUERO', 'link'], match: 'contains', exclude: [] });
  assert.deepEqual(keywordRule({ keyword: 'a', match: 'nonsense', exclude: 'x\ny' }), { keywords: ['a'], match: 'contains', exclude: ['x', 'y'] });
  assert.equal(m({ keyword: 'oi' }, 'boi').matched, true);
});
