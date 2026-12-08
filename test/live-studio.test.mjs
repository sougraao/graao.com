import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { signBody } from '../abacatepay.mjs';
import { saveFiscal } from './helpers/fiscal.mjs';

const KEY_SHOP = 'abc_dev_shopkey_0000bbbb';

function fakeAbacate() {
  const products = new Map();
  let seq = 0;
  const ok = data => new Response(JSON.stringify({ data, error: null, success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const bad = (status, error) => new Response(JSON.stringify({ data: null, error, success: false }), { status });
  async function request(url, init = {}) {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : null;
    const auth = init.headers?.Authorization || '';
    if (auth !== `Bearer ${KEY_SHOP}`) return bad(401, 'Invalid or inactive API key');
    if (u.pathname === '/v2/stores/get') return ok({ id: 'store_1', name: 'Canal Studio', balance: 0 });
    if (u.pathname === '/v2/products/create') {
      if (products.has(body.externalId)) return bad(400, 'Product already exists');
      products.set(body.externalId, body);
      return ok({ id: `prod_${++seq}`, ...body, status: 'ACTIVE' });
    }
    if (u.pathname === '/v2/checkouts/create') {
      if (!products.has(body.items[0].id)) return bad(400, 'Product not found');
      const id = `bill_${++seq}`;
      return ok({ id, url: `https://app.abacatepay.com/pay/${id}`, status: 'PENDING', devMode: true, amount: products.get(body.items[0].id).price, externalId: body.externalId });
    }
    return bad(404, 'Not found');
  }
  return { request, products };
}

async function start(t) {
  const gateway = fakeAbacate();
  const { server, host } = makeServer({
    allowLocalAccess: true,
    auth: null,
    dbPath: ':memory:',
    port: 0,
    socialScheduler: false,
    openAISecret: 'live-studio-test-secret-32-chars!!',
    abacatePayRequest: gateway.request
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => {
    server.closeAllConnections?.();
    return new Promise(resolve => server.close(resolve));
  });
  const base = `http://${host}:${server.address().port}`;
  const send = async (path, body, headers = {}) => {
    const r = await fetch(base + path, body === undefined
      ? { headers }
      : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify(body) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* HTML or SSE */ }
    return { status: r.status, body: json, text, headers: r.headers };
  };
  const hook = async (webhookUrl, secret, event) => {
    const raw = JSON.stringify(event);
    const r = await fetch(`${webhookUrl}?webhookSecret=${secret}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': signBody(raw) },
      body: raw
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const action = payload => send('/api/action?workspace=demo', payload);
  const state = async () => (await send('/api/state?workspace=demo')).body.state;
  return { base, send, hook, action, state, gateway };
}

test('Sub-account creates YouTube Live, on-screen dynamic QR code, and OBS overlays with secret checks', async t => {
  const { base, send, action, state } = await start(t);

  // Invalid YouTube URL is rejected.
  const badUrl = await action({
    type: 'save',
    key: 'liveSessions',
    data: { title: 'Live Teste', youtubeUrl: 'https://example.com/not-youtube' }
  });
  assert.equal(badUrl.status, 400);

  // Valid YouTube live created.
  const created = await action({
    type: 'save',
    key: 'liveSessions',
    data: {
      title: 'Aula ao Vivo de Vendas',
      youtubeUrl: 'https://www.youtube.com/live/dQw4w9WgXcQ',
      host: 'Luiz',
      minAmount: 10,
      status: 'live',
      active: true
    }
  });
  assert.equal(created.status, 200);
  const liveId = created.body.id;
  let s = await state();
  const live = s.liveSessions.find(row => row.id === liveId);
  assert.equal(live.title, 'Aula ao Vivo de Vendas');
  assert.match(live.overlay.secret, /^[0-9a-f]{32}$/);

  // 1-click dynamic QR linked to live.
  const qrRes = await action({
    type: 'live-qr-create',
    id: liveId,
    data: { liveId, name: 'QR SuperChat Aula' }
  });
  assert.equal(qrRes.status, 200);
  const qrId = qrRes.body.id;
  s = await state();
  assert.equal(s.liveSessions.find(row => row.id === liveId).qr.qrId, qrId);
  assert.equal(s.qrCodes.find(row => row.id === qrId).type, 'live');

  // Dynamic QR scan redirects to /ao-vivo/demo/<liveId> and records scan.
  const scanRes = await fetch(`${base}/q/demo/${qrId}`, { redirect: 'manual' });
  assert.equal(scanRes.status, 302);
  assert.equal(scanRes.headers.get('location'), `${base}/ao-vivo/demo/${liveId}`);
  s = await state();
  assert.equal(s.qrCodes.find(row => row.id === qrId).scans, 1);

  // Wrong secret returns 403; valid secret returns OBS overlay HTML + SVG QR.
  const badOv = await send(`/overlay/demo/${liveId}?secret=wrong`);
  assert.equal(badOv.status, 403);
  const okOv = await send(`/overlay/demo/${liveId}?secret=${live.overlay.secret}`);
  assert.equal(okOv.status, 200);
  assert.match(okOv.text, /<svg[^>]+role="img"/);
  assert.match(okOv.text, /EventSource/);

  // Public page embeds YouTube video ID and PIX SuperChat form.
  const pub = await send(`/ao-vivo/demo/${liveId}`);
  assert.equal(pub.status, 200);
  assert.match(pub.text, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);

  // Secret rotation invalidates old overlay URL.
  const rot = await action({ type: 'live-overlay-control', id: liveId, data: { liveId, action: 'rotate-secret' } });
  assert.equal(rot.status, 200);
  assert.equal((await send(`/overlay/demo/${liveId}?secret=${live.overlay.secret}`)).status, 403);
  s = await state();
  const nextSecret = s.liveSessions.find(row => row.id === liveId).overlay.secret;
  assert.equal((await send(`/api/live/overlay-state/demo/${liveId}?secret=${nextSecret}`)).status, 200);
});

test('SuperChat queue controls, AbacatePay PIX settlement, CRM tagging, and SSE real-time push work end to end', async t => {
  const { base, send, hook, action, state } = await start(t);

  // Setup AbacatePay on the sub-account.
  await action(saveFiscal);
  const connected = await send('/api/abacatepay/workspace/connect?workspace=demo', { apiKey: KEY_SHOP });
  assert.equal(connected.status, 200);
  assert.equal(connected.body.connected, true);

  // Create live.
  const created = await action({
    type: 'save',
    key: 'liveSessions',
    data: { title: 'Live AbacatePay PIX', youtubeUrl: 'dQw4w9WgXcQ', status: 'live', active: true, minAmount: 5 }
  });
  const liveId = created.body.id;
  let s = await state();
  const secret = s.liveSessions.find(row => row.id === liveId).overlay.secret;

  // Open SSE stream to verify instant push.
  const controller = new AbortController();
  const sseRes = await fetch(`${base}/api/live/overlay-stream/demo/${liveId}?secret=${secret}`, { signal: controller.signal });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  const readEvent = () => {
    let timer;
    return Promise.race([
      (async () => {
        let acc = '';
        while (!acc.includes('\n\n')) {
          const { value, done } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
        }
        clearTimeout(timer);
        return acc;
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('SSE read timeout')), 3000); })
    ]);
  };
  let manualScId = '';
  try {
    const firstEvent = await readEvent();
    assert.match(firstEvent, /^data: /);

    // Manual test SuperChat enters overlay + tags CRM contact + triggers SSE push.
    const manual = await action({
      type: 'live-superchat-create',
      id: liveId,
      data: { liveId, authorName: 'Carlos Teste', authorEmail: 'carlos@live.com', amount: 25, message: 'Salve!', source: 'manual', pin: true }
    });
    assert.equal(manual.status, 200);
    manualScId = manual.body.id;
    const pushedEvent = await readEvent();
    assert.match(pushedEvent, /Carlos Teste/);
  } finally {
    await reader.cancel().catch(() => {});
    controller.abort();
  }

  // Pause & clear controls update overlay snapshot + delta mark.
  const snap1 = await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}`);
  assert.equal(snap1.body.alerts.length, 1);
  assert.equal(snap1.body.pinned.id, manualScId);
  const unchanged = await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}&mark=${snap1.body.mark}`);
  assert.equal(unchanged.body.unchanged, true);

  await action({ type: 'live-overlay-control', id: liveId, data: { liveId, action: 'toggle-pause' } });
  await action({ type: 'live-overlay-control', id: liveId, data: { liveId, action: 'clear-screen' } });
  const snap2 = await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}`);
  assert.equal(snap2.body.paused, true);
  assert.equal(snap2.body.pinned, null);
  assert.equal(snap2.body.alerts.length, 0);

  // Visitor sends public PIX SuperChat checkout.
  const pixCheckout = await send(`/api/live/demo/${liveId}/superchat`, {
    name: 'Marina PIX',
    email: 'marina@pix.com',
    amount: 50,
    message: 'Excelente explicação!'
  });
  assert.equal(pixCheckout.status, 201);
  assert.match(pixCheckout.body.payUrl, /^https:\/\/app\.abacatepay\.com\/pay\/bill_/);

  // Pending PIX SuperChat is NOT in overlay alerts before payment confirms.
  s = await state();
  const scPending = s.liveSuperchats.find(row => row.id === pixCheckout.body.superchatId);
  assert.equal(scPending.status, 'pending');
  const inv = s.invoices.find(row => row.id === scPending.invoiceId);
  assert.equal(inv.liveSuperchat.liveId, liveId);
  const marina = s.contacts.find(row => row.email === 'marina@pix.com');
  assert.ok(marina.tags.includes('live-superchat'));
  const beforePay = await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}`);
  assert.equal(beforePay.body.alerts.some(a => a.id === scPending.id), false);

  // Signed AbacatePay webhook settles invoice + flips SuperChat to paid + updates overlay!
  const paidWebhook = {
    id: 'log_live_1',
    event: 'checkout.completed',
    apiVersion: 2,
    devMode: true,
    data: {
      checkout: { id: inv.payment.checkoutId, frequency: 'ONE_TIME', status: 'PAID', paidAmount: 5000, receiptUrl: 'https://app.abacatepay.com/receipt/live1' },
      payerInformation: { method: 'PIX' }
    }
  };
  const hookRes = await hook(connected.body.webhookUrl, connected.body.webhookSecret, paidWebhook);
  assert.equal(hookRes.status, 200);
  assert.equal(hookRes.body.handled, true);

  s = await state();
  assert.equal(s.liveSuperchats.find(row => row.id === scPending.id).status, 'paid');
  assert.equal(s.invoices.find(row => row.id === inv.id).status, 'Paid');
  const afterPay = await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}`);
  assert.equal(afterPay.body.alerts.length, 1);
  assert.equal(afterPay.body.alerts[0].authorName, 'Marina PIX');
  assert.equal(afterPay.body.alerts[0].amount, 50);
});

test('Overlay custom audio, visual/tiers editor, goal, ranking, public poll voting, raffle and showcase work end to end', async t => {
  const { send, action, state } = await start(t);

  // Upload a valid tiny WAV audio file into Mídia Drive.
  const wavHeader = Buffer.from('524946462400000057415645666d7420100000000100010044ac000088580100020010006461746100000000', 'hex');
  const wavRes = await action({
    type: 'save',
    key: 'files',
    data: { name: 'alerta.wav', data: `data:audio/wav;base64,${wavHeader.toString('base64')}` }
  });
  assert.equal(wavRes.status, 200);
  const audioFileId = wavRes.body.id;

  // Create a product for live showcase.
  const prodRes = await action({
    type: 'save',
    key: 'products',
    data: { name: 'Mentoria Ao Vivo', price: 297, description: 'Acesso imediato', kind: 'One time', active: true }
  });
  assert.equal(prodRes.status, 200);
  const productId = prodRes.body.id;

  // Create Live with full overlay customization (sound, TTS, style, tiers, goal, ranking).
  const created = await action({
    type: 'save',
    key: 'liveSessions',
    data: {
      title: 'Live Completa Interativa',
      youtubeUrl: 'jfKfPfyJRdk',
      status: 'live',
      active: true,
      overlay: {
        theme: 'glass',
        sound: { preset: 'custom', fileId: audioFileId, volume: 120 },
        tts: { enabled: true, minAmount: 20, rate: 1.1, pitch: 1.0, template: '{nome} mandou {valor}: {mensagem}' },
        style: { scale: 1.15, radius: 22, opacity: 0.9, blur: 18, bgColor: '#111827', animation: 'pop', pinnedTag: 'Pergunta Top' },
        tiers: [
          { minAmount: 10, label: 'Apoio', color: '#25bfff', bgColor: '#0e1726', soundPreset: 'coin', confetti: false, extraSec: 2 },
          { minAmount: 50, label: 'VIP', color: '#ffd52a', bgColor: '#1f1606', soundPreset: 'fanfare', confetti: true, extraSec: 4 }
        ]
      },
      goal: { enabled: true, title: 'Meta PIX', target: 200, currentManual: 50, autoIncludeSuperchats: true, unit: 'brl', position: 'top-left' },
      ranking: { enabled: true, title: 'Top Apoiadores', limit: 3, position: 'top-right', showTotal: true }
    }
  });
  assert.equal(created.status, 200);
  const liveId = created.body.id;
  let s = await state();
  const secret = s.liveSessions.find(row => row.id === liveId).overlay.secret;

  // Serve custom WAV audio through overlay audio endpoint.
  const audioOk = await send(`/api/live/overlay-audio/demo/${liveId}/${audioFileId}?secret=${secret}`);
  assert.equal(audioOk.status, 200);
  assert.equal(audioOk.headers.get('content-type'), 'audio/wav');
  assert.equal((await send(`/api/live/overlay-audio/demo/${liveId}/${audioFileId}?secret=wrong`)).status, 403);

  // Preview flag adds preview shell; OBS clean URL stays transparent without preview bar.
  const ovPreview = await send(`/overlay/demo/${liveId}?secret=${secret}&preview=1`);
  assert.match(ovPreview.text, /is-preview/);
  const ovClean = await send(`/overlay/demo/${liveId}?secret=${secret}`);
  assert.doesNotMatch(ovClean.text, /<body[^>]*is-preview/);

  // Create SuperChats to test Goal aggregation & Top Supporters ranking.
  await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'João', amount: 30, message: 'Oi!', source: 'pix' } });
  await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'Maria', amount: 70, message: 'Top!', source: 'pix' } });
  await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName: 'João', amount: 20, message: 'Mais um!', source: 'pix' } });

  // Open a live Poll and accept public votes.
  const pollRes = await action({
    type: 'live-poll-save',
    id: liveId,
    data: {
      liveId,
      enabled: true,
      status: 'open',
      question: 'Qual bônus vocês querem?',
      options: [{ id: 'a', label: 'Planilha' }, { id: 'b', label: 'Template' }]
    }
  });
  assert.equal(pollRes.status, 200);

  const vote1 = await send(`/api/live/demo/${liveId}/vote`, { optionId: 'b' });
  assert.equal(vote1.status, 200);
  assert.equal(vote1.body.poll.totalVotes, 1);
  assert.equal(vote1.body.poll.options[1].pct, 100);

  // Link Showcase via 1-click Payment Link creation for Product.
  const linkRes = await action({ type: 'live-payment-link-create', id: liveId, data: { liveId, productId } });
  assert.equal(linkRes.status, 200);
  const paymentLinkId = linkRes.body.id;

  // Draw Raffle winner and inspect full overlay snapshot.
  const drawRes = await action({
    type: 'live-raffle-draw',
    id: liveId,
    data: { liveId, config: { source: 'all_superchats', minAmount: 20 } }
  });
  assert.equal(drawRes.status, 200);
  assert.ok(['João', 'Maria'].includes(drawRes.body.id.name));

  const snap = await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}`);
  assert.equal(snap.status, 200);
  assert.equal(snap.body.goal.current, 170); // 50 manual + (30 + 70 + 20)
  assert.equal(snap.body.goal.percent, 85);
  assert.equal(snap.body.ranking.items[0].name, 'Maria');
  assert.equal(snap.body.ranking.items[0].total, 70);
  assert.equal(snap.body.ranking.items[1].name, 'João');
  assert.equal(snap.body.ranking.items[1].total, 50);
  assert.equal(snap.body.poll.totalVotes, 1);
  assert.equal(snap.body.showcase.enabled, true);
  assert.match(snap.body.showcase.url, new RegExp(`/pagar/demo/${paymentLinkId}$`));
  assert.equal(snap.body.sound.preset, 'custom');
  assert.equal(snap.body.tts.enabled, true);
  assert.equal(snap.body.tiers.length, 2);

  // Public page renders goal, showcase, poll, and ranking.
  const pubPage = await send(`/ao-vivo/demo/${liveId}`);
  assert.equal(pubPage.status, 200);
  assert.match(pubPage.text, /Meta PIX/);
  assert.match(pubPage.text, /Mentoria Ao Vivo/);
  assert.match(pubPage.text, /Qual bônus vocês querem\?/);

  // Clear raffle winner works.
  await action({ type: 'live-raffle-clear', id: liveId, data: { liveId } });
  const snapCleared = await send(`/api/live/overlay-state/demo/${liveId}?secret=${secret}`);
  assert.equal(snapCleared.body.raffle.lastWinner, null);
});
