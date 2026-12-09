import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { communityPage, soloPage, visitorPage } from '../ui/portal-community.js';
import { defaultLayout, defaultTabs, withTestimonialsTab } from '../ui/community-data.js';
import { feedTab, filterFeed, relativeTime } from '../ui/portal-community-feed.js';
import { academyTab } from '../ui/portal-community-academy.js';
import { forumTopics, topicFromHash } from '../ui/portal-community-forum.js';
import { relatedBlock } from '../ui/portal-community-personality.js';

const NOW = Date.parse('2026-11-23T12:00:00Z');
const ago = ms => new Date(NOW - ms).toISOString();
const author = name => ({ name, staff: false, level: 2, badges: [] });
const post = (id, extra = {}) => ({ id, channelId: 'c1', channel: 'Avisos', title: `Post ${id}`, titleAuto: false, body: 'Texto', link: '', image: '', pinned: false,
  created: ago(3600e3), author: author('Ana'), mine: false, canDelete: false, commentsEnabled: true, held: '', reports: 0, reported: false,
  likes: 0, liked: false, poll: null, comments: [], ...extra });

export function makeView({ widgets, tabs, membership = { status: 'active', role: 'member', onboardingDone: [] }, posts, academy = [], layout, group = {} } = {}) {
  return {
    group: { id: 'g1', name: 'Clube', description: 'Gente boa', cover: '', visibility: 'public', welcome: '', memberPosts: true,
      channels: [{ id: 'c1', name: 'Avisos' }, { id: 'c2', name: 'Dúvidas' }], access: 'free', plans: [], trialDays: 0, questions: [], onboarding: [],
      theme: null, layout: layout || { ...defaultLayout(), ...(widgets ? { widgets } : {}) }, tabs: tabs || defaultTabs(), memberCount: 3, postCount: 3, ...group },
    membership, academy,
    posts: posts || [post('p1'), post('p2'), post('p3')],
    events: [{ id: 'e1', title: 'Live de terça', start: new Date(NOW + 86400e3).toISOString(), end: new Date(NOW + 90000e3).toISOString(), past: false, recordings: [],
      attendees: [], going: 0, capacity: 0, color: '#155eef', priceLabel: 'Gratuito', access: 'free', description: '', cover: '', recordingCount: 0 }],
    leaderboard: { period: '30', levels: [{ level: 1, name: 'Nível 1', min: 0, share: 100 }], top: [{ name: 'Ana', points: 9, level: 2 }, { name: 'Bia', points: 3, level: 1 }], me: null },
    members: [{ name: 'Ana', role: 'member', joinedAt: ago(5 * 86400e3), level: 2, badges: [] }, { name: 'Bia', role: 'member', joinedAt: ago(86400e3), level: 1, badges: [] }],
    live: null
  };
}
export { post, NOW, ago };

const order = html => [...html.matchAll(/data-widget="([a-z]+)"/g)].map(match => match[1]);
const ui = { tab: 'discussion', channel: '', period: '30' };

test('aside shows only visible widgets in the chosen order', () => {
  const widgets = [{ key: 'ranking', visible: true }, { key: 'about', visible: false }, { key: 'events', visible: true }, { key: 'members', visible: true }];
  assert.deepEqual(order(communityPage(makeView({ widgets }), ui)), ['ranking', 'events', 'members']);
});

test('aside disappears with no widgets and hidden tabs drop their widget', () => {
  const none = defaultLayout().widgets.map(row => ({ ...row, visible: false }));
  assert.equal(communityPage(makeView({ widgets: none }), ui).includes('cp-cm-aside'), false);
  const tabs = defaultTabs().map(tab => tab.key === 'ranking' ? { ...tab, visible: false } : tab);
  assert.deepEqual(order(communityPage(makeView({ tabs }), ui)), ['about', 'events', 'members']);
});

test('visitor sees the hero and the join button', () => {
  const html = communityPage(makeView({ membership: null }), ui);
  assert.match(html, /cp-cm-hero/);
  assert.match(html, /data-cm-public="join"/);
  assert.doesNotMatch(communityPage(makeView(), ui), /cp-cm-hero/);
});

test('academy tab hidden when not visible', () => {
  const hidden = defaultTabs().map(tab => tab.key === 'academy' ? { ...tab, visible: false } : tab);
  assert.doesNotMatch(communityPage(makeView({ tabs: hidden }), ui), /data-value="academy"/);
  assert.match(communityPage(makeView(), ui), /data-cm-public="tab" data-value="academy"/);
});

const DAY = 86400e3;
test('filterFeed orders recent, hot and mine', () => {
  const posts = [
    post('p1', { pinned: true, created: ago(10 * DAY) }),
    post('p2', { likes: 5, comments: [{}, {}], created: ago(2 * DAY) }),
    post('p3', { likes: 1, mine: true, created: ago(3600e3) }),
    post('p4', { likes: 50, created: ago(40 * DAY) })
  ];
  const ids = filter => filterFeed(posts, filter, NOW).map(row => row.id);
  assert.deepEqual(ids('recent'), ['p1', 'p3', 'p2', 'p4']);
  assert.deepEqual(ids('hot'), ['p2', 'p3', 'p1']);
  assert.deepEqual(ids('mine'), ['p3']);
});

test('relativeTime', () => {
  assert.equal(relativeTime(ago(30e3), NOW), 'agora');
  assert.equal(relativeTime(ago(5 * 60e3), NOW), '5 min');
  assert.equal(relativeTime(ago(3 * 3600e3), NOW), '3 h');
  assert.equal(relativeTime(ago(2 * DAY), NOW), '2 d');
  assert.match(relativeTime(ago(20 * DAY), NOW), /^\d{2} [a-zç]{3}/);
});

test('cards hide auto titles and collapse comments', () => {
  const comment = n => ({ id: `k${n}`, body: `Comentário ${n}`, created: ago(n * 60e3), author: author('Bia'), likes: 0, liked: false, mine: false, canDelete: false, held: '', reported: false });
  const posts = [post('p1', { titleAuto: true, title: 'Primeira linha' }), post('p2', { comments: [1, 2, 3, 4].map(comment) })];
  const card = (html, id) => html.split(`id="post-${id}"`)[1].split('</article>')[0];
  const html = feedTab(makeView({ posts }), { feed: 'recent' });
  assert.doesNotMatch(card(html, 'p1'), /<h3/);
  assert.equal((card(html, 'p2').match(/<li[ >]/g) || []).length, 2);
  assert.match(card(html, 'p2'), /Ver todos os 4 comentários/);
  const open = feedTab(makeView({ posts }), { feed: 'recent', openComments: new Set(['p2']) });
  assert.equal((card(open, 'p2').match(/<li[ >]/g) || []).length, 4);
});

test('academy cards show the action for each state', () => {
  const card = (id, state, extra = {}) => ({ id, name: `Curso ${id}`, description: 'Descrição', cover: '', progress: { done: 3, total: 10, percent: 30 }, mode: 'included', state, offerUrl: '', priceLabel: '', ...extra });
  const academy = [card('c1', 'open'), card('c2', 'join'), card('c3', 'buy', { mode: 'separate', offerUrl: '/oferta/demo/o1', priceLabel: 'R$ 97,00' }), card('c4', 'unavailable', { mode: 'separate' })];
  const html = academyTab(makeView({ academy }));
  assert.match(html, /data-cm-public="course" data-course="c1"/);
  assert.match(html, /Continuar/);
  assert.match(html, /Entre na comunidade para assistir/);
  assert.match(html, /href="\/oferta\/demo\/o1"/);
  assert.match(html, /R\$ 97,00/);
  assert.match(html, /Indisponível no momento/);
  assert.match(html, /Incluso/);
  assert.match(academyTab(makeView({ academy: [card('c5', 'open', { progress: { done: 0, total: 4, percent: 0 } })] })), /Começar/);
  assert.match(academyTab(makeView({ academy: [] })), /cp-cm-empty/);
  assert.match(communityPage(makeView({ academy }), { ...ui, tab: 'academy' }), /data-course="c1"/);
});

test('the channel filter runs on the page, without a new request', () => {
  const posts = [post('p1', { channelId: 'c1' }), post('p2', { channelId: 'c2', channel: 'Dúvidas' }), post('p3', { channelId: 'c2', channel: 'Dúvidas' })];
  const ids = html => [...html.matchAll(/id="post-([a-z0-9]+)"/g)].map(match => match[1]);
  assert.deepEqual(ids(feedTab(makeView({ posts }), { channel: 'c2' })), ['p2', 'p3']);
  assert.deepEqual(ids(feedTab(makeView({ posts }), { channel: '' })).sort(), ['p1', 'p2', 'p3']);
  assert.match(feedTab(makeView({ posts }), { channel: 'c9' }), /Nada neste canal ainda/);
});

test('the member switches the community between light and dark', () => {
  const light = communityPage(makeView(), ui), dark = communityPage(makeView(), { ...ui, mode: 'dark' });
  assert.match(light, /data-cm-public="mode" data-value="dark"[^>]*aria-label="Ativar modo escuro"/);
  assert.match(dark, /data-cm-public="mode" data-value="light"[^>]*aria-label="Ativar modo claro"/);
  assert.match(dark, /--cm-background:#111111/);
  assert.doesNotMatch(light, /--cm-background:#111111/);
});

test('the ranking period switches on the page', () => {
  const board = (period, name) => ({ period, levels: [{ level: 1, name: 'Nível 1', min: 0, share: 100 }], top: [{ name, points: 4, level: 1 }], me: null });
  const view = { ...makeView(), leaderboards: { 7: board('7', 'Semana'), 30: board('30', 'Mes'), all: board('all', 'Sempre') } };
  const page = period => communityPage(view, { ...ui, tab: 'ranking', period });
  assert.match(page('7'), /<strong>Semana<\/strong>/);
  assert.match(page('all'), /<strong>Sempre<\/strong>/);
  assert.match(page('7'), /data-cm-public="period" data-value="7" aria-pressed="true"/);
});

test('composer uses the owner prompt', () => {
  const layout = { ...defaultLayout(), composerPrompt: 'Conte sua vitória' };
  assert.match(feedTab(makeView({ layout }), {}), /placeholder="Conte sua vitória"/);
  assert.match(feedTab(makeView(), {}), /placeholder="Compartilhe algo com a comunidade…"/);
  assert.doesNotMatch(feedTab(makeView({ membership: null }), {}), /data-cm-public-form="post"/);
});

test('Visitante sem sessão: a comunidade, o formulário de e-mail e, depois de enviar, para onde foi o link', () => {
  const group = { id: 'g1', name: 'GraaoClub <b>', description: 'Tecnologia', cover: '', visibility: 'public', access: 'free', trialDays: 0, theme: null, memberCount: 1, postCount: 0 };
  const open = visitorPage({ community: group, emailReady: true }, { mode: '' });
  assert.match(open, /GraaoClub &lt;b&gt;/);
  assert.match(open, /1 membro · 0 publicações/);
  assert.match(open, /data-cm-visit-form/);
  assert.match(open, /name="email" type="email"/);
  assert.match(open, /Entrar na comunidade/);
  assert.match(open, /data-portal-public="admin-enter"/);
  const asked = visitorPage({ community: { ...group, visibility: 'private' }, emailReady: true }, { mode: '' });
  assert.match(asked, /Pedir para entrar/);
  assert.match(asked, /A equipe aprova cada pedido/);
  assert.match(visitorPage({ community: { ...group, access: 'paid', trialDays: 7 }, emailReady: true }, { mode: '' }), /7 dias de teste grátis/);
  const sent = visitorPage({ community: group, emailReady: true }, { mode: '' }, 'bia@example.test');
  assert.doesNotMatch(sent, /data-cm-visit-form/);
  assert.match(sent, /Confira seu e-mail/);
  assert.match(sent, /<strong>bia@example\.test<\/strong>/);
  const closed = visitorPage({ community: group, emailReady: false }, { mode: '' });
  assert.doesNotMatch(closed, /data-cm-visit-form/);
  assert.match(closed, /Peça o acesso à equipe/);
});

const comment = (name, at) => ({ id: `c-${name}`, body: 'Oi', created: at, author: author(name), likes: 0, liked: false, mine: false, canDelete: false, held: '', reports: 0, reported: false });
const forumPosts = () => [
  post('old', { created: ago(5 * 86400e3), activity: ago(600e3), comments: [comment('Ana', ago(7200e3)), comment('Caio', ago(3600e3)), comment('Bia', ago(600e3))] }),
  post('quiet', { channelId: 'c2', created: ago(3 * 86400e3), activity: ago(3 * 86400e3) }),
  post('pin', { pinned: true, created: ago(9 * 86400e3), activity: ago(9 * 86400e3) })];
const forum = extra => makeView({ posts: forumPosts(), group: { discussionLayout: 'forum' }, ...extra });

test('Forum lists topics by last activity with pinned on top and a "novo" mark', () => {
  assert.deepEqual(forumTopics(forumPosts(), NOW).map(row => row.post.id), ['pin', 'old', 'quiet']);
  const old = forumTopics(forumPosts(), NOW)[1];
  assert.deepEqual([old.replies, old.last.name, old.fresh], [3, 'Bia', true]);
  assert.equal(forumTopics(forumPosts(), NOW)[2].last, null);
  const html = communityPage(forum(), { ...ui, tab: 'discussion' }, NOW);
  assert.match(html, /class="cp-forum"/);
  assert.deepEqual([...html.matchAll(/data-cm-public="topic" data-value="([a-z]+)"/g)].map(match => match[1]), ['pin', 'old', 'quiet']);
  assert.equal((html.match(/class="cp-cm-new"/g) || []).length, 1);
  assert.match(html, /data-cm-public="new-topic"/);
  assert.doesNotMatch(html, /data-cm-public-form="post"/, 'the composer stays closed until "Novo tópico"');
  assert.match(communityPage(forum(), { ...ui, tab: 'discussion', composing: true }), /data-cm-public-form="post"/);
});

test('Forum keeps the channel filter', () => {
  const html = communityPage(forum(), { ...ui, tab: 'discussion', channel: 'c2' });
  assert.deepEqual([...html.matchAll(/data-cm-public="topic" data-value="([a-z]+)"/g)].map(match => match[1]), ['quiet']);
});

test('Topic page shows the post, every reply and the reply form; a missing topic falls back to the list', () => {
  const html = communityPage(forum(), { ...ui, tab: 'discussion', topic: 'old' });
  assert.equal((html.match(/class="cp-comment-bubble"/g) || []).length, 3);
  assert.match(html, /data-cm-public-form="comment" data-post="old"/);
  assert.match(html, /data-cm-public="topic-back"/);
  assert.doesNotMatch(html, /class="cp-forum"/);
  assert.match(communityPage(forum(), { ...ui, tab: 'discussion', topic: 'sumiu' }), /class="cp-forum"/);
});

test('Feed layout is unchanged when the group uses the feed', () => {
  const html = communityPage(makeView({ posts: forumPosts(), group: { discussionLayout: 'feed' } }), { ...ui, tab: 'discussion' });
  assert.doesNotMatch(html, /class="cp-forum"/);
  assert.match(html, /data-cm-public="feed"/);
  assert.match(html, /data-cm-public-form="post"/);
});

test('A shared post link opens its topic only in a forum', () => {
  assert.equal(topicFromHash('#post-abc', { discussionLayout: 'forum' }), 'abc');
  assert.equal(topicFromHash('#post-abc', { discussionLayout: 'feed' }), '');
  assert.equal(topicFromHash('#cursos', { discussionLayout: 'forum' }), '');
  assert.equal(topicFromHash('#post-a%20b', { discussionLayout: 'forum' }), 'a b');
});

const nostalgic = extra => {
  const view = makeView({ group: { style: 'nostalgic', pattern: 'dots', discussionLayout: 'forum', category: 'Música', createdAt: ago(400 * 86400e3), createdBy: 'Agência Demo',
    related: [{ id: 'g2', name: 'Tráfego Pago' }], testimonialCount: 1 }, ...extra });
  view.membership.joinedAt = ago(90 * 86400e3);
  view.luck = 'Quem planta, colhe.'; view.moderators = ['Bia'];
  view.testimonials = { approved: [{ id: 't1', name: 'Ana Souza', photo: '', body: 'Amo esta turma', created: ago(3600e3), mine: false }], mine: null, pending: [], count: 1 };
  return view;
};

test('A group saved before renders as today', () => {
  const html = communityPage(makeView({ tabs: withTestimonialsTab(defaultTabs().filter(tab => tab.key !== 'testimonials')) }), ui);
  assert.match(html, /data-style="modern"/);
  assert.doesNotMatch(html, /data-value="testimonials"/);
  assert.doesNotMatch(html, /data-widget="(related|testimonials)"/);
  assert.doesNotMatch(html, /cp-cm-band|cp-cm-ficha|cp-cm-luck|cp-cm-count/);
});

test('Nostalgic page: band, ficha, counters, luck, member grid, related and testimonials', () => {
  const html = communityPage(nostalgic(), ui, NOW);
  for (const bit of ['data-pattern="dots"', 'cp-cm-band', 'cp-cm-ficha', 'Música', 'Agência Demo', 'Moderação', 'Quem planta, colhe.', 'data-community="g2"', 'Tráfego Pago',
    'data-widget="testimonials"', 'Amo esta turma', 'Membro desde', 'cp-cm-grid']) assert.ok(html.includes(bit), bit);
  assert.match(html, /cp-cm-count">3</, 'members counter');
  assert.doesNotMatch(html, /Convidar amigos|data-cm-public="invite"/, 'no invite-friends button: there is no such feature');
  assert.match(html, /<h1 tabindex="-1">Clube<\/h1>/);
});

test('Nostalgic header carries the numbers row; the side boxes put the count beside the title', () => {
  const html = communityPage(nostalgic(), ui, NOW);
  assert.match(html, /<ul class="cp-cm-numbers">[\s\S]*<small>Membros<\/small><b>[\s\S]*?3<\/b>[\s\S]*<small>Depoimentos<\/small><b>[\s\S]*?1<\/b>/);
  assert.match(html, /<div class="cp-cm-profile-top">\s*<h1 tabindex="-1">Clube<\/h1>/);
  assert.match(html, /<h2>Membros <span class="cp-cm-n">\(3\)<\/span><\/h2>/);
  assert.match(html, /<h2>Comunidades relacionadas <span class="cp-cm-n">\(1\)<\/span><\/h2>/);
  assert.doesNotMatch(communityPage(makeView(), ui, NOW), /cp-cm-numbers|cp-cm-n"/, 'the Moderno page has neither');
});

test('Related communities show their photo in the square, and the initial when there is none', () => {
  const view = nostalgic();
  view.group.related = [{ id: 'g2', name: 'Tráfego Pago', cover: 'data:image/png;base64,iVBORw0KGgo=' }, { id: 'g3', name: 'Vendas', cover: '' }];
  const html = relatedBlock(view);
  assert.match(html, /data-community="g2">\s*<img class="cp-cm-tile" src="data:image\/png;base64,iVBORw0KGgo=" alt="">/);
  assert.match(html, /data-community="g3">\s*<span class="cp-cm-tile"[^>]*>V<\/span>/);
});

test('Luck shows only on the discussion list', () => {
  assert.doesNotMatch(communityPage(nostalgic(), { ...ui, tab: 'events' }, NOW), /cp-cm-luck/);
  const quiet = nostalgic(); quiet.luck = '';
  assert.doesNotMatch(communityPage(quiet, ui, NOW), /cp-cm-luck/);
  assert.match(communityPage(makeView({ group: { discussionLayout: 'feed' } }), ui), /data-cm-public="feed"/);
});

test('Ficha drops the items without data; the about tab shows it in both styles', () => {
  const view = makeView({ group: { style: 'nostalgic', createdBy: 'Agência Demo' } });
  view.moderators = [];
  const html = communityPage(view, ui);
  for (const gone of ['Categoria', 'Criada em', 'Moderação']) assert.ok(!html.includes(gone), gone);
  assert.match(html, /Criada por/);
  const about = communityPage(makeView({ group: { category: 'Música', createdBy: 'Agência Demo' } }), { ...ui, tab: 'about' });
  assert.match(about, /cp-cm-ficha/);
  assert.match(about, /Música/);
});

test('Visitor page shows up to 3 testimonials with first name and no photo', () => {
  const community = { id: 'g1', name: 'Clube', description: '', cover: '', visibility: 'public', access: 'free', trialDays: 0, theme: null, memberCount: 3, postCount: 3,
    style: 'nostalgic', pattern: 'dots', category: '', testimonials: [{ name: 'Ana', body: 'Bom' }, { name: 'Bia', body: 'Ótimo' }] };
  const html = visitorPage({ community, emailReady: true }, {});
  assert.match(html, /data-style="nostalgic"/);
  assert.match(html, /Ana/); assert.match(html, /Ótimo/);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(visitorPage({ community: { ...community, testimonials: [] }, emailReady: true }, {}), /cp-cm-quotes/);
});

test('Testimonials tab: form for the member, pending list only for moderators', () => {
  const member = nostalgic();
  member.testimonials.mine = { body: 'Meu texto', status: 'pending' };
  const html = communityPage(member, { ...ui, tab: 'testimonials' }, NOW);
  assert.match(html, /data-cm-public-form="testimonial"/);
  assert.match(html, /maxlength="600"/);
  assert.match(html, />Meu texto</);
  assert.match(html, /em análise/);
  assert.match(html, /primeiro nome/);
  assert.match(html, /data-cm-public="testimonial-delete"/);
  assert.doesNotMatch(html, /data-cm-public="testimonial-review"/);
  const moderator = nostalgic({ membership: { status: 'active', role: 'moderator', onboardingDone: [] } });
  moderator.testimonials.pending = [{ id: 't9', name: 'Caio', body: 'Espera', created: ago(60e3) }];
  const queue = communityPage(moderator, { ...ui, tab: 'testimonials' }, NOW);
  assert.match(queue, /data-cm-public="testimonial-review" data-id="t9" data-value="approve"/);
  assert.match(queue, /data-cm-public="testimonial-review" data-id="t9" data-value="reject"/);
});

test('Names link to the profile only when profiles are on', () => {
  const view = makeView({ posts: [post('p1', { author: { ...author('Ana'), memberId: 'm-ana' }, comments: [{ id: 'c1', body: 'Oi', created: ago(60e3), held: '', reports: 0, reported: false,
    author: { ...author('Bia'), memberId: 'm-bia' }, likes: 0, liked: false, mine: false, canDelete: false }] })] });
  view.members = view.members.map(row => ({ ...row, memberId: `m-${row.name.toLowerCase()}` }));
  ui.openComments = new Set(['p1']);
  const on = communityPage({ ...view, profiles: true }, ui, NOW);
  for (const id of ['m-ana', 'm-bia']) assert.match(on, new RegExp(`href="#perfil=${id}"`));
  assert.match(on, /href="#perfil=eu"/, 'Meu perfil');
  assert.match(on, /class="cp-switcher"/);
  const off = communityPage({ ...view, profiles: false }, ui, NOW);
  assert.doesNotMatch(off, /#perfil=|cp-switcher/);
  delete ui.openComments;
});

test('Nostalgic band carries the name and the member links, never the side tabs again', () => {
  const html = communityPage(nostalgic(), ui, NOW);
  const band = html.match(/<header class="cp-cm-band">[\s\S]*?<\/header>/)[0];
  assert.match(band, /<strong>Clube<\/strong>/);
  assert.doesNotMatch(band, /data-cm-public="tab"|Atalhos da comunidade/, 'the tabs live only in the side');
  assert.match(html, /<nav class="cp-cm-nav" aria-label="Seções da comunidade">/);
});

test('Nostalgic band takes the place of the portal top: it carries Sair, and the CSS hides the top on a page with a band or on the visitor page', () => {
  const band = communityPage(nostalgic(), ui, NOW).match(/<header class="cp-cm-band">[\s\S]*?<\/header>/)[0];
  assert.match(band, /<button type="button" class="cp-public-link cp-cm-out" data-portal-public="logout">Sair<\/button>/);
  assert.doesNotMatch(communityPage(makeView(), ui, NOW), /data-portal-public="logout"/, 'the modern page keeps the portal top with its own Sair');
  // The visitor page has no Sair to lose: the top only repeated the sub-account's name above the community. A page
  // opened from a Nostálgico community (profile, course) keeps it away too, so "Meu perfil" in the band never brings
  // it back; those pages lead back with Voltar.
  assert.match(readFileSync(new URL('../ui/portal-community.css', import.meta.url), 'utf8'),
    /\.cp-public-shell:has\(\.cp-cm-band,\.cp-cm-visit,\.cp-cm-solo\[data-style="nostalgic"\]\)>\.cp-public-header\{display:none\}/);
});

test('A page opened from a community (profile, course) keeps its style and pattern', () => {
  const html = soloPage({ style: 'nostalgic', pattern: 'dots' }, '<p>Aula</p>', 'learn');
  assert.equal(html, '<div class="cp-cm cp-cm-solo cp-cm-learn" data-style="nostalgic" data-pattern="dots"><p>Aula</p></div>');
  assert.match(soloPage({ pattern: 'nope' }, ''), /^<div class="cp-cm cp-cm-solo" data-style="modern" data-pattern="none">/);
});

test('"Recados" waits beside "Meu perfil" for its number, in the side and in the band', () => {
  const view = { ...makeView(), profiles: true };
  assert.match(communityPage(view, ui, NOW), /Meu perfil<\/a><span class="cp-recados-slot" data-recados-slot><\/span>/, 'the community never waits on the wall');
  const counted = communityPage(view, { ...ui, recados: { memberId: 'm1', unread: 3 } }, NOW);
  assert.match(counted, /Meu perfil<\/a><span class="cp-recados-slot" data-recados-slot><a href="#perfil=m1" class="cp-public-link" data-recados>[\s\S]*?Recados <span class="cp-count" aria-label="3 não lidos">3<\/span>/);
  const band = communityPage({ ...nostalgic(), profiles: true }, { ...ui, recados: { memberId: 'm1', unread: 0 } }, NOW).match(/<header class="cp-cm-band">[\s\S]*?<\/header>/)[0];
  assert.match(band, /data-recados>[\s\S]*?Recados<\/a>/);
  assert.doesNotMatch(band, /cp-count/);
  assert.doesNotMatch(communityPage({ ...view, profiles: false }, { ...ui, recados: { memberId: 'm1', unread: 3 } }, NOW), /data-recados/);
});
