import test from 'node:test';
import assert from 'node:assert/strict';
import { artRequest } from '../content-model.mjs';
import { blank, execute } from '../model.mjs';
import { postOf } from '../production-model.mjs';
import { contentRecipes, fitContentRecipe, flowDrafts } from '../ui/content-data.js';
import { presetFlows } from '../ui/production-data.js';
import { actionSpec } from '../ui/workflow-data.js';

// Spec 2026-12-08, 4.3: a arte é montada quando a demanda com texto entra em Design, fica na Prancheta ligada à
// demanda e, com o "Criar post" do editor da Prancheta, vai para o post da própria demanda.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const key = { session: 'user-1', user: 'u1', agency: 'agency' };
const bia = { id: 'u1', name: 'Bia', admin: true };
const day = 864e5;
const ahead = days => new Date(Math.floor((Date.now() + days * day) / 60_000) * 60_000).toISOString();
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const short = [{ title: 'O carvão não clareia', text: 'Ele gasta o esmalte.' }, { title: 'Por quê', text: 'É abrasivo.' }, { title: 'Quer o guia?', text: 'Salva este post' }];

function studio() {
  const s = blank('Clínica');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
    voice: { summary: 'Clínica de bairro', audience: 'Adultos da região', traits: [], use: [], avoid: [], example: '' } }];
  run(s, 'content-settings', { profile: { handle: 'sorriso' } });
  return s;
}
function written(s, title) {
  const id = run(s, 'content-idea', { title });
  run(s, 'content-apply', { action: 'write', config: {}, posts: [{ candidate: `demand:${id}`, title, format: 'carrossel', goal: 'alcance', hook: title, caption: `${title}\nSalva.`, slides: short }] });
  return s.demands.find(row => row.id === id);
}
function artFlow(s) {
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Conteúdo · Arte', active: true, contentFlow: 'art', aiKey: key,
    triggers: [{ type: 'demand_moved', config: { to: 'post-design' } }], steps: [{ type: 'content_art', config: { demand: '{{trigger.demandId}}', images: 'none' } }] } });
}
const toDesign = (s, demand) => {
  if (demand.stepId === 'post-pauta') run(s, 'demand-move', { from: 'post-pauta', to: 'post-redacao' }, { id: demand.id });
  run(s, 'demand-move', { from: 'post-redacao', to: 'post-design' }, { id: demand.id });
};

test('A ação de arte pede a demanda, as imagens e a etapa depois da arte', () => {
  assert.deepEqual(actionSpec('content_art').fields.map(field => field.key), ['demand', 'images', 'quality', 'afterStep']);
  assert.equal(actionSpec('content_art').fields[0].value, '{{trigger.demandId}}');
  assert.match(actionSpec('content_art').description, /A imagem com IA é paga: escolha aqui se a automação pode gerar\./);
});

test('A automação de arte roda quando a demanda com texto entra em Design', () => {
  const s = studio();
  artFlow(s);
  const demand = written(s, 'Carvão ativado');
  toDesign(s, demand);
  const queued = s.workflowOutbox.filter(item => item.kind === 'ai' && item.action === 'content_art');
  assert.equal(queued.length, 1);
  assert.equal(queued[0].demandId, demand.id);
  assert.equal(queued[0].request.post.code, demand.code);
  assert.equal(queued[0].request.images, 'none');

  const out = run(s, 'content-apply', { action: 'art', demandId: demand.id, images: [], config: queued[0].config });
  const file = s.pranchetaFiles.find(row => row.id === out.pranchetaId);
  assert.equal(file.source, 'content');
  assert.equal(file.contentDemandId, demand.id);
  assert.deepEqual(file.tags, ['Conteúdo automático', demand.code]);
  assert.equal(demand.content.pranchetaId, file.id);
  assert.deepEqual([out.code, out.slides, out.images], [demand.code, 3, 0]);
  assert.equal(demand.stepId, 'post-revisao', 'arte conferida e sem erro segue para Revisão');
  assert.match(demand.history.at(-1).note, /arte pronta na Prancheta/);
});

test('Demanda manual sem texto passa por Design sem arte', () => {
  const s = studio();
  artFlow(s);
  const id = run(s, 'demand-save', { title: 'Post da equipe', flowId: 'flow-post', due: ahead(12), accountIds: ['a1'] });
  const demand = s.demands.find(row => row.id === id);
  toDesign(s, demand);
  assert.equal(demand.stepId, 'post-design');
  assert.equal((s.workflowOutbox || []).filter(item => item.kind === 'ai').length, 0, 'nada na fila da IA');
  const flowRun = s.runs.find(row => row.name === 'Conteúdo · Arte');
  assert.equal(flowRun.status, 'Completed');
  assert.match(flowRun.results.join('\n'), /demanda sem Texto do post/);
});

test('Imagem paga só quando a ação pede; a capa com a foto da pessoa, demanda a demanda', () => {
  const s = studio();
  run(s, 'content-settings', { art: { images: 'all', person: 'sometimes' } });
  const demand = written(s, 'Fio dental');
  assert.equal(artRequest(s, demand.id, { images: 'none' }).request.images, 'none');
  assert.equal(artRequest(s, demand.id, { images: 'cover' }).request.images, 'cover');
  assert.equal(artRequest(s, demand.id).request.images, 'none', 'sem opção, sem imagem paga');
  assert.equal(artRequest(s, demand.id, { images: 'all' }).request.blocked, undefined);

  const photo = run(s, 'content-photo', { name: 'frente.png', data: PNG });
  assert.equal(artRequest(s, demand.id).request.personPhoto, '', '"às vezes": só quando a demanda pede');
  run(s, 'content-post', { personCover: true }, { id: demand.id });
  assert.equal(artRequest(s, demand.id).request.personPhoto, photo);
  run(s, 'content-settings', { art: { person: 'yes' } });
  run(s, 'content-post', { personCover: null }, { id: demand.id });
  assert.equal(artRequest(s, demand.id).request.personPhoto, photo, '"sim": toda capa');
  run(s, 'content-post', { personCover: false }, { id: demand.id });
  assert.equal(artRequest(s, demand.id).request.personPhoto, '');

  const empty = run(s, 'content-idea', { title: 'Sem texto' });
  assert.equal(artRequest(s, empty).skip, 'demanda sem Texto do post');
  assert.throws(() => run(s, 'content-run', { step: 'art', demandId: empty }), error => error.status === 409 && /ainda não tem texto/.test(error.message));
  assert.equal(run(s, 'content-run', { step: 'art', demandId: demand.id, images: 'cover', aiKey: key }), 'queued');
  const queued = s.workflowOutbox.at(-1);
  assert.deepEqual([queued.kind, queued.action, queued.demandId, queued.options.images], ['content', 'art', demand.id, 'cover']);
  assert.deepEqual(queued.aiKey, key);
});

test('Arte com erro na conferência segura a demanda em Design; "Conferir de novo" leva para Revisão', () => {
  const s = studio();
  const demand = written(s, 'Carvão ativado');
  toDesign(s, demand);
  // A imagem da capa saiu de Arquivos antes de a arte ficar pronta.
  const out = run(s, 'content-apply', { action: 'art', demandId: demand.id, images: [{ slide: 0, src: '/m/demo/sumiu' }], config: {} });
  assert.equal(out.errors, 1);
  assert.equal(demand.stepId, 'post-design', 'com erro não segue');
  assert.equal(demand.content.artCheck.errors[0].code, 'imagem-nao-encontrada');
  assert.match(demand.history.map(item => item.note).join('\n'), /conferência da arte: 1 erro/);
  assert.throws(() => run(s, 'demand-move', { from: 'post-design', to: 'post-revisao' }, { id: demand.id }), error => error.status === 409 && /conferência da arte achou 1 erro/.test(error.message));

  // Na Prancheta, a pessoa troca a foto por uma que existe em Arquivos.
  const photo = run(s, 'content-photo', { name: 'nova.png', data: PNG });
  s.pranchetaFiles.find(row => row.id === demand.content.pranchetaId).document.images['foto-1'] = `/m/demo/${photo}`;
  const checked = run(s, 'content-check', {}, { id: demand.code });
  assert.deepEqual(checked, { errors: 0, warnings: 0, step: 'Revisão' });
  assert.equal(demand.stepId, 'post-revisao');
  assert.throws(() => run(s, 'content-check', {}, { id: run(s, 'content-idea', { title: 'Sem arte' }) }), /ainda não tem arte/);
});

test('O aviso da arte pronta manda usar o "Criar post" do editor, o botão que existe', () => {
  const body = flowDrafts().art.steps.find(step => step.type === 'internal_notification').config.body;
  assert.match(body, /"Criar post"/);
  assert.doesNotMatch(body, /Agendar post com esta arte/);
  assert.doesNotMatch(actionSpec('content_art').description, /Agendar post com esta arte/);
});

test('Criar post numa arte ligada põe a imagem no post da demanda', () => {
  const s = studio();
  const demand = written(s, 'Carvão ativado');
  toDesign(s, demand);
  const fileId = run(s, 'content-apply', { action: 'art', demandId: demand.id, images: [], config: {} }).pranchetaId;
  const first = run(s, 'prancheta-to-social', { data: PNG, name: 'Carvão slide 1' }, { id: fileId });
  assert.equal(first.postId, demand.postId);
  assert.equal(postOf(s, demand).media.length, 1);
  run(s, 'prancheta-to-social', { data: PNG, name: 'Carvão slide 2' }, { id: fileId });
  assert.equal(postOf(s, demand).media.length, 2);
  run(s, 'prancheta-to-social', { data: PNG, name: 'Carvão slide 1' }, { id: fileId });
  assert.deepEqual(postOf(s, demand).media.map(item => item.name), ['Carvão slide 2.png', 'Carvão slide 1.png'], 'o mesmo nome troca a imagem');

  const loose = run(s, 'prancheta-to-social', { data: PNG, name: 'Arte solta' });
  assert.notEqual(loose.postId, demand.postId, 'sem ligação, post novo como antes');
  assert.equal(s.socialPosts.find(row => row.id === loose.postId).media.length, 1);
});

// Revisão final, I4 (spec 4.3): a etapa que pede a arte é a do gatilho. Num fluxo de post sem "Design", a automação nasce
// escutando a etapa da arte desse fluxo; se a pessoa troca a etapa no gatilho, a arte leva a demanda adiante dali.
const social = () => ({ id: 'flow-social', name: 'Social', kind: 'post', archived: false, steps: [
  ['s1', 'Ideias', 'todo', ''], ['s2', 'Texto', 'doing', ''], ['s3', 'Arte', 'doing', ''], ['s4', 'Conferir', 'doing', ''],
  ['s5', 'Cliente', 'approval', 'client_approval'], ['s6', 'Agendado', 'done', 'scheduled'], ['s7', 'No ar', 'done', 'published']
].map(([id, name, phase, marker]) => ({ id, name, phase, days: 1, marker })) });

test('As automações do conteúdo nascem escutando a etapa da arte do fluxo de post da subconta', () => {
  const s = studio();
  s.productionFlows = [social()];
  run(s, 'content-setup', {}, { key });
  const art = s.workflows.find(row => row.contentFlow === 'art');
  assert.deepEqual([art.triggers[0].config.flowId, art.triggers[0].config.to], ['flow-social', 's3']);
  const recipe = fitContentRecipe(contentRecipes().find(item => item.id === 'conteudo_arte').recipe, [social()]);
  assert.deepEqual(recipe.triggers[0].config, { flowId: 'flow-social', to: 's3' });
});

test('Com a etapa da arte trocada no gatilho, a arte pronta leva a demanda dessa etapa para a seguinte', () => {
  const s = studio();
  const flow = s.productionFlows.find(row => row.id === 'flow-post');
  flow.steps.splice(flow.steps.findIndex(row => row.id === 'post-revisao'), 0, { id: 'post-ilustracao', name: 'Ilustração', phase: 'doing', days: 1, marker: '' });
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Conteúdo · Arte', active: true, contentFlow: 'art', aiKey: key,
    triggers: [{ type: 'demand_moved', config: { to: 'post-ilustracao' } }], steps: [{ type: 'content_art', config: { demand: '{{trigger.demandId}}', images: 'none' } }] } });
  const demand = written(s, 'Carvão ativado');
  toDesign(s, demand);
  run(s, 'demand-move', { from: 'post-design', to: 'post-ilustracao' }, { id: demand.id });
  const queued = s.workflowOutbox.find(item => item.kind === 'ai' && item.action === 'content_art');
  assert.ok(queued, 'a automação da arte rodou na Ilustração');
  run(s, 'content-apply', { action: 'art', demandId: demand.id, images: [], config: queued.config });
  assert.equal(demand.content.artStep, 'post-ilustracao');
  assert.equal(demand.stepId, 'post-revisao');
});
