// Lives: SuperChat de teste fora da arrecadação, estúdio e página pública que se atualizam sozinhos, overlay que volta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';

async function start(t) {
  const { server, host } = makeServer({ allowLocalAccess: true, auth: null, dbPath: ':memory:', port: 0, socialScheduler: false, openAISecret: 'live-falhas-test-secret-32-chars!!' });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => { server.closeAllConnections?.(); return new Promise(resolve => server.close(resolve)); });
  const base = `http://${host}:${server.address().port}`;
  const send = async (path, body) => {
    const r = await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* HTML */ }
    return { status: r.status, body: json, text };
  };
  const action = payload => send('/api/action?workspace=demo', payload);
  const state = async () => (await send('/api/state?workspace=demo')).body.state;
  const created = await action({ type: 'save', key: 'liveSessions', data: { title: 'Live de teste', youtubeUrl: 'dQw4w9WgXcQ', status: 'live', active: true, minAmount: 5, goal: { enabled: true, target: 100 }, ranking: { enabled: true } } });
  const liveId = created.body.id;
  const secret = (await state()).liveSessions.find(row => row.id === liveId).overlay.secret;
  return { base, send, action, state, liveId, secret };
}

test('SuperChat de teste toca no OBS mas não conta na arrecadação, no ranking, na meta, no sorteio nem no CRM', async t => {
  const { send, action, state, liveId, secret } = await start(t);
  const contactsBefore = (await state()).contacts.length;
  const fake = await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Teste', authorEmail: 'teste@exemplo.com', amount: 50, message: 'Só testando', test: true } });
  assert.equal(fake.status, 200);
  const real = await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Ana', authorEmail: 'ana@exemplo.com', amount: 20, message: 'Valeu!', source: 'manual' } });
  assert.equal(real.status, 200);

  const s = await state();
  assert.equal(s.liveSuperchats.find(row => row.id === fake.body.id).test, true);
  assert.equal(s.liveSuperchats.find(row => row.id === real.body.id).test, false);
  assert.equal(s.contacts.length, contactsBefore + 1, 'só o SuperChat real cria contato');

  const snap = (await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}`)).body;
  assert.ok(snap.alerts.some(row => row.id === fake.body.id && row.test === true), 'o teste ainda aparece como alerta no OBS');
  assert.equal(snap.goal.current, 20);
  assert.deepEqual(snap.ranking.items.map(row => row.name), ['Ana']);
  assert.equal(snap.raffle.eligibleCount, 1);

  const page = await send(`/ao-vivo/demo/${liveId}`);
  assert.doesNotMatch(page.text, /Só testando/);
  assert.match(page.text, /Valeu!/);
  assert.match(page.text, /class="lv-brand"><span>[^<]+<\/span>/, 'a página mostra o nome da subconta');
});

test('O estúdio recebe só o que mudou nas lives, pela marca', async t => {
  const { send, action, liveId } = await start(t);
  const first = await send('/api/live/panel?workspace=demo');
  assert.equal(first.status, 200);
  assert.ok(first.body.mark);
  assert.ok(first.body.state.liveSessions.some(row => row.id === liveId));
  assert.deepEqual(first.body.state.liveSuperchats, []);

  const same = await send(`/api/live/panel?workspace=demo&mark=${encodeURIComponent(first.body.mark)}`);
  assert.equal(same.body.state, undefined);

  await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Bia', amount: 10, message: 'Oi' } });
  const next = await send(`/api/live/panel?workspace=demo&mark=${encodeURIComponent(first.body.mark)}`);
  assert.notEqual(next.body.mark, first.body.mark);
  assert.equal(next.body.state.liveSuperchats.length, 1);
});

test('A página pública pergunta o que mudou sem expor a chave do OBS nem e-mails', async t => {
  const { send, action, liveId, secret } = await start(t);
  await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Caio', authorEmail: 'caio@exemplo.com', amount: 30, message: 'Boa live' } });
  const first = await send(`/api/live/public-state/demo/${liveId}`);
  assert.equal(first.status, 200);
  assert.equal(first.body.goal.current, 30);
  assert.equal(first.body.feed[0].authorName, 'Caio');
  assert.doesNotMatch(JSON.stringify(first.body), new RegExp(`${secret}|caio@exemplo`));

  const same = await send(`/api/live/public-state/demo/${liveId}?mark=${first.body.mark}`);
  assert.deepEqual(same.body, { mark: first.body.mark, unchanged: true });

  await action({ type: 'save', key: 'liveSessions', id: liveId, data: { active: false } });
  assert.equal((await send(`/api/live/public-state/demo/${liveId}`)).status, 404);
});

test('O overlay volta a se conectar sozinho e acelera as consultas enquanto está sem conexão', async t => {
  const { send, liveId, secret } = await start(t);
  const html = (await send(`/overlay/demo/${liveId}?secret=${secret}`)).text;
  assert.match(html, /function connectStream/);
  assert.match(html, /reconnectDelay/);
  const page = (await send(`/ao-vivo/demo/${liveId}`)).text;
  assert.match(page, /public-state/);
});
