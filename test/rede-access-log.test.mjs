import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeAccessLog } from '../rede/access-log.mjs';

const person = '11111111-1111-4111-8111-111111111111';
const recorder = (fail = false) => {
  const calls = [];
  return { calls, rpc: async (name, args = {}) => { calls.push([name, args]); if (fail) throw new Error('fora do ar'); return 3; } };
};

test('acessos: a mesma pessoa no mesmo IP grava uma vez por hora', async () => {
  let at = Date.parse('2026-12-11T10:05:00Z');
  const db = recorder(), log = makeAccessLog({ db, now: () => at });
  await log.note(person, '203.0.113.7');
  await log.note(person, '203.0.113.7');
  assert.deepEqual(db.calls, [['go_rede_access_note', { p_person: person, p_ip: '203.0.113.7' }]]);
  await log.note(person, '2001:db8::1');
  at = Date.parse('2026-12-11T11:00:00Z');
  await log.note(person, '203.0.113.7');
  assert.equal(db.calls.length, 3);
});

test('acessos: o que não é IP não é gravado, e uma falha não chega à pessoa', async t => {
  const spoken = t.mock.method(console, 'error', () => {});
  const quiet = recorder();
  for (const ip of ['', 'unknown', '999.1.1.1', "1.1.1.1'; drop"]) await makeAccessLog({ db: quiet }).note(person, ip);
  assert.deepEqual(quiet.calls, []);
  const broken = recorder(true), log = makeAccessLog({ db: broken });
  await log.note(person, '203.0.113.7');
  await log.note(person, '203.0.113.7');
  assert.equal(broken.calls.length, 2, 'depois de uma falha, tenta de novo');
  assert.equal(spoken.mock.callCount(), 2);
  assert.ok(!spoken.mock.calls[0].arguments.join(' ').includes('203.0.113.7'), 'o IP não vai para o registro do servidor');
});

test('acessos: a limpeza roda no máximo uma vez por dia e não derruba o cron', async t => {
  t.mock.method(console, 'error', () => {});
  let at = Date.parse('2026-12-11T10:00:00Z');
  const db = recorder(), log = makeAccessLog({ db, now: () => at });
  await log.purgeIfDue();
  at += 23 * 3600_000;
  await log.purgeIfDue();
  assert.equal(db.calls.length, 1);
  at += 3600_000;
  await log.purgeIfDue();
  assert.equal(db.calls.length, 2);
  await makeAccessLog({ db: recorder(true), now: () => at }).purgeIfDue();
});
