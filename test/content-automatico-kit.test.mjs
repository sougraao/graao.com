import test from 'node:test';
import assert from 'node:assert/strict';
import { contentRows } from '../content-demands.mjs';
import { contentSummary, rewriteRequest } from '../content-model.mjs';
import { blank, execute } from '../model.mjs';
import { demandMarks, postOf, reconcileDemands } from '../production-model.mjs';
import { settle } from '../social-model.mjs';
import { interviewLeft, interviewQuestions, provenHooks, weeklyReview } from '../ui/content-data.js';
import { presetFlows } from '../ui/production-data.js';

// Spec 2026-12-08, 4.4 a 4.6: o que o kit graao_social_media faz além das três etapas, agora sobre as demandas do
// Post para redes: o pedido de ajuste, a edição do texto, a lição "para sempre", os números e a revisão da semana.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const bia = { id: 'u1', name: 'Bia', admin: true };
const stamp = () => new Date().toISOString();
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const profile = { about: 'Clínica de bairro', audience: 'Adultos da região', handle: 'sorriso' };
const slides = title => [{ title, text: 'Capa' }, { title: 'Por quê', text: 'Ele gasta o esmalte.' }];
const post = (candidate, title, extra = {}) => ({ candidate, title, format: 'carrossel', goal: 'alcance', hook: `${title}: o erro`, caption: `${title}\nSalva este post.`,
  slides: slides(title), sources: [], ...extra });

function studio() {
  const s = blank('Clínica');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
    voice: { summary: 'Clínica de bairro', audience: 'Adultos da região', traits: [], use: [], avoid: [], example: '' } }];
  run(s, 'content-settings', { profile: { handle: 'sorriso' } });
  return s;
}
/** Uma ideia da equipe que a copy escreveu: a demanda fica em Redação, com texto e legenda no post. */
function written(s, title) {
  const id = run(s, 'content-idea', { title });
  run(s, 'content-apply', { action: 'write', posts: [post(`demand:${id}`, title)], config: {} });
  return s.demands.find(row => row.id === id);
}
function publish(s, demand) {
  const marks = demandMarks(s);
  settle(s, demand.postId, [{ accountId: 'a1', ok: true, url: `https://facebook.com/p/${demand.code}` }], { uid: () => `r-${demand.code}`, now: stamp });
  reconcileDemands(s, marks, { now: stamp, actor: 'Publicação', workspace: 'demo' });
}

test('Interview: 13 questions with examples, answers and skips are kept', () => {
  const s = blank('Clínica');
  assert.equal(interviewQuestions.length, 13);
  assert.ok(interviewQuestions.every(item => item.question && item.example && item.field));
  assert.equal(interviewLeft(s.contentStudio.profile).length, 13);
  run(s, 'content-settings', { profile: { ...profile, aim: 'Que marquem avaliação', person: 'nos', vocative: 'pessoal', admired: '@fulana: explica fácil\n@ciclano: capas lindas',
    bestPost: 'O carrossel dos 5 erros', interview: { skipped: ['offer', 'inventado'], done: false } } });
  const saved = s.contentStudio.profile;
  assert.equal(saved.person, 'nos');
  assert.deepEqual(saved.admired, ['@fulana: explica fácil', '@ciclano: capas lindas']);
  assert.deepEqual(saved.interview.skipped, ['offer'], 'only real questions can be skipped');
  const voice = s.brandBoards.find(row => row.isDefault).voice;
  const left = interviewLeft(saved, voice).map(item => item.field);
  assert.ok(!left.includes('offer') && !left.includes('person') && !left.includes('aim') && left.includes('tone'));
  assert.ok(!left.includes('about') && !left.includes('audience'), 'about and audience are answered in the brand voice');
});

test('Quem é a marca, o público e as palavras vão para a voz da marca padrão', () => {
  const s = studio();
  run(s, 'content-settings', { profile: { about: 'X', audience: 'Y', use: 'bora\nsem neura', avoid: ['gratidão'] } });
  const board = s.brandBoards.find(row => row.isDefault);
  assert.equal(board.voice.summary, 'X');
  assert.equal(board.voice.audience, 'Y');
  assert.deepEqual(board.voice.use, ['bora', 'sem neura']);
  assert.deepEqual(board.voice.avoid, ['gratidão']);
  assert.equal(s.brandBoards.length, 1);

  // Sem marca nenhuma, nasce a marca padrão com o nome da subconta.
  const fresh = blank('Clínica Sorriso');
  run(fresh, 'content-settings', { profile: { about: 'X', audience: 'Y' } });
  assert.equal(fresh.brandBoards.length, 1);
  assert.equal(fresh.brandBoards[0].name, 'Clínica Sorriso');
  assert.equal(fresh.brandBoards[0].isDefault, true);
  assert.equal(fresh.brandBoards[0].voice.summary, 'X');
  assert.equal(contentSummary(fresh).profileReady, true);

  // Sem esses campos, a marca não é criada à toa.
  const other = blank('Outra');
  run(other, 'content-settings', { profile: { handle: 'outra' } });
  assert.equal(other.brandBoards.length, 0);
});

test('Fontes, posts por dia, formatos e a imagem paga moram nas automações', () => {
  const s = studio();
  assert.throws(() => run(s, 'content-settings', { sources: { terms: ['café'] } }), /Conteúdo · Pesquisa do dia/);
  assert.throws(() => run(s, 'content-settings', { profile: { postsPerDay: 3 } }), /Conteúdo · Copy do dia/);
  assert.throws(() => run(s, 'content-settings', { profile: { formats: ['reels'] } }), /Conteúdo · Copy do dia/);
  assert.throws(() => run(s, 'content-settings', { art: { paidAuto: true } }), /Conteúdo · Arte/);
});

test('Ajuste traz a demanda de volta para Redação e reescreve', () => {
  const s = studio();
  const demand = written(s, 'Carvão ativado');
  assert.equal(demand.stepId, 'post-redacao');
  run(s, 'demand-move', { from: 'post-redacao', to: 'post-design' }, { id: demand.id });

  assert.throws(() => run(s, 'content-adjust', {}, { id: demand.id }), /Diga o que mudar/);
  run(s, 'content-adjust', { note: 'Troque a pergunta final' }, { id: demand.id });
  assert.equal(demand.stepId, 'post-redacao', 'a demanda volta para a etapa do texto');
  assert.match(demand.history.at(-1).note || '', /pedido de ajuste: Troque a pergunta final/);
  assert.deepEqual(demand.content.adjustments.map(item => [item.note, item.done]), [['Troque a pergunta final', false]]);
  const queued = s.workflowOutbox.at(-1);
  assert.deepEqual([queued.kind, queued.action, queued.demandId, queued.note], ['content', 'rewrite', demand.id, 'Troque a pergunta final']);

  const asked = rewriteRequest(s, demand.id, 'Troque a pergunta final').request;
  assert.equal(asked.post.code, demand.code);
  assert.match(asked.post.caption, /Salva este post/);
  assert.deepEqual(asked.post.adjustments, ['Troque a pergunta final']);
  assert.equal(rewriteRequest(s, 'nada', 'x').problem, 'demanda não encontrada ou sem texto');

  const out = run(s, 'content-apply', { action: 'rewrite', demandId: demand.id, post: { slides: [{ title: 'Carvão: nova capa', text: 'Nova' }], caption: 'Legenda nova' } });
  assert.deepEqual(out.demands, [demand.code]);
  assert.equal(demand.content.slides[0].title, 'Carvão: nova capa');
  assert.equal(postOf(s, demand).summary, 'Legenda nova');
  assert.ok(demand.content.adjustments.every(item => item.done));
  assert.equal(demand.stepId, 'post-redacao', 'reescrever não move a demanda');

  run(s, 'content-adjust', { note: 'Só anotar', rewrite: false }, { id: demand.id });
  assert.equal(s.workflowOutbox.filter(item => item.action === 'rewrite').length, 1, 'rewrite: false só anota');
});

test('Lição guarda o código da demanda; editar o texto não mexe em post publicado', () => {
  const s = studio();
  const demand = written(s, 'Fio dental');
  run(s, 'content-lesson', { rule: 'Nunca citar preço de concorrente', said: 'não fala do preço dos outros', demand: '1' });
  assert.equal(s.contentStudio.profile.lessons[0].demand, 'D-0001');
  assert.equal(s.contentStudio.profile.lessons[0].card, undefined);
  assert.throws(() => run(s, 'content-lesson', { rule: 'Outra', demand: 'D-0099' }), /não encontrada/);

  run(s, 'content-post', { hook: 'Gancho novo', slides: slides('Fio dental, de novo'), caption: 'Legenda da pessoa', personCover: true }, { id: demand.id });
  assert.equal(demand.content.hook, 'Gancho novo');
  assert.equal(demand.content.slides[0].title, 'Fio dental, de novo');
  assert.equal(demand.content.personCover, true);
  assert.equal(postOf(s, demand).summary, 'Legenda da pessoa');
  assert.match(demand.history.at(-1).note || '', /texto do post editado/);

  publish(s, demand);
  assert.equal(demand.stepId, 'post-publicado');
  assert.throws(() => run(s, 'content-post', { hook: 'Tarde demais' }, { id: demand.id }), error => error.status === 409 && /já foi publicado/.test(error.message));
  assert.throws(() => run(s, 'content-adjust', { note: 'Tarde demais' }, { id: demand.id }), error => error.status === 409);

  const photo = run(s, 'content-photo', { name: 'frente.png', data: PNG });
  assert.equal(s.files.find(row => row.id === photo).public, true);
  assert.throws(() => run(s, 'content-photo', { name: 'x.pdf', data: 'data:application/pdf;base64,JVBERi0xLjQ=' }), /JPG, PNG ou WebP/);
  run(s, 'content-photo-remove', {}, { id: photo });
  assert.ok(!s.files.some(row => row.id === photo), 'the photo leaves Arquivos too');
  for (const gone of ['content-card', 'content-move', 'content-priority']) assert.throws(() => run(s, gone, {}, { id: demand.id }), /desconhecid|Unknown/i, gone);
});

test('Números só em Publicado e a revisão da semana sai das demandas', () => {
  const s = studio();
  const best = written(s, 'Erros do fio dental');
  const worst = written(s, 'Escova elétrica');
  const waiting = written(s, 'Ainda em Redação');
  assert.throws(() => run(s, 'content-results', { likes: 10 }, { id: waiting.id }), error => error.status === 409 && /depois que o post for publicado/.test(error.message));

  publish(s, best);
  publish(s, worst);
  assert.throws(() => run(s, 'content-results', {}, { id: best.id }), /curtidas ou os comentários/);
  run(s, 'content-results', { likes: 100, comments: 20 }, { id: best.code });
  run(s, 'content-results', { likes: 30, comments: 1 }, { id: worst.id });
  assert.deepEqual([best.content.results.likes, best.content.results.comments], [100, 20]);

  const week = weeklyReview({ cards: contentRows(s), radars: s.contentRadars, lessons: [] });
  assert.equal(week.posted, 2);
  assert.equal(week.best.number, best.code);
  assert.equal(week.worst.number, worst.code);
  assert.deepEqual(provenHooks(contentRows(s)).map(row => row.hook), ['Erros do fio dental: o erro', 'Escova elétrica: o erro']);

  assert.throws(() => run(s, 'content-review', { decisions: [] }), /decisão/);
  run(s, 'content-review', { decisions: 'Mais carrossel de erro comum\nTestar postar às 19h', notes: 'Semana boa' });
  const [review] = s.contentStudio.reviews;
  assert.equal(review.decisions.length, 2);
  assert.equal(review.summary.posted, 2);
  assert.equal(review.summary.best, best.code);
});

test('Resumo para o chat', () => {
  const s = studio();
  written(s, 'Carvão ativado');
  run(s, 'content-idea', { title: 'Só a ideia' });
  const summary = contentSummary(s);
  assert.deepEqual(summary.steps.filter(step => step.count).map(step => [step.name, step.count]), [['Pauta', 1], ['Redação', 1]]);
  assert.deepEqual(summary.waiting, [{ code: 'D-0001', title: 'Carvão ativado' }]);
  assert.deepEqual(summary.automations.research, { exists: false, active: false });
  assert.equal(summary.profileReady, true);
  assert.equal(summary.lastResearch, null);
  s.brandBoards[0].voice.audience = '';
  assert.equal(contentSummary(s).profileReady, false);
  assert.throws(() => run(s, 'content-run', { step: 'research' }), /preencha quem é a marca e o público em Marketing → Marca/);
});
