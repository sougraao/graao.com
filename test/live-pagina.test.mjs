// Lives tem página própria no menu da subconta: a lista em #lives e o estúdio de cada live em #lives/live/<id>.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveStudioHash } from '../ui/live.js';
import { nav, screens } from '../ui/screens.js';
import { siteTabs } from '../ui/forms.js';

const state = () => ({
  liveSessions: [{ id: 'lv1', title: 'Live de teste', youtubeUrl: 'dQw4w9WgXcQ', status: 'draft', created: '2026-12-01T10:00:00Z' }],
  liveSuperchats: [],
  qrCodes: []
});

test('O estúdio de uma live abre em #lives/live/<id>', () => {
  assert.equal(liveStudioHash('lv1'), '#lives/live/lv1');
});

test('Lives entra no menu logo depois de Sites e sai das abas de Sites', () => {
  const ids = nav.map(([id]) => id);
  assert.equal(ids.indexOf('lives'), ids.indexOf('sites') + 1);
  assert.equal(typeof screens.lives, 'function');
  assert.ok(!siteTabs.some(([id]) => id === 'lives'));
});

test('A lista e o estúdio apontam para a página de Lives, não para Sites', () => {
  const c = { view: 'lives', tab: '', s: state(), studio: { project: '' } };
  const list = screens.lives(c);
  assert.match(list, /href="#lives\/live\/lv1"/);
  assert.doesNotMatch(list, /#sites\/lives?\b/);
  assert.doesNotMatch(list, /Seções de sites/);
  const studio = screens.lives({ ...c, tab: 'live', studio: { project: 'lv1' } });
  assert.match(studio, /href="#lives"/);
  assert.doesNotMatch(studio, /#sites\/lives?\b/);
});
