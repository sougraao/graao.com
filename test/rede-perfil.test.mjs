import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderProfile, renderProfileForm } from '../rede-social/app/perfil.js';
import { ana, bia, redeApp } from './helpers/rede-app.mjs';

const profile = { mine: false, handle: 'ana.souza', name: 'Ana Souza', photo: '', headline: '', city: '', since: '2026-12-11', birthday: '', about: {}, founder: true, invitedBy: null };
const photoOf = size => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size)]).toString('base64')}`, jpeg = photoOf(64);
const bucket = () => {
  const files = new Map();
  return { files, put: async (key, bytes, type) => { files.set(key, type); }, remove: async key => { files.delete(key); }, downloadUrl: key => 'https://arquivos.example/' + key };
};
const full = { name: 'Ana Souza', headline: 'Menos jargão, mais conversa.', city: 'Recife', about: {
  social: { sobre: 'Escrevo.\nE leio.', relacionamento: 'casado', interesses: ['cafés', 'tipografia'] },
  profissional: { ocupacao: 'Redatora', empresa: 'Por conta própria' }, pessoal: { gosto: 'Samba antigo' } },
privacy: { profissional: 'network', pessoal: 'me', birthday: 'me' } };

test('perfil: abre para quem entrou e pede login para os outros', async t => {
  const { get, join } = await redeApp(t), { cookie } = await join(ana, 'ana.souza');
  const page = await get('/perfil/Ana.Souza', cookie);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('x-robots-tag'), 'noindex');
  assert.match(await page.text(), /<h1>Ana Souza<\/h1>/);
  const closed = await get('/perfil/ana.souza');
  assert.deepEqual([closed.status, closed.headers.get('location')], [303, '/rede-social']);
});

test('perfil: inexistente, apagado ou suspenso responde igual', async t => {
  const { db, get, join } = await redeApp(t), { cookie } = await join(ana, 'ana.souza'), other = await join(bia, 'bia');
  const pages = [await get('/perfil/ninguem', cookie), await get('/perfil/%3Cb%3E', cookie)];
  await db.sql("update public.go_rede_people set status = 'suspended' where handle = 'bia'");
  pages.push(await get('/perfil/bia', cookie));
  await db.rpc('go_rede_person_delete', { p_id: other.person.id });
  pages.push(await get('/perfil/bia', cookie));
  const bodies = new Set();
  for (const page of pages) { assert.equal(page.status, 404); bodies.add(await page.text()); }
  assert.equal(bodies.size, 1);
  assert.match([...bodies][0], /Perfil não encontrado\./);
});

test('perfil: mostra quem convidou, sem link quando a conta não existe mais', () => {
  assert.match(renderProfile({ ...profile, founder: false, invitedBy: { name: 'Rafa <i>', handle: 'rafa' } }), /Entrou a convite de <a href="\/perfil\/rafa">Rafa &lt;i&gt;<\/a>/);
  const deleted = renderProfile({ ...profile, founder: false, invitedBy: { name: '', handle: '' } });
  assert.match(deleted, /Entrou a convite de uma conta apagada/);
  assert.doesNotMatch(deleted, /href="\/perfil\/"/);
  assert.match(renderProfile({ ...profile, founder: false, invitedBy: { name: 'Caio', handle: '' } }), /Entrou a convite de Caio/);
  assert.match(renderProfile(profile), /Desde a fundação do graao/);
});

test('perfil: salvar muda o perfil, e a aba fechada só volta para o dono', async t => {
  const { get, post, join } = await redeApp(t), mine = await join(ana, 'ana.souza'), hers = await join(bia, 'bia');
  const saved = await post('/api/rede/perfil', full, mine.cookie);
  assert.deepEqual([saved.status, await saved.json()], [200, { url: '/perfil/ana.souza' }]);
  const own = await (await get('/perfil/ana.souza', mine.cookie)).text(), seen = await (await get('/perfil/ana.souza', hers.cookie)).text();
  for (const text of ['Menos jargão, mais conversa.', 'Recife', 'cafés, tipografia', 'Redatora']) assert.ok(own.includes(text) && seen.includes(text), text);
  assert.ok(own.includes('Samba antigo') && own.includes('20/05'));
  for (const secret of ['Samba antigo', '20/05', '1990', 'Editar perfil', mine.person.id]) assert.ok(!seen.includes(secret), secret);
  assert.ok(!own.includes('1990'), 'o ano não aparece nem para o dono');
});

test('perfil: editar abre o formulário só no próprio perfil', async t => {
  const { get, join } = await redeApp(t), mine = await join(ana, 'ana.souza');
  await join(bia, 'bia');
  assert.match(await (await get('/perfil/ana.souza?editar=1', mine.cookie)).text(), /data-profile-form/);
  assert.doesNotMatch(await (await get('/perfil/bia?editar=1', mine.cookie)).text(), /data-profile-form/);
});

test('perfil: o que a pessoa escreve nunca vira HTML', () => {
  const evil = '<img src=x onerror=alert(1)>"';
  const view = { ...profile, name: evil, headline: evil, city: evil, birthday: '01/02', about: {
    social: { sobre: evil, relacionamento: 'casado', interesses: [evil] }, profissional: { ocupacao: evil, empresa: evil, formacao: evil }, pessoal: { gosto: evil, nao_gosto: evil } } };
  for (const html of [renderProfile(view), renderProfileForm({ ...view, mine: true, privacy: {} }, { photoUpload: true })]) {
    assert.ok(!html.includes('<img src=x'));
    assert.ok(!html.includes('alert(1)>"'));
  }
});

test('perfil: o dono com perfil vazio recebe o convite para preencher', () => {
  assert.match(renderProfile({ ...profile, mine: true }), /Conte quem você é/);
  assert.doesNotMatch(renderProfile(profile), /Conte quem você é/);
});

test('foto: é conferida pelos bytes e não pelo que o navegador diz', async t => {
  const r2 = bucket(), { post, join } = await redeApp(t, { r2 }), { cookie } = await join(ana, 'ana.souza');
  const svg = `data:image/png;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`;
  const refused = await post('/api/rede/foto', { data: svg }, cookie);
  assert.deepEqual([refused.status, (await refused.json()).error], [400, 'Envie uma foto JPEG, PNG ou WebP.']);
  const big = await post('/api/rede/foto', { data: photoOf(301 * 1024) }, cookie);
  assert.deepEqual([big.status, (await big.json()).error], [400, 'A foto passa de 300 KB.']);
  assert.equal(r2.files.size, 0);
});

test('foto: trocar e tirar apaga a anterior, e o endereço não mostra a chave do banco', async t => {
  const r2 = bucket(), { get, post, join } = await redeApp(t, { r2 }), { cookie } = await join(ana, 'ana.souza');
  const first = await (await post('/api/rede/foto', { data: jpeg }, cookie)).json();
  assert.match(first.photo, /^\/rede-social\/foto\/[\w-]{22}\.jpg$/);
  assert.equal((await get(first.photo)).headers.get('location'), `https://arquivos.example/rede/fotos/${first.photo.split('/').pop()}`);
  const second = await (await post('/api/rede/foto', { data: jpeg }, cookie)).json();
  assert.notEqual(second.photo, first.photo);
  assert.deepEqual([...r2.files.keys()], ['rede/fotos/' + second.photo.split('/').pop()]);
  assert.match(await (await get('/perfil/ana.souza', cookie)).text(), new RegExp(`src="${second.photo}"`));
  assert.deepEqual(await (await post('/api/rede/foto', { data: '' }, cookie)).json(), { photo: '' });
  assert.equal(r2.files.size, 0);
});

test('foto: sem armazenamento a tela não oferece a troca', async t => {
  const { get, post, join } = await redeApp(t), { cookie } = await join(ana, 'ana.souza');
  assert.doesNotMatch(await (await get('/perfil/ana.souza?editar=1', cookie)).text(), /type="file"/);
  assert.equal((await post('/api/rede/foto', { data: jpeg }, cookie)).status, 409);
});
