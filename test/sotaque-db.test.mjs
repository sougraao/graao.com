import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createTestRedeDb, founderCode } from './helpers/rede-db.mjs';
import { CONSENT_VERSION, makeLearners } from '../sotaque/learners.mjs';

const authA = '5c34d555-7b3b-4d8c-8fe5-04875179bd90', authB = '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11';
const ana = { handle: 'ana.souza', name: 'Ana Souza', birth_date: '1990-05-20', terms_version: '2026-12' };
const bia = { ...ana, handle: 'bia', name: 'Bia Reis' };
const hash = code => createHash('sha256').update(code).digest('hex');
const phoneA = '5599900000001', phoneB = '5599900000002';

async function setup(t) {
  const db = await createTestRedeDb();
  t.after(() => db.close());
  const join = async (auth, p) => db.rpc('go_rede_person_create', { p_auth: auth, p, p_code: await founderCode(db), p_open: true });
  const [a, b] = [await join(authA, ana), await join(authB, bia)];
  // Liga a pessoa ao número com um código conhecido.
  const link = async (person, phone, code = 'SOTAQUE-AAAAAA') => {
    await db.rpc('go_sotaque_link_start', { p_person: person.id, p_code_hash: hash(code), p_consent: CONSENT_VERSION });
    return db.rpc('go_sotaque_link_claim', { p_phone: phone, p_code_hash: hash(code) });
  };
  return { db, a, b, link };
}

test('ligação: código vale uma vez e por 15 minutos', async t => {
  const { db, a, b } = await setup(t);
  const start = await db.rpc('go_sotaque_link_start', { p_person: a.id, p_code_hash: hash('SOTAQUE-AAAAAA'), p_consent: CONSENT_VERSION });
  const minutes = (new Date(start.expires_at) - Date.now()) / 60000;
  assert.ok(minutes > 14 && minutes <= 15, String(minutes));
  const learner = await db.rpc('go_sotaque_link_claim', { p_phone: phoneA, p_code_hash: hash('SOTAQUE-AAAAAA') });
  assert.equal(learner.status, 'linked');
  assert.equal(learner.person_id, a.id);
  assert.equal(learner.consent_version, CONSENT_VERSION);
  assert.deepEqual(await db.rpc('go_sotaque_link_claim', { p_phone: phoneB, p_code_hash: hash('SOTAQUE-AAAAAA') }), { error: 'code_invalid' });
  await db.rpc('go_sotaque_link_start', { p_person: b.id, p_code_hash: hash('SOTAQUE-BBBBBB'), p_consent: CONSENT_VERSION });
  await db.sql("update public.go_sotaque_link_codes set expires_at = now() - interval '1 second'");
  assert.deepEqual(await db.rpc('go_sotaque_link_claim', { p_phone: phoneB, p_code_hash: hash('SOTAQUE-BBBBBB') }), { error: 'code_invalid' });
});

test('ligação: um código novo invalida o anterior, e quem já está ligado não pede outro', async t => {
  const { db, a, link } = await setup(t);
  await db.rpc('go_sotaque_link_start', { p_person: a.id, p_code_hash: hash('SOTAQUE-AAAAAA'), p_consent: CONSENT_VERSION });
  await db.rpc('go_sotaque_link_start', { p_person: a.id, p_code_hash: hash('SOTAQUE-CCCCCC'), p_consent: CONSENT_VERSION });
  assert.deepEqual(await db.rpc('go_sotaque_link_claim', { p_phone: phoneA, p_code_hash: hash('SOTAQUE-AAAAAA') }), { error: 'code_invalid' });
  assert.equal((await db.rpc('go_sotaque_link_claim', { p_phone: phoneA, p_code_hash: hash('SOTAQUE-CCCCCC') })).status, 'linked');
  await assert.rejects(link(a, phoneB, 'SOTAQUE-DDDDDD'), { code: 'already_linked' });
});

test('ligação: número já ligado a outra pessoa recusa', async t => {
  const { db, a, b, link } = await setup(t);
  await link(a, phoneA);
  await db.rpc('go_sotaque_link_start', { p_person: b.id, p_code_hash: hash('SOTAQUE-BBBBBB'), p_consent: CONSENT_VERSION });
  await assert.rejects(db.rpc('go_sotaque_link_claim', { p_phone: phoneA, p_code_hash: hash('SOTAQUE-BBBBBB') }), { code: 'phone_taken' });
  assert.equal((await db.rpc('go_sotaque_link_claim', { p_phone: phoneB, p_code_hash: hash('SOTAQUE-BBBBBB') })).status, 'linked');
});

test('ligação: 5 erros no dia bloqueiam o número', async t => {
  const { db, a } = await setup(t);
  await db.rpc('go_sotaque_link_start', { p_person: a.id, p_code_hash: hash('SOTAQUE-AAAAAA'), p_consent: CONSENT_VERSION });
  for (let n = 1; n <= 5; n += 1) {
    assert.deepEqual(await db.rpc('go_sotaque_link_claim', { p_phone: phoneA, p_code_hash: hash('errado' + n) }), { error: 'code_invalid' });
  }
  await assert.rejects(db.rpc('go_sotaque_link_claim', { p_phone: phoneA, p_code_hash: hash('SOTAQUE-AAAAAA') }), { code: 'too_many' });
  // Outro número não é afetado, e o telefone não fica guardado em claro.
  assert.equal((await db.rpc('go_sotaque_link_claim', { p_phone: phoneB, p_code_hash: hash('SOTAQUE-AAAAAA') })).status, 'linked');
  assert.deepEqual(await db.sql('select 1 from public.go_sotaque_unknown_numbers where phone_hash = $1', [phoneA]), []);
});

test('ligação: número sem o nono dígito é reconhecido', async t => {
  const { db, a, link } = await setup(t);
  await link(a, '559900000001');
  assert.equal((await db.rpc('go_sotaque_learner_by_phone', { p_phone: '559900000001' })).person_id, a.id);
  assert.equal(await db.rpc('go_sotaque_learner_by_phone', { p_phone: '5599900000001' }), null);
});

test('ligação: pessoa suspensa não liga nem é reconhecida', async t => {
  const { db, a, b, link } = await setup(t);
  await link(a, phoneA);
  await db.sql("update public.go_rede_people set status = 'suspended' where id = $1", [a.id]);
  assert.equal(await db.rpc('go_sotaque_learner_by_phone', { p_phone: phoneA }), null);
  await db.rpc('go_sotaque_link_start', { p_person: b.id, p_code_hash: hash('SOTAQUE-BBBBBB'), p_consent: CONSENT_VERSION });
  await db.sql("update public.go_rede_people set status = 'suspended' where id = $1", [b.id]);
  await assert.rejects(db.rpc('go_sotaque_link_claim', { p_phone: phoneB, p_code_hash: hash('SOTAQUE-BBBBBB') }), { code: 'not_member' });
});

test('ligação: desligar libera o número para outra pessoa', async t => {
  const { db, a, b, link } = await setup(t);
  await link(a, phoneA);
  await db.rpc('go_sotaque_unlink', { p_person: a.id });
  assert.equal(await db.rpc('go_sotaque_learner_by_phone', { p_phone: phoneA }), null);
  assert.equal((await link(b, phoneA, 'SOTAQUE-BBBBBB')).person_id, b.id);
  assert.equal((await link(a, phoneB, 'SOTAQUE-CCCCCC')).status, 'linked');
});

test('preferências: só as chaves conhecidas e com valor válido', async t => {
  const { db, a, link } = await setup(t);
  await assert.rejects(db.rpc('go_sotaque_settings', { p_person: a.id, p: { format: 'text' } }), { code: 'not_found' });
  await link(a, phoneA);
  const saved = await db.rpc('go_sotaque_settings', { p_person: a.id, p: { format: 'text', reminder_at: '07:30', fluency: true, evil: 'x', topic: 'trabalho' } });
  assert.deepEqual([saved.settings.format, saved.settings.reminder_at, saved.settings.fluency, saved.settings.topic], ['text', '07:30', true, 'trabalho']);
  assert.equal(saved.settings.evil, undefined);
  assert.equal(saved.settings.show_on_profile, true);
  assert.ok(!('phone' in saved) && !('state' in saved));
  for (const bad of [{ format: 'video' }, { reminder_at: '25:00' }, { paused: 'sim' }, { topic: 'x'.repeat(200) }]) {
    await assert.rejects(db.rpc('go_sotaque_settings', { p_person: a.id, p: bad }), { code: 'invalid_settings' });
  }
  assert.equal((await db.rpc('go_sotaque_settings', { p_person: a.id, p: { reminder_at: null } })).settings.reminder_at, null);
});

test('perfil: resumo segue a aba profissional e a escolha do dono', async t => {
  const { db, a, b, link } = await setup(t);
  await link(a, phoneA);
  await db.sql("update public.go_sotaque_learners set level = '{\"cefr\":\"B1\",\"confidence\":0.7}', streak = 4, last_practice_day = public.go_sotaque_today(), spoken_seconds = 5400 where person_id = $1", [a.id]);
  const summary = viewer => db.rpc('go_sotaque_profile', { p_viewer: viewer, p_handle: 'ana.souza' });
  const show = async (privacy, on) => {
    await db.rpc('go_rede_person_update', { p_id: a.id, p: { privacy } });
    await db.rpc('go_sotaque_settings', { p_person: a.id, p: { show_on_profile: on } });
  };
  await show({ profissional: 'network' }, true);
  const seen = await summary(b.id);
  assert.deepEqual(seen, { language: 'en', cefr: 'B1', estimated: true, streak: 4, hours: 1.5 });
  await show({ profissional: 'me' }, true);
  assert.equal(await summary(b.id), null);
  assert.equal((await summary(a.id)).cefr, 'B1');
  await show({ profissional: 'network' }, false);
  assert.equal(await summary(b.id), null);
  assert.equal(await summary(a.id), null);
  await show({ profissional: 'network' }, true);
  assert.ok(!JSON.stringify([await summary(b.id), await summary(a.id)]).includes('phone'));
  await db.sql("update public.go_sotaque_learners set level = '{}'");
  assert.equal(await summary(b.id), null);
});

test('apagar: forget remove tudo e devolve os prefixos', async t => {
  const { db, a, b, link } = await setup(t);
  await link(a, phoneA);
  await db.rpc('go_sotaque_link_start', { p_person: b.id, p_code_hash: hash('SOTAQUE-BBBBBB'), p_consent: CONSENT_VERSION });
  await db.rpc('go_sotaque_link_claim', { p_phone: phoneA, p_code_hash: hash('nada') });
  assert.equal((await db.sql('select 1 from public.go_sotaque_unknown_numbers')).length, 1);
  assert.deepEqual(await db.rpc('go_sotaque_forget', { p_person: a.id }), { prefixes: [`aluno/${a.id}/`, `tutor/${a.id}/`] });
  for (const table of ['learners', 'link_codes']) {
    assert.deepEqual(await db.sql(`select 1 from public.go_sotaque_${table} where person_id = $1`, [a.id]), [], table);
  }
  assert.deepEqual(await db.sql('select 1 from public.go_sotaque_unknown_numbers'), []);
  assert.equal((await db.sql('select 1 from public.go_sotaque_learners where person_id = $1', [b.id])).length, 1);
  assert.equal(await db.rpc('go_sotaque_learner_by_phone', { p_phone: phoneA }), null);
});

test('segurança: sem a chave do servidor nada responde', async t => {
  const { db, a, link } = await setup(t);
  await link(a, phoneA);
  // Como na rede: leitura sem a chave não enxerga linha nenhuma, e escrita é recusada pelo banco.
  assert.equal(await db.withoutKey.rpc('go_sotaque_learner_by_phone', { p_phone: phoneA }), null);
  assert.equal(await db.withoutKey.rpc('go_sotaque_profile', { p_viewer: a.id, p_handle: 'ana.souza' }), null);
  await assert.rejects(db.withoutKey.rpc('go_sotaque_link_start', { p_person: a.id, p_code_hash: hash('x'), p_consent: CONSENT_VERSION }));
  await assert.rejects(db.withoutKey.rpc('go_sotaque_link_claim', { p_phone: phoneB, p_code_hash: hash('x') }), { code: 'rede_unavailable' });
  await assert.rejects(db.withoutKey.rpc('go_sotaque_settings', { p_person: a.id, p: { paused: true } }), { code: 'not_found' });
  assert.equal((await db.sql('select 1 from public.go_sotaque_learners where phone = $1', [phoneA])).length, 1);
  const open = await db.sql("select relname from pg_class where relname like 'go_sotaque_%' and relkind = 'r' and not relrowsecurity");
  assert.deepEqual(open, []);
});

test('learners: gera o código, envia só o hash e lê o código de dentro do texto', async t => {
  const { db, a } = await setup(t);
  const sent = [];
  const learners = makeLearners({ db: { rpc: (name, args) => { sent.push(args); return db.rpc(name, args); } } });
  const { code, expiresAt, whatsappText } = await learners.startLink(a.id);
  assert.match(code, /^SOTAQUE-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
  assert.ok(whatsappText.includes(code) && expiresAt);
  assert.equal(sent[0].p_code_hash, hash(code));
  assert.ok(!JSON.stringify(sent).includes(code));
  assert.equal(sent[0].p_consent, CONSENT_VERSION);
  assert.equal(learners.readLinkCode(`oi, meu código é ${code.toLowerCase()}!`), code);
  assert.equal(learners.readLinkCode('SOTAQUE-2345O1'), null);
  assert.equal(learners.readLinkCode('bom dia'), null);
  await assert.rejects(learners.claim(phoneA, 'bom dia'), { code: 'code_invalid' });
  await assert.rejects(learners.claim(phoneA, 'SOTAQUE-ZZZZZZ'), { code: 'code_invalid' });
  const linked = await learners.claim(phoneA, `Meu código: ${code}`);
  assert.equal(linked.status, 'linked');
  assert.equal((await learners.byPhone(phoneA)).person_id, a.id);
  await learners.unlink(a.id);
  assert.equal(await learners.byPhone(phoneA), null);
});
