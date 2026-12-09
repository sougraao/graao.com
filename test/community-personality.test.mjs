import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { cleanTheme, communityCategories, communityPatterns, communityStyles, contrast, layoutOf, localDay, luckOf, luckPhrases, themeFromColor, themeMode, themePresets, themeStyle, withTestimonialsTab } from '../ui/community-data.js';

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

test('Nostálgico links and labels read 4.5:1 on the title bar and the box, in every preset, both modes and light custom colors', () => {
  const hex = color => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16));
  // The title bar as the CSS draws it: the main color 15% over the box.
  const bar = (surface, primary) => `#${hex(surface).map((value, index) => Math.round(value * 0.85 + hex(primary)[index] * 0.15).toString(16).padStart(2, '0')).join('')}`;
  const custom = primary => ({ preset: 'custom', tokens: { ...themePresets[0].tokens, primary, accent: primary } });
  for (const theme of [...themePresets, custom('#ffd400'), custom('#22d3ee')]) for (const mode of ['light', 'dark']) {
    const shown = themeMode(theme, mode);
    const tokens = { ...themePresets[0].tokens, ...(themePresets.find(p => p.id === shown.preset)?.tokens || {}), ...(shown.tokens || {}) };
    const link = themeStyle(shown).match(/--cm-link:(#[0-9a-f]{6})/)?.[1];
    assert.ok(link, `${theme.id || theme.tokens.primary} ${mode} has --cm-link`);
    assert.ok(contrast(link, bar(tokens.surface, tokens.primary)) >= 4.5, `${theme.id || theme.tokens.primary} ${mode} on the bar`);
    assert.ok(contrast(link, tokens.surface) >= 4.5, `${theme.id || theme.tokens.primary} ${mode} on the box`);
  }
});

test('Dark mode keeps the accent readable', () => {
  const dark = themeMode(themePresets.find(p => p.id === 'ceu'), 'dark');
  assert.ok(contrast(dark.tokens.accent, '#111111') >= 4.5);
});

const save = (s, data, id) => execute(s, { type: 'save', key: 'communities', id, data });

test('Personality settings are validated and merged', () => {
  const s = blank(), id = save(s, { name: 'Clube' }), other = save(s, { name: 'Vizinha' });
  const g = () => s.communities.find(row => row.id === id);
  assert.deepEqual([g().style, g().discussionLayout, g().pattern, g().category, g().luck, g().related], ['modern', '', 'none', '', { enabled: false, phrases: [] }, []]);
  save(s, { style: 'retro', pattern: 'xadrez', discussionLayout: 'grade', category: 'Nada' }, id);
  assert.deepEqual([g().style, g().pattern, g().discussionLayout, g().category], ['modern', 'none', '', '']);
  assert.throws(() => save(s, { luck: { enabled: true, phrases: Array.from({ length: 61 }, (_, n) => `Frase ${n}`) } }, id), /até 60 frases/);
  assert.throws(() => save(s, { luck: { enabled: true, phrases: ['x'.repeat(141)] } }, id), /até 140 caracteres/);
  assert.throws(() => save(s, { related: [id] }, id), /desta conta/);
  assert.throws(() => save(s, { related: ['outra-subconta'] }, id), /desta conta/);
  assert.throws(() => save(s, { related: Array.from({ length: 7 }, () => other) }, id), /até 6/);
  save(s, { style: 'nostalgic', pattern: 'stars', category: 'Música', luck: { enabled: true, phrases: 'Bom dia\n\n Boa sorte ' }, related: [other, other] }, id);
  assert.deepEqual([g().style, g().pattern, g().category, g().luck, g().related, layoutOf(g())], ['nostalgic', 'stars', 'Música', { enabled: true, phrases: ['Bom dia', 'Boa sorte'] }, [other], 'forum']);
  save(s, { name: 'Clube 2' }, id);
  assert.equal(g().style, 'nostalgic', 'saving the name keeps the personality');
  save(s, { discussionLayout: 'feed' }, id);
  assert.equal(layoutOf(g()), 'feed', 'the layout is a choice apart from the style');
});

test('A group saved before keeps today\'s look and gets the Depoimentos tab hidden', () => {
  const s = blank(), id = save(s, { name: 'Antiga', tabs: [{ key: 'discussion' }, { key: 'about' }] });
  const g = s.communities.find(row => row.id === id);
  assert.equal(g.tabs.find(row => row.key === 'testimonials').visible, false);
  assert.equal(layoutOf(g), 'feed');
  assert.deepEqual(withTestimonialsTab(undefined).find(row => row.key === 'testimonials'), { key: 'testimonials', label: 'Depoimentos', visible: false });
  assert.deepEqual(withTestimonialsTab([{ key: 'discussion' }, { key: 'about' }]).map(row => row.key), ['discussion', 'testimonials', 'about']);
  assert.deepEqual(withTestimonialsTab([{ key: 'discussion' }]).map(row => row.key), ['discussion', 'testimonials']);
  const shown = [{ key: 'testimonials', label: 'Elogios', visible: true }];
  assert.deepEqual(withTestimonialsTab(shown), shown);
});

test('A deleted related community does not block saving', () => {
  const s = blank(), a = save(s, { name: 'A' }), b = save(s, { name: 'B' });
  save(s, { related: [b] }, a);
  execute(s, { type: 'delete', key: 'communities', id: b });
  save(s, { name: 'A2' }, a);
  assert.deepEqual(s.communities.find(row => row.id === a).related, []);
});

test('Luck of the day: stable in a day, varies between members, uses the subconta day', () => {
  const day = localDay(Date.parse('2026-12-09T02:30:00Z'), 'America/Sao_Paulo');
  assert.equal(day, '2026-12-08');
  const one = luckOf({ groupId: 'g', memberId: 'm1', day, phrases: [] });
  assert.equal(one, luckOf({ groupId: 'g', memberId: 'm1', day, phrases: [] }));
  assert.ok(luckPhrases.includes(one));
  const many = new Set(Array.from({ length: 20 }, (_, n) => luckOf({ groupId: 'g', memberId: `m${n}`, day, phrases: [] })));
  assert.ok(many.size > 1);
  assert.equal(luckOf({ groupId: 'g', memberId: 'm1', day, phrases: ['Só esta'] }), 'Só esta');
  assert.equal(luckPhrases.length, 30);
  assert.equal(new Set(luckPhrases).size, 30);
  assert.ok(luckPhrases.every(text => text.length <= 140 && !/dinheiro|R\$|lucro|rico/i.test(text)));
});

test('Personality lists', () => {
  assert.deepEqual(communityStyles.map(([key]) => key), ['modern', 'nostalgic']);
  assert.deepEqual(communityPatterns.map(([key]) => key), ['none', 'dots', 'checks', 'stripes', 'diamonds', 'stars']);
  assert.equal(communityCategories.length, 15);
  assert.equal(communityCategories.at(-1), 'Outra');
});
