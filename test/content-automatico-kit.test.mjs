import test from 'node:test';
import assert from 'node:assert/strict';
import { accountToolset } from '../account-ask-tools.mjs';
import { blankAgency } from '../agency-model.mjs';
import { artRequest, flowDrafts, writeRequest } from '../content-model.mjs';
import { blank, execute } from '../model.mjs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { engagement, interviewLeft, interviewQuestions, provenHooks, weeklyReview } from '../ui/content-data.js';

// O que o kit graao_social_media faz além das três etapas: a entrevista do perfil, a lição "só este post ou para
// sempre", a foto real da pessoa na capa e a revisão da semana com os números dos posts.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Ana', ...extra });
const profile = { about: 'Clínica de bairro', audience: 'Adultos da região', handle: 'sorriso' };
const DAY = 864e5;

function postedCard(s, title, { likes, comments, hook = title, daysAgo = 1 } = {}) {
  const id = run(s, 'content-idea', { title, hook });
  const card = s.contentCards.find(row => row.id === id);
  run(s, 'content-card', { slides: [{ title, text: 'Texto' }] }, { id });
  run(s, 'content-move', { to: 'approved' }, { id });
  run(s, 'content-move', { to: 'posted', postedAt: new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10) }, { id });
  if (likes !== undefined) run(s, 'content-results', { likes, comments }, { id });
  return card;
}

test('Interview: 13 questions with examples, answers and skips are kept, and the AI gets the new answers', () => {
  const s = blank('Clínica');
  assert.equal(interviewQuestions.length, 13);
  assert.ok(interviewQuestions.every(item => item.question && item.example && item.field));
  assert.equal(interviewLeft(s.contentStudio.profile).length, 13);
  run(s, 'content-settings', { profile: { ...profile, aim: 'Que marquem avaliação', person: 'nos', vocative: 'pessoal', admired: '@fulana: explica fácil\n@ciclano: capas lindas',
    bestPost: 'O carrossel dos 5 erros', interview: { skipped: ['offer', 'inventado'], done: false } } });
  const studio = s.contentStudio.profile;
  assert.equal(studio.person, 'nos');
  assert.deepEqual(studio.admired, ['@fulana: explica fácil', '@ciclano: capas lindas']);
  assert.deepEqual(studio.interview.skipped, ['offer'], 'only real questions can be skipped');
  const left = interviewLeft(studio).map(item => item.field);
  assert.ok(!left.includes('offer') && !left.includes('person') && !left.includes('aim') && left.includes('tone'));
  run(s, 'content-settings', { profile: { ...profile, person: 'eles' } });
  assert.equal(s.contentStudio.profile.person, '', 'unknown values are cleared, not saved');
});

test('Lessons keep the card they came from; the card can choose the cover photo', () => {
  const s = blank('Clínica');
  run(s, 'content-settings', { profile });
  run(s, 'content-lesson', { rule: 'Nunca citar preço de concorrente', said: 'não fala do preço dos outros', card: '#4' });
  assert.equal(s.contentStudio.profile.lessons[0].card, 4);

  run(s, 'content-settings', { art: { person: 'sometimes' } });
  const photo = run(s, 'content-photo', { name: 'frente.png', data: PNG });
  assert.equal(s.files.find(row => row.id === photo).public, true);
  assert.deepEqual(s.contentStudio.art.photos, [photo]);
  assert.throws(() => run(s, 'content-photo', { name: 'x.pdf', data: 'data:application/pdf;base64,JVBERi0xLjQ=' }), /JPG, PNG ou WebP/);

  const id = run(s, 'content-idea', { title: 'Ideia' });
  const card = s.contentCards.find(row => row.id === id);
  Object.assign(card, { column: 'approved', slides: [{ title: 'Capa', text: 'Apoio' }, { title: 'Dois', text: 'Texto' }] });
  assert.equal(artRequest(s, id).request.personPhoto, '', '"às vezes": only when the card asks');
  run(s, 'content-card', { personCover: true }, { id });
  assert.equal(artRequest(s, id).request.personPhoto, photo);
  run(s, 'content-settings', { art: { person: 'yes' } });
  run(s, 'content-card', { personCover: null }, { id });
  assert.equal(artRequest(s, id).request.personPhoto, photo, '"sim": every cover');
  run(s, 'content-card', { personCover: false }, { id });
  assert.equal(artRequest(s, id).request.personPhoto, '');

  for (let i = 0; i < 4; i++) run(s, 'content-photo', { name: `f${i}.png`, data: PNG });
  assert.throws(() => run(s, 'content-photo', { name: 'demais.png', data: PNG }), /até 5 fotos/);
  run(s, 'content-photo-remove', {}, { id: photo });
  assert.ok(!s.contentStudio.art.photos.includes(photo));
  assert.ok(!s.files.some(row => row.id === photo), 'the photo leaves Arquivos too');
});

test('Results and the weekly review: engagement, best and worst, stuck cards and the decisions', () => {
  const s = blank('Clínica');
  run(s, 'content-settings', { profile });
  const notPosted = run(s, 'content-idea', { title: 'Sem post' });
  assert.throws(() => run(s, 'content-results', { likes: 10 }, { id: notPosted }), /postado/);

  const best = postedCard(s, 'Erros do fio dental', { likes: 100, comments: 20, hook: 'O erro 3 é o seu' });
  const worst = postedCard(s, 'Escova elétrica', { likes: 30, comments: 1 });
  postedCard(s, 'Sem números');
  postedCard(s, 'Antigo', { likes: 500, comments: 50, daysAgo: 20 });
  assert.throws(() => run(s, 'content-results', {}, { id: worst.id }), /curtidas ou os comentários/);
  assert.equal(engagement(best), 160);

  const stuck = s.contentCards.find(row => row.id === notPosted);
  Object.assign(stuck, { column: 'review', movedAt: new Date(Date.now() - 5 * DAY).toISOString() });
  const week = weeklyReview({ cards: s.contentCards, radars: [], lessons: [] });
  assert.equal(week.posted, 3);
  assert.equal(week.best.number, best.number);
  assert.equal(week.worst.number, worst.number);
  assert.equal(week.average, Math.round((160 + 33) / 2));
  assert.equal(week.reference, 160, 'median of every post with numbers');
  assert.deepEqual(week.missingResults.map(row => row.title), ['Sem números']);
  assert.deepEqual(week.waitingApproval.map(row => row.number), [stuck.number]);

  assert.deepEqual(provenHooks(s.contentCards).map(row => row.hook), ['Antigo', 'O erro 3 é o seu', 'Escova elétrica']);
  assert.equal(writeRequest(s).problem, 'sem pautas: rode a pesquisa do dia ou anote ideias no quadro');
  run(s, 'content-idea', { title: 'Nova pauta' });
  assert.equal(writeRequest(s).request.profile.provenHooks[1].hook, 'O erro 3 é o seu', 'the copy sees what worked');

  assert.throws(() => run(s, 'content-review', { decisions: [] }), /decisão/);
  run(s, 'content-review', { decisions: 'Mais carrossel de erro comum\nTestar postar às 19h\nUma\nQuatro', notes: 'Semana boa' });
  const [review] = s.contentStudio.reviews;
  assert.equal(review.decisions.length, 3);
  assert.deepEqual(review.summary, { posted: 3, average: 97, reference: 160, best: best.number, worst: worst.number });
});

test('The weekly reminder is optional and keeps its state', () => {
  const s = blank('Clínica');
  run(s, 'content-settings', { profile });
  assert.deepEqual(flowDrafts().review.triggers[0].config, { frequency: 'weekly', weekday: '0', time: '18:00' });
  run(s, 'content-setup', {});
  assert.ok(!s.workflows.some(row => row.contentFlow === 'review'), 'not created unless asked');
  run(s, 'content-setup', { review: true });
  const reminder = () => s.workflows.find(row => row.contentFlow === 'review');
  assert.equal(reminder().active, true);
  assert.equal(reminder().steps[0].type, 'internal_notification');
  run(s, 'content-setup', {});
  assert.equal(reminder().active, true, 'saving again without saying keeps it on');
  run(s, 'content-setup', { review: false });
  assert.equal(reminder().active, false);
  run(s, 'content-setup', {});
  assert.equal(reminder().active, false, 'and off stays off');
  assert.equal(s.workflows.filter(row => row.contentFlow === 'review').length, 1);
});

test('Chat: interview questions, lesson for good, numbers and the weekly review, each confirmed', async () => {
  const agency = blankAgency();
  agency.accounts = { w1: { name: 'Clínica', status: 'Active', handle: 'clinica' } };
  const state = blank('Clínica');
  const runCommand = async command => ({ id: execute(state, { ...command, actor: 'Ana' }), state });
  const tools = accountToolset({ who: { modules: null, production: false, act: true, name: 'Ana' }, agency, workspace: 'w1', loadView: async () => state, runCommand });
  const propose = async (name, args) => { const out = await tools.run(name, args, []); assert.equal(out.result.ok, true, JSON.stringify(out.result)); return out.proposal; };

  const { interview } = (await tools.run('get_content_studio', {}, [])).result;
  assert.equal(interview.left.length, 13);
  assert.equal(interview.left[0].example, '@studiobela');

  const saved = await propose('save_content_settings', { ...profile, aim: 'Avaliações', person: 'eu', skipQuestions: ['offer'], artPerson: 'yes' });
  assert.match(saved.line, /objetivo do perfil, "eu" ou "nós", aparece nas capas: sim, nas capas, perguntas puladas: 1/);
  const lesson = await propose('add_content_lesson', { rule: 'Nunca citar preço de concorrente', said: 'não fala do preço dos outros', card: '2' });
  assert.equal(lesson.line, 'Guardar para sempre a lição do conteúdo automático: "Nunca citar preço de concorrente"');
  const results = await tools.execute([saved, lesson]);
  assert.deepEqual(results.map(row => row.ok), [true, true]);
  assert.equal(state.contentStudio.art.person, 'yes');
  assert.deepEqual(state.contentStudio.profile.interview.skipped, ['offer']);

  const card = postedCard(state, 'Erros do fio dental');
  assert.equal((await tools.run('set_content_results', { cardId: String(card.number) }, [])).result.ok, false, 'needs likes or comments');
  const numbers = await propose('set_content_results', { cardId: String(card.number), likes: 80, comments: 12 });
  assert.equal(numbers.line, `Anotar os números do card #${card.number} "Erros do fio dental": 80 curtidas, 12 comentários`);
  await tools.execute([numbers]);
  assert.equal(engagement(card), 116);

  const reviewOut = await tools.run('get_content_review', {}, []);
  assert.equal(reviewOut.result.ok, true);
  const decided = await propose('save_content_review', { decisions: ['Mais carrossel de erro comum'] });
  assert.equal(decided.line, 'Gravar a revisão da semana do conteúdo automático: "Mais carrossel de erro comum"');
  await tools.execute([decided]);
  assert.equal(state.contentStudio.reviews.length, 1);
});

test('Server: a cover with the person photo goes without AI; the other slides still get images', async t => {
  const seen = [];
  const contentStudio = { artPlan: async (connection, request) => { seen.push(request.slides); return { prompts: request.slides.map(slide => ({ slide, prompt: 'Desk' })) }; } };
  const mediaAI = { image: async () => `data:image/webp;base64,${Buffer.from('fake').toString('base64')}` };
  const { server, host } = makeServer({ store: createSqliteStore(':memory:'), auth: null, allowLocalAccess: true, port: 0, socialScheduler: false, agentModel: 'm', contentStudio, mediaAI });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => (await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) })).json();
  const act = body => call('/api/action?workspace=demo', body);
  const state = async () => (await call('/api/state?workspace=demo')).state;

  await act({ type: 'content-settings', data: { profile, art: { images: 'all', person: 'yes' } } });
  const photo = (await act({ type: 'content-photo', data: { name: 'frente.png', data: PNG } })).id;
  const id = (await act({ type: 'content-idea', data: { title: 'Ideia' } })).id;
  await act({ type: 'content-card', id, data: { slides: [{ title: 'Capa', text: 'a' }, { title: 'Meio', text: 'b' }, { title: 'Fim', text: 'c' }] } });
  await act({ type: 'content-move', id, data: { to: 'approved' } });
  await act({ type: 'content-run', id, data: { step: 'art', cardId: id } });
  let s;
  for (let i = 0; i < 150; i++) { s = await state(); if (s.contentCards.find(row => row.id === id).column === 'ready') break; await new Promise(resolve => setTimeout(resolve, 20)); }
  const card = s.contentCards.find(row => row.id === id);
  assert.equal(card.column, 'ready');
  assert.deepEqual(seen, [[1]], 'the cover is not sent to the AI');
  const doc = s.pranchetaFiles.find(row => row.id === card.pranchetaId).document;
  assert.equal(doc.images['foto-1'], `/m/demo/${photo}`);
  assert.ok(doc.images['foto-2']?.startsWith('/m/demo/'));
});
