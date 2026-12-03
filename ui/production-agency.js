// Minhas demandas (spec 11.3) e Fluxos de produção (spec 11.4). As funções *Html são puras (testadas sem DOM);
// myDemandsPage e flowsPage guardam o estado da tela e ligam os ouvintes uma vez só. Minhas demandas abre na agência
// (#agency/my-demands) e na subconta (#my-demands, para funções de conta). Toda regra de permissão é do servidor.
import { icon } from './icons.js';
import { ask } from './ask.js';
import { statusLabel, statusTone, zonedParts } from './social-data.js';
import { flowProblems, markerPhase, presetFlows, productionLimits, productionMarkers, productionPhases } from './production-data.js';

const h = x => String(x ?? '').replace(/[&<>"']/g, v => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[v]);
const pad = n => String(n).padStart(2, '0');
const dateTime = (iso, zone) => { if (!iso) return '—'; const p = zonedParts(iso, zone); return `${pad(p.d)}/${pad(p.m)} ${pad(p.h)}:${pad(p.mi)}`; };
const option = (value, label, selected) => `<option value="${h(value)}"${selected ? ' selected' : ''}>${h(label)}</option>`;
const markerIcon = { client_approval: 'users', scheduled: 'clock', published: 'send' };
const kindName = { post: 'Post para redes', general: 'Demanda avulsa' };
const localZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo'; } catch { return 'America/Sao_Paulo'; } };

// ---- Minhas demandas --------------------------------------------------------------------------------

const groups = [['late', 'Atrasadas'], ['today', 'Hoje'], ['week', 'Esta semana'], ['later', 'Depois']];
const counters = [['late', 'Atrasadas'], ['today', 'Para hoje'], ['week', 'Próximos 7 dias'], ['', 'Todas']];

/** O link de uma linha: abre a subconta da demanda com o painel dela por cima da Produção. */
export const demandHref = row => `?workspace=${encodeURIComponent(row.workspace_id)}#production/${encodeURIComponent(row.demand_id)}`;

function mineRow(row, zone) {
  const post = row.post_status ? `<span class="badge ${h(statusTone[row.post_status] || '')}">${h(statusLabel[row.post_status] || row.post_status)}</span>` : '';
  return `<article class="md-row${row.bucket === 'late' ? ' is-late' : ''}" data-md-row="${h(row.key)}">
    <a class="md-main" href="${h(demandHref(row))}"><small>${h(row.code)}</small><span>${h(row.title)}</span></a>
    <span class="md-client">${h(row.client || '—')}</span>
    <span class="md-step"><span>${h(row.step_name)}</span><small>${h(row.flow_name)}</small></span>
    <span class="md-due">${icon('clock', 13)} ${dateTime(row.step_due || row.due, zone)}</span>
    <span class="md-post">${post}</span>
  </article>`;
}

/**
 * Minhas demandas: abas "Na minha vez" e "Sou dono", contadores (os números vêm do servidor, de todas as linhas
 * abertas), filtro por cliente, o botão de avisos deste aparelho e as linhas agrupadas pelo prazo da etapa.
 */
export function myDemandsHtml(state = {}, nowMs = Date.now(), zone = 'America/Sao_Paulo') {
  const { rows = [], counts = {}, tab = 'turn', client = '', clients = [], bucket = '', pushState = '', next = '', loading = false, error = '' } = state;
  const tabs = [['turn', 'Na minha vez'], ['owner', 'Sou dono']]
    .map(([key, label]) => `<button type="button" class="md-tab" data-md-tab="${key}" aria-pressed="${tab === key}">${h(label)}</button>`).join('');
  const count = counters.map(([key, label]) => `<button type="button" class="md-count md-count-${key || 'all'}" data-md-bucket="${key}" aria-pressed="${bucket === key}"><b>${Number(counts[key || 'all']) || 0}</b><span>${h(label)}</span></button>`).join('');
  const filter = clients.length > 1 || client ? `<label class="md-filter">Cliente<select data-md-client>${option('', 'Todos os clientes', !client)}${clients.map(c => option(c.id, c.name, c.id === client)).join('')}</select></label>` : '';
  const push = pushState === 'unsupported' ? '<p class="dim md-push-note">Este navegador não recebe avisos.</p>'
    : pushState === 'on' ? `<button type="button" class="secondary md-push is-on" data-md-push="off" title="Clique para desligar">${icon('bell', 15)} Avisos ligados neste aparelho</button>`
      : `<button type="button" class="secondary md-push" data-md-push="on">${icon('bell', 15)} Receber avisos de produção neste aparelho</button>`;
  const empty = tab === 'owner' ? 'Nenhuma demanda sua em aberto' : 'Nenhuma demanda na sua vez';
  const body = error ? `<p class="pd-alert" role="alert">${icon('alert', 15)} ${h(error)}</p>`
    : loading && !rows.length ? '<p class="dim md-none">Carregando suas demandas…</p>'
      : !rows.length ? `<div class="empty md-empty">${icon('check', 26)}<strong>${empty}${bucket ? ' neste prazo' : ''}</strong><p>Quando uma demanda chegar à sua etapa, ela aparece aqui, de todos os clientes.</p></div>`
        : groups.map(([key, label]) => {
          const list = rows.filter(row => row.bucket === key);
          return list.length ? `<section class="surface md-group md-${key}" data-md-group="${key}"><h2><span>${label}</span><b>${list.length}</b></h2>${list.map(row => mineRow(row, zone)).join('')}</section>` : '';
        }).join('');
  return `<div class="md" data-md-root>
    <div class="md-bar"><div class="md-tabs" role="group" aria-label="Quais demandas">${tabs}</div><div class="md-tools">${filter}${push}</div></div>
    <div class="md-counts" role="group" aria-label="Filtrar pelo prazo">${count}</div>
    <div class="md-groups">${body}</div>
    ${next && !error ? `<button type="button" class="secondary md-more" data-md-more${loading ? ' disabled' : ''}>Carregar mais</button>` : ''}
  </div>`;
}

const md = { tab: 'turn', client: '', bucket: '', rows: [], counts: null, next: '', loading: false, error: '', push: '', seen: new Map(), loadedAt: 0, ask: 0, host: null };

async function loadMine(more = false) {
  const host = md.host, ticket = ++md.ask;
  if (!host) return;
  const query = new URLSearchParams({ tab: md.tab, zone: localZone() });
  if (md.client) query.set('client', md.client);
  if (md.bucket) query.set('bucket', md.bucket);
  if (more && md.next) query.set('after', md.next);
  md.loading = true; md.error = '';
  if (!more) { md.rows = []; md.next = ''; }
  host.rerender();
  try {
    const answer = await host.api(`/api/production/mine?${query}`);
    if (ticket !== md.ask) return;
    md.rows = more ? [...md.rows, ...answer.rows] : answer.rows;
    md.counts = answer.counts; md.next = answer.next || '';
    for (const row of answer.rows) if (row.workspace_id) md.seen.set(row.workspace_id, row.client || row.workspace_id);
  } catch (problem) {
    if (ticket === md.ask) md.error = problem.message || 'Não foi possível carregar as demandas.';
  } finally {
    if (ticket === md.ask) { md.loading = false; md.loadedAt = Date.now(); md.host?.rerender(); }
  }
}

const pushReady = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;

async function pushStatus() {
  if (!pushReady()) { md.push = 'unsupported'; return; }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/push/');
    const sub = await reg?.pushManager.getSubscription();
    md.push = sub ? ((await md.host.api('/api/production/push', { action: 'status', endpoint: sub.endpoint })).on ? 'on' : 'off') : 'off';
  } catch { md.push = 'off'; }
}

async function pushOn() {
  const { api } = md.host;
  const { key } = await api('/api/push/key');
  if (!key) throw Error('Os avisos ainda não foram configurados no servidor (WEB_PUSH_PUBLIC_KEY).');
  if (await Notification.requestPermission() !== 'granted') throw Error('Permita as notificações nas configurações do navegador.');
  const reg = await navigator.serviceWorker.register('/push/sw.js', { scope: '/push/' });
  const raw = atob((key + '='.repeat((4 - key.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, ch => ch.charCodeAt(0)) });
  await api('/api/production/push', { action: 'subscribe', subscription: sub.toJSON(), app: 'graao' });
  md.push = 'on';
}

async function pushOff() {
  const reg = await navigator.serviceWorker.getRegistration('/push/');
  const sub = await reg?.pushManager.getSubscription();
  // A inscrição do navegador fica: o mesmo aparelho pode receber outros avisos do graao.
  if (sub) await md.host.api('/api/production/push', { action: 'unsubscribe', endpoint: sub.endpoint });
  md.push = 'off';
}

/**
 * A tela Minhas demandas com o estado guardado aqui. `host` = { api, flash, rerender, clients? }: a agência passa a
 * lista das subcontas; a subconta usa os clientes que já apareceram nas linhas.
 */
export function myDemandsPage(host) {
  md.host = host;
  install();
  if (!md.loading && (!md.counts && !md.error || Date.now() - md.loadedAt > 60_000)) {
    queueMicrotask(() => loadMine());
    if (!md.push) queueMicrotask(async () => { await pushStatus(); md.host?.rerender(); });
  }
  const clients = host.clients?.length ? host.clients : [...md.seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  return myDemandsHtml({ rows: md.rows, counts: md.counts || {}, tab: md.tab, client: md.client, clients, bucket: md.bucket, pushState: md.push, next: md.next, loading: md.loading, error: md.error }, Date.now(), localZone());
}

let subHost = null;
/** A subconta liga aqui o api, o flash e o render dela, uma vez, ao abrir o app. */
export function bindMyDemands(host) { subHost = host; }
export const myDemandsScreen = () => subHost ? myDemandsPage(subHost) : '';

// ---- Fluxos de produção ---------------------------------------------------------------------------------

/** A lista de fluxos da agência. Só quem muda as configurações da agência vê os botões (o servidor confere). */
export function flowsHtml(flows = [], { canEdit = false } = {}) {
  const list = [...flows].sort((a, b) => Number(Boolean(a.archived)) - Number(Boolean(b.archived)));
  const button = (act, label, id, ico, cls = 'secondary') => `<button type="button" class="${cls}" data-fl-act="${act}" data-id="${h(id)}">${icon(ico, 15)} ${h(label)}</button>`;
  const card = flow => {
    const days = flow.steps.reduce((sum, s) => sum + (Number(s.days) || 0), 0);
    const remove = button('delete', 'Excluir', flow.id, 'trash', 'danger plain');
    const tools = !canEdit ? '' : flow.archived ? `${button('restore', 'Restaurar', flow.id, 'undo')}${button('duplicate', 'Duplicar', flow.id, 'copy')}${remove}`
      : `${button('edit', 'Editar', flow.id, 'edit', 'primary')}${button('duplicate', 'Duplicar', flow.id, 'copy')}${button('archive', 'Arquivar', flow.id, 'box')}${remove}`;
    return `<article class="surface fl-card${flow.archived ? ' is-archived' : ''}" data-fl-flow="${h(flow.id)}">
      <header><div><h2>${h(flow.name)}</h2><p class="dim">${flow.kind === 'post' ? 'Cria um post no planejador' : 'Sem post'} · ${flow.steps.length} etapas · ${days} dia${days === 1 ? '' : 's'} no total${flow.archived ? ' · <span class="badge">Arquivado</span>' : ''}</p></div>${tools ? `<div class="inline-gap">${tools}</div>` : ''}</header>
      <ol class="fl-chips">${flow.steps.map(s => `<li class="phase-${h(s.phase)}">${s.marker ? icon(markerIcon[s.marker], 12) : ''}<span>${h(s.name)}</span><small>${Number(s.days) || 0} d</small></li>`).join('')}</ol>
    </article>`;
  };
  const tools = canEdit ? `<div class="surface fl-tools">
      <label>Novo a partir de modelo<select data-fl-model>${presetFlows().map(p => option(p.kind, p.name, false)).join('')}</select></label>
      <button type="button" class="primary" data-fl-act="new">${icon('plus', 15)} Criar fluxo</button>
      <span class="fl-gap"></span>
      <button type="button" class="secondary" data-fl-act="rebuild" title="Reconstrói Minhas demandas a partir das subcontas">${icon('refresh', 15)} Refazer índice</button>
    </div>` : '';
  return `${tools}<p class="dim fl-intro">Os fluxos valem para todas as subcontas. Mudar o nome, os dias ou a ordem das etapas vale na hora para as demandas abertas. ${flows.length} de ${productionLimits.flows} fluxos, contando os arquivados.</p>
    ${list.length ? `<div class="fl-list">${list.map(card).join('')}</div>` : '<div class="empty"><strong>Nenhum fluxo</strong><p>Crie um a partir de um modelo.</p></div>'}`;
}

/**
 * O editor de um fluxo. Num fluxo salvo (com id), as marcas não mudam e a fase de uma etapa com marca fica travada,
 * com o texto "Para mudar isto, duplique o fluxo" (spec 4.5). Os problemas travam o Salvar.
 */
export function flowEditorHtml(flow, problems = []) {
  const saved = Boolean(flow.id), post = flow.kind === 'post', steps = flow.steps || [], last = steps.length - 1;
  const phases = current => productionPhases.map(([key, label]) => option(key, label, key === current)).join('');
  const markers = current => option('', 'Sem marca', !current) + productionMarkers.map(([key, label]) => option(key, label, key === current)).join('');
  const rows = steps.map((s, n) => {
    const locked = saved && Boolean(s.marker);
    return `<li class="fl-step${locked ? ' is-locked' : ''}" data-fl-step="${n}">
      <span class="fl-grip" draggable="true" data-fl-grip="${n}" title="Arraste para reordenar">${icon('updown', 15)}</span>
      <input type="hidden" name="id-${n}" value="${h(s.id)}">
      <label class="fl-name">Etapa ${n + 1}<input name="name-${n}" value="${h(s.name)}" maxlength="${productionLimits.name}" required></label>
      <label>Fase<select name="phase-${n}"${locked ? ' disabled' : ''}>${phases(s.phase)}</select></label>
      <label class="fl-days">Dias<input name="days-${n}" type="number" min="0" max="${productionLimits.maxDays}" step="1" value="${h(s.days)}" required></label>
      ${post ? `<label>Marca<select name="marker-${n}"${saved ? ' disabled' : ''}>${markers(s.marker)}</select></label>` : ''}
      <div class="fl-step-tools">
        <button type="button" class="icon-btn" data-fl-move="up" data-n="${n}" aria-label="Subir a etapa ${n + 1}"${n === 0 ? ' disabled' : ''}>${icon('arrowUp', 15)}</button>
        <button type="button" class="icon-btn" data-fl-move="down" data-n="${n}" aria-label="Descer a etapa ${n + 1}"${n === last ? ' disabled' : ''}>${icon('arrowDown', 15)}</button>
        <button type="button" class="icon-btn" data-fl-remove="${n}" aria-label="Remover a etapa ${n + 1}"${locked || steps.length <= 2 ? ' disabled' : ''}>${icon('trash', 15)}</button>
      </div>
      ${locked ? `<small class="fl-lock">${icon('lock', 12)} A marca e a fase desta etapa ficam como estão. Para mudar isto, duplique o fluxo.</small>` : ''}
    </li>`;
  }).join('');
  return `<form class="fl-editor" data-fl-editor novalidate>
    <div class="surface fl-head">
      <label>Nome do fluxo<input name="name" value="${h(flow.name)}" maxlength="${productionLimits.name}" required></label>
      <label>Tipo<select name="kind"${saved ? ' disabled' : ''}>${Object.entries(kindName).map(([key, label]) => option(key, label, key === flow.kind)).join('')}</select></label>
      ${saved ? '<p class="dim">O tipo e as marcas de um fluxo salvo não mudam. Para isso, duplique o fluxo, ajuste a cópia e arquive o antigo.</p>' : ''}
    </div>
    <div data-fl-problems>${problemsHtml(problems)}</div>
    <ol class="fl-steps">${rows}</ol>
    <div class="fl-foot">
      <button type="button" class="secondary" data-fl-act="add-step"${steps.length >= productionLimits.steps ? ' disabled' : ''}>${icon('plus', 15)} Adicionar etapa</button>
      <span class="fl-gap"></span>
      <button type="button" class="secondary" data-fl-act="cancel">Cancelar</button>
      <button type="button" class="primary" data-fl-act="save"${problems.length ? ' disabled' : ''}>Salvar fluxo</button>
    </div>
  </form>`;
}
const problemsHtml = problems => problems.length ? `<div class="pd-alert fl-problems" role="alert">${icon('alert', 15)}<ul>${problems.map(p => `<li>${h(p)}</li>`).join('')}</ul></div>` : '';

const pf = { draft: null, error: '', host: null, dragging: -1 };
// Para conferir antes de salvar, as etapas novas (sem id) recebem um id provisório: o servidor dá o definitivo.
const draftProblems = () => [...flowProblems({ ...pf.draft, steps: pf.draft.steps.map((s, n) => ({ ...s, id: s.id || `nova-${n}` })) }), ...(pf.error ? [pf.error] : [])];

/** Lê o formulário para o rascunho. Campos travados (disabled) ficam com o valor do rascunho. */
function syncDraft(form) {
  if (!form || !pf.draft) return;
  const f = form.elements, d = pf.draft;
  d.name = f.name.value;
  if (!f.kind.disabled) d.kind = f.kind.value;
  d.steps.forEach((s, n) => {
    s.name = f[`name-${n}`]?.value ?? s.name;
    const days = f[`days-${n}`]?.value;
    s.days = days === '' || days === undefined ? s.days : Number(days);
    if (f[`phase-${n}`] && !f[`phase-${n}`].disabled) s.phase = f[`phase-${n}`].value;
    if (f[`marker-${n}`] && !f[`marker-${n}`].disabled) s.marker = f[`marker-${n}`].value;
  });
  if (d.kind !== 'post') for (const s of d.steps) s.marker = '';
}

/** A tela Fluxos de produção. `host` = { flows, canEdit, act, api, flash, rerender }. */
export function flowsPage(host) {
  pf.host = host;
  install();
  if (!pf.draft) return `<div class="pf" data-fl-root>${flowsHtml(host.flows, { canEdit: host.canEdit })}</div>`;
  return `<div class="pf" data-fl-root><div class="fl-bar"><button type="button" class="secondary" data-fl-act="cancel">${icon('left', 15)} Voltar aos fluxos</button>
    <h2>${pf.draft.id ? 'Editar fluxo' : 'Novo fluxo'}</h2></div>${flowEditorHtml(pf.draft, draftProblems())}</div>`;
}
/** Sai do editor (ao trocar de página na agência). */
export const leaveFlows = () => { pf.draft = null; pf.error = ''; };

async function flowAction(button) {
  const { act, api, flash, rerender, flows } = pf.host, id = button.dataset.id, form = button.closest('form');
  const flow = (flows || []).find(f => f.id === id);
  switch (button.dataset.flAct) {
    case 'new': {
      const kind = document.querySelector('[data-fl-model]')?.value || 'post';
      const model = presetFlows().find(f => f.kind === kind);
      pf.draft = { id: '', name: model.name, kind, steps: model.steps.map(s => ({ ...s, id: '' })) }; pf.error = '';
      return rerender();
    }
    case 'edit': if (flow) { pf.draft = structuredClone(flow); pf.error = ''; rerender(); } return;
    case 'cancel': leaveFlows(); return rerender();
    case 'duplicate': await act('production-flow-duplicate', { id }); flash('Cópia criada. Ajuste a cópia e, se for o caso, arquive o fluxo antigo.'); return rerender();
    case 'archive':
      if (!await ask(`Arquivar “${flow?.name || 'este fluxo'}”?`, { text: 'Ele sai das opções de demanda nova. As demandas que já estão nele seguem até fechar. Dá para restaurar depois.', ok: 'Arquivar' })) return;
      await act('production-flow-archive', { id, data: { archived: true } }); flash('Fluxo arquivado.'); return rerender();
    case 'restore': await act('production-flow-archive', { id, data: { archived: false } }); flash('Fluxo restaurado.'); return rerender();
    case 'delete': {
      const name = flow?.name || 'este fluxo';
      if (!await ask(`Excluir “${name}”?`, { text: 'O fluxo sai da agência e de todas as subcontas, junto com as demandas dele, e não dá para desfazer. Para só tirá-lo das demandas novas, arquive.', ok: 'Excluir' })) return;
      let demands = 0;
      try { await act('production-flow-delete', { id }); } catch (problem) {
        // O fluxo tem demandas (FLOW_HAS_DEMANDS): o servidor diz quantas e onde, e só exclui com a contagem confirmada.
        if (problem.code !== 'FLOW_HAS_DEMANDS') throw problem;
        demands = problem.demands;
        if (!await ask(`Excluir também ${demands === 1 ? '1 demanda' : `${demands} demandas`}?`, { text: problem.message, ok: 'Excluir tudo' })) return;
        await act('production-flow-delete', { id, data: { demands } });
      }
      flash(demands ? `Fluxo excluído, com ${demands === 1 ? '1 demanda' : `${demands} demandas`}.` : 'Fluxo excluído.');
      return rerender();
    }
    case 'rebuild': {
      if (!await ask('Refazer o índice de produção?', { text: 'Minhas demandas é montada de novo a partir de todas as subcontas. Use quando a lista parecer desatualizada. Pode levar alguns minutos.', ok: 'Refazer', danger: false })) return;
      const { started } = await api('/api/production/rebuild', {});
      return flash(`Refazendo o índice de ${started} subconta${started === 1 ? '' : 's'}.`);
    }
    case 'add-step': {
      syncDraft(form);
      const steps = pf.draft.steps;
      steps.splice(Math.max(0, steps.length - 1), 0, { id: '', name: 'Nova etapa', phase: 'doing', days: 1, marker: '' });
      return rerender();
    }
    case 'save': {
      syncDraft(form); pf.error = '';
      if (draftProblems().length) return rerender();
      const { id: flowId, name, kind, steps } = pf.draft;
      try {
        await act('production-flow-save', { id: flowId || undefined, data: { name: name.trim(), kind, steps: steps.map(s => ({ id: s.id, name: s.name.trim(), phase: s.phase, days: s.days, marker: s.marker || '' })) } });
      } catch (problem) { pf.error = problem.message; return rerender(); }
      leaveFlows();
      flash(flowId ? 'Fluxo salvo. As demandas abertas já seguem a versão nova.' : 'Fluxo criado. Ele já aparece nas subcontas.');
      return rerender();
    }
  }
}

function moveStep(from, to) {
  const steps = pf.draft?.steps;
  if (!steps || from === to || from < 0 || to < 0 || from >= steps.length || to >= steps.length) return;
  const [step] = steps.splice(from, 1);
  steps.splice(to, 0, step);
  pf.error = '';
  pf.host.rerender();
}

// ---- Ouvintes ----------------------------------------------------------------------------------------------

let installed = false;
function install() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('click', async ev => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    const mine = target.closest('[data-md-root]');
    if (mine && md.host) {
      const tab = target.closest('[data-md-tab]'), bucket = target.closest('[data-md-bucket]'), more = target.closest('[data-md-more]'), push = target.closest('[data-md-push]');
      if (tab) { if (md.tab !== tab.dataset.mdTab) { md.tab = tab.dataset.mdTab; md.bucket = ''; await loadMine(); } return; }
      if (bucket) { md.bucket = bucket.dataset.mdBucket === md.bucket ? '' : bucket.dataset.mdBucket; await loadMine(); return; }
      if (more) { await loadMine(true); return; }
      if (push) {
        push.disabled = true;
        try {
          if (push.dataset.mdPush === 'off') { await pushOff(); md.host.flash('Avisos de produção desligados neste aparelho.'); }
          else { await pushOn(); md.host.flash('Avisos de produção ligados neste aparelho.'); }
        } catch (problem) { md.host.flash(problem.message || 'Não foi possível mudar os avisos.', true); }
        md.host.rerender();
      }
      return;
    }
    const root = target.closest('[data-fl-root]');
    if (!root || !pf.host) return;
    const act = target.closest('[data-fl-act]'), move = target.closest('[data-fl-move]'), remove = target.closest('[data-fl-remove]');
    try {
      if (act && !act.disabled) {
        act.disabled = true;
        try { await flowAction(act); } finally { if (act.isConnected) act.disabled = false; }
        return;
      }
      if (move && !move.disabled) { syncDraft(move.closest('form')); const n = Number(move.dataset.n); moveStep(n, move.dataset.flMove === 'up' ? n - 1 : n + 1); return; }
      if (remove && !remove.disabled) { syncDraft(remove.closest('form')); pf.draft.steps.splice(Number(remove.dataset.flRemove), 1); pf.error = ''; pf.host.rerender(); }
    } catch (problem) {
      pf.host.flash(problem.message || 'Não foi possível concluir.', true);
      pf.host.rerender();
    }
  });
  document.addEventListener('change', async ev => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (target?.matches('[data-md-client]') && md.host) { md.client = target.value; await loadMine(); return; }
    const form = target?.closest('[data-fl-editor]');
    if (!form || !pf.draft || !target.matches('select')) return;
    syncDraft(form);
    // Uma marca escolhida leva a etapa para a fase que a marca pede.
    const m = /^marker-(\d+)$/.exec(target.name);
    if (m && target.value) pf.draft.steps[Number(m[1])].phase = markerPhase[target.value];
    pf.error = '';
    pf.host.rerender();
  });
  document.addEventListener('input', ev => {
    const form = ev.target instanceof Element ? ev.target.closest('[data-fl-editor]') : null;
    if (!form || !pf.draft) return;
    syncDraft(form); pf.error = '';
    // Sem redesenhar a tela (o cursor fica onde está): só a caixa de problemas e o Salvar.
    const problems = draftProblems();
    const box = form.querySelector('[data-fl-problems]');
    if (box) box.innerHTML = problemsHtml(problems);
    const save = form.querySelector('[data-fl-act="save"]');
    if (save) save.disabled = problems.length > 0;
  });
  document.addEventListener('dragstart', ev => {
    const grip = ev.target instanceof Element ? ev.target.closest('[data-fl-grip]') : null;
    if (!grip || !pf.draft) return;
    syncDraft(grip.closest('form'));
    pf.dragging = Number(grip.dataset.flGrip);
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('application/x-graao-step', String(pf.dragging));
    grip.closest('[data-fl-step]')?.classList.add('is-dragging');
  });
  document.addEventListener('dragover', ev => {
    const step = pf.dragging >= 0 && ev.target instanceof Element ? ev.target.closest('[data-fl-step]') : null;
    if (!step) return;
    ev.preventDefault();
    for (const el of document.querySelectorAll('.fl-step.is-over')) if (el !== step) el.classList.remove('is-over');
    step.classList.add('is-over');
  });
  document.addEventListener('drop', ev => {
    const step = pf.dragging >= 0 && ev.target instanceof Element ? ev.target.closest('[data-fl-step]') : null;
    if (!step) return;
    ev.preventDefault();
    const from = pf.dragging; pf.dragging = -1;
    moveStep(from, Number(step.dataset.flStep));
  });
  document.addEventListener('dragend', () => {
    pf.dragging = -1;
    for (const el of document.querySelectorAll('.fl-step.is-over, .fl-step.is-dragging')) el.classList.remove('is-over', 'is-dragging');
  });
}
