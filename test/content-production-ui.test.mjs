import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { boardHtml } from '../ui/production.js';
import { contentBadge, contentSectionHtml, researchPanelHtml, researchStrip } from '../ui/content-production.js';

// Spec 2026-12-08, 4.1 e 4.2 na tela: a pesquisa do dia numa faixa da coluna de entrada do Post para redes, o "Texto
// do post" no painel da demanda (editar, pedir ajuste, aprovar, arte, números) e o selo de conteúdo no cartão.
const bia = { id: 'u1', name: 'Bia', admin: true };
const run = (s, type, data = {}, extra = {}) => execute(s, { type, data, actor: 'Bia', person: bia, ...extra });
const topic = (title, heat) => ({ title, what: `${title} aconteceu ontem`, why: 'Mexe com o bolso', signals: '3 veículos', angle: 'Contar como relato', formula: 'relato',
  sources: [{ title: 'Veículo', url: `https://news.example.com/${encodeURIComponent(title)}`, date: '06/12/2026' }],
  score: { novelty: 25, signal: Math.max(0, Math.min(30, heat - 60)), audience: 25, conversation: 10 }, hook: `${title} mudou tudo`, format: 'carrossel', word: '', care: 'confirmar antes de postar' });
const post = (candidate, title, extra = {}) => ({ candidate, title, format: 'carrossel', goal: 'alcance', hook: `${title}: o erro`, hooks: ['Opção 2'], caption: `${title}\nSalva este post.`,
  slides: [{ title, text: 'Capa' }, { title: 'Por quê', text: 'Ele gasta o esmalte.' }], sources: [], ...extra });

function studio() {
  const s = blank('Clínica');
  s.productionFlows = presetFlows();
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  s.brandBoards = [{ id: 'b1', name: 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' },
    voice: { summary: 'Clínica de bairro', audience: 'Adultos da região', traits: [], use: [], avoid: [], example: '' } }];
  run(s, 'content-setup', {});
  return s;
}
const flowOf = s => s.productionFlows.find(flow => flow.id === 'flow-post');
const stepNamed = (s, id) => flowOf(s).steps.find(step => step.id === id);
const view = s => ({ s, workspace: 'demo', access: { modules: null } });
const postOf = (s, demand) => (s.socialPosts || []).find(row => row.id === demand.postId);
function written(s, title) {
  const id = run(s, 'content-idea', { title });
  run(s, 'content-apply', { action: 'write', posts: [post(`demand:${id}`, title)], config: {} });
  return s.demands.find(row => row.id === id);
}

test('A faixa da pesquisa só aparece na coluna de entrada do fluxo de conteúdo', () => {
  const s = studio();
  run(s, 'content-apply', { action: 'research', radar: { topics: [topic('Fio dental', 82), topic('Clareamento', 64)], skipped: [], notes: '' }, ideaHeat: 70, maxIdeas: 3 });
  const c = view(s), flow = flowOf(s);
  const html = boardHtml(flow, s.demands, [], Date.now(), 'America/Sao_Paulo', { columnTop: step => researchStrip(c, flow, step) });
  const columns = html.split('data-pd-col="').slice(1);
  const strip = columns.filter(col => /Pesquisa de hoje/.test(col));
  assert.equal(strip.length, 1);
  assert.ok(strip[0].startsWith('post-pauta"'), 'só em Pauta');
  assert.match(strip[0], /2 pautas · a mais quente: Fio dental \(82\)/);
  assert.match(strip[0], /data-cp="research"/);
  assert.equal(researchStrip(c, flow, stepNamed(s, 'post-redacao')), '');
  const other = s.productionFlows.find(row => row.id !== 'flow-post');
  assert.equal(researchStrip(c, other, other.steps[0]), '', 'outro fluxo não tem faixa');
  assert.doesNotMatch(boardHtml(flow, s.demands, []), /Pesquisa de hoje/, 'sem extras, o quadro fica como era');
});

test('O cartão da demanda de conteúdo tem o selo e o calor', () => {
  const s = studio();
  run(s, 'content-apply', { action: 'research', radar: { topics: [topic('Fio dental', 82)], skipped: [], notes: '' }, ideaHeat: 70, maxIdeas: 3 });
  const demand = s.demands.find(row => row.content);
  assert.equal(demand.content.heat, 82);
  const html = boardHtml(flowOf(s), s.demands, []);
  assert.match(html, /Conteúdo/);
  assert.match(html, />82</);
  assert.match(contentBadge(demand), /Conteúdo/);
  assert.equal(contentBadge({ id: 'x', title: 'Sem conteúdo' }), '');
});

test('"Aprovar texto" só na etapa do texto; números só em Publicado', () => {
  const s = studio(), c = view(s), flow = flowOf(s);
  const demand = written(s, 'Carvão ativado');
  assert.equal(demand.stepId, 'post-redacao');
  const inText = contentSectionHtml(c, demand, flow, postOf(s, demand));
  assert.match(inText, /Texto do post/);
  assert.match(inText, /Aprovar texto/);
  assert.match(inText, /data-cp="approve"[^>]*data-to="post-design"/);
  assert.match(inText, /Pedir ajuste/);
  assert.match(inText, /data-cp="edit"/);
  assert.doesNotMatch(inText, /Anotar os números/);

  demand.stepId = 'post-design';
  const inDesign = contentSectionHtml(c, demand, flow, postOf(s, demand));
  assert.doesNotMatch(inDesign, /Aprovar texto/);
  assert.match(inDesign, /Montar arte agora/);

  demand.content.pranchetaId = 'pf1';
  assert.match(contentSectionHtml(c, demand, flow, postOf(s, demand)), /href="#prancheta\/editor\/pf1"[^>]*>[\s\S]*Abrir arte/);

  demand.stepId = 'post-publicado';
  postOf(s, demand).status = 'published';
  const done = contentSectionHtml(c, demand, flow, postOf(s, demand));
  assert.match(done, /Anotar os números/);
  assert.doesNotMatch(done, /Pedir ajuste|data-cp="edit"|Aprovar texto/, 'post publicado não muda');
});

test('Demanda de post em Pauta sem conteúdo mostra só "Escrever com IA"', () => {
  const s = studio(), c = view(s), flow = flowOf(s);
  const id = run(s, 'demand-save', { title: 'Post da semana', flowId: 'flow-post', due: new Date(Date.now() + 20 * 864e5).toISOString() });
  const demand = s.demands.find(row => row.id === id);
  assert.equal(demand.stepId, 'post-pauta');
  const html = contentSectionHtml(c, demand, flow, postOf(s, demand));
  assert.match(html, /Escrever com IA/);
  assert.match(html, /data-cp="ai"/);
  assert.doesNotMatch(html, /Texto do post|Aprovar texto|Pedir ajuste/);
  demand.stepId = 'post-redacao';
  assert.equal(contentSectionHtml(c, demand, flow, postOf(s, demand)), '', 'fora da entrada, demanda sem conteúdo não ganha nada');
  const other = s.productionFlows.find(row => row.kind !== 'post');
  if (other) assert.equal(contentSectionHtml(c, { ...demand, flowId: other.id, stepId: other.steps[0].id }, other, null), '');
});

test('Texto dos slides sai escapado', () => {
  const s = studio(), c = view(s), flow = flowOf(s);
  const demand = written(s, 'Escova');
  demand.content.slides = [{ title: '<img src=x onerror=alert(1)>', text: '<script>x</script>' }];
  demand.content.hook = '<b>gancho</b>';
  const html = contentSectionHtml(c, demand, flow, postOf(s, demand));
  assert.doesNotMatch(html, /<img src=x|<script>|<b>gancho/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('O painel da pesquisa roda agora e não oferece de novo a pauta que já virou demanda', () => {
  const s = studio(), c = view(s);
  run(s, 'content-apply', { action: 'research', radar: { topics: [topic('Fio dental', 82), topic('Clareamento', 64)], skipped: [], notes: '' }, ideaHeat: 70, maxIdeas: 3 });
  const radar = s.contentRadars.at(-1);
  const html = researchPanelHtml(c, radar);
  assert.match(html, /Pesquisar agora/);
  assert.match(html, /Escrever agora/);
  assert.match(html, /data-cp="run" data-step="research"/);
  assert.match(html, /data-cp="run" data-step="write"/);
  const items = html.split('<li class="surface ct-topic"').slice(1);
  assert.equal(items.length, 2);
  assert.match(items[0], /Fio dental/);
  assert.doesNotMatch(items[0], /Virar demanda/, 'Fio dental (82) já virou demanda');
  assert.match(items[0], /D-0001/);
  assert.match(items[1], /Virar demanda/);
  assert.match(items[1], /data-cp="adopt" data-radar="[^"]+" data-index="1"/);
  assert.match(items[1], /https:\/\/news\.example\.com\/Clareamento/);
  assert.match(items[1], /06\/12\/2026/);
  assert.match(researchPanelHtml(c, null), /Pesquisar agora/);
});

test('Marketing não tem mais a aba Conteúdo automático', async () => {
  const { movedRoute, screens } = await import('../ui/screens.js');
  const html = screens.marketing({ s: blank('Clínica'), tab: 'countdown', access: { modules: null }, features: {} });
  assert.match(html, /Planejador social/);
  assert.doesNotMatch(html, /Conteúdo automático/);
  assert.equal(movedRoute('marketing', 'content'), '#production', 'o endereço antigo leva à Produção');
  assert.equal(movedRoute('marketing', 'brand'), '');
  assert.equal(movedRoute('production', ''), '');
});

// Revisão final: as etapas escolhidas nas automações são do fluxo delas. Numa demanda de outro fluxo de post, o painel
// usa as etapas desse fluxo em vez de sumir.
test('O painel aparece numa demanda de outro fluxo de post mesmo com etapas escolhidas nas automações', () => {
  const s = studio(), c = view(s);
  const research = s.workflows.find(row => row.contentFlow === 'research');
  research.steps[0].config.entryStep = 'post-pauta';
  s.productionFlows.push({ ...structuredClone(flowOf(s)), id: 'flow-social', name: 'Social',
    steps: flowOf(s).steps.map(step => ({ ...step, id: step.id.replace('post-', 'social-') })) });
  const flow = s.productionFlows.at(-1);
  const demand = { id: 'd9', code: 'D-0009', title: 'Do outro fluxo', flowId: 'flow-social', stepId: 'social-pauta', content: { ai: true, slides: [] }, history: [] };
  assert.match(contentSectionHtml(c, demand, flow, null), /data-cp="ai"/);
});
