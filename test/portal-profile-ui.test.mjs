import test from 'node:test';
import assert from 'node:assert/strict';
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

test('Profile page in a Nostálgico community: photo column, the "social" table and the communities in a grid; still no e-mail', () => {
  const html = profilePage({ ...ana, email: 'ana@exemplo.test' }, { nostalgic: true });
  assert.match(html, /class="cp-profile-cols"/);
  assert.match(html, /<dl class="cp-cm-ficha cp-profile-social">/);
  for (const [term, value] of [['Cidade', 'Recife'], ['O que faz', 'Nutricionista'], ['Interesses', 'Corrida'], ['Membro desde', '[^<]*2026']]) assert.match(html, new RegExp(`<dt>${term}</dt><dd>${value}`), term);
  assert.match(html, /<dt>Link<\/dt><dd><a [^>]*href="https:\/\/ana\.test"[^>]*rel="noopener nofollow ugc"/);
  assert.match(html, /<h2>Comunidades \(2\)<\/h2>/);
  assert.equal(html.match(/em comum/g).length, 1);
  assert.doesNotMatch(html, /ana@exemplo/);
  for (const bit of ['profile-back', 'Ana Souza', 'Corredora']) assert.ok(html.includes(bit), bit);
  assert.match(profilePage({ ...ana, mine: true }, { nostalgic: true }), /href="#perfil=eu"[^>]*>[^<]*Editar perfil/);
  assert.doesNotMatch(profilePage({ ...ana, city: '', link: '', interests: [], occupation: '' }, { nostalgic: true }), /<dt>(Cidade|Link|Interesses|O que faz)<\/dt>/);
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
