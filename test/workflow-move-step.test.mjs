import test from 'node:test';
import assert from 'node:assert/strict';
import '../ui/screens.js';
import { builderCanvas, canMoveStep, moveStep } from '../ui/workflow-builder.js';
import { blank } from '../model.mjs';

// Arrastar um cartão até um "+" do canvas move a etapa (com os ramos) para aquele ponto do fluxo.
const row = () => ({
  name: 'Conteúdo · Arte',
  triggers: [{ id: 't1', type: 'contact_created', config: {} }],
  steps: [
    { id: 's1', type: 'add_tag', config: { tag: 'arte' } },
    { id: 's2', type: 'if_else', config: { match: 'all', conditions: [] }, yes: [{ id: 's3', type: 'internal_notification', config: { body: 'Pronta' } }], no: [] },
    { id: 's4', type: 'remove_tag', config: { tag: 'arte' } }
  ]
});
const ids = list => list.map(step => step.id);

test('move a etapa para a frente e para trás na mesma lista', () => {
  const r = row();
  assert.equal(moveStep(r, 's1', 'root', 3), true);
  assert.deepEqual(ids(r.steps), ['s2', 's4', 's1']);
  assert.equal(moveStep(r, 's1', 'root', 0), true);
  assert.deepEqual(ids(r.steps), ['s1', 's2', 's4']);
});

test('move a etapa para dentro de um ramo e de volta, levando os dados junto', () => {
  const r = row();
  assert.equal(moveStep(r, 's4', 's2:no', 0), true);
  assert.deepEqual(ids(r.steps), ['s1', 's2']);
  assert.deepEqual(ids(r.steps[1].no), ['s4']);
  assert.equal(r.steps[1].no[0].config.tag, 'arte');
  assert.equal(moveStep(r, 's3', 'root', 0), true);
  assert.deepEqual(ids(r.steps), ['s3', 's1', 's2']);
  assert.deepEqual(r.steps[2].yes, []);
});

test('move o Se / Senão inteiro, com os ramos', () => {
  const r = row();
  assert.equal(moveStep(r, 's2', 'root', 0), true);
  assert.deepEqual(ids(r.steps), ['s2', 's1', 's4']);
  assert.deepEqual(ids(r.steps[0].yes), ['s3']);
});

test('não move para o mesmo lugar, para dentro dos próprios ramos nem para lista que não existe', () => {
  const r = row(), before = JSON.stringify(r);
  for (const [id, key, index] of [['s1', 'root', 0], ['s1', 'root', 1], ['s2', 's2:yes', 0], ['s2', 's2:no', 0], ['s1', 'sumiu:yes', 0], ['sumiu', 'root', 0]]) {
    assert.equal(canMoveStep(r, id, key, index), false, `${id} → ${key}[${index}]`);
    assert.equal(moveStep(r, id, key, index), false, `${id} → ${key}[${index}]`);
  }
  assert.equal(JSON.stringify(r), before);
});

test('conferir se pode mover não mexe no fluxo, nem nos ramos vazios', () => {
  const r = row();
  delete r.steps[1].no;
  const before = JSON.stringify(r);
  assert.equal(canMoveStep(r, 's4', 's2:no', 0), true);
  assert.equal(JSON.stringify(r), before);
});

test('o cartão da etapa pode ser arrastado; o do gatilho não', () => {
  const html = builderCanvas({ s: blank(), features: {} }, { row: row(), node: '' }, '');
  assert.match(html, /data-wf="node" data-wf-id="s1"[^>]*data-wf-move/);
  assert.doesNotMatch(html, /data-wf-id="t:t1"[^>]*data-wf-move/);
});
