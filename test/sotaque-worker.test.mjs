import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createTestRedeDb, founderCode } from './helpers/rede-db.mjs';
import { redeError } from '../rede/db.mjs';
import { makeLearners } from '../sotaque/learners.mjs';
import { makeQueue } from '../sotaque/queue.mjs';
import { readInbound } from '../sotaque/inbound.mjs';
import { createSotaqueWhatsApp } from '../sotaque/whatsapp.mjs';
import { createWorker } from '../sotaque/worker.mjs';
import { SAY } from '../sotaque/tutor.mjs';

const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(40, 2)]);
const SECRET = 's'.repeat(32);
const EVAL = {
  cefr: 'B1', confidence: 0.8, pillars: { grammar: 60, vocabulary: 62, comprehension: 70, naturalness: 55, pronunciation: null },
  correction: { said: 'I goed', better: 'I went', rule_pt: 'go é irregular: no passado vira went.', severity: 'precisão' }, reply_goal: 'ask more',
};
const authA = '5c34d555-7b3b-4d8c-8fe5-04875179bd90', authB = '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11';
const ana = { handle: 'ana.souza', name: 'Ana Souza', birth_date: '1990-05-20', terms_version: '2026-12' };
const bia = { ...ana, handle: 'bia', name: 'Bia Reis' };
const phoneA = '5599900000001', phoneB = '5599900000002', stranger = '5599900000009';

function fakeAI() {
  const calls = [];
  const ai = {
    async transcribe(args) { calls.push('transcribe'); return { text: 'I goed to the market', confidence: 0.9, seconds: args.seconds ?? 10, costMicros: 10 }; },
    async evaluate() { calls.push('evaluate'); return { evaluation: EVAL, costMicros: 20 }; },
    async reply() { calls.push('reply'); return { text: 'Nice! What did you buy?', costMicros: 30 }; },
    async speak() { calls.push('speak'); return { bytes: OGG, mime: 'audio/ogg', costMicros: 40 }; },
    async translate() { calls.push('translate'); return { text: 'Legal!', costMicros: 5 }; },
    async extractMemories() { calls.push('extractMemories'); return { items: [], costMicros: 0 }; },
  };
  return { ai, calls };
}

function fakeWA() {
  const sent = [], tried = [];
  const wa = {
    answer: () => ({ ok: true, uncertain: false }),
    async download(media) {
      if (media?.MediaKey === 'quebrado') throw Object.assign(new Error('gone'), { status: 404 });
      return { bytes: media?.MediaKey === 'vazio' ? Buffer.alloc(0) : OGG, mime: 'audio/ogg' };
    },
    async status() { return 'online'; },
  };
  const send = kind => async (to, body, extra) => {
    const item = { to, kind, ...(kind === 'text' ? { text: body } : { bytes: body, extra }) };
    tried.push(item);
    const answer = wa.answer(item);
    if (answer.ok) sent.push(item);
    return { id: answer.ok ? `out${tried.length}` : '', ...answer };
  };
  Object.assign(wa, { sendText: send('text'), sendAudio: send('audio'), sendImage: send('image') });
  return { wa, sent, tried };
}

function fakeR2() {
  const files = new Map();
  return {
    files,
    async put(key, bytes) { files.set(key, Buffer.from(bytes)); },
    async get(key) { return files.get(key) || null; },
    async removePrefix(prefix) { for (const key of [...files.keys()]) if (key.startsWith(prefix)) files.delete(key); },
  };
}

const quiet = () => {};

async function setup(t, { practicing = true, format = 'text' } = {}) {
  const db = await createTestRedeDb();
  t.after(() => db.close());
  const join = async (auth, p) => db.rpc('go_rede_person_create', { p_auth: auth, p, p_code: await founderCode(db), p_open: true });
  const [a, b] = [await join(authA, ana), await join(authB, bia)];
  const learners = makeLearners({ db });
  const { code } = await learners.startLink(a.id);
  await learners.claim(phoneA, `meu código é ${code}`);
  if (practicing) {
    await db.sql(`update public.go_sotaque_learners set state = '{"placement":{"step":"done","done":true}}'::jsonb,
      settings = settings || jsonb_build_object('format', $1::text) where person_id = $2`, [format, a.id]);
  }
  const make = (id, over = {}) => {
    const fakes = { ai: fakeAI(), wa: fakeWA(), r2: fakeR2(), ...over };
    const plain = makeQueue({ db: over.db || db, worker: id });
    const worker = createWorker({
      queue: over.queue ? over.queue(plain) : plain, learners, ai: fakes.ai.ai, wa: fakes.wa.wa, r2: fakes.r2,
      secret: SECRET, limits: {}, budgetMicros: 50_000_000, now: () => new Date(), log: quiet, workerId: id, ...over.options,
    });
    return { worker, ...fakes };
  };
  return { db, a, b, learners, code, make };
}

const event = ({ id, from = phoneA, text, audio, message, chat, fromMe = false, group = false }) => ({
  type: 'Message',
  event: {
    Info: { ID: id, Chat: chat || `${from}@s.whatsapp.net`, Sender: `${from}:12@s.whatsapp.net`, IsFromMe: fromMe, IsGroup: group, PushName: 'X' },
    Message: message || (text != null ? { conversation: text }
      : { audioMessage: { URL: 'https://mmg.whatsapp.net/v/x', directPath: '/v/x', mediaKey: 'chave', mimetype: 'audio/ogg; codecs=opus',
        fileEncSHA256: 'a', fileSHA256: 'b', fileLength: 1200, seconds: 8, ptt: true, ...audio } }),
  },
});

/** Roda o worker até a fila esvaziar (cada tick pega um job por aluno). */
async function drain(worker) {
  for (let i = 0; i < 20; i++) {
    const { processed, sent } = await worker.tick();
    if (!processed && !sent) return;
  }
}

test('entrada: lê texto, áudio e o resto, e ignora o que não é conversa', () => {
  const text = readInbound(event({ id: 'w1', text: 'hello' }));
  assert.deepEqual({ ...text, media: undefined }, { waId: 'w1', from: phoneA, kind: 'text', text: 'hello', media: undefined, seconds: 0, ignore: false });
  const audio = readInbound(event({ id: 'w2' }));
  assert.equal(audio.kind, 'audio');
  assert.equal(audio.seconds, 8);
  assert.deepEqual(Object.keys(audio.media).sort(), ['DirectPath', 'FileEncSHA256', 'FileLength', 'FileSHA256', 'MediaKey', 'Mimetype', 'URL']);
  assert.equal(readInbound(event({ id: 'w3', message: { stickerMessage: { mimetype: 'image/webp' } } })).kind, 'other');
  assert.equal(readInbound(event({ id: 'w4', message: { reactionMessage: { text: '👍' } } })).ignore, true);
  assert.equal(readInbound({ type: 'ReadReceipt', event: {} }), null);
  // número antigo sem o nono dígito: vem como o WhatsApp entrega
  assert.equal(readInbound(event({ id: 'w5', from: '550088887777', text: 'oi' })).from, '550088887777');
});

test('webhook: o mesmo evento 5 vezes gera 1 resposta', async t => {
  const { db, make } = await setup(t);
  const { worker, wa } = make('w1');
  for (let i = 0; i < 5; i++) assert.equal((await worker.webhook(SECRET, event({ id: 'wamid.1', text: 'I goed to the market' }))).status, 200);
  await drain(worker);
  assert.equal((await db.sql('select 1 from public.go_sotaque_jobs')).length, 1);
  assert.deepEqual(wa.sent.map(item => item.text), [SAY.correction(EVAL.correction), 'Nice! What did you buy?']);
  assert.ok(wa.sent.every(item => item.to === phoneA));
});

test('webhook: banco fora responde 503 e nada é enviado', async t => {
  const { make } = await setup(t);
  const down = { rpc: async () => { throw redeError(); } };
  const { worker, wa } = make('w1', { db: down });
  assert.equal((await worker.webhook(SECRET, event({ id: 'wamid.1', text: 'hello' }))).status, 503);
  assert.equal(wa.tried.length, 0);
});

test('segredo errado no webhook responde 401', async t => {
  const { db, make } = await setup(t);
  const { worker } = make('w1');
  assert.equal((await worker.webhook('errado', event({ id: 'wamid.1', text: 'hello' }))).status, 401);
  assert.equal((await worker.webhook('', event({ id: 'wamid.2', text: 'hello' }))).status, 401);
  assert.equal((await db.sql('select 1 from public.go_sotaque_messages')).length, 0);
});

test('worker morto entre gerar e enviar retoma sem duplicar', async t => {
  const { make } = await setup(t);
  const first = make('w1');
  await first.worker.webhook(SECRET, event({ id: 'wamid.1', text: 'I goed to the market' }));
  assert.equal((await first.worker.work()).processed, 1); // gerou e gravou; "morreu" antes de enviar
  assert.equal(first.wa.tried.length, 0);
  const second = make('w2');
  await drain(second.worker);
  await drain(first.worker);
  assert.equal(second.wa.sent.length, 2);
  assert.equal(first.wa.tried.length, 0);
});

test('envio incerto não repete', async t => {
  const { db, make } = await setup(t);
  const { worker, wa } = make('w1');
  wa.wa.answer = () => ({ ok: false, uncertain: true });
  await worker.webhook(SECRET, event({ id: 'wamid.1', text: 'I goed to the market' }));
  await drain(worker);
  await drain(worker);
  assert.equal(wa.tried.length, 2);
  assert.deepEqual((await db.sql('select status from public.go_sotaque_outbox')).map(row => row.status), ['uncertain', 'uncertain']);
});

test('envio recusado volta para a fila e sai depois, na ordem', async t => {
  const { db, make } = await setup(t);
  const { worker, wa } = make('w1');
  let refuse = true;
  wa.wa.answer = () => (refuse ? { ok: false, uncertain: false } : { ok: true, uncertain: false });
  await worker.webhook(SECRET, event({ id: 'wamid.1', text: 'I goed to the market' }));
  await drain(worker);
  assert.equal(wa.tried.length, 1); // o primeiro falhou; o segundo do mesmo aluno espera
  refuse = false;
  await db.sql('update public.go_sotaque_outbox set lease_until = null');
  await drain(worker);
  assert.deepEqual(wa.sent.map(item => item.text), [SAY.correction(EVAL.correction), 'Nice! What did you buy?']);
});

test('entrega: falha ao gravar o status de uma parte não prende as outras', async t => {
  const { db, make } = await setup(t);
  let failures = 1;
  const { worker, wa } = make('w1', { queue: plain => ({ ...plain,
    markOutbox: async (...args) => { if (failures-- > 0) throw Object.assign(new Error('banco lento'), { code: 'timeout' }); return plain.markOutbox(...args); } }) });
  await worker.webhook(SECRET, event({ id: 'wamid.1', text: 'I goed to the market' }));
  assert.equal((await worker.work()).processed, 1);
  await worker.deliver();
  assert.equal(wa.tried.length, 2); // a segunda parte foi tentada, não ficou presa em "enviando"
  assert.deepEqual((await db.sql('select status from public.go_sotaque_outbox order by seq')).map(row => row.status), ['sending', 'sent']);
});

test('entrega: resposta pronta não espera o turno lento de outro job', async t => {
  const { db, make } = await setup(t);
  let open;
  const gate = new Promise(resolve => { open = resolve; });
  const r2 = { ...fakeR2(), removePrefix: () => gate };
  const { worker, wa } = make('w1', { r2, options: { tickMs: 10, housekeepingMs: 60000 } });
  await db.rpc('go_sotaque_enqueue', { p_kind: 'forget_files', p_learner: null, p_payload: { prefixes: ['aluno/x/'] }, p_run_after: null });
  await worker.webhook(SECRET, event({ id: 'wamid.1', text: 'I goed to the market' }));
  worker.start();
  t.after(async () => { open(); await worker.stop(); });
  const until = Date.now() + 4000;
  while (wa.sent.length < 2 && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(wa.sent.length, 2); // saiu com o job lento ainda rodando
});

test('número desconhecido recebe o aviso uma vez por dia', async t => {
  const { db, make } = await setup(t);
  const { worker, wa } = make('w1');
  for (const id of ['u1', 'u2', 'u3']) assert.equal((await worker.webhook(SECRET, event({ id, from: stranger, text: 'oi' }))).status, 200);
  assert.deepEqual(wa.sent, [{ to: stranger, kind: 'text', text: SAY.unknown }]);
  assert.match(SAY.unknown, /graao\.com\/sotaque/);
  assert.equal((await db.sql('select 1 from public.go_sotaque_jobs')).length, 0);
  // O aviso do dia usa o mesmo hash do número que go_sotaque_link_claim e go_sotaque_forget: uma linha só por número.
  const [row] = await db.sql('select phone_hash from public.go_sotaque_unknown_numbers');
  assert.equal(row.phone_hash, createHash('sha256').update(stranger).digest('hex'));
});

test('ligação pelo WhatsApp: código certo liga e começa o nivelamento', async t => {
  const { db, b, learners, make } = await setup(t);
  const { worker, wa } = make('w1');
  const { whatsappText } = await learners.startLink(b.id);
  for (let i = 0; i < 3; i++) assert.equal((await worker.webhook(SECRET, event({ id: 'link.1', from: phoneB, text: whatsappText }))).status, 200);
  await drain(worker);
  const [row] = await db.sql('select status, phone from public.go_sotaque_learners where person_id = $1', [b.id]);
  assert.deepEqual(row, { status: 'linked', phone: phoneB });
  assert.equal(wa.sent[0].text, SAY.welcome('Bia Reis'));
  assert.equal(wa.sent.filter(item => item.text === SAY.welcome('Bia Reis')).length, 1);
  assert.ok(wa.sent.every(item => item.to === phoneB));
});

test('código de outra pessoa', async t => {
  const { db, code, make } = await setup(t);
  const { worker, wa } = make('w1');
  await worker.webhook(SECRET, event({ id: 'link.2', from: phoneB, text: code })); // o código da Ana, já usado
  assert.deepEqual(wa.sent, [{ to: phoneB, kind: 'text', text: SAY.codeInvalid }]);
  assert.equal((await db.sql('select 1 from public.go_sotaque_learners where phone = $1', [phoneB])).length, 0);
});

test('figurinha, imagem, vídeo, documento e localização recebem a resposta fixa sem IA', async t => {
  const { make } = await setup(t);
  const { worker, wa, ai } = make('w1');
  const kinds = [
    { stickerMessage: { mimetype: 'image/webp' } }, { imageMessage: { mimetype: 'image/jpeg' } }, { videoMessage: { mimetype: 'video/mp4' } },
    { documentMessage: { mimetype: 'application/pdf', fileName: 'a.pdf' } }, { locationMessage: { degreesLatitude: -8, degreesLongitude: -35 } },
  ];
  for (const [n, message] of kinds.entries()) await worker.webhook(SECRET, event({ id: `m${n}`, message }));
  await drain(worker);
  assert.deepEqual(wa.sent.map(item => item.text), kinds.map(() => SAY.onlyTextAudio));
  assert.deepEqual(ai.calls, []);
});

test('grupo, status, canal e mensagem própria são ignorados', async t => {
  const { db, make } = await setup(t);
  const { worker, wa } = make('w1');
  const events = [
    event({ id: 'g1', text: 'hi', chat: '120363000000000000@g.us', group: true }),
    event({ id: 'g2', text: 'hi', chat: 'status@broadcast' }),
    event({ id: 'g3', text: 'hi', chat: '120363000000000001@newsletter' }),
    event({ id: 'g4', text: 'hi', fromMe: true }),
    event({ id: 'g5', from: stranger, text: 'hi', fromMe: true }),
  ];
  for (const body of events) assert.equal((await worker.webhook(SECRET, body)).status, 200);
  await drain(worker);
  assert.equal((await db.sql('select 1 from public.go_sotaque_jobs')).length, 0);
  assert.equal(wa.tried.length, 0);
});

test('conta suspensa com job na fila termina sem enviar', async t => {
  const { db, a, make } = await setup(t);
  const { worker, wa, ai } = make('w1');
  await worker.webhook(SECRET, event({ id: 'wamid.1', text: 'hello' }));
  await db.sql("update public.go_rede_people set status = 'suspended' where id = $1", [a.id]);
  await drain(worker);
  assert.equal(wa.tried.length, 0);
  assert.deepEqual(ai.calls, []);
  assert.deepEqual((await db.sql('select status from public.go_sotaque_jobs')).map(row => row.status), ['done']);
});

test('áudio vazio, de 0 s ou corrompido pede para mandar de novo', async t => {
  const { make } = await setup(t);
  const { worker, wa, ai } = make('w1');
  await worker.webhook(SECRET, event({ id: 'a1', audio: { mediaKey: 'vazio' } }));
  await worker.webhook(SECRET, event({ id: 'a2', audio: { seconds: 0 } }));
  await worker.webhook(SECRET, event({ id: 'a3', audio: { mediaKey: 'quebrado' } }));
  await worker.webhook(SECRET, event({ id: 'a4', audio: { seconds: 301 } }));
  await drain(worker);
  assert.deepEqual(wa.sent.map(item => item.text), [SAY.resend, SAY.resend, SAY.resend, SAY.tooLong]);
  assert.deepEqual(ai.calls, []);
});

test('áudio bom: guarda no R2, transcreve e responde com nota de voz', async t => {
  const { db, a, make } = await setup(t, { format: 'audio' });
  const { worker, wa, r2 } = make('w1');
  await worker.webhook(SECRET, event({ id: 'a1' }));
  await drain(worker);
  const keys = [...r2.files.keys()].sort();
  assert.equal(keys.length, 2);
  assert.ok(keys[0].startsWith(`aluno/${a.id}/`) && keys[1].startsWith(`tutor/${a.id}/`));
  assert.deepEqual(wa.sent.map(item => item.kind), ['text', 'text', 'audio']);
  assert.equal(wa.sent[2].extra, 'audio/ogg');
  const [message] = await db.sql("select transcript, audio_key from public.go_sotaque_messages where role = 'learner'");
  assert.equal(message.transcript, 'I goed to the market');
  assert.equal(message.audio_key, keys[0]);
});

test('apagar arquivos: job forget_files limpa os prefixos', async t => {
  const { db, a, make } = await setup(t);
  const { worker, r2 } = make('w1');
  r2.files.set(`aluno/${a.id}/2026/12/x.ogg`, OGG);
  r2.files.set(`tutor/${a.id}/2026/12/y.ogg`, OGG);
  r2.files.set('aluno/outra/2026/12/z.ogg', OGG);
  await makeQueue({ db, worker: 'site' }).enqueue('forget_files', null, { prefixes: [`aluno/${a.id}/`, `tutor/${a.id}/`] });
  await drain(worker);
  assert.deepEqual([...r2.files.keys()], ['aluno/outra/2026/12/z.ogg']);
});

test('cliente do WhatsApp: envio com tempo esgotado é incerto; recusa não é', async () => {
  const calls = [];
  const wa = createSotaqueWhatsApp({ baseUrl: 'http://wuzapi:8080', token: 't', request: async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (calls.length === 1) return new Response(JSON.stringify({ code: 200, data: { Id: 'ABC' }, success: true }), { status: 200 });
    if (calls.length === 2) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    return new Response(JSON.stringify({ code: 500, error: 'no session', success: false }), { status: 500 });
  } });
  assert.deepEqual(await wa.sendText(phoneA, 'oi'), { ok: true, id: 'ABC', uncertain: false });
  assert.deepEqual(await wa.sendAudio(phoneA, OGG, 'audio/ogg'), { ok: false, id: '', uncertain: true });
  assert.deepEqual(await wa.sendImage(phoneA, Buffer.from('jpg'), 'legenda'), { ok: false, id: '', uncertain: false });
  assert.equal(calls[0].url, 'http://wuzapi:8080/chat/send/text');
  assert.deepEqual(calls[0].body, { Phone: phoneA, Body: 'oi' });
  assert.match(calls[1].body.Audio, /^data:audio\/ogg;base64,/);
  assert.match(calls[2].body.Image, /^data:image\/jpeg;base64,/);
  assert.equal(calls[2].body.Caption, 'legenda');
});

test('início: o worker não sobe sem segredo do webhook nem sem teto mensal', async () => {
  const { requiredEnv } = await import('../sotaque/main.mjs');
  const env = { SOTAQUE_WEBHOOK_SECRET: SECRET, SOTAQUE_ORCAMENTO_MENSAL_USD: '50', SOTAQUE_CHAVE_BANCO: 'b'.repeat(64) };
  assert.doesNotThrow(() => requiredEnv(env));
  assert.throws(() => requiredEnv({ ...env, SOTAQUE_WEBHOOK_SECRET: 'curto' }), /SOTAQUE_WEBHOOK_SECRET/);
  for (const budget of ['', '0', 'abc', '-5']) assert.throws(() => requiredEnv({ ...env, SOTAQUE_ORCAMENTO_MENSAL_USD: budget }), /SOTAQUE_ORCAMENTO_MENSAL_USD/);
});

test('cliente do WhatsApp: só recusa certa volta para a fila; queda no meio é incerta', async () => {
  const answers = [
    () => new Response(JSON.stringify({ code: 400, error: 'invalid phone', success: false }), { status: 400 }),
    () => new Response(JSON.stringify({ code: 500, error: 'failed to send message', success: false }), { status: 500 }),
    () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('reset'), { code: 'ECONNRESET' }) }); },
    () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }) }); },
  ];
  const wa = createSotaqueWhatsApp({ baseUrl: 'http://wuzapi:8080', token: 't', request: async () => answers.shift()() });
  assert.equal((await wa.sendText(phoneA, 'a')).uncertain, false); // 4xx: não saiu
  assert.equal((await wa.sendText(phoneA, 'b')).uncertain, true); // 5xx no envio: pode ter saído
  assert.equal((await wa.sendText(phoneA, 'c')).uncertain, true); // conexão caiu no meio
  assert.equal((await wa.sendText(phoneA, 'd')).uncertain, false); // nem conectou
});

test('servidor: webhook pelo caminho com segredo, JSON ou formulário, e saúde', async t => {
  const { createSotaqueServer } = await import('../sotaque/main.mjs');
  const calls = [];
  const worker = { webhook: async (secret, body) => { calls.push({ secret, body }); return { status: secret === SECRET ? 200 : 401 }; } };
  const queue = { health: async () => ({ pending: 0 }) };
  const server = createSotaqueServer({ worker, queue }).listen(0);
  t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const body = event({ id: 'x1', text: 'hi' });
  assert.equal((await fetch(`${base}/wuzapi/${SECRET}`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })).status, 200);
  const form = new URLSearchParams({ jsonData: JSON.stringify(body) });
  assert.equal((await fetch(`${base}/wuzapi/${SECRET}`, { method: 'POST', body: form })).status, 200);
  assert.equal((await fetch(`${base}/wuzapi/errado`, { method: 'POST', body: '{}' })).status, 401);
  assert.deepEqual(calls[0].body, body);
  assert.deepEqual(calls[1].body, body);
  assert.deepEqual(await (await fetch(`${base}/saude`)).json(), { pending: 0 });
  assert.equal((await fetch(`${base}/outra`)).status, 404);
  // caminho malformado não derruba o processo
  assert.equal((await fetch(`${base}/wuzapi/%E0`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await fetch(`${base}/saude`)).status, 200);
});
