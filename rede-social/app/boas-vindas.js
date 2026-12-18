// Boas-vindas: o cadastro na rede, depois do login. Convite, nome, nome de usuário, idade e aceite dos termos.
import { esc, face, send, showError } from './base.js';

const errorSlot = name => `<span class="error" id="erro-${name || 'geral'}" data-error-for="${name}" role="alert"></span>`;
const terms = `<label class="check"><input type="checkbox" name="acceptTerms" aria-describedby="erro-acceptTerms"><span>Li e aceito os <a href="/rede-social/termos" target="_blank" rel="noopener">termos de uso</a> e a <a href="/privacidade" target="_blank" rel="noopener">política de privacidade</a>.</span></label>${errorSlot('acceptTerms')}`;

/** @param {{ state: string, name: string, handle: string, host: null | { name: string, photo: string, founder: boolean } }} view */
export function renderWelcome({ state, name, handle, host }) {
  if (state === 'terms') {
    return `<section class="box"><h1>Os termos mudaram</h1><p>Leia e aceite a nova versão para continuar na rede.</p>
<form class="form" data-welcome style="margin-top:16px">${errorSlot('')}${terms}<button class="button main">Continuar</button></form></section>`;
  }
  const invited = host && !host.founder;
  const first = invited ? esc(host.name.split(' ')[0]) : '';
  return `<section class="box"><h1>Boas-vindas ao graao</h1>
${invited ? `<div class="who quote">${face(host)}<p><strong>${esc(host.name)}</strong> convidou você. O nome de ${first} vai aparecer no seu perfil.</p></div>`
    : host ? '<p class="quote">Seu lugar está guardado. Seu perfil vai dizer que você está aqui desde a fundação do graao.</p>' : '<p>Complete o seu cadastro para entrar.</p>'}
<form class="form" data-welcome novalidate style="margin-top:16px">${errorSlot('')}
<div class="field" data-invite${host ? ' hidden' : ''}><label for="invite">Código do convite</label>
<input id="invite" name="invite" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="300" aria-describedby="dica-invite erro-invite">
<small class="hint" id="dica-invite">Cole o código ou o link inteiro que você recebeu.</small>${errorSlot('invite')}</div>
<div class="field"><label for="name">Seu nome</label>
<input id="name" name="name" autocomplete="name" maxlength="80" required value="${esc(name)}" aria-describedby="erro-name">${errorSlot('name')}</div>
<div class="field"><label for="handle">Nome de usuário</label>
<div class="joined"><span>graao.com/perfil/</span><input id="handle" name="handle" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="30" required value="${esc(handle)}" aria-describedby="dica-handle erro-handle"></div>
<small class="hint" id="dica-handle" aria-live="polite">Use de 3 a 30 letras, números, ponto ou sublinhado.</small>${errorSlot('handle')}</div>
<div class="field"><label for="birthDate">Data de nascimento</label>
<input id="birthDate" name="birthDate" type="date" autocomplete="bday" min="1907-01-01" required aria-describedby="dica-birthDate erro-birthDate">
<small class="hint" id="dica-birthDate">Usamos para confirmar que você tem 18 anos ou mais. O ano nunca aparece no seu perfil.</small>${errorSlot('birthDate')}</div>
<div>${terms}</div>
<button class="button main">Entrar no graao</button></form></section>
<form action="/rede-social/auth/sair" method="post" style="text-align:center"><button class="link">Sair e usar outra conta</button></form>`;
}

// Cada código de recusa do servidor aponta o campo a corrigir.
const fieldOf = { name: 'name', handle: 'handle', handle_taken: 'handle', birth_date: 'birthDate', underage: 'birthDate', terms: 'acceptTerms', invite_required: 'invite', invite_invalid: 'invite', invite_used: 'invite' };

export function mountWelcome(form) {
  const { handle } = form.elements, hint = form.querySelector('#dica-handle'), button = form.querySelector('button');
  let timer, asked = 0;
  const check = async () => {
    const turn = ++asked;
    try {
      const { free, error } = await send('/api/rede/nome-livre?handle=' + encodeURIComponent(handle.value));
      if (turn !== asked) return;
      hint.textContent = free ? 'Disponível.' : '';
      hint.toggleAttribute('data-good', free);
      form.querySelector('#erro-handle').textContent = error || '';
      if (free) handle.removeAttribute('aria-invalid'); else handle.setAttribute('aria-invalid', 'true');
    } catch { /* o cadastro confere de novo */ }
  };
  if (handle) {
    handle.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 350); });
    if (handle.value) check();
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clearTimeout(timer); asked++;
    showError(form, '');
    button.disabled = true;
    try {
      const { url } = await send('/api/rede/cadastro', { ...Object.fromEntries(new FormData(form)), acceptTerms: form.elements.acceptTerms.checked });
      location.assign(url);
    } catch (error) {
      if (error.code?.startsWith('invite_')) form.querySelector('[data-invite]').hidden = false;
      showError(form, error.message, fieldOf[error.code]);
      button.disabled = false;
    }
  });
}
