import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageOn, cleanProfile, cleanRegistration, makePeople, MIN_AGE, suggestHandle, TERMS_VERSION } from '../rede/people.mjs';
import { makeInvites, readCode } from '../rede/invites.mjs';
import { createTestRedeDb, founderCode } from './helpers/rede-db.mjs';

const authA = '5c34d555-7b3b-4d8c-8fe5-04875179bd90', authB = '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11';
const now = new Date('2026-12-11T15:00:00Z');
const valid = { name: 'Ana Souza', handle: 'ana.souza', birthDate: '1990-05-20', acceptTerms: true };
const HANDLE = 'Escolha um nome de usuário de 3 a 30 letras, números, ponto ou sublinhado, começando por letra.';

async function setup(t, { open = true } = {}) {
  const db = await createTestRedeDb();
  t.after(() => db.close());
  const people = makePeople({ db, open, now: () => now });
  return { db, people, invites: makeInvites({ db, open }), code: () => founderCode(db) };
}

test('rede: a idade vira no dia do aniversário em São Paulo', () => {
  const night = new Date('2026-12-12T01:00:00Z'); // 11/12 às 22h em São Paulo
  assert.equal(ageOn('2008-12-11', night), 18);
  assert.equal(ageOn('2008-12-12', night), 17);
  assert.equal(ageOn('2008-02-29', new Date('2026-02-28T15:00:00Z')), 17);
  assert.deepEqual([MIN_AGE, TERMS_VERSION], [18, '2026-12']);
});

test('rede: menor de 18 anos é recusado com o código próprio', () => {
  assert.throws(() => cleanRegistration({ ...valid, birthDate: '2008-12-12' }, now),
    { status: 403, code: 'underage', message: 'A rede social do graao é para maiores de 18 anos.' });
  assert.equal(cleanRegistration({ ...valid, birthDate: '2008-12-11' }, now).birth_date, '2008-12-11');
});

test('rede: datas impossíveis ou com mais de 120 anos são recusadas', () => {
  for (const birthDate of ['1990-02-30', '1890-01-01', '2030-01-01', 'ontem', '', null, 19900520]) {
    assert.throws(() => cleanRegistration({ ...valid, birthDate }, now), { status: 400, message: 'Confira a data de nascimento.' }, String(birthDate));
  }
});

test('rede: nome e aceite são obrigatórios', () => {
  for (const name of ['', '   ', null, {}]) assert.throws(() => cleanRegistration({ ...valid, name }, now), { status: 400, message: 'Escreva o seu nome.' });
  for (const acceptTerms of [false, 'true', 1, undefined]) {
    assert.throws(() => cleanRegistration({ ...valid, acceptTerms }, now), { status: 400, message: 'Aceite os termos para continuar.' });
  }
  assert.equal(cleanRegistration({ ...valid, name: ' Ana   Souza ' }, now).name, 'Ana Souza');
});

test('rede: o nome de usuário é normalizado e o reservado é recusado', () => {
  assert.equal(cleanRegistration({ ...valid, handle: ' Ana.Souza ' }, now).handle, 'ana.souza');
  for (const handle of ['Orkut', 'graao', 'o_r_k_u_t', 'suporte.']) {
    assert.throws(() => cleanRegistration({ ...valid, handle }, now), { status: 400, message: 'Este nome de usuário não está disponível.' });
  }
  for (const handle of ['ab', '9ana', 'ana souza', 'ána', 'a'.repeat(31), '', undefined]) {
    assert.throws(() => cleanRegistration({ ...valid, handle }, now), { status: 400, message: HANDLE });
  }
});

test('rede: a sugestão é sempre um nome de usuário válido e livre de reserva', () => {
  assert.equal(suggestHandle('Ána Lúcia de Souza'), 'ana.lucia.de.souza');
  for (const name of ['李', '9', '', 'A'.repeat(80), 'Graao', 'Jo', null, 'Maria Aparecida Conceição dos Santos']) {
    const handle = suggestHandle(name);
    assert.equal(cleanRegistration({ ...valid, handle }, now).handle, handle, String(name));
  }
});

test('rede: o perfil guarda só o que conhece, dentro dos limites', () => {
  const saved = cleanProfile({
    name: 'Ana', headline: 'x'.repeat(200), city: ' Recife ', handle: 'outro', birth_date: '2000-01-01',
    about: { social: { sobre: 'Oi', relacionamento: 'enrolado', interesses: ['café', ' café ', '', 'y'.repeat(40), ...'abcdefghijkl'], x: 1 }, profissional: { ocupacao: 'Redatora' }, outra: {} },
    privacy: { profissional: 'network', pessoal: 'todos', social: 'me' },
  });
  assert.deepEqual(Object.keys(saved).sort(), ['about', 'city', 'headline', 'name', 'privacy']);
  assert.equal(saved.headline.length, 120);
  assert.equal(saved.city, 'Recife');
  assert.deepEqual(saved.about.profissional, { ocupacao: 'Redatora' });
  assert.deepEqual(Object.keys(saved.about.social).sort(), ['interesses', 'sobre']);
  assert.equal(saved.about.social.interesses.length, 10);
  assert.deepEqual(saved.about.social.interesses.slice(0, 2), ['café', 'y'.repeat(30)]);
  assert.deepEqual(saved.privacy, { profissional: 'network' });
  assert.throws(() => cleanProfile({ name: ' ' }), { message: 'Escreva o seu nome.' });
});

test('rede: o estado acompanha o cadastro, os termos e a suspensão', async t => {
  const { db, people, code } = await setup(t);
  assert.deepEqual(await people.of(authA), { person: null, state: 'new' });
  await people.register(authA, valid, await code());
  assert.equal((await people.of(authA)).state, 'ready');
  await db.sql("update public.go_rede_people set terms_version = '2026-01'");
  assert.equal((await people.of(authA)).state, 'terms');
  await assert.rejects(people.register(authA, {}, ''), { message: 'Aceite os termos para continuar.' });
  const again = await people.register(authA, { acceptTerms: true, name: 'Outro nome' }, '');
  assert.deepEqual([again.terms_version, again.name], ['2026-12', 'Ana Souza']);
  await db.sql("update public.go_rede_people set status = 'suspended'");
  assert.equal((await people.of(authA)).state, 'suspended');
  await assert.rejects(people.register(authA, valid, await code()), { status: 403, code: 'suspended' });
});

test('rede: cada recusa do cadastro tem o seu texto', async t => {
  const { people, invites, code } = await setup(t);
  await assert.rejects(people.register(authA, valid, ''), { status: 403, code: 'invite_required', message: 'O graao é só para quem recebe convite. Peça o seu a quem já está na rede.' });
  await assert.rejects(people.register(authA, valid, '2222222222'), { status: 404, code: 'invite_invalid', message: 'Este convite não vale mais. Peça outro a quem convidou você.' });
  const used = await code();
  const ana = await people.register(authA, valid, used);
  await assert.rejects(people.register(authB, { ...valid, handle: 'bia' }, used), { status: 409, code: 'invite_used', message: 'Este convite já foi usado.' });
  await assert.rejects(people.register(authB, valid, await code()), { status: 409, code: 'handle_taken', message: 'Este nome de usuário já está em uso.' });
  const { items } = await invites.of(ana);
  assert.equal((await people.register(authB, { ...valid, handle: 'bia' }, 'https://graao.com/convite/' + items[0].code)).handle, 'bia');
  assert.equal((await people.register(authA, valid, '')).id, ana.id, 'clicar duas vezes não é erro');
});

test('rede: com os convites fechados, o código de uma pessoa não vale nem aparece', async t => {
  const { people, invites, code } = await setup(t, { open: false });
  const ana = await people.register(authA, valid, await code());
  const { open, items } = await invites.of(ana);
  assert.deepEqual([open, items.length], [false, 5]);
  assert.equal(await invites.view(items[0].code), null);
  await assert.rejects(people.register(authB, { ...valid, handle: 'bia' }, items[0].code), { code: 'invite_invalid' });
  assert.deepEqual(await invites.view(await code()), { name: '', photo: '', founder: true });
});

test('rede: o código é lido do link inteiro, com espaços e maiúsculas', () => {
  for (const text of ['k7m2xp4d9q', ' K7M2XP4D9Q ', 'https://graao.com/convite/k7m2xp4d9q?x=1', 'graao.com/convite/K7M2XP4D9Q/', 'https://www.graao.com/convite/k7m2xp4d9q#a']) {
    assert.equal(readCode(text), 'k7m2xp4d9q', text);
  }
  for (const text of ['', 'k7m2', 'https://outro.com/k7m2xp4d9q', 'https://outro.com/convite/k7m2xp4d9q', 'k0m1lo4d9q', null, {}]) assert.equal(readCode(text), '', String(text));
});

test('rede: a exportação traz os dados da própria pessoa, e só dela', async t => {
  const { db, people, invites, code } = await setup(t);
  const ana = await people.register(authA, valid, await code());
  const { items } = await invites.of(ana);
  await people.register(authB, { ...valid, name: 'Bia Reis', handle: 'bia' }, items[0].code);
  await db.rpc('go_rede_access_note', { p_person: ana.id, p_ip: '203.0.113.7' });
  const file = await people.exportOf(ana, 'ana@example.test');
  assert.deepEqual(Object.keys(file).sort(), ['acessos', 'conta', 'convites', 'geradoEm', 'perfil', 'termos']);
  assert.deepEqual([file.conta.email, file.conta.nascimento, file.conta.nomeDeUsuario, file.termos.versao], ['ana@example.test', '1990-05-20', 'ana.souza', '2026-12']);
  assert.equal(file.acessos[0].ip, '203.0.113.7');
  assert.equal(file.convites.length, 5);
  assert.doesNotMatch(JSON.stringify(file), /Bia|bia/);
});

test('rede: salvar, trocar a foto e apagar passam pelo banco', async t => {
  const { people, code } = await setup(t);
  const ana = await people.register(authA, valid, await code());
  assert.equal((await people.save(ana.id, { name: 'Ana S.', headline: 'Olá' })).headline, 'Olá');
  assert.equal((await people.setPhoto(ana.id, 'rede/fotos/a.jpg')).photo, 'rede/fotos/a.jpg');
  assert.equal((await people.view(ana.id, 'ANA.souza')).mine, true);
  assert.equal(await people.view(ana.id, "x' or 1=1"), null);
  assert.deepEqual(await people.remove(ana), { photo: 'rede/fotos/a.jpg' });
  assert.equal((await people.of(authA)).state, 'new');
});
