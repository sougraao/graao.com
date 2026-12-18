import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';

const act = (s, type, id, data = {}) => execute(s, { type, id, data }, { workspace: 'demo' });
const DAY = 864e5;

function scheduled(s) {
  execute(s, { type: 'save', key: 'contacts', data: { name: 'Ana Silva', email: 'ana@exemplo.com' } });
  const id = execute(s, { type: 'save', key: 'emailCampaigns', data: { name: 'Promo', subject: 'Oi', blocks: [{ type: 'text', text: 'Olá' }], audience: { mode: 'all' } } });
  act(s, 'email-campaign-schedule', id, { at: new Date(Date.now() + DAY).toISOString() });
  return id;
}

test('A scheduled campaign moves to a new instant', () => {
  const s = blank();
  const id = scheduled(s);
  const at = new Date(Date.now() + 2 * DAY).toISOString();
  const out = act(s, 'email-campaign-reschedule', id, { at });
  const row = s.emailCampaigns.find(r => r.id === id);
  assert.equal(out.scheduledAt, at);
  assert.equal(row.scheduledAt, at);
  assert.equal(row.status, 'scheduled');
});

test('Only a scheduled campaign can be rescheduled', () => {
  const s = blank();
  const id = scheduled(s);
  const row = s.emailCampaigns.find(r => r.id === id);
  const at = new Date(Date.now() + 2 * DAY).toISOString();
  for (const status of ['draft', 'sending', 'sent']) {
    row.status = status;
    assert.throws(() => act(s, 'email-campaign-reschedule', id, { at }), e => e.status === 409 && e.message === 'Só uma campanha agendada pode ser remarcada.');
  }
});

test('The new instant follows the schedule limits', () => {
  const s = blank();
  const id = scheduled(s);
  const row = s.emailCampaigns.find(r => r.id === id);
  assert.throws(() => act(s, 'email-campaign-reschedule', id, { at: 'nunca' }), /^Error: Data de envio inválida\.$/);
  assert.throws(() => act(s, 'email-campaign-reschedule', id, { at: new Date(Date.now() + 366 * DAY).toISOString() }), /^Error: Agende para no máximo um ano à frente\.$/);
  assert.equal(row.status, 'scheduled');
});

test('Rescheduling needs a new date', () => {
  const s = blank();
  const id = scheduled(s);
  const before = s.emailCampaigns.find(r => r.id === id).scheduledAt;
  for (const data of [{}, { at: '' }, undefined]) {
    assert.throws(() => execute(s, { type: 'email-campaign-reschedule', id, data }, { workspace: 'demo' }), e => e.status === 400 && e.message === 'Escolha a nova data de envio.');
  }
  assert.equal(s.emailCampaigns.find(r => r.id === id).scheduledAt, before);
});

test('Remarcar para um instante que já passou é recusado e não dispara o envio', () => {
  const s = blank();
  const id = scheduled(s);
  const row = s.emailCampaigns.find(r => r.id === id), before = row.scheduledAt;
  assert.throws(() => act(s, 'email-campaign-reschedule', id, { at: new Date(Date.now() - DAY).toISOString() }), /futuro/);
  assert.equal(row.scheduledAt, before);
  assert.equal(row.status, 'scheduled');
});
