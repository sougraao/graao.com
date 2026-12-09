// Discussion as a forum of topics (Fórum): each post is a topic, listed by its last activity, with the number of
// replies and who answered last; opening one shows the post and every reply. The data is the same posts the feed
// uses (view.posts), already ordered by the server.
import { icon } from './icons.js';
import { composer, empty, h, onboardingCard, postCard, relativeTime } from './portal-community-feed.js';

const DAY = 86400e3;
const activityOf = post => post.activity || post.created;

/** The topics: pinned first, then by last activity; "fresh" when something happened in the last 24 hours. */
export function forumTopics(posts, now = Date.now()) {
  return [...posts].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || String(activityOf(b)).localeCompare(String(activityOf(a))))
    .map(post => {
      const last = post.comments.at(-1);
      return { post, replies: post.comments.length, last: last ? { at: last.created, name: last.author.name } : null, fresh: now - Date.parse(activityOf(post)) < DAY };
    });
}

/** A shared post link (#post-<id>) opens its topic when the discussion is a forum. */
export const topicFromHash = (hash, group) => group?.discussionLayout === 'forum' && String(hash || '').startsWith('#post-') ? decodeURIComponent(String(hash).slice(6)) : '';

const topicRow = (row, now) => `<li><button type="button" class="cp-forum-topic${row.post.pinned ? ' pinned' : ''}" data-cm-public="topic" data-value="${h(row.post.id)}">
  <span class="cp-forum-title"><span class="cp-forum-head"><strong>${row.post.pinned ? `${icon('pin', 13)} ` : ''}${h(row.post.title)}</strong>${row.fresh ? '<span class="cp-cm-new">novo</span>' : ''}${row.post.held ? '<span class="cp-tag cp-held">Em análise</span>' : ''}</span>
    <small>#${h(row.post.channel)} · ${h(row.post.author.name)}</small></span>
  <span class="cp-forum-replies"><b>${row.replies}</b> ${row.replies === 1 ? 'resposta' : 'respostas'}</span>
  <span class="cp-forum-last">${row.last ? `${h(relativeTime(row.last.at, now))} · ${h(row.last.name)}` : h(relativeTime(row.post.created, now))}</span></button></li>`;

/** The forum tab: first steps, welcome, "Novo tópico" (the same composer as the feed) and the list of topics. */
export function forumTab(view, ui = {}, now = Date.now()) {
  const { group, membership } = view;
  const canPost = Boolean(composer(view, ui));
  const topics = forumTopics(view.posts.filter(post => !ui.channel || post.channelId === ui.channel), now);
  const none = ui.channel ? ['chat', 'Nada neste canal ainda', 'Seja a primeira pessoa a publicar aqui.'] : ['chat', 'Ainda não há tópicos', 'Comece a conversa com uma ideia, dúvida ou novidade.'];
  return `${onboardingCard(view)}${membership?.status === 'active' && group.welcome ? `<p class="cp-public-card cp-welcome">${h(group.welcome)}</p>` : ''}
    ${ui.composing ? composer(view, ui) : ''}
    <div class="cp-cm-toolbar cp-forum-bar"><span class="cp-forum-count">${topics.length} ${topics.length === 1 ? 'tópico' : 'tópicos'}</span>
      ${canPost ? ui.composing ? '<button type="button" class="cp-public-link" data-cm-public="new-topic" data-value="close">Cancelar</button>'
        : `<button type="button" class="cp-public-primary" data-cm-public="new-topic">${icon('plus', 15)} Novo tópico</button>` : ''}</div>
    ${topics.length ? `<ol class="cp-forum">${topics.map(row => topicRow(row, now)).join('')}</ol>` : empty(...none)}`;
}

/** One topic: the post and every reply in order, the reply field at the end; a topic that is gone shows the list. */
export function topicPage(view, ui = {}, now = Date.now()) {
  const post = view.posts.find(row => row.id === ui.topic);
  if (!post) return forumTab(view, ui, now);
  return `<div class="cp-cm-toolbar cp-topic-bar"><button type="button" class="cp-public-link" data-cm-public="topic-back">${icon('left', 16)} Voltar aos tópicos</button></div>
    ${postCard(post, view.membership, { ...ui, openComments: new Set([post.id]) }, now)}`;
}
