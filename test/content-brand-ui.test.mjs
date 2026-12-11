import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { contentBrandSection } from '../ui/content-brand.js';
import { brandScreen, syncBrandVoice } from '../ui/brand.js';
import { interviewQuestions } from '../ui/content-data.js';

// Spec 2026-12-08, 4.3: o que o conteúdo automático precisa saber da marca mora em Marketing → Marca, na marca padrão.
// Quem é a empresa, o público e as palavras são da voz; a seção Conteúdo guarda o resto (entrevista, perfil, materiais
// do "Comenta PALAVRA", lições, estilo das artes e fotos).
const bia = { id: 'u1', name: 'Bia', admin: true };
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const board = (id, name, isDefault, voice = {}) => ({ id, name, isDefault, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
  voice: { summary: '', audience: '', traits: [], use: [], avoid: [], example: '', ...voice } });

function state() {
  const s = blank('Clínica');
  s.brandBoards = [board('b1', 'Clínica Sorriso', true, { summary: 'Clínica de bairro', audience: 'Adultos da região' }), board('b2', 'Linha Kids', false)];
  return s;
}
const view = s => ({ s, workspace: 'demo', access: { modules: null } });

test('A marca padrão mostra a seção Conteúdo sem repetir os campos da voz', () => {
  const s = state();
  const html = contentBrandSection(view(s), s.brandBoards[0]);
  assert.match(html, /Fazer a entrevista/);
  assert.match(html, new RegExp(`2 de ${interviewQuestions.length} respondidas`), 'quem é a marca e o público já vêm da voz');
  assert.match(html, /Comenta PALAVRA/);
  assert.match(html, /Estilo das artes/);
  assert.doesNotMatch(html, /Quem é a empresa|Quem é a marca/);
  assert.doesNotMatch(html, /name="(about|audience|use|avoid)"/, 'esses campos são da voz da marca');
  assert.doesNotMatch(html, /name="(postsPerDay|formats|paidAuto|terms)"/, 'posts por dia, formatos, fontes e imagem paga ficam nas automações');
});

test('Outra marca mostra só a linha que aponta para a padrão', () => {
  const s = state();
  assert.equal(contentBrandSection(view(s), s.brandBoards[1]), '<p class="dim">O conteúdo automático usa a marca padrão, Clínica Sorriso.</p>');
  s.brandBoards[0].name = 'A & <B>';
  assert.equal(contentBrandSection(view(s), s.brandBoards[1]), '<p class="dim">O conteúdo automático usa a marca padrão, A &amp; &lt;B&gt;.</p>');
});

test('Material do "Comenta PALAVRA" e lição saem escapados, com o código da demanda e o botão de tirar', () => {
  const s = state();
  run(s, 'content-settings', { profile: { freebies: [{ word: 'ROTINA', material: '<script>alert(1)</script>' }] } });
  run(s, 'content-lesson', { rule: 'Nunca citar <b>número</b> sem fonte' });
  s.contentStudio.profile.lessons[0].demand = 'D-0042';
  const html = contentBrandSection(view(s), s.brandBoards[0]);
  assert.doesNotMatch(html, /<script>|<b>número/);
  assert.match(html, /ROTINA: &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /Nunca citar &lt;b&gt;número&lt;\/b&gt; sem fonte/);
  assert.match(html, /D-0042/);
  assert.match(html, /data-cb="lesson-remove" data-id="[^"]+"/);
});

test('Fotos até 5 e o teste de estilo continuam na seção', () => {
  const s = state();
  const html = contentBrandSection(view(s), s.brandBoards[0]);
  assert.match(html, /data-cb-photo="photos"/);
  assert.match(html, /data-cb-photo="references"/);
  assert.match(html, /data-cb="style-test"/);
  assert.match(html, /name="artPerson"/);
  s.contentStudio.art.photos = ['f1', 'f2', 'f3', 'f4', 'f5'];
  assert.doesNotMatch(contentBrandSection(view(s), s.brandBoards[0]), /data-cb-photo="photos"/, 'com 5 fotos, não pede outra');
});

test('O rascunho aberto no editor passa a mostrar a voz nova salva pela entrevista', t => {
  const s = state();
  // O editor só lê o endereço e confere se as fontes já estão na página. Os testes rodam no mesmo processo: guarda o
  // que havia e devolve no fim.
  const fakes = { location: { hash: '#marketing/brand/b1' }, document: { querySelector: () => true }, CSS: { escape: value => value } };
  const saved = Object.fromEntries(Object.keys(fakes).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => { for (const [key, d] of Object.entries(saved)) if (d) Object.defineProperty(globalThis, key, d); else delete globalThis[key]; });
  for (const [key, value] of Object.entries(fakes)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const c = { s, workspace: 'demo', features: {} }, ctx = { marketingTabs: [] };
  assert.match(brandScreen(c, ctx), /Clínica de bairro/);
  run(s, 'content-settings', { profile: { about: 'Clínica de família' } });
  assert.match(brandScreen(c, ctx), /Clínica de bairro/, 'sem sincronizar, o editor segue com o rascunho');
  syncBrandVoice(s.brandBoards[0]);
  assert.match(brandScreen(c, ctx), /Clínica de família/);
  assert.match(brandScreen(c, ctx), /Fazer a entrevista/, 'a marca padrão mostra a seção Conteúdo no editor');
});
