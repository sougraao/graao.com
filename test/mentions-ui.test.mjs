import test from 'node:test';
import assert from 'node:assert/strict';
import { Marked } from '../ui/vendor/marked.js';
import { actionCardHtml, cardHtml, hidePartialMention, mentionExtension, mentionHref, mentionHtml, pillHtml } from '../ui/mentions.js';

// Spec 5.3 e 5.8: a pílula na tela, o cartão e a demanda criada no chat.
const marked = new Marked({ gfm: true });
marked.use({ extensions: [mentionExtension] });

test('a extensão do marked troca a marca pela pílula', () => {
  const html = marked.parse('Oi @[luiz](pessoa:u1)');
  assert.match(html, /class="mention mention-pessoa"/);
  assert.match(html, /data-mention="pessoa:u1"/);
  assert.match(html, /<button type="button"/);
  assert.doesNotMatch(html, /<a href="pessoa:u1"/, 'não vira link de markdown');
});

test('marca dentro de código continua código', () => {
  const html = marked.parse('`@[luiz](pessoa:u1)`');
  assert.match(html, /<code>/);
  assert.doesNotMatch(html, /mention/);
});

test('rótulo é escapado na pílula e no texto simples', () => {
  const pill = pillHtml({ sigil: '@', label: '<script>', kind: 'pessoa', target: 'u1', ref: 'pessoa:u1' });
  assert.doesNotMatch(pill, /<script>/);
  assert.match(pill, /&lt;script&gt;/);
  const html = mentionHtml('a <b> @[soci](cliente:w1) #[<i>](tela:production@w1)');
  assert.match(html, /a &lt;b&gt; /);
  assert.match(html, /href="\/app\?workspace=w1#dashboard"/);
  assert.doesNotMatch(html, /<i>/);
});

test('marca incompleta no fim fica escondida durante a resposta', () => {
  assert.equal(hidePartialMention('Criei a #[D-0012 Ban'), 'Criei a ');
  assert.equal(hidePartialMention('Criei a #[D-0012 Banner](demanda:w1/d'), 'Criei a ');
  assert.equal(hidePartialMention('ok @[a](pessoa:u1)'), 'ok @[a](pessoa:u1)');
  assert.equal(hidePartialMention('sem marca'), 'sem marca');
});

test('destino de cada tipo', () => {
  assert.equal(mentionHref('pessoa:u1'), null);
  assert.equal(mentionHref('cliente:w1'), '/app?workspace=w1#dashboard');
  assert.equal(mentionHref('tela:agency/my-demands'), '/app#agency/my-demands');
  assert.equal(mentionHref('tela:calendars@w1'), '/app?workspace=w1#calendars');
  assert.equal(mentionHref('demanda:w1/d1'), '/app?workspace=w1#production/d1');
  assert.equal(mentionHref('post:w1/p1'), '/app?workspace=w1#marketing/social/p1');
  assert.equal(mentionHref('tela:nada'), null);
});

test('cartão de demanda excluída', () => {
  const html = cardHtml('demanda:w1/d1', { deleted: true, label: 'D-0001' });
  assert.match(html, /Demanda excluída/);
  assert.match(html, /D-0001/);
});

test('cartão de pessoa mostra a vez e o link da Equipe só quando vem', () => {
  const card = { kind: 'pessoa', name: 'Luiz <Costa>', handle: 'luiz', role: 'Agency User', turn: 3 };
  const html = cardHtml('pessoa:u1', { label: 'luiz', card });
  assert.match(html, /Luiz &lt;Costa&gt;/);
  assert.match(html, /@luiz/);
  assert.match(html, /3/);
  assert.doesNotMatch(html, /Ver na Equipe/);
  assert.match(cardHtml('pessoa:u1', { label: 'luiz', card: { ...card, teamUrl: '/app#agency/settings/users' } }), /Ver na Equipe/);
});

test('cartão da demanda criada no chat', () => {
  const html = actionCardHtml({ code: 'D-0012', title: '<i>x</i>', client: 'soci', turn: 'Luiz Costa', due: '2026-12-08T21:00:00.000Z', url: '/app?workspace=w1#production/d1' });
  assert.doesNotMatch(html, /<i>x<\/i>/);
  assert.match(html, /&lt;i&gt;x&lt;\/i&gt;/);
  assert.match(html, /href="\/app\?workspace=w1#production\/d1"[^>]*>[^<]*Abrir/);
  assert.match(html, /08\/12/);
  assert.match(html, /Luiz Costa/);
});
