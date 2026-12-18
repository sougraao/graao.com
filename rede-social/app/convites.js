// O link de convite aberto por quem foi convidado, e "Meus convites" de quem convida.
import { dateText, esc, face, toast } from './base.js';

/** @param {{ host: { name: string, photo: string, founder: boolean }, next: string }} view */
export function renderInvitation({ host, next }) {
  const first = esc(host.name.split(' ')[0]);
  return `<section class="box invitation">${host.founder
    ? '<h1>Seu lugar no graao está guardado</h1>' : `${face(host)}<h1>${esc(host.name)} convidou você para o graao</h1>`}
<p>O graao é a rede social da galera do marketing. Só entra quem recebe convite.</p>
<p class="quote">${host.founder ? 'O seu perfil vai dizer que você está aqui desde a fundação do graao.' : `O nome de ${first} vai aparecer no seu perfil. O seu aparece na lista de convites de ${first}.`}</p>
<a class="button main" href="${esc(next)}">Aceitar convite</a>
<p><a href="/rede-social">Já tenho conta</a></p></section>`;
}

/** Quem chegou sem o link: cola o código aqui. */
export const renderAskCode = () => `<section class="box"><h1>Você tem um convite?</h1>
<p>O graao é a rede social da galera do marketing. Só entra quem recebe convite de alguém que já está na rede.</p>
<form class="form" action="/convite" style="margin-top:16px"><div class="field"><label for="codigo">Código ou link do convite</label>
<input id="codigo" name="codigo" required autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="300"></div>
<button class="button main">Continuar</button></form>
<p style="margin-top:14px"><a href="/rede-social">Já tenho conta</a></p></section>`;

function ticket({ url, usedAt, guest }, number) {
  if (usedAt) {
    const name = guest?.name ? esc(guest.name) : 'Conta apagada';
    return `<li class="ticket used"><div class="who">${face(guest || {})}<strong>${guest?.handle ? `<a href="/perfil/${esc(guest.handle)}">${name}</a>` : name}</strong></div><span class="soft small">Entrou em ${dateText(usedAt)}</span></li>`;
  }
  if (!url) return `<li class="ticket"><strong>Convite ${number}</strong><span class="soft small">Abre em breve</span></li>`;
  return `<li class="ticket"><strong>Convite ${number}</strong><span class="small address">${esc(url.replace(/^https?:\/\//, ''))}</span>
<div class="buttons"><button class="button main" data-copy="${esc(url)}">Copiar link</button><button class="button" data-share="${esc(url)}" hidden>Compartilhar</button></div></li>`;
}

/** @param {{ open: boolean, items: Array<{ url?: string, usedAt: string | null, guest: null | object }> }} invites */
export function renderInvites({ open, items }) {
  return `<section class="box" data-invites><h1>Seus convites</h1>
<p>${open ? 'Cada convite vale para uma pessoa, e o seu nome fica no perfil de quem entrar com ele.' : 'Seus 5 convites abrem em breve. Avisamos por aqui.'}</p>
<ul class="tickets">${items.map((item, index) => ticket(item, index + 1)).join('')}</ul></section>`;
}

const invitation = 'Guardei um lugar para você no graao, a rede social da galera do marketing.';

export function mountInvites(box) {
  if (navigator.share) for (const button of box.querySelectorAll('[data-share]')) button.hidden = false;
  box.addEventListener('click', async event => {
    const { copy, share } = event.target.closest('button')?.dataset || {};
    try {
      if (copy) { await navigator.clipboard.writeText(copy); toast('Link copiado. Mande para quem você quer trazer.'); }
      if (share) await navigator.share({ text: invitation, url: share });
    } catch (error) {
      if (error.name !== 'AbortError') toast(`Copie o link: ${copy || share}`);
    }
  });
}
