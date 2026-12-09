// O mural do perfil no portal (etapa 3): recados, depoimentos e fãs entre os membros da subconta. A página do perfil
// desenha o lugar do mural e o preenche quando ele chega (nunca junto com a comunidade); no Nostálgico, recados e
// depoimentos vão na coluna do meio e os fãs na da direita.
import { icon } from './icons.js';
import { avatar, h } from './portal-community-feed.js';

const when = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
};
const time = value => `<time datetime="${h(value)}">${h(when(value))}</time>`;
// The author opens their profile; the team (and someone who left) has no id and no link.
const link = (person, inner, quiet = false) => person.id
  ? `<a href="#perfil=${h(encodeURIComponent(person.id))}" class="cp-person"${quiet ? ' tabindex="-1" aria-hidden="true"' : ''}>${inner}</a>` : inner;
const action = (name, id, label, extra = '') => `<button type="button" class="cp-public-link" data-wall="${name}" data-id="${h(id)}"${extra}>${label}</button>`;
const block = (nostalgic, part, title, body) => `<section class="${nostalgic ? 'cp-public-card cp-cm-widget ' : ''}cp-wall cp-wall-${part}"><h2>${title}</h2>${body}</section>`;

function item(row, actions) {
  return `<li class="cp-wall-item">${link(row.author, avatar(row.author), true)}<div class="cp-wall-text">
    <p class="cp-wall-meta">${link(row.author, `<strong>${h(row.author.name)}</strong>`)} ${time(row.created)}${row.held ? ` <span class="cp-tag">${h(row.held)}</span>` : ''}</p>
    <p class="cp-wall-body">${h(row.body)}</p>${actions ? `<div class="cp-wall-actions">${actions}</div>` : ''}</div></li>`;
}

/** The scrap box: the form, or the line that says the wall takes no scraps. */
export function scrapForm(wall) {
  if (!wall.open) return '<p class="cp-meta">Este mural não recebe recados.</p>';
  return `<form class="cp-wall-form" data-wall-form="scrap"><label class="cp-sr" for="cp-wall-scrap">Escreva um recado</label>
    <textarea id="cp-wall-scrap" name="body" rows="3" maxlength="1000" required placeholder="Escreva um recado"></textarea>
    <button type="submit" class="cp-public-primary">${icon('send', 15)} Enviar recado</button></form>`;
}

function scraps(wall, nostalgic) {
  const box = wall.canWrite ? scrapForm(wall) : wall.mine && !wall.open ? '<p class="cp-meta">Este mural não recebe recados.</p>' : '';
  const list = wall.scraps.length ? `<ul class="cp-wall-list">${wall.scraps.map(row => item(row, [
    row.author.id && !row.own ? `<a href="#perfil=${h(encodeURIComponent(row.author.id))}" class="cp-public-link" data-wall-reply>Responder</a>` : '',
    row.canReport ? action('scrap-report', row.id, 'Denunciar') : row.reported ? '<small class="cp-meta">Denunciado</small>' : '',
    row.canDelete ? action('scrap-delete', row.id, `${icon('trash', 14)} Apagar`) : ''].join(''))).join('')}</ul>`
    : '<p class="cp-meta">Nenhum recado ainda.</p>';
  return block(nostalgic, 'scraps', 'Recados', `${box}${list}${wall.moreScraps ? '<button type="button" class="cp-public-ghost cp-wall-more" data-wall="more">Ver mais recados</button>' : ''}`);
}

function testimonials(wall, nostalgic) {
  const pending = wall.mine && wall.pending.length ? `<h3>Esperando sua resposta</h3><ul class="cp-wall-list">${wall.pending.map(row => item(row,
    `${action('testimonial-accept', row.id, 'Aceitar')}${action('testimonial-refuse', row.id, 'Recusar')}`)).join('')}</ul>` : '';
  const own = wall.myTestimonial;
  const status = own && own.status !== 'approved' ? `<p class="cp-meta cp-wall-status">Seu depoimento: ${own.held ? h(own.held) : 'aguardando aprovação'}. ${action('testimonial-delete', own.id, 'Apagar')}</p>` : '';
  const form = wall.canWrite ? `<form class="cp-wall-form" data-wall-form="testimonial"><label class="cp-sr" for="cp-wall-testimonial">Escreva um depoimento</label>
    <textarea id="cp-wall-testimonial" name="body" rows="3" maxlength="1000" required placeholder="Escreva um depoimento">${h(own?.body || '')}</textarea>
    <button type="submit" class="cp-public-ghost">${own ? 'Atualizar depoimento' : 'Enviar depoimento'}</button></form>` : '';
  const list = wall.testimonials.length ? `<ul class="cp-wall-list">${wall.testimonials.map(row => item(row, [
    row.canReport ? action('testimonial-report', row.id, 'Denunciar') : row.reported ? '<small class="cp-meta">Denunciado</small>' : '',
    row.canDelete ? action('testimonial-delete', row.id, `${icon('trash', 14)} Apagar`) : ''].join(''))).join('')}</ul>`
    // With one waiting (for the owner, or the author's own), "none yet" would contradict what is on the screen.
    : `<p class="cp-meta">${pending || status ? 'Nenhum depoimento aceito ainda.' : 'Nenhum depoimento ainda.'}</p>`;
  return block(nostalgic, 'testimonials', 'Depoimentos', `${pending}${status}${form}${list}`);
}

function fans(wall, nostalgic) {
  const faces = wall.fans.list.length ? `<ul class="cp-wall-faces">${wall.fans.list.map(person => `<li class="cp-wall-fan">${link(person, `${avatar(person)}<span>${h(person.name)}</span>`)}</li>`).join('')}</ul>`
    : '<p class="cp-meta">Ninguém ainda.</p>';
  const toggle = wall.canWrite ? `<button type="button" class="cp-public-ghost" data-wall="fan" aria-pressed="${wall.fan}">${icon('star', 15)} ${wall.fan ? 'Deixar de ser fã' : 'Virar fã'}</button>` : '';
  return block(nostalgic, 'fans', `Fãs <span class="cp-cm-n">(${wall.fans.count})</span>`,
    `${faces}${wall.fans.count > wall.fans.list.length ? '<button type="button" class="cp-public-link" data-wall="fans-all">Ver todos</button>' : ''}${toggle}`);
}

/** One place of the wall in the profile: 'all' (Moderno), 'main' (scraps and testimonials) or 'fans' (Nostálgico).
 *  Before the wall arrives the main place says it is loading; a wall that failed shows its message. */
export function wallPart(part, wall, { nostalgic = false } = {}) {
  if (!wall) return part === 'fans' ? '' : '<p class="cp-meta">Carregando recados…</p>';
  if (wall.error) return part === 'fans' ? '' : `<p class="cp-public-error">${h(wall.error)}</p>`;
  if (part === 'fans') return fans(wall, nostalgic);
  const main = `${scraps(wall, nostalgic)}${testimonials(wall, nostalgic)}`;
  return part === 'main' ? main : `${main}${fans(wall, nostalgic)}`;
}

/** Recados, depoimentos e fãs, in that order. */
export const wallSections = (wall, { nostalgic = false } = {}) => wallPart('all', wall, { nostalgic });

/** "Recados" beside "Meu perfil": the member's own wall, with the count of what arrived since the last visit. */
export const recadosLink = (memberId, unread) => `<a href="#perfil=${h(encodeURIComponent(memberId))}" class="cp-public-link" data-recados>${icon('chat', 15)} Recados${unread
  ? ` <span class="cp-count" aria-label="${unread} não lidos">${unread}</span>` : ''}</a>`;

/** The place of "Recados" beside "Meu perfil" (community band and side, portal home): empty until the count arrives,
 *  which the page asks for after it draws, so opening a community never waits on the wall. */
export const recadosSlot = recados => `<span class="cp-recados-slot" data-recados-slot>${recados?.memberId ? recadosLink(recados.memberId, recados.unread) : ''}</span>`;
