import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { requireWorkspaceCommand, workspaceView } from '../authorization.mjs';
import { artDocument, slidesWithImages } from '../content-art.mjs';
import { artRequest, contentSummary, flowDrafts, researchRequest, writeRequest } from '../content-model.mjs';
import { voiceIssues } from '../ui/content-data.js';
import { actionSpec, triggerSpec } from '../ui/workflow-data.js';

const key = { session: 'user-1', user: 'u1', agency: 'agency' };
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Ana', ...extra });
const profile = { about: 'Agência que ensina marketing digital para freelancers', audience: 'Freelancers de design e social media', handle: 'agencia',
  cta: 'Me chama no direct', avoid: ['vire a chave'], freebies: [{ word: 'guia', material: 'Guia de prospecção em PDF' }], postsPerDay: 2 };
const topic = (title, heat, extra = {}) => ({ title, what: `${title} aconteceu ontem`, why: 'Mexe com o bolso do público', signals: '3 veículos',
  sources: [{ title: 'Veículo', url: `https://news.example.com/${encodeURIComponent(title)}`, date: '06/12/2026' }],
  score: { novelty: 25, signal: Math.min(30, heat - 60), audience: 25, conversation: 10 }, angle: 'Contar como relato', formula: 'relato', hook: `${title} mudou tudo`,
  format: 'carrossel', word: 'GUIA', care: 'nenhum', ...extra });
const post = (candidate, title) => ({ candidate, title, format: 'carrossel', goal: 'comentario', thesis: 'Este post mostra que dá para começar hoje', hook: `${title}: o que muda`,
  hooks: ['Opção 2', 'Opção 3'], word: 'GUIA', caption: `${title}\nComenta GUIA que eu te mando.`,
  slides: [{ title: `${title}: o que muda`, text: 'Capa', art: 'Mesa com notebook' }, { title: 'Contexto', text: 'Você que faz freela precisa saber disso.', art: '' },
    { title: 'Ponto 1', text: 'Segundo o veículo, 3 em cada 10 já usam.', art: '' }, { title: 'Comenta GUIA', text: 'Eu te mando o guia.', art: '' }],
  sources: [{ title: 'Veículo', url: 'https://news.example.com/x', date: '06/12/2026' }] });

test('Content profile, ideas and the board rules: nothing approved without text, discard asks why, nothing is deleted', () => {
  const s = blank('Agência');
  assert.equal(s.contentCards.length, 0);
  assert.throws(() => run(s, 'content-run', { step: 'research' }), /perfil de conteúdo/);
  run(s, 'content-settings', { profile, sources: { terms: 'freela, marketing digital\nprospecção', sites: ['https://site.example.com'] }, art: { images: 'all', quality: 'low' }, aiKey: key });
  assert.deepEqual(s.contentStudio.sources.terms, ['freela, marketing digital', 'prospecção']);
  assert.equal(s.contentStudio.art.images, 'all');
  assert.deepEqual(s.contentStudio.aiKey, key);
  assert.throws(() => run(s, 'content-settings', { profile: { postsPerDay: 9 } }), /1 a 5/);

  const id = run(s, 'content-idea', { title: 'Como cobrar o primeiro cliente', priority: true });
  const card = s.contentCards.find(row => row.id === id);
  assert.equal(card.number, 1);
  assert.equal(card.column, 'ideas');
  assert.throws(() => run(s, 'content-move', { number: 1, to: 'approved' }), /com texto/);
  run(s, 'content-card', { number: '#1', slides: [{ title: 'Capa', text: 'Bora — começar' }], caption: 'Vire a chave hoje', word: 'comenta guia' });
  assert.equal(card.word, 'GUIA');
  assert.equal(card.material, 'Guia de prospecção em PDF');
  assert.ok(card.checks.some(item => /travessão/.test(item)) && card.checks.some(item => /vire a chave/.test(item)), card.checks.join(' | '));
  run(s, 'content-move', { number: 1, to: 'approved' });
  assert.equal(card.column, 'approved');
  assert.throws(() => run(s, 'content-move', { number: 1, to: 'archived' }), /motivo/);
  run(s, 'content-move', { number: 1, to: 'archived', note: 'assunto velho' });
  assert.equal(card.column, 'archived');
  assert.equal(s.contentCards.length, 1, 'discarding archives, never deletes');
  run(s, 'content-move', { number: 1, to: 'restore' });
  assert.equal(card.column, 'approved');
  assert.match(card.history.map(row => row.text).join('\n'), /descartado por Ana: assunto velho/);

  run(s, 'content-lesson', { said: 'não gosto de bora', rule: 'Nunca use "bora".' });
  run(s, 'content-lesson', { rule: 'Nunca use "bora".' });
  assert.equal(s.contentStudio.profile.lessons.length, 1, 'the same rule is kept once');
});

test('Asked runs go to the queue with the key of who asked; the three flows are created once and updated after', () => {
  const s = blank('Agência');
  run(s, 'content-settings', { profile });
  run(s, 'content-run', { step: 'research', topics: 5, aiKey: key });
  const item = s.workflowOutbox.at(-1);
  assert.equal(item.kind, 'content');
  assert.equal(item.action, 'research');
  assert.deepEqual(item.aiKey, key);
  assert.equal(s.contentStudio.runs.research.status, 'running');

  const ids = run(s, 'content-setup', { time: '06:30', aiKey: key });
  assert.equal(s.workflows.length, 3);
  const research = s.workflows.find(row => row.contentFlow === 'research');
  assert.equal(research.active, true);
  assert.equal(research.triggers[0].type, 'daily_schedule');
  assert.equal(research.triggers[0].config.time, '06:30');
  assert.deepEqual(research.aiKey, key);
  assert.equal(s.workflows.find(row => row.contentFlow === 'art').triggers[0].config.to, 'approved');
  const again = run(s, 'content-setup', { time: '08:00', active: false });
  assert.equal(s.workflows.length, 3, 'turning on again does not duplicate');
  assert.deepEqual(again, ids);
  assert.equal(s.workflows.find(row => row.contentFlow === 'research').triggers[0].config.time, '08:00');
  assert.deepEqual(s.workflows.find(row => row.contentFlow === 'research').aiKey, key, 'the earlier key stays');
  assert.equal(contentSummary(s).flows.research, false);
});

test('Research result: radar sorted by heat, hot topics become ideas once, and the write flow starts', () => {
  const s = blank('Agência');
  run(s, 'content-settings', { profile });
  run(s, 'content-setup', { aiKey: key });
  const out = run(s, 'content-apply', { action: 'research', radar: { topics: [topic('Morno', 62), topic('Quente', 85), topic('Sem fonte', 90, { sources: [] }), topic('Morno', 62)], skipped: [{ title: 'Fofoca', reason: 'ataca pessoa' }], notes: '' } });
  assert.equal(out.topics, 3);
  assert.deepEqual(s.contentRadars[0].topics.map(row => row.title), ['Quente', 'Morno', 'Morno']);
  assert.equal(s.contentRadars[0].topics[0].heat, 85);
  assert.deepEqual(out.ideas, [1], 'only topics at 70 or more become ideas');
  assert.equal(s.contentCards[0].origin.startsWith('pesquisa de'), true);
  const write = s.runs.find(row => row.name === 'Conteúdo · Copy do dia');
  assert.ok(write, 'the write flow started from "Pesquisa do dia pronta"');
  assert.equal(write.status, 'Waiting');
  const queued = s.workflowOutbox.find(row => row.kind === 'ai' && row.action === 'content_write');
  assert.equal(queued.request.count, 2);
  assert.equal(queued.request.candidates[0].id, `card:${s.contentCards[0].id}`, 'the idea comes first');
  assert.ok(queued.request.candidates.some(row => row.title === 'Morno'));

  // A second research of the same day does not create the same idea again.
  const second = run(s, 'content-apply', { action: 'research', radar: { topics: [topic('Quente', 88)], skipped: [], notes: '' } });
  assert.deepEqual(second.ideas, []);
});

test('A meta do dia conta os posts pelo dia no fuso da subconta, não pelo dia em UTC', () => {
  const s = blank('Agência');
  run(s, 'content-settings', { profile });
  run(s, 'content-setup', { aiKey: key });
  // 22h e 23h de 9/12 em São Paulo já são 10/12 em UTC.
  s.contentCards.push({ id: 'c1', number: 1, title: 'Um', column: 'review', writtenAt: '2026-12-10T01:00:00.000Z' },
    { id: 'c2', number: 2, title: 'Dois', column: 'review', writtenAt: '2026-12-10T02:00:00.000Z' });
  assert.equal(writeRequest(s, {}, Date.parse('2026-12-10T02:30:00Z')).done, 'a meta de 2 post(s) de hoje já foi escrita', '23h30 de 9/12');
  assert.equal(writeRequest(s, {}, Date.parse('2026-12-10T12:00:00Z')).done, undefined, '9h de 10/12: a meta do dia novo está aberta');
});

test('Write and art results: cards wait for approval, approving starts the art flow, the art is an editable carousel', () => {
  const s = blank('Agência');
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [{ role: 'background', hex: '#0B0B0F' }, { role: 'accent', hex: '#FF6B1A' }], fonts: { heading: 'Poppins', body: 'Inter' }, voice: {} }];
  run(s, 'content-settings', { profile, art: { images: 'all' } });
  run(s, 'content-setup', { aiKey: key });
  run(s, 'content-apply', { action: 'research', radar: { topics: [topic('Quente', 85), topic('Outro', 80)], skipped: [], notes: '' } });
  const [idea] = s.contentCards;
  const radarId = s.contentRadars[0].id;
  const written = run(s, 'content-apply', { action: 'write', posts: [post(`card:${idea.id}`, 'Quente'), post(`radar:${radarId}#1`, 'Outro'), { title: 'Sem texto', slides: [] }] });
  assert.equal(written.cards.length, 2);
  assert.equal(idea.column, 'review', 'the idea card moved, no duplicate');
  assert.equal(s.contentCards.filter(row => row.column === 'review').length, 2);
  assert.equal(s.contentCards.find(row => row.title === 'Outro').heat, 80);
  assert.equal(writeRequest(s).done, 'a meta de 2 post(s) de hoje já foi escrita');

  run(s, 'content-move', { number: idea.number, to: 'approved' });
  const art = s.runs.find(row => row.name === 'Conteúdo · Arte');
  assert.equal(art.status, 'Waiting');
  const queued = s.workflowOutbox.find(row => row.kind === 'ai' && row.action === 'content_art');
  assert.equal(queued.cardId, idea.id);
  assert.equal(queued.request.images, 'none', 'automation without the paid-image permission makes no AI image');
  assert.equal(queued.request.blocked, 'all');

  // A imagem existe em Arquivos: imagem que sumiu reprova na conferência da arte.
  s.files.push({ id: 'file-1', name: 'conteudo-1-slide-1.webp', public: true });
  const made = run(s, 'content-apply', { action: 'art', cardId: idea.id, blocked: 'all', images: [{ slide: 0, src: '/m/demo/file-1' }, { slide: 1, src: 'https://evil.example/x.png' }] });
  assert.ok(idea.history.some(row => /permissão para gerar imagem paga/.test(row.text)), 'the card says why there is no image');
  const file = s.pranchetaFiles.find(row => row.id === made.pranchetaId);
  assert.equal(idea.column, 'ready');
  assert.equal(idea.pranchetaId, file.id);
  assert.equal(file.format, 'instagram-carousel');
  const doc = file.document;
  const frame = doc.nodes[doc.pages[0].children[0]];
  assert.equal(frame.isCarousel, true);
  assert.equal(frame.carouselPages, 4);
  assert.equal(frame.width, 1080 * 4);
  assert.deepEqual(Object.values(doc.images), ['/m/demo/file-1'], 'only images served by the account');
  const texts = Object.values(doc.nodes).filter(node => node.type === 'TEXT').map(node => node.text);
  for (const slide of idea.slides) assert.ok(texts.includes(slide.title), `approved text kept: ${slide.title}`);
  const names = Object.values(doc.nodes).map(node => node.name);
  for (const extra of ['Barra de destaque', 'Número do slide', 'Deslize', 'Botão Comenta']) assert.ok(!names.includes(extra), `no ${extra} unless allowed`);
  assert.ok(Object.values(doc.nodes).filter(node => node.type === 'TEXT').every(node => ['Poppins', 'Inter'].includes(node.fontFamily)));
});

test('Art document and image choice for each format', () => {
  const card = { number: 7, title: 'Título', format: 'post-unico', slides: [{ title: 'Uma frase forte', text: 'Apoio' }] };
  const single = artDocument(card, { handle: 'perfil' });
  const frame = single.document.nodes['conteudo-7'];
  assert.equal(frame.isCarousel, undefined);
  assert.equal(frame.height, 1350);
  assert.ok(Object.values(single.document.nodes).some(node => node.text === '@perfil'));
  assert.equal(artDocument({ ...card, format: 'reels' }).height, 1920);
  assert.deepEqual(slidesWithImages({ format: 'carrossel', slides: [1, 2, 3, 4] }, 'all'), [0, 1, 2]);
  assert.deepEqual(slidesWithImages({ format: 'carrossel', slides: [1, 2, 3] }, 'cover'), [0]);
  assert.deepEqual(slidesWithImages({ format: 'carrossel', slides: [1] }, 'none'), []);

  const carousel = { number: 8, title: 'Guia', format: 'carrossel', word: 'GUIA', slides: [{ title: 'Capa', text: 'Apoio' }, { title: 'Meio', text: 'Texto' }, { title: 'Fim', text: 'Salva este post' }] };
  const plainNames = Object.values(artDocument(carousel).document.nodes).map(node => node.name);
  assert.ok(plainNames.includes('Chamada Comenta') && !plainNames.includes('Botão Comenta'), 'without the pill, the call is a text line');
  const dressed = Object.values(artDocument(carousel, { extras: ['bar', 'counter', 'swipe', 'pill'] }).document.nodes).map(node => node.name);
  for (const extra of ['Barra de destaque', 'Número do slide', 'Deslize', 'Botão Comenta']) assert.ok(dressed.includes(extra), extra);
});

test('Paid images: none by default, the automation needs the permission, a request by the person does not', () => {
  const s = blank('Agência');
  run(s, 'content-settings', { profile });
  assert.equal(s.contentStudio.art.images, 'none');
  assert.equal(s.contentStudio.art.paidAuto, false);
  const id = run(s, 'content-idea', { title: 'Ideia' });
  const card = s.contentCards.find(row => row.id === id);
  Object.assign(card, { column: 'approved', slides: [{ title: 'Capa', text: 'Apoio' }] });
  run(s, 'content-settings', { art: { images: 'cover', style: 'Foto editorial em luz natural', cover: 'Close no produto', never: 'logo grande\nfundo branco', extras: ['pill', 'brilho'] } });
  assert.deepEqual(s.contentStudio.art.never, ['logo grande', 'fundo branco']);
  assert.deepEqual(s.contentStudio.art.extras, ['pill']);
  assert.deepEqual(artRequest(s, id, { auto: true }).request, { ...artRequest(s, id, { auto: true }).request, images: 'none', blocked: 'cover' });
  const asked = artRequest(s, id).request;
  assert.equal(asked.images, 'cover', 'the person asked on the screen or in the chat');
  assert.equal(asked.blocked, '');
  assert.deepEqual(asked.visual, { style: 'Foto editorial em luz natural', cover: 'Close no produto', never: ['logo grande', 'fundo branco'] });
  run(s, 'content-settings', { art: { paidAuto: true } });
  assert.equal(artRequest(s, id, { auto: true }).request.images, 'cover');
});

test('Automation catalog, daily trigger without contact and the voice check', () => {
  assert.equal(triggerSpec('daily_schedule').scheduled, true);
  assert.ok(actionSpec('content_research').ai && actionSpec('content_research').fixedVars);
  assert.deepEqual(actionSpec('content_art').fields.map(field => field.key), ['card', 'images', 'quality']);
  const drafts = flowDrafts({ time: '07:00' });
  assert.equal(drafts.write.steps[0].type, 'content_write');

  const s = blank('Agência');
  run(s, 'content-settings', { profile });
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Pesquisa útil', active: true, aiKey: key, triggers: [{ type: 'daily_schedule', config: { frequency: 'weekdays', time: '07:00' } }],
    steps: [{ type: 'content_research', config: {} }] } });
  const saturday = Date.parse('2026-12-05T12:00:00Z'), monday = Date.parse('2026-12-07T09:59:00Z');
  execute(s, { type: 'workflow-tick', data: { at: new Date(saturday).toISOString() } });
  assert.equal(s.runs.length, 0, 'weekdays only');
  execute(s, { type: 'workflow-tick', data: { at: new Date(Date.parse('2026-12-07T09:00:00Z')).toISOString() } });
  assert.equal(s.runs.length, 0, '06:00 in São Paulo is before 07:00');
  execute(s, { type: 'workflow-tick', data: { at: new Date(monday).toISOString() } });
  execute(s, { type: 'workflow-tick', data: { at: new Date(monday + 60000).toISOString() } });
  assert.equal(s.runs.length, 1, 'once a day');
  assert.equal(s.runs[0].contactId, '');
  assert.equal(s.runs[0].status, 'Waiting');
  assert.equal(s.workflowOutbox.at(-1).request.topics, 7);

  assert.deepEqual(voiceIssues('Nos dias de hoje — mergulhe na jornada', []).length, 4);
  assert.equal(researchRequest(blank('X')).problem.includes('perfil de conteúdo'), true);
});

test('Permissions: content commands need Marketing, turning flows on needs Automations, content-apply is server only', () => {
  const marketing = { modules: ['marketing'] }, both = { modules: ['marketing', 'automation'] };
  assert.doesNotThrow(() => requireWorkspaceCommand(marketing, { type: 'content-move' }));
  assert.throws(() => requireWorkspaceCommand(marketing, { type: 'content-setup' }), /permissão/);
  assert.doesNotThrow(() => requireWorkspaceCommand(both, { type: 'content-setup' }));
  assert.throws(() => requireWorkspaceCommand(both, { type: 'content-apply' }), /Unknown operation/);
  assert.throws(() => requireWorkspaceCommand(both, { type: 'content-art-file' }), /Unknown operation/);
  assert.throws(() => requireWorkspaceCommand({ modules: ['contacts'] }, { type: 'content-idea' }), /permissão/);
  const s = blank('Agência');
  run(s, 'content-idea', { title: 'Ideia' });
  assert.equal(workspaceView({ modules: ['contacts'] }, s).state.contentCards.length, 0);
  assert.equal(workspaceView(marketing, s).state.contentCards.length, 1);
});
