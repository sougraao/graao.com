// The community's personality in the client portal: the header with its ficha (who made it, who moderates it,
// since when), the luck of the day, counters beside the sections, members as a grid of photos, related
// communities and the members' testimonials about the community.
import { icon } from './icons.js';
import { avatar, dateShort, empty, h, personLink, relativeTime } from './portal-community-feed.js';

const firstName = name => String(name || '').trim().split(/\s+/)[0] || 'Membro';
const initial = name => String(name || '').trim()[0]?.toUpperCase() || '?';
const monthYear = iso => new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' }).format(new Date(iso)).replace('.', '').replace(' de ', ' ');
const isMember = membership => membership?.status === 'active' && !membership.expired;

/** "Sua sorte de hoje": one phrase a day per member, chosen by the server; nothing without a phrase. */
export function luckCard(view) {
  if (!view.luck) return '';
  return `<section class="cp-public-card cp-cm-luck"><span class="cp-cm-luck-icon" aria-hidden="true">${icon('star', 18)}</span>
    <div><h2>Sua sorte de hoje</h2><p>${h(view.luck)}</p></div></section>`;
}

/** The ficha: category, who created it, who moderates it, when, type and access; items without data drop out. */
export function fichaList(view, extra = []) {
  const { group } = view, moderators = view.moderators || [];
  const rows = [
    group.category && ['Categoria', group.category],
    group.createdBy && ['Criada por', group.createdBy],
    moderators.length && ['Moderação', moderators.join(', ')],
    group.createdAt && ['Criada em', dateShort(group.createdAt)],
    ['Tipo', group.visibility === 'private' ? 'Privada' : 'Pública'],
    ['Acesso', group.access === 'paid' ? 'Paga' : 'Gratuita'],
    ...extra
  ].filter(Boolean);
  return `<dl class="cp-cm-ficha">${rows.map(([term, value]) => `<div><dt>${h(term)}</dt><dd>${h(value)}</dd></div>`).join('')}</dl>`;
}

/** A row of numbers under a name (label above, icon and value below); items without a value drop out. */
export function numbersRow(items) {
  const list = items.filter(([, , value]) => value != null);
  return list.length ? `<ul class="cp-cm-numbers">${list.map(([label, glyph, value]) => `<li><small>${h(label)}</small><b>${icon(glyph, 14)} ${h(value)}</b></li>`).join('')}</ul>` : '';
}

/** The nostalgic header: photo, name, the numbers, description, the actions (join, invite friends, member since) and the ficha. */
export function nostalgicHeader(view, joinButton = '') {
  const { group, membership } = view, member = isMember(membership);
  const actions = [
    joinButton,
    member ? `<button type="button" class="cp-public-ghost" data-cm-public="invite">${icon('users', 15)} <span>Convidar amigos</span></button>` : '',
    member && membership.joinedAt ? `<span class="cp-cm-since">Membro desde ${h(monthYear(membership.joinedAt))}</span>` : ''
  ].filter(Boolean).join('');
  return `<section class="cp-public-card cp-cm-profile">
    <div class="cp-cm-photo">${group.cover ? `<img src="${h(group.cover)}" alt="">` : `<span class="cp-cm-tile">${h(initial(group.name))}</span>`}</div>
    <div class="cp-cm-profile-body"><div class="cp-cm-profile-top">
      <h1 tabindex="-1">${h(group.name)}</h1>
      ${numbersRow([['Membros', 'users', group.memberCount], [group.discussionLayout === 'forum' ? 'Tópicos' : 'Publicações', 'chat', group.postCount], ['Depoimentos', 'star', group.testimonialCount]])}
      ${group.description ? `<p>${h(group.description)}</p>` : ''}
      ${actions ? `<div class="cp-cm-actions">${actions}</div>` : ''}</div>
      ${fichaList(view)}</div></section>`;
}

/** The number beside a section in the nostalgic navigation, or null when the section has none. */
export function navCount(view, key) {
  const { group } = view;
  if (key === 'discussion') return group.postCount ?? null;
  if (key === 'events') return view.events ? view.events.filter(row => !row.past).length : null;
  if (key === 'members') return group.memberCount ?? null;
  if (key === 'testimonials') return group.testimonialCount ?? null;
  return null;
}

/** Members as rounded squares with their photo (or initials) and first name. */
export function memberGrid(members, limit = Infinity) {
  return `<ul class="cp-cm-grid">${members.slice(0, limit).map(member => `<li title="${h(member.name)}">${personLink(member, `${avatar({ name: member.name, photo: member.photo })}
    <span class="cp-cm-grid-name">${h(firstName(member.name))}</span>`)}${member.role === 'moderator' ? '<small>Moderação</small>' : ''}</li>`).join('')}</ul>`;
}

/** Related communities of the same account: each opens in this portal (as a visitor preview when not a member). */
export function relatedBlock(view) {
  const list = view.group.related || [];
  if (!list.length) return '';
  const count = view.group.style === 'nostalgic' ? ` <span class="cp-cm-n">(${list.length})</span>` : '';
  return `<h2>Comunidades relacionadas${count}</h2><ul class="cp-cm-related">${list.map(row => `<li><button type="button" data-community="${h(row.id)}">
    ${row.cover ? `<img class="cp-cm-tile" src="${h(row.cover)}" alt="">` : `<span class="cp-cm-tile" aria-hidden="true">${h(initial(row.name))}</span>`}<span>${h(row.name)}</span></button></li>`).join('')}</ul>`;
}

const quote = (row, now) => `<li class="cp-cm-quote">${avatar({ name: row.name, photo: row.photo }, 'sm')}
  <div><p>${h(row.body)}</p><small>${personLink(row, h(row.name))}${row.created ? ` · ${h(relativeTime(row.created, now))}` : ''}</small></div></li>`;

/** The right-hand block: up to 3 approved testimonials (the caller adds "Ver tudo"). */
export function testimonialsBlock(view, title = 'Depoimentos', now = Date.now()) {
  const list = view.testimonials?.approved || [];
  if (!list.length) return '';
  return `<h2>${h(title)}</h2><ul class="cp-cm-quotes">${list.slice(0, 3).map(row => quote(row, now)).join('')}</ul>`;
}

const mineStatus = { pending: 'Seu depoimento está em análise. Ele aparece depois de aprovado.', approved: 'Seu depoimento está publicado.',
  rejected: 'Seu depoimento não foi aprovado. Você pode reescrever e enviar de novo.' };

/** The Depoimentos section: the member's own (write, rewrite, delete), the approved ones and, for moderators, the queue. */
export function testimonialsTab(view, now = Date.now()) {
  const list = view.testimonials || { approved: [], mine: null, pending: [], count: 0 }, { membership } = view;
  const member = isMember(membership), moderator = member && membership.role === 'moderator', mine = list.mine;
  const form = member ? `<form class="cp-public-card cp-cm-testimonial" data-cm-public-form="testimonial">
      <h2>${mine ? 'Seu depoimento' : 'Deixe seu depoimento'}</h2>${mine ? `<p class="cp-meta">${h(mineStatus[mine.status] || '')}</p>` : ''}
      <textarea name="body" rows="4" maxlength="600" required aria-label="Seu depoimento" placeholder="Conte o que esta comunidade representa para você">${h(mine?.body || '')}</textarea>
      <small>Seu depoimento pode aparecer para quem ainda não entrou, com o seu primeiro nome.</small>
      <div class="cp-cm-form-actions"><button type="submit" class="cp-public-primary">${mine ? 'Enviar de novo' : 'Enviar depoimento'}</button>
        ${mine ? '<button type="button" class="cp-public-link" data-cm-public="testimonial-delete">Excluir</button>' : ''}</div></form>` : '';
  const queue = moderator && list.pending?.length ? `<section class="cp-public-card"><h2>Esperando aprovação</h2><ul class="cp-cm-quotes">${list.pending.map(row => `${quote(row, now).replace('</li>', '')}
      <div class="cp-cm-review"><button type="button" class="cp-public-primary" data-cm-public="testimonial-review" data-id="${h(row.id)}" data-value="approve">Aprovar</button>
        <button type="button" class="cp-public-ghost" data-cm-public="testimonial-review" data-id="${h(row.id)}" data-value="reject">Recusar</button></div></li>`).join('')}</ul></section>` : '';
  const approved = list.approved?.length ? `<section class="cp-public-card"><ul class="cp-cm-quotes">${list.approved.map(row => quote(row, now)).join('')}</ul></section>`
    : empty('star', 'Nenhum depoimento ainda', 'Os depoimentos aprovados dos membros aparecem aqui.');
  return `${queue}${form}${approved}`;
}

/** The visitor page: up to 3 testimonials, text and first name only (no photo). */
export function visitorQuotes(list) {
  if (!list?.length) return '';
  return `<section class="cp-public-card cp-cm-visit-quotes"><h2>O que dizem os membros</h2><ul class="cp-cm-quotes">${list.slice(0, 3).map(row => `<li class="cp-cm-quote">
    <div><p>${h(row.body)}</p><small>${h(firstName(row.name))}</small></div></li>`).join('')}</ul></section>`;
}
