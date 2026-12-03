import test from 'node:test';
import assert from 'node:assert/strict';
import { agencyNav } from '../ui/agency-data.js';
import { presetFlows } from '../ui/production-data.js';
import { flowEditorHtml, flowsHtml, myDemandsHtml } from '../ui/production-agency.js';

// Spec 11.3 e 11.4: Minhas demandas e Fluxos de produção na agência. Só as funções puras, sem DOM.
const zone = 'America/Sao_Paulo';
const now = Date.parse('2027-12-01T12:00:00.000Z');
const row = (key, bucket, extra = {}) => ({ key: `w1:${key}`, workspace_id: 'w1', demand_id: key, code: `D-${key}`, title: `Demanda ${key}`, client: 'Loja Sol',
  flow_name: 'Post para redes', step_name: 'Redação', phase: 'doing', step_due: '2027-12-03T13:00:00.000Z', due: '2027-12-10T13:00:00.000Z', post_status: 'draft', bucket, ...extra });
const counts = { late: 1, today: 1, week: 1, all: 4 };
const ids = html => [...html.matchAll(/data-md-row="([^"]+)"/g)].map(m => m[1]);

test('Minhas demandas agrupa por prazo e escapa o título', () => {
  const rows = [row('d4', 'later'), row('d1', 'late', { title: '<script>alert(1)</script>', client: '<b>Cliente</b>' }), row('d3', 'week'), row('d2', 'today')];
  const html = myDemandsHtml({ rows, counts, tab: 'turn', client: '', clients: [{ id: 'w1', name: 'Loja Sol' }], pushState: 'off' }, now, zone);
  const order = ['late', 'today', 'week', 'later'].map(key => html.indexOf(`data-md-group="${key}"`));
  for (const [key, label] of [['late', 'Atrasadas'], ['today', 'Hoje'], ['week', 'Esta semana'], ['later', 'Depois']]) assert.match(html, new RegExp(`data-md-group="${key}"[^>]*>\\s*<h2><span>${label}</span>`));
  assert.ok(order.every(at => at > 0), 'os quatro grupos aparecem');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'na ordem do prazo');
  assert.deepEqual(ids(html), ['w1:d1', 'w1:d2', 'w1:d3', 'w1:d4'], 'cada linha no grupo do seu prazo');
  assert.ok(html.indexOf('data-md-row="w1:d1"') > order[0] && html.indexOf('data-md-row="w1:d1"') < order[1]);
  assert.ok(html.indexOf('data-md-row="w1:d4"') > order[3]);
  // Título e cliente escapados.
  assert.doesNotMatch(html, /<script>|<b>Cliente/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  // Código, etapa, prazo da etapa e status do post em cada linha.
  const d2 = html.match(/<article[^>]*data-md-row="w1:d2"[^>]*>((?:(?!<\/article>).)*)<\/article>/s)[1];
  assert.match(d2, /D-d2/);
  assert.match(d2, /Redação/);
  assert.match(d2, /03\/12 10:00/);
  assert.match(d2, /Rascunho/);
  // O link leva para a demanda na subconta.
  assert.match(d2, /href="\?workspace=w1#production\/d2"/);
  // Aba e botão de avisos.
  assert.match(html, /data-md-tab="turn"[^>]*aria-pressed="true"/);
  assert.match(html, /data-md-tab="owner"[^>]*aria-pressed="false"/);
  assert.match(html, /data-md-push[^>]*>(?:(?!<\/button>).)*Receber avisos de produção neste aparelho/s);
  assert.match(myDemandsHtml({ rows: [], counts, tab: 'owner', pushState: 'on' }, now, zone), /Avisos ligados neste aparelho/);
  // Sem nada: uma frase, sem grupos vazios.
  const none = myDemandsHtml({ rows: [], counts: { late: 0, today: 0, week: 0, all: 0 }, tab: 'turn' }, now, zone);
  assert.doesNotMatch(none, /data-md-group=/);
  assert.match(none, /Nenhuma demanda/);
});

test('Contadores mostram os números da resposta', () => {
  // Os números vêm do servidor (todas as linhas abertas), não das linhas desta página.
  const html = myDemandsHtml({ rows: [], counts: { late: 3, today: 1, week: 5, all: 12 }, tab: 'turn', bucket: 'week' }, now, zone);
  for (const [bucket, n, label] of [['late', 3, 'Atrasadas'], ['today', 1, 'Para hoje'], ['week', 5, 'Próximos 7 dias'], ['', 12, 'Todas']]) {
    assert.match(html, new RegExp(`<button[^>]*data-md-bucket="${bucket}"[^>]*>\\s*<b>${n}</b>\\s*<span>${label}</span>`), label);
  }
  assert.match(html, /data-md-bucket="week"[^>]*aria-pressed="true"/);
  assert.match(html, /data-md-bucket="late"[^>]*aria-pressed="false"/);
  // Mais páginas: o botão Carregar mais.
  assert.match(myDemandsHtml({ rows: [row('d1', 'late')], counts, tab: 'turn', next: 'x' }, now, zone), /data-md-more/);
});

test('Editor trava marca e fase das etapas com marca num fluxo salvo', () => {
  const [post] = presetFlows();
  const saved = flowEditorHtml(post, []);
  const at = post.steps.findIndex(s => s.marker === 'client_approval');
  const field = (html, name) => html.match(new RegExp(`<select[^>]*name="${name}"[^>]*>`))?.[0] || '';
  assert.match(field(saved, `phase-${at}`), /disabled/);
  assert.match(field(saved, `marker-${at}`), /disabled/);
  assert.match(saved, /Para mudar isto, duplique o fluxo/);
  // Etapa sem marca: fase livre; nome e dias sempre livres.
  assert.doesNotMatch(field(saved, 'phase-1'), /disabled/);
  assert.doesNotMatch(saved.match(new RegExp(`<input[^>]*name="name-${at}"[^>]*>`))[0], /disabled/);
  assert.doesNotMatch(saved.match(new RegExp(`<input[^>]*name="days-${at}"[^>]*>`))[0], /disabled/);
  // Num fluxo salvo não se acrescenta marca nem se remove a etapa marcada.
  assert.match(field(saved, 'marker-1'), /disabled/);
  assert.match(saved, new RegExp(`data-fl-remove="${at}"[^>]*disabled`));
  // Tipo do fluxo salvo também fica travado.
  assert.match(field(saved, 'kind'), /disabled/);
  // Fluxo novo (sem id): nada travado e sem o aviso.
  const fresh = flowEditorHtml({ ...post, id: '' }, []);
  assert.doesNotMatch(field(fresh, `phase-${at}`), /disabled/);
  assert.doesNotMatch(field(fresh, `marker-${at}`), /disabled/);
  assert.doesNotMatch(fresh, /Para mudar isto/);
  // Reordenar: cada etapa arrasta e tem subir/descer.
  assert.equal(saved.split('data-fl-step=').length - 1, post.steps.length);
  assert.match(saved, /data-fl-move="up"/);
  // Problemas aparecem escapados e travam o Salvar.
  const bad = flowEditorHtml({ ...post, name: '<i>x</i>' }, ['O nome <i>ruim</i>.']);
  assert.match(bad, /O nome &lt;i&gt;ruim&lt;\/i&gt;\./);
  assert.match(bad, /data-fl-act="save"[^>]*disabled/);
  assert.doesNotMatch(bad, /<i>x<\/i>/);
  // Demanda avulsa não tem marcas.
  const [, general] = presetFlows();
  assert.doesNotMatch(flowEditorHtml(general, []), /name="marker-/);
});

test('Lista de fluxos: Novo a partir de modelo, Duplicar, Arquivar e Refazer índice', () => {
  const [post, general] = presetFlows();
  const html = flowsHtml([post, { ...general, archived: true, name: '<b>Velho</b>' }], { canEdit: true });
  assert.match(html, /data-fl-act="new"/);
  assert.match(html, /Novo a partir de modelo/);
  assert.match(html, /data-fl-act="duplicate"[^>]*data-id="flow-post"/);
  assert.match(html, /data-fl-act="archive"[^>]*data-id="flow-post"/);
  assert.match(html, /data-fl-act="restore"[^>]*data-id="flow-general"/);
  // Excluir aparece no fluxo ativo e no arquivado; o servidor recusa quem tem demandas.
  assert.match(html, /class="danger plain" data-fl-act="delete"[^>]*data-id="flow-post"/);
  assert.match(html, /data-fl-act="delete"[^>]*data-id="flow-general"[^>]*>(?:(?!<\/button>).)*Excluir/s);
  assert.match(html, /data-fl-act="rebuild"[^>]*>(?:(?!<\/button>).)*Refazer índice/s);
  assert.match(html, /&lt;b&gt;Velho&lt;\/b&gt;/);
  // Quem não muda as configurações da agência só vê.
  const read = flowsHtml([post], { canEdit: false });
  assert.doesNotMatch(read, /data-fl-act=/);
});

test('Menu da agência tem Minhas demandas em Início e Fluxos de produção em Clientes', () => {
  const keys = agencyNav.map(n => n[0]);
  const mine = agencyNav.find(n => n[0] === 'my-demands'), flows = agencyNav.find(n => n[0] === 'production-flows');
  assert.deepEqual(mine, ['my-demands', 'Minhas demandas', 'check', 'inicio']);
  assert.deepEqual(flows, ['production-flows', 'Fluxos de produção', 'flow', 'clientes']);
  assert.equal(keys.indexOf('my-demands'), keys.indexOf('dashboard') + 1, 'logo depois do Painel');
  assert.equal(keys.indexOf('production-flows'), keys.indexOf('brand-groups') + 1, 'depois de Grupos de marcas');
});
