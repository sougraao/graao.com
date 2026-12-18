// A chave própria do worker do Sotaque: faz o turno inteiro, mas não abre a rede nem o resto do graao.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createTestRedeDb, founderCode } from './helpers/rede-db.mjs';
import { createRedeDb } from '../rede/db.mjs';
import { makeLearners } from '../sotaque/learners.mjs';
import { makeQueue } from '../sotaque/queue.mjs';

const auth = '5c34d555-7b3b-4d8c-8fe5-04875179bd90';
const ana = { handle: 'ana.souza', name: 'Ana Souza', birth_date: '1990-05-20', terms_version: '2026-12' };
const phone = '5500900000001';

async function setup(t) {
  const db = await createTestRedeDb();
  t.after(() => db.close());
  const person = await db.rpc('go_rede_person_create', { p_auth: auth, p: ana, p_code: await founderCode(db), p_open: true });
  const { code } = await makeLearners({ db }).startLink(person.id); // o site, com a chave da rede
  return { db, person, code, sotaque: db.withSotaqueKey };
}

test('chave do Sotaque: o worker liga o número e faz o turno inteiro', async t => {
  const { person, code, sotaque } = await setup(t);
  const learner = await makeLearners({ db: sotaque }).claim(phone, code);
  assert.equal(learner.person_id, person.id);
  const queue = makeQueue({ db: sotaque, worker: 'vps' });
  const { job_id } = await queue.receive('wamid.1', phone, { kind: 'text', text: 'hello' });
  const [job] = await queue.claim({ limit: 1 });
  assert.equal(job.id, job_id);
  const context = await queue.context(job.learner_id);
  assert.equal(context.learner.name, 'Ana Souza');
  assert.equal(context.person_active, true);
  await queue.finish(job.id, { messages: [{ text: 'Hi!' }], outbox: [{ kind: 'text', text: 'Hi!' }], usage: { texts: 1 } });
  const [part] = await queue.takeOutbox(5);
  assert.equal(part.to, phone);
  await queue.markOutbox(part.id, 'sent', 'wa.1');
  assert.ok(Array.isArray(await queue.dueReminders()));
  assert.ok(Array.isArray(await queue.memoryDue()));
  await queue.beat({ whatsapp: 'connected' });
  assert.equal((await queue.health()).pending, 0);
  assert.equal(typeof await queue.monthCost(), 'number');
  assert.ok(await queue.purge());
});

test('chave do Sotaque: não lê a rede, só id, nome e status de quem é aluno', async t => {
  const { db, person, sotaque } = await setup(t);
  await db.rpc('go_rede_person_create', { p_auth: '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11', p: { ...ana, handle: 'bia', name: 'Bia Reis' }, p_code: await founderCode(db), p_open: true });
  assert.deepEqual(await sotaque.sql('select count(*)::int as n from public.go_rede_people'), [{ n: 0 }]);
  assert.deepEqual(await sotaque.sql('select count(*)::int as n from public.go_rede_invites'), [{ n: 0 }]);
  assert.equal(await sotaque.rpc('go_rede_person_by_auth', { p_auth: auth }), null);
  // as outras pessoas da rede e os dados pessoais ficam de fora
  assert.deepEqual(await sotaque.sql('select * from public.go_sotaque_people'), [{ id: person.id, name: 'Ana Souza', status: 'active' }]);
  const columns = (await db.sql("select column_name from information_schema.columns where table_name = 'go_sotaque_people' order by ordinal_position")).map(row => row.column_name);
  assert.deepEqual(columns, ['id', 'name', 'status']);
});

test('sem chave: nem a visão nem as tabelas do Sotaque respondem', async t => {
  const { db } = await setup(t);
  assert.deepEqual(await db.anonSql('select * from public.go_sotaque_people'), []);
  assert.deepEqual(await db.anonSql('select id from public.go_sotaque_learners'), []);
});

test('cliente do banco: o worker manda só o cabeçalho da chave do Sotaque', async () => {
  const calls = [];
  const db = createRedeDb({ projectUrl: 'https://exemplo.supabase.co', publishableKey: 'pk', storageKey: 'b'.repeat(64), keyHeader: 'X-Go-Sotaque-Key',
    request: async (url, init) => { calls.push(init.headers); return new Response('[]', { status: 200 }); } });
  await db.rpc('go_sotaque_health');
  assert.equal(calls[0]['X-Go-Sotaque-Key'], 'b'.repeat(64));
  assert.ok(!('X-Go-Storage-Key' in calls[0]));
});

test('implantação: o worker não recebe a chave do Gestor', async () => {
  const { requiredEnv } = await import('../sotaque/main.mjs');
  const env = { SOTAQUE_WEBHOOK_SECRET: 's'.repeat(32), SOTAQUE_ORCAMENTO_MENSAL_USD: '50', SOTAQUE_CHAVE_BANCO: 'b'.repeat(64) };
  assert.doesNotThrow(() => requiredEnv(env));
  assert.throws(() => requiredEnv({ ...env, SOTAQUE_CHAVE_BANCO: '' }), /SOTAQUE_CHAVE_BANCO/);
  assert.throws(() => requiredEnv({ ...env, SOTAQUE_CHAVE_BANCO: 'curta' }), /SOTAQUE_CHAVE_BANCO/);
  const example = readFileSync(new URL('../deploy/sotaque/.env.example', import.meta.url), 'utf8');
  assert.doesNotMatch(example, /^GO_STORAGE_KEY=/m);
  assert.match(example, /^SOTAQUE_CHAVE_BANCO=/m);
  assert.doesNotMatch(readFileSync(new URL('../sotaque/main.mjs', import.meta.url), 'utf8'), /GO_STORAGE_KEY/);
});
