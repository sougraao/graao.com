// Produção da subconta (spec 11.2): quadro por fluxo, lista por fase, equipe padrão, Planejar o mês e o painel da
// demanda. As funções *Html são puras (testadas sem DOM); installProduction liga os ouvintes, que só agem em #production.
// Toda regra de permissão é conferida no servidor: a tela só esconde o que a pessoa não pode usar.
import { icon } from './icons.js';
import { h, pageShell } from './screens.js';
import { ask as askUser } from './ask.js';
import { attachMentionInput } from './mention-input.js';
import { installMentions, mentionHtml } from './mentions.js';
import { network, statusLabel, statusTone, zonedIso, zonedParts } from './social-data.js';
import { approval, approvalTabHtml, demandApprovalHtml, installApproval, loadApproval } from './production-approval.js';
import { planPreview, productionMarkers, productionPhases, stepDeadlines, stepOf, turnOf } from './production-data.js';

export const productionTabs = ['board', 'list', 'team', 'plan', 'client'];
const phaseName = Object.fromEntries(productionPhases);
const markerName = Object.fromEntries(productionMarkers);
const markerIcon = { client_approval: 'users', scheduled: 'clock', published: 'send' };
const weekdayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const OWNER = 'owner';

const pad = n => String(n).padStart(2, '0');
const dayMonth = (iso, zone) => { if (!iso) return '—'; const p = zonedParts(iso, zone); return `${pad(p.d)}/${pad(p.m)}`; };
const dateTime = (iso, zone) => { if (!iso) return '—'; const p = zonedParts(iso, zone); return `${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.mi)}`; };
const wallValue = (iso, zone) => { if (!iso) return ''; const p = zonedParts(iso, zone); return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`; };
const fromWall = (value, zone) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value || ''));
  return m ? zonedIso({ y: +m[1], m: +m[2], d: +m[3], h: +m[4], mi: +m[5] }, zone) : '';
};
const option = (value, label, selected) => `<option value="${h(value)}"${selected ? ' selected' : ''}>${h(label)}</option>`;
const peopleOptions = (people, current, empty) => `${option('', empty, !current)}${people.map(p => option(p.id, p.name, p.id === current)).join('')}`;
const flowOf = (flows, id) => (flows || []).find(f => f.id === id);
const badgeHtml = (text, tone = '') => `<span class="badge ${tone}">${h(text)}</span>`;

/** Nome de quem aparece numa demanda: pessoa da lista, o dono da agência, um rótulo (ex.: "Fluxos da agência") ou alguém que saiu. */
function nameOf(people, id) {
  const found = (people || []).find(p => p.id === id);
  if (found) return found.name;
  if (id === OWNER) return 'Dono da agência';
  if (!id) return '—';
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id) ? 'Pessoa sem acesso' : id;
}

/** A pessoa da vez como a tela mostra: quem saiu da lista (perdeu a Produção) dá lugar ao dono, como no índice (spec 6.3). */
function turnPerson(demand, flow, people) {
  const id = turnOf(demand, flow);
  if (!id || (people || []).some(p => p.id === id)) return id;
  return (people || []).some(p => p.id === demand.owner) ? demand.owner : OWNER;
}

const stepDue = (demand, flow, zone) => (flow && demand.due ? stepDeadlines(flow, demand.due, zone)[demand.stepId] : '') || demand.due || '';
/** Atrasada: o prazo da etapa atual já passou e a fase não é Pronto (spec 5.3). */
function isLate(demand, flow, nowMs, zone) {
  const step = stepOf(flow, demand.stepId);
  if (!step || step.phase === 'done') return false;
  const at = Date.parse(stepDue(demand, flow, zone));
  return Number.isFinite(at) && at < nowMs;
}

/** Itens feitos e total do checklist. Demanda gravada antes do checklist não tem o campo: conta como vazio. */
function checkProgress(demand) {
  const list = Array.isArray(demand.checklist) ? demand.checklist : [];
  return { list, done: list.filter(item => item.done).length, total: list.length };
}

// ---- Quadro ---------------------------------------------------------------------------------------

function card(demand, flow, people, nowMs, zone) {
  const late = isLate(demand, flow, nowMs, zone), who = turnPerson(demand, flow, people), { done, total } = checkProgress(demand);
  // Na etapa de aprovação, o cartão diz se o link já foi para o cliente.
  const sent = stepOf(flow, demand.stepId)?.phase === 'approval' && Boolean(demand.sentToClientAt || demand.clientApproval?.late);
  return `<article class="deal pd-card${late ? ' is-late' : ''}" draggable="true" data-pd-drag="${h(demand.id)}" data-pd-from="${h(demand.stepId)}">
    <button type="button" class="pd-card-title" data-pd-open="${h(demand.id)}"><small>${h(demand.code)}</small><span>${h(demand.title)}</span></button>
    ${total ? `<div class="pd-card-check${done === total ? ' is-done' : ''}" title="Checklist: ${done} de ${total} feitos">${icon('check', 13)}<span>${done}/${total}</span><i aria-hidden="true"><b style="width:${Math.round(done / total * 100)}%"></b></i></div>` : ''}
    <div class="pd-card-meta"><span class="pd-who">${who ? h(nameOf(people, who)) : 'Ninguém'}</span><span class="pd-due">${icon('clock', 13)} ${dayMonth(stepDue(demand, flow, zone), zone)}</span></div>
    ${late || demand.postFailed || sent ? `<div class="pd-card-flags">${late ? badgeHtml('Atrasada', 'red') : ''}${demand.postFailed ? badgeHtml('Falhou ao publicar', 'red') : ''}${sent ? badgeHtml(demand.clientApproval?.late ? 'Aprovado fora do horário' : 'Enviado ao cliente', demand.clientApproval?.late ? 'red' : 'amber') : ''}</div>` : ''}
  </article>`;
}

/** Uma coluna por etapa do fluxo. Colunas com marca levam ícone; Publicado não aceita soltar (só a publicação real fecha). */
export function boardHtml(flow, demands, people, nowMs = Date.now(), zone = 'America/Sao_Paulo') {
  if (!flow) return '<div class="empty"><strong>Nenhum fluxo nesta subconta</strong><p>Os fluxos de produção vêm da agência.</p></div>';
  const mine = (demands || []).filter(d => d.flowId === flow.id);
  return `<div class="kanban pd-board">${flow.steps.map(step => {
    const cards = mine.filter(d => d.stepId === step.id).sort((a, b) => String(a.due).localeCompare(String(b.due)));
    const marker = step.marker ? `<span class="pd-marker" data-pd-marker="${h(step.marker)}" title="${h(markerName[step.marker])}">${icon(markerIcon[step.marker], 14)}</span>` : '';
    return `<section class="kanban-col pd-col phase-${h(step.phase)}" data-pd-col="${h(step.id)}" data-pd-drop="${step.marker === 'published' ? 'no' : h(step.id)}">
      <div class="kanban-head"><h2>${marker}<strong class="pd-step-name" title="${h(step.name)}">${h(step.name)}</strong><span>${cards.length}</span></h2><b>${h(phaseName[step.phase] || '')}</b></div>
      <div class="kanban-cards">${cards.map(d => card(d, flow, people, nowMs, zone)).join('') || `<p class="kanban-empty">${step.marker === 'published' ? 'Entra aqui quando o post sai.' : 'Nada nesta etapa.'}</p>`}</div>
    </section>`;
  }).join('')}</div>`;
}

// ---- Lista ----------------------------------------------------------------------------------------

/** Todos os fluxos, agrupados por fase, com filtros por pessoa da vez, fluxo e atraso. Pronto mostra as 100 mais recentes. */
export function listHtml(flows, demands, people, filters = {}, nowMs = Date.now(), zone = 'America/Sao_Paulo') {
  const f = filters || {};
  const rows = (demands || []).map(d => {
    const flow = flowOf(flows, d.flowId), step = stepOf(flow, d.stepId);
    return { d, flow, step, phase: step?.phase || 'todo', late: isLate(d, flow, nowMs, zone), who: turnPerson(d, flow, people) };
  }).filter(r => (!f.person || r.who === f.person) && (!f.flow || r.d.flowId === f.flow) && (!f.late || r.late));
  const filterBar = `<div class="pd-filters">
    <label>Pessoa da vez<select data-pd-filter="person">${peopleOptions(people, f.person, 'Todas')}</select></label>
    <label>Fluxo<select data-pd-filter="flow">${option('', 'Todos', !f.flow)}${(flows || []).map(fl => option(fl.id, fl.name, fl.id === f.flow)).join('')}</select></label>
    <label class="pd-check"><input type="checkbox" data-pd-filter="late"${f.late ? ' checked' : ''}> Só atrasadas</label>
  </div>`;
  const groups = productionPhases.map(([phase, label]) => {
    let list = rows.filter(r => r.phase === phase);
    list = phase === 'done'
      ? list.sort((a, b) => String(b.d.closedAt || b.d.updated).localeCompare(String(a.d.closedAt || a.d.updated))).slice(0, 100)
      : list.sort((a, b) => String(stepDue(a.d, a.flow, zone)).localeCompare(String(stepDue(b.d, b.flow, zone))));
    return `<section class="surface pd-group phase-${phase}"><h2><span>${label}</span><b>${list.length}</b></h2>
      ${list.map(r => `<article class="pd-row${r.late ? ' is-late' : ''}" data-pd-row="${h(r.d.id)}"><button type="button" class="pd-row-main" data-pd-open="${h(r.d.id)}"><small>${h(r.d.code)}</small><span>${h(r.d.title)}</span></button>
        <span class="pd-row-flow">${h(r.flow?.name || 'Fluxo removido')}</span><span class="pd-row-step">${h(r.step?.name || '—')}</span><span class="pd-row-who">${r.who ? h(nameOf(people, r.who)) : '—'}</span>
        <span class="pd-row-due">${phase === 'done' ? 'Pronto' : dayMonth(stepDue(r.d, r.flow, zone), zone)}${r.late ? ` ${badgeHtml('Atrasada', 'red')}` : ''}</span></article>`).join('') || '<p class="dim pd-none">Nenhuma demanda.</p>'}
    </section>`;
  }).join('');
  return `${filterBar}<div class="pd-groups">${groups}</div>`;
}

// ---- Equipe ---------------------------------------------------------------------------------------

/** Equipe padrão (spec 6.2): o dono e uma pessoa por etapa de cada fluxo. Etapas da fase Pronto não têm vez. */
export function teamHtml(flows, team, people) {
  const t = team || {};
  return `<form class="pd-team" data-pd-team>
    <p class="dim">Toda demanda nova copia a equipe do seu fluxo. Mudar a equipe não mexe nas demandas que já existem.</p>
    <section class="surface pd-team-card">
      <header><h2 id="pd-team-owner">Dono padrão das demandas</h2><p class="dim">Responde pela demanda e faz as etapas marcadas como “O dono”.</p></header>
      <div class="pd-team-owner"><select name="owner" aria-labelledby="pd-team-owner">${peopleOptions(people, t.owner, 'Quem criar a demanda')}</select></div>
    </section>
    ${(flows || []).filter(f => !f.archived).map(flow => `<section class="surface pd-team-card pd-team-flow"><header><h2>${h(flow.name)}</h2></header><div class="pd-team-grid">
      ${flow.steps.filter(s => s.phase !== 'done').map(step => `<label>${h(step.name)}<select name="${h(flow.id)}:${h(step.id)}">${peopleOptions(people, t.flows?.[flow.id]?.[step.id], 'O dono')}</select></label>`).join('')}
    </div></section>`).join('')}
    <div class="pd-team-actions"><button class="primary">Salvar equipe</button><p class="form-status" role="alert"></p></div>
  </form>`;
}

// ---- Painel da demanda ----------------------------------------------------------------------------

function postSection(demand, post, opts) {
  // Sem o Marketing a tela não recebe os posts (authorization.mjs): o post existe, só não é desta pessoa ver.
  if (demand.postId && !post && opts.canEditPost === false) return `<section class="pd-section pd-post"><h3>Post</h3>
    <p class="dim">Peça acesso ao Marketing para ver o post desta demanda.</p></section>`;
  if (!demand.postId || !post) return `<section class="pd-section pd-post is-missing"><h3>Post</h3>
    <p class="dim">O post desta demanda foi excluído do planejador.</p>
    <button type="button" class="secondary" data-pd-act="recreate-post" data-id="${h(demand.id)}">Criar post de novo</button></section>`;
  const accounts = (post.accountIds || []).map(id => (opts.accounts || []).find(a => a.id === id)).filter(Boolean);
  return `<section class="pd-section pd-post"><h3>Post</h3>
    ${demand.postFailed ? `<p class="pd-alert" role="alert">${icon('alert', 15)} Falhou ao publicar${post.error ? `: ${h(post.error)}` : ''}. Corrija no planejador e tente de novo.</p>` : ''}
    <div class="pd-post-head">${badgeHtml(statusLabel[post.status] || post.status, statusTone[post.status] || '')}<span>${dateTime(post.scheduleDate, opts.zone)}</span>
      <span class="dim">${accounts.length ? accounts.map(a => h(a.name)).join(', ') : 'Sem rede escolhida'}</span></div>
    <p class="pd-post-text">${post.summary ? h(post.summary) : '<span class="dim">Sem texto ainda.</span>'}</p>
    ${post.media?.length ? `<p class="dim">${post.media.length} mídia(s)</p>` : ''}
    ${opts.canEditPost === false ? '<p class="dim">Peça acesso ao Marketing para editar o post.</p>'
      : `<button type="button" class="secondary" data-pd-edit-post="${h(post.id)}">Editar post</button>`}
  </section>`;
}

/** Checklist livre da demanda: não trava o avanço; cada marcação vai sozinha para o servidor (demand-checklist). */
function checklistSection(demand, panel = {}) {
  const { list, done, total } = checkProgress(demand);
  return `<section class="pd-section pd-checklist"><h3>Checklist${total ? ` <span class="pd-check-count">${done}/${total}</span>` : ''}</h3>
    ${total ? `<div class="pd-check-bar" role="progressbar" aria-label="Progresso do checklist" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><span style="width:${Math.round(done / total * 100)}%"></span></div>` : ''}
    <ul>${list.map(item => `<li class="pd-check-item${item.done ? ' is-done' : ''}${item.pending ? ' is-pending' : ''}"><label><input type="checkbox" data-pd-check="${h(item.id)}"${item.done ? ' checked' : ''}${item.pending ? ' disabled' : ''}><span>${h(item.text)}</span></label>
      <button type="button" class="icon-btn" data-pd-act="check-remove" data-item="${h(item.id)}" aria-label="Tirar o item ${h(item.text)}"${item.pending ? ' disabled' : ''}>${icon('close', 14)}</button></li>`).join('') || '<li class="dim">Nenhum item.</li>'}</ul>
    <form class="pd-check-form" data-pd-checklist="${h(demand.id)}"><label class="sr-only" for="pd-check-text">Novo item do checklist</label>
      <input id="pd-check-text" name="text" required maxlength="200" placeholder="Novo item do checklist" autocomplete="off" value="${h(panel.checkDraft || '')}"><button class="secondary">Adicionar</button>
      <p class="form-status" role="alert"></p></form>
  </section>`;
}

/** Briefing em modo leitura. "Editar" troca por uma área de texto com o rascunho guardado em view.panel. */
function briefingHtml(demand, panel = {}) {
  if (panel.briefingEdit) return `<section class="pd-section pd-briefing"><h3>Briefing</h3>
    <form class="pd-briefing-form" data-pd-briefing="${h(demand.id)}"><label class="sr-only" for="pd-briefing-text">Briefing</label>
      <textarea id="pd-briefing-text" name="briefing" rows="8" maxlength="5000">${h(panel.briefingDraft ?? '')}</textarea>
      <div class="inline-gap"><button class="secondary">Salvar</button><button type="button" class="secondary" data-pd-act="briefing-cancel">Cancelar</button></div>
      <p class="form-status" role="alert"></p></form></section>`;
  const text = demand.briefing || '';
  return `<section class="pd-section pd-briefing"><div class="pd-section-head"><h3>Briefing</h3>${text ? '<button type="button" class="secondary" data-pd-act="briefing-edit">Editar</button>' : ''}</div>
    ${text ? `<p class="pd-text">${h(text)}</p>` : '<p class="dim">Sem briefing ainda.</p><div><button type="button" class="secondary" data-pd-act="briefing-edit">Escrever briefing</button></div>'}</section>`;
}

/** As etapas do fluxo em linha: as feitas com ✓, a atual em destaque (aria-current), as seguintes apagadas. Só mostra. */
function stepsHtml(flow, demand) {
  const steps = flow?.steps || [], at = steps.findIndex(s => s.id === demand.stepId);
  if (!steps.length) return '';
  return `<ol class="pd-steps" aria-label="Etapas do fluxo">${steps.map((s, i) => {
    if (i === at) return `<li class="is-current" aria-current="step"><span>${h(s.name)}</span></li>`;
    return i < at ? `<li class="is-done">${icon('check', 13)}<span>${h(s.name)}</span></li>` : `<li><span>${h(s.name)}</span></li>`;
  }).join('')}</ol>`;
}

/** Voltar, Mover para (compacto) e Avançar, o único botão primário do painel. */
function movesHtml(demand, flow) {
  const steps = flow?.steps || [], at = steps.findIndex(s => s.id === demand.stepId), step = steps[at];
  if (!step) return '<p class="pd-alert">A etapa desta demanda não existe mais no fluxo.</p>';
  if (step.marker === 'published') return '<p class="dim">Publicado. A demanda está fechada.</p>';
  const next = steps[at + 1], back = steps[at - 1];
  const from = `data-pd-move data-from="${h(step.id)}"`;
  const others = steps.filter(s => s.id !== step.id && s.marker !== 'published');
  return `<div class="pd-moves">
    ${back ? `<button type="button" class="secondary" ${from} data-to="${h(back.id)}">Voltar</button>` : ''}
    ${others.length > 1 ? `<select class="pd-move-to" data-pd-move-to data-from="${h(step.id)}" aria-label="Mover para outra etapa">${option('', 'Mover para…', true)}${others.map(s => option(s.id, s.name, false)).join('')}</select>` : ''}
    ${next && next.marker !== 'published' ? `<button type="button" class="primary" ${from} data-to="${h(next.id)}">Avançar para ${h(next.name)}</button>` : ''}
    ${next?.marker === 'published' ? '<span class="dim">Fecha sozinha quando o post for publicado.</span>' : ''}
  </div>`;
}

/** De quem é a vez ("Sua vez" para quem está vendo), o prazo da etapa e os movimentos: o que decide o próximo passo. */
function actionBarHtml(demand, flow, people, nowMs, zone, me) {
  const step = stepOf(flow, demand.stepId), who = turnPerson(demand, flow, people), late = isLate(demand, flow, nowMs, zone);
  const turn = !who ? '' : who === me ? '<b>Sua vez</b>' : `<span>Vez de <b>${h(nameOf(people, who))}</b></span>`;
  const due = step && step.phase !== 'done' ? `<span>Prazo da etapa ${dateTime(stepDue(demand, flow, zone), zone)}</span>` : '';
  return `<div class="pd-actionbar"><p class="pd-turn">${turn}${due}${late ? badgeHtml('Atrasada', 'red') : ''}</p>${movesHtml(demand, flow)}</div>`;
}

const FEED_LIMIT = 20;
/** Comentários e histórico numa linha do tempo só, do mais novo para o mais antigo, com o campo de comentário no topo. */
function activityHtml(demand, flow, people, zone, panel = {}) {
  const stepName = id => h(stepOf(flow, id)?.name || id || '');
  const rows = [
    ...(demand.comments || []).map(cm => ({ at: cm.at, html: `<li class="pd-feed-comment"><p><b>${h(nameOf(people, cm.by))}</b> <small class="dim">${dateTime(cm.at, zone)}</small>${cm.source === 'client' ? ` ${badgeHtml('Cliente', 'amber')}` : ''}</p><p class="pd-text">${cm.source === 'client' ? h(cm.text) : mentionHtml(cm.text)}</p></li>` })),
    ...(demand.history || []).map(row => ({ at: row.at, html: `<li class="pd-feed-event"><span>${h(nameOf(people, row.by))} · ${row.from && row.from !== row.to ? `${stepName(row.from)} → ` : ''}${stepName(row.to)}${row.note ? ` · ${h(row.note)}` : ''}</span> <small>${dateTime(row.at, zone)}</small></li>` })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const shown = panel.activityAll ? rows : rows.slice(0, FEED_LIMIT);
  return `<section class="pd-section pd-activity"><h3>Atividade</h3>
    <form class="pd-comment-form" data-pd-comment="${h(demand.id)}"><label class="sr-only" for="pd-comment-text">Comentário</label>
      <textarea id="pd-comment-text" name="text" rows="2" required maxlength="2000" placeholder="Escreva um comentário. Use @ para mencionar.">${h(panel.commentDraft || '')}</textarea>
      <div><button class="secondary">Comentar</button></div><p class="form-status" role="alert"></p></form>
    <ol class="pd-feed">${shown.map(row => row.html).join('') || '<li class="dim">Nenhuma atividade.</li>'}</ol>
    ${rows.length > shown.length ? `<div><button type="button" class="secondary" data-pd-act="activity-all">Ver tudo (${rows.length})</button></div>` : ''}
  </section>`;
}

/** O "Salvo" de um campo, por uns 2 segundos depois de salvar (view.panel.saved). */
const savedHtml = (field, panel) => `<span class="pd-saved" aria-live="polite" data-pd-saved="${field}">${panel?.saved === field ? 'Salvo' : ''}</span>`;

/**
 * Propriedades da demanda, cada uma salva sozinha (data-pd-prop): data, dono e pessoa por etapa. Trocar o dono só
 * pelo dono atual ou por um administrador, como no servidor; para os outros o dono aparece como texto.
 */
function propsHtml(demand, flow, people, zone, o) {
  const canOwner = o.admin || (o.me && o.me === demand.owner);
  const deadlines = flow && demand.due ? stepDeadlines(flow, demand.due, zone) : {};
  const saved = field => savedHtml(field, o.panel);
  const head =(text, field, id) => `<div class="pd-prop-label">${id ? `<label for="${id}">${text}</label>` : `<span>${text}</span>`}${saved(field)}</div>`;
  const ownerOptions = `${people.map(p => option(p.id, p.name, p.id === demand.owner)).join('')}${people.some(p => p.id === demand.owner) ? '' : option(demand.owner, nameOf(people, demand.owner), true)}`;
  return `<aside class="pd-props" aria-label="Propriedades">
    <div class="pd-prop">${head(flow?.kind === 'post' ? 'Publicação' : 'Entrega', 'due', 'pd-prop-due')}
      <input id="pd-prop-due" type="datetime-local" data-pd-prop="due" data-saved="${wallValue(demand.due, zone)}" value="${wallValue(demand.due, zone)}" required></div>
    <div class="pd-prop">${canOwner ? `${head('Dono', 'owner', 'pd-prop-owner')}<select id="pd-prop-owner" data-pd-prop="owner">${ownerOptions}</select>`
      : `${head('Dono', 'owner')}<p class="pd-prop-text" title="Só o dono ou um administrador troca">${h(nameOf(people, demand.owner))}</p>`}</div>
    <div class="pd-prop pd-prop-people">${head('Pessoa por etapa', 'people')}
      ${(flow?.steps || []).filter(s => s.phase !== 'done').map(s => `<label class="pd-person${s.id === demand.stepId ? ' is-current' : ''}"><span>${h(s.name)} <small>prazo ${dayMonth(deadlines[s.id], zone)}</small></span>
        <select data-pd-prop="people" name="person:${h(s.id)}">${peopleOptions(people, demand.people?.[s.id], 'O dono')}</select></label>`).join('')}</div>
    ${canOwner ? `<div class="pd-props-foot"><button type="button" class="danger plain" data-pd-act="delete" data-id="${h(demand.id)}">Excluir demanda</button></div>` : ''}
  </aside>`;
}

/**
 * O painel lateral da demanda (tela cheia no celular). `opts`: { admin, me, accounts, files, canEditPost, panel }.
 * `panel` é o estado da tela enquanto o painel está aberto (rascunhos, edição do briefing, "Salvo"): ver view.panel.
 */
export function demandPanelHtml(demand, flow, post, people, nowMs = Date.now(), zone = 'America/Sao_Paulo', opts = {}) {
  const o = { ...opts, zone };
  const files = demand.files || [];
  const mediaFiles = (o.files || []).filter(f => !f.trashedAt).slice(-50).reverse();
  return `<div class="pd-backdrop" data-pd-close></div>
  <aside class="pd-panel" role="dialog" aria-modal="true" aria-label="${h(demand.title)}" data-pd-panel="${h(demand.id)}">
    <header class="pd-panel-head">
      <div class="pd-head-top"><p class="pd-head-meta"><small>${h(demand.code)} · ${h(flow?.name || 'Fluxo removido')}</small>${savedHtml('title', o.panel)}</p>
        <button type="button" class="icon-btn" data-pd-close aria-label="Fechar">${icon('close', 17)}</button></div>
      <textarea class="pd-title-input" rows="1" data-pd-prop="title" data-saved="${h(demand.title)}" aria-label="Título da demanda" maxlength="200" required autocomplete="off">${h(demand.title)}</textarea>
      ${stepsHtml(flow, demand)}
      ${actionBarHtml(demand, flow, people, nowMs, zone, o.me)}
    </header>
    <div class="pd-panel-body"><div class="pd-panel-grid"><div class="pd-work">
      ${demandApprovalHtml(demand, stepOf(flow, demand.stepId), zone)}
      ${briefingHtml(demand, o.panel)}
      ${flow?.kind === 'post' ? postSection(demand, post, o) : ''}
      ${checklistSection(demand, o.panel)}
      <section class="pd-section pd-files"><h3>Arquivos</h3>
        <ul>${files.map((file, index) => `<li>${file.url ? `<a href="${h(file.url)}" target="_blank" rel="noopener">${h(file.name)}</a>` : `<span>${h(file.name)}</span> <small class="dim">na Mídia</small>`}
          <button type="button" class="icon-btn" data-pd-act="file-remove" data-index="${index}" aria-label="Tirar ${h(file.name)}">${icon('close', 14)}</button></li>`).join('') || '<li class="dim">Nenhum arquivo.</li>'}</ul>
        <details class="pd-attach"><summary>Anexar arquivo</summary>
        <form class="pd-file-form" data-pd-file="${h(demand.id)}">
          ${mediaFiles.length ? `<label>Da Mídia<select name="fileId">${option('', 'Escolha um arquivo', true)}${mediaFiles.map(f => option(f.id, f.name || 'arquivo', false)).join('')}</select></label>` : ''}
          <label>Ou um link<input name="url" type="url" placeholder="https://"></label><label>Nome<input name="name" maxlength="120"></label>
          <button class="secondary">Adicionar</button><p class="form-status" role="alert"></p></form></details>
      </section>
      ${activityHtml(demand, flow, people, zone, o.panel)}
    </div>${propsHtml(demand, flow, people, zone, o)}</div></div>
  </aside>`;
}

// ---- Planejar o mês -------------------------------------------------------------------------------

function monthDays(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  if (!m) return [];
  const y = +m[1], mo = +m[2], total = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return Array.from({ length: total }, (_, i) => ({ date: `${m[1]}-${m[2]}-${pad(i + 1)}`, day: i + 1, weekday: new Date(Date.UTC(y, mo - 1, i + 1)).getUTCDay() }));
}

/** O formulário do Planejar o mês com a prévia (spec 8). `values` guarda o que a pessoa escolheu; `people` dá os nomes. */
export function planFormHtml(flows, accounts, preview, values = {}, people = []) {
  const v = values || {}, active = (flows || []).filter(f => !f.archived), flow = flowOf(active, v.flowId) || active[0];
  const p = preview || { items: [], skippedPast: 0, existingInMonth: 0, problem: '' };
  const mode = v.mode === 'dates' ? 'dates' : 'weekdays', weekdays = new Set((v.weekdays || []).map(Number)), dates = v.dates || [];
  const days = monthDays(v.month), first = days[0]?.weekday || 0;
  const calendar = `<div class="pd-cal" role="group" aria-label="Datas do mês">${weekdayNames.map(n => `<span class="pd-cal-head">${n}</span>`).join('')}${'<span></span>'.repeat(first)}${days.map(d => {
    const n = dates.filter(x => x === d.date).length;
    return `<button type="button" class="pd-day${n ? ' is-on' : ''}" data-pd-date="${d.date}" aria-pressed="${n > 0}">${d.day}${n > 1 ? `<small>×${n}</small>` : ''}</button>`;
  }).join('')}</div>`;
  const stepName = id => stepOf(flow, id)?.name || id;
  const n = p.items.length;
  return `<form class="pd-plan" data-pd-plan novalidate>
    <div class="surface pd-plan-fields">
      <label>Mês<input type="month" name="month" required value="${h(v.month || '')}"></label>
      <label>Fluxo<select name="flowId">${active.map(f => option(f.id, f.name, f.id === flow?.id)).join('')}</select></label>
      <label>Horário de publicação<input type="time" name="time" value="${h(v.time || '10:00')}"></label>
      <label>Título base<input name="titleBase" maxlength="200" value="${h(v.titleBase || 'Post {n} · {dd/mm}')}"><small class="dim">{n} vira o número e {dd/mm} a data.</small></label>
    </div>
    <fieldset class="surface pd-plan-days"><legend>Dias</legend>
      <div class="pd-modes"><label class="pd-check"><input type="radio" name="mode" value="weekdays"${mode === 'weekdays' ? ' checked' : ''}> Por dia da semana</label>
        <label class="pd-check"><input type="radio" name="mode" value="dates"${mode === 'dates' ? ' checked' : ''}> Clicando no calendário</label></div>
      ${mode === 'weekdays' ? `<div class="pd-weekdays">${weekdayNames.map((name, i) => `<label class="pd-check"><input type="checkbox" name="weekday" value="${i}"${weekdays.has(i) ? ' checked' : ''}> ${name}</label>`).join('')}</div>`
        : `${calendar}<p class="dim">Clique de novo para tirar. Com Shift, o mesmo dia ganha mais um post.</p>`}
    </fieldset>
    ${flow?.kind === 'post' ? `<fieldset class="surface pd-plan-accounts"><legend>Redes</legend>${(accounts || []).map(a => `<label class="pd-check"><input type="checkbox" name="account" value="${h(a.id)}"${(v.accountIds || []).includes(a.id) ? ' checked' : ''}> ${h(a.name)} <small class="dim">${h(network(a.provider)?.name || '')}</small></label>`).join('')
      || '<p class="dim">Nenhuma rede conectada. Os rascunhos nascem sem rede; escolha as redes depois, no planejador.</p>'}</fieldset>` : ''}
    <section class="surface pd-preview" aria-live="polite"><h2>Prévia</h2>
      ${p.problem ? `<p class="pd-alert">${h(p.problem)}</p>` : ''}
      ${p.existingInMonth ? `<p class="pd-note">${p.existingInMonth === 1 ? '1 demanda deste cliente já cai neste mês' : `${p.existingInMonth} demandas deste cliente já caem neste mês`}. Confira para não duplicar.</p>` : ''}
      ${p.skippedPast ? `<p class="pd-note">${p.skippedPast === 1 ? '1 data já passou e ficou de fora' : `${p.skippedPast} datas já passaram e ficaram de fora`}.</p>` : ''}
      ${n ? `<ol class="pd-preview-list">${p.items.map((item, i) => `<li><input name="title-${i}" maxlength="200" value="${h(item.title)}" aria-label="Título da demanda ${i + 1}">
        <span>${h(dateTimeShort(item.due, v.zone))}</span><small class="dim">${Object.entries(item.people || {}).map(([stepId, person]) => `${h(stepName(stepId))}: ${h(nameOf(people, person))}`).join(' · ') || 'Equipe: o dono em todas as etapas'}</small></li>`).join('')}</ol>` : ''}
    </section>
    <div class="inline-gap"><button type="button" class="primary" data-pd-act="plan-create"${p.problem || !n ? ' disabled' : ''}>${n === 1 ? 'Criar 1 demanda' : `Criar ${n} demandas`}</button><a class="secondary" href="#production">Cancelar</a></div>
    <p class="form-status" role="alert"></p>
  </form>`;
}
const dateTimeShort = (iso, zone = 'America/Sao_Paulo') => { const p = zonedParts(iso, zone); return `${weekdayNames[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()]} ${pad(p.d)}/${pad(p.m)} · ${pad(p.h)}:${pad(p.mi)}`; };

/** Demandas abertas na vez da pessoa nesta subconta (o sino, spec 9). */
export function myTurnCount(s, me) {
  if (!me) return 0;
  const flows = s?.productionFlows || [];
  return (s?.demands || []).filter(d => turnOf(d, flowOf(flows, d.flowId)) === me).length;
}
/** Minhas demandas: na agência para quem abre o painel dela, na própria subconta para funções de conta (spec 10 e 14). */
export const myDemandsHref = access => (access?.agency ? '#agency/my-demands' : '#my-demands');

// ---- Tela -----------------------------------------------------------------------------------------

// Estado do painel aberto: o que a pessoa está digitando sobrevive aos redesenhos (checklist marcado, mudança de
// outra pessoa). Volta ao zero ao abrir outra demanda ou fechar o painel.
const freshPanel = id => ({ id, saved: '', briefingEdit: false, briefingDraft: '', commentDraft: '', checkDraft: '', activityAll: false });
const view = { flow: '', filters: { person: '', flow: '', late: false }, last: 'board', plan: null, workspace: '', scroll: { key: '', left: 0 }, panel: freshPanel('') };

/**
 * O quadro rola para o lado quando as colunas não cabem, e cada render do app troca o HTML inteiro (a rolagem voltaria
 * para a primeira coluna ao mover um cartão ou abrir o painel). A posição fica guardada por subconta e fluxo e volta
 * antes da pintura (microtarefa depois do render), sem a animação do scroll-behavior. Outro fluxo começa do início.
 */
function keepBoardScroll(key) {
  queueMicrotask(() => {
    const board = typeof document === 'undefined' ? null : document.querySelector?.('.pd-board');
    if (!board) return;
    board.dataset.pdScroll = key;
    if (view.scroll.key !== key || !view.scroll.left) return;
    board.style.scrollBehavior = 'auto';
    board.scrollLeft = view.scroll.left;
    board.style.scrollBehavior = '';
  });
}
const setup = { workspace: '', loading: false, loaded: false, people: [], me: '', admin: false, error: '' };
let env = null;

function nextMonth(nowMs = Date.now()) { const d = new Date(nowMs); return `${d.getUTCMonth() === 11 ? d.getUTCFullYear() + 1 : d.getUTCFullYear()}-${pad((d.getUTCMonth() + 1) % 12 + 1)}`; }

async function loadSetup(c) {
  const workspace = c.workspace;
  Object.assign(setup, { workspace, loading: true, loaded: false, error: '' });
  try {
    const data = await env.api(env.url('/api/production/setup'));
    if (setup.workspace !== workspace) return;
    Object.assign(setup, { people: data.people || [], me: data.me || '', admin: Boolean(data.admin), loaded: true });
    // Uma subconta antiga recebe os fluxos ao abrir a Produção: lê o estado de novo para mostrá-los.
    if (!(c.s.productionFlows || []).length) { const fresh = await env.api(env.url('/api/state')); if (c.workspace === workspace) { c.s = fresh.state; c.m = fresh.metrics; } }
  } catch (error) {
    if (setup.workspace === workspace) setup.error = error.message;
  } finally {
    if (setup.workspace === workspace) { setup.loading = false; if (c.view === 'production') env.render(); }
  }
}

const zoneOf = c => c.s?.profile?.timezone || 'America/Sao_Paulo';
function planValues(c) {
  if (!view.plan || view.plan.workspace !== c.workspace) {
    const post = (c.s.productionFlows || []).find(f => f.kind === 'post' && !f.archived) || (c.s.productionFlows || []).find(f => !f.archived);
    view.plan = { workspace: c.workspace, batchId: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, month: nextMonth(), flowId: post?.id || '', time: '10:00',
      titleBase: 'Post {n} · {dd/mm}', mode: 'weekdays', weekdays: [], dates: [], titles: [], accountIds: [] };
  }
  return view.plan;
}
const planData = v => ({ month: v.month, flowId: v.flowId, time: v.time, titleBase: v.titleBase, titles: v.titles, accountIds: v.accountIds,
  ...(v.mode === 'dates' ? { dates: v.dates } : { weekdays: v.weekdays }) });
const connectedAccounts = c => (c.s.socialAccounts || []).filter(a => a.status !== 'disconnected');

function shell(c, tab, content) {
  const cta = `<a class="secondary" href="#production/plan">${icon('cal', 15)} Planejar o mês</a><button type="button" class="primary" data-pd-act="new">${icon('plus', 15)} Nova demanda</button>`;
  // Na aba Quadro a página ocupa a altura da tela e as colunas vão até embaixo (production.css).
  return pageShell({ title: 'Produção', desc: 'Demandas deste cliente, etapa por etapa, com quem é a vez e o prazo de cada uma.', className: tab === 'board' ? 'pd-page pd-page-board' : 'pd-page', cta,
    tabs: { key: 'production', label: 'Seções da produção', current: tab, items: [
      { value: 'board', label: 'Quadro', href: '#production' }, { value: 'list', label: 'Lista', href: '#production/list' },
      { value: 'team', label: 'Equipe', href: '#production/team' }, { value: 'plan', label: 'Planejar o mês', href: '#production/plan' },
      { value: 'client', label: 'Cliente', href: '#production/client' }] },
    content });
}

/**
 * O Abrir de uma demanda que acabou de ser criada (pelo chat, por outra pessoa) na mesma subconta só troca o #: o
 * estado carregado é de antes dela. Diz se vale ler a subconta de novo antes de dizer que a demanda não existe, uma
 * vez por demanda (`c.demandFetched`).
 */
export const demandToFetch = c => Boolean(c.demandId) && !(c.s?.demands || []).some(d => d.id === c.demandId) && c.demandFetched !== c.demandId;

/** O painel da demanda que não está no estado: "Abrindo" enquanto a subconta é lida de novo; depois, "não encontrada". */
export function missingDemandHtml(loading) {
  const [title, note] = loading ? ['Abrindo a demanda…', 'Buscando a versão mais recente da Produção.'] : ['Demanda não encontrada', 'Ela pode ter sido excluída.'];
  return `<div class="pd-backdrop" data-pd-close></div><aside class="pd-panel" role="dialog" aria-modal="true" aria-label="Demanda"${loading ? ' aria-busy="true"' : ''}><header class="pd-panel-head"><div><h2>${title}</h2><p class="dim">${note}</p></div><button type="button" class="icon-btn" data-pd-close aria-label="Fechar">${icon('close', 17)}</button></header></aside>`;
}

export function productionScreen(c) {
  if (setup.workspace !== c.workspace || (!setup.loaded && !setup.loading && !setup.error)) void loadSetup(c);
  const tab = c.demandId ? view.last : productionTabs.includes(c.tab) ? c.tab : 'board';
  if (!c.demandId) view.last = tab;
  if (!setup.loaded) return shell(c, tab, setup.error ? `<div class="empty" role="alert"><strong>Não foi possível abrir a Produção</strong><p>${h(setup.error)}</p><button type="button" class="secondary" data-pd-act="retry">Tentar de novo</button></div>`
    : '<div class="empty"><strong>Abrindo a Produção…</strong></div>');
  const flows = c.s.productionFlows || [], demands = c.s.demands || [], people = setup.people, zone = zoneOf(c), now = Date.now();
  let content;
  if (tab === 'list') content = listHtml(flows, demands, people, view.filters, now, zone);
  else if (tab === 'team') content = teamHtml(flows, c.s.productionTeam, people);
  else if (tab === 'client') {
    if (approval.workspace !== c.workspace || (!approval.loaded && !approval.loading && !approval.error)) loadApproval(c, env.api, env.url, env.render);
    content = approvalTabHtml(c, zone);
  }
  else if (tab === 'plan') {
    const v = planValues(c);
    content = planFormHtml(flows, connectedAccounts(c), planPreview(c.s, planData(v), now), { ...v, zone }, people);
  } else {
    const usable = flows.filter(f => !f.archived || demands.some(d => d.flowId === f.id));
    const flow = flowOf(usable, view.flow) || usable[0];
    if (flow) keepBoardScroll(`${c.workspace}:${flow.id}`);
    content = `<div class="pd-toolbar"><label>Fluxo<select data-pd-flow>${usable.map(f => option(f.id, f.archived ? `${f.name} (arquivado)` : f.name, f.id === flow?.id)).join('')}</select></label></div>${boardHtml(flow, demands, people, now, zone)}`;
  }
  if (view.panel.id !== (c.demandId || '')) view.panel = freshPanel(c.demandId || '');
  let panel = '';
  if (c.demandId) {
    const demand = demands.find(d => d.id === c.demandId);
    panel = demand ? demandPanelHtml(demand, flowOf(flows, demand.flowId), (c.s.socialPosts || []).find(p => p.id === demand.postId), people, now, zone,
      { admin: setup.admin, me: setup.me, accounts: c.s.socialAccounts || [], files: c.s.files || [], canEditPost: !c.access?.modules || c.access.modules.includes('marketing'), panel: view.panel })
      : missingDemandHtml(c.demandLoading === c.demandId);
  }
  return shell(c, tab, content) + panel;
}

function newDemandForm(c) {
  const flows = (c.s.productionFlows || []).filter(f => !f.archived), zone = zoneOf(c);
  // Duas semanas à frente, às 10:00 do fuso da subconta: dá tempo de todas as etapas antes do prazo final.
  const p = zonedParts(new Date(Date.now() + 14 * 864e5).toISOString(), zone), due = zonedIso({ y: p.y, m: p.m, d: p.d, h: 10, mi: 0 }, zone);
  return `<form class="pd-new" data-pd-new>
    <label>Título<input name="title" required maxlength="200" autofocus></label>
    <label>Fluxo<select name="flowId">${flows.map(f => option(f.id, f.name, false)).join('')}</select></label>
    <label>Data e hora (publicação ou entrega)<input type="datetime-local" name="due" required value="${wallValue(due, zone)}"></label>
    <label>Briefing<textarea name="briefing" rows="4" maxlength="5000"></textarea></label>
    <p class="dim">A equipe padrão do fluxo entra sozinha. Nos fluxos de post, o post nasce em rascunho no planejador.</p>
    <div class="inline-gap"><button class="primary">Criar demanda</button><button type="button" class="secondary" data-act="close">Cancelar</button></div>
    <p class="form-status" role="alert"></p>
  </form>`;
}

export function installProduction({ c, api, url, mutate, flash, dialog, close, render, ask = askUser }) {
  env = { api, url, render };
  const here = () => c.view === 'production';
  const closePanel = () => { location.hash = view.last && view.last !== 'board' ? `#production/${view.last}` : '#production'; };
  const reload = async () => { const fresh = await api(url('/api/state')); c.s = fresh.state; c.m = fresh.metrics; };
  const fail = async (error, status) => {
    if (status) status.textContent = error.message; else flash(error.message, true);
    // Outra pessoa mexeu antes (409): mostra a mensagem e traz o estado novo.
    if (error.status === 409) { await reload().catch(() => {}); render(); }
  };
  // Mostrar já, confirmar depois: mover a demanda e mexer no checklist aparecem na hora, sem esperar o servidor.
  // A resposta de um pedido traz o estado sem as mudanças que ainda estão a caminho: elas são aplicadas de novo por
  // cima dele até a resposta delas chegar. Recusada, a mudança é desfeita e a mensagem do servidor aparece.
  const pending = new Set();
  const optimistic = async (change, command) => {
    pending.add(change);
    change.apply(c.s);
    render();
    try { return await mutate(command); }
    catch (error) { pending.delete(change); change.undo(c.s); throw error; }
    finally { pending.delete(change); for (const other of pending) other.apply(c.s); }
  };
  const demandIn = (s, id) => (s?.demands || []).find(d => d.id === id);
  const move = async (id, from, to) => {
    const step = (want, next) => s => { const demand = demandIn(s, id); if (demand?.stepId === want) demand.stepId = next; };
    try { await optimistic({ apply: step(from, to), undo: step(to, from) }, { type: 'demand-move', id, data: { from, to } }); render(); }
    // Recusado (ex.: post sem rede): o cartão volta, a mensagem fica e a tela volta a aceitar outro movimento.
    catch (error) { await fail(error); if (error.status !== 409) render(); }
  };
  const demandOf = id => demandIn(c.s, id);
  const clientAct = installApproval({ c, api, url, mutate, flash, render, ask, reload });
  // Menções (spec 5.2 e 5.3): pílulas conferidas e com cartão em toda a página; sugestões no campo de comentário,
  // ligadas no primeiro foco (o painel é redesenhado a cada render). O diretório da subconta vale 1 minuto.
  installMentions(document.body, { request: path => api(path) });
  const directories = new Map();
  const directoryOf = workspace => {
    const hit = directories.get(workspace);
    if (hit && Date.now() - hit.at < 60_000) return hit.data;
    const data = api(`/api/mentions/directory?scope=${encodeURIComponent(workspace)}`).catch(error => { directories.delete(workspace); throw error; });
    directories.set(workspace, { at: Date.now(), data });
    return data;
  };
  document.addEventListener('focusin', event => {
    const field = event.target;
    if (!here() || !(field instanceof HTMLTextAreaElement) || field.id !== 'pd-comment-text') return;
    const workspace = c.workspace;
    attachMentionInput(field, { loadDirectory: () => directoryOf(workspace) });
  });
  const fileRefs = files => files.map(f => (f.fileId ? { fileId: f.fileId } : { url: f.url, name: f.name, type: f.type }));
  // Uma operação por item do checklist. Item que outra pessoa tirou (404) traz o estado novo. Marcar recusado volta a
  // caixa ao que vale; adicionar recusado (com `status`) deixa o texto no campo e a mensagem ao lado.
  // O item novo aparece na hora com um id provisório (`pending`: sem marcar nem tirar até o servidor dar o id dele).
  const checklist = async (data, status) => {
    const demandId = c.demandId;
    const items = s => { const demand = demandIn(s, demandId); if (demand && !Array.isArray(demand.checklist)) demand.checklist = []; return demand?.checklist; };
    let change;
    if (data.op === 'add') {
      const draft = { id: `novo-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: String(data.text || '').trim(), done: false, by: '', at: '', pending: true };
      change = {
        apply: s => { const list = items(s); if (list && !list.some(item => item.id === draft.id)) list.push({ ...draft }); },
        undo: s => { const demand = demandIn(s, demandId); if (demand?.checklist) demand.checklist = demand.checklist.filter(item => item.id !== draft.id); }
      };
    } else if (data.op === 'toggle') {
      const mark = done => s => { const item = items(s)?.find(row => row.id === data.itemId); if (item) item.done = done; };
      change = { apply: mark(data.done === true), undo: mark(data.done !== true) };
    } else {
      let removed = null, index = 0;
      change = {
        apply: s => { const list = items(s), at = list ? list.findIndex(row => row.id === data.itemId) : -1; if (at >= 0) { [removed] = list.splice(at, 1); index = at; } },
        undo: s => { const list = items(s); if (list && removed && !list.some(row => row.id === removed.id)) list.splice(Math.min(index, list.length), 0, removed); }
      };
    }
    try { await optimistic(change, { type: 'demand-checklist', id: demandId, data }); render(); return true; }
    catch (error) {
      // A mudança já saiu do estado: redesenha (o 404 traz antes o estado novo; no 409 quem traz e redesenha é o fail).
      if (error.status === 404) await reload().catch(() => {});
      if (error.status !== 409) render();
      // Adicionar recusado: o redesenho trocou o formulário, então o texto volta ao campo novo e a mensagem fica nele.
      if (status) {
        const field = document.getElementById('pd-check-text');
        if (field && !field.value) field.value = view.panel.checkDraft = data.text;
        status = document.querySelector('[data-pd-checklist] .form-status');
      }
      await fail(error, status);
      return false;
    }
  };
  // Uma propriedade por vez (data-pd-prop): só o campo que mudou vai no demand-save. A pessoa por etapa vai com o
  // mapa inteiro, lido de todos os selects, porque o servidor troca o mapa todo. Recusado, a tela redesenha com o
  // valor gravado e a mensagem fica no aviso.
  const saveProp = async el => {
    const field = el.dataset.pdProp, demand = demandOf(c.demandId);
    if (!demand) return;
    let data;
    if (field === 'people') {
      const people = {};
      for (const select of el.closest('[data-pd-panel]')?.querySelectorAll('select[data-pd-prop="people"]') || []) if (select.value) people[select.name.slice(7)] = select.value;
      data = { people };
    } else {
      if (el.dataset.saved !== undefined && el.value === el.dataset.saved) return;
      data = { [field]: field === 'due' ? fromWall(el.value, zoneOf(c)) : el.value };
    }
    try {
      await mutate({ type: 'demand-save', id: demand.id, data });
      view.panel.saved = field;
      render();
      // O "Salvo" some sem redesenhar: um redesenho aqui tirava do lugar quem já estava em outro campo.
      const timer = setTimeout(() => {
        if (view.panel.saved !== field) return;
        view.panel.saved = '';
        if (here()) for (const mark of document.querySelectorAll(`[data-pd-saved="${field}"]`)) mark.textContent = '';
      }, 2000);
      timer?.unref?.();
    } catch (error) { await fail(error); if (error.status !== 409) render(); }
  };

  // A rolagem não sobe pela árvore: só na captura dá para ouvir a do quadro.
  document.addEventListener('scroll', event => {
    const board = event.target;
    if (board?.dataset?.pdScroll && board.classList?.contains('pd-board')) view.scroll = { key: board.dataset.pdScroll, left: board.scrollLeft };
  }, { capture: true, passive: true });

  document.addEventListener('click', async event => {
    if (!here()) return;
    const el = event.target.closest('[data-pd-open],[data-pd-close],[data-pd-move],[data-pd-act],[data-pd-edit-post],[data-pd-date]');
    if (!el) return;
    if (el.hasAttribute('data-pd-open')) { location.hash = `#production/${el.dataset.pdOpen}`; return; }
    if (el.hasAttribute('data-pd-close')) { closePanel(); return; }
    if (el.hasAttribute('data-pd-move')) { el.disabled = true; await move(c.demandId, el.dataset.from, el.dataset.to); return; }
    if (el.hasAttribute('data-pd-date')) {
      const v = planValues(c), date = el.dataset.pdDate;
      if (event.shiftKey) v.dates.push(date);
      else if (v.dates.includes(date)) v.dates = v.dates.filter(x => x !== date);
      else v.dates.push(date);
      v.titles = []; render(); return;
    }
    if (el.hasAttribute('data-pd-edit-post')) {
      const postId = el.dataset.pdEditPost;
      // Abre o editor do planejador (spec 5.4): vai para o planejador e abre o post lá.
      window.addEventListener('hashchange', () => setTimeout(() => {
        const opener = document.createElement('button');
        opener.hidden = true; opener.dataset.spOpen = postId; document.body.append(opener); opener.click(); opener.remove();
      }), { once: true });
      location.hash = '#marketing/social';
      return;
    }
    const act = el.dataset.pdAct;
    try {
      if (act?.startsWith('client-') && await clientAct(act, el)) return;
      if (act === 'retry') { setup.error = ''; setup.loaded = false; void loadSetup(c); render(); }
      if (act === 'new') dialog('Nova demanda', newDemandForm(c));
      if (act === 'check-remove') { el.disabled = true; await checklist({ op: 'remove', itemId: el.dataset.item }); }
      if (act === 'briefing-edit') {
        Object.assign(view.panel, { briefingEdit: true, briefingDraft: demandOf(c.demandId)?.briefing || '' });
        render(); document.getElementById('pd-briefing-text')?.focus();
      }
      if (act === 'briefing-cancel') { Object.assign(view.panel, { briefingEdit: false, briefingDraft: '' }); render(); }
      if (act === 'activity-all') { view.panel.activityAll = true; render(); }
      if (act === 'recreate-post') { el.disabled = true; await mutate({ type: 'demand-save', id: el.dataset.id, data: { recreatePost: true } }); render(); flash('Post criado de novo, em rascunho.'); }
      if (act === 'file-remove') {
        const demand = demandOf(c.demandId), files = [...(demand?.files || [])];
        files.splice(Number(el.dataset.index), 1);
        await mutate({ type: 'demand-save', id: demand.id, data: { files: fileRefs(files) } }); render();
      }
      if (act === 'delete') {
        const demand = demandOf(el.dataset.id), post = demand?.postId;
        if (!await ask('Excluir esta demanda?', { text: post ? 'O post ligado continua no planejador, só perde a ligação com a demanda.' : 'O histórico e os comentários dela também saem.', ok: 'Excluir' })) return;
        await mutate({ type: 'demand-delete', id: el.dataset.id });
        closePanel(); flash('Demanda excluída.');
      }
      if (act === 'plan-create') {
        const v = planValues(c), form = el.closest('form'), status = form?.querySelector('.form-status');
        el.disabled = true;
        try {
          const plan = confirm => mutate({ type: 'demand-plan', data: { ...planData(v), batchId: v.batchId, ...(confirm && { confirm: true }) } });
          let ids;
          try { ids = await plan(false); } catch (error) {
            // Outra aba já planejou estas datas (spec 8): só cria de novo se a pessoa confirmar, com o mesmo lote.
            if (error.code !== 'PLAN_REPEATED') throw error;
            if (!await ask('Criar mesmo assim?', { text: error.message, ok: 'Criar mesmo assim' })) { el.disabled = false; return; }
            ids = await plan(true);
          }
          view.flow = v.flowId; view.plan = null;
          location.hash = '#production';
          flash(`${Array.isArray(ids) ? ids.length : 'As'} demanda(s) criada(s).`);
        } catch (error) { el.disabled = false; await fail(error, status); }
      }
    } catch (error) { el.disabled = false; await fail(error); }
  });

  document.addEventListener('change', event => {
    if (!here()) return;
    const el = event.target;
    if (el.matches('[data-pd-flow]')) { view.flow = el.value; render(); return; }
    if (el.matches('[data-pd-filter]')) { view.filters[el.dataset.pdFilter] = el.type === 'checkbox' ? el.checked : el.value; render(); return; }
    // A data salva ao sair do campo (focusout): o change do datetime-local dispara a cada parte digitada.
    if (el.matches('[data-pd-prop]')) return el.dataset.pdProp === 'due' ? undefined : saveProp(el);
    if (el.matches('[data-pd-move-to]') && el.value) { el.disabled = true; void move(c.demandId, el.dataset.from, el.value); return; }
    if (el.matches('[data-pd-check]')) { el.disabled = true; void checklist({ op: 'toggle', itemId: el.dataset.pdCheck, done: el.checked }); return; }
    const form = el.closest('[data-pd-plan]');
    if (form) {
      const v = planValues(c), name = el.name;
      if (/^title-\d+$/.test(name)) { v.titles[Number(name.slice(6))] = el.value; return; }
      if (name === 'weekday') v.weekdays = [...form.querySelectorAll('[name="weekday"]:checked')].map(x => Number(x.value));
      else if (name === 'account') v.accountIds = [...form.querySelectorAll('[name="account"]:checked')].map(x => x.value);
      else if (['month', 'flowId', 'time', 'titleBase', 'mode'].includes(name)) v[name] = el.value;
      if (name === 'month') v.dates = [];
      if (name !== 'account') v.titles = [];
      render();
    }
  });
  document.addEventListener('input', event => {
    const el = event.target;
    if (!here()) return;
    // O que está sendo digitado fica em view.panel: um redesenho no meio (checklist, outra pessoa) não apaga.
    if (el.id === 'pd-briefing-text') { view.panel.briefingDraft = el.value; return; }
    if (el.id === 'pd-comment-text') { view.panel.commentDraft = el.value; return; }
    if (el.id === 'pd-check-text') { view.panel.checkDraft = el.value; return; }
    if (!/^title-\d+$/.test(el.name || '') || !el.closest('[data-pd-plan]')) return;
    planValues(c).titles[Number(el.name.slice(6))] = el.value;
  });

  // Arrastar entre colunas: só o quadro da produção (o quadro de oportunidades usa data-drag/data-drop).
  // A etapa de origem fica guardada aqui: no dragover o navegador não deixa ler os dados do arraste.
  let dragFrom = '';
  document.addEventListener('dragstart', event => {
    const el = event.target.closest?.('[data-pd-drag]');
    if (!el || !here()) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-graao-demand', JSON.stringify({ id: el.dataset.pdDrag, from: el.dataset.pdFrom }));
    dragFrom = el.dataset.pdFrom;
    // O Chrome fotografa o card para o "fantasma" depois deste evento: esmaecer agora deixava o fantasma transparente,
    // com o texto do card de baixo aparecendo através dele. O card de origem só esmaece no quadro seguinte.
    requestAnimationFrame(() => { if (dragFrom) el.classList.add('is-dragging'); });
  });
  document.addEventListener('dragend', event => {
    dragFrom = '';
    event.target.closest?.('[data-pd-drag]')?.classList.remove('is-dragging');
    for (const col of document.querySelectorAll('.pd-col.is-over')) col.classList.remove('is-over');
  });
  document.addEventListener('dragover', event => {
    const col = event.target.closest?.('[data-pd-drop]');
    if (!col || !here() || !event.dataTransfer.types.includes('application/x-graao-demand')) return;
    if (col.dataset.pdDrop === 'no') return;
    event.preventDefault();
    // Soltar na própria coluna não muda nada: ela não acende como destino.
    if (col.dataset.pdDrop !== dragFrom) col.classList.add('is-over');
  });
  document.addEventListener('dragleave', event => {
    const col = event.target.closest?.('[data-pd-drop]');
    if (col && !col.contains(event.relatedTarget)) col.classList.remove('is-over');
  });
  document.addEventListener('drop', async event => {
    const col = event.target.closest?.('[data-pd-drop]');
    document.querySelectorAll('.pd-col.is-over').forEach(el => el.classList.remove('is-over'));
    if (!col || !here()) return;
    const raw = event.dataTransfer.getData('application/x-graao-demand');
    if (!raw) return;
    event.preventDefault();
    const { id, from } = JSON.parse(raw);
    if (col.dataset.pdDrop === 'no') { flash('A demanda vai para Publicado sozinha, quando o post sai.', true); return; }
    if (col.dataset.pdDrop === from) return;
    await move(id, from, col.dataset.pdDrop);
  });
  document.addEventListener('focusout', event => {
    const el = event.target;
    if (here() && el?.matches?.('[data-pd-prop]') && el.dataset.pdProp === 'due') return saveProp(el);
  });
  document.addEventListener('keydown', event => {
    const el = event.target;
    // Enter no título ou na data confirma: sair do campo dispara o salvamento (change ou focusout).
    if (event.key === 'Enter' && here() && el?.matches?.('[data-pd-prop]') && ['due', 'title'].includes(el.dataset.pdProp)) { event.preventDefault(); el.blur(); return; }
    if (event.key !== 'Escape' || !here()) return;
    // Esc no título ou no briefing em edição cancela só aquela edição; em qualquer outro lugar, fecha o painel.
    if (el?.matches?.('[data-pd-prop]') && el.dataset.pdProp === 'title') { el.value = el.dataset.saved; el.blur(); return; }
    if (el?.closest?.('[data-pd-briefing]')) { Object.assign(view.panel, { briefingEdit: false, briefingDraft: '' }); render(); return; }
    if (c.demandId && !document.querySelector('#dialog[open]')) closePanel();
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!here() || !form.matches('[data-pd-new],[data-pd-briefing],[data-pd-comment],[data-pd-checklist],[data-pd-file],[data-pd-team],[data-pd-plan]')) return;
    event.preventDefault();
    if (form.matches('[data-pd-plan]')) return;
    if (form.matches('[data-pd-checklist]')) {
      // O item aparece na hora e o campo volta vazio e focado: dá para digitar o próximo item em seguida, mesmo antes
      // de o servidor confirmar (o que for digitado fica em view.panel.checkDraft e o redesenho da resposta devolve o foco).
      const text = form.elements.text.value, status = form.querySelector('.form-status');
      view.panel.checkDraft = '';
      const added = checklist({ op: 'add', text }, status);
      document.getElementById('pd-check-text')?.focus();
      await added;
      return;
    }
    const status = form.querySelector('.form-status'), button = form.querySelector('button.primary, button.secondary');
    if (status) status.textContent = '';
    if (button) button.disabled = true;
    const zone = zoneOf(c), get = name => form.elements[name]?.value ?? '';
    try {
      if (form.matches('[data-pd-new]')) {
        const id = await mutate({ type: 'demand-save', data: { title: get('title'), flowId: get('flowId'), due: fromWall(get('due'), zone), briefing: get('briefing') } });
        close(); location.hash = `#production/${id}`; flash('Demanda criada.');
        return;
      }
      if (form.matches('[data-pd-briefing]')) {
        await mutate({ type: 'demand-save', id: form.dataset.pdBriefing, data: { briefing: get('briefing') } });
        Object.assign(view.panel, { briefingEdit: false, briefingDraft: '' });
        render();
        return;
      }
      if (form.matches('[data-pd-comment]')) {
        await mutate({ type: 'demand-comment', id: form.dataset.pdComment, data: { text: get('text') } });
        view.panel.commentDraft = '';
        render();
        return;
      }
      if (form.matches('[data-pd-file]')) {
        const demand = demandOf(form.dataset.pdFile), files = fileRefs(demand?.files || []);
        if (get('fileId')) files.push({ fileId: get('fileId') });
        else if (get('url')) files.push({ url: get('url'), name: get('name') });
        else throw new Error('Escolha um arquivo da Mídia ou cole um link.');
        await mutate({ type: 'demand-save', id: demand.id, data: { files } });
        render(); flash('Arquivo adicionado.');
        return;
      }
      if (form.matches('[data-pd-team]')) {
        const flows = {};
        for (const el of form.querySelectorAll('select[name*=":"]')) {
          const [flowId, stepId] = el.name.split(':');
          if (el.value) (flows[flowId] ||= {})[stepId] = el.value;
        }
        await mutate({ type: 'production-team-save', data: { owner: get('owner'), flows } });
        render(); flash('Equipe salva. Vale para as próximas demandas.');
      }
    } catch (error) { if (button) button.disabled = false; await fail(error, status); }
  });
}

// ---- Redesenhar sem tirar a pessoa do lugar --------------------------------------------------------
// O app redesenha a tela inteira (innerHTML). No painel isso tirava o foco do campo, zerava a rolagem e trocava o
// título ou a data que a pessoa estava digitando pelo valor gravado. O app chama panelSpot antes de redesenhar e
// restorePanelSpot depois.

/** Chave de um campo do painel que sobrevive ao redesenho: id, nome ou a propriedade (o título só tem esta). */
const spotKey = el => el?.id || el?.name || el?.dataset?.pdProp || '';

/** Onde a pessoa está no painel: o campo com foco (texto não salvo e cursor), a rolagem e o "Anexar arquivo" aberto. */
export function panelSpot(doc) {
  const panel = doc.querySelector('[data-pd-panel]');
  if (!panel) return null;
  let active = doc.activeElement;
  // No select do app (g-select) o foco fica num botão; a chave é a do select ao lado dele.
  const wrap = active?.closest?.('.g-select');
  if (wrap) active = wrap.querySelector('select') || active;
  const field = active && panel.contains(active) && spotKey(active)
    ? { key: spotKey(active), value: active.value, saved: active.dataset?.saved, start: active.selectionStart, end: active.selectionEnd } : null;
  return { id: panel.dataset.pdPanel, field, scroll: panel.querySelector('.pd-panel-body')?.scrollTop || 0, attach: !!panel.querySelector('.pd-attach')?.open };
}

/** Devolve a pessoa ao lugar guardado (se é a mesma demanda) e põe a etapa atual no meio da fileira de etapas. */
export function restorePanelSpot(doc, spot) {
  const panel = doc.querySelector('[data-pd-panel]');
  if (!panel) return;
  const steps = panel.querySelector('.pd-steps'), current = steps?.querySelector('[aria-current="step"]');
  // O app rola com scroll-behavior: smooth; aqui a volta é instantânea, sem a tela correr do topo até o lugar.
  if (current) {
    const row = steps.getBoundingClientRect(), chip = current.getBoundingClientRect();
    steps.scrollTo({ left: Math.max(0, steps.scrollLeft + chip.left - row.left - (row.width - chip.width) / 2), behavior: 'instant' });
  }
  if (!spot || spot.id !== panel.dataset.pdPanel) return;
  panel.querySelector('.pd-panel-body')?.scrollTo({ top: spot.scroll, behavior: 'instant' });
  if (spot.attach) { const attach = panel.querySelector('.pd-attach'); if (attach) attach.open = true; }
  const el = spot.field && [...panel.querySelectorAll('input, textarea, select')].find(x => spotKey(x) === spot.field.key);
  if (!el) return;
  // Título e data não têm rascunho: o que estava digitado e ainda não foi salvo volta para o campo.
  if (spot.field.saved !== undefined && spot.field.value !== spot.field.saved) el.value = spot.field.value;
  const focus = () => (el.closest?.('.g-select')?.querySelector('.g-select-trigger') || el).focus({ preventScroll: true });
  // O select do app só vira g-select (com o botão que recebe o foco) no quadro seguinte ao desenho: o foco espera,
  // a não ser que a pessoa já tenha ido para outro lugar.
  if (el.tagName === 'SELECT' && !el.closest?.('.g-select')) {
    requestAnimationFrame(() => requestAnimationFrame(() => { if (el.isConnected && (!doc.activeElement || doc.activeElement === doc.body)) focus(); }));
    return;
  }
  focus();
  if (spot.field.start != null && typeof el.setSelectionRange === 'function') {
    try { el.setSelectionRange(spot.field.start, spot.field.end); } catch { /* data e select não têm cursor */ }
  }
}
