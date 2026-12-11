import test from 'node:test';
import assert from 'node:assert/strict';
import { requireWorkspaceCommand } from '../authorization.mjs';
import { blank, execute } from '../model.mjs';
import { contentConfig, contentRecipes, flowDrafts } from '../ui/content-data.js';
import { presetFlows } from '../ui/production-data.js';
import { asTree } from '../ui/workflow-builder.js';

// Spec 2026-12-08, 5: as automações do conteúdo são receitas no "Criar fluxo de trabalho" de Automações; o chat cria
// só as que faltam e muda as opções do passo certo.
const key = { session: 'user-1', user: 'u1', agency: 'agency' };
const bia = { id: 'u1', name: 'Bia', admin: true };
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const flowOf = (s, contentFlow) => s.workflows.find(row => row.contentFlow === contentFlow);

function studio() {
  const s = blank('Clínica');
  s.productionFlows = presetFlows();
  return s;
}

test('As quatro receitas aparecem no Criar fluxo de trabalho e montam o fluxo certo', () => {
  const recipes = contentRecipes();
  assert.deepEqual(recipes.map(item => [item.id, item.title]), [['conteudo_pesquisa', 'Conteúdo · Pesquisa do dia'], ['conteudo_copy', 'Conteúdo · Copy do dia'],
    ['conteudo_arte', 'Conteúdo · Arte'], ['conteudo_revisao', 'Conteúdo · Lembrete da revisão']]);
  assert.deepEqual(recipes.map(item => item.recipe.contentFlow), ['research', 'write', 'art', 'review']);

  const art = asTree({ ...recipes[2].recipe, folderId: '', active: false, allowReentry: true });
  assert.equal(art.contentFlow, 'art');
  assert.deepEqual([art.triggers[0].type, art.triggers[0].config.to], ['demand_moved', 'post-design']);
  assert.deepEqual([art.steps[0].type, art.steps[0].config.images, art.steps[0].config.demand], ['content_art', 'none', '{{trigger.demandId}}']);
  assert.ok(art.triggers[0].id && art.steps.every(step => step.id), 'o construtor recebe gatilhos e passos com id');
  assert.match(art.steps[1].config.body, /Arte da \{\{trigger\.code\}\} pronta na Prancheta/);

  const write = flowDrafts().write;
  assert.equal(write.triggers[0].type, 'content_radar_ready');
  assert.equal(write.steps[0].config.count, 2);
  assert.match(write.steps[1].config.body, /Posts para revisar em Produção → Post para redes: \{\{vars\.demandas_escritas\}\}/);
  // A copy num horário fixo depois da pesquisa, como no kit (pesquisa 9h, copy 9h30).
  assert.deepEqual(flowDrafts({ time: '09:00', writeTime: '09:30', weekdays: true }).write.triggers, [{ type: 'daily_schedule', config: { frequency: 'weekdays', time: '09:30' } }]);
  assert.match(flowDrafts().review.steps[0].config.body, /peça "revisão da semana"/);
});

test('content-setup cria só as que faltam', () => {
  const s = studio();
  const mine = execute(s, { type: 'save', key: 'workflows', data: { name: 'Minha pesquisa', active: true, contentFlow: 'research', aiKey: key,
    triggers: [{ type: 'daily_schedule', config: { frequency: 'daily', time: '08:15' } }], steps: [{ type: 'content_research', config: { topics: 5 } }] } });
  const ids = run(s, 'content-setup', { time: '07:00', aiKey: key });
  assert.equal(ids.research, mine);
  assert.equal(s.workflows.length, 4);
  assert.equal(flowOf(s, 'research').name, 'Minha pesquisa', 'a que existia não muda');
  assert.equal(flowOf(s, 'research').triggers[0].config.time, '08:15');
  assert.deepEqual(['write', 'art'].map(name => flowOf(s, name).active), [true, true]);
  assert.equal(flowOf(s, 'review').active, false, 'o lembrete nasce desligado');
  assert.deepEqual(flowOf(s, 'art').aiKey, key);

  const again = run(s, 'content-setup', { time: '06:00' });
  assert.equal(s.workflows.length, 4, 'de novo, nada novo');
  assert.deepEqual(again, ids);
  assert.throws(() => run(s, 'content-setup', { time: '10:00', writeTime: '09:30' }), /depois da pesquisa \(10:00\)/);

  assert.throws(() => requireWorkspaceCommand({ modules: ['marketing'] }, { type: 'content-setup' }), /permissão/);
  assert.doesNotThrow(() => requireWorkspaceCommand({ modules: ['automation'] }, { type: 'content-setup' }));
  assert.doesNotThrow(() => requireWorkspaceCommand({ modules: ['automation'] }, { type: 'content-automation-options' }));
  assert.throws(() => requireWorkspaceCommand({ modules: ['marketing'] }, { type: 'content-automation-options' }), /permissão/);
});

test('Opções das automações pelo chat mudam o passo certo', () => {
  const s = studio();
  run(s, 'content-setup', { time: '07:00', aiKey: key });
  run(s, 'content-automation-options', { images: 'cover', count: 3, formats: 'carrossel', sources: { terms: ['freela', 'prospecção'], avoid: 'política' } });
  assert.equal(contentConfig(s, 'art').images, 'cover');
  assert.deepEqual([contentConfig(s, 'write').count, contentConfig(s, 'write').formats], [3, 'carrossel']);
  assert.deepEqual([contentConfig(s, 'research').terms, contentConfig(s, 'research').avoid], ['freela\nprospecção', 'política']);
  assert.throws(() => run(s, 'content-automation-options', { images: 'muitas' }), /Imagens/);
  assert.throws(() => run(s, 'content-automation-options', { count: 9 }), /entre 1 e 5/);
  assert.throws(() => run(s, 'content-automation-options', {}), /Diga o que mudar/);

  // O horário da copy (do kit): fixo depois da pesquisa, ou vazio para logo depois dela.
  run(s, 'content-automation-options', { writeTime: '09:30' });
  assert.deepEqual(flowOf(s, 'write').triggers.map(row => [row.type, row.config.time]), [['daily_schedule', '09:30']]);
  assert.throws(() => run(s, 'content-automation-options', { writeTime: '06:30' }), /depois da pesquisa \(07:00\)/);
  run(s, 'content-automation-options', { writeTime: '' });
  assert.equal(flowOf(s, 'write').triggers[0].type, 'content_radar_ready');

  s.workflows = s.workflows.filter(row => row.contentFlow !== 'art');
  assert.throws(() => run(s, 'content-automation-options', { images: 'all' }), error => error.status === 409 && /Crie a automação Conteúdo · Arte em Automações/.test(error.message));
});

// A aba Marketing → Conteúdo automático saiu: o gatilho e as ações do conteúdo falam do lugar novo.
test('gatilho e ações do conteúdo não citam a aba que saiu', async () => {
  const { actionSpec, triggerSpec } = await import('../ui/workflow-data.js');
  const specs = [triggerSpec('content_radar_ready'), ...['content_research', 'content_write', 'content_art'].map(actionSpec)];
  for (const spec of specs) assert.doesNotMatch(spec.description, /Marketing → Conteúdo automático/, spec.label);
});

// Revisão final, I1: "Conferir de novo" leva a demanda de Design para Revisão, então é da Produção (como o arrastar).
test('Conferir a arte de novo pede a Produção, na tela e no chat', async () => {
  assert.throws(() => requireWorkspaceCommand({ modules: ['marketing'] }, { type: 'content-check' }), /permissão/);
  assert.doesNotThrow(() => requireWorkspaceCommand({ modules: [], production: true }, { type: 'content-check' }));
  const { mcpTools } = await import('../mcp-tools.mjs');
  assert.equal(mcpTools.find(item => item.name === 'check_content_art').module, 'production');
});
