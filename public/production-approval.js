// Aprovação do cliente dentro da Produção: a aba "Cliente" (gerar, enviar e desativar links; quem aprova) e o
// bloco do painel da demanda que está na aprovação. Os links moram no servidor (/api/production/approval): o
// endereço com o segredo só aparece na hora em que o link é gerado.
import { h } from './screens.js';
import { icon } from './icons.js';
import { zonedParts } from './social-data.js';

export const approval = { workspace: '', loading: false, loaded: false, error: '', links: [], canLink: false, made: null };
const pad = n => String(n).padStart(2, '0');
const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthName = month => { const [y, m] = String(month || '').split('-').map(Number); return y && m ? `${months[m - 1]} de ${y}` : ''; };
const shortDate = (iso, zone) => { if (!iso) return '—'; const p = zonedParts(iso, zone); return `${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.mi)}`; };
const thisMonth = zone => { const p = zonedParts(new Date().toISOString(), zone); return `${p.y}-${pad(p.m)}`; };

export function linkLabel(link, demands = []) {
  if (link.scope === 'item') return `Item: ${demands.find(d => d.id === link.demandId)?.title || 'demanda'}`;
  return `${link.scope === 'themes' ? 'Temas' : 'Conteúdos'} de ${monthName(link.month)}`;
}

/** Endereço recém-gerado: copiar, abrir e mandar pelo WhatsApp. Some ao trocar de aba ou de subconta. */
function madeHtml(made) {
  if (!made) return '';
  return `<div class="pd-client-made" role="status">
    <label class="pd-client-url">Link para o cliente<input readonly value="${h(made.url)}" data-pd-select></label>
    <div class="inline-gap"><button type="button" class="primary" data-pd-act="client-copy">${icon('copy', 15)} Copiar link</button>
      <a class="secondary" href="${h(made.url)}" target="_blank" rel="noopener noreferrer">Abrir como o cliente</a></div>
    <form class="pd-client-whats" data-pd-client-whats>
      <label>WhatsApp do cliente<input name="phone" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999" required></label>
      <button class="secondary">Enviar pelo WhatsApp</button><p class="form-status" role="alert"></p>
    </form>
    <p class="dim">Guarde ou envie agora: por segurança, este endereço não aparece de novo. Se perder, gere outro.</p>
  </div>`;
}

export function approvalTabHtml(c, zone) {
  const s = c.s || {}, settings = { approvers: [], ...(s.approvalSettings || {}) };
  if (approval.workspace !== c.workspace || (!approval.loaded && !approval.loading && !approval.error)) return '<div class="empty"><strong>Abrindo os links do cliente…</strong></div>';
  if (approval.error) return `<div class="empty" role="alert"><strong>Não foi possível abrir os links</strong><p>${h(approval.error)}</p><button type="button" class="secondary" data-pd-act="client-retry">Tentar de novo</button></div>`;
  const opt = (value, label, on) => `<option value="${h(value)}"${on ? ' selected' : ''}>${h(label)}</option>`;
  const generator = approval.canLink ? `<form class="pd-client-new" data-pd-client-new>
      <div class="pd-plan-fields">
        <label>O que o cliente vê<select name="scope">${opt('feed', 'Conteúdos do mês', true)}${opt('themes', 'Temas do mês (antes da produção)', false)}</select></label>
        <label>Mês<input type="month" name="month" value="${thisMonth(zone)}" required></label>
        <label>Idioma da página<select name="lang">${opt('pt', 'Português', true)}${opt('es', 'Espanhol', false)}${opt('en', 'Inglês', false)}</select></label>
        <label>Válido por<select name="days">${[7, 15, 30, 60, 90].map(n => opt(n, `${n} dias`, n === 30)).join('')}</select></label>
      </div>
      <div class="inline-gap"><button class="primary">${icon('link', 15)} Gerar link</button><p class="form-status" role="alert"></p></div>
    </form>${madeHtml(approval.made)}`
    : '<p class="dim">Só o dono e os administradores geram e desativam links para o cliente.</p>';
  const links = approval.links.length ? `<ul class="pd-client-links">${approval.links.map(link => `<li>
      <div><b>${h(linkLabel(link, s.demands))}</b><span class="dim">Gerado em ${shortDate(link.created, zone)} · vale até ${shortDate(new Date(link.expires).toISOString(), zone)}</span>
        <span class="dim">${link.opens ? `Aberto ${link.opens} ${link.opens === 1 ? 'vez' : 'vezes'}, a última em ${shortDate(link.lastOpenedAt, zone)}` : 'Ainda não aberto'}</span></div>
      ${approval.canLink ? `<div class="inline-gap"><button type="button" class="secondary" data-pd-act="client-sent" data-link="${h(link.id)}">Marcar como enviado</button>
        <button type="button" class="danger plain" data-pd-act="client-revoke" data-link="${h(link.id)}">Desativar</button></div>` : ''}</li>`).join('')}</ul>`
    : '<p class="dim">Nenhum link ativo.</p>';
  const check = (name, label, hint) => `<label class="pd-check"><input type="checkbox" name="${name}"${settings[name] ? ' checked' : ''}> <span>${h(label)}${hint ? `<small class="dim">${h(hint)}</small>` : ''}</span></label>`;
  return `<div class="pd-client pd-team">
    <p class="dim">O cliente abre o link sem login, vê só os conteúdos dele e aprova ou pede ajuste. A resposta move a demanda no quadro: aprovado vai para Agendado; ajuste volta para a produção com o pedido nos comentários.</p>
    <section class="surface pd-team-card"><header><h2>Gerar link para o cliente</h2><p class="dim">Para um conteúdo só, abra a demanda na etapa de aprovação e use o botão de lá.</p></header>${generator}</section>
    <section class="surface pd-team-card"><header><h2>Links ativos</h2></header>${links}</section>
    <form class="surface pd-team-card" data-pd-client-settings>
      <header><h2>Como o cliente aprova</h2><p class="dim">Vale para todos os links desta subconta.</p></header>
      <label class="pd-client-field">Quem aprova<textarea name="approvers" rows="3" maxlength="700" placeholder="Um nome por linha. De 2 a 8 pessoas, ou deixe vazio para uma pessoa só.">${h(settings.approvers.join('\n'))}</textarea>
        <small class="dim">Com nomes aqui, o conteúdo só segue quando todos aprovarem.</small></label>
      ${check('resetOnChange', 'Depois de um ajuste, todos aprovam de novo', 'Desligado, só quem pediu o ajuste precisa aprovar outra vez.')}
      ${check('showBriefing', 'Mostrar o briefing ao cliente')}
      ${check('hideInProduction', 'Esconder o que ainda está em produção')}
      ${check('onlyPending', 'Mostrar só o que aguarda aprovação')}
      ${check('themes', 'Mostrar os temas dos próximos meses junto do feed')}
      <label class="pd-client-field">Recado nos temas<textarea name="themesNote" rows="2" maxlength="1000" placeholder="Ex.: Confira os temas de janeiro até sexta.">${h(settings.themesNote || '')}</textarea></label>
      <div class="pd-team-actions"><button class="primary">Salvar</button><p class="form-status" role="alert"></p></div>
    </form>
  </div>`;
}

/** Bloco do painel da demanda na etapa de aprovação: gerar o link deste item e ver o que o cliente já respondeu. */
export function demandApprovalHtml(demand, step, zone) {
  if (!step || step.phase !== 'approval') return demand.sentToClientAt ? `<p class="dim pd-client-sent">Enviado ao cliente em ${shortDate(demand.sentToClientAt, zone)}</p>` : '';
  const record = demand.clientApproval, last = record?.decisions?.filter(row => row.round === record.round) || [];
  return `<section class="pd-section pd-client-box"><h3>Aprovação do cliente</h3>
    ${demand.sentToClientAt ? `<p class="dim">Enviado ao cliente em ${shortDate(demand.sentToClientAt, zone)}</p>` : '<p class="dim">Ainda não enviado ao cliente.</p>'}
    ${record?.late ? '<p class="pd-alert" role="alert">Aprovado depois do horário marcado. Escolha uma data nova no post para publicar.</p>' : ''}
    ${last.length ? `<ul class="pd-client-answers">${last.map(row => `<li><b>${h(row.name)}</b> ${row.decision === 'approved' ? 'aprovou' : 'pediu ajuste'}</li>`).join('')}</ul>` : ''}
    <div><button type="button" class="secondary" data-pd-act="client-item" data-id="${h(demand.id)}">${icon('link', 15)} Link para o cliente aprovar</button></div>
    ${approval.made?.demandId === demand.id ? madeHtml(approval.made) : ''}
  </section>`;
}

export function loadApproval(c, api, url, render) {
  const workspace = c.workspace;
  Object.assign(approval, { workspace, loading: true, loaded: false, error: '' });
  if (approval.made?.workspace !== workspace) approval.made = null;
  api(url('/api/production/approval'), { action: 'list' })
    .then(data => { if (approval.workspace === workspace) Object.assign(approval, { links: data.links || [], canLink: Boolean(data.canLink), loaded: true }); })
    .catch(error => { if (approval.workspace === workspace) approval.error = error.message; })
    .finally(() => { if (approval.workspace === workspace) { approval.loading = false; render(); } });
}

/** Liga os formulários e botões da aprovação do cliente. Devolve true quando tratou o clique. */
export function installApproval({ c, api, url, mutate, flash, render, ask, reload }) {
  const call = body => api(url('/api/production/approval'), body);
  const refresh = () => loadApproval(c, api, url, render);
  const create = async (data, demandId = '') => {
    const out = await call({ action: 'create', ...data });
    approval.made = { workspace: c.workspace, url: out.url, linkId: out.link.id, demandId };
    await reload().catch(() => {});
    refresh();
    render();
    document.querySelector('[data-pd-select]')?.select();
  };

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (c.view !== 'production' || !form.matches?.('[data-pd-client-new],[data-pd-client-settings],[data-pd-client-whats]')) return;
    event.preventDefault();
    const status = form.querySelector('.form-status'), button = form.querySelector('button:not([type])');
    if (status) status.textContent = '';
    if (button) button.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    try {
      if (form.matches('[data-pd-client-new]')) await create({ scope: data.scope, month: data.month, lang: data.lang, days: Number(data.days) });
      else if (form.matches('[data-pd-client-whats]')) {
        await call({ action: 'send-whatsapp', linkId: approval.made?.linkId, url: approval.made?.url, phone: data.phone });
        await reload().catch(() => {});
        flash('Link enviado pelo WhatsApp.');
        render();
      } else {
        const approvers = String(data.approvers || '').split('\n').map(x => x.trim()).filter(Boolean);
        const flags = Object.fromEntries(['resetOnChange', 'showBriefing', 'hideInProduction', 'onlyPending', 'themes'].map(key => [key, form.elements[key]?.checked === true]));
        await mutate({ type: 'approval-settings-save', data: { approvers, themesNote: data.themesNote || '', ...flags } });
        flash('Configuração salva.');
        render();
      }
    } catch (error) {
      if (status) status.textContent = error.message; else flash(error.message, true);
      if (button) button.disabled = false;
    }
  });

  return async (act, el) => {
    if (act === 'client-retry') { approval.error = ''; refresh(); render(); return true; }
    if (act === 'client-copy') {
      await navigator.clipboard.writeText(approval.made?.url || '').then(() => flash('Link copiado.'), () => flash('Selecione o link e copie.', true));
      if (approval.made?.linkId) { await call({ action: 'sent', linkId: approval.made.linkId }).catch(() => {}); await reload().catch(() => {}); render(); }
      return true;
    }
    if (act === 'client-sent') { el.disabled = true; await call({ action: 'sent', linkId: el.dataset.link }); await reload().catch(() => {}); flash('Marcado como enviado ao cliente.'); render(); return true; }
    if (act === 'client-revoke') {
      if (!await ask('Desativar este link?', { text: 'Quem tiver o endereço não consegue mais abrir. As respostas já dadas continuam valendo.', ok: 'Desativar' })) return true;
      el.disabled = true;
      await call({ action: 'revoke', linkId: el.dataset.link });
      if (approval.made?.linkId === el.dataset.link) approval.made = null;
      approval.links = approval.links.filter(link => link.id !== el.dataset.link);
      flash('Link desativado.'); render(); return true;
    }
    if (act === 'client-item') { el.disabled = true; await create({ scope: 'item', demandId: el.dataset.id, lang: 'pt', days: 30 }, el.dataset.id); return true; }
    return false;
  };
}
