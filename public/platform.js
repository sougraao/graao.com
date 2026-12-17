// Página Plataforma (admin geral, só o dono): plano, uso e limites dos serviços externos, a partir da View
// que /api/platform/usage devolve. Puro: recebe os dados e o escape/tradução, devolve HTML.
import { formatAmount, dayMonth } from './platform-format.js';

export { formatAmount };

const PLAN_NAMES = { free: 'Free', pro: 'Pro', hobby: 'Hobby' };
const SETUP = {
  supabase: 'a função go_platform_usage no SQL Editor do Supabase',
  vercel: 'VERCEL_API_TOKEN e VERCEL_TEAM_ID',
  cloudflare: 'CLOUDFLARE_API_TOKEN',
  hostinger: 'HOSTINGER_API_TOKEN',
  wuzapi: 'WUZAPI_BASE_URL e WUZAPI_ADMIN_TOKEN',
  resend: 'RESEND_API_KEY com acesso total',
  meta: 'META_APP_ID e META_APP_SECRET',
  sotaque: 'GRAAO_SOTAQUE=1 com o banco da rede (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e GO_STORAGE_KEY)'
};
const LEVEL_TEXT = { ok: 'Normal', warn: 'Atenção', critical: 'Urgente' };

const alerting = view => view.services.flatMap(service => service.status === 'ok'
  ? service.metrics.filter(m => m.level === 'warn' || m.level === 'critical').map(m => ({ service, metric: m })) : []);

function metricValue(metric) {
  const kind = metric.kind || 'usage';
  if (kind === 'deadline') return `vence em ${formatAmount(metric.used, 'days')}`;
  if (kind === 'check') return metric.note || '';
  if (kind === 'floor') return `${formatAmount(metric.used, metric.unit)} (mínimo ${formatAmount(metric.limit, metric.unit)})`;
  if (metric.used === null || metric.used === undefined) return metric.note || 'sem dados';
  return metric.limit ? `${formatAmount(metric.used, metric.unit)} de ${formatAmount(metric.limit, metric.unit)}` : formatAmount(metric.used, metric.unit);
}

function metricRow(metric, h) {
  const level = ['warn', 'critical'].includes(metric.level) ? metric.level : 'ok';
  const badge = metric.kind === 'check' ? (metric.used === null || metric.used === undefined ? '—' : metric.used ? 'OK' : 'Pendente')
    : metric.pct !== null && metric.pct !== undefined ? `${Math.round(metric.pct)}%`
    : metric.used === null || metric.used === undefined ? '—' : LEVEL_TEXT[level];
  const bar = metric.pct !== null && metric.pct !== undefined
    ? `<span class="pf-bar ${level}" aria-hidden="true"><span data-w="${Math.max(0, Math.min(100, Math.round(metric.pct)))}"></span></span>` : '';
  const forecast = metric.projection === 'safe' ? 'não estoura neste ciclo'
    : metric.projection ? `no ritmo atual: cheio em ${dayMonth(metric.projection)}` : '';
  return `<div class="pf-metric"><div class="pf-row"><span>${h(metric.label)}</span><span class="pf-level ${level}">${h(badge)}</span></div>
    ${bar}<small class="pf-detail">${h(metricValue(metric))}${forecast ? ` · ${h(forecast)}` : ''}</small></div>`;
}

function card(service, h) {
  const plan = PLAN_NAMES[service.plan] || service.plan || '';
  const link = service.link ? `<a class="pf-link" href="${h(service.link)}" target="_blank" rel="noopener">Painel ↗</a>` : '';
  let body;
  if (service.status === 'error') {
    body = `<p class="pf-error"><b>Não consegui ler os dados:</b> ${h(service.error || 'erro desconhecido')}${service.service === 'supabase' ? '. Confira se a função go_platform_usage foi criada no SQL Editor.' : ''}</p>`;
  } else {
    body = service.metrics.map(metric => metricRow(metric, h)).join('') || '<p class="pf-empty">Sem métricas.</p>';
  }
  return `<article class="surface pf-card ${h(service.status)}" data-service="${h(service.service)}"><header class="pf-card-head"><div><h2>${h(service.name)}</h2>${plan ? `<span class="pf-plan">${h(plan)}</span>` : ''}</div>${link}</header>${body}</article>`;
}

/** Serviços ainda sem chave no servidor: uma linha cada, em vez de um cartão vazio no meio dos números. */
function pendingList(services, h, tr) {
  if (!services.length) return '';
  const rows = services.map(service => `<li data-service="${h(service.service)}"><div><b>${h(service.name)}</b><span>Configure ${h(SETUP[service.service] || 'as variáveis do serviço')}</span></div>${service.link ? `<a class="pf-link" href="${h(service.link)}" target="_blank" rel="noopener">Painel ↗</a>` : ''}</li>`).join('');
  return `<section class="surface padded pf-pending"><h2>${h(tr('Ainda não conectados'))}</h2>
    <p class="pf-detail">${h(tr('Sem a chave no servidor, estes serviços não são conferidos nem avisam. O passo a passo está em docs/plataforma-limites.md.'))}</p><ul>${rows}</ul></section>`;
}

/** A faixa de aviso (página Plataforma e painel da agência). Vazia quando nada está em 80% ou mais. */
export function platformBanner(view, { h, tr = x => x, link = true }) {
  const items = alerting(view);
  if (!items.length) return '';
  const worst = items.some(({ metric }) => metric.level === 'critical') ? 'critical' : 'warn';
  const title = `${items.length} ${items.length === 1 ? 'limite perto de estourar' : 'limites perto de estourar'}`;
  const list = items.map(({ service, metric }) => `${service.name} · ${metric.label} ${metric.pct !== null && metric.pct !== undefined ? `${Math.round(metric.pct)}%` : metricValue(metric)}`).join('  ·  ');
  return `<div class="surface padded pf-banner ${worst}" role="status"><div><b>${h(tr(title))}</b><span>${h(list)}</span></div>${link ? `<a class="secondary" href="#agency/plataforma">${h(tr('Ver Plataforma'))}</a>` : ''}</div>`;
}

const AGENCY_STATUS = { Unverified: 'Celular não confirmado', PlanRequired: 'Esperando o plano', Trial: 'Em teste', Active: 'Ativa', PastDue: 'Em atraso',
  Courtesy: 'Cortesia', Blocked: 'Bloqueada', Exempt: 'Raiz' };
const BLOCKED_REASON = { payment_failed: 'pagamento recusado', cancelled: 'cancelada', dispute: 'contestação', trial_ended: 'fim do teste', courtesy_ended: 'fim da cortesia' };

function agencyWhen(row) {
  if (row.cancelAt) return `cancela em ${dayMonth(row.cancelAt)}`;
  if (row.status === 'Trial' && row.trialEndsAt) return `teste até ${dayMonth(row.trialEndsAt)}`;
  if (row.nextChargeAt && ['Active', 'PastDue'].includes(row.status)) return `cobra em ${dayMonth(row.nextChargeAt)}`;
  if (row.status === 'Blocked') return BLOCKED_REASON[row.blockedReason] || '';
  if (row.status === 'Courtesy' && row.courtesy?.reason) return row.courtesy.reason;
  return '';
}

/** A linha aparece com esta busca e este estado? O navegador usa a mesma regra ao digitar (agency.js). */
export const agencyMatches = (text, status, query = '', wanted = '') => (!wanted || status === wanted) && (!query.trim() || text.includes(query.trim().toLowerCase()));

/**
 * A lista Agências da página Plataforma (GET /api/platform/agencies): plano, estado e as ações do dono do graao.
 * A busca e o filtro escondem linhas no navegador (data-pf-text e data-pf-status), sem desenhar a página de novo.
 */
export function platformAgencies(list, { h, tr = x => x, error = '', query = '', status = '' }) {
  const options = [['', 'Todos os estados'], ...Object.entries(AGENCY_STATUS).filter(([key]) => key !== 'Exempt')]
    .map(([value, label]) => `<option value="${value}" ${value === status ? 'selected' : ''}>${h(tr(label))}</option>`).join('');
  let shown = 0;
  const button = (ag, label, row, cls = 'secondary') => `<button type="button" class="${cls}" data-ag="${ag}" data-id="${h(row.id)}" data-name="${h(row.name || row.id)}">${h(tr(label))}</button>`;
  const rows = (list || []).map(row => {
    const plan = row.effectivePlan && row.effectivePlan !== row.plan ? `${row.plan || '—'} (vale ${row.effectivePlan})` : row.plan || '—';
    const text = [row.name, row.owner, row.email, row.id].join(' ').toLowerCase();
    const actions = [
      row.status === 'Courtesy' ? button('pf-end-courtesy', 'Encerrar cortesia', row) : button('pf-courtesy', 'Liberar sem cobrança', row),
      row.hasSubscription ? button('pf-resync', 'Reler do AbacatePay', row) : '',
      row.phone ? button('pf-release-phone', 'Liberar o celular', row) : ''
    ].join('');
    const show = agencyMatches(text, row.status, query, status);
    if (show) shown++;
    return `<tr data-pf-text="${h(text)}" data-pf-status="${h(row.status)}"${show ? '' : ' hidden'}>
      <td><b>${h(row.name || row.id)}</b><small class="pf-detail">${h([row.owner, row.email].filter(Boolean).join(' · '))}</small></td>
      <td class="pf-nowrap">${h(row.phone || '—')}</td><td>${h(plan)}</td>
      <td><span class="pf-level ${row.status === 'Blocked' || row.status === 'PastDue' ? 'critical' : row.status === 'Courtesy' ? 'warn' : 'ok'}">${h(tr(AGENCY_STATUS[row.status] || row.status))}</span><small class="pf-detail">${h(agencyWhen(row))}</small></td>
      <td><div class="inline-gap">${actions}</div></td></tr>`;
  }).join('');
  const body = error ? `<p class="form-status" role="alert">${h(error)}</p>`
    : !list ? `<p class="pf-detail">${h(tr('Carregando…'))}</p>`
    : !list.length ? `<p class="pf-empty">${h(tr('Nenhuma agência ainda.'))}</p>`
    : `<div class="pf-agency-tools"><input type="search" data-pf-agency-search value="${h(query)}" placeholder="${h(tr('Buscar por nome, responsável ou e-mail'))}" aria-label="${h(tr('Buscar agência'))}">
        <select data-pf-agency-status aria-label="${h(tr('Filtrar por estado'))}">${options}</select></div>
      <div class="pf-table-wrap"><table class="pf-agencies-table"><thead><tr><th>${h(tr('Agência'))}</th><th>${h(tr('Celular'))}</th><th>${h(tr('Plano'))}</th><th>${h(tr('Estado'))}</th><th>${h(tr('Ações'))}</th></tr></thead>
      <tbody>${rows}</tbody></table></div><p class="pf-empty" data-pf-agency-none${shown ? ' hidden' : ''}>${h(tr('Nenhuma agência com esse filtro.'))}</p>`;
  return `<section class="surface padded pf-agencies"><h2>${h(tr('Agências'))}</h2>
    <p class="pf-detail">${h(tr('O plano e a cobrança de cada agência. Cortesia, fim da cortesia e releitura ficam na auditoria da raiz.'))}</p>${body}</section>`;
}

export function platformPage(view, { h, tr = x => x, extra = '' }) {
  const checked = view.checkedAt ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(view.checkedAt)) : 'ainda não conferido';
  const noChannelText = view.settings.alertEmail
    ? 'O e-mail de alerta está salvo, mas o envio de e-mail não está configurado no servidor (RESEND_API_KEY e PORTAL_EMAIL_FROM). Ative as notificações neste aparelho ou configure o envio.'
    : 'Informe um e-mail ou ative as notificações neste aparelho para ser avisado antes de um limite estourar.';
  const noChannel = !view.channels.email && !view.channels.push
    ? `<div class="surface padded pf-banner warn" role="alert"><div><b>${h(tr('Nenhum canal de alerta ativo'))}</b><span>${h(tr(noChannelText))}</span></div></div>` : '';
  const plans = view.settings.plans || {};
  const option = (value, current) => `<option value="${value}" ${current === value ? 'selected' : ''}>${PLAN_NAMES[value]}</option>`;
  const connected = view.services.filter(service => service.status !== 'not-configured');
  const pending = view.services.filter(service => service.status === 'not-configured');
  return `<div class="page pf">
    <header class="page-head"><div><h1>${h(tr('Plataforma'))}</h1><p>${h(tr('Planos, uso e limites dos serviços que mantêm o graao no ar. Conferido de hora em hora.'))}</p></div>
      <div class="head-actions"><span class="pf-checked">${h(tr('Última conferência'))}: ${h(checked)}</span><button class="secondary" data-ag="pf-check">${h(tr('Conferir agora'))}</button></div></header>
    ${platformBanner(view, { h, tr, link: false })}${noChannel}
    ${connected.length ? `<div class="pf-grid">${connected.map(service => card(service, h)).join('')}</div>` : ''}
    ${pendingList(pending, h, tr)}
    <p class="pf-unmonitored">${h(tr('Sem acompanhamento automático'))}: ${view.unmonitored.map(item => `<a href="${h(item.url)}" target="_blank" rel="noopener">${h(item.name)} ↗</a>`).join(' · ')}</p>
    <section class="surface padded pf-settings"><h2>${h(tr('Alertas e planos'))}</h2>
      <form data-ag-form="pf-settings" class="field-grid">
        <label>${h(tr('E-mail para alertas'))}<input name="alertEmail" type="email" maxlength="200" value="${h(view.settings.alertEmail)}" placeholder="voce@empresa.com"></label>
        <label>${h(tr('Plano do Supabase'))}<select name="supabase">${option('free', plans.supabase || 'free')}${option('pro', plans.supabase)}</select></label>
        <label>${h(tr('Plano da Vercel (se a API não informar)'))}<select name="vercel">${option('hobby', plans.vercel || 'hobby')}${option('pro', plans.vercel)}</select></label>
        <div class="pf-actions"><button class="primary">${h(tr('Salvar'))}</button><p class="form-status" role="status"></p></div>
      </form>
      <div class="pf-push"><button class="secondary" data-ag="pf-push">${h(tr('Ativar notificações neste aparelho'))}</button><span class="pf-checked">${view.settings.pushDevices} ${h(tr(view.settings.pushDevices === 1 ? 'aparelho ativo' : 'aparelhos ativos'))}</span></div>
    </section>
    ${extra}
  </div>`;
}
