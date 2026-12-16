import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createTestRedeDb, founderCode } from './helpers/rede-db.mjs';
import { CONSENT_VERSION } from '../sotaque/learners.mjs';
import { makeQueue } from '../sotaque/queue.mjs';
import { SAY } from '../sotaque/tutor.mjs';

const authA = '5c34d555-7b3b-4d8c-8fe5-04875179bd90', authB = '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11';
const ana = { handle: 'ana.souza', name: 'Ana Souza', birth_date: '1990-05-20', terms_version: '2026-12' };
const bia = { ...ana, handle: 'bia', name: 'Bia Reis' };
const hash = text => createHash('sha256').update(text).digest('hex');
const phoneA = '5599900000001', phoneB = '5599900000002';
const text = body => ({ kind: 'text', text: body });

async function setup(t) {
  const db = await createTestRedeDb();
  t.after(() => db.close());
  const join = async (auth, p) => db.rpc('go_rede_person_create', { p_auth: auth, p, p_code: await founderCode(db), p_open: true });
  const link = async (person, phone, code) => {
    await db.rpc('go_sotaque_link_start', { p_person: person.id, p_code_hash: hash(code), p_consent: CONSENT_VERSION });
    return db.rpc('go_sotaque_link_claim', { p_phone: phone, p_code_hash: hash(code) });
  };
  const [a, b] = [await join(authA, ana), await join(authB, bia)];
  const [la, lb] = [await link(a, phoneA, 'SOTAQUE-AAAAAA'), await link(b, phoneB, 'SOTAQUE-BBBBBB')];
  // O relógio do banco: go_sotaque_now() lê graao.now. Sem valor, vale o now() de verdade.
  const clock = iso => db.sql("select set_config('graao.now', $1, false)", [iso || '']);
  const queue = makeQueue({ db, worker: 'w1' });
  return { db, a, b, la, lb, clock, queue, other: makeQueue({ db, worker: 'w2' }) };
}

// Recebe, pega e termina uma mensagem com o resultado dado.
async function turn(queue, waId, phone, result = {}) {
  const { job_id } = await queue.receive(waId, phone, text('hello'));
  const [job] = await queue.claim({ limit: 1 });
  assert.equal(job.id, job_id);
  await queue.finish(job.id, result);
  return job;
}

test('fila: mesmo webhook 5 vezes gera 1 job', async t => {
  const { db, queue } = await setup(t);
  const answers = [];
  for (let i = 0; i < 5; i++) answers.push(await queue.receive('wamid.1', phoneA, text('hello')));
  assert.equal(answers[0].duplicate, false);
  assert.ok(answers.slice(1).every(answer => answer.duplicate && answer.job_id === answers[0].job_id));
  assert.equal((await db.sql('select 1 from public.go_sotaque_jobs')).length, 1);
  assert.equal((await db.sql('select 1 from public.go_sotaque_messages')).length, 1);
});

test('fila: número desconhecido não gera job', async t => {
  const { db, queue } = await setup(t);
  assert.deepEqual(await queue.receive('wamid.9', '5599900000009', text('hi')), { job_id: null, duplicate: false, unknown: true });
  assert.equal((await db.sql('select 1 from public.go_sotaque_messages')).length, 0);
});

test('fila: duas mensagens do mesmo aluno não saem juntas', async t => {
  const { queue, other } = await setup(t);
  const first = await queue.receive('wamid.1', phoneA, text('one'));
  const second = await queue.receive('wamid.2', phoneA, text('two'));
  const fromB = await queue.receive('wamid.3', phoneB, text('three'));
  const jobs = await queue.claim({ limit: 10 });
  assert.deepEqual(jobs.map(job => job.id).sort(), [first.job_id, fromB.job_id].sort());
  assert.equal(jobs.find(job => job.id === first.job_id).payload.text, 'one');
  assert.deepEqual(await other.claim({ limit: 10 }), []);
  await queue.finish(first.job_id, {});
  assert.deepEqual((await other.claim({ limit: 10 })).map(job => job.id), [second.job_id]);
});

test('fila: posse vencida volta', async t => {
  const { clock, queue, other } = await setup(t);
  await clock('2026-12-15T12:00:00-03:00');
  const { job_id } = await queue.receive('wamid.1', phoneA, text('hello'));
  assert.equal((await queue.claim({ limit: 1, leaseSeconds: 1 }))[0].id, job_id);
  assert.deepEqual(await other.claim({ limit: 1 }), []);
  await clock('2026-12-15T12:00:02-03:00');
  assert.equal((await other.claim({ limit: 1 }))[0].id, job_id);
  await assert.rejects(queue.finish(job_id, {}), { code: 'lease_lost' });
  await other.finish(job_id, {});
});

test('fila: 3 falhas viram failed', async t => {
  const { db, queue } = await setup(t);
  const { job_id } = await queue.receive('wamid.1', phoneA, text('hello'));
  const states = [];
  for (let i = 0; i < 3; i++) {
    assert.equal((await queue.claim({ limit: 1 }))[0].id, job_id);
    states.push(await queue.fail(job_id, 'openai_timeout', 0));
  }
  assert.deepEqual(states, ['queued', 'queued', 'failed']);
  assert.deepEqual(await queue.claim({ limit: 1 }), []);
  const [job] = await db.sql('select attempts, last_error from public.go_sotaque_jobs');
  assert.deepEqual(job, { attempts: 3, last_error: 'openai_timeout' });
});

test('fila: job que derruba o worker para na 3ª posse e avisa o aluno', async t => {
  const { db, clock, queue } = await setup(t);
  await clock('2026-12-15T12:00:00-03:00');
  const { job_id } = await queue.receive('wamid.1', phoneA, text('hello'));
  for (let i = 0; i < 3; i++) {
    assert.equal((await queue.claim({ limit: 1, leaseSeconds: 1 }))[0].id, job_id);
    await clock(`2026-12-15T12:00:0${2 * (i + 1)}-03:00`); // o worker caiu: a posse vence sem fail nem finish
  }
  assert.deepEqual(await queue.claim({ limit: 1 }), []);
  const [job] = await db.sql('select status, attempts, finished_at is not null as finished from public.go_sotaque_jobs');
  assert.deepEqual(job, { status: 'failed', attempts: 3, finished: true });
  const out = await queue.takeOutbox(5);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].part, { kind: 'text', text: SAY.failed });
  // a fila do aluno anda: a próxima mensagem sai
  const next = await queue.receive('wamid.2', phoneA, text('again'));
  assert.equal((await queue.claim({ limit: 1 }))[0].id, next.job_id);
});

test('fila: claim reconfere a linha travada (job já tomado não sai de novo)', async t => {
  const { db, queue } = await setup(t);
  const { job_id } = await queue.receive('wamid.1', phoneA, text('hello'));
  // Simula o estado que um claim concorrente vê depois do lock: o job já está em posse válida.
  const sql = await db.sql("select pg_get_functiondef('public.go_sotaque_claim(text,integer,integer)'::regprocedure) as def");
  assert.match(sql[0].def, /job\.status = 'queued' and job\.run_after <= v_at/);
  assert.match(sql[0].def, /job\.status = 'running' and job\.lease_until < v_at/);
  assert.equal((await queue.claim({ limit: 1 }))[0].id, job_id);
});

test('lembrete: só enfileira quando a marcação do dia muda a linha', async t => {
  const sql = await (await setup(t)).db.sql("select pg_get_functiondef('public.go_sotaque_due_reminders(timestamptz)'::regprocedure) as def");
  assert.match(sql[0].def, /where usage\.reminder_sent_at is null\s*returning/);
});

test('relógio: ligar, desligar e preferências usam go_sotaque_now()', async t => {
  const { db } = await setup(t);
  for (const name of ['go_sotaque_link_claim(text,text)', 'go_sotaque_unlink(uuid)', 'go_sotaque_settings(uuid,jsonb)']) {
    const [row] = await db.sql(`select pg_get_functiondef('public.${name}'::regprocedure) as def`);
    assert.doesNotMatch(row.def, /updated_at = now\(\)/, name);
  }
});

test('fila: espera antes de tentar de novo', async t => {
  const { clock, queue } = await setup(t);
  await clock('2026-12-15T12:00:00-03:00');
  const { job_id } = await queue.receive('wamid.1', phoneA, text('hello'));
  await queue.claim({ limit: 1 });
  assert.equal(await queue.fail(job_id, 'x', 30), 'queued');
  assert.deepEqual(await queue.claim({ limit: 1 }), []);
  await clock('2026-12-15T12:00:31-03:00');
  assert.equal((await queue.claim({ limit: 1 }))[0].id, job_id);
});

test('fim do job: grava resposta, avaliação, aluno e caixa de saída numa vez só', async t => {
  const { db, la, queue } = await setup(t);
  const { job_id } = await queue.receive('wamid.1', phoneA, { kind: 'audio', seconds: 12 });
  const [job] = await queue.claim({ limit: 1 });
  const tutorId = '11111111-2222-4333-8444-555555555555';
  await queue.finish(job_id, {
    inbound_patch: { transcript: 'I goed home', confidence: 0.9, evaluation: { cefr: 'A2' }, rubric_version: 'sotaque-2026.1',
      audio_key: `aluno/${la.person_id}/2026/12/${job.payload.message_id}.ogg`, audio_expires_at: '2027-03-15T00:00:00Z', cost_micros: 300 },
    messages: [{ id: tutorId, text: 'Nice! I went home too.', audio_key: `tutor/${la.person_id}/2026/12/${tutorId}.ogg`, cost_micros: 900 }],
    assessment: { answers: { q1: 'a' }, pillars: { grammar: 40 }, cefr: 'A2', confidence: 0.6, rubric_version: 'sotaque-2026.1' },
    learner_patch: { state: { placement: { step: 'done' } }, level: { cefr: 'A2', confidence: 0.6 }, settings: { format: 'text' } },
    usage: { audios: 1, seconds: 12, texts: 0, cost_micros: 1200 },
    outbox: [{ kind: 'text', text: '✗ goed → ✓ went' }, { kind: 'audio', r2_key: `tutor/${la.person_id}/2026/12/${tutorId}.ogg`, mime: 'audio/ogg' }],
  });
  const messages = await db.sql('select role, transcript, confidence, text, cost_micros from public.go_sotaque_messages order by created_at, role');
  assert.deepEqual(messages.map(m => [m.role, m.transcript || m.text]), [['learner', 'I goed home'], ['tutor', 'Nice! I went home too.']]);
  assert.equal((await db.sql('select 1 from public.go_sotaque_assessments')).length, 1);
  const context = await queue.context(la.id);
  assert.equal(context.learner.level.cefr, 'A2');
  assert.equal(context.learner.settings.format, 'text');
  assert.equal(context.learner.state.placement.step, 'done');
  assert.equal(context.learner.phone, undefined);
  assert.equal(context.usage_today.seconds, 12);
  assert.equal(context.recent.length, 2);
  const parts = await queue.takeOutbox(10);
  assert.deepEqual(parts.map(part => [part.to, part.part.kind]), [[phoneA, 'text'], [phoneA, 'audio']]);
  await queue.markOutbox(parts[0].id, 'sent', 'wamid.out1');
  assert.deepEqual((await db.sql('select status from public.go_sotaque_outbox order by seq')).map(row => row.status), ['sent', 'sending']);
  await assert.rejects(queue.finish(job_id, {}), { code: 'lease_lost' });
});

test('fim do job: preferências inválidas são recusadas e nada é gravado', async t => {
  const { db, queue } = await setup(t);
  const { job_id } = await queue.receive('wamid.1', phoneA, text('x'));
  await queue.claim({ limit: 1 });
  await assert.rejects(queue.finish(job_id, { learner_patch: { settings: { format: 'video' } }, outbox: [{ kind: 'text', text: 'oi' }] }), { code: 'invalid_settings' });
  assert.deepEqual(await db.sql('select 1 from public.go_sotaque_outbox'), []);
});

test('saída: envio incerto não repete', async t => {
  const { db, clock, queue, other } = await setup(t);
  await clock('2026-12-15T12:00:00-03:00');
  await turn(queue, 'wamid.1', phoneA, { outbox: [{ kind: 'text', text: 'Hi!' }] });
  const [part] = await queue.takeOutbox(10);
  assert.equal(part.to, phoneA);
  await clock('2026-12-15T12:01:01-03:00');
  assert.deepEqual(await other.takeOutbox(10), []);
  assert.deepEqual((await db.sql('select status from public.go_sotaque_outbox')).map(row => row.status), ['uncertain']);
  assert.deepEqual(await other.takeOutbox(10), []);
});

test('saída: conta suspensa depois da resposta não recebe nada', async t => {
  const { db, a, queue } = await setup(t);
  await turn(queue, 'wamid.1', phoneA, { outbox: [{ kind: 'text', text: 'Hi!' }] });
  await db.sql("update public.go_rede_people set status = 'suspended' where id = $1", [a.id]);
  assert.deepEqual(await queue.takeOutbox(10), []);
  assert.deepEqual((await db.sql('select status from public.go_sotaque_outbox')).map(row => row.status), ['failed']);
});

test('uso: meia-noite de São Paulo separa os dias', async t => {
  const { db, la, clock, queue } = await setup(t);
  // 23h50 em São Paulo já é dia 16 em UTC; 00h10 também. Pelo fuso de São Paulo são dois dias.
  await clock('2026-12-15T23:50:00-03:00');
  await turn(queue, 'wamid.1', phoneA, { usage: { audios: 1, seconds: 70, texts: 0, cost_micros: 10 } });
  await clock('2026-12-16T00:10:00-03:00');
  await turn(queue, 'wamid.2', phoneA, { usage: { audios: 1, seconds: 65, texts: 0, cost_micros: 10 } });
  const days = await db.sql("select to_char(day, 'YYYY-MM-DD') as day, seconds from public.go_sotaque_usage order by day");
  assert.deepEqual(days, [{ day: '2026-12-15', seconds: 70 }, { day: '2026-12-16', seconds: 65 }]);
  const [learner] = await db.sql("select streak, to_char(last_practice_day, 'YYYY-MM-DD') as last, spoken_seconds from public.go_sotaque_learners where id = $1", [la.id]);
  assert.deepEqual(learner, { streak: 2, last: '2026-12-16', spoken_seconds: 135 });
});

test('uso: dia conta com 60 s de fala ou 5 mensagens, e um dia sem prática zera', async t => {
  const { db, la, clock, queue } = await setup(t);
  const streak = async () => (await db.sql('select streak from public.go_sotaque_learners where id = $1', [la.id]))[0].streak;
  await clock('2026-12-10T10:00:00-03:00');
  for (let i = 0; i < 4; i++) await turn(queue, 'wamid.a' + i, phoneA, { usage: { audios: 0, seconds: 0, texts: 1, cost_micros: 1 } });
  assert.equal(await streak(), 0);
  await turn(queue, 'wamid.a4', phoneA, { usage: { audios: 0, seconds: 0, texts: 1, cost_micros: 1 } });
  assert.equal(await streak(), 1);
  await turn(queue, 'wamid.a5', phoneA, { usage: { audios: 0, seconds: 0, texts: 1, cost_micros: 1 } });
  assert.equal(await streak(), 1);
  await clock('2026-12-12T10:00:00-03:00');
  await turn(queue, 'wamid.b', phoneA, { usage: { audios: 1, seconds: 60, texts: 0, cost_micros: 1 } });
  assert.equal(await streak(), 1);
  // Quem passou um dia inteiro sem praticar aparece com 0, no contexto e no perfil, mesmo antes de praticar de novo.
  await db.sql(`update public.go_sotaque_learners set level = '{"cefr":"B1"}' where id = $1`, [la.id]);
  await clock('2026-12-13T22:00:00-03:00');
  assert.equal((await queue.context(la.id)).learner.streak, 1);
  assert.equal((await db.rpc('go_sotaque_profile', { p_viewer: la.person_id, p_handle: 'ana.souza' })).streak, 1);
  await clock('2026-12-14T08:00:00-03:00');
  assert.equal((await queue.context(la.id)).learner.streak, 0);
  assert.equal((await db.rpc('go_sotaque_profile', { p_viewer: la.person_id, p_handle: 'ana.souza' })).streak, 0);
});

test('conta apagada: context avisa', async t => {
  const { db, a, la, queue } = await setup(t);
  assert.equal((await queue.context(la.id)).person_active, true);
  await db.sql("update public.go_rede_people set status = 'suspended' where id = $1", [a.id]);
  const context = await queue.context(la.id);
  assert.equal(context.person_active, false);
});

test('contexto: últimas 12 mensagens e até 30 memórias, mais novas primeiro', async t => {
  const { db, la, queue } = await setup(t);
  for (let i = 0; i < 14; i++) {
    await db.sql("insert into public.go_sotaque_messages (learner_id, role, kind, text, created_at) values ($1, 'learner', 'text', $2, now() - make_interval(mins => $3))", [la.id, 'm' + i, 100 - i]);
  }
  for (let i = 0; i < 32; i++) {
    await db.sql("insert into public.go_sotaque_memories (learner_id, kind, text, created_at) values ($1, 'fact', $2, now() - make_interval(mins => $3))", [la.id, 'f' + i, 100 - i]);
  }
  const context = await queue.context(la.id);
  assert.deepEqual(context.recent.map(m => m.text), Array.from({ length: 12 }, (_, i) => 'm' + (i + 2)));
  assert.equal(context.memories.length, 30);
  assert.equal(context.memories[0].text, 'f31');
  assert.deepEqual(context.usage_today, { audios: 0, seconds: 0, texts: 0, practice: 0, cost_micros: 0, limit_noticed: false });
});

test('lembrete: só uma vez por dia e só para quem não praticou', async t => {
  const { db, la, lb, clock, queue } = await setup(t);
  for (const learner of [la, lb]) await db.sql(`update public.go_sotaque_learners set settings = settings || '{"reminder_at":"08:00"}' where id = $1`, [learner.id]);
  await clock('2026-12-15T07:30:00-03:00');
  await turn(queue, 'wamid.1', phoneB, { usage: { audios: 1, seconds: 20, texts: 0, cost_micros: 1 } });
  await clock('2026-12-15T07:59:00-03:00');
  assert.deepEqual(await queue.dueReminders(), []);
  await clock('2026-12-15T08:01:00-03:00');
  const due = await queue.dueReminders();
  assert.deepEqual(due.map(row => row.learner_id), [la.id]);
  const [job] = await db.sql("select kind, learner_id from public.go_sotaque_jobs where id = $1", [due[0].job_id]);
  assert.deepEqual(job, { kind: 'reminder', learner_id: la.id });
  assert.deepEqual(await queue.dueReminders(), []);
  await clock('2026-12-16T09:00:00-03:00');
  assert.deepEqual((await queue.dueReminders()).map(row => row.learner_id).sort(), [la.id, lb.id].sort());
  await db.sql(`update public.go_sotaque_learners set settings = settings || '{"paused":true}' where id = $1`, [la.id]);
  await clock('2026-12-17T09:00:00-03:00');
  assert.deepEqual((await queue.dueReminders()).map(row => row.learner_id), [lb.id]);
});

test('número desconhecido: aviso no máximo uma vez por dia de São Paulo', async t => {
  const { clock, queue } = await setup(t);
  await clock('2026-12-15T23:00:00-03:00');
  assert.equal(await queue.unknownNotice(hash('5599900000009')), true);
  assert.equal(await queue.unknownNotice(hash('5599900000009')), false);
  assert.equal(await queue.unknownNotice(hash('5599900000008')), true);
  await clock('2026-12-16T00:30:00-03:00');
  assert.equal(await queue.unknownNotice(hash('5599900000009')), true);
});

test('limpeza: prazos', async t => {
  const { db, la, queue } = await setup(t);
  const old = async (table, column, interval) => db.sql(`update public.go_sotaque_${table} set ${column} = ${column} - interval '${interval}' where ctid = (select ctid from public.go_sotaque_${table} limit 1)`);
  for (const id of ['wamid.1', 'wamid.2']) await turn(queue, id, phoneA, { usage: { audios: 0, seconds: 0, texts: 1, cost_micros: 1 }, outbox: [{ kind: 'text', text: 'ok' }] });
  await old('messages', 'created_at', '13 months');
  await old('jobs', 'created_at', '8 days');
  await old('outbox', 'created_at', '8 days');
  await db.sql("insert into public.go_sotaque_usage (learner_id, day) values ($1, public.go_sotaque_today() - interval '14 months'), ($1, public.go_sotaque_today() - interval '12 months')", [la.id]);
  await db.sql(`insert into public.go_sotaque_unknown_numbers (phone_hash, day) values ('${hash('x')}', public.go_sotaque_today() - 31), ('${hash('y')}', public.go_sotaque_today() - 29)`);
  const counts = await queue.purge();
  assert.deepEqual(counts, { messages: 1, assessments: 0, conversations: 0, jobs: 1, outbox: 1, usage: 1, unknown_numbers: 1, link_codes: 0, memories: 0 });
  for (const [table, left] of [['messages', 1], ['jobs', 1], ['outbox', 1], ['usage', 2], ['unknown_numbers', 1]]) {
    assert.equal((await db.sql(`select 1 from public.go_sotaque_${table}`)).length, left, table);
  }
});

test('custo do mês: soma o mês de São Paulo', async t => {
  const { db, la, clock, queue } = await setup(t);
  // 22h do dia 30/11 em São Paulo já é dezembro em UTC; o mês que conta é novembro.
  await clock('2026-11-30T22:00:00-03:00');
  await db.sql(`insert into public.go_sotaque_usage (learner_id, day, cost_micros) values
    ($1, '2026-10-31', 100), ($1, '2026-11-10', 3), ($1, '2026-11-30', 5)`, [la.id]);
  await db.sql(`insert into public.go_sotaque_usage (learner_id, day, cost_micros) values ($1, '2026-11-30', 7)`, [(await db.sql('select id from public.go_sotaque_learners where id <> $1', [la.id]))[0].id]);
  assert.equal(Number(await queue.monthCost()), 15);
  assert.equal(Number((await queue.health()).month_cost_micros), 15);
});

test('saúde: batimento, fila, incertas e WhatsApp', async t => {
  const { clock, queue } = await setup(t);
  await clock('2026-12-15T12:00:00-03:00');
  await queue.receive('wamid.1', phoneA, text('hello'));
  await queue.beat({ whatsapp: 'connected' });
  await clock('2026-12-15T12:03:00-03:00');
  const health = await queue.health();
  assert.equal(health.pending, 1);
  assert.equal(health.oldest_seconds, 180);
  assert.equal(health.uncertain, 0);
  assert.equal(health.whatsapp, 'connected');
  assert.equal(new Date(health.beat_at).toISOString(), '2026-12-15T15:00:00.000Z');
});

test('apagar: forget leva a fila, a conversa e o uso da pessoa', async t => {
  const { db, a, la, queue } = await setup(t);
  await turn(queue, 'wamid.1', phoneA, { usage: { audios: 0, seconds: 0, texts: 1, cost_micros: 1 }, outbox: [{ kind: 'text', text: 'ok' }] });
  await queue.receive('wamid.2', phoneA, text('again'));
  await db.rpc('go_sotaque_forget', { p_person: a.id });
  for (const table of ['messages', 'conversations', 'jobs', 'outbox', 'usage', 'memories', 'assessments']) {
    assert.deepEqual(await db.sql(`select 1 from public.go_sotaque_${table} where learner_id = $1`, [la.id]), [], table);
  }
  const id = await queue.enqueue('forget_files', null, { prefixes: [`aluno/${a.id}/`] });
  assert.equal((await queue.claim({ limit: 5 }))[0].id, id);
});

test('segurança: fila e saúde não respondem sem a chave', async t => {
  const { db } = await setup(t);
  assert.deepEqual(await db.withoutKey.rpc('go_sotaque_receive', { p_wa_id: 'w', p_phone: phoneA, p_payload: text('x') }), { job_id: null, duplicate: false, unknown: true });
  await assert.rejects(db.withoutKey.rpc('go_sotaque_health_beat', { p: { whatsapp: 'connected' } }));
  assert.deepEqual(await db.withoutKey.rpc('go_sotaque_claim', { p_worker: 'x', p_limit: 5, p_lease_seconds: 60 }), []);
  const open = await db.sql("select relname from pg_class where relname like 'go_sotaque_%' and relkind = 'r' and not relrowsecurity");
  assert.deepEqual(open, []);
});
