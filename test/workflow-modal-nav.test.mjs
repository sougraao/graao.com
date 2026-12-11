import test from 'node:test';
import assert from 'node:assert/strict';
import '../ui/screens.js';
import { builderCanvas, builderClick } from '../ui/workflow-builder.js';
import { blank } from '../model.mjs';

// O modal de configuração tem setas nas laterais que abrem a etapa anterior e a próxima, na ordem do fluxo:
// os gatilhos primeiro, depois as etapas, entrando nos ramos (Sim antes de Não).
const row = () => ({
  name: 'Conteúdo · Arte',
  triggers: [{ id: 't1', type: 'contact_created', config: {} }],
  steps: [
    { id: 's1', type: 'add_tag', config: { tag: 'arte' } },
    { id: 's2', type: 'if_else', config: { match: 'all', conditions: [] }, yes: [{ id: 's3', type: 'internal_notification', config: { body: 'Pronta' } }], no: [] },
    { id: 's4', type: 'remove_tag', config: { tag: 'arte' } }
  ]
});
const canvas = editor => builderCanvas({ s: blank(), features: {} }, editor, '');
const nav = (html, dir) => html.match(new RegExp(`<button[^>]*class="wfb-modal-nav ${dir}"[^>]*>`))?.[0] || '';

test('as setas do modal apontam para a etapa anterior e para a próxima', () => {
  const html = canvas({ row: row(), node: 's3' });
  assert.match(nav(html, 'prev'), /data-wf="node-go" data-wf-id="s2"/);
  assert.match(nav(html, 'next'), /data-wf="node-go" data-wf-id="s4"/);
  assert.match(nav(html, 'prev'), /aria-label="Etapa anterior: Se \/ Senão"/);
  assert.match(nav(html, 'next'), /aria-label="Próxima etapa: Remover tag"/);
});

test('a primeira etapa volta para o gatilho e o gatilho não tem anterior', () => {
  assert.match(nav(canvas({ row: row(), node: 's1' }), 'prev'), /data-wf-id="t:t1"/);
  const trigger = canvas({ row: row(), node: 't:t1' });
  assert.match(nav(trigger, 'prev'), /disabled/);
  assert.match(nav(trigger, 'next'), /data-wf-id="s1"/);
  assert.match(nav(canvas({ row: row(), node: 's4' }), 'next'), /disabled/);
});

test('os botões Antes e Depois saíram do rodapé da etapa', () => {
  const html = canvas({ row: row(), node: 's3' });
  assert.doesNotMatch(html, /data-wf="node-up"|data-wf="node-down"/);
  assert.match(html, /data-wf="node-duplicate"/);
});

test('clicar numa seta abre a outra etapa sem mudar o fluxo', () => {
  const editor = { row: row(), node: 's3' };
  const before = JSON.stringify(editor.row);
  const result = builderClick('node-go', { dataset: { wfId: 's4', wfDir: 'next' } }, editor, { pick: () => {} });
  assert.equal(editor.node, 's4');
  assert.equal(JSON.stringify(editor.row), before);
  assert.equal(result.changed, false);
  assert.equal(result.render, true);
  assert.equal(result.reveal, true);
  // Na última etapa a seta da direita fica desativada; o foco vai para a da esquerda.
  assert.equal(result.focus, '.wfb-modal-nav.prev');
  assert.equal(builderClick('node-go', { dataset: { wfId: 'sumiu', wfDir: 'next' } }, editor, { pick: () => {} }), null);
});

// Uma etapa com muitos campos (a pesquisa do dia) é mais alta que o construtor: a linha da grade do modal fica presa à
// altura dele, a moldura centraliza e a configuração rola por dentro, em vez de a moldura descer para fora da tela.
test('o modal da etapa fica dentro do construtor mesmo com muitos campos', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../ui/automation.css', import.meta.url), 'utf8');
  const rule = css.match(/\n\.wfb-modal\{([^}]*)\}/)?.[1] || '';
  assert.match(rule, /grid-template:minmax\(0,1fr\)\/minmax\(0,1fr\)/);
});
