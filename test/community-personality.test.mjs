import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTheme, contrast, themeFromColor, themeMode, themePresets, themeStyle } from '../ui/community-data.js';

const NEW_PRESETS = ['ceu', 'lavanda', 'menta'];

test('Realce: old presets use their primary, saved themes fall back to their own primary', () => {
  for (const row of themePresets.filter(p => !NEW_PRESETS.includes(p.id))) assert.equal(row.tokens.accent, row.tokens.primary, row.id);
  assert.match(themeStyle({ preset: 'custom', tokens: { primary: '#123456' } }), /--cm-accent:#123456/);
  assert.equal(cleanTheme({ preset: 'custom', tokens: { primary: '#0e7490' } }).theme.tokens.accent, '#0e7490');
  assert.match(themeStyle({ preset: 'oceano', tokens: { ...themePresets.find(p => p.id === 'oceano').tokens, accent: undefined } }), /--cm-accent:#0e7490/);
  assert.match(themeStyle(themePresets.find(p => p.id === 'ceu')), /--cm-onAccent:#ffffff/);
  assert.equal(themeFromColor('#0e7490').tokens.accent, '#0e7490');
});

test('New presets read with their text (WCAG 4.5:1)', () => {
  for (const id of NEW_PRESETS) {
    const row = themePresets.find(p => p.id === id);
    assert.ok(row, id);
    const t = row.tokens;
    const onAccent = themeStyle({ preset: id, tokens: t }).match(/--cm-onAccent:(#[0-9a-f]{6})/)[1];
    for (const [a, b] of [[t.primary, t.onPrimary], [t.accent, onAccent], [t.accent, t.surface], [t.font, t.background], [t.font, t.surface]]) assert.ok(contrast(a, b) >= 4.5, `${id} ${a}/${b}`);
  }
});

test('Dark mode keeps the accent readable', () => {
  const dark = themeMode(themePresets.find(p => p.id === 'ceu'), 'dark');
  assert.ok(contrast(dark.tokens.accent, '#111111') >= 4.5);
});
