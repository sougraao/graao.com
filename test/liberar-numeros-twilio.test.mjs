import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseNumbers } from '../scripts/liberar-numeros-twilio.mjs';

// A telefonia saiu do graao: o script percorre as subcontas, lista os números comprados na Twilio e,
// com --aplicar, libera cada um. O estado das subcontas não muda.
const env = { TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'segredo' };
const states = {
  agency: { profile: { name: 'Agência' } },
  demo: { profile: { name: 'Demo' }, phone: { numbers: [{ id: 'n1', number: '+551140001000', sid: 'PN111' }] } },
  loja: { profile: { name: 'Loja' }, phone: { numbers: [{ id: 'n2', number: '+551140002000', sid: 'PN222' }] } },
  vazia: { profile: { name: 'Vazia' } }
};
const store = { list: async () => Object.keys(states).map(id => ({ id, name: states[id].profile.name })), load: async id => structuredClone(states[id]) };
const fakeRequest = status => {
  const calls = [];
  const request = async (url, options) => { calls.push({ url, ...options }); return { ok: status < 300, status }; };
  return { calls, request };
};

test('a prévia lista os dois números e não faz nenhum DELETE', async () => {
  const { calls, request } = fakeRequest(204);
  const rows = await releaseNumbers({ store, request, env, apply: false });
  assert.deepEqual(rows.map(row => [row.workspace, row.number, row.sid, row.released]),
    [['demo', '+551140001000', 'PN111', false], ['loja', '+551140002000', 'PN222', false]]);
  assert.equal(calls.length, 0);
});

test('com apply: true faz um DELETE por número na conta da Twilio e marca como liberado', async () => {
  const { calls, request } = fakeRequest(204);
  const rows = await releaseNumbers({ store, request, env, apply: true });
  assert.deepEqual(calls.map(call => [call.method, call.url]), [
    ['DELETE', 'https://api.twilio.com/2010-04-01/Accounts/AC123/IncomingPhoneNumbers/PN111.json'],
    ['DELETE', 'https://api.twilio.com/2010-04-01/Accounts/AC123/IncomingPhoneNumbers/PN222.json']]);
  assert.equal(calls[0].headers.Authorization, `Basic ${Buffer.from('AC123:segredo').toString('base64')}`);
  assert.deepEqual(rows.map(row => row.released), [true, true]);
  assert.deepEqual(states.demo.phone.numbers.length, 1, 'o estado da subconta não muda');
});

test('um 404 da Twilio conta como liberado (o número já tinha saído da conta)', async () => {
  const { request } = fakeRequest(404);
  const rows = await releaseNumbers({ store, request, env, apply: true });
  assert.deepEqual(rows.map(row => row.released), [true, true]);
});

test('um erro da Twilio deixa o número como não liberado, com o motivo', async () => {
  const { request } = fakeRequest(500);
  const rows = await releaseNumbers({ store, request, env, apply: true });
  assert.deepEqual(rows.map(row => [row.released, row.error]), [[false, 'Twilio respondeu 500'], [false, 'Twilio respondeu 500']]);
});

test('sem as variáveis de ambiente da Twilio o script para com o aviso', async () => {
  const { request } = fakeRequest(204);
  await assert.rejects(releaseNumbers({ store, request, env: { TWILIO_ACCOUNT_SID: 'AC123' }, apply: true }), /Defina TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN/);
  await assert.rejects(releaseNumbers({ store, request, env: {}, apply: false }), /Defina TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN/);
});
