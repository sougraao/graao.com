// The member profile in the client portal: another member's page, "Meu perfil" (the form) and the switcher
// "Minhas comunidades", plus the square crop the browser makes of a new photo before it is sent.
import { icon } from './icons.js';
import { avatar, h, personLink, profileUi } from './portal-community-feed.js';
import { numbersRow } from './portal-community-personality.js';
import { recadosLink, wallPart } from './portal-wall.js';

export { personLink, profileUi };

const monthYear = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date);
};
// A tile per community: its initial over one of eight tones, the same for the same name every time.
const tones = [24, 200, 145, 280, 340, 45, 175, 225];
const tone = name => tones[[...String(name || '')].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7) % tones.length];
const tile = name => `<span class="cp-switcher-tile" style="--tone:${tone(name)}" aria-hidden="true">${h(String(name || '').trim()[0]?.toUpperCase() || '?')}</span>`;
// A community in a profile: its photo when it has one, otherwise the tile with its initial.
const groupTile = (group, nostalgic = false) => group.cover
  ? `<img class="${nostalgic ? 'cp-cm-tile' : 'cp-switcher-tile'}" src="${h(group.cover)}" alt="">`
  : nostalgic ? `<span class="cp-cm-tile" aria-hidden="true">${h(String(group.name || '').trim()[0]?.toUpperCase() || '?')}</span>` : tile(group.name);
const waiting = status => status === 'requested' || status === 'pending' ? '<small>aguardando aprovação</small>' : '';

/** The member's own communities: this portal's open in place; another workspace's go through a single-use pass. */
function communityList(list) {
  if (!list) return '<p class="cp-meta">Carregando…</p>';
  if (list.error) return `<p class="cp-public-error">${h(list.error)}</p>`;
  const current = list.current || [], others = list.others || [];
  if (!current.length && !others.length) return '<p class="cp-meta">Você ainda não participa de nenhuma comunidade.</p>';
  const here = current.length ? `<ul class="cp-switcher-list">${current.map(row => `<li><button type="button" data-community="${h(row.communityId)}">${tile(row.name)}<span>${h(row.name)}${waiting(row.status)}</span></button></li>`).join('')}</ul>` : '';
  const away = others.map(group => `<h3>${h(group.workspaceName)}</h3><ul class="cp-switcher-list">${group.items.map(row => `<li><button type="button" data-portal-public="switch" data-workspace="${h(row.workspaceId)}" data-community="${h(row.communityId)}"${row.unavailable ? ' disabled' : ''}>${tile(row.name)}
    <span>${h(row.name)}${row.unavailable ? '<small>indisponível</small>' : waiting(row.status)}</span>${row.unavailable ? '' : icon('external', 14)}</button></li>`).join('')}</ul>`).join('');
  return `${here}${away}`;
}

/** "Minhas comunidades": closed it only shows its title; the page fetches the list the first time it opens. */
export function switcher(list, open, place = '') {
  return `<details class="cp-switcher" data-switcher="${h(place)}"${open ? ' open' : ''}><summary>${icon('users', 16)} Minhas comunidades</summary>
    <div class="cp-switcher-body">${communityList(list)}</div></details>`;
}

/** The profile inside a Nostálgico community, in the old social network's three columns: the photo card ("Perfil de"
 *  and the first name), the name with its numbers and the headline as a quote, the "about" list, and the communities. */
function oldProfile(profile, wall) {
  const groups = profile.groups || [], since = profile.memberSince && monthYear(profile.memberSince);
  const first = String(profile.name || '').trim().split(/\s+/)[0] || '';
  const rows = [profile.occupation && ['o que faz', h(profile.occupation)], profile.city && ['cidade', h(profile.city)],
    profile.interests?.length && ['interesses', profile.interests.map(item => `<span class="cp-tag">${h(item)}</span>`).join('')],
    profile.link && ['link', `<a class="cp-public-link" href="${h(profile.link)}" target="_blank" rel="noopener nofollow ugc">${h(profile.link.replace(/^https:\/\//i, ''))}</a>`]].filter(Boolean);
  const where = [profile.occupation, profile.city].filter(Boolean).map(h).join('<br>');
  return `<article class="cp-profile cp-profile-old">
    <button type="button" class="cp-public-link cp-profile-back" data-portal-public="profile-back">${icon('left', 16)} Voltar</button>
    <div class="cp-profile-cols">
      <section class="cp-public-card cp-profile-side">${avatar({ name: profile.name, photo: profile.photo }, 'xl')}<small>Perfil de</small><strong>${h(first)}</strong>
        ${where ? `<span class="cp-profile-where">${where}</span>` : ''}</section>
      <div class="cp-profile-center">
        <section class="cp-public-card cp-profile-main"><div class="cp-profile-name"><h1 tabindex="-1">${h(profile.name)}</h1>
          ${profile.mine ? '<a href="#perfil=eu" class="cp-public-primary cp-profile-edit">Editar perfil</a>' : ''}</div>
          ${numbersRow([['Comunidades', 'users', groups.length], ['Em comum', 'check', groups.filter(group => group.common).length], ['Membro desde', 'cal', since || null]])}
          ${profile.headline ? `<blockquote class="cp-profile-quote">${h(profile.headline)}</blockquote>` : ''}</section>
        ${rows.length ? `<section class="cp-public-card cp-profile-about"><dl class="cp-cm-ficha cp-profile-social">${rows.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}</dl></section>` : ''}
        <div class="cp-profile-wall" data-wall-slot="main">${wallPart('main', wall, { nostalgic: true })}</div>
      </div>
      <div class="cp-profile-right">${groups.length ? `<section class="cp-public-card cp-cm-widget cp-profile-groups"><h2>Comunidades <span class="cp-cm-n">(${groups.length})</span></h2><ul class="cp-profile-grid">${groups.map(group => `<li>
        ${groupTile(group, true)}<span>${h(group.name)}</span>${group.common ? '<small>em comum</small>' : ''}</li>`).join('')}</ul></section>` : ''}
        <div class="cp-profile-wall" data-wall-slot="fans">${wallPart('fans', wall, { nostalgic: true })}</div></div>
    </div></article>`;
}

/** Another member's profile (or the member's own, with "Editar perfil"): what the account shows, never the e-mail.
 *  Inside a Nostálgico community it takes that style's three columns. */
export function profilePage(profile, { nostalgic = false, wall = null } = {}) {
  if (nostalgic) return oldProfile(profile, wall);
  const facts = [profile.city && `${icon('site', 15)} ${h(profile.city)}`, profile.occupation && `${icon('box', 15)} ${h(profile.occupation)}`,
    profile.memberSince && monthYear(profile.memberSince) && `${icon('cal', 15)} Membro desde ${h(monthYear(profile.memberSince))}`].filter(Boolean);
  const groups = profile.groups || [];
  return `<article class="cp-public-card cp-profile">
    <button type="button" class="cp-public-link cp-profile-back" data-portal-public="profile-back">${icon('left', 16)} Voltar</button>
    <header class="cp-profile-head">${avatar({ name: profile.name, photo: profile.photo }, 'xl')}
      <div><h1 tabindex="-1">${h(profile.name)}</h1>${profile.headline ? `<p class="cp-profile-headline">${h(profile.headline)}</p>` : ''}
        ${facts.length ? `<p class="cp-profile-facts">${facts.map(fact => `<span>${fact}</span>`).join('')}</p>` : ''}
        ${profile.link ? `<a class="cp-public-link cp-profile-link" href="${h(profile.link)}" target="_blank" rel="noopener nofollow ugc">${icon('link', 15)} ${h(profile.link.replace(/^https:\/\//i, ''))}</a>` : ''}</div>
      ${profile.mine ? '<a href="#perfil=eu" class="cp-public-ghost cp-profile-edit">Editar perfil</a>' : ''}</header>
    ${profile.interests?.length ? `<ul class="cp-profile-interests" aria-label="Interesses">${profile.interests.map(item => `<li class="cp-tag">${h(item)}</li>`).join('')}</ul>` : ''}
    ${groups.length ? `<section class="cp-profile-groups"><h2>Comunidades</h2><ul>${groups.map(group => `<li>${groupTile(group)}<span>${h(group.name)}</span>${group.common ? '<span class="cp-tag cp-tag-ok">em comum</span>' : ''}</li>`).join('')}</ul></section>` : ''}
    <div class="cp-profile-wall" data-wall-slot="all">${wallPart('all', wall)}</div>
  </article>`;
}

const field = (name, label, value, max, hint = '') => `<label class="cp-profile-field"><span>${label}</span>
  <input name="${name}" value="${h(value)}" maxlength="${max}"${name === 'name' ? ' required' : ''}${name === 'link' ? ' type="url" placeholder="https://"' : ''}>${hint ? `<small>${hint}</small>` : ''}</label>`;

/** "Meu perfil": the account's fields (the same in every community), the photo, the wall, the communities and deleting. */
export function myProfileForm(profile, list, { unread = null } = {}) {
  return `<article class="cp-public-card cp-profile cp-profile-mine">
    <button type="button" class="cp-public-link cp-profile-back" data-portal-public="profile-back">${icon('left', 16)} Voltar</button>
    <div class="cp-profile-name"><h1 tabindex="-1">Meu perfil</h1>${profile.memberId ? `<span class="cp-profile-recados" data-recados-slot>${unread === null ? '' : recadosLink(profile.memberId, unread)}</span>` : ''}</div>
    <p class="cp-meta">Seu perfil é o mesmo em todas as comunidades em que você participa. Seu e-mail não aparece para ninguém.</p>
    <div class="cp-profile-photo">${avatar({ name: profile.name, photo: profile.photo }, 'xl')}
      ${profile.photoUpload ? `<label class="cp-public-ghost cp-profile-photo-pick">${icon('upload', 16)} Trocar foto<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-photo class="cp-sr"></label>
        <small class="cp-meta">JPEG, PNG ou WebP de até 2 MB. A foto é recortada em quadrado.</small>` : ''}</div>
    <form class="cp-profile-form" data-profile-form>
      ${field('name', 'Nome', profile.name, 80)}
      ${field('headline', 'Frase curta', profile.headline, 120)}
      <div class="cp-profile-pair">${field('city', 'Cidade', profile.city, 60)}${field('occupation', 'O que você faz', profile.occupation, 60)}</div>
      ${field('interests', 'Interesses', (profile.interests || []).join(', '), 160, 'Até 5, separados por vírgula.')}
      ${field('link', 'Link', profile.link, 300, 'Seu site ou rede social, começando com https://.')}
      <label class="cp-profile-check"><input type="checkbox" name="wallOpen"${profile.wallOpen ? ' checked' : ''}> Receber recados no meu perfil</label>
      <button type="submit" class="cp-public-primary">Salvar perfil</button>
    </form>
    <section class="cp-profile-groups"><h2>Minhas comunidades</h2><div class="cp-switcher-body">${communityList(list)}</div></section>
    <section class="cp-profile-danger"><h2>Apagar meu perfil</h2>
      <p>Apaga sua conta e seu perfil em todas as comunidades. O que você escreveu nas comunidades continua lá.</p>
      <button type="button" class="cp-public-ghost cp-danger-ghost" data-portal-public="profile-delete">${icon('trash', 16)} Apagar meu perfil</button></section>
  </article>`;
}

/** The new photo, cut to the central square at 400×400 and sent as JPEG; large files are refused before reading. */
export async function cropPhoto(file) {
  if (!file) throw Error('Escolha uma imagem.');
  if (file.size > 2 * 1024 * 1024) throw Error('Escolha uma imagem de até 2 MB.');
  const bitmap = await createImageBitmap(file).catch(() => { throw Error('Escolha uma imagem JPEG, PNG ou WebP.'); });
  const side = Math.min(bitmap.width, bitmap.height), canvas = document.createElement('canvas');
  canvas.width = canvas.height = 400;
  canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 400, 400);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.85);
}
