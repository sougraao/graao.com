// Tela "Confirme seu celular": aparece quando a API responde 402 (agência sem celular confirmado,
// convidado de agência ainda não ativada ou agência bloqueada). A confirmação é a pessoa mandando
// "Confirmar graao XXXXXX" pelo WhatsApp; a tela consulta /api/verify/status até a mensagem chegar.
// Depois dela vem "Escolha seu plano" (PLAN_REQUIRED) e, para quem paga, a tela de pagamento do bloqueio.
import { qrSvg } from './qr.js';
import { domainBrand } from './icons.js';
import { choosePlanView, pickPlan, planWaitView, PLAN_KEY, PLAN_WAIT_MS } from './agency-plan.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const POLL_MS = 3000;
const LIMIT_MS = 15 * 60000;

/** A frase para cada resposta da espera; vazia quando é só continuar esperando. */
export function statusMessage({ status, reason } = {}) {
  if (status === 'waiting' && reason === 'lid') return 'A mensagem chegou sem o número. Abra o WhatsApp no celular deste número e envie de novo.';
  if (status === 'refused' && reason === 'other-phone') return 'A mensagem veio de outro número. Gere um novo código e envie do celular que você digitou.';
  if (status === 'refused' && reason === 'phone-taken') return 'Este número já tem uma conta no graao. Use outro número ou fale com o suporte.';
  if (status === 'expired') return 'Este código venceu. Gere outro e envie em até 15 minutos.';
  return '';
}

const errorLine = error => `<p class="vf-error" role="alert">${esc(error || '')}</p>`;

export function verifyView(state = {}, marca = domainBrand()) {
  if (state.step === 'waiting') {
    return `<section class="vf-card">
      <h1>Mande a mensagem no WhatsApp</h1>
      <p>Envie a mensagem pronta pelo WhatsApp do celular <strong>${esc(state.phone)}</strong>. Esta tela continua sozinha quando ela chegar.</p>
      <a class="primary vf-open" href="${esc(state.link)}" target="_blank" rel="noopener">Abrir o WhatsApp</a>
      <figure class="vf-qr">${qrSvg(state.link, { size: 184, label: 'QR para abrir o WhatsApp no celular' })}
        <figcaption>No computador? Leia este QR com a câmera do celular.</figcaption></figure>
      <p class="vf-code">Código: <strong>${esc(state.code)}</strong></p>
      <p class="vf-wait" aria-live="polite">Esperando a sua mensagem…</p>
      ${errorLine(state.error)}
      <button type="button" class="secondary" data-vf-reset>Usar outro número</button>
    </section>`;
  }
  return `<section class="vf-card">
    <h1>Confirme seu celular</h1>
    <p>${marca ? 'Para continuar, confirme o celular com WhatsApp do responsável pela conta.' : 'Cada conta do graao fica ligada a um celular com WhatsApp. Depois da confirmação você escolhe o plano e ganha 15 dias grátis.'}</p>
    <form data-vf-form>
      <label>Celular com WhatsApp
        <input type="tel" name="phone" autocomplete="tel" inputmode="tel" required placeholder="(11) 91234-5678" value="${esc(state.phone || '')}">
      </label>
      <p class="vf-hint">Fora do Brasil? Comece com + e o código do país.</p>
      ${errorLine(state.error)}
      <button type="submit" class="primary" ${state.busy ? 'disabled' : ''}>Confirmar pelo WhatsApp</button>
    </form>
  </section>`;
}

const titles = { AGENCY_BLOCKED: 'Agência bloqueada', PLAN_REQUIRED: 'Escolha seu plano', SIGNUP_CLOSED: 'Cadastro fechado', NOT_INVITED: 'Acesso não liberado' };
const PLAN_CODES = ['PLAN_REQUIRED', 'AGENCY_BLOCKED'];
const CLOSED = ['PlanRequired', 'Blocked'];

/** O plano pedido pelo site: ?plano= na URL ou o que a tela de login guardou. */
function wantedPlan() {
  const fromUrl = new URLSearchParams(location.search).get('plano');
  if (fromUrl) return fromUrl;
  try { return localStorage.getItem(PLAN_KEY) || ''; } catch { return ''; }
}
/** Tira o ?assinatura=ok da barra de endereço, para o recarregar não voltar à espera. */
function clearReturn() {
  const url = new URL(location.href);
  if (!url.searchParams.has('assinatura')) return;
  url.searchParams.delete('assinatura');
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
}

/** Convite de uma agência no primeiro login pelo graao.com: a pessoa escolhe antes de entrar. */
function inviteView({ agency, error } = {}) {
  const name = esc(agency || 'Uma agência');
  return `<section class="vf-card"><h1>${name} convidou você</h1>
    <p>Entre como membro para trabalhar na equipe de ${name}, ou crie a sua própria agência no graao.</p>
    ${error ? errorLine(error) : ''}
    <button type="button" class="primary" data-vf-invite="accept">Entrar como membro</button>
    <button type="button" class="secondary" data-vf-invite="own">Criar minha agência</button>
  </section>`;
}

/** A escolha do plano no portão: carregando, escolhendo ou esperando a volta do AbacatePay. */
function planGate(plan) {
  if (plan.step === 'loading') return '<section class="vf-card"><p class="vf-wait">Carregando os planos…</p></section>';
  if (plan.step === 'wait' || plan.step === 'late') return planWaitView(plan.view, { late: plan.step === 'late', busy: plan.busy, error: plan.error });
  return choosePlanView(plan.view, { plan: plan.plan, busy: plan.busy, error: plan.error });
}

/**
 * O que cobre o app enquanto a agência não pode usar: formulário para o dono, aviso para os outros casos.
 * `plan` ({ step, view, plan, busy, error }) só existe em PLAN_REQUIRED e AGENCY_BLOCKED quando a pessoa pode pagar.
 */
export function gateView({ code, error, agency } = {}, state = { step: 'form' }, marca = domainBrand(), plan = null) {
  const inner = code === 'PHONE_REQUIRED' ? verifyView(state, marca)
    : code === 'INVITE_PENDING' ? inviteView({ agency, error: state.error })
    : plan ? planGate(plan)
    : `<section class="vf-card"><h1>${titles[code] || 'Quase lá'}</h1><p>${esc(error)}</p></section>`;
  // White Label: no domínio da agência, o topo mostra o logotipo ou o nome dela no lugar do graao.
  const brand = !marca ? 'graao' : marca.logo ? `<img class="vf-brand-logo" src="${esc(marca.logo)}" alt="${esc(marca.name)}">` : esc(marca.name);
  const leave = code === 'NOT_INVITED' ? 'Entrar com outra conta' : 'Sair';
  return `<div class="vf-brand">${brand}</div>${inner}<button type="button" class="vf-logout" data-vf-logout>${leave}</button>`;
}

export function mountGate(root, { code, error, agency, api, onDone, open = link => window.open(link, '_blank', 'noopener'), go = url => location.assign(url) }) {
  const box = document.createElement('div');
  box.className = 'vf-gate';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  root.append(box);
  let state = { step: 'form' }, timer = 0, started = 0;
  // Escolha do plano: só para quem pode ver a cobrança (o dono e quem tem permissão de configurações).
  let plan = PLAN_CODES.includes(code) ? { step: 'loading' } : null;
  const paint = () => {
    box.innerHTML = gateView({ code, error, agency }, state, domainBrand(), plan);
    (box.querySelector('.pl-choices input:checked') || box.querySelector('input,a.vf-open,[data-vf-plan-go]'))?.focus();
  };
  const stop = () => { clearInterval(timer); timer = 0; };
  const finish = () => { stop(); clearReturn(); box.remove(); onDone(); };
  async function loadPlan() {
    try {
      const view = await api('/api/billing/agency');
      if (!CLOSED.includes(view.status)) return finish();
      const returning = new URLSearchParams(location.search).get('assinatura') === 'ok';
      plan = { view, plan: pickPlan(view, wantedPlan()), step: returning ? 'wait' : 'choose' };
      if (returning) startWait();
    } catch { plan = null; }
    paint();
  }
  // Volta do AbacatePay: a cada 3 s por 2 min; depois, a cada 15 s por mais 13 min, com o Cadastrar de novo.
  let waitStarted = 0, ticks = 0;
  function startWait() { stop(); waitStarted = Date.now(); ticks = 0; timer = setInterval(waitPoll, POLL_MS); }
  async function waitPoll() {
    const waited = Date.now() - waitStarted;
    if (waited > PLAN_WAIT_MS && plan.step === 'wait') { plan.step = 'late'; paint(); }
    if (waited > LIMIT_MS) return stop();
    if (waited > PLAN_WAIT_MS && ticks++ % 5) return;
    try {
      const view = await api('/api/billing/agency');
      if (!CLOSED.includes(view.status)) return finish();
      plan.view = view;
    } catch { /* a rede volta; a próxima consulta tenta de novo */ }
  }
  async function subscribe(choice) {
    plan.busy = true; plan.error = ''; paint();
    try {
      const { url } = await api('/api/billing/agency/subscribe', { plan: choice });
      try { localStorage.removeItem(PLAN_KEY); } catch { /* sem armazenamento, nada a apagar */ }
      go(url);
    } catch (e) { plan.busy = false; plan.error = e.message; paint(); }
  }
  box.addEventListener('change', event => {
    if (!plan || event.target.name !== 'plan') return;
    plan.plan = event.target.value; plan.error = ''; paint();
  });
  async function poll() {
    if (Date.now() - started > LIMIT_MS) { stop(); state = { step: 'form', phone: state.phone, error: statusMessage({ status: 'expired' }) }; return paint(); }
    try {
      const result = await api('/api/verify/status');
      if (result.status === 'verified') { stop(); box.remove(); return onDone(); }
      const message = statusMessage(result);
      if (result.status === 'waiting') { if (message !== (state.error || '')) { state.error = message; paint(); } return; }
      stop();
      state = { step: 'form', phone: state.phone, error: message || 'Gere um novo código.' };
      paint();
    } catch { /* a rede volta; a próxima consulta tenta de novo */ }
  }
  box.addEventListener('submit', async event => {
    if (!event.target.matches('[data-vf-form]')) return;
    event.preventDefault();
    const phone = new FormData(event.target).get('phone');
    state = { step: 'form', phone, busy: true };
    paint();
    try {
      const started_ = await api('/api/verify/start', { phone });
      state = { step: 'waiting', phone, link: started_.link, code: started_.code };
      paint();
      open(started_.link);
      started = Date.now();
      stop();
      timer = setInterval(poll, POLL_MS);
    } catch (e) {
      state = { step: 'form', phone, error: e.message };
      paint();
    }
  });
  box.addEventListener('click', async event => {
    if (plan && !plan.busy && event.target.closest('[data-vf-plan-go]')) return subscribe(plan.plan);
    if (plan && !plan.busy && event.target.closest('[data-vf-plan-again]')) return subscribe(plan.view.pending?.plan || plan.plan);
    if (plan && event.target.closest('[data-vf-plan-back]')) { stop(); clearReturn(); plan.step = 'choose'; plan.error = ''; return paint(); }
    if (event.target.closest('[data-vf-reset]')) { stop(); state = { step: 'form', phone: state.phone }; paint(); }
    const choice = event.target.closest('[data-vf-invite]')?.dataset.vfInvite;
    if (choice && !state.busy) {
      state = { step: 'form', busy: true };
      try { await api(choice === 'accept' ? '/api/invite/accept' : '/api/invite/decline', {}); box.remove(); return onDone(); }
      catch (e) { state = { step: 'form', error: e.message }; paint(); }
    }
    if (event.target.closest('[data-vf-logout]')) {
      await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);
      location.replace('/login');
    }
  });
  paint();
  if (plan) loadPlan();
  return { close: () => { stop(); box.remove(); } };
}
