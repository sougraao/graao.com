// A conta: baixar os dados, os termos e apagar a conta.
import { esc, send, showError } from './base.js';

export const deleteWarning = 'Seu perfil e sua foto são apagados agora e não voltam. O que você escreveu na comunidade continua lá, sem esta conta. O seu login do graao continua valendo, porque também serve ao Gestor de negócios.';

/** @param {{ handle: string }} person */
export const renderAccount = person => `<section class="box"><h1>Conta</h1>
<h2 style="margin-top:14px">Seus dados</h2>
<p>Um arquivo com tudo o que a rede guarda sobre você: conta, perfil, convites e os acessos dos últimos 6 meses.</p>
<p class="buttons"><a class="button" href="/api/rede/meus-dados" download="graao-meus-dados.json">Baixar meus dados</a></p>
<h2 style="margin-top:18px">Termos e privacidade</h2>
<p><a href="/rede-social/termos">Termos de uso da rede social</a> · <a href="/privacidade">Política de privacidade</a></p></section>
<section class="box"><h2>Apagar a conta</h2><p>${deleteWarning}</p>
<form class="form" data-delete style="margin-top:12px"><span class="error" data-error-for="" role="alert"></span>
<div class="field"><label for="handle">Para confirmar, digite o seu nome de usuário: <strong>${esc(person.handle)}</strong></label>
<input id="handle" name="handle" autocomplete="off" autocapitalize="none" spellcheck="false" required aria-describedby="erro-handle"><span class="error" id="erro-handle" data-error-for="handle" role="alert"></span></div>
<div class="buttons"><button class="button danger">Apagar minha conta</button></div></form></section>`;

export function mountDelete(form) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    showError(form, '');
    button.disabled = true;
    try { location.assign((await send('/api/rede/apagar', { handle: form.elements.handle.value })).url); }
    catch (error) { showError(form, error.message, 'handle'); button.disabled = false; }
  });
}
