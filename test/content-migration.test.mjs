import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { contentRows } from '../content-demands.mjs';
import { CONTENT_MIGRATION, migrateContent } from '../content-migrate.mjs';
import { blank, execute } from '../model.mjs';
import { postOf } from '../production-model.mjs';
import { presetFlows } from '../ui/production-data.js';

// Spec 2026-12-08, 8: os dados de quem já usava a aba Conteúdo automático vão, uma vez só, para Produção, Marca e
// Automações. Nada é apagado: os cards ficam, marcados com a demanda que viraram.
const bia = { id: 'u1', name: 'Bia', admin: true };
const stamp = () => new Date().toISOString();
const ctx = () => ({ add: (st, key, data) => { const row = { id: randomUUID(), created: stamp(), ...data }; (st[key] ||= []).push(row); return row; }, now: stamp, uid: randomUUID, workspace: 'demo' });
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const touch = s => run(s, 'content-settings', { profile: { handle: 'clinica' } });
const fromCard = (s, number) => s.demands.filter(row => row.history.some(item => item.note === `veio do card #${number} do conteúdo automático`));

const card = (number, column, extra = {}) => ({ id: `c${number}`, number, title: `Card ${number}`, column, created: stamp(), updated: stamp(), movedAt: stamp(),
  hook: `Gancho ${number}`, thesis: 'Tese do card', format: 'carrossel', goal: 'alcance', hooks: [], sources: [], word: '', material: '', history: [], adjustments: [], checks: [],
  slides: column === 'ideas' ? [] : [{ title: `Card ${number}`, text: 'Texto' }], caption: column === 'ideas' ? '' : `Legenda ${number}`, ...extra });

function legacy() {
  const s = blank('Clínica');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  delete s.contentStudio?.migrated;
  return s;
}

test('Cards abertos viram demandas na etapa certa; postados e arquivados ficam', () => {
  const s = legacy();
  s.contentCards = [card(1, 'ideas', { priority: true }), card(2, 'review'), card(3, 'approved', { pranchetaId: 'pf1' }), card(4, 'ready', { pranchetaId: 'pf2' }),
    card(5, 'posted', { postedAt: '2026-12-01', results: { likes: 10, comments: 2 } }), card(6, 'archived')];
  s.pranchetaFiles = [{ id: 'pf1', name: '#3 Card 3', contentCardId: 'c3' }];
  touch(s);
  assert.equal(s.contentStudio.migrated, CONTENT_MIGRATION);
  assert.deepEqual(s.demands.map(row => [row.title, row.stepId]), [['Card 1', 'post-pauta'], ['Card 2', 'post-redacao'], ['Card 3', 'post-design'], ['Card 4', 'post-revisao']]);
  const [idea, review, approved] = s.demands;
  assert.equal(postOf(s, review).summary, 'Legenda 2', 'a legenda vai para o post');
  assert.equal(review.content.textStep, 'post-redacao');
  assert.equal(idea.content.textStep, 'post-redacao', 'a ideia é da IA: sem texto, não passa da Redação (spec 4.3)');
  assert.equal(idea.content.ai, true, 'a ideia continua para a IA escrever');
  assert.equal(approved.content.pranchetaId, 'pf1');
  assert.equal(s.pranchetaFiles[0].contentDemandId, approved.id, 'a arte da Prancheta fica ligada à demanda');
  assert.equal(fromCard(s, 3).length, 1);
  assert.equal(s.contentCards.length, 6, 'nada é apagado');
  assert.deepEqual(s.contentCards.filter(row => row.migratedTo).map(row => row.number), [1, 2, 3, 4]);
  assert.equal(s.contentCards.find(row => row.number === 2).migratedTo, review.id);
  assert.equal(contentRows(s).length, 6, 'cada post conta uma vez só');
});

test('Sem fluxo de post, espera; depois migra uma vez só', () => {
  const s = legacy();
  s.productionFlows = [];
  s.contentCards = [card(1, 'review')];
  assert.equal(migrateContent(s, ctx()), null);
  assert.equal((s.demands || []).length, 0);
  assert.equal(s.contentStudio.migrated, undefined, 'tenta de novo no próximo comando');

  s.productionFlows = presetFlows();
  assert.deepEqual(migrateContent(s, ctx()), { demands: 1, workflows: 0 });
  assert.equal(migrateContent(s, ctx()), null, 'já migrou');
  touch(s);
  assert.equal(s.demands.length, 1);
});

test('Parou no meio, continua de onde parou', () => {
  const s = legacy();
  s.socialPosts = Array.from({ length: 2999 }, (_, index) => ({ id: `p${index}`, status: 'draft', media: [], accountIds: [], summary: '' }));
  s.contentCards = [card(1, 'review'), card(2, 'review'), card(3, 'approved')];
  touch(s);
  assert.equal(s.demands.length, 1);
  assert.equal(s.contentCards.filter(row => row.migrateError).length, 2);
  assert.match(s.contentCards.find(row => row.migrateError).migrateError, /3\.000 posts/);
  assert.notEqual(s.contentStudio.migrated, CONTENT_MIGRATION, 'ainda falta');

  s.socialPosts.splice(0, 10);
  touch(s);
  assert.equal(s.demands.length, 3);
  assert.equal(s.contentStudio.migrated, CONTENT_MIGRATION);
  for (const number of [1, 2, 3]) assert.equal(fromCard(s, number).length, 1, `card #${number} vira uma demanda só`);
  assert.ok(s.contentCards.every(row => row.migratedTo && !row.migrateError));
});

test('A voz vai para a marca e as automações ligadas mudam sem perder nome e estado', () => {
  const s = legacy();
  Object.assign(s.contentStudio.profile, { about: 'Clínica de bairro', audience: 'Adultos da região', use: ['sorriso'], avoid: ['vire a chave'], postsPerDay: 3, formats: ['carrossel', 'post-unico'] });
  Object.assign(s.contentStudio.sources, { terms: ['freela', 'clareamento'], avoid: 'política' });
  Object.assign(s.contentStudio.art, { images: 'all', paidAuto: false });
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
    voice: { summary: '', audience: 'Quem já é paciente', traits: [], use: ['acolher'], avoid: [], example: '' } }];
  s.workflows = [
    { id: 'w1', name: 'Conteúdo · Pesquisa do dia', active: true, folderId: '', contentFlow: 'research', triggers: [{ id: 't1', type: 'daily_schedule', config: { frequency: 'daily', time: '07:00' } }],
      steps: [{ id: 's1', type: 'content_research', config: { topics: 7, ideaHeat: 70, maxIdeas: 3, stopOnError: true } }] },
    { id: 'w2', name: 'Conteúdo · Copy do dia', active: true, folderId: '', contentFlow: 'write', triggers: [{ id: 't2', type: 'content_radar_ready', config: {} }],
      steps: [{ id: 's2', type: 'content_write', config: { count: 0, minHeat: 60, stopOnError: true } },
        { id: 's3', type: 'internal_notification', config: { body: 'Posts do dia para aprovar: {{vars.cards_escritos}}. Abra Marketing → Conteúdo automático ou diga no chat "aprovo o card N".' } }] },
    { id: 'w3', name: 'Minha arte', active: false, folderId: 'f1', contentFlow: 'art', triggers: [{ id: 't3', type: 'content_card_moved', config: { to: 'approved' } }],
      steps: [{ id: 's4', type: 'content_art', config: { card: '{{trigger.cardId}}', images: '', quality: 'high', stopOnError: true } },
        { id: 's5', type: 'internal_notification', config: { body: 'Arte do card #{{trigger.number}} pronta na Prancheta: {{vars.arte_link}}. Confira e envie ao Planejador social.' } }] },
    { id: 'w4', name: 'Aviso de descarte', active: true, folderId: '', triggers: [{ id: 't4', type: 'content_card_moved', config: { to: 'archived' } }],
      steps: [{ id: 's6', type: 'internal_notification', config: { body: 'Um card foi descartado' } }] },
    { id: 'w5', name: 'Postado', active: true, folderId: '', triggers: [{ id: 't5', type: 'content_card_moved', config: { to: 'posted' } }],
      steps: [{ id: 's7', type: 'internal_notification', config: { body: 'Saiu!' } }] }
  ];
  const out = migrateContent(s, ctx());
  assert.deepEqual(out, { demands: 0, workflows: 5 });

  const voice = s.brandBoards[0].voice;
  assert.deepEqual([voice.summary, voice.audience], ['Clínica de bairro', 'Quem já é paciente'], 'só preenche o que a marca não tem');
  assert.deepEqual([voice.use, voice.avoid], [['acolher', 'sorriso'], ['vire a chave']]);

  const [research, write, art, discard, posted] = s.workflows;
  assert.deepEqual([research.steps[0].config.terms, research.steps[0].config.avoid], ['freela\nclareamento', 'política']);
  assert.deepEqual([write.steps[0].config.count, write.steps[0].config.formats], [3, 'carrossel,post-unico']);
  assert.match(write.steps[1].config.body, /Produção → Post para redes/);
  assert.deepEqual([art.name, art.active, art.folderId], ['Minha arte', false, 'f1']);
  assert.deepEqual([art.triggers[0].id, art.triggers[0].type, art.triggers[0].config], ['t3', 'demand_moved', { flowId: 'flow-post', to: 'post-design' }]);
  assert.deepEqual(art.steps[0].config, { demand: '{{trigger.demandId}}', images: 'none', quality: 'high', stopOnError: true }, 'sem permissão de imagem paga, nenhuma');
  assert.match(art.steps[1].config.body, /Arte da \{\{trigger\.code\}\}/);
  assert.deepEqual([discard.triggers[0].type, discard.triggers[0].config, discard.active], ['demand_moved', {}, false]);
  assert.deepEqual([posted.triggers[0].config.to, posted.active], ['post-publicado', true]);

  const fresh = legacy();
  fresh.brandBoards = [];
  Object.assign(fresh.contentStudio.profile, { about: 'Padaria', audience: 'Vizinhos' });
  migrateContent(fresh, ctx());
  assert.equal(fresh.brandBoards.length, 1);
  assert.deepEqual([fresh.brandBoards[0].isDefault, fresh.brandBoards[0].name, fresh.brandBoards[0].voice.summary], [true, 'Clínica', 'Padaria']);
});

// Revisão final, I7 (spec 5.3): a automação da pessoa com gatilho de card não perde o filtro dela. Sem fluxo de post a
// migração espera; o que não tem par na Produção (o Arquivo, um formato) fica desligado com uma nota que diz o porquê.
test('Automação com gatilho de card espera o fluxo de post e, sem par, fica desligada com uma nota', () => {
  const s = legacy();
  s.productionFlows = [];
  s.workflows = [
    { id: 'w1', name: 'Reels aprovado', active: true, folderId: '', triggers: [{ id: 't1', type: 'content_card_moved', config: { to: 'approved', format: 'reels' } }],
      steps: [{ id: 's1', type: 'internal_notification', config: { body: 'Reels aprovado' } }] },
    { id: 'w2', name: 'Aviso de descarte', active: true, folderId: '', triggers: [{ id: 't2', type: 'content_card_moved', config: { to: 'archived' } }],
      steps: [{ id: 's2', type: 'internal_notification', config: { body: 'Descartado' } }] }
  ];
  assert.equal(migrateContent(s, ctx()), null, 'sem fluxo de post, espera');
  assert.deepEqual(s.workflows[0].triggers[0], { id: 't1', type: 'content_card_moved', config: { to: 'approved', format: 'reels' } });
  assert.equal(s.contentStudio?.migrated, undefined);

  s.productionFlows = presetFlows();
  migrateContent(s, ctx());
  const [reels, discard] = s.workflows;
  assert.deepEqual([reels.triggers[0].type, reels.triggers[0].config.to, reels.active], ['demand_moved', 'post-design', false]);
  assert.match(reels.migrationNote, /formato "Roteiro de Reels"/);
  assert.equal(discard.active, false);
  assert.match(discard.migrationNote, /coluna "Arquivo"/);
});
