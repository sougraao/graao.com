import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestRedeDb, founderCode } from './helpers/rede-db.mjs';
import { makeLearners } from '../sotaque/learners.mjs';
import { makeQueue } from '../sotaque/queue.mjs';
import { createWorker } from '../sotaque/worker.mjs';
import { SAY } from '../sotaque/tutor.mjs';

const SECRET = 's'.repeat(32);
const authA = '5c34d555-7b3b-4d8c-8fe5-04875179bd90', authB = '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11';
const ana = { handle: 'ana.souza', name: 'Ana Souza', birth_date: '1990-05-20', terms_version: '2026-12' };
const bia = { ...ana, handle: 'bia', name: 'Bia Reis' };
const phoneA = '5599900000001', phoneB = '5599900000002';
const EVAL = { cefr: 'B1', confidence: 0.8, pillars: { grammar: 60, vocabulary: 62, comprehension: 70, naturalness: 55, pronunciation: null }, correction: null, reply_goal: '' };
const MEMORIES = Array.from({ length: 6 }, (_, n) => ({ kind: 'interest', text: `Gosta do assunto ${n + 1}.` }));

async function setup(t) {
  const db = await createTestRedeDb();
  t.after(() => db.close());
  const join = async (auth, p) => db.rpc('go_rede_person_create', { p_auth: auth, p, p_code: await founderCode(db), p_open: true });
  const [a, b] = [await join(authA, ana), await join(authB, bia)];
  const learners = makeLearners({ db });
  for (const [person, phone] of [[a, phoneA], [b, phoneB]]) {
    const { code } = await learners.startLink(person.id);
    await learners.claim(phone, code);
  }
  await db.sql(`update public.go_sotaque_learners set state = '{"placement":{"step":"done","done":true}}'::jsonb,
    settings = settings || '{"format":"text"}'::jsonb`);
  let current = new Date('2026-12-15T13:00:00Z'); // 10h em São Paulo
  const clock = async iso => {
    current = new Date(iso);
    await db.sql("select set_config('graao.now', $1, false)", [current.toISOString()]);
  };
  await clock(current.toISOString());
  const calls = [], sent = [];
  const ai = {
    async evaluate() { calls.push('evaluate'); return { evaluation: EVAL, costMicros: 20 }; },
    async reply() { calls.push('reply'); return { text: 'Tell me more!', costMicros: 30 }; },
    async extractMemories({ history }) { calls.push({ memories: history.length }); return { items: MEMORIES, costMicros: 15 }; },
  };
  const wa = {
    async sendText(to, text) { sent.push({ to, text }); return { ok: true, id: `o${sent.length}`, uncertain: false }; },
    async status() { return 'online'; },
  };
  const make = (over = {}) => createWorker({
    queue: over.queue || makeQueue({ db, worker: 'w1' }), learners, ai, wa, r2: { put: async () => {} }, secret: SECRET,
    limits: {}, budgetMicros: 50_000_000, now: () => current, log: () => {}, workerId: 'w1',
  });
  const say = (worker, id, text, from = phoneA) => worker.webhook(SECRET, { type: 'Message', event: {
    Info: { ID: id, Chat: `${from}@s.whatsapp.net`, Sender: `${from}@s.whatsapp.net` }, Message: { conversation: text } } });
  const drain = async worker => { for (let i = 0; i < 20; i++) { const { processed, sent: out } = await worker.tick(); if (!processed && !out) return; } };
  return { db, a, b, clock, calls, sent, make, say, drain };
}

test('memória: conversa parada 30 min gera job e grava até 5', async t => {
  const { db, a, clock, calls, make, say, drain } = await setup(t);
  const worker = make();
  await say(worker, 'w1', 'I work as a nurse and I love hiking');
  await drain(worker);
  await clock('2026-12-15T13:10:00Z');
  await worker.housekeeping();
  assert.equal((await db.sql("select 1 from public.go_sotaque_jobs where kind = 'memory'")).length, 0, 'conversa ainda aberta');
  await clock('2026-12-15T13:31:00Z');
  await worker.housekeeping();
  await worker.housekeeping();
  assert.equal((await db.sql("select 1 from public.go_sotaque_jobs where kind = 'memory'")).length, 1, 'um job por conversa');
  await drain(worker);
  const rows = await db.sql('select memory.text from public.go_sotaque_memories memory join public.go_sotaque_learners learner on learner.id = memory.learner_id where learner.person_id = $1', [a.id]);
  assert.equal(rows.length, 5);
  assert.deepEqual(calls.filter(call => call.memories), [{ memories: 2 }]); // a fala do aluno e a resposta do tutor
});

test('memória: teto de 30 por aluno', async t => {
  const { db, a, clock, make, say, drain } = await setup(t);
  const [{ id: learner }] = await db.sql('select id from public.go_sotaque_learners where person_id = $1', [a.id]);
  for (let n = 0; n < 28; n++) {
    await db.sql("insert into public.go_sotaque_memories (learner_id, kind, text, created_at) values ($1, 'goal', $2, $3)",
      [learner, `antiga ${n}`, new Date(Date.UTC(2026, 10, 1, 0, n)).toISOString()]);
  }
  const worker = make();
  await say(worker, 'w1', 'I want to travel to Canada');
  await drain(worker);
  await clock('2026-12-15T13:45:00Z');
  await worker.housekeeping();
  await drain(worker);
  const rows = await db.sql('select text from public.go_sotaque_memories where learner_id = $1 order by created_at', [learner]);
  assert.equal(rows.length, 30);
  assert.equal(rows[0].text, 'antiga 3', 'as três mais antigas saíram');
  const [context] = await db.sql('select public.go_sotaque_context($1) as value', [learner]);
  assert.equal(context.value.memories.length, 30);
  assert.ok(context.value.memories.slice(0, 5).every(memory => memory.text.startsWith('Gosta do assunto')), 'as novas vêm primeiro');
});

test('lembrete: sai no horário, uma vez, e pausar impede', async t => {
  const { db, a, b, clock, sent, make, drain } = await setup(t);
  await db.sql(`update public.go_sotaque_learners set settings = settings || '{"reminder_at":"08:00","topic":"Viagem"}'::jsonb`);
  await db.sql(`update public.go_sotaque_learners set settings = settings || '{"paused":true}'::jsonb where person_id = $1`, [b.id]);
  const worker = make();
  await clock('2026-12-16T10:59:00Z'); // 07h59 em São Paulo
  await worker.housekeeping();
  await drain(worker);
  assert.equal(sent.length, 0);
  await clock('2026-12-16T11:05:00Z'); // 08h05
  await worker.housekeeping();
  await drain(worker);
  await clock('2026-12-16T15:00:00Z');
  await worker.housekeeping();
  await drain(worker);
  assert.deepEqual(sent, [{ to: phoneA, text: SAY.reminder('Viagem') }]);
  assert.match(sent[0].text, /responda com um áudio/i);
  assert.ok(a.id);
});

test('evolução: mostra nível estimado, minutos da semana e link', async t => {
  const { db, a, sent, make, say, drain } = await setup(t);
  const [{ id: learner }] = await db.sql(`update public.go_sotaque_learners set level = '{"cefr":"B1","confidence":0.7}'::jsonb,
    streak = 4, last_practice_day = '2026-12-15', spoken_seconds = 7200 where person_id = $1 returning id`, [a.id]);
  await db.sql(`insert into public.go_sotaque_usage (learner_id, day, seconds) values ($1, '2026-12-15', 300), ($1, '2026-12-12', 120), ($1, '2026-12-01', 900)`, [learner]);
  const worker = make();
  await say(worker, 'w1', 'minha evolução');
  await drain(worker);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /B1 \(estimado\)/);
  assert.match(sent[0].text, /4 dias seguidos/);
  assert.match(sent[0].text, /7 min nesta semana/);
  assert.match(sent[0].text, /https:\/\/graao\.com\/sotaque/);
  assert.doesNotMatch(sent[0].text, /certificad|percentil/i);
});

test('limpeza roda uma vez por dia', async t => {
  const { db, clock, make } = await setup(t);
  let purges = 0;
  const queue = { ...makeQueue({ db, worker: 'w1' }), purge: async () => { purges++; return {}; } };
  const worker = make({ queue });
  for (const iso of ['2026-12-16T05:59:00Z', '2026-12-16T06:10:00Z', '2026-12-16T06:40:00Z', '2026-12-16T17:00:00Z', '2026-12-17T06:05:00Z']) {
    await clock(iso);
    await worker.housekeeping();
  }
  assert.equal(purges, 2); // 03h10 do dia 16 e 03h05 do dia 17, horário de São Paulo
  const [{ value }] = await db.sql('select public.go_sotaque_health() as value');
  assert.equal(value.whatsapp, 'online');
});
