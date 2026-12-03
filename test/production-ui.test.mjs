import test from 'node:test';
import assert from 'node:assert/strict';
import { presetFlows } from '../ui/production-data.js';
import { boardHtml, demandPanelHtml, installProduction, listHtml, planFormHtml, teamHtml } from '../ui/production.js';

// Spec 11.2: quadro, lista, equipe, painel da demanda e Planejar o mês. Só as funções puras, sem DOM.
const [postFlow, generalFlow] = presetFlows();
const flows = [postFlow, generalFlow];
const zone = 'America/Sao_Paulo';
const now = Date.parse('2027-12-01T12:00:00.000Z');
const due = '2027-12-15T13:00:00.000Z';
const people = [{ id: 'owner', name: 'Dona Ana', role: 'Agency Owner' }, { id: 'u1', name: 'Bia Lima', role: 'Agency User' }];
const demand = (extra = {}) => ({ id: 'd1', code: 'D-0001', title: 'Post de Natal', flowId: 'flow-post', stepId: 'post-redacao', owner: 'owner', people: { 'post-redacao': 'u1' },
  due, briefing: '', files: [], postId: 'p1', postFailed: false, comments: [], history: [], closedAt: '', ...extra });
const post = { id: 'p1', status: 'draft', summary: 'Texto do post', accountIds: [], media: [], scheduleDate: due };
const count = (html, piece) => html.split(piece).length - 1;

test('Quadro: uma coluna por etapa; Publicado não aceita soltar', () => {
  const html = boardHtml(postFlow, [demand(), demand({ id: 'd2', code: 'D-0002', stepId: 'post-pauta' })], people, now, zone);
  assert.equal(count(html, 'data-pd-col='), postFlow.steps.length);
  assert.equal(count(html, 'class="kanban-col'), postFlow.steps.length, 'usa as colunas do quadro do app');
  for (const step of postFlow.steps.slice(0, -1)) assert.match(html, new RegExp(`data-pd-drop="${step.id}"`));
  assert.match(html, /data-pd-col="post-publicado"[^>]*data-pd-drop="no"/);
  // As colunas com marca de post levam um ícone.
  assert.equal(count(html, 'data-pd-marker='), 3);
  // Cada cartão fica na coluna da etapa e é arrastável.
  const redacao = html.slice(html.indexOf('data-pd-col="post-redacao"'), html.indexOf('data-pd-col="post-design"'));
  assert.match(redacao, /data-pd-drag="d1"/);
  assert.match(redacao, /Bia Lima/);
  assert.doesNotMatch(redacao, /data-pd-drag="d2"/);
  // Demanda de outro fluxo não aparece.
  assert.doesNotMatch(boardHtml(postFlow, [demand({ flowId: 'flow-general', stepId: 'gen-briefing' })], people, now, zone), /data-pd-drag=/);
});

test('Título com <script> sai escapado no quadro e no painel', () => {
  const evil = demand({ title: '<script>alert(1)</script>', briefing: '<img src=x onerror=alert(2)>', comments: [{ id: 'c1', by: 'u1', at: due, text: '<b>oi</b>', source: 'team' }],
    history: [{ at: due, by: 'u1', from: '', to: 'post-pauta', note: '<i>nota</i>' }] });
  const board = boardHtml(postFlow, [evil], people, now, zone);
  const panel = demandPanelHtml(evil, postFlow, { ...post, summary: '<script>x</script>' }, people, now, zone);
  const list = listHtml(flows, [evil], people, {}, now, zone);
  for (const html of [board, panel, list]) {
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  }
  assert.doesNotMatch(panel, /<img src=x/);
  assert.doesNotMatch(panel, /<b>oi<\/b>/);
  assert.doesNotMatch(panel, /<i>nota<\/i>/);
});

test('Comentário da equipe mostra a menção como pílula; o do cliente fica texto', () => {
  const team = demandPanelHtml(demand({ comments: [{ id: 'c1', by: 'u1', at: due, text: '@[bia](pessoa:u1) ok', source: 'team' }] }), postFlow, post, people, now, zone);
  assert.match(team, /data-mention="pessoa:u1"/);
  assert.match(team, /class="mention mention-pessoa"/);
  const client = demandPanelHtml(demand({ comments: [{ id: 'c1', by: 'u1', at: due, text: '@[bia](pessoa:u1) ok', source: 'client' }] }), postFlow, post, people, now, zone);
  assert.match(client, /@\[bia\]\(pessoa:u1\) ok/);
  assert.doesNotMatch(client, /data-mention=/);
  assert.match(team, /placeholder="Escreva um comentário\. Use @ para mencionar\."/);
});

test('Painel: botões levam data-from da etapa atual; post mostra Editar post', () => {
  const html = demandPanelHtml(demand(), postFlow, post, people, now, zone);
  assert.match(html, /D-0001/);
  assert.match(html, /Post para redes/);
  assert.match(html, /<button[^>]*data-pd-move[^>]*data-from="post-redacao"[^>]*data-to="post-design"[^>]*>[^<]*Avançar para Design/);
  assert.match(html, /<button[^>]*data-pd-move[^>]*data-from="post-redacao"[^>]*data-to="post-pauta"[^>]*>[^<]*Voltar/);
  assert.match(html, /data-pd-edit-post="p1"[^>]*>[^<]*Editar post/);
  assert.match(html, /Texto do post/);
  assert.doesNotMatch(html, /Falhou ao publicar/);
  assert.match(demandPanelHtml(demand({ postFailed: true, stepId: 'post-agendado' }), postFlow, { ...post, status: 'failed', error: 'Token expirou' }, people, now, zone), /Falhou ao publicar/);
  // Sem post ligado: Criar post de novo.
  const lost = demandPanelHtml(demand({ postId: '' }), postFlow, null, people, now, zone);
  assert.match(lost, /data-pd-act="recreate-post"[^>]*>[^<]*Criar post de novo/);
  assert.doesNotMatch(lost, /Editar post/);
  // Quem tem a Produção mas não o Marketing não recebe os posts: o post existe, só não está na tela dele.
  const hidden = demandPanelHtml(demand(), postFlow, null, people, now, zone, { canEditPost: false });
  assert.doesNotMatch(hidden, /excluído|Criar post de novo/);
  assert.match(hidden, /Peça acesso ao Marketing para ver o post/);
  // Antes de Publicado não se avança à mão: só a publicação real fecha a demanda.
  const scheduled = demandPanelHtml(demand({ stepId: 'post-agendado' }), postFlow, { ...post, status: 'scheduled' }, people, now, zone);
  assert.doesNotMatch(scheduled, /data-to="post-publicado"/);
  // Demanda avulsa não tem post nem Editar post; a última etapa não tem Avançar.
  const general = demandPanelHtml(demand({ flowId: 'flow-general', stepId: 'gen-entregue', postId: '' }), generalFlow, null, people, now, zone);
  assert.doesNotMatch(general, /Editar post|Criar post de novo|Avançar para/);
  assert.match(general, /data-from="gen-entregue"[^>]*data-to="gen-aprovacao"/);
});

test('Painel: checklist com progresso, um checkbox por item e campo para novo item', () => {
  const checklist = [{ id: 'k1', text: 'Mapear WhatsApp', done: true, by: 'u1', at: due }, { id: 'k2', text: '<script>x</script>', done: false, by: '', at: '' }];
  const html = demandPanelHtml(demand({ checklist }), postFlow, post, people, now, zone);
  assert.match(html, /<h3[^>]*>Checklist/);
  assert.match(html, /1\/2/);
  assert.equal(count(html, 'data-pd-check='), 2);
  assert.match(html, /<input[^>]*data-pd-check="k1"[^>]*checked/);
  assert.doesNotMatch(html, /<input[^>]*data-pd-check="k2"[^>]*checked/);
  assert.equal(count(html, 'data-pd-act="check-remove"'), 2);
  assert.match(html, /data-pd-act="check-remove"[^>]*data-item="k2"/);
  assert.match(html, /<form[^>]*data-pd-checklist="d1"/);
  assert.doesNotMatch(html, /<script>x/);
  assert.match(html, /&lt;script&gt;x/);
  // Demanda antiga, sem o campo: mostra a lista vazia e o campo para criar o primeiro item.
  const old = demandPanelHtml(demand(), postFlow, post, people, now, zone);
  assert.match(old, /Nenhum item\./);
  assert.match(old, /data-pd-checklist="d1"/);
  assert.equal(count(old, 'data-pd-check='), 0);
});

test('Quadro: card mostra o progresso do checklist só quando há itens', () => {
  const some = [{ id: 'k1', text: 'A', done: true }, { id: 'k2', text: 'B', done: false }];
  const board = (checklist) => boardHtml(postFlow, [demand({ checklist })], people, now, zone);
  assert.match(board(some), /class="pd-card-check"[^>]*>[\s\S]*?1\/2/);
  assert.doesNotMatch(board([]), /pd-card-check/);
  assert.doesNotMatch(boardHtml(postFlow, [demand()], people, now, zone), /pd-card-check/);
  assert.match(board(some.map(item => ({ ...item, done: true }))), /class="pd-card-check is-done"/);
});

test('Lista agrupa por fase e marca atrasadas', () => {
  const rows = [
    demand({ id: 'late', code: 'D-0003', title: 'Atrasada', due: '2027-12-02T13:00:00.000Z' }),
    demand({ id: 'todo', code: 'D-0004', title: 'Na pauta', stepId: 'post-pauta' }),
    demand({ id: 'gen', code: 'D-0005', title: 'Logo', flowId: 'flow-general', stepId: 'gen-aprovacao', people: {}, postId: '' }),
    demand({ id: 'done', code: 'D-0006', title: 'Entregue', flowId: 'flow-general', stepId: 'gen-entregue', people: {}, postId: '', closedAt: due })
  ];
  const html = listHtml(flows, rows, people, {}, now, zone);
  const order = ['A fazer', 'Produzindo', 'Aprovação', 'Pronto'].map(label => html.indexOf(`>${label}<`));
  assert.ok(order.every(at => at > 0), 'as quatro fases aparecem');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'na ordem das fases');
  const rowOf = id => html.match(new RegExp(`<article class="([^"]*)" data-pd-row="${id}">((?:(?!</article>).)*)</article>`, 's'));
  assert.match(rowOf('late')[1], /is-late/);
  assert.match(rowOf('late')[2], /badge[^>]*>Atrasada</);
  assert.doesNotMatch(rowOf('todo')[1], /is-late/);
  // Pronto nunca fica atrasada.
  assert.doesNotMatch(rowOf('done')[1], /is-late/);
  // Cada linha fica no grupo da sua fase.
  assert.ok(html.indexOf('data-pd-row="todo"') < order[1] && html.indexOf('data-pd-row="late"') > order[1] && html.indexOf('data-pd-row="gen"') > order[2] && html.indexOf('data-pd-row="done"') > order[3]);
  // Filtros por pessoa, fluxo e atraso.
  const mine = listHtml(flows, rows, people, { person: 'u1' }, now, zone);
  assert.deepEqual([...mine.matchAll(/data-pd-open="([^"]+)"/g)].map(m => m[1]).sort(), ['late']);
  const general = listHtml(flows, rows, people, { flow: 'flow-general' }, now, zone);
  assert.deepEqual([...general.matchAll(/data-pd-open="([^"]+)"/g)].map(m => m[1]).sort(), ['done', 'gen']);
  const onlyLate = listHtml(flows, rows, people, { late: true }, now, zone);
  assert.deepEqual([...onlyLate.matchAll(/data-pd-open="([^"]+)"/g)].map(m => m[1]), ['late']);
});

test('Equipe: uma linha por fluxo e uma coluna por etapa, com a pessoa escolhida', () => {
  const html = teamHtml(flows, { owner: 'u1', flows: { 'flow-post': { 'post-design': 'u1' } } }, people);
  // Na fase Pronto não há pessoa da vez, então essas etapas não entram.
  for (const flow of flows) for (const step of flow.steps) {
    if (step.phase === 'done') assert.doesNotMatch(html, new RegExp(`name="${flow.id}:${step.id}"`));
    else assert.match(html, new RegExp(`name="${flow.id}:${step.id}"`));
  }
  assert.match(html, /name="flow-post:post-design"[^>]*>(?:(?!<\/select>).)*<option value="u1" selected>/s);
  assert.match(html, /name="owner"[^>]*>(?:(?!<\/select>).)*<option value="u1" selected>/s);
});

test('Planejar o mês: prévia com títulos editáveis, aviso do que já existe e do que passou', () => {
  const preview = { items: [{ date: '2027-12-07', due, title: 'Post 1 · 07/12', people: { 'post-design': 'u1' } }], skippedPast: 2, existingInMonth: 3, problem: '' };
  const html = planFormHtml(flows, [{ id: 'a1', name: '<b>Loja</b>', platform: 'instagram', status: 'connected' }], preview, { flowId: 'flow-post', month: '2027-12' }, people);
  assert.match(html, /name="title-0"[^>]*value="Post 1 · 07\/12"/);
  assert.match(html, /3 demandas deste cliente já caem neste mês/);
  assert.match(html, /2 datas já passaram/);
  assert.match(html, /&lt;b&gt;Loja&lt;\/b&gt;/);
  assert.match(html, /<option value="flow-post" selected>/);
  assert.match(html, /data-pd-act="plan-create"/);
  const blocked = planFormHtml(flows, [], { items: [], skippedPast: 0, existingInMonth: 0, problem: 'Escolha os dias do mês.' }, { flowId: 'flow-general' }, people);
  assert.match(blocked, /Escolha os dias do mês\./);
  assert.match(blocked, /data-pd-act="plan-create"[^>]*disabled/);
  // Redes só nos fluxos de post.
  assert.doesNotMatch(blocked, /name="account"/);
});

test('Planejar o mês: lote repetido (outra aba) pergunta; confirmado, reenvia o mesmo lote com confirm', async t => {
  // Liga o handler real a um documento mínimo: o resto da suíte roda no mesmo processo, então os globais voltam no fim.
  const saved = Object.fromEntries(['document', 'location'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => { for (const [key, d] of Object.entries(saved)) if (d) Object.defineProperty(globalThis, key, d); else delete globalThis[key]; });
  const handlers = {}, sent = [], asked = [], messages = [];
  const fake = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  fake('document', { addEventListener: (type, fn) => { handlers[type] = fn; } });
  fake('location', { hash: '#production/plan' });
  let answer = false, reloaded = 0;
  const c = { view: 'production', workspace: 'demo', s: { productionFlows: flows, socialAccounts: [] } };
  installProduction({ c, url: path => path, dialog() {}, close() {}, render() {},
    api: async () => { reloaded++; return { state: c.s, metrics: {} }; },
    flash: (message, error) => messages.push((error ? 'ERRO ' : 'ok ') + message),
    ask: async (title, options) => { asked.push(`${title} | ${options.text}`); return answer; },
    mutate: async command => {
      sent.push(structuredClone(command));
      if (command.data.confirm !== true) throw Object.assign(new Error('2 destas datas já têm uma demanda deste fluxo.'), { status: 409, code: 'PLAN_REPEATED' });
      return ['d1', 'd2'];
    } });
  const status = { textContent: '' };
  const button = { dataset: { pdAct: 'plan-create' }, disabled: false, hasAttribute: () => false, closest: selector => (selector === 'form' ? { querySelector: () => status } : button) };
  // Recusado na pergunta: nada é reenviado, o botão volta e a tela não recarrega como num 409 comum.
  await handlers.click({ target: button });
  assert.equal(sent.length, 1);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /2 destas datas/);
  assert.equal(button.disabled, false);
  assert.equal(reloaded, 0);
  assert.equal(location.hash, '#production/plan');
  // Confirmado: o mesmo batchId vai de novo, agora com confirm.
  answer = true;
  await handlers.click({ target: button });
  assert.equal(sent.length, 3);
  assert.equal(sent[2].data.confirm, true);
  assert.equal(sent[2].data.batchId, sent[0].data.batchId);
  assert.equal(location.hash, '#production');
  assert.deepEqual(messages, ['ok 2 demanda(s) criada(s).']);
});

test('Quadro: colunas com no mínimo 272px e rolagem para o lado em vez de espremer', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../ui/production.css', import.meta.url), 'utf8');
  const rule = css.match(/\.pd-board \.pd-col \{([^}]*)\}/)?.[1] || '';
  assert.match(rule, /flex: 1 0 272px/, 'cresce com espaço sobrando e nunca encolhe abaixo de 272px');
  assert.match(rule, /min-width: 272px/);
  assert.match(rule, /max-width: 360px/, 'sem esticar os cartões em tela larga');
  const shared = await readFile(new URL('../ui/graao.css', import.meta.url), 'utf8');
  assert.match(shared, /\.kanban\{[^}]*overflow-x:auto/, 'o quadro rola para o lado quando as colunas não cabem');
});
