// O cartão "Confirmar ações" do chat da subconta (spec das ações no chat): o que a IA propôs, uma linha por item, com
// as linhas escritas pelo servidor. Botões só enquanto a proposta espera a pessoa; depois, o resultado de cada item.
// O HTML sai daqui para o componente de chat (graao-chat.js) e para os testes, sem DOM.
import { icon } from './icons.js';
import { actionCardHtml } from './mentions.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// A mesma validade do servidor: passadas 24 horas, a proposta não pode mais ser confirmada.
const TTL = 24 * 3600e3;

export const PROPOSAL_TEXTS = {
  title: 'Confirmar ações',
  decided: 'Ações propostas',
  confirm: 'Confirmar',
  cancel: 'Cancelar',
  running: 'Executando…',
  send: 'Envia para fora da subconta',
  skipped: 'Pulado: depende de um item que falhou',
  open: 'Abrir',
  status: { done: 'Feito', partial: 'Parte deu certo', failed: 'Nada deu certo', canceled: 'Cancelado', expired: 'Expirou' },
  temporary: 'Ações pedem um chat normal.'
};

// A tela onde cada tipo de registro aparece. Só a demanda e o fluxo de trabalho têm endereço próprio no app.
const ROUTES = {
  contact: () => '#contacts',
  task: () => '#contacts/tasks',
  opportunity: () => '#opportunities',
  appointment: () => '#calendars/appointments',
  post: () => '#marketing/social',
  card: () => '#marketing/content',
  workflow: id => id ? `#automation/builder/${encodeURIComponent(id)}` : '#automation/workflows',
  demand: id => id ? `#production/${encodeURIComponent(id)}` : '#production'
};

/** Para onde leva o "Abrir" de um item feito; '' quando não há tela. */
export function proposalHref(kind, id) {
  return Object.hasOwn(ROUTES, kind || '') ? ROUTES[kind](id || '') : '';
}

/** A proposta como a tela deve mostrar agora: pendente há mais de 24 horas já aparece expirada. */
export function proposalShown(proposal, now = Date.now()) {
  if (proposal?.status !== 'pending') return proposal;
  const at = Date.parse(proposal.createdAt);
  return Number.isNaN(at) || now - at <= TTL ? proposal : { ...proposal, status: 'expired' };
}

function itemHtml(item, index, result) {
  const state = !result ? '' : result.ok ? ' is-ok' : result.skipped ? ' is-skipped' : ' is-failed';
  const mark = !result ? `<span class="sc-proposal-num">${index + 1}</span>`
    : icon(result.ok ? 'check' : result.skipped ? 'minus' : 'alert', 15, 'sc-proposal-mark');
  const parts = [`<p class="sc-proposal-line">${esc(item?.line)}</p>`];
  if (item?.send) parts.push(`<p class="sc-proposal-send">${icon('send', 13)}<span>${esc(PROPOSAL_TEXTS.send)}</span></p>`);
  if (result?.skipped) parts.push(`<p class="sc-proposal-error">${esc(PROPOSAL_TEXTS.skipped)}</p>`);
  else if (result && !result.ok) parts.push(`<p class="sc-proposal-error">${esc(result.error || 'Não foi possível concluir.')}</p>`);
  else if (result?.action?.type === 'demand') parts.push(`<div class="sc-proposal-created">${actionCardHtml(result.action)}</div>`);
  else if (result?.ok) {
    const href = proposalHref(result.kind, result.id);
    if (href) parts.push(`<a class="sc-proposal-open" href="${esc(href)}">${esc(PROPOSAL_TEXTS.open)}</a>`);
  }
  return `<li class="sc-proposal-item${state}">${mark}<div class="sc-proposal-body">${parts.join('')}</div></li>`;
}

/** O cartão inteiro; '' quando não há o que mostrar. `now` só para os testes. */
export function proposalCardHtml(raw, { now = Date.now() } = {}) {
  if (!raw?.items?.length) return '';
  const proposal = proposalShown(raw, now);
  const { status } = proposal;
  const pending = status === 'pending';
  const faded = status === 'canceled' || status === 'expired';
  const label = PROPOSAL_TEXTS.status[status] || '';
  const results = Array.isArray(proposal.results) ? proposal.results : [];
  const head = `<div class="sc-proposal-head">${icon('check', 16)}<b>${esc(pending || status === 'running' ? PROPOSAL_TEXTS.title : PROPOSAL_TEXTS.decided)}</b>${label ? `<span class="sc-proposal-status">${esc(label)}</span>` : ''}</div>`;
  const list = `<ol class="sc-proposal-list">${proposal.items.map((item, index) => itemHtml(item, index, results[index])).join('')}</ol>`;
  const foot = pending
    ? `<div class="sc-proposal-actions"><button type="button" class="secondary" data-sc-action="proposal-cancel">${esc(PROPOSAL_TEXTS.cancel)}</button><button type="button" class="primary" data-sc-action="proposal-confirm">${esc(PROPOSAL_TEXTS.confirm)}</button></div>`
    : status === 'running' ? `<div class="sc-proposal-actions is-busy"><span class="sc-tool-spin" aria-hidden="true"></span><span>${esc(PROPOSAL_TEXTS.running)}</span></div>` : '';
  return `<section class="sc-proposal is-${esc(status)}${faded ? ' is-faded' : ''}" data-proposal="${esc(proposal.id)}" aria-label="${esc(PROPOSAL_TEXTS.title)}">${head}${list}${foot}</section>`;
}
