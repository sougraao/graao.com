import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDLE, reservedHandles, normalizeHandle, handleProblem, suggestHandle, mentionScreens,
  parseMentions, shortMentions, mentionToken, refParts, plainText, hidePartialMention
} from '../ui/mention-format.js';

test('normalizeHandle tira acento, arroba, espaço e símbolo', () => {
  assert.equal(normalizeHandle('@Luíz Costa'), 'luiz-costa');
  assert.equal(normalizeHandle('  Ana_Bia!! '), 'ana-bia');
  assert.equal(normalizeHandle('João--da   Silva'), 'joao-da-silva');
  assert.ok(normalizeHandle('a'.repeat(80)).length <= 30);
});

test('handleProblem explica o formato e os reservados', () => {
  assert.equal(handleProblem('luiz'), '');
  for (const bad of ['l', '2luiz', 'luiz_c']) assert.match(handleProblem(bad), /2 a 30 caracteres/);
  assert.match(handleProblem('todos'), /reservado/);
  assert.ok(reservedHandles.includes('graao'));
});

test('suggestHandle usa primeiro nome, depois nome e sobrenome, depois número', () => {
  assert.equal(suggestHandle('Luiz Costa', new Set(), { person: true }), 'luiz');
  assert.equal(suggestHandle('Luiz Costa', new Set(['luiz']), { person: true }), 'luiz-costa');
  assert.equal(suggestHandle('Luiz Costa', new Set(['luiz', 'luiz-costa']), { person: true }), 'luiz-2');
  assert.equal(suggestHandle('Padaria do Zé', new Set()), 'padaria-do-ze');
  assert.equal(suggestHandle('Equipe', new Set()), 'equipe-2');
  assert.equal(suggestHandle('99 Burgers', new Set()), 'cliente-99-burgers');
  assert.equal(suggestHandle('', new Set(), { person: true }), 'pessoa');
});

test('parseMentions acha as marcas completas com posição', () => {
  const text = 'Oi @[luiz](pessoa:u1) e #[D-0012 Banner](demanda:w1/d1).';
  const found = parseMentions(text);
  assert.deepEqual(found.map(m => m.ref), ['pessoa:u1', 'demanda:w1/d1']);
  assert.equal(text.slice(found[0].start, found[0].end), '@[luiz](pessoa:u1)');
  assert.equal(text.slice(found[1].start, found[1].end), '#[D-0012 Banner](demanda:w1/d1)');
  assert.equal(found[1].label, 'D-0012 Banner');
  assert.equal(found[1].sigil, '#');
});

test('parseMentions recusa sinal e tipo trocados e rótulo com colchete', () => {
  assert.deepEqual(parseMentions('@[x](tela:producao)'), []);
  assert.deepEqual(parseMentions('#[x](pessoa:u1)'), []);
  assert.deepEqual(parseMentions('@[a]b](pessoa:u1)'), []);
});

test('shortMentions acha @ e # soltos, sem pegar e-mail', () => {
  const words = shortMentions('falar com @luiz e ana@soci.com sobre #D-0012 (#producao)').map(m => m.word);
  assert.deepEqual(words, ['luiz', 'D-0012', 'producao']);
});

test('shortMentions ignora código e marcas completas', () => {
  assert.deepEqual(shortMentions('use `@luiz` e\n```\n#producao\n```'), []);
  assert.deepEqual(shortMentions('@[luiz](pessoa:u1)'), []);
});

test('mentionToken monta a marca guardada', () => {
  assert.equal(mentionToken({ kind: 'pessoa', target: 'u1' }, 'luiz'), '@[luiz](pessoa:u1)');
  assert.equal(mentionToken({ kind: 'tela', target: 'production' }, 'Produção'), '#[Produção](tela:production)');
});

test('refParts separa tipo, subconta e id', () => {
  assert.deepEqual(refParts('tela:calendars@w1'), { kind: 'tela', key: 'calendars', workspace: 'w1' });
  assert.deepEqual(refParts('demanda:w1/d1'), { kind: 'demanda', workspace: 'w1', id: 'd1' });
  assert.deepEqual(refParts('pessoa:u1'), { kind: 'pessoa', id: 'u1' });
  assert.equal(refParts('lixo'), null);
});

test('plainText troca a marca pelo sinal e rótulo', () => {
  assert.equal(plainText('Oi @[luiz](pessoa:u1)'), 'Oi @luiz');
});

test('catálogo de telas tem identificadores válidos e únicos', () => {
  const handles = mentionScreens.map(s => s.handle);
  for (const h of handles) assert.match(h, HANDLE);
  assert.equal(new Set(handles).size, handles.length);
  assert.equal(mentionScreens.find(s => s.handle === 'producao').route, 'production');
  assert.equal(mentionScreens.find(s => s.handle === 'planejador-social').module, 'marketing');
  assert.equal(mentionScreens.find(s => s.handle === 'prancheta').scope, 'agency');
});

test('parseMentions deixa marca dentro de código como texto', () => {
  assert.deepEqual(parseMentions('veja `@[luiz](pessoa:u1)`'), []);
  assert.deepEqual(parseMentions('```\n#[D-1](demanda:w1/d1)\n```\n@[luiz](pessoa:u1)').map(m => m.ref), ['pessoa:u1']);
  assert.equal(plainText('`@[luiz](pessoa:u1)`'), '`@[luiz](pessoa:u1)`');
});

// Review Focus 5: o servidor e o navegador escondem a mesma marca incompleta do fim de uma resposta interrompida.
test('hidePartialMention vem do formato compartilhado e só tira a marca aberta do fim', () => {
  assert.equal(hidePartialMention('Criei a #[D-0012 Banner](demanda:w1/d'), 'Criei a ');
  assert.equal(hidePartialMention('Para @[Bia'), 'Para ');
  assert.equal(hidePartialMention('ok @[a](pessoa:u1)'), 'ok @[a](pessoa:u1)');
  assert.equal(hidePartialMention('#[D-0012 Banner](demanda:w1/d) no meio'), '#[D-0012 Banner](demanda:w1/d) no meio');
});
