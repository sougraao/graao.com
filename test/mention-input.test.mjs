import test from 'node:test';
import assert from 'node:assert/strict';
import { applySuggestion, floatNear, highlightHtml, mentionQueryAt, suggestions } from '../ui/mention-input.js';

// Spec 5.2: sugestões ao digitar @ ou #, no formato do diretório de /api/mentions/directory.
const dir = {
  scope: 'agency',
  people: [
    { id: 'owner', handle: 'ana', name: 'Ana Dona', role: 'Agency Owner' },
    { id: 'u1', handle: 'luiz', name: 'Luiz Costa', role: 'Agency User' },
    { id: 'u2', handle: 'jj', name: 'João Lima', role: 'Account User' },
    { id: 'u3', handle: '', name: 'Sem Identificador', role: 'Agency User' },
    { id: 'u4', handle: 'afonso', name: 'Afonso Reis', role: 'Agency User' }
  ],
  clients: [{ id: 'w1', handle: 'lumiere', name: 'Lumière', screens: [] }, { id: 'w2', handle: 'soci', name: 'Soci', screens: ['production'] }],
  screens: [{ key: 'production', handle: 'producao', name: 'Produção', scope: 'account' }, { key: 'agency/my-demands', handle: 'minhas-demandas', name: 'Minhas demandas', scope: 'agency' }],
  demands: [{ id: 'd1', code: 'D-0012', title: 'Banner de Natal' }]
};

test('acha a consulta logo antes do cursor', () => {
  assert.deepEqual(mentionQueryAt('oi @lu', 6), { sigil: '@', query: 'lu', start: 3 });
  assert.equal(mentionQueryAt('ana@so', 6), null, 'e-mail não abre sugestões');
  assert.deepEqual(mentionQueryAt('#', 1), { sigil: '#', query: '', start: 0 });
  assert.deepEqual(mentionQueryAt('(#pro', 5), { sigil: '#', query: 'pro', start: 1 });
  assert.equal(mentionQueryAt('oi @lu fim', 10), null, 'espaço fecha a consulta');
  assert.equal(mentionQueryAt('`@lu', 4), null, 'dentro de código não sugere');
});

test('@ lista pessoas e depois clientes, com a dica de cada um', () => {
  const list = suggestions(dir, '@', 'lu');
  assert.deepEqual(list.map(s => s.insert), ['@luiz', '@lumiere']);
  assert.equal(list[0].kind, 'pessoa');
  assert.equal(list[0].hint, 'Agency User');
  assert.equal(list[1].kind, 'cliente');
  assert.equal(list[1].hint, 'Subconta');
});

test('acha pelo nome, sem acento, e prefixo vem antes de "contém"', () => {
  assert.deepEqual(suggestions(dir, '@', 'jo').map(s => s.insert), ['@jj']);
  assert.deepEqual(suggestions(dir, '@', 'COSTA').map(s => s.insert), ['@luiz']);
  assert.deepEqual(suggestions(dir, '@', 'so').map(s => s.insert), ['@soci', '@afonso'], 'prefixo (cliente) antes de contém (pessoa)');
});

test('pessoa sem identificador não aparece', () => {
  assert.equal(suggestions(dir, '@', 'sem').length, 0);
});

test('# lista telas e depois demandas', () => {
  assert.deepEqual(suggestions(dir, '#', '').map(s => s.insert), ['#producao', '#minhas-demandas', '#D-0012']);
  assert.deepEqual(suggestions(dir, '#', 'd-00').map(s => s.insert), ['#D-0012']);
  assert.deepEqual(suggestions(dir, '#', 'natal').map(s => s.kind), ['demanda']);
  assert.equal(suggestions(dir, '#', '', 2).length, 2);
});

test('aplicar a sugestão troca a consulta e põe um espaço', () => {
  assert.deepEqual(applySuggestion('oi @lu', { start: 3, query: 'lu' }, { insert: '@luiz' }), { text: 'oi @luiz ', caret: 9 });
  assert.deepEqual(applySuggestion('oi @lu e mais', { start: 3, query: 'lu' }, { insert: '@luiz' }), { text: 'oi @luiz e mais', caret: 9 }, 'não dobra o espaço');
});

test('destaque escapa o texto e marca só as menções conhecidas', () => {
  const html = highlightHtml('<b> @luiz @ninguem #producao da @soci #D-0012', dir);
  assert.match(html, /&lt;b&gt;/);
  assert.equal((html.match(/mention-mark mention-pessoa/g) || []).length, 1);
  assert.match(html, /mention-mark mention-tela">#producao</);
  assert.match(html, /mention-mark mention-demanda">#D-0012</);
  assert.match(html, / @ninguem /);
  assert.doesNotMatch(html, /<b>/);
});

test('no chat, #tela de subconta só é destacada com um cliente na mensagem (como no servidor)', () => {
  assert.doesNotMatch(highlightHtml('#producao', dir), /mention-mark/);
  assert.doesNotMatch(highlightHtml('#producao de @soci e @lumiere', dir), /mention-tela/);
  assert.match(highlightHtml('#minhas-demandas', dir), /mention-tela/, 'tela da agência não precisa de cliente');
  assert.match(highlightHtml('#producao', { ...dir, scope: 'w2' }), /mention-tela/, 'no comentário a tela é da própria subconta');
});

// O app roda com html{zoom:.9}: a âncora vem em pixels da tela e o left/top do estilo é multiplicado pelo zoom.
test('floatNear: cartão e lista colados à âncora mesmo com o zoom de 90% da página', () => {
  const viewport = { width: 1440, height: 900 };
  assert.deepEqual(floatNear({ left: 450, top: 268, bottom: 288 }, { width: 270, height: 90 }, viewport, 0.9), { left: 500, top: 327, above: false });
  assert.deepEqual(floatNear({ left: 450, top: 268, bottom: 288 }, { width: 270, height: 90 }, viewport), { left: 450, top: 294, above: false });
});

test('floatNear: perto do fim da tela abre acima; sem caber à direita, encosta na margem', () => {
  const viewport = { width: 1440, height: 900 };
  assert.deepEqual(floatNear({ left: 1300, top: 800, bottom: 820 }, { width: 300, height: 160 }, viewport), { left: 1132, top: 634, above: true });
  assert.deepEqual(floatNear({ left: 20, top: 500, bottom: 540 }, { width: 340, height: 200 }, { width: 390, height: 700 }, 1, { preferAbove: true }), { left: 20, top: 294, above: true });
});
