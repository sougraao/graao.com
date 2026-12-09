import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blank } from '../model.mjs';
import { presetFlows, stepDeadlines } from '../ui/production-data.js';
import { contentConfig, contentStepsOf, weeklyReview } from '../ui/content-data.js';
import { CONTENT_ACTOR, contentDemandOf, contentDue, contentPlan, contentRows, openContentDemand, postView, writeContentText } from '../content-demands.mjs';
import { postOf } from '../production-model.mjs';

// Spec 2026-12-08, 4.1, 4.3 e 5.1: a ponte entre o conteúdo automático e as demandas do "Post para redes".
const bia = { id: 'u1', name: 'Bia', admin: false };
const stamp = () => new Date().toISOString();
const ctx = (person = bia) => ({ add: (st, key, data) => { const row = { id: randomUUID(), created: stamp(), ...data }; st[key].push(row); return row; }, now: stamp, uid: randomUUID, workspace: 'demo', person });
const step = (id, name, phase, days, marker = '') => ({ id, name, phase, days, marker });

function workspace() {
  const s = blank('Cliente');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  return s;
}
const social = (id, name, archived = false) => ({ id, name, kind: 'post', archived, steps: [
  step('s1', 'Ideias', 'todo', 1), step('s2', 'Texto', 'doing', 1), step('s3', 'Arte', 'doing', 1), step('s4', 'Conferir', 'doing', 1),
  step('s5', 'Cliente', 'approval', 1, 'client_approval'), step('s6', 'Agendado', 'done', 1, 'scheduled'), step('s7', 'No ar', 'done', 0, 'published')] });

test('contentPlan acha o fluxo e as etapas de fábrica, pela config e pela posição', () => {
  const s = workspace();
  const plan = contentPlan(s);
  assert.equal(plan.flow.id, 'flow-post');
  assert.deepEqual([plan.entry.id, plan.text.id, plan.art.id, plan.after.id], ['post-pauta', 'post-redacao', 'post-design', 'post-revisao']);

  s.productionFlows = [{ ...presetFlows()[0], archived: true }, social('flow-social', 'Social')];
  const other = contentPlan(s);
  assert.equal(other.flow.id, 'flow-social');
  assert.deepEqual([other.entry.id, other.text.id, other.art.id, other.after.id], ['s1', 's2', 's3', 's4']);
  const wide = social('flow-social', 'Social');
  wide.steps.splice(2, 0, step('s2b', 'Revisar texto', 'doing', 1));
  s.productionFlows = [{ ...presetFlows()[0], archived: true }, wide];
  assert.deepEqual(contentStepsOf(s.productionFlows, { textStep: 's2b', artStep: 's3', afterStep: 's4' }), { flowId: 'flow-social', entry: 's1', text: 's2b', art: 's3', after: 's4' });
  s.productionFlows = [{ ...presetFlows()[0], archived: true }, social('flow-social', 'Social')];
  assert.deepEqual(contentStepsOf(s.productionFlows, {}), { flowId: 'flow-social', entry: 's1', text: 's2', art: 's3', after: 's4' });

  const short = social('flow-curto', 'Curto');
  short.steps = short.steps.filter(row => !['s3', 's4'].includes(row.id));
  s.productionFlows = [short];
  assert.match(contentPlan(s).problem, /o fluxo "Curto" não tem a etapa da arte/);
  s.productionFlows = [presetFlows()[1]];
  assert.match(contentPlan(s).problem, /nenhum fluxo de post/);
});

test('contentConfig lê a configuração da ação do fluxo de conteúdo, mesmo desligado', () => {
  const s = workspace();
  assert.deepEqual(contentConfig(s, 'research'), {});
  s.workflows.push({ id: 'w1', name: 'Pesquisa', active: false, contentFlow: 'research', triggers: [], steps: [
    { id: 'x', type: 'if_else', branches: [{ steps: [{ id: 'y', type: 'content_research', config: { maxIdeas: 2 } }] }] }] });
  assert.deepEqual(contentConfig(s, 'research'), { maxIdeas: 2 });
});

test('contentDue: a etapa de entrada vence amanhã às 10:00', () => {
  const [flow] = presetFlows();
  const due = contentDue(flow, 'post-pauta', Date.parse('2026-12-08T15:00:00Z'), 'America/Sao_Paulo');
  assert.equal(due, '2026-12-17T13:00:00.000Z');
  assert.equal(stepDeadlines(flow, due, 'America/Sao_Paulo')['post-pauta'], '2026-12-09T13:00:00.000Z');
});

test('abre a demanda com content e acha pelo código', () => {
  const s = workspace();
  const demand = openContentDemand(s, { title: 'Pauta quente', briefing: 'Ângulo: relato', content: { origin: 'pesquisa', heat: 88 } }, ctx(CONTENT_ACTOR));
  assert.equal(demand.stepId, 'post-pauta');
  assert.equal(demand.content.origin, 'pesquisa');
  assert.equal(demand.content.ai, true);
  assert.equal(demand.content.heat, 88);
  assert.equal(demand.briefing, 'Ângulo: relato');
  assert.equal(postOf(s, demand).status, 'draft');
  for (const ref of ['D-0001', '0001', '1', 1, demand.id]) assert.equal(contentDemandOf(s, ref), demand);
  s.demands.push({ ...structuredClone(demand), id: 'sem-conteudo', code: 'D-0009', content: undefined });
  assert.throws(() => contentDemandOf(s, 'D-0009'), error => error.status === 404 && /Demanda de conteúdo não encontrada/.test(error.message));
});

test('o texto vai para a demanda e a legenda para o post', () => {
  const s = workspace();
  s.contentStudio.profile.freebies = [{ word: 'PLANILHA', material: 'Planilha de preços' }];
  const demand = openContentDemand(s, { title: 'Como cobrar', content: { origin: 'equipe' } }, ctx());
  const out = writeContentText(s, demand, { title: 'Como cobrar', hook: 'Pare de cobrar por hora', caption: 'Legenda — com travessão', word: 'guia',
    slides: [{ title: 'Capa', text: 'Bora' }, { title: 'Ponto', text: 'Cobre por projeto' }] }, ctx());
  assert.equal(out.captionSaved, true);
  assert.equal(postOf(s, demand).summary, 'Legenda — com travessão');
  assert.equal(demand.content.caption, undefined, 'a legenda mora só no post');
  assert.equal(demand.content.word, '', 'palavra sem material cadastrado não vale');
  assert.equal(demand.content.slides.length, 2);
  assert.ok(demand.content.checks.some(item => /travessão/.test(item)), demand.content.checks.join(' | '));
  writeContentText(s, demand, { word: 'comenta planilha' }, ctx());
  assert.equal(demand.content.word, 'PLANILHA');
  assert.equal(demand.content.material, 'Planilha de preços');
  const view = postView(demand, postOf(s, demand), s);
  assert.equal(view.code, 'D-0001');
  assert.equal(view.step, 'Pauta');
  assert.equal(view.caption, 'Legenda — com travessão');
});

test('contentRows junta demandas e cards antigos no formato da revisão', () => {
  const s = workspace();
  const demand = openContentDemand(s, { title: 'Em Redação', content: { origin: 'pesquisa', textStep: 'post-redacao' } }, ctx());
  demand.stepId = 'post-redacao';
  const now = stamp();
  s.contentCards.push({ id: 'c1', number: 4, title: 'Antigo postado', column: 'posted', postedAt: now.slice(0, 10), results: { likes: 10, comments: 2 }, created: now, updated: now },
    { id: 'c2', number: 5, title: 'Antigo levado', column: 'review', migratedTo: demand.id, created: now, updated: now });
  const rows = contentRows(s);
  assert.deepEqual(rows.map(row => [row.number, row.column]), [['D-0001', 'review'], [4, 'posted']]);
  const week = weeklyReview({ cards: rows });
  assert.equal(week.posted, 1);
  assert.equal(week.best.number, 4);
});

// Revisão final, I2 e I3 (spec 4.3): fluxo de post mexido pela agência. A rodada para com erro claro em vez de mover a
// demanda para o lugar errado, e nenhuma etapa do conteúdo fica depois da aprovação do cliente.
test('contentStepsOf recusa fluxo arquivado, etapa apagada, ordem trocada e etapa depois da aprovação do cliente', () => {
  const preset = () => presetFlows()[0];
  const archived = [{ ...preset(), archived: true }, social('flow-social', 'Social')];
  assert.match(contentStepsOf(archived, { flowId: 'flow-post' }).problem, /o fluxo "Post para redes" foi arquivado/);
  assert.match(contentStepsOf([preset()], { textStep: 'sumiu' }).problem, /não tem mais a etapa do texto/);
  assert.match(contentStepsOf([preset()], { afterStep: 'post-agendado' }).problem, /depois da aprovação do cliente/);
  assert.match(contentStepsOf([preset()], { entryStep: 'post-aprovacao' }).problem, /depois da aprovação do cliente/);

  const swapped = preset();
  const design = swapped.steps.findIndex(row => row.id === 'post-design');
  swapped.steps.splice(1, 0, ...swapped.steps.splice(design, 1));
  assert.match(contentStepsOf([swapped]).problem, /nesta ordem: entrada, texto, arte e depois da arte/);

  // Design apagada e uma etapa "Arte" nova depois de Revisão: a arte cairia em Revisão, junto com o "depois".
  const moved = preset();
  moved.steps = moved.steps.filter(row => row.id !== 'post-design');
  moved.steps.splice(moved.steps.findIndex(row => row.id === 'post-revisao') + 1, 0, step('arte', 'Arte', 'doing', 1));
  assert.match(contentStepsOf([moved]).problem, /nesta ordem/);
  assert.match(contentStepsOf([preset()], { textStep: 'post-design' }).problem, /nesta ordem/);
});

test('A copy e a arte usam o fluxo escolhido na pesquisa', () => {
  const s = workspace();
  s.productionFlows = [...presetFlows(), social('flow-social', 'Social')];
  s.workflows = [{ id: 'w1', name: 'Conteúdo · Pesquisa do dia', contentFlow: 'research', steps: [{ type: 'content_research', config: { flowId: 'flow-social' } }] }];
  assert.equal(contentPlan(s, {}).flow.id, 'flow-social');
  assert.equal(contentPlan(s, { textStep: 's2' }).text.id, 's2');
  assert.equal(contentPlan(s, { flowId: 'flow-post' }).flow.id, 'flow-post');
});
