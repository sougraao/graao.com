import test from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../model.mjs';
import { automationScreen } from '../ui/automation.js';

// Revisão final, I7 (spec 5.3): a automação desligada na migração do conteúdo mostra a nota na lista de Automações
// enquanto continua desligada.
test('A lista de Automações mostra a nota da automação desligada na migração', () => {
  const s = blank('Clínica');
  const note = 'Desligada na mudança do conteúdo para a Produção: o gatilho antigo olhava a coluna "Arquivo", que a demanda não tem.';
  s.workflows = [{ id: 'w1', name: 'Aviso de descarte', active: false, folderId: '', migrationNote: note, created: new Date().toISOString(),
    triggers: [{ id: 't1', type: 'demand_moved', config: {} }], steps: [] }];
  const html = automationScreen({ s, workspace: 'demo', tab: 'workflows', access: { modules: null } });
  assert.ok(html.includes('o gatilho antigo olhava a coluna &quot;Arquivo&quot;') || html.includes('o gatilho antigo olhava a coluna "Arquivo"'));
  s.workflows[0].active = true;
  assert.ok(!automationScreen({ s, workspace: 'demo', tab: 'workflows', access: { modules: null } }).includes('o gatilho antigo olhava'));
});
