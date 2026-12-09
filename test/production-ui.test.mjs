import test from 'node:test';
import assert from 'node:assert/strict';
import { presetFlows } from '../ui/production-data.js';
import { boardHtml, demandPanelHtml, demandToFetch, installProduction, listHtml, missingDemandHtml, panelSpot, planFormHtml, restorePanelSpot, teamHtml } from '../ui/production.js';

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

test('Painel: etapas do fluxo e barra de ação', () => {
  const html = demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'u1' });
  assert.match(html, /<li[^>]*class="[^"]*is-current[^"]*"[^>]*aria-current="step"[^>]*>[\s\S]*?Redação/);
  assert.equal(count(html, 'aria-current="step"'), 1);
  assert.match(html, /<li[^>]*class="[^"]*is-done[^"]*"[^>]*>[\s\S]*?Pauta/);
  assert.match(html, /Sua vez/);
  const owner = demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'owner' });
  assert.doesNotMatch(owner, /Sua vez/);
  assert.match(owner, /Vez de <b>Bia Lima<\/b>/);
  assert.doesNotMatch(html, /pd-facts/);
  // Título longo quebra linha em vez de sumir atrás de "…": é uma área de texto de uma linha que cresce.
  assert.match(html, /<textarea[^>]*data-pd-prop="title"[^>]*data-saved="Post de Natal"[^>]*>Post de Natal<\/textarea>/);
  // Atrasada na barra: prazo da etapa no passado.
  assert.match(demandPanelHtml(demand({ due: '2027-11-20T13:00:00.000Z' }), postFlow, post, people, now, zone), /pd-actionbar[\s\S]*Atrasada/);
  // Fluxo removido: abre sem erro, sem etapas.
  const orphan = demandPanelHtml(demand({ flowId: 'sumiu' }), undefined, null, people, now, zone);
  assert.match(orphan, /Fluxo removido/);
  assert.equal(count(orphan, 'aria-current="step"'), 0);
});

test('Painel: propriedades salvam por campo, sem Salvar alterações', () => {
  const html = demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'owner' });
  assert.doesNotMatch(html, /data-pd-edit=|Salvar alterações/);
  assert.match(html, /<select[^>]*data-pd-prop="owner"/);
  assert.match(html, /type="datetime-local"[^>]*data-pd-prop="due"[^>]*data-saved="2027-12-15T10:00"|data-pd-prop="due"[^>]*data-saved="2027-12-15T10:00"/);
  const nonDone = postFlow.steps.filter(s => s.phase !== 'done').length;
  assert.equal(count(html, 'data-pd-prop="people"'), nonDone);
  assert.match(html, /data-pd-act="delete"/);
  const other = demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'u1' });
  assert.doesNotMatch(other, /data-pd-prop="owner"/);
  assert.match(other, /pd-prop-text[^>]*>Dona Ana/);
  assert.doesNotMatch(other, /data-pd-act="delete"/);
  assert.match(demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'owner', panel: { saved: 'owner' } }), /data-pd-saved="owner"[^>]*>Salvo/);
});

test('Painel: salvar um campo manda só ele; people vai inteiro; erro volta o valor', async t => {
  const c = { view: 'production', workspace: 'demo', demandId: 'd1', s: { productionFlows: flows, demands: [demand()], profile: {} } };
  let refuse = false;
  const { handlers, sent, messages, renders } = installFake(t, { c, mutate: command => { if (refuse) throw new Error('Data recusada'); return command.id; } });
  await handlers.change({ target: field('owner', 'u1') });
  assert.deepEqual(sent.at(-1), { type: 'demand-save', id: 'd1', data: { owner: 'u1' } });
  // Pessoa por etapa: o servidor troca o mapa todo, então vai o mapa inteiro, só com as etapas preenchidas.
  const panel = { querySelectorAll: () => [field('people', 'u1', { name: 'person:post-redacao' }), field('people', '', { name: 'person:post-design' })] };
  await handlers.change({ target: field('people', 'u1', { name: 'person:post-redacao', panel }) });
  assert.deepEqual(sent.at(-1).data, { people: { 'post-redacao': 'u1' } });
  // Data igual à gravada: sair do campo não manda nada.
  const before = sent.length;
  await handlers.focusout({ target: field('due', '2027-12-15T10:00', { saved: '2027-12-15T10:00' }) });
  assert.equal(sent.length, before);
  // Recusada: a mensagem aparece e a tela redesenha com o valor gravado.
  refuse = true;
  const drawn = renders();
  await handlers.focusout({ target: field('due', '2027-12-20T10:00', { saved: '2027-12-15T10:00' }) });
  assert.equal(sent.at(-1).data.due, '2027-12-20T13:00:00.000Z');
  assert.deepEqual(messages, ['ERRO Data recusada']);
  assert.ok(renders() > drawn);
});

test('Painel: briefing em leitura e em edição com rascunho', () => {
  const read = demandPanelHtml(demand({ briefing: 'Linha 1\n<b>2</b>' }), postFlow, post, people, now, zone);
  assert.match(read, /pd-briefing[\s\S]*Linha 1\n&lt;b&gt;2/);
  assert.match(read, /data-pd-act="briefing-edit"[^>]*>Editar/);
  assert.doesNotMatch(read, /data-pd-briefing=/);
  assert.match(demandPanelHtml(demand(), postFlow, post, people, now, zone), /Sem briefing ainda\.[\s\S]*Escrever briefing/);
  // Em edição, a área de texto mostra o rascunho (o que está sendo digitado), não o texto gravado.
  const editing = demandPanelHtml(demand({ briefing: 'gravado' }), postFlow, post, people, now, zone, { panel: { briefingEdit: true, briefingDraft: 'digitando' } });
  assert.match(editing, /<form[^>]*data-pd-briefing="d1"/);
  assert.match(editing, /<textarea[^>]*id="pd-briefing-text"[^>]*>digitando<\/textarea>/);
  assert.match(editing, /data-pd-act="briefing-cancel"[^>]*>Cancelar/);
  assert.doesNotMatch(editing, /data-pd-act="briefing-edit"/);
});

test('Painel: Esc no título e no briefing não fecha o painel', async t => {
  const c = { view: 'production', workspace: 'demo', demandId: 'd1', s: { productionFlows: flows, demands: [demand()], profile: {} } };
  const { handlers } = installFake(t, { c });
  const title = field('title', 'B', { saved: 'A' });
  handlers.keydown({ key: 'Escape', target: title, preventDefault() {} });
  assert.equal(title.value, 'A');
  assert.equal(location.hash, '#production/d1');
  handlers.keydown({ key: 'Escape', target: { matches: () => false, closest: selector => (selector === '[data-pd-briefing]' ? {} : null) }, preventDefault() {} });
  assert.equal(location.hash, '#production/d1');
  // Fora deles, Esc fecha como antes.
  handlers.keydown({ key: 'Escape', target: { matches: () => false, closest: () => null }, preventDefault() {} });
  assert.equal(location.hash, '#production');
});

test('Painel: o "Salvo" some sozinho, sem redesenhar a tela', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = { view: 'production', workspace: 'demo', demandId: 'd1', s: { productionFlows: flows, demands: [demand()], profile: {} } };
  const { handlers, renders } = installFake(t, { c });
  const mark = { textContent: 'Salvo' };
  document.querySelectorAll = selector => (selector === '[data-pd-saved="owner"]' ? [mark] : []);
  await handlers.change({ target: field('owner', 'u1') });
  const drawn = renders();
  t.mock.timers.tick(2000);
  // Redesenhar de novo tirava o foco e a rolagem de quem já estava em outro campo.
  assert.equal(renders(), drawn);
  assert.equal(mark.textContent, '');
});

test('Painel: o título também mostra "Salvo"', () => {
  const html = demandPanelHtml(demand(), postFlow, post, people, now, zone, { panel: { saved: 'title' } });
  assert.match(html, /pd-panel-head[\s\S]*data-pd-saved="title"[^>]*>Salvo/);
  assert.match(demandPanelHtml(demand(), postFlow, post, people, now, zone), /data-pd-saved="title"[^>]*><\/span>/);
});

test('Painel: redesenhar guarda o foco, o que está sendo digitado e a rolagem; a etapa atual fica à vista', () => {
  const before = fakePanelDom({ scroll: 420, attachOpen: true });
  const title = before.field({ dataset: { pdProp: 'title', saved: 'Antigo' }, value: 'Novo títu', selectionStart: 4, selectionEnd: 9 });
  before.focus(title);
  const spot = panelSpot(before.doc);

  const after = fakePanelDom({ steps: { left: 0, width: 300, currentLeft: 500, currentWidth: 100 } });
  const newTitle = after.field({ dataset: { pdProp: 'title', saved: 'Antigo' }, value: 'Antigo' });
  restorePanelSpot(after.doc, spot);
  assert.equal(after.body.scrollTop, 420);
  assert.equal(after.body.behavior, 'instant');
  assert.equal(after.attach.open, true);
  assert.equal(after.doc.activeElement, newTitle);
  // O título não tem rascunho: o que a pessoa digitava (ainda não salvo) volta, com o cursor no mesmo lugar.
  assert.equal(newTitle.value, 'Novo títu');
  assert.deepEqual(newTitle.selection, [4, 9]);
  // No celular o fluxo de post passa da largura: a etapa atual vai para o meio da fileira.
  assert.equal(after.steps.scrollLeft, 400);
  assert.equal(after.steps.behavior, 'instant');

  // Campo sem valor gravado (o do checklist, que esvazia depois de adicionar): volta o foco, não o texto antigo.
  const typing = fakePanelDom();
  typing.focus(typing.field({ id: 'pd-check-text', value: 'Item' }));
  const emptied = fakePanelDom(), check = emptied.field({ id: 'pd-check-text', value: '' });
  restorePanelSpot(emptied.doc, panelSpot(typing.doc));
  assert.equal(emptied.doc.activeElement, check);
  assert.equal(check.value, '');

  // Select do app (g-select): o foco estava no botão; volta para o botão do mesmo select no desenho novo.
  const picking = fakePanelDom(), people = picking.field({ name: 'person:post-design', dataset: { pdProp: 'people' }, value: 'u1', select: true });
  picking.focus(people.trigger);
  const redrawn = fakePanelDom(), samePeople = redrawn.field({ name: 'person:post-design', dataset: { pdProp: 'people' }, value: 'u1', select: true });
  redrawn.field({ name: 'person:post-redacao', dataset: { pdProp: 'people' }, value: '', select: true });
  restorePanelSpot(redrawn.doc, panelSpot(picking.doc));
  assert.equal(redrawn.doc.activeElement, samePeople.trigger);

  // Outra demanda ou painel aberto agora: não leva foco nem rolagem, mas centra a etapa atual.
  const other = fakePanelDom({ id: 'd2', steps: { left: 0, width: 300, currentLeft: 500, currentWidth: 100 } });
  restorePanelSpot(other.doc, spot);
  assert.equal(other.body.scrollTop, 0);
  assert.equal(other.doc.activeElement, null);
  assert.equal(other.steps.scrollLeft, 400);
  restorePanelSpot(fakePanelDom().doc, null);
  assert.equal(panelSpot({ querySelector: () => null, activeElement: null }), null);
});

test('Painel: atividade junta comentários e histórico, do mais novo para o mais antigo', () => {
  const comments = [{ id: 'c1', by: 'u1', at: '2027-12-01T10:00:00.000Z', text: 'Oi', source: 'team' }, { id: 'c2', by: 'u1', at: '2027-12-01T12:00:00.000Z', text: 'Do cliente', source: 'client' }];
  const history = [{ at: '2027-12-01T11:00:00.000Z', by: 'owner', from: 'post-pauta', to: 'post-redacao', note: '' }];
  const html = demandPanelHtml(demand({ comments, history }), postFlow, post, people, now, zone, { panel: { commentDraft: 'rascunho' } });
  assert.ok(html.indexOf('Do cliente') < html.indexOf('pd-feed-event') && html.indexOf('pd-feed-event') < html.indexOf('>Oi<'));
  assert.match(html, /pd-feed-event[\s\S]*?Pauta → Redação/);
  assert.match(html, /pd-feed-comment[\s\S]*Cliente/);
  assert.match(html, /id="pd-comment-text"[^>]*>rascunho<\/textarea>/);
  assert.doesNotMatch(html, /pd-history|pd-comments/);
  assert.match(html, /<details class="pd-attach">[\s\S]*data-pd-file="d1"/);
  assert.match(demandPanelHtml(demand(), postFlow, post, people, now, zone), /Nenhuma atividade\./);
  const many = Array.from({ length: 25 }, (_, i) => ({ id: `c${i}`, by: 'u1', at: new Date(now - i * 6e4).toISOString(), text: `n${i}`, source: 'team' }));
  const first = demandPanelHtml(demand({ comments: many }), postFlow, post, people, now, zone);
  assert.match(first, /data-pd-act="activity-all"[^>]*>Ver tudo \(25\)/);
  assert.equal(count(first, 'pd-feed-comment'), 20);
  assert.equal(count(demandPanelHtml(demand({ comments: many }), postFlow, post, people, now, zone, { panel: { activityAll: true } }), 'pd-feed-comment'), 25);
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

/** Liga installProduction a um document/location falsos. O resto da suíte roda no mesmo processo: os globais voltam no fim. */
function installFake(t, { c, mutate, hash = '#production/d1' }) {
  const saved = Object.fromEntries(['document', 'location'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => { for (const [key, d] of Object.entries(saved)) if (d) Object.defineProperty(globalThis, key, d); else delete globalThis[key]; });
  const handlers = {}, sent = [], messages = [];
  let renders = 0;
  const fake = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  fake('document', { addEventListener: (type, fn) => { handlers[type] = fn; }, querySelector: () => null, getElementById: () => null });
  fake('location', { hash });
  installProduction({ c, url: path => path, dialog() {}, close() {}, render: () => { renders++; }, api: async () => ({ state: c.s, metrics: {} }),
    flash: (message, error) => messages.push((error ? 'ERRO ' : 'ok ') + message), ask: async () => true,
    mutate: async command => { sent.push(structuredClone(command)); return mutate ? mutate(command) : command.id; } });
  return { handlers, sent, messages, renders: () => renders };
}

/** Um campo de propriedade do painel (data-pd-prop), do jeito que os ouvintes o leem. */
function field(prop, value, extra = {}) {
  return { value, name: extra.name || '', dataset: { pdProp: prop, ...(extra.saved !== undefined && { saved: extra.saved }) },
    matches: selector => selector === '[data-pd-prop]' || selector === `[data-pd-prop="${prop}"]`,
    closest: selector => (selector === '[data-pd-panel]' ? extra.panel || null : null), blur() {} };
}

/**
 * Um painel desenhado, só com o que panelSpot e restorePanelSpot leem: campos (com o g-select do app em volta dos
 * selects), a área que rola, o "Anexar arquivo" e a fileira de etapas com as medidas da tela.
 */
function fakePanelDom({ id = 'd1', scroll = 0, attachOpen = false, steps } = {}) {
  const fields = [], triggers = [];
  // O app rola com scroll-behavior: smooth; voltar ao lugar tem de ser instantâneo, sem animação.
  const scrollTo = target => ({ top, left, behavior }) => Object.assign(target, top !== undefined && { scrollTop: top }, left !== undefined && { scrollLeft: left }, { behavior });
  const body = { scrollTop: scroll, behavior: '' }, attach = { open: attachOpen };
  body.scrollTo = scrollTo(body);
  const current = steps && { getBoundingClientRect: () => ({ left: steps.currentLeft, width: steps.currentWidth }) };
  const row = steps && { scrollLeft: 0, behavior: '', clientWidth: steps.width, getBoundingClientRect: () => ({ left: steps.left, width: steps.width }),
    querySelector: selector => (selector === '[aria-current="step"]' ? current : null) };
  if (row) row.scrollTo = scrollTo(row);
  const panel = { dataset: { pdPanel: id }, contains: el => fields.includes(el) || triggers.includes(el),
    querySelector: selector => ({ '.pd-panel-body': body, '.pd-attach': attach, '.pd-steps': row })[selector] || null,
    querySelectorAll: selector => (selector === 'input, textarea, select' ? fields : []) };
  const doc = { activeElement: null, querySelector: selector => (selector === '[data-pd-panel]' ? panel : null) };
  const field = ({ select, ...spec }) => {
    const el = { id: '', name: '', dataset: {}, selection: null, ...spec, focus() { doc.activeElement = el; } };
    if (!select) el.setSelectionRange = (start, end) => { el.selection = [start, end]; };
    const wrap = select && { querySelector: selector => (selector === 'select' ? el : selector === '.g-select-trigger' ? el.trigger : null) };
    el.closest = selector => (selector === '.g-select' ? wrap || null : null);
    if (select) { el.trigger = { focus() { doc.activeElement = el.trigger; }, closest: selector => (selector === '.g-select' ? wrap : null) }; triggers.push(el.trigger); }
    fields.push(el);
    return el;
  };
  return { doc, body, attach, steps: row, field, focus: el => { doc.activeElement = el; } };
}

// O Abrir de uma demanda criada pelo chat na mesma subconta só troca o #: o estado carregado é de antes dela, e o painel
// dizia "Demanda não encontrada" (3/12/2026). Antes disso a subconta é lida de novo, uma vez por demanda.
test('demanda fora do estado carregado: lê a subconta de novo uma vez antes de dizer que não existe', () => {
  const c = { demandId: 'd9', s: { demands: [demand()] } };
  assert.equal(demandToFetch(c), true, 'd9 não está no estado: vale reler');
  assert.equal(demandToFetch({ ...c, demandFetched: 'd9' }), false, 'já releu para d9: não relê de novo');
  assert.equal(demandToFetch({ ...c, demandId: 'd1' }), false, 'd1 está no estado');
  assert.equal(demandToFetch({ ...c, demandId: '' }), false, 'sem demanda aberta');
  assert.equal(demandToFetch({ demandId: 'd9', s: {} }), true, 'subconta sem demandas ainda');

  const loading = missingDemandHtml(true);
  assert.match(loading, /Abrindo a demanda…/);
  assert.match(loading, /aria-busy="true"/);
  assert.doesNotMatch(loading, /não encontrada/);
  const missing = missingDemandHtml(false);
  assert.match(missing, /Demanda não encontrada/);
  assert.match(missing, /Ela pode ter sido excluída\./);
  for (const html of [loading, missing]) assert.match(html, /data-pd-close/, 'dá para fechar o painel');
});

// Mover um cartão e adicionar um item ao checklist esperavam a volta do servidor (segundos) para aparecer (8/12/2026).
test('Mover e checklist aparecem na hora, sobrevivem à resposta de outro pedido e voltam se o servidor recusar', async t => {
  const c = { view: 'production', workspace: 'demo', demandId: 'd1', s: { productionFlows: flows, demands: [demand({ checklist: [] })], profile: {} } };
  const calls = [];
  const { handlers, messages } = installFake(t, { c, mutate: command => new Promise((resolve, reject) => calls.push({ command, resolve, reject })) });
  document.querySelectorAll = () => [];
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const select = to => ({ value: to, dataset: { from: c.s.demands[0].stepId }, disabled: false, matches: selector => selector === '[data-pd-move-to]' });
  const form = { matches: selector => selector !== '[data-pd-plan]' && selector.includes('[data-pd-checklist]'), elements: { text: { value: ' Revisar legenda ' } }, querySelector: () => ({ textContent: '' }) };

  handlers.change({ target: select('post-design') });
  assert.equal(c.s.demands[0].stepId, 'post-design', 'o cartão muda de coluna antes da resposta');
  void handlers.submit({ target: form, preventDefault() {} });
  await flush();
  assert.deepEqual(c.s.demands[0].checklist.map(item => [item.text, item.pending]), [['Revisar legenda', true]], 'o item aparece na hora, ainda sem marcar');
  assert.deepEqual(calls.map(call => call.command.type), ['demand-move', 'demand-checklist']);

  // A resposta do movimento não conhece o item (ainda a caminho): ele continua na tela.
  const server = structuredClone(c.s);
  server.demands[0].checklist = [];
  c.s = server;
  calls[0].resolve('d1');
  await flush();
  assert.equal(c.s.demands[0].stepId, 'post-design');
  assert.equal(c.s.demands[0].checklist.length, 1);

  // Recusado: o item sai e a mensagem aparece.
  calls[1].reject(new Error('O checklist já tem 30 itens, o máximo.'));
  await flush();
  assert.deepEqual(c.s.demands[0].checklist, []);
  assert.ok(messages.includes('ERRO O checklist já tem 30 itens, o máximo.'));

  // Movimento recusado: o cartão volta para a etapa de antes.
  handlers.change({ target: select('post-revisao') });
  assert.equal(c.s.demands[0].stepId, 'post-revisao');
  calls[2].reject(new Error('Escolha a rede do post antes.'));
  await flush();
  assert.equal(c.s.demands[0].stepId, 'post-design');
  assert.ok(messages.includes('ERRO Escolha a rede do post antes.'));
});
