import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Spec 4.3 e 5.8: o chat na tela desenha pílulas, a linha de andamento da ferramenta e o cartão da demanda criada.
// ui/graao-chat.js depende do DOM e do marked do navegador: o teste lê o código-fonte, como o chat-topo.
const js = readFileSync(new URL('../ui/graao-chat.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../ui/graao-chat.css', import.meta.url), 'utf8');
const body = name => {
  const start = js.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `função ${name}`);
  return js.slice(start, js.indexOf('\n  }\n', start));
};

test('o marked do chat usa a extensão das menções', () => {
  assert.match(js, /marked\.use\(\{\s*extensions:\s*\[mentionExtension\]/);
});

test('a resposta em andamento esconde a marca incompleta do fim', () => {
  assert.match(body('onDelta'), /hidePartialMention\(stream\.text\)/);
});

test('ao parar a resposta, a mensagem guardada na tela também esconde a marca incompleta', () => {
  assert.match(body('partialMessage'), /parts: \[hidePartialMention\(stream\.text\)\]/);
});

test('o evento tool desenha a linha de andamento', () => {
  assert.match(js, /event === 'tool'\) onTool\(stream, data\)/);
  assert.match(body('onTool'), /data\.label/);
  assert.match(css, /\.sc-tool\b/);
});

test('a mensagem do assistente mostra o cartão de cada demanda criada', () => {
  assert.match(body('assistantTurn'), /meta\.actions/);
  assert.match(body('assistantTurn'), /actionCardHtml/);
});

test('a pergunta do usuário mostra pílulas, e copiar/editar/ler usam o texto sem marcas', () => {
  assert.match(body('userTurn'), /mentionHtml\(text\)/);
  assert.match(body('editBox'), /plainText\(messageText\(node\.message\)\)/);
  assert.doesNotMatch(js, /writeText\(messageText\(/);
  assert.doesNotMatch(js, /speak\([^)]*messageText\(/);
});

test('o campo de pergunta tem sugestões e o placeholder novo', () => {
  assert.match(js, /attachMentionInput\(els\.prompt, \{ loadDirectory: \(\) => api\('\/api\/mentions\/directory\?scope=agency'\) \}\)/);
  assert.match(js, /placeholder="Pergunte ao Graao\. Use @ para pessoas e clientes, # para telas\."/);
  assert.match(js, /installMentions\(document\.body/);
});

test('pílula de menção não abre em outra aba', () => {
  assert.match(body('renderMarkdownInto'), /a\[href\]:not\(\.mention\)/);
});

test('pílula da resposta em andamento só é conferida quando a resposta termina', () => {
  // O texto em andamento é redesenhado a cada pedaço: conferir ali repetiria a consulta.
  const mentions = readFileSync(new URL('../ui/mentions.js', import.meta.url), 'utf8');
  const refresh = mentions.slice(mentions.indexOf('async function refresh('), mentions.indexOf('const place ='));
  assert.match(refresh, /closest\('\.streaming'\)/);
});
