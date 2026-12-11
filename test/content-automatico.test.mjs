import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { requireWorkspaceCommand } from '../authorization.mjs';
import { artDocument, slidesWithImages } from '../content-art.mjs';
import { flowDrafts, researchRequest, writeRequest } from '../content-model.mjs';
import { postOf } from '../production-model.mjs';
import { voiceIssues } from '../ui/content-data.js';
import { presetFlows } from '../ui/production-data.js';
import { actionSpec, triggerSpec } from '../ui/workflow-data.js';

// Spec 2026-12-08, 4.1 e 4.2: a pesquisa abre demandas em Pauta e a copy leva o texto para Redação.
const key = { session: 'user-1', user: 'u1', agency: 'agency' };
const bia = { id: 'u1', name: 'Bia', admin: true };
const day = 864e5;
const ahead = days => new Date(Math.floor((Date.now() + days * day) / 60_000) * 60_000).toISOString();
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const profile = { handle: 'agencia', cta: 'Me chama no direct', avoid: ['vire a chave'], freebies: [{ word: 'guia', material: 'Guia de prospecção em PDF' }] };
const topic = (title, heat, extra = {}) => ({ title, what: `${title} aconteceu ontem`, why: 'Mexe com o bolso do público', signals: '3 veículos',
  sources: [{ title: 'Veículo', url: `https://news.example.com/${encodeURIComponent(title)}`, date: '06/12/2026' }],
  score: { novelty: 25, signal: Math.max(0, Math.min(30, heat - 60)), audience: 25, conversation: 10 }, angle: 'Contar como relato', formula: 'relato', hook: `${title} mudou tudo`,
  format: 'carrossel', word: 'GUIA', care: 'nenhum', ...extra });
const post = (candidate, title) => ({ candidate, title, format: 'carrossel', goal: 'comentario', thesis: 'Dá para começar hoje', hook: `${title}: o que muda`,
  hooks: ['Opção 2', 'Opção 3'], word: 'GUIA', caption: `${title}\nComenta GUIA que eu te mando.`,
  slides: [{ title: `${title}: o que muda`, text: 'Capa', art: 'Mesa com notebook' }, { title: 'Contexto', text: 'Você que faz freela precisa saber disso.', art: '' }],
  sources: [{ title: 'Veículo', url: 'https://news.example.com/x', date: '06/12/2026' }] });

function studio() {
  const s = blank('Agência');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
    voice: { summary: 'Agência que ensina marketing digital para freelancers', audience: 'Freelancers de design e social media', traits: [], use: [], avoid: [], example: '' } }];
  run(s, 'content-settings', { profile });
  return s;
}
const research = (s, topics, extra = {}) => run(s, 'content-apply', { action: 'research', radar: { topics, skipped: [], notes: '' }, ideaHeat: 70, maxIdeas: 3, ...extra });
const contentDemands = s => s.demands.filter(row => row.content);

test('A pesquisa grava as pautas e abre no máximo 3 demandas quentes em Pauta', () => {
  const s = studio();
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Depois da pesquisa', active: true, triggers: [{ type: 'content_radar_ready', config: {} }],
    steps: [{ type: 'internal_notification', config: { body: 'pronta' } }] } });
  const out = research(s, [topic('Alfa', 90), topic('Beta', 85), topic('Gama', 80), topic('Delta', 75), topic('Épsilon', 50)]);
  assert.equal(out.topics, 5);
  assert.deepEqual(out.demands, ['D-0001', 'D-0002', 'D-0003']);
  const made = contentDemands(s);
  assert.deepEqual(made.map(row => [row.stepId, row.content.heat]), [['post-pauta', 90], ['post-pauta', 85], ['post-pauta', 80]]);
  assert.ok(made.every(row => postOf(s, row)?.status === 'draft'), 'cada demanda nasce com o post de rascunho');
  assert.match(made[0].briefing, /Fontes:/);
  assert.match(made[0].briefing, /news\.example\.com\/Alfa/);
  assert.equal(made[0].content.origin, 'pesquisa');
  assert.equal(made[0].content.word, 'GUIA', 'a palavra vale porque o material existe');
  assert.equal(s.runs.filter(row => row.name === 'Depois da pesquisa').length, 1);

  assert.deepEqual(research(s, [topic('Alfa', 90), topic('Beta', 85)]).demands, [], 'pauta que já virou demanda não vira de novo');
  assert.deepEqual(research(s, [topic('Zeta', 95)], { maxIdeas: 0 }).demands, [], 'com 0, só grava a pesquisa');
  assert.equal(s.contentRadars.length, 3);
});

test('A copy escreve primeiro as demandas marcadas e leva para Redação', () => {
  const s = studio();
  const manual = run(s, 'demand-save', { title: 'Ideia da equipe', flowId: 'flow-post', due: ahead(3), accountIds: ['a1'] });
  const untouched = run(s, 'demand-save', { title: 'Post sem IA', flowId: 'flow-post', due: ahead(2), accountIds: ['a1'] });
  run(s, 'content-ai', { ai: true }, { id: manual });
  research(s, [topic('Alfa', 90), topic('Beta', 85)], { maxIdeas: 1 });
  const fromResearch = contentDemands(s).find(row => row.content.origin === 'pesquisa');

  const asked = writeRequest(s, { count: 2 });
  assert.equal(asked.request.count, 2);
  assert.deepEqual(asked.request.candidates.slice(0, 2).map(row => row.id), [`demand:${manual}`, `demand:${fromResearch.id}`]);
  assert.ok(!asked.request.candidates.some(row => row.id === `demand:${untouched}`), 'demanda manual sem "Escrever com IA" não entra');
  assert.ok(asked.request.candidates.some(row => row.id.startsWith('radar:') && row.title === 'Beta'), 'a pauta que não virou demanda entra depois');

  const out = run(s, 'content-apply', { action: 'write', posts: [post(`demand:${manual}`, 'Ideia da equipe'), post(`demand:${fromResearch.id}`, 'Alfa')], config: { count: 2 } });
  assert.equal(out.demands.length, 2);
  for (const row of [s.demands.find(item => item.id === manual), fromResearch]) {
    assert.equal(row.stepId, 'post-redacao');
    assert.equal(row.content.textStep, 'post-redacao');
    assert.ok(row.content.writtenAt);
    assert.match(postOf(s, row).summary, /Comenta GUIA/);
    assert.ok(row.history.some(entry => /texto escrito pela copy do dia/.test(entry.note)));
  }
  assert.equal(s.demands.find(item => item.id === untouched).stepId, 'post-pauta');
  assert.match(writeRequest(s, { count: 2 }).done, /meta de 2/);
});

test('A meta do dia conta os posts pelo dia no fuso da subconta, não pelo dia em UTC', () => {
  const s = studio();
  // 22h e 23h de 9/12 em São Paulo já são 10/12 em UTC. Data inválida não conta nem derruba a copy.
  for (const [title, writtenAt] of [['Um', '2026-12-10T01:00:00.000Z'], ['Dois', '2026-12-10T02:00:00.000Z'], ['Três', 'sem data']]) {
    const id = run(s, 'content-idea', { title });
    s.demands.find(row => row.id === id).content.writtenAt = writtenAt;
  }
  assert.equal(writeRequest(s, {}, Date.parse('2026-12-10T02:30:00Z')).done, 'a meta de 2 post(s) de hoje já foi escrita', '23h30 de 9/12');
  const next = writeRequest(s, {}, Date.parse('2026-12-10T12:00:00Z'));
  assert.equal(next.done, undefined, '9h de 10/12: a meta do dia novo está aberta');
  assert.equal(next.request.count, 2);
});

test('Virar demanda, ideia da equipe e rodadas pedidas', () => {
  const s = studio();
  research(s, [topic('Alfa', 90), topic('Beta', 85), topic('Gama', 80), topic('Delta', 75)], { maxIdeas: 1 });
  const radarId = s.contentRadars[0].id;
  const adopted = run(s, 'content-adopt', { radarId, index: 3 });
  assert.equal(s.demands.find(row => row.id === adopted).title, 'Delta');
  assert.throws(() => run(s, 'content-adopt', { radarId, index: 3 }), error => error.status === 409 && /já virou demanda/.test(error.message));
  const idea = run(s, 'content-idea', { title: 'Como cobrar o primeiro cliente', notes: 'Contar a minha história' });
  const row = s.demands.find(item => item.id === idea);
  assert.equal(row.stepId, 'post-pauta');
  assert.equal(row.content.origin, 'equipe');
  assert.equal(row.briefing, 'Contar a minha história');

  assert.throws(() => run(s, 'content-run', { step: 'research' }), error => error.status === 409 && /Crie a automação Conteúdo · Pesquisa do dia/.test(error.message));
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Conteúdo · Pesquisa do dia', active: false, contentFlow: 'research',
    triggers: [{ type: 'daily_schedule', config: { frequency: 'daily', time: '07:00' } }], steps: [{ type: 'content_research', config: { maxIdeas: 2, terms: 'freela' } }] } });
  assert.equal(run(s, 'content-run', { step: 'research', aiKey: key }), 'queued');
  const queued = s.workflowOutbox.at(-1);
  assert.equal(queued.kind, 'content');
  assert.equal(queued.action, 'research');
  assert.equal(queued.options.maxIdeas, 2);
  assert.deepEqual(queued.aiKey, key);
  assert.throws(() => run(s, 'content-run', { step: 'write' }), /Crie a automação Conteúdo · Copy do dia/);
});

test('Fluxo sem a etapa do texto: a copy grava o erro e não move nada', () => {
  const s = studio();
  const [postFlow] = presetFlows();
  s.productionFlows = [{ ...postFlow, steps: postFlow.steps.filter(step => step.id === 'post-pauta' || step.marker) }];
  const id = run(s, 'demand-save', { title: 'Só Pauta', flowId: 'flow-post', due: ahead(3), accountIds: ['a1'] });
  run(s, 'content-ai', { ai: true }, { id });
  const out = run(s, 'content-apply', { action: 'write', posts: [post(`demand:${id}`, 'Só Pauta')], config: {} });
  assert.deepEqual(out.demands, []);
  assert.equal(s.contentStudio.runs.write.status, 'error');
  assert.match(s.contentStudio.runs.write.message, /não tem a etapa do texto/);
  assert.equal(s.demands.find(row => row.id === id).stepId, 'post-pauta');
});

test('Permissões: criar e rodar pedem Produção; ligar automações pede Automações', () => {
  // A Produção não segue a lista de módulos: vale o `production` do acesso (authorization.mjs hasModule).
  const marketing = { modules: ['marketing'] }, production = { modules: [], production: true };
  for (const type of ['content-idea', 'content-adopt', 'content-ai', 'content-run']) {
    assert.throws(() => requireWorkspaceCommand(marketing, { type }), /permissão/, type);
    assert.doesNotThrow(() => requireWorkspaceCommand(production, { type }), type);
  }
  assert.doesNotThrow(() => requireWorkspaceCommand(marketing, { type: 'content-settings' }));
  assert.throws(() => requireWorkspaceCommand(marketing, { type: 'content-setup' }), /permissão/);
  assert.throws(() => requireWorkspaceCommand({ modules: ['marketing', 'automation'] }, { type: 'content-apply' }), /Unknown operation/);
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

test('Catálogo das ações de conteúdo, horário sem contato e o teste da voz', () => {
  assert.equal(triggerSpec('daily_schedule').scheduled, true);
  assert.ok(actionSpec('content_research').ai && actionSpec('content_research').fixedVars);
  assert.deepEqual(actionSpec('content_research').fields.map(field => field.key),
    ['topics', 'maxIdeas', 'ideaHeat', 'flowId', 'entryStep', 'terms', 'sites', 'youtube', 'reddit', 'instagram', 'avoid']);
  assert.deepEqual(actionSpec('content_write').fields.map(field => field.key), ['count', 'formats', 'minHeat', 'textStep']);
  assert.equal(flowDrafts({ time: '07:00' }).write.steps[0].type, 'content_write');

  const s = studio();
  execute(s, { type: 'save', key: 'workflows', data: { name: 'Pesquisa útil', active: true, aiKey: key, triggers: [{ type: 'daily_schedule', config: { frequency: 'weekdays', time: '07:00' } }],
    steps: [{ type: 'content_research', config: { terms: 'freela\nprospecção', maxIdeas: 2 } }] } });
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
  const queued = s.workflowOutbox.at(-1);
  assert.equal(queued.request.topics, 7);
  assert.deepEqual(queued.request.sources.terms, ['freela', 'prospecção'], 'as fontes vêm da ação');
  assert.equal(queued.maxIdeas, 2);

  assert.deepEqual(voiceIssues('Nos dias de hoje — mergulhe na jornada', []).length, 4);
  assert.match(researchRequest(blank('X')).problem, /quem é a marca/);
});
