// Telas do plano da agência (desenho 2026-11-30, seções 5.2 e 5.5): a escolha do plano no portão, a espera pela
// confirmação do Asaas, a página Plano e cobrança e as faixas do topo. Só monta HTML: quem chama faz as consultas.
// `view` é a resposta de GET /api/billing/agency (publicBilling com fit, pending e payments).
import { agencyPlans, planFeatureText, planLimits, planName } from './agency-data.js';
import { icon } from './icons.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 86400000;
export const TRIAL_DAYS = 15;
/** Onde a tela de login guarda o plano que veio do site (?plano=), até a agência assinar. */
export const PLAN_KEY = 'graao.plano';
/** A volta do Asaas: a tela espera a confirmação por 2 min, consultando a cada 3 s. */
export const PLAN_WAIT_MS = 2 * 60000;

export const priceOf = plan => agencyPlans.find(([name]) => name === plan)?.[1] ?? 0;
export const brl = value => `R$ ${Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2, maximumFractionDigits: 2 })}`;
/** DD/MM no horário de Brasília, o mesmo dos e-mails. */
export const dayMonth = iso => Number.isFinite(Date.parse(iso || '')) ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }) : '';

const fullDate = iso => Number.isFinite(Date.parse(iso || '')) ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';

const thousands = n => n >= 1000 ? `${(n / 1000).toLocaleString('pt-BR')} mil` : String(n);
/** As linhas de cada plano, tiradas de planLimits: o que a escolha e a página mostram embaixo do preço. */
export function planLines(plan) {
  const limit = planLimits[plan];
  if (!limit) return [];
  return [
    `até ${limit.subaccounts} subcontas`,
    `até ${limit.users} usuários`,
    `${thousands(limit.contacts)} contatos`,
    ...(limit.desktop ? ['app desktop e de celular com a sua marca'] : []),
    ...(limit.rebilling ? ['repasse com margem'] : []),
    ...(limit.saas ? ['modo SaaS'] : []),
    ...(limit.apiCreate ? ['subconta criada pela API'] : [])
  ];
}

const FIT = {
  subaccounts: n => `${n} ${n === 1 ? 'subconta ativa' : 'subcontas ativas'} a mais`,
  users: n => `${n} ${n === 1 ? 'usuário' : 'usuários'} a mais`,
  saas: () => 'o modo SaaS ligado',
  rebilling: () => 'repasse com margem ligado',
  desktop: () => 'o app desktop publicado',
  mobile: () => 'o app de celular publicado'
};
const joinAnd = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} e ${list.at(-1)}`;
/** Por que o plano não cabe, a partir do `fit` do servidor (['subaccounts:2', 'saas']). Vazio quando cabe. */
export function fitText(fit = []) {
  const parts = fit.map(item => { const [key, count] = String(item).split(':'); return FIT[key]?.(Number(count) || 0) || ''; }).filter(Boolean);
  if (!parts.length) return '';
  // Os apps saem do ar com Despublicar; o resto se pausa ou se desliga.
  const apps = fit.filter(item => ['desktop', 'mobile'].includes(String(item))).length;
  const todo = apps === fit.length ? `Despublique ${apps > 1 ? 'os apps' : 'o app'}` : apps ? 'Pause, desligue ou despublique' : 'Pause ou desligue';
  return `Não cabe: a agência tem ${joinAnd(parts)}. ${todo} antes de escolher este plano.`;
}

/**
 * O plano que vem marcado: o pedido (do site ou da última escolha), se couber; senão o pendente, o Growth
 * e, por fim, o primeiro que couber.
 */
export function pickPlan(view, wanted = '') {
  const fits = name => !(view?.fit?.[name] || []).length;
  const candidates = [planName(wanted), view?.pending?.plan, 'Growth', ...agencyPlans.map(([name]) => name)].filter(Boolean);
  return candidates.find(name => planLimits[name] && fits(name)) || 'Growth';
}

/** Os três planos como escolhas: preço, linhas e, quando não cabe, a escolha desabilitada com o motivo. */
export function planChoices(view, selected, { current = '', name = 'plan' } = {}) {
  return `<div class="pl-choices" role="radiogroup">${agencyPlans.map(([plan, price]) => {
    const why = fitText(view?.fit?.[plan]);
    const isCurrent = plan === current;
    return `<label class="pl-choice${why ? ' is-off' : ''}${isCurrent ? ' is-current' : ''}">
      <input type="radio" name="${name}" value="${esc(plan)}" ${plan === selected ? 'checked' : ''} ${why || isCurrent ? 'disabled' : ''}>
      <span class="pl-name">${esc(plan)}${isCurrent ? ' <small>plano atual</small>' : ''}</span>
      <span class="pl-price"><b>${brl(price)}</b>/mês</span>
      <ul>${planLines(plan).map(line => `<li>${esc(line)}</li>`).join('')}</ul>
      ${why ? `<span class="pl-why">${esc(why)}</span>` : ''}
    </label>`;
  }).join('')}</div>`;
}

const REASONS = {
  payment_failed: 'O pagamento do plano foi recusado.',
  cancelled: 'A assinatura foi cancelada.',
  dispute: 'O pagamento foi contestado no cartão.',
  trial_ended: 'O teste grátis acabou.',
  courtesy_ended: 'A cortesia do graao terminou.'
};
export const blockedReason = reason => REASONS[reason] || 'A assinatura não está ativa.';

/** Dias de teste da próxima assinatura, pela mesma regra do servidor: só quem nunca pagou e ainda não foi bloqueado. */
export const trialDaysOf = view => view?.status === 'PlanRequired' && !view.everPaid ? TRIAL_DAYS : 0;

/**
 * Portão "Escolha seu plano" (ou "Sua agência está bloqueada"): cobre o app como a tela do celular.
 * `state`: { plan, busy, error }.
 */
export function choosePlanView(view, state = {}, now = new Date()) {
  const blocked = view?.status === 'Blocked';
  const trial = trialDaysOf(view);
  const plan = state.plan || pickPlan(view);
  const price = priceOf(plan);
  const first = dayMonth(new Date(now.getTime() + trial * DAY).toISOString());
  return `<section class="vf-card pl-card">
    <h1>${blocked ? 'Sua agência está bloqueada' : 'Escolha seu plano'}</h1>
    <p>${blocked ? `${esc(blockedReason(view.blockedReason))} <span>Escolha o plano e pague para voltar a usar.</span>` : '15 dias grátis. Hoje você paga R$ 0.'}</p>
    ${planChoices(view, plan)}
    <p class="pl-when">${trial
      ? `Primeira cobrança de <b>${brl(price)}</b> em <b>${first}</b>. Cancele antes e não paga nada.`
      : `Você paga <b>${brl(price)}</b> hoje e o plano renova todo mês.`}</p>
    <p class="vf-error" role="alert">${esc(state.error || '')}</p>
    <button type="button" class="primary" data-vf-plan-go ${state.busy ? 'disabled' : ''}>${trial ? 'Cadastrar cartão' : `Pagar ${brl(price)} agora`}</button>
    <p class="vf-hint">${trial ? 'O cartão é cadastrado no Asaas. O graao não vê o número.' : 'O pagamento é feito no cartão, pelo Asaas, e renova todo mês. O graao não vê o número do cartão.'}</p>
  </section>`;
}

/** A volta do Asaas (?assinatura=ok): espera a confirmação; passados 2 min, a frase e o Cadastrar de novo. */
export function planWaitView(view, { late = false, busy = false, error = '' } = {}) {
  const card = trialDaysOf(view) > 0;
  return `<section class="vf-card pl-card">
    <h1>${card ? 'Confirmando seu cartão…' : 'Confirmando seu pagamento…'}</h1>
    ${late
      ? '<p>Ainda não recebemos a confirmação do Asaas. Se você cadastrou o cartão, ela chega em alguns minutos e esta tela abre sozinha.</p>'
      : '<p class="vf-wait" aria-live="polite">O Asaas avisa o graao quando o cadastro termina. Esta tela continua sozinha.</p>'}
    <p class="vf-error" role="alert">${esc(error)}</p>
    ${late ? `<button type="button" class="primary" data-vf-plan-again ${busy ? 'disabled' : ''}>Cadastrar de novo</button>
    <button type="button" class="secondary" data-vf-plan-back>Escolher outro plano</button>` : ''}
  </section>`;
}

// ---- Configurações → Plano e cobrança --------------------------------------------------------
const STATUS = { Trial: 'Em teste', Active: 'Ativa', PastDue: 'Pagamento atrasado', Courtesy: 'Cortesia do graao', Blocked: 'Bloqueada', PlanRequired: 'Sem plano', Exempt: 'Agência principal', Unverified: 'Celular não confirmado' };
/** Teste antigo: começou sem cartão (antes desta entrega). Usa os limites do Agency Pro até assinar. */
export const legacyTrialView = view => view?.status === 'Trial' && (!view.subscription || view.subscription.status === 'Pending');

function paymentsTable(payments = []) {
  if (!payments.length) return '<p class="dim">Nenhum pagamento ainda.</p>';
  const rows = [...payments].reverse().map(item => `<tr><td>${esc(fullDate(item.at))}</td>
    <td>${brl(item.amount)}${item.refunded ? ' <small class="pl-refunded">devolvido</small>' : ''}</td>
    <td>${item.receiptUrl ? `<a href="${esc(item.receiptUrl)}" target="_blank" rel="noopener">Ver recibo</a>` : '—'}</td></tr>`).join('');
  return `<div class="pl-table-wrap"><table class="pl-table"><thead><tr><th>Data</th><th>Valor</th><th>Recibo</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/**
 * A página Plano e cobrança. `opts`: { choosing, choice, waiting } — choosing abre a lista para Mudar de plano;
 * waiting mostra a linha "Confirmando seu cartão…" depois da volta do Asaas.
 */
export function billingPage(view, { choosing = false, choice = '', waiting = false } = {}) {
  if (!view) return '<section class="surface padded"><p class="dim">Carregando o plano…</p></section>';
  const status = view.status;
  const plan = view.effectivePlan || view.plan || '';
  const price = priceOf(view.plan);
  const head = (title, text) => `<header class="set-head"><h2>${esc(title)}</h2>${text ? `<p class="dim">${text}</p>` : ''}</header>`;
  const section = (title, text, body = '', foot = '') => `<section class="surface settings-form set-form pl-page"><section class="set-section">${head(title, text)}${body ? `<div class="set-body">${body}</div>` : ''}</section>${foot ? `<footer class="set-foot">${foot}</footer>` : ''}</section>`;
  const waitLine = waiting ? '<p class="pl-waiting" aria-live="polite">Confirmando seu cartão no Asaas…</p>' : '';

  if (status === 'Exempt') return section('Plano da agência', 'A agência principal do graao não paga plano.');
  if (status === 'Courtesy') {
    return section(`Plano ${view.courtesy?.plan || plan}`, `${esc(STATUS.Courtesy)}: a agência usa o plano sem pagar.${view.courtesy?.reason ? ` Motivo: ${esc(view.courtesy.reason)}.` : ''} Para mudar, fale com o graao.`);
  }
  if (status === 'PlanRequired' || status === 'Blocked' || status === 'Unverified') {
    return section('Plano da agência', 'Escolha o plano na tela de pagamento que aparece ao abrir o graao.');
  }

  if (legacyTrialView(view)) {
    const wanted = pickPlan(view, choice);
    const pending = view.pending;
    const body = `${waitLine}${pending ? `<p class="pl-pending">Você começou a cadastrar o cartão do plano <b>${esc(pending.plan)}</b>. <a href="${esc(pending.url)}">Continuar o cadastro</a></p>` : ''}
      ${planChoices(view, wanted, { name: 'plan' })}
      <p class="pl-when">Os dias de teste que faltam continuam grátis. Depois, o plano marcado cobra <b>${brl(priceOf(wanted))}</b> por mês no cartão.</p>`;
    return `<form data-ag-form="plan-subscribe">${section('Escolha o plano', `Seu teste grátis vai até <b>${esc(dayMonth(view.trialEndsAt))}</b>, com os recursos do Agency Pro. Para continuar depois dele, cadastre o cartão do plano.`, body,
      '<p class="form-status" role="alert"></p><button class="primary">Cadastrar cartão</button>')}</form>${section('Pagamentos', '', paymentsTable(view.payments))}`;
  }

  const lines = [];
  lines.push(`<p class="pl-status"><span class="pl-badge ${status === 'PastDue' ? 'bad' : status === 'Trial' ? 'trial' : 'ok'}">${esc(STATUS[status] || status)}</span> <b>${esc(view.plan)}</b> · ${brl(price)}/mês</p>`);
  if (view.cancelAt) lines.push(`<p class="pl-cancel">A assinatura termina em <b>${esc(dayMonth(view.cancelAt))}</b>. Até lá tudo funciona${status === 'Trial' ? ' e nada é cobrado' : ''}.</p>`);
  else if (status === 'Trial') lines.push(`<p>Teste grátis até <b>${esc(dayMonth(view.trialEndsAt))}</b>. No dia <b>${esc(dayMonth(view.nextChargeAt || view.trialEndsAt))}</b> cobramos ${brl(price)} no cartão.</p>`);
  else if (view.nextChargeAt) lines.push(`<p>Próxima cobrança em <b>${esc(dayMonth(view.nextChargeAt))}</b>.</p>`);
  if (status === 'PastDue') lines.push(`<p class="pl-late" role="alert">O último pagamento não entrou. ${view.payUrl ? `<a href="${esc(view.payUrl)}" target="_blank" rel="noopener">Pague a fatura com outro cartão ou por Pix</a>` : 'Pague a fatura que o Asaas mandou por e-mail'}${view.blockAt ? ` até <b>${esc(dayMonth(view.blockAt))}</b>` : ''}; depois disso a assinatura é cancelada e a agência é bloqueada.</p>`);

  const actions = view.cancelAt
    ? '<button type="button" class="primary" data-ag="plan-keep">Manter assinatura</button>'
    : `<button type="button" class="secondary" data-ag="plan-cancel">Cancelar assinatura</button>${choosing ? '' : '<button type="button" class="primary" data-ag="plan-choose">Mudar de plano</button>'}`;
  const top = section('Plano da agência', '', waitLine + lines.join(''), `<p class="form-status" role="alert"></p>${actions}`);
  const changing = choosing ? `<form data-ag-form="plan-change">${section('Mudar de plano', 'Subir libera os limites na hora. Descer só quando a agência já cabe no plano menor. O preço novo vale a partir da próxima cobrança.',
    planChoices(view, choice && choice !== view.plan ? choice : '', { current: view.plan }),
    '<p class="form-status" role="alert"></p><button type="button" class="secondary" data-ag="plan-choose-close">Voltar</button><button class="primary">Mudar de plano</button>')}</form>` : '';
  return top + changing + section('Pagamentos', '', paymentsTable(view.payments));
}

// ---- Faixas no topo do painel ------------------------------------------------------------------
/** A faixa do plano: teste com 3 dias ou menos, pagamento atrasado e cancelamento agendado. Vazia no resto. */
export function planBanner(billing, { link = '#agency/settings/billing' } = {}) {
  if (!billing) return '';
  const go = label => `<a class="secondary" href="${esc(link)}">${esc(label)}</a>`;
  if (billing.status === 'PastDue') {
    return `<div class="ag-banner is-late" role="alert"><b>Pagamento do plano em aberto</b><span>Pague a fatura com outro cartão ou por Pix para não bloquear a agência.</span>${billing.payUrl ? `<a class="primary" href="${esc(billing.payUrl)}" target="_blank" rel="noopener">Pagar agora</a>` : ''}${go('Plano e cobrança')}</div>`;
  }
  if (billing.cancelAt && ['Trial', 'Active', 'PastDue'].includes(billing.status)) {
    return `<div class="ag-banner warn" role="status"><b>Assinatura cancelada</b><span>O graao funciona até ${esc(dayMonth(billing.cancelAt))}.</span>${go('Manter assinatura')}</div>`;
  }
  if (billing.status === 'Trial' && billing.daysLeft !== null && billing.daysLeft <= 3) {
    const when = billing.daysLeft <= 0 ? 'Seu teste acaba hoje' : billing.daysLeft === 1 ? 'Seu teste acaba amanhã' : `Seu teste acaba em ${billing.daysLeft} dias`;
    const legacy = legacyTrialView(billing);
    const plan = billing.plan && priceOf(billing.plan) ? billing.plan : '';
    const text = legacy ? 'Escolha o plano e cadastre o cartão para continuar usando.'
      : plan ? `No dia ${dayMonth(billing.nextChargeAt || billing.trialEndsAt)} cobramos ${brl(priceOf(plan))} no cartão.` : '';
    return `<div class="ag-banner warn" role="status"><b>${esc(when)}</b><span>${esc(text)}</span>${legacy ? go('Escolher plano') : ''}</div>`;
  }
  return '';
}

/** Contador do teste no topo do painel, durante todo o teste: os dias que faltam e o link para Plano e cobrança.
 *  Nos 3 últimos dias fica em destaque (a faixa de aviso também aparece). '' fora do teste. */
export function trialCounter(billing, { link = '#agency/settings/billing' } = {}) {
  if (billing?.status !== 'Trial' || !Number.isInteger(billing.daysLeft)) return '';
  const days = billing.daysLeft;
  const text = days <= 0 ? 'Teste · acaba hoje' : `Teste · ${days} ${days === 1 ? 'dia' : 'dias'}`;
  const until = dayMonth(billing.trialEndsAt);
  const tip = until ? `Seu teste grátis vai até ${until}` : 'Plano e cobrança';
  return `<a class="top-trial${days <= 3 ? ' is-ending' : ''}" href="${esc(link)}" data-tip="${esc(tip)}" data-tip-pos="bottom">${icon('clock', 15)}<span>${esc(text)}</span></a>`;
}

// ---- Selos nos recursos travados pelo plano ------------------------------------------------------
// O servidor recusa com 403 PLAN_LIMIT; a tela troca o botão de criar ou ligar pelo selo do plano que libera.
const CUSTOM_PLAN_URL = 'https://graao.com/#planos';
/** Selo do plano que libera e o botão Mudar de plano (ou Fale com a gente, acima do Agency Pro); '' sem `needs`. */
export function planLock(needs, { link = '#agency/settings/billing' } = {}) {
  if (!needs) return '';
  if (needs === 'Enterprise') {
    return `<span class="ag-plan-lock"><span class="badge pink">Sob medida</span><a class="secondary" href="${CUSTOM_PLAN_URL}" target="_blank" rel="noopener">Fale com a gente</a></span>`;
  }
  return `<span class="ag-plan-lock"><span class="badge pink" title="Disponível no plano ${esc(needs)}">${esc(needs)}</span><a class="secondary" href="${esc(link)}">Mudar de plano</a></span>`;
}
/** A página de um recurso que o plano não libera (apps com a marca, repasse): o que é, o plano e o botão. */
export function planLockCard(feature, needs) {
  if (!needs) return '';
  const what = planFeatureText[feature] || 'Este recurso';
  const where = needs === 'Enterprise' ? 'num plano sob medida' : `no plano ${needs}`;
  return `<section class="surface padded ag-plan-card" role="status"><h2>${esc(`${what} está ${where}.`)}</h2><p class="dim">Os planos e os limites estão em Plano e cobrança. Trocar de plano não apaga nada.</p>${planLock(needs)}</section>`;
}
