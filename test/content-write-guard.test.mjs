import test from 'node:test';
import assert from 'node:assert/strict';
import { writeRequest } from '../content-model.mjs';
import { blank, execute } from '../model.mjs';
import { postOf } from '../production-model.mjs';
import { presetFlows } from '../ui/production-data.js';

// Revisão final, C1: o texto da IA só entra numa demanda que ainda espera texto. Ele nunca passa por cima do texto que a
// pessoa escreveu nem da legenda de um post que já andou (só a pessoa aprova; nada é apagado).
const bia = { id: 'u1', name: 'Bia', admin: true };
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const slides = [{ title: 'O carvão não clareia', text: 'Ele gasta o esmalte.' }, { title: 'Quer o guia?', text: 'Salva este post' }];
const aiPost = (id, caption = 'Legenda da IA\nSalva.') => ({ candidate: `demand:${id}`, title: 'Carvão ativado', format: 'carrossel', goal: 'alcance', hook: 'Carvão', caption, slides });

function studio() {
  const s = blank('Clínica');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
    voice: { summary: 'Clínica de bairro', audience: 'Adultos da região', traits: [], use: [], avoid: [], example: '' } }];
  run(s, 'content-settings', { profile: { handle: 'sorriso', about: 'Clínica odontológica de bairro', audience: 'Adultos da região' } });
  return s;
}

test('A copy não escreve por cima da legenda de um post que já foi agendado', () => {
  const s = studio();
  const id = run(s, 'content-idea', { title: 'Carvão ativado' });
  run(s, 'content-apply', { action: 'write', config: {}, posts: [aiPost(id, 'Primeira legenda\nSalva.')] });
  const demand = s.demands.find(row => row.id === id);
  const post = postOf(s, demand);
  Object.assign(post, { summary: 'Legenda da equipe', status: 'scheduled', accountIds: ['a1'], scheduleDate: new Date(Date.now() + 2 * 864e5).toISOString() });
  demand.stepId = 'post-agendado';

  run(s, 'content-apply', { action: 'write', config: {}, posts: [aiPost(id)] });
  assert.equal(postOf(s, demand).summary, 'Legenda da equipe');
  assert.equal(postOf(s, demand).status, 'scheduled');
  assert.equal(demand.stepId, 'post-agendado');
  assert.match(JSON.stringify(demand.history), /a IA terminou depois que a demanda andou; o texto novo não foi aplicado/);
});

test('A copy deixa de fora e não apaga o texto que a pessoa já escreveu em Pauta', () => {
  const s = studio();
  const id = run(s, 'content-idea', { title: 'Carvão ativado' });
  run(s, 'content-post', { caption: 'Texto da Bia', slides: [{ title: 'Da Bia', text: 'Escrito à mão.' }] }, { id });
  const demand = s.demands.find(row => row.id === id);
  assert.equal(demand.content.ai, true);
  const { request, problem } = writeRequest(s, {});
  assert.ok(!request?.candidates.some(row => row.id === `demand:${id}`), problem);

  run(s, 'content-apply', { action: 'write', config: {}, posts: [aiPost(id)] });
  assert.equal(postOf(s, demand).summary, 'Texto da Bia');
  assert.equal(demand.content.slides[0].title, 'Da Bia');
  assert.equal(demand.stepId, 'post-pauta');
});

test('A reescrita que chega depois de a demanda passar da Redação não muda o texto aprovado', () => {
  const s = studio();
  const id = run(s, 'content-idea', { title: 'Carvão ativado' });
  run(s, 'content-apply', { action: 'write', config: {}, posts: [aiPost(id, 'Legenda aprovada\nSalva.')] });
  const demand = s.demands.find(row => row.id === id);
  run(s, 'content-adjust', { note: 'Mais curto', rewrite: true }, { id });
  run(s, 'demand-move', { from: 'post-redacao', to: 'post-design' }, { id });
  assert.equal(demand.stepId, 'post-design');

  run(s, 'content-apply', { action: 'rewrite', demandId: id, post: { caption: 'Legenda reescrita\nSalva.', slides } });
  assert.equal(postOf(s, demand).summary, 'Legenda aprovada\nSalva.');
  assert.equal(demand.content.slides[0].title, 'O carvão não clareia');
  assert.equal(demand.content.adjustments.at(-1).done, false);
});

// Revisão final, I5 (spec 4.3): "sem texto não avança" vale também para a demanda marcada para a IA que ainda não foi
// escrita, aberta pela pesquisa, pela ideia da equipe ou pelo "Escrever com IA".
test('Demanda marcada para a IA, ainda sem texto, não pula a Redação', () => {
  const s = studio();
  const idea = run(s, 'content-idea', { title: 'Carvão ativado' });
  assert.throws(() => run(s, 'demand-move', { from: 'post-pauta', to: 'post-design' }, { id: idea }), /ainda não tem texto/);
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-redacao' }, { id: idea });

  const ahead = new Date(Date.now() + 12 * 864e5).toISOString();
  const manual = run(s, 'demand-save', { title: 'Post da equipe', flowId: 'flow-post', due: ahead, accountIds: ['a1'] });
  run(s, 'content-ai', { ai: true }, { id: manual });
  assert.throws(() => run(s, 'demand-move', { from: 'post-pauta', to: 'post-design' }, { id: manual }), /ainda não tem texto/);
  run(s, 'content-ai', { ai: false }, { id: manual });
  run(s, 'demand-move', { from: 'post-pauta', to: 'post-design' }, { id: manual });
  assert.equal(s.demands.find(row => row.id === manual).stepId, 'post-design');
});
