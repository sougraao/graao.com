// O worker do Sotaque: recebe o webhook do WuzAPI, processa a fila e envia a caixa de saída.
//
// - webhook: responde 200 só depois que a mensagem e o job foram gravados juntos (go_sotaque_receive). Banco fora: 503.
// - work: pega até 5 jobs (um por aluno), roda o turno do tutor, grava os áudios no R2 e o resultado no banco. Em
//   produção (start) cada vaga livre pega um job novo sem esperar o lote, e cada turno entrega a própria resposta ao
//   terminar: uma resposta pronta nunca espera o turno mais lento.
// - deliver: envia a caixa de saída, uma parte por vez (só a parte que vai ser tentada fica "enviando"). Envio incerto
//   nunca se repete; recusa certa volta para a fila daqui a 30 s.
// - housekeeping: batimento, lembretes do dia, memórias das conversas paradas há 30 min e limpeza às 03h de São Paulo.
//
// Os logs são JSON com job, etapa, ms e custo: nunca o texto da mensagem nem o telefone.
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { readInbound } from './inbound.mjs';
import { DEFAULT_LIMITS, handleTurn, SAY } from './tutor.mjs';

const LINK_REFUSALS = { code_invalid: 'codeInvalid', phone_taken: 'phoneTaken', too_many: 'tooMany', not_member: 'notMember' };
const IMAGE = /^sotaque\/content\/imagens\/[a-z0-9-]+\.jpg$/;
const MAX_ATTEMPTS = 3;
const SLOTS = 5; // turnos ao mesmo tempo
const PER_DELIVERY = 10; // partes por rodada de entrega

const sameSecret = (given, expected) => {
  const a = createHash('sha256').update(String(given || '')).digest(), b = createHash('sha256').update(String(expected || '')).digest();
  return Boolean(expected) && timingSafeEqual(a, b);
};
// O mesmo hash de go_sotaque_link_claim e go_sotaque_forget: tentativas, aviso do dia e apagar usam a mesma linha.
const phoneHash = phone => createHash('sha256').update(String(phone)).digest('hex');

/** Data e hora de São Paulo: { day: 'AAAA-MM-DD', hour }. */
export function saoPaulo(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).map(part => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** Uma lista curta dos ids já vistos, para não repetir o aviso de quem não está ligado quando o webhook chega de novo. */
function recentSet(limit = 2000) {
  const seen = new Set();
  return {
    has: id => seen.has(id),
    add(id) { seen.add(id); if (seen.size > limit) seen.delete(seen.values().next().value); },
  };
}

export function createWorker({ queue, learners, ai, wa, r2, secret, limits = {}, budgetMicros = Infinity, now = () => new Date(),
  log = line => console.log(JSON.stringify(line)), workerId = 'sotaque', request = fetch, tickMs = 2000, housekeepingMs = 60000 }) {
  const turnLimits = { ...DEFAULT_LIMITS, ...limits, budgetMicros };
  const strangers = recentSet();
  const audioCache = new Map(); // os áudios do tutor deste processo, para enviar sem ir ao R2
  let lastPurgeDay = '';
  let timers = [];
  const active = new Set(); // turnos em andamento no laço de produção
  let delivering = null, deliverAgain = false;

  const note = (etapa, extra = {}) => { try { log({ worker: workerId, etapa, ...extra }); } catch { /* log nunca derruba o worker */ } };

  // ---------------------------------------------------------------------------------------------------- webhook
  async function webhook(given, body) {
    if (!sameSecret(given, secret)) return { status: 401 };
    const message = readInbound(body);
    if (!message || message.ignore) return { status: 200 };
    const started = Date.now();
    try {
      const payload = { kind: message.kind, ...(message.text && { text: message.text }), ...(message.kind === 'audio' && { seconds: message.seconds, media: message.media }) };
      const answer = await queue.receive(message.waId, message.from, payload);
      if (answer?.unknown && !strangers.has(message.waId)) {
        await stranger(message);
        strangers.add(message.waId);
      }
      note('webhook', { job: answer?.job_id || null, tipo: message.kind, duplicado: Boolean(answer?.duplicate), ms: Date.now() - started });
      return { status: 200 };
    } catch (error) {
      note('webhook_erro', { erro: error.code || error.status || 'erro', ms: Date.now() - started });
      return { status: 503 };
    }
  }

  // Número que não está ligado: o código liga; sem código, o aviso do dia.
  async function stranger(message) {
    const code = message.kind === 'text' ? learners.readLinkCode(message.text) : null;
    if (code) {
      try {
        await learners.claim(message.from, message.text);
      } catch (error) {
        const key = LINK_REFUSALS[error.code];
        if (!key) throw error;
        note('ligacao_recusada', { motivo: error.code });
        await wa.sendText(message.from, SAY[key]);
        return;
      }
      note('ligacao_ok');
      await queue.receive(message.waId, message.from, { kind: 'link_ok' }); // o mesmo id: webhook repetido não liga de novo
      return;
    }
    if (await queue.unknownNotice(phoneHash(message.from))) await wa.sendText(message.from, SAY.unknown);
  }

  // ---------------------------------------------------------------------------------------------------- fila
  async function inputOf(job) {
    if (job.kind === 'reminder') return { kind: 'reminder' };
    const payload = job.payload || {};
    const messageId = payload.message_id;
    if (payload.kind === 'link_ok') return { kind: 'link_ok' };
    if (payload.kind === 'text') return { kind: 'text', text: String(payload.text || ''), messageId };
    if (payload.kind !== 'audio') return { kind: 'other', messageId };
    const seconds = Math.max(0, Math.round(Number(payload.seconds) || 0));
    // Longo demais ou de 0 s: nem baixa. O tutor responde sem chamar a IA.
    if (seconds > turnLimits.maxAudioSeconds || seconds === 0) return { kind: 'audio', bytes: null, mime: 'audio/ogg', seconds, messageId };
    try {
      const { bytes, mime } = await wa.download(payload.media);
      return { kind: 'audio', bytes, mime: mime || 'audio/ogg', seconds, messageId };
    } catch (error) {
      if (error.status === 404) return { kind: 'audio', bytes: null, mime: 'audio/ogg', seconds, messageId };
      throw error;
    }
  }

  async function processJob(job) {
    const started = Date.now();
    try {
      if (job.kind === 'forget_files') {
        for (const prefix of job.payload?.prefixes || []) await r2.removePrefix(prefix);
        await queue.finish(job.id, {});
        note('apagar_arquivos', { job: job.id, ms: Date.now() - started });
        return;
      }
      const context = await queue.context(job.learner_id);
      if (!context?.person_active) {
        await queue.finish(job.id, {});
        note('sem_conta', { job: job.id, ms: Date.now() - started });
        return;
      }
      if (job.kind === 'memory') {
        const history = await queue.conversation(job.payload?.conversation_id);
        const { items, costMicros } = history.some(item => item.role === 'learner')
          ? await ai.extractMemories({ history }) : { items: [], costMicros: 0 };
        await queue.finish(job.id, { memories: items.slice(0, 5), usage: { cost_micros: costMicros || 0 } });
        note('memorias', { job: job.id, quantas: Math.min(items.length, 5), ms: Date.now() - started, custo: costMicros || 0 });
        return;
      }
      const input = await inputOf(job);
      const { audioToStore, ...result } = await handleTurn({ context, input, ai, limits: turnLimits, now: now() });
      for (const file of audioToStore) {
        await r2.put(file.key, file.bytes, file.mime);
        if (file.key.startsWith('tutor/')) cacheAudio(file.key, file.bytes);
      }
      await queue.finish(job.id, result);
      note('turno', { job: job.id, tipo: input.kind, ms: Date.now() - started, custo: result.usage?.cost_micros || 0 });
    } catch (error) {
      const code = error.code || error.status || 'erro';
      if (code === 'lease_lost') { note('posse_perdida', { job: job.id }); return; }
      note('turno_erro', { job: job.id, erro: code, tentativa: job.attempts, ms: Date.now() - started });
      try {
        // Na última tentativa o aluno fica sabendo, em vez de ficar sem resposta.
        if (job.attempts >= MAX_ATTEMPTS && job.kind === 'message') await queue.finish(job.id, { outbox: [{ kind: 'text', text: SAY.failed }] });
        else await queue.fail(job.id, String(code), 30);
      } catch (again) { note('turno_erro_gravar', { job: job.id, erro: again.code || 'erro' }); }
    }
  }

  function cacheAudio(key, bytes) {
    audioCache.set(key, bytes);
    if (audioCache.size > 50) audioCache.delete(audioCache.keys().next().value);
  }

  async function work() {
    const jobs = await queue.claim({ limit: SLOTS, leaseSeconds: 600 });
    await Promise.all(jobs.map(processJob));
    return { processed: jobs.length };
  }

  // ---------------------------------------------------------------------------------------------------- envio
  async function audioBytes(key) {
    if (audioCache.has(key)) return audioCache.get(key);
    if (r2.get) return r2.get(key);
    const response = await request(r2.downloadUrl(key, { expires: 300 }), { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Object.assign(new Error('áudio fora do R2'), { status: response.status });
    return Buffer.from(await response.arrayBuffer());
  }

  async function sendPart(to, part) {
    if (part.kind === 'audio') {
      const bytes = await audioBytes(part.r2_key);
      if (!bytes?.length) return { ok: false, uncertain: false, gone: true };
      return wa.sendAudio(to, bytes, part.mime || 'audio/ogg');
    }
    if (part.kind === 'image' && IMAGE.test(part.file || '')) {
      const bytes = await readFile(new URL(`../${part.file}`, import.meta.url)).catch(() => null);
      if (bytes) return wa.sendImage(to, bytes, part.text || '');
    }
    return wa.sendText(to, String(part.text || ''));
  }

  /** Grava o status de uma parte. Falha aqui não para a entrega: a parte fica "enviando" e vira incerta depois. */
  async function mark(item, status, waId = null) {
    try { await queue.markOutbox(item.id, status, waId); }
    catch (error) { note('envio_erro_gravar', { saida: item.id, status, erro: error.code || error.status || 'erro' }); }
  }

  async function deliver() {
    const waiting = new Set(); // aluno com uma parte recusada: as seguintes esperam, para não sair fora de ordem
    let sent = 0;
    for (let round = 0; round < PER_DELIVERY; round++) {
      const [item] = await queue.takeOutbox(1);
      if (!item) break;
      if (waiting.has(item.learner_id)) { await mark(item, 'retry'); continue; }
      const started = Date.now();
      let answer;
      try { answer = await sendPart(item.to, item.part); }
      catch { answer = { ok: false, uncertain: false }; }
      const status = answer.ok ? 'sent' : answer.uncertain ? 'uncertain' : answer.gone ? 'failed' : 'retry';
      if (status === 'retry') waiting.add(item.learner_id);
      if (status === 'sent') sent++;
      await mark(item, status, answer.id || null);
      note('envio', { saida: item.id, tipo: item.part?.kind, status, ms: Date.now() - started });
    }
    return { sent };
  }

  async function tick() {
    const { processed } = await work();
    const { sent } = await deliver();
    return { processed, sent };
  }

  /** Uma entrega por vez; pedida durante outra, roda de novo logo depois. */
  function deliverSoon() {
    if (delivering) { deliverAgain = true; return delivering; }
    delivering = (async () => {
      try {
        do { deliverAgain = false; await deliver(); } while (deliverAgain);
      } catch (error) { note('entrega_erro', { erro: error.code || error.status || 'erro' }); }
      finally { delivering = null; }
    })();
    return delivering;
  }

  /** O laço de produção: vaga livre pega job novo, e cada turno entrega a própria resposta ao terminar. */
  async function pump() {
    const free = SLOTS - active.size;
    if (free > 0) {
      const jobs = await queue.claim({ limit: free, leaseSeconds: 600 });
      for (const job of jobs) {
        const turn = processJob(job).then(deliverSoon).finally(() => active.delete(turn));
        active.add(turn);
      }
    }
    await deliverSoon();
  }

  // ---------------------------------------------------------------------------------------------------- rotina
  async function housekeeping() {
    const whatsapp = await wa.status().catch(() => 'offline');
    await queue.beat({ whatsapp });
    const due = await queue.dueReminders();
    if (due.length) note('lembretes', { quantos: due.length });
    const memories = await queue.memoryDue();
    if (memories.length) note('memorias_na_fila', { quantas: memories.length });
    const { day, hour } = saoPaulo(now());
    if (hour === 3 && lastPurgeDay !== day) {
      lastPurgeDay = day;
      note('limpeza', { linhas: await queue.purge() });
    }
  }

  /** Cada laço tem a própria corrente: a rotina (batimento) não espera os turnos. */
  function loop(task, ms, name) {
    let stopped = false, timer, current = Promise.resolve();
    const run = async () => {
      if (stopped) return;
      current = Promise.resolve().then(task).catch(error => note(`${name}_erro`, { erro: error.code || error.status || 'erro' }));
      await current;
      if (!stopped) timer = setTimeout(run, ms);
    };
    timer = setTimeout(run, 0);
    return async () => { stopped = true; clearTimeout(timer); await current; };
  }

  return {
    webhook, work, deliver, tick, housekeeping,
    start() {
      if (timers.length) return;
      timers = [loop(pump, tickMs, 'tick'), loop(housekeeping, housekeepingMs, 'rotina')];
    },
    async stop() {
      await Promise.all(timers.map(stop => stop()));
      timers = [];
      await Promise.all([...active]);
      await delivering;
    },
  };
}
