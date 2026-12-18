import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRedeDb, redeDbFromEnv } from '../rede/db.mjs';
import { createTestRedeDb, founderCode } from './helpers/rede-db.mjs';

const authA = '5c34d555-7b3b-4d8c-8fe5-04875179bd90', authB = '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11', authC = '7f1e2c40-1111-4222-8333-944445555666';
const ana = { handle: 'ana.souza', name: 'Ana Souza', birth_date: '1990-05-20', terms_version: '2026-12' };
const bia = { ...ana, handle: 'bia', name: 'Bia Reis' };
const fixture = { projectUrl: 'https://rede.supabase.co', publishableKey: 'sb_publishable_teste', storageKey: 'b'.repeat(64) };

async function setup(t) {
  const db = await createTestRedeDb();
  t.after(() => db.close());
  const create = async (p_auth, p, p_code, p_open = true) =>
    db.rpc('go_rede_person_create', { p_auth, p, p_code: p_code ?? await founderCode(db), p_open });
  const invitesOf = person => db.rpc('go_rede_invites_of', { p_person: person.id });
  const view = (viewer, handle) => db.rpc('go_rede_person_view', { p_viewer: viewer?.id ?? null, p_handle: handle });
  return { db, create, invitesOf, view };
}

test('rede: sem convite ninguém entra, e o reservado vale só para o login certo', async t => {
  const { db, create } = await setup(t);
  await assert.rejects(create(authA, ana, ''), { code: 'invite_required' });
  await assert.rejects(create(authA, ana, '2222222222'), { code: 'invite_invalid' });
  await db.sql("insert into public.go_rede_invites (code, reserved_for) values ('3333333333', $1)", [authB]);
  await assert.rejects(create(authA, ana, '3333333333'), { code: 'invite_invalid' });
  assert.equal((await create(authB, bia, '', false)).founder, true);
});

test('rede: o mesmo convite em dois cadastros simultâneos serve a um só', async t => {
  const { db, create } = await setup(t);
  const code = await founderCode(db);
  const results = await Promise.allSettled([create(authA, ana, code), create(authB, bia, code)]);
  assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal(results.find(row => row.status === 'rejected').reason.code, 'invite_used');
  assert.equal((await db.sql('select 1 from public.go_rede_people')).length, 1);
});

test('rede: cada pessoa recebe 5 convites, e quem entra mostra quem convidou', async t => {
  const { db, create, invitesOf, view } = await setup(t);
  const host = await create(authA, ana), mine = await invitesOf(host);
  assert.equal(mine.length, 5);
  assert.equal(new Set(mine.map(row => row.code)).size, 5);
  await assert.rejects(create(authB, bia, mine[0].code, false), { code: 'invite_invalid' });
  assert.equal(await db.rpc('go_rede_invite_view', { p_code: mine[0].code, p_open: false }), null);
  assert.deepEqual(await db.rpc('go_rede_invite_view', { p_code: mine[0].code, p_open: true }), { name: 'Ana Souza', photo: '', founder: false });
  const guest = await create(authB, bia, mine[0].code);
  assert.equal(guest.founder, false);
  assert.deepEqual((await view(host, 'bia')).invitedBy, { name: 'Ana Souza', handle: 'ana.souza' });
  const used = (await invitesOf(host)).find(row => row.used_at);
  assert.deepEqual([used.code, used.guest], [mine[0].code, { name: 'Bia Reis', handle: 'bia', photo: '' }]);
  assert.equal(await db.rpc('go_rede_invite_view', { p_code: mine[0].code, p_open: true }), null);
});

test('rede: nome de usuário em uso não gasta o convite', async t => {
  const { db, create } = await setup(t);
  await create(authA, ana);
  const code = await founderCode(db);
  await assert.rejects(create(authB, { ...bia, handle: 'ana.souza' }, code), { code: 'handle_taken' });
  assert.equal((await create(authB, bia, code)).handle, 'bia');
});

test('rede: convite de quem foi suspenso ou apagou a conta não vale', async t => {
  const { db, create, invitesOf, view } = await setup(t);
  const host = await create(authA, ana), [first, second] = await invitesOf(host);
  await create(authB, bia, first.code);
  await db.sql("update public.go_rede_people set status = 'suspended' where id = $1", [host.id]);
  assert.equal(await db.rpc('go_rede_invite_view', { p_code: second.code, p_open: true }), null);
  await assert.rejects(create(authC, { ...ana, handle: 'caio' }, second.code), { code: 'invite_invalid' });
  assert.deepEqual((await view(null, 'bia')).invitedBy, { name: 'Ana Souza', handle: '' });
  await db.sql("update public.go_rede_people set status = 'active' where id = $1", [host.id]);
  await db.rpc('go_rede_person_delete', { p_id: host.id });
  await assert.rejects(create(authC, { ...ana, handle: 'caio' }, second.code), { code: 'invite_invalid' });
  assert.deepEqual((await view(null, 'bia')).invitedBy, { name: '', handle: '' });
});

test('rede: quem entrou pelo lote inicial é da fundação, sem quem convidou', async t => {
  const { create, view } = await setup(t);
  await create(authA, ana);
  const profile = await view(null, 'ana.souza');
  assert.deepEqual([profile.founder, profile.invitedBy], [true, null]);
});

test('rede: sem a chave do servidor nenhuma tabela responde', async t => {
  const { db, create } = await setup(t);
  await create(authA, ana);
  assert.equal(await db.withoutKey.rpc('go_rede_person_by_auth', { p_auth: authA }), null);
  await assert.rejects(db.withoutKey.rpc('go_rede_person_create', { p_auth: authB, p: bia, p_code: await founderCode(db), p_open: true }));
  assert.equal((await db.sql('select 1 from public.go_rede_people')).length, 1);
  const open = await db.sql("select relname from pg_class where relname like 'go_rede_%' and relkind = 'r' and not relrowsecurity");
  assert.deepEqual(open, []);
});

test('rede: nome de usuário repetido é recusado, mesmo em pedidos simultâneos', async t => {
  const { create } = await setup(t);
  const results = await Promise.allSettled([create(authA, ana), create(authB, ana)]);
  assert.deepEqual(results.map(row => row.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(results.find(row => row.status === 'rejected').reason.code, 'handle_taken');
});

test('rede: o perfil visto por outra pessoa não traz e-mail, login, ano nem id', async t => {
  const { db, create, view } = await setup(t);
  const owner = await create(authA, ana), other = await create(authB, bia);
  await db.rpc('go_rede_person_update', { p_id: owner.id, p: {
    about: { social: { sobre: 'Oi' }, profissional: { ocupacao: 'Redatora' }, pessoal: { gosto: 'Café' } }, privacy: { profissional: 'network' },
  } });
  const seen = await view(other, 'ana.souza');
  assert.deepEqual(Object.keys(seen).sort(), ['about', 'birthday', 'city', 'founder', 'handle', 'headline', 'invitedBy', 'mine', 'name', 'photo', 'since']);
  assert.equal(seen.birthday, '');
  assert.deepEqual(seen.about, { social: { sobre: 'Oi' }, profissional: { ocupacao: 'Redatora' } });
  assert.doesNotMatch(JSON.stringify(seen), new RegExp([owner.id, authA, '1990'].join('|')));
  const own = await view(owner, 'ana.souza');
  assert.deepEqual([own.mine, own.birthday, own.about.pessoal, own.privacy], [true, '20/05', { gosto: 'Café' }, { profissional: 'network' }]);
  await db.rpc('go_rede_person_update', { p_id: owner.id, p: { privacy: { birthday: 'network' } } });
  assert.equal((await view(other, 'ana.souza')).birthday, '20/05');
});

test('rede: atualizar muda só o que veio e recusa nome de usuário em uso', async t => {
  const { db, create } = await setup(t);
  const owner = await create(authA, ana);
  await create(authB, bia);
  const saved = await db.rpc('go_rede_person_update', { p_id: owner.id, p: { headline: 'Olá', photo: 'rede/fotos/x.jpg' } });
  assert.deepEqual([saved.name, saved.headline, saved.photo, saved.terms_version], ['Ana Souza', 'Olá', 'rede/fotos/x.jpg', '2026-12']);
  await assert.rejects(db.rpc('go_rede_person_update', { p_id: owner.id, p: { handle: 'bia' } }), { code: 'handle_taken' });
  await assert.rejects(db.rpc('go_rede_person_update', { p_id: authC, p: {} }), { code: 'not_found' });
});

test('rede: conta suspensa que se apaga continua suspensa para o mesmo login', async t => {
  const { db, create } = await setup(t);
  const person = await create(authA, ana), code = await founderCode(db);
  await db.sql("update public.go_rede_people set status = 'suspended' where auth_user_id = $1", [authA]);
  await db.rpc('go_rede_person_delete', { p_id: person.id });
  await assert.rejects(create(authA, ana, code), { code: 'already_registered' });
  const kept = await db.rpc('go_rede_person_by_auth', { p_auth: authA });
  assert.deepEqual([kept.status, kept.name, kept.birth_date], ['suspended', 'Conta apagada', null]);
  assert.equal((await create(authB, bia, code)).handle, 'bia');
});

test('rede: conta ativa apagada perde os dados e libera o login e o nome de usuário', async t => {
  const { db, create, view } = await setup(t);
  const person = await create(authA, ana);
  await db.rpc('go_rede_person_update', { p_id: person.id, p: { photo: 'rede/fotos/x.jpg', city: 'Recife', about: { social: { sobre: 'Oi' } } } });
  assert.deepEqual(await db.rpc('go_rede_person_delete', { p_id: person.id }), { photo: 'rede/fotos/x.jpg' });
  const [row] = await db.sql('select name, birth_date, auth_user_id, status, photo, headline, city, about, privacy from public.go_rede_people where id = $1', [person.id]);
  assert.deepEqual(row, { name: 'Conta apagada', birth_date: null, auth_user_id: null, status: 'deleted', photo: '', headline: '', city: '', about: {}, privacy: {} });
  assert.equal(await view(null, 'ana.souza'), null);
  await assert.rejects(db.rpc('go_rede_person_delete', { p_id: person.id }), { code: 'not_found' });
  assert.equal((await create(authA, ana)).handle, 'ana.souza');
});

test('rede: acessos do mesmo IP na mesma hora viram uma linha; a limpeza apaga só o que passou de 6 meses', async t => {
  const { db, create } = await setup(t);
  const person = await create(authA, ana);
  await db.rpc('go_rede_access_note', { p_person: person.id, p_ip: '203.0.113.7' });
  assert.equal(await db.rpc('go_rede_access_note', { p_person: person.id, p_ip: '203.0.113.7' }), null);
  assert.equal((await db.sql('select 1 from public.go_rede_access_log')).length, 1);
  await db.sql("insert into public.go_rede_access_log (person_id, ip, slot, last_at) values ($1, '203.0.113.8', now() - interval '7 months', now() - interval '7 months')", [person.id]);
  assert.equal(await db.rpc('go_rede_access_purge', {}), 1);
  assert.equal((await db.sql('select 1 from public.go_rede_access_log')).length, 1);
});

test('rede: função ausente vira rede_unavailable e P0001 vira o código da exceção', async () => {
  const answer = (status, body) => createRedeDb({ ...fixture, request: async () => Response.json(body, { status }) }).rpc('x', {});
  await assert.rejects(answer(404, { code: 'PGRST202' }), { code: 'rede_unavailable', status: 503 });
  await assert.rejects(answer(400, { code: 'P0001', message: 'handle_taken' }), { code: 'handle_taken', status: 409 });
  const down = createRedeDb({ ...fixture, request: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(down.rpc('x', {}), { code: 'rede_unavailable', status: 503 });
});

test('rede: a chamada leva a chave do servidor, e função sem retorno devolve null', async t => {
  const seen = [];
  const db = createRedeDb({ ...fixture, request: async (url, options) => { seen.push({ url: String(url), ...options }); return new Response(null, { status: 204 }); } });
  assert.equal(await db.rpc('go_rede_access_note', { p_ip: '203.0.113.7' }), null);
  assert.equal(seen[0].url, 'https://rede.supabase.co/rest/v1/rpc/go_rede_access_note');
  assert.equal(seen[0].headers['X-Go-Storage-Key'], 'b'.repeat(64));
  assert.equal(seen[0].body, '{"p_ip":"203.0.113.7"}');
  // Sem configuração a rede fica em manutenção, e o servidor não cai.
  t.mock.method(console, 'error', () => {});
  await assert.rejects(redeDbFromEnv({}).rpc('go_rede_code'), { code: 'rede_unavailable', status: 503 });
  assert.throws(() => createRedeDb({ ...fixture, projectUrl: 'http://rede.supabase.co' }));
});
