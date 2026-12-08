import test from 'node:test';
import assert from 'node:assert/strict';
import { accountToolset } from '../account-ask-tools.mjs';
import { blankAgency } from '../agency-model.mjs';
import { artDocument, checkArt } from '../content-art.mjs';
import { clockAt, flowDrafts, lateAt } from '../content-model.mjs';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';

// O que faltava do kit graao_social_media: a pesquisa que avisa quando rodou atrasada e quais fontes falharam, a
// conferência "zero erro" antes de Pronto para postar, o teste de estilo ao lado das referências e os horários do kit.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Ana', ...extra });
const profile = { about: 'Clínica de bairro', audience: 'Adultos da região', handle: 'sorriso' };
// 12:30 em São Paulo.
const NOON = Date.parse('2026-12-08T15:30:00Z');
const topic = title => ({ title, what: 'aconteceu', why: 'importa', signals: 's', sources: [{ title: 'Fonte', url: 'https://exemplo.test/a', date: '08/12/2026' }],
  score: { novelty: 25, signal: 30, audience: 25, conversation: 10 }, angle: 'a', formula: 'f', hook: 'h', format: 'carrossel', word: '', care: 'nenhum' });
const short = [{ title: 'O carvão não clareia', text: 'Ele gasta o esmalte.' }, { title: 'Por quê', text: 'É abrasivo.' }, { title: 'Quer o guia?', text: 'Comenta GUIA' }];

function approvedCard(s, slides = short) {
  const id = run(s, 'content-idea', { title: 'Carvão ativado' });
  run(s, 'content-card', { slides }, { id });
  run(s, 'content-move', { to: 'review' }, { id });
  run(s, 'content-move', { to: 'approved' }, { id });
  return s.contentCards.find(row => row.id === id);
}

test('Late research: more than 3 hours after the time of the automation, with the hour, like the kit', () => {
  assert.equal(clockAt('America/Sao_Paulo', NOON), '12:30');
  assert.equal(lateAt('America/Sao_Paulo', '07:00', NOON), '12:30');
  assert.equal(lateAt('America/Sao_Paulo', '10:00', NOON), '', 'two and a half hours is not late');
  assert.equal(lateAt('America/Sao_Paulo', '', NOON), '', 'asked on the screen is never late');
});

test('Research keeps the late hour and the sources report; the copy marks the demands written late', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOON });
  const s = blank('Clínica');
  s.profile.timezone = 'America/Sao_Paulo';
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
    voice: { summary: profile.about, audience: profile.audience, traits: [], use: [], avoid: [], example: '' } }];
  run(s, 'content-settings', { profile });
  run(s, 'content-apply', { action: 'research', scheduled: '07:00', origin: 'automação', maxIdeas: 0, radar: { topics: [topic('Carvão ativado')], skipped: [], notes: '',
    sources_report: { read: 4, total: 6, failed: [{ source: 'reddit.com/r/odontologia', reason: 'não abriu duas vezes' }, { source: '', reason: 'sem nome' }] } } });
  const radar = s.contentRadars.at(-1);
  assert.equal(radar.late, '12:30');
  assert.equal(radar.sourcesRead, 4);
  assert.equal(radar.sourcesTotal, 6);
  assert.deepEqual(radar.failed, [{ source: 'reddit.com/r/odontologia', reason: 'não abriu duas vezes' }]);
  assert.match(s.contentStudio.runs.research.message, /rodou atrasada, às 12:30 · 1 fonte\(s\) falharam/);

  const post = { candidate: `radar:${radar.id}#0`, title: 'Carvão ativado', format: 'carrossel', goal: 'alcance', hook: 'Carvão', caption: 'Legenda', slides: short };
  run(s, 'content-apply', { action: 'write', auto: true, posts: [post], config: {} });
  const demand = s.demands.at(-1);
  assert.equal(demand.content.late, '12:30', 'a copy after a late research is late too');
  assert.match(demand.history.map(item => item.note).join('\n'), /escrito pela copy do dia, atrasado, às 12:30/);
  const asked = run(s, 'content-idea', { title: 'Pedido na tela' });
  run(s, 'content-apply', { action: 'write', posts: [{ ...post, candidate: `demand:${asked}`, title: 'Pedido na tela' }], config: {} });
  assert.equal(s.demands.find(row => row.id === asked).content.late, '', 'asked on the screen is never late');
});

test('The art check: a clean carousel passes; overflow, tiny text, missing image and low contrast fail', () => {
  const card = { number: 1, title: 'T', format: 'carrossel', word: 'GUIA', slides: short };
  const clean = artDocument(card, { handle: 'sorriso', extras: ['bar', 'counter', 'swipe', 'pill'], board: { colors: [{ role: 'accent', hex: '#FF6B1A' }] } });
  assert.deepEqual(checkArt(clean.document), { errors: [], warnings: [] }, 'the button text is dark on orange, so it reads');

  // O que o graao monta passa na própria conferência, em qualquer cor de marca (cinza médio e laranja incluídos).
  for (const background of ['#101014', '#FFFFFF', '#777777', '#FF6B1A', '#1E3A8A', '#F5E6D3']) for (const accent of ['#FF6B1A', '#1FE5F0', '#999999']) for (const format of ['carrossel', 'post-unico', 'reels']) {
    const board = { colors: [{ role: 'background', hex: background }, { role: 'accent', hex: accent }] };
    assert.deepEqual(checkArt(artDocument({ ...card, format }, { handle: 'sorriso', board, extras: ['bar', 'counter', 'swipe', 'pill'] }).document).errors, [], `${background} ${accent} ${format}`);
  }

  const long = artDocument({ ...card, slides: [{ title: 'palavra '.repeat(60), text: 'apoio '.repeat(150) }] }).document;
  assert.deepEqual(checkArt(long).errors.map(row => row.code), ['texto-saindo-do-slide']);

  const doc = structuredClone(clean.document);
  const texts = Object.values(doc.nodes).filter(node => node.type === 'TEXT');
  texts[0].fontSize = 20;
  texts[1].fills[0].color = '#16161A';
  const codes = checkArt(doc).errors.map(row => row.code);
  assert.ok(codes.includes('texto-pequeno') && codes.includes('contraste-baixo'), codes.join());
  const nearEdge = structuredClone(clean.document);
  Object.values(nearEdge.nodes).find(node => node.name === 'Título').x = 1080 + 10;
  assert.ok(checkArt(nearEdge).errors.some(row => row.code === 'texto-colado-na-borda' && row.slide === 2));
  const covered = structuredClone(clean.document);
  const [title, body] = ['Título da capa', 'Apoio da capa'].map(name => Object.values(covered.nodes).find(node => node.name === name));
  body.y = title.y;
  assert.ok(checkArt(covered).errors.some(row => row.code === 'texto-coberto'));

  const photo = artDocument(card, { images: [{ slide: 0, src: '/m/demo/foto1' }] }).document;
  assert.deepEqual(checkArt(photo, { files: [] }).errors.map(row => row.code), ['imagem-nao-encontrada']);
  assert.deepEqual(checkArt(photo, { files: ['foto1'] }).errors, []);
});

test('An art with errors waits in Aprovado; fixed in the Prancheta, "Conferir de novo" sends it to Pronto para postar', () => {
  const s = blank('Clínica');
  run(s, 'content-settings', { profile });
  const card = approvedCard(s);
  // A imagem da capa saiu de Arquivos antes de a arte ficar pronta.
  const out = run(s, 'content-apply', { action: 'art', cardId: card.id, images: [{ slide: 0, src: '/m/demo/sumiu' }] });
  assert.equal(out.errors, 1);
  assert.equal(card.column, 'approved', 'not ready with an error');
  assert.equal(card.artCheck.errors[0].code, 'imagem-nao-encontrada');
  assert.match(card.history.map(item => item.text).join('\n'), /conferência da arte: 1 erro/);
  assert.throws(() => run(s, 'content-move', { to: 'ready' }, { id: card.id }), /conferência da arte achou 1 erro/);

  // Na Prancheta, a pessoa troca a foto por uma que existe em Arquivos.
  const photo = run(s, 'content-photo', { name: 'nova.png', data: PNG });
  s.pranchetaFiles.find(row => row.id === card.pranchetaId).document.images['foto-1'] = `/m/demo/${photo}`;
  const checked = run(s, 'content-check', {}, { id: card.id });
  assert.deepEqual(checked, { errors: 0, warnings: 0, column: 'ready' });
  assert.equal(card.column, 'ready');
  assert.throws(() => run(s, 'content-check', {}, { id: run(s, 'content-idea', { title: 'Sem arte' }) }), /ainda não tem arte/);
});

test('Style test: cover and slides in the saved style next to the brand references, confirmed by the person', () => {
  const s = blank('Clínica');
  run(s, 'content-settings', { profile, art: { style: 'Foto editorial, tons quentes' } });
  const refs = [1, 2].map(n => run(s, 'content-photo', { name: `ref${n}.png`, data: PNG, kind: 'reference' }));
  assert.deepEqual(s.contentStudio.art.references, refs);
  assert.deepEqual(s.contentStudio.art.photos, [], 'references are not cover photos');
  run(s, 'content-photo', { name: 'ref3.png', data: PNG, kind: 'reference' });
  assert.throws(() => run(s, 'content-photo', { name: 'ref4.png', data: PNG, kind: 'reference' }), /até 3 referências/);

  const fileId = run(s, 'content-style-test');
  const { document } = s.pranchetaFiles.find(row => row.id === fileId);
  assert.deepEqual(document.pages[0].children, ['conteudo-1', 'referencias']);
  assert.equal(document.nodes.referencias.children.length, 3);
  assert.equal(document.images['referencia-1'], `/m/demo/${refs[0]}`);
  assert.equal(document.nodes['referencias-2'].x, 1080, 'children are placed inside the references frame');
  assert.equal(s.contentStudio.art.styleTest.fileId, fileId);

  run(s, 'content-style-confirm');
  assert.ok(s.contentStudio.art.styleTest.confirmed);
  run(s, 'content-settings', { art: { style: 'Foto editorial, tons quentes' } });
  assert.ok(s.contentStudio.art.styleTest.confirmed, 'saving the same style keeps it');
  run(s, 'content-settings', { art: { style: 'Ilustração chapada' } });
  assert.equal(s.contentStudio.art.styleTest.confirmed, '', 'a new style needs a new test');

  run(s, 'content-photo-remove', {}, { id: refs[0] });
  assert.ok(!s.contentStudio.art.references.includes(refs[0]));
  assert.ok(!s.files.some(row => row.id === refs[0]));
  assert.throws(() => run(blank('Nova'), 'content-style-confirm'), /Monte o teste/);
});

test('Kit times: the copy can run at a fixed time after the research; saving again keeps it', () => {
  assert.deepEqual(flowDrafts({ time: '09:00', writeTime: '09:30' }).write.triggers, [{ type: 'daily_schedule', config: { frequency: 'daily', time: '09:30' } }]);
  assert.equal(flowDrafts().write.triggers[0].type, 'content_radar_ready');
  const s = blank('Clínica');
  run(s, 'content-settings', { profile });
  const write = () => s.workflows.find(row => row.contentFlow === 'write').triggers[0];
  run(s, 'content-setup', { time: '09:00', writeTime: '09:30', weekdays: true });
  assert.equal(write().type, 'daily_schedule');
  assert.equal(write().config.frequency, 'weekdays');
  assert.equal(write().config.time, '09:30');
  run(s, 'content-setup', { time: '09:00', weekdays: true });
  assert.equal(write().config.time, '09:30', 'without saying, the copy time stays');
  assert.throws(() => run(s, 'content-setup', { time: '10:00', writeTime: '09:30' }), /depois da pesquisa \(10:00\)/);
  run(s, 'content-setup', { time: '09:00', writeTime: '' });
  assert.equal(write().type, 'content_radar_ready', 'empty goes back to right after the research');
  assert.equal(s.workflows.filter(row => row.contentFlow === 'write').length, 1);
});

test('Chat: research warnings, check the art again, the style test and the copy time, each confirmed', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOON });
  const agency = blankAgency();
  agency.accounts = { w1: { name: 'Clínica', status: 'Active', handle: 'clinica' } };
  const state = blank('Clínica');
  state.profile.timezone = 'America/Sao_Paulo';
  const runCommand = async command => ({ id: execute(state, { ...command, actor: 'Ana' }), state });
  const tools = accountToolset({ who: { modules: null, production: false, act: true, name: 'Ana' }, agency, workspace: 'w1', loadView: async () => state, runCommand });
  const propose = async (name, args) => { const out = await tools.run(name, args, []); assert.equal(out.result.ok, true, JSON.stringify(out.result)); return out.proposal; };
  execute(state, { type: 'content-settings', data: { profile }, actor: 'Ana' });

  execute(state, { type: 'content-apply', data: { action: 'research', scheduled: '07:00', maxIdeas: 0, radar: { topics: [topic('Carvão')], skipped: [], notes: '',
    sources_report: { read: 2, total: 3, failed: [{ source: 'youtube.com/@canal', reason: 'sem vídeo novo' }] } } }, actor: 'Ana' });
  const research = (await tools.run('get_content_research', {}, [])).result;
  assert.equal(research.rodouAtrasada, 'às 12:30');
  assert.equal(research.fontesLidas, '2 de 3');
  assert.equal(research.fontesQueFalharam.length, 1);

  const card = approvedCard(state);
  execute(state, { type: 'content-apply', data: { action: 'art', cardId: card.id, images: [{ slide: 0, src: '/m/w1/sumiu' }] }, actor: 'Ana' });
  assert.deepEqual((await tools.run('get_content_card', { cardId: String(card.number) }, [])).result.card.artCheck.errors, ['A imagem de "Foto da capa" não foi achada. Troque a imagem na Prancheta.']);
  const check = await propose('check_content_art', { cardId: String(card.number) });
  assert.equal(check.line, `Conferir de novo a arte do card #${card.number} "Carvão ativado"`);
  const [checked] = await tools.execute([check]);
  assert.equal(checked.ok, true);
  assert.equal(card.column, 'approved', 'still one error');

  const style = await propose('test_content_style', {});
  assert.equal(style.line, 'Montar o teste de estilo do conteúdo automático na Prancheta, sem referências da marca (mande pela tela para comparar)');
  await tools.execute([style]);
  assert.ok(state.contentStudio.art.styleTest.fileId);

  const setup = await propose('setup_content_automation', { time: '09:00', writeTime: '09:30' });
  assert.match(setup.line, /pesquisa às 09:00 todo dia, copy às 09:30 e arte/);
  assert.equal((await tools.run('setup_content_automation', { writeTime: '9h30' }, [])).result.ok, false);
});
