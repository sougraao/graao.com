// A janela Criar setup lista os itens em português e mantém Cancelar e Criar setup à vista em telas baixas:
// só o corpo da janela rola, cabeçalho e rodapé ficam fixos.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const ler = arquivo => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');

test('itens do setup aparecem em português', () => {
  const agencia = ler('ui/agency.js');
  const rotulos = agencia.match(/const assetLabelsPt = \{([\s\S]*?)\};/)[1];
  for (const ingles of ["'Workflows'", "'Snippets'", "'Chat widgets'", "'Brand boards'", 'Pastas de snippets', 'Pastas de workflow']) {
    assert.ok(!rotulos.includes(ingles), `${ingles} não deve aparecer na janela`);
  }
  for (const pt of ['Fluxos de trabalho', 'Respostas rápidas', 'Chats do site', 'Marcas']) {
    assert.ok(rotulos.includes(`'${pt}'`), `${pt} aparece na janela`);
  }
});

test('novos rótulos têm tradução em espanhol', async () => {
  const es = (await import('../ui/locales/es.js')).default;
  for (const pt of ['Fluxos de trabalho', 'Pastas de fluxos de trabalho', 'Respostas rápidas', 'Pastas de respostas rápidas', 'Chats do site', 'Marcas']) {
    assert.ok(es[pt], `falta "${pt}" em es.js`);
  }
});

test('só o corpo da janela da agência rola; o rodapé fica à vista', () => {
  assert.match(ler('ui/agency.js'), /<dialog id="dialog" class="ag-dialog/);
  const css = ler('ui/agency.css');
  assert.match(css, /dialog\.ag-dialog\[open\]:has\(>form>footer\)\{display:flex;flex-direction:column\}/);
  assert.match(css, /dialog\.ag-dialog>form>\.modal-body\{[^}]*overflow:auto/);
});
