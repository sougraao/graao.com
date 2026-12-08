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
  assert.equal(contentPlan(s, { textStep: 's3' }).text.id, 's3');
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
