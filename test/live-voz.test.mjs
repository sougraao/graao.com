// Lives: a voz do SuperChat é gerada no servidor (OpenAI) para tocar dentro do OBS, uma vez por SuperChat, e entra no consumo de IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { speak } from '../openai-media.mjs';

async function start(t) {
  const calls = [];
  const speech = async (connection, { text, voice }) => {
    calls.push({ text, voice });
    connection.onUsage?.({ model: 'gpt-4o-mini-tts', usage: { input_tokens: 20, output_tokens: 200 }, ms: 5 });
    return Buffer.from('ID3-audio-falso');
  };
  const { server, host } = makeServer({ allowLocalAccess: true, auth: null, dbPath: ':memory:', port: 0, socialScheduler: false, openAISecret: 'live-voz-test-secret-32-chars!!!!', mediaAI: { speech } });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => { server.closeAllConnections?.(); return new Promise(resolve => server.close(resolve)); });
  const base = `http://${host}:${server.address().port}`;
  const send = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    const buffer = Buffer.from(await r.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buffer.toString()); } catch { /* audio or HTML */ }
    return { status: r.status, body: json, buffer, type: r.headers.get('content-type') || '' };
  };
  const action = payload => send('/api/action?workspace=demo', payload);
  const state = async () => (await send('/api/state?workspace=demo')).body.state;
  const created = await action({ type: 'save', key: 'liveSessions', data: {
    title: 'Live com voz', youtubeUrl: 'dQw4w9WgXcQ', status: 'live', active: true,
    overlay: { tts: { enabled: true, engine: 'openai', voice: 'nova', minAmount: 10, template: '{nome} mandou {valor}: {mensagem}' } }
  } });
  const liveId = created.body.id;
  const secret = (await state()).liveSessions.find(row => row.id === liveId).overlay.secret;
  return { send, action, state, liveId, secret, calls };
}

test('A voz do SuperChat é gerada uma vez no servidor, toca no OBS e entra no consumo de IA', async t => {
  const { send, action, state, liveId, secret, calls } = await start(t);
  const sc = await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Ana', amount: 20, message: 'Que aula boa' } });

  const voice = `/api/live/overlay-voice/demo/${liveId}/${sc.body.id}?secret=${secret}`;
  const first = await send(voice);
  assert.equal(first.status, 200);
  assert.match(first.type, /audio\/mpeg/);
  assert.equal(first.buffer.toString(), 'ID3-audio-falso');
  assert.deepEqual(calls, [{ text: 'Ana mandou R$ 20,00: Que aula boa', voice: 'nova' }]);

  assert.equal((await send(voice)).status, 200);
  assert.equal(calls.length, 1, 'o replay usa o mesmo áudio');

  const ledger = (await state()).ai.ledger.filter(row => row.kind === 'live-voice');
  assert.equal(ledger.length, 1);
  assert.ok(ledger[0].cost > 0);

  assert.equal((await send(`/api/live/overlay-voice/demo/${liveId}/${sc.body.id}?secret=errada`)).status, 403);
  const small = await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Bia', amount: 5, message: 'Oi' } });
  assert.equal((await send(`/api/live/overlay-voice/demo/${liveId}/${small.body.id}?secret=${secret}`)).status, 404, 'abaixo do valor mínimo da voz');

  const sample = await send(`/api/live/overlay-voice/demo/${liveId}/teste?secret=${secret}&voice=onyx`);
  assert.equal(sample.status, 200);
  assert.equal(calls.at(-1).voice, 'onyx');

  const overlay = await send(`/overlay/demo/${liveId}?secret=${secret}`);
  assert.match(overlay.buffer.toString(), /overlay-voice/);
});

test('Com a voz do computador, o servidor não gera áudio', async t => {
  const { send, action, liveId, secret, calls } = await start(t);
  await action({ type: 'save', key: 'liveSessions', id: liveId, data: { overlay: { tts: { enabled: true, engine: 'browser', minAmount: 1 } } } });
  const sc = await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Caio', amount: 30, message: 'Oi' } });
  assert.equal((await send(`/api/live/overlay-voice/demo/${liveId}/${sc.body.id}?secret=${secret}`)).status, 409);
  assert.equal(calls.length, 0);
});

test('A chave da voz vem de quem salvou, nunca do que a tela manda', async t => {
  const { action, state, liveId } = await start(t);
  await action({ type: 'save', key: 'liveSessions', id: liveId, data: { voiceKey: { session: 'invasor', user: '', agency: 'outra' } } });
  const live = (await state()).liveSessions.find(row => row.id === liveId);
  assert.notEqual(live.voiceKey?.session, 'invasor');
});

test('speak pede MP3 à OpenAI com a voz escolhida e mede o uso', async () => {
  let sent;
  const usage = [];
  const request = async (url, init) => { sent = { url, body: JSON.parse(init.body), auth: init.headers.Authorization }; return new Response(Buffer.from('mp3'), { status: 200 }); };
  const audio = await speak({ apiKey: 'sk-teste', request, onUsage: call => usage.push(call) }, { text: 'Olá, live!', voice: 'coral' });
  assert.equal(audio.toString(), 'mp3');
  assert.equal(sent.url, 'https://api.openai.com/v1/audio/speech');
  assert.equal(sent.auth, 'Bearer sk-teste');
  assert.equal(sent.body.model, 'gpt-4o-mini-tts');
  assert.equal(sent.body.voice, 'coral');
  assert.equal(sent.body.response_format, 'mp3');
  assert.equal(usage[0].model, 'gpt-4o-mini-tts');
  assert.ok(usage[0].usage.output_tokens > 0);
});
