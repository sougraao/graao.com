import test from 'node:test';

// Alguns testes trocam o FormData global; o original volta depois de cada um, porque a suíte roda num processo só.
const nativeFormData = globalThis.FormData;
test.afterEach(() => { globalThis.FormData = nativeFormData; });
import assert from 'node:assert/strict';
import { moderationTab, personalityInput, profilesPanel, readSettings, settingsSections } from '../ui/community-admin.js';
import es from '../ui/locales/es.js';
import { themePresets, themeTokens } from '../ui/community-data.js';

const others = [{ id: 'g1', name: 'Clube', active: true }, { id: 'g2', name: 'Vizinha', active: true }, { id: 'g3', name: 'Parada', active: false }];

test('Settings show style, pattern, discussion layout and the Personalidade section', () => {
  const html = settingsSections({ id: 'g1', name: 'Clube', style: 'nostalgic', pattern: 'stars', category: 'Música', luck: { enabled: true, phrases: ['Oi'] }, related: ['g2'] },
    { communities: others });
  assert.match(html, /name="style" value="nostalgic" checked/);
  assert.equal((html.match(/name="pattern"/g) || []).length, 6);
  assert.match(html, /name="pattern" value="stars" checked/);
  assert.match(html, /name="discussionLayout" value="forum" checked/);
  assert.match(html, /id="ca-personality"/);
  assert.match(html, /data-id="ca-personality"/);
  const category = html.match(/name="category"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.equal((category.match(/<option/g) || []).length, 16);
  assert.match(category, /<option value="Música" selected>/);
  assert.match(html, /name="luck.enabled" checked/);
  assert.match(html, /name="luck.phrases"[^>]*>Oi<\/textarea>/);
  assert.match(html, /1\/60/);
  assert.match(html, /name="related.id" value="g2" checked/);
  assert.doesNotMatch(html, /name="related.id" value="(g1|g3)"/);
  assert.match(html, /Realce/);
  assert.match(html, /data-ca-preview[^>]*data-style="nostalgic" data-pattern="stars"/);
});

test('A group saved before opens the editor as today: modern, no pattern, feed', () => {
  const html = settingsSections({ id: 'g1', name: 'Clube' }, { communities: others });
  assert.match(html, /name="style" value="modern" checked/);
  assert.match(html, /name="pattern" value="none" checked/);
  assert.match(html, /name="discussionLayout" value="feed" checked/);
  assert.match(html, /<option value="" selected>Sem categoria/);
  assert.doesNotMatch(html, /name="luck.enabled" checked/);
  assert.match(html, /name="related.id" value="g2">/);
});

test('A group saved before lists the Depoimentos tab hidden and every side block, so the owner can turn them on', () => {
  const old = { id: 'g1', name: 'Clube', tabs: [{ key: 'discussion', label: 'Discussão', visible: true }, { key: 'events', label: 'Eventos', visible: true }, { key: 'about', label: 'Sobre', visible: true }],
    layout: { widgets: ['about', 'events', 'ranking', 'members'].map(key => ({ key, visible: true })), composerPrompt: '' } };
  const html = settingsSections(old, { communities: others });
  assert.match(html, /name="tab.key" value="testimonials">/);
  assert.match(html, /name="tab.visible" value="testimonials">/);
  assert.match(html, /name="widget.key" value="related">/);
  assert.match(html, /name="widget.key" value="testimonials">/);
  // Never saved tabs: the portal hides Depoimentos, so the editor shows it hidden too and a save keeps it that way.
  const fresh = settingsSections({ id: 'g1', name: 'Clube' }, { communities: others });
  assert.match(fresh, /name="tab.visible" value="testimonials">/);
  assert.match(fresh, /name="tab.visible" value="discussion" checked>/);
});

test('No other community: the related list says so', () => {
  assert.match(settingsSections({ id: 'g1', name: 'Clube' }, { communities: [{ id: 'g1', name: 'Clube', active: true }] }), /Nenhuma outra comunidade ativa/);
});

test('Moderation lists pending testimonials with approve and reject', () => {
  const c = { s: { profile: { timezone: 'America/Sao_Paulo' } } };
  const html = moderationTab(c, { queue: [], testimonials: [{ id: 't1', name: 'Ana', body: 'Amo', created: '2026-12-08T12:00:00Z', status: 'pending' },
    { id: 't2', name: 'Bia', body: 'Já foi', created: '2026-12-07T12:00:00Z', status: 'approved' }] });
  assert.match(html, /data-cm="mod-testimonial" data-act="approve" data-id="t1"/);
  assert.match(html, /data-cm="mod-testimonial" data-act="reject" data-id="t1"/);
  assert.doesNotMatch(html, /data-act="approve" data-id="t2"/);
  assert.match(html, /Amo/);
  assert.match(moderationTab(c, { queue: [], testimonials: [] }), /Nenhum depoimento esperando/);
  assert.match(moderationTab(c, { queue: [] }), /Nenhum depoimento esperando/);
});

test('Moderation lists the published testimonials with Remover, so one approved by mistake can be taken down', () => {
  const c = { s: { profile: { timezone: 'America/Sao_Paulo' } } };
  const html = moderationTab(c, { queue: [], testimonials: [{ id: 't2', name: 'Bia', body: 'Já foi', created: '2026-12-07T12:00:00Z', status: 'approved' },
    { id: 't3', name: 'Caio', body: 'Não', created: '2026-12-06T12:00:00Z', status: 'rejected' }] });
  assert.match(html, /Publicados/);
  assert.match(html, /data-cm="mod-testimonial" data-act="reject" data-id="t2" data-removed="1">Remover/);
  assert.match(html, /Já foi/);
  assert.doesNotMatch(html, /data-id="t3"/);
  assert.match(html, /Nenhum depoimento esperando/);
});

test('Switching to Nostálgico suggests the forum and the luck of the day; the counter follows the lines', () => {
  const forum = { checked: false }, luck = { checked: false }, count = { textContent: '' };
  const form = { querySelector: selector => ({ '[name="discussionLayout"][value="forum"]': forum, '[name="luck.enabled"]': luck, '[data-ca-luck-count]': count })[selector] };
  personalityInput(form, { name: 'style', value: 'modern', checked: true, matches: () => false });
  assert.deepEqual([forum.checked, luck.checked], [false, false]);
  personalityInput(form, { name: 'style', value: 'nostalgic', checked: true, matches: () => false });
  assert.deepEqual([forum.checked, luck.checked], [true, true]);
  personalityInput(form, { name: 'luck.phrases', value: 'Um\n\n  Dois \n', matches: selector => selector === '[data-ca-luck]' });
  assert.equal(count.textContent, '2/60');
});

test('Switching to Nostálgico from the Padrão theme marks the Céu theme; a theme the owner picked stays', () => {
  const ceuTokens = themePresets.find(row => row.id === 'ceu').tokens;
  const make = picked => {
    const radios = Object.fromEntries(['default', 'ceu', 'lavanda'].map(value => [value, { name: 'theme.preset', value, checked: value === picked, matches: () => false }]));
    const tokens = Object.fromEntries(themeTokens.map(([key]) => [key, { value: '#000000' }]));
    const selectors = { '[name="theme.preset"]:checked': radios[picked], '[name="theme.preset"][value="ceu"]': radios.ceu, '[data-ca-preview]': { dataset: {} },
      ...Object.fromEntries(themeTokens.map(([key]) => [`[data-ca-token="${key}"]`, tokens[key]])) };
    return { radios, tokens, form: { querySelector: selector => selectors[selector], querySelectorAll: () => [] } };
  };
  const plain = make('default');
  personalityInput(plain.form, { name: 'style', value: 'nostalgic', checked: true, matches: () => false });
  assert.equal(plain.radios.ceu.checked, true);
  assert.equal(plain.tokens.primary.value, ceuTokens.primary, 'the colors follow the marked theme');
  const chosen = make('lavanda');
  personalityInput(chosen.form, { name: 'style', value: 'nostalgic', checked: true, matches: () => false });
  assert.deepEqual([chosen.radios.ceu.checked, chosen.radios.lavanda.checked, chosen.tokens.primary.value], [false, true, '#000000']);
  const back = make('default');
  personalityInput(back.form, { name: 'style', value: 'modern', checked: true, matches: () => false });
  assert.equal(back.radios.ceu.checked, false, 'going back to Moderno changes no theme');
});

test('readSettings sends the personality fields', () => {
  const values = { style: 'nostalgic', pattern: 'dots', discussionLayout: 'forum', category: 'Música', 'luck.enabled': 'on', 'luck.phrases': 'Um\r\n\r\nDois', 'related.id': ['g2', 'g3'] };
  const listOf = name => [values[name]].flat().filter(value => value !== undefined);
  globalThis.FormData = class { get(name) { return listOf(name)[0] ?? null; } getAll(name) { return listOf(name); } has(name) { return name in values; } };
  const form = { querySelector: () => null, querySelectorAll: () => [] };
  const out = readSettings(form);
  assert.deepEqual({ style: out.style, pattern: out.pattern, discussionLayout: out.discussionLayout, category: out.category, luck: out.luck, related: out.related },
    { style: 'nostalgic', pattern: 'dots', discussionLayout: 'forum', category: 'Música', luck: { enabled: true, phrases: ['Um', 'Dois'] }, related: ['g2', 'g3'] });
});

test('Perfis panel lists each held or reported item with Liberar and Apagar, and says when there is nothing to review', () => {
  const html = profilesPanel([
    { ownerId: 'm1', owner: 'Ana', kind: 'scrap', id: 's1', author: 'Bia', body: 'um <b>golpe</b>', created: '2026-12-09T12:00:00.000Z', held: 'Palavra-chave: golpe', reports: [] },
    { ownerId: 'm1', owner: 'Ana', kind: 'testimonial', id: 't1', author: 'Duda', body: 'Oi', created: '2026-12-09T11:00:00.000Z', held: '', reports: [{ name: 'Caio', reason: 'chato' }] }
  ], { zone: 'America/Sao_Paulo' });
  assert.match(html, /<h2>Perfis<\/h2>/);
  assert.match(html, /Recados e depoimentos retidos pela moderação ou denunciados pelos membros\./);
  assert.match(html, /um &lt;b&gt;golpe&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>golpe<\/b>/);
  assert.match(html, /<span>Recado<\/span> <span>no perfil de<\/span> <b>Ana<\/b>/);
  assert.match(html, /<span>Depoimento<\/span>/);
  assert.match(html, /Palavra-chave: golpe/);
  assert.match(html, /1 denúncia</);
  assert.match(html, /<b>Caio<\/b>: chato/);
  assert.equal((html.match(/data-cm="wall-mod" data-act="release"/g) || []).length, 2);
  assert.equal((html.match(/data-cm="wall-mod" data-act="delete"/g) || []).length, 2);
  assert.match(html, /data-act="release" data-owner="m1" data-kind="scrap" data-id="s1"/);
  const empty = profilesPanel([]);
  assert.match(empty, /Nenhum recado ou depoimento para revisar\./);
  assert.doesNotMatch(empty, /data-act=/);
  for (const text of ['Perfis', 'Recados e depoimentos retidos pela moderação ou denunciados pelos membros.', 'Recado', 'Depoimento', 'no perfil de', 'Liberar', 'Apagar',
    'Nenhum recado ou depoimento para revisar.', 'Liberado.', 'Apagado.', 'Apagar este recado?', 'Apagar este depoimento?']) assert.ok(es[text], text);
});
