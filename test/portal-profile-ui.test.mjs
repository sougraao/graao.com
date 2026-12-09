import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { myProfileForm, personLink, profilePage, profileUi, switcher } from '../ui/portal-profile.js';

const ana = { memberId: 'm1', mine: false, name: 'Ana Souza', photo: '', headline: 'Corredora', city: 'Recife', occupation: 'Nutricionista',
  interests: ['Corrida'], link: 'https://ana.test', memberSince: '2026-03-01T00:00:00Z', groups: [{ id: 'g1', name: 'Clube', common: true }, { id: 'g2', name: 'Outro', common: false }] };

test('Profile page shows the account fields, common badge and back button; no e-mail', () => {
  const html = profilePage(ana);
  for (const bit of ['Ana Souza', 'Corredora', 'Recife', 'Nutricionista', 'Corrida', 'em comum', 'profile-back', 'noopener', 'Membro desde', 'Clube', 'Outro']) assert.ok(html.includes(bit), bit);
  assert.equal(html.match(/em comum/g).length, 1);
  assert.doesNotMatch(html, /Editar perfil/);
  assert.match(profilePage({ ...ana, mine: true }), /href="#perfil=eu"[^>]*>[^<]*Editar perfil/);
  assert.match(profilePage({ ...ana, photo: '/fotos-perfil/abcdefghijklmnopqrstuv.jpg' }), /<img src="\/fotos-perfil\/abcdefghijklmnopqrstuv\.jpg"/);
  assert.doesNotMatch(profilePage({ ...ana, link: '', city: '', interests: [] }), /noopener|cp-profile-interests/);
});

test('Profile page in a Nostálgico community: the photo card, the numbers, the quote, the about list and the communities; still no e-mail', () => {
  const html = profilePage({ ...ana, email: 'ana@exemplo.test' }, { nostalgic: true });
  assert.match(html, /class="cp-profile-cols"/);
  assert.match(html, /<small>Perfil de<\/small><strong>Ana<\/strong>/, 'the first name under "Perfil de"');
  assert.match(html, /<h1 tabindex="-1">Ana Souza<\/h1>/);
  assert.match(html, /<ul class="cp-cm-numbers">[\s\S]*<small>Comunidades<\/small><b>[\s\S]*?2<\/b>[\s\S]*<small>Em comum<\/small><b>[\s\S]*?1<\/b>/);
  assert.match(html, /<blockquote class="cp-profile-quote">Corredora<\/blockquote>/);
  assert.match(html, /<dl class="cp-cm-ficha cp-profile-social">/);
  for (const [term, value] of [['cidade', 'Recife'], ['o que faz', 'Nutricionista']]) assert.match(html, new RegExp(`<dt>${term}</dt><dd>${value}`), term);
  assert.match(html, /<small>Membro desde<\/small><b>[\s\S]*?2026<\/b>/, 'member since among the numbers');
  assert.doesNotMatch(html, /<dt>membro desde<\/dt>/, 'and not repeated in the list');
  assert.match(html, /<dt>interesses<\/dt><dd><span class="cp-tag">Corrida<\/span><\/dd>/);
  assert.match(html, /<dt>link<\/dt><dd><a [^>]*href="https:\/\/ana\.test"[^>]*rel="noopener nofollow ugc"/);
  assert.match(html, /<h2>Comunidades <span class="cp-cm-n">\(2\)<\/span><\/h2>/);
  assert.equal(html.match(/em comum/g).length, 1);
  assert.doesNotMatch(html, /ana@exemplo/);
  assert.ok(html.includes('profile-back'));
  assert.match(profilePage({ ...ana, mine: true }, { nostalgic: true }), /href="#perfil=eu"[^>]*>[^<]*Editar perfil/);
  const bare = profilePage({ ...ana, headline: '', city: '', link: '', interests: [], occupation: '' }, { nostalgic: true });
  assert.doesNotMatch(bare, /<dt>(cidade|link|interesses|o que faz)<\/dt>|cp-profile-quote/);
  assert.doesNotMatch(profilePage(ana), /cp-profile-cols/, 'the Moderno page stays as it is');
});

test('Profile squares show the community photo, and the initial when there is none, in both styles', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const withPhoto = { ...ana, groups: [{ id: 'g1', name: 'Clube', common: true, cover: png }, { id: 'g2', name: 'Outro', common: false, cover: '' }] };
  for (const html of [profilePage(withPhoto, { nostalgic: true }), profilePage(withPhoto)]) {
    assert.equal(html.match(/<img [^>]*src="data:image\/png;base64,iVBORw0KGgo="/g)?.length, 1);
    assert.match(html, />O<\/span>/, 'the initial of the community without a photo');
    assert.doesNotMatch(html, />C<\/span>/, 'no initial over the photo');
  }
});

test('My profile form: the account limits, wall choice, photo only with upload, and the delete warning', () => {
  const html = myProfileForm({ ...ana, mine: true, wallOpen: false, photoUpload: false }, { current: [{ communityId: 'g1', name: 'Clube', status: 'active' }], others: [] });
  for (const bit of ['name="name"', 'maxlength="80"', 'maxlength="120"', 'value="Corrida"', 'name="wallOpen"', 'Receber recados no meu perfil', 'data-portal-public="profile-delete"',
    'Apaga sua conta e seu perfil em todas as comunidades. O que você escreveu nas comunidades continua lá.', 'data-community="g1"']) assert.ok(html.includes(bit), bit);
  assert.doesNotMatch(html, /name="wallOpen" checked/);
  assert.doesNotMatch(html, /Trocar foto/);
  assert.match(myProfileForm({ ...ana, mine: true, wallOpen: true, photoUpload: true }, null), /Trocar foto/);
});

test('Switcher groups other workspaces and marks pending requests', () => {
  const html = switcher({ current: [{ communityId: 'g1', name: 'Clube', status: 'active' }], others: [{ workspaceName: 'Academia', items: [{ workspaceId: 'w2', communityId: 'g9', name: 'Corrida', status: 'requested' }] }] }, true);
  assert.match(html, /<details class="cp-switcher"[^>]* open/);
  assert.match(html, /data-community="g1"/);
  assert.match(html, /data-portal-public="switch"[^>]*data-workspace="w2"/);
  assert.match(html, /Academia/);
  assert.match(html, /aguardando aprovação/);
  const gone = switcher({ current: [], others: [{ workspaceName: 'Academia', items: [{ workspaceId: 'w2', communityId: 'g9', name: 'Corrida', status: 'active', unavailable: true }] }] }, true);
  assert.match(gone, /disabled[^>]*>[\s\S]*indisponível/);
  assert.match(switcher(null, false), /Minhas comunidades/);
  assert.doesNotMatch(switcher(null, false), / open/);
});

test('Person links only when profiles are on and the person has a member id', () => {
  profileUi.on = true;
  assert.equal(personLink({ memberId: 'm1', name: 'Ana' }, '<b>Ana</b>'), '<a href="#perfil=m1" class="cp-person"><b>Ana</b></a>');
  assert.equal(personLink({ name: 'Equipe', staff: true }, 'Equipe'), 'Equipe');
  profileUi.on = false;
  assert.equal(personLink({ memberId: 'm1', name: 'Ana' }, 'Ana'), 'Ana');
});

test('"Apagar meu perfil" asks in a dialog that says what goes away, never a button that arms itself', async () => {
  const source = await readFile(new URL('../ui/portal-page.js', import.meta.url), 'utf8');
  const branch = source.slice(source.indexOf("action === 'profile-delete'"), source.indexOf("action === 'switch'"));
  assert.match(branch, /await ask\('Apagar seu perfil\?', \{ text: '[^']*todas as comunidades[^']*Não dá para desfazer\.', ok: 'Apagar perfil' \}\)/);
  assert.doesNotMatch(branch, /confirmDelete/);
});

test('Nostálgico profile puts scraps and testimonials in the center column and fans in the right one', () => {
  const wall = { ownerId: 'm1', mine: false, open: true, canWrite: true, fan: false, moreScraps: false, pending: [], myTestimonial: null,
    scraps: [{ id: 's1', author: { id: 'm2', name: 'Bia', photo: '' }, body: 'Oi, Ana!', created: '2026-12-09T12:00:00.000Z', held: '', canDelete: false, canReport: true, reported: false, own: false }],
    testimonials: [{ id: 't1', author: { id: 'm3', name: 'Caio', photo: '' }, body: 'Pessoa incrível', created: '2026-12-08T10:00:00.000Z', canDelete: false, canReport: true, reported: false }],
    fans: { count: 1, list: [{ id: 'm2', name: 'Bia', photo: '' }] } };
  const html = profilePage(ana, { nostalgic: true, wall });
  const center = html.match(/<div class="cp-profile-center">([\s\S]*?)<div class="cp-profile-right">/)[1];
  const right = html.slice(html.indexOf('<div class="cp-profile-right">'));
  assert.match(center, /<h2>Recados<\/h2>[\s\S]*Oi, Ana![\s\S]*<h2>Depoimentos<\/h2>[\s\S]*Pessoa incrível/);
  assert.doesNotMatch(center, /<h2>Fãs/);
  assert.match(right, /<h2>Comunidades[\s\S]*<h2>Fãs <span class="cp-cm-n">\(1\)<\/span><\/h2>/);
  assert.match(html, /data-wall-slot="main"/);
  assert.match(html, /data-wall-slot="fans"/);
  // Moderno: the wall closes the profile card; before it loads, a line says so.
  assert.match(profilePage(ana, { wall }), /data-wall-slot="all"[\s\S]*<h2>Recados<\/h2>[\s\S]*<h2>Fãs/);
  assert.match(profilePage(ana), /data-wall-slot="all"><p class="cp-meta">Carregando recados…<\/p>/);
  // "Meu perfil" carries the same count as "Recados", once the page knows it.
  assert.match(myProfileForm({ ...ana, mine: true, wallOpen: true }, null, { unread: 2 }), /href="#perfil=m1" class="cp-public-link" data-recados>[\s\S]*?Recados <span class="cp-count" aria-label="2 não lidos">2<\/span>/);
  assert.doesNotMatch(myProfileForm({ ...ana, mine: true, wallOpen: true }, null), /data-recados>/, 'the place waits for the count');
});
