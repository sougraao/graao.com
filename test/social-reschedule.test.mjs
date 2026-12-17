import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blank, execute } from '../model.mjs';
import { reschedulePost } from '../social-model.mjs';

const day = 864e5;
const ahead = days => new Date(Math.floor((Date.now() + days * day) / 60_000) * 60_000).toISOString();
const ctx = { add: (s, key, row) => { const item = { id: randomUUID(), ...row }; s[key].push(item); return item; }, now: () => new Date().toISOString(), actor: 'Bia' };

function workspace() {
  const s = blank('Cliente');
  s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }];
  return s;
}
const make = (s, mode) => execute(s, { type: 'social-post', actor: 'Bia', data: { mode, summary: 'Olá', accountIds: ['a1'], scheduleDate: ahead(5) } });
const find = (s, id) => s.socialPosts.find(post => post.id === id);

test('rascunho remarcado continua rascunho, com a data nova', () => {
  const s = workspace(), id = make(s, 'draft'), date = ahead(8);
  assert.equal(reschedulePost(s, id, date, ctx), 'moved');
  assert.equal(find(s, id).status, 'draft');
  assert.equal(find(s, id).scheduleDate, date);
});

test('post agendado remarcado continua agendado', () => {
  const s = workspace(), id = make(s, 'schedule'), date = ahead(9);
  assert.equal(find(s, id).status, 'scheduled');
  assert.equal(reschedulePost(s, id, date, ctx), 'moved');
  assert.equal(find(s, id).status, 'scheduled');
  assert.equal(find(s, id).scheduleDate, date);
});

test('post publicado não muda', () => {
  const s = workspace(), id = make(s, 'schedule'), before = find(s, id).scheduleDate;
  find(s, id).status = 'published';
  assert.equal(reschedulePost(s, id, ahead(9), ctx), 'published');
  assert.equal(find(s, id).scheduleDate, before);
});

test('mesma data devolve same', () => {
  const s = workspace(), id = make(s, 'draft');
  assert.equal(reschedulePost(s, id, find(s, id).scheduleDate, ctx), 'same');
});

test('id inexistente devolve missing', () => {
  assert.equal(reschedulePost(workspace(), 'nada', ahead(3), ctx), 'missing');
});

test('post recorrente remarcado continua se repetindo', () => {
  const s = workspace();
  const id = execute(s, { type: 'social-post', actor: 'Bia', data: { mode: 'schedule', summary: 'Bom dia', accountIds: ['a1'], scheduleDate: ahead(5), recurrence: { freq: 'daily', interval: 1 } } });
  assert.equal(find(s, id).recurrence?.freq, 'daily');
  const date = ahead(7);
  assert.equal(reschedulePost(s, id, date, ctx), 'moved');
  assert.equal(find(s, id).recurrence?.freq, 'daily');
  assert.equal(find(s, id).scheduleDate, date);
});
