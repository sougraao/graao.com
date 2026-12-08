// Live Studio (YouTube lives, SuperChats via PIX/manual, overlay editor, goal, ranking, poll, raffle and showcase).
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { qrFields, qrTarget } from './qr-model.mjs';
import { qrSvg } from './ui/qr.js';
import { keyOwner } from './ai-model.mjs';
import { SPEECH_VOICES, VOICE_SAMPLE, brl, countsAsRaised, voiceLine, youtubeVideoId } from './ui/live-data.js';

export const liveCollections = ['liveSessions', 'liveSuperchats'];

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit = 240) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const hex = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || '') ? value.toLowerCase() : fallback;
const mail = value => { const v = str(value, 160).toLowerCase(); if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail('Informe um e-mail válido.'); return v; };
const one = (value, options, fallback) => options.includes(value) ? value : fallback;
const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const money = (value, min = 1, max = 50000) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) fail(`Informe um valor entre R$ ${min} e R$ ${max}.`);
  return Math.round(n * 100) / 100;
};
const secretToken = () => randomBytes(16).toString('hex');

const WIDGET_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'top-center', 'bottom-center'];
const SOUND_PRESETS = ['chime', 'coin', 'pop', 'fanfare', 'bell', 'none', 'custom'];

function safeAudioUrl(raw) {
  const v = str(raw, 600);
  if (!v) return '';
  try {
    const u = new URL(v);
    if (u.protocol === 'https:') return u.toString();
  } catch { /* ignore */ }
  fail('Informe um link de áudio HTTPS válido.');
}

function safeHttpUrl(raw) {
  const v = str(raw, 600);
  if (!v) return '';
  try {
    const u = new URL(v);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch { /* ignore */ }
  fail('Informe uma URL válida começando com https://.');
}

function normalizeYoutubeUrl(raw) {
  const text = str(raw, 600);
  if (!text) return '';
  const id = youtubeVideoId(text);
  if (!id) fail('Informe uma URL ou ID válido de vídeo/live do YouTube (ex.: https://youtube.com/watch?v=...).');
  return /^https?:\/\//i.test(text) ? text : `https://www.youtube.com/watch?v=${id}`;
}

function normSound(raw = {}, s = {}) {
  const preset = one(raw.preset, SOUND_PRESETS, 'chime');
  const fileId = str(raw.fileId, 60);
  if (fileId && !s.files?.some(f => f.id === fileId && !f.trashedAt)) {
    fail('Arquivo de áudio selecionado não foi encontrado na Mídia Drive.', 404);
  }
  const customUrl = raw.customUrl ? safeAudioUrl(raw.customUrl) : '';
  return {
    preset,
    fileId,
    customUrl,
    volume: Math.round(clamp(raw.volume, 0, 150, 85))
  };
}

function normTts(raw = {}) {
  return {
    enabled: Boolean(raw.enabled),
    engine: one(raw.engine, ['browser', 'openai'], 'browser'),
    voice: one(raw.voice, SPEECH_VOICES.map(([id]) => id), 'nova'),
    minAmount: Math.round(clamp(raw.minAmount, 1, 50000, 10) * 100) / 100,
    rate: Math.round(clamp(raw.rate, 0.7, 1.5, 1.05) * 100) / 100,
    pitch: Math.round(clamp(raw.pitch, 0.7, 1.4, 1.0) * 100) / 100,
    template: str(raw.template || '{nome} enviou {valor}: {mensagem}', 140) || '{nome} enviou {valor}: {mensagem}'
  };
}

function normStyle(raw = {}, accentFallback = '#ff6b1a') {
  return {
    scale: Math.round(clamp(raw.scale, 0.75, 1.4, 1) * 100) / 100,
    radius: Math.round(clamp(raw.radius, 6, 32, 18)),
    opacity: Math.round(clamp(raw.opacity, 0.35, 1, 0.86) * 100) / 100,
    blur: Math.round(clamp(raw.blur, 0, 28, 16)),
    bgColor: hex(raw.bgColor, '#101218'),
    borderColor: hex(raw.borderColor, '#ffffff'),
    textColor: hex(raw.textColor, '#ffffff'),
    accentColor: hex(raw.accentColor, accentFallback),
    animation: one(raw.animation, ['slide', 'pop', 'zoom', 'fade'], 'slide'),
    offsetX: Math.round(clamp(raw.offsetX, -300, 300, 0)),
    offsetY: Math.round(clamp(raw.offsetY, 0, 300, 28)),
    pinnedTag: str(raw.pinnedTag ?? 'Fixado na tela', 40) || 'Fixado na tela',
    showAmount: raw.showAmount !== false,
    showMessage: raw.showMessage !== false,
    maxChars: Math.round(clamp(raw.maxChars, 60, 500, 280)),
    confettiOnHigh: raw.confettiOnHigh !== false
  };
}

function normTiers(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 6)
    .map(tier => ({
      minAmount: Math.round(clamp(tier?.minAmount, 1, 50000, 5) * 100) / 100,
      label: str(tier?.label, 30) || 'Apoio',
      color: hex(tier?.color, '#ff6b1a'),
      bgColor: hex(tier?.bgColor, '#101218'),
      soundPreset: one(tier?.soundPreset, ['inherit', 'chime', 'coin', 'pop', 'fanfare', 'bell', 'none'], 'inherit'),
      confetti: Boolean(tier?.confetti),
      extraSec: Math.round(clamp(tier?.extraSec, 0, 20, 0))
    }))
    .sort((a, b) => a.minAmount - b.minAmount);
}

function normGoal(raw = {}, accentFallback = '#ff6b1a') {
  return {
    enabled: Boolean(raw.enabled),
    title: str(raw.title ?? 'Meta da Live', 80) || 'Meta da Live',
    target: Math.round(clamp(raw.target, 1, 1000000, 500) * 100) / 100,
    currentManual: Math.round(clamp(raw.currentManual, 0, 1000000, 0) * 100) / 100,
    autoIncludeSuperchats: raw.autoIncludeSuperchats !== false,
    unit: one(raw.unit, ['brl', 'count'], 'brl'),
    position: one(raw.position, WIDGET_POSITIONS, 'top-left'),
    color: hex(raw.color, accentFallback)
  };
}

function normRanking(raw = {}) {
  return {
    enabled: Boolean(raw.enabled),
    title: str(raw.title ?? 'Top Apoiadores', 60) || 'Top Apoiadores',
    limit: Math.round(clamp(raw.limit, 1, 10, 5)),
    position: one(raw.position, WIDGET_POSITIONS, 'top-right'),
    showTotal: raw.showTotal !== false
  };
}

function normPoll(raw = {}) {
  const options = Array.isArray(raw.options)
    ? raw.options.slice(0, 5).map((opt, idx) => ({
      id: str(opt?.id, 36) || `opt_${idx + 1}`,
      label: str(opt?.label, 80) || `Opção ${idx + 1}`,
      votes: Math.max(0, Math.round(Number(opt?.votes || 0)))
    }))
    : [
      { id: 'opt_1', label: 'Sim', votes: 0 },
      { id: 'opt_2', label: 'Não', votes: 0 }
    ];
  return {
    id: str(raw.id, 40) || 'poll_1',
    enabled: Boolean(raw.enabled),
    status: one(raw.status, ['draft', 'open', 'closed'], 'draft'),
    question: str(raw.question, 140),
    position: one(raw.position, WIDGET_POSITIONS, 'bottom-left'),
    options: options.length >= 2 ? options : [
      { id: 'opt_1', label: 'Sim', votes: 0 },
      { id: 'opt_2', label: 'Não', votes: 0 }
    ]
  };
}

function normRaffle(raw = {}) {
  const candidates = Array.isArray(raw.candidates)
    ? [...new Set(raw.candidates.map(v => str(v, 80)).filter(Boolean))].slice(0, 500)
    : [];
  const w = raw.lastWinner && typeof raw.lastWinner === 'object'
    ? {
      drawId: str(raw.lastWinner.drawId, 40),
      name: str(raw.lastWinner.name, 80),
      amount: Math.round(clamp(raw.lastWinner.amount, 0, 50000, 0) * 100) / 100,
      detail: str(raw.lastWinner.detail, 120),
      drawnAt: str(raw.lastWinner.drawnAt, 40)
    }
    : null;
  return {
    enabled: Boolean(raw.enabled),
    title: str(raw.title ?? 'Sorteio da Live', 60) || 'Sorteio da Live',
    source: one(raw.source, ['superchats', 'all_superchats', 'manual'], 'superchats'),
    minAmount: Math.round(clamp(raw.minAmount, 0, 50000, 0) * 100) / 100,
    position: one(raw.position, WIDGET_POSITIONS, 'bottom-center'),
    candidates,
    lastWinner: w?.name ? w : null
  };
}

function normShowcase(raw = {}, s = {}) {
  const kind = one(raw.kind, ['product', 'offer', 'paymentLink', 'custom'], 'custom');
  const targetId = str(raw.targetId, 60);
  if (kind === 'product' && targetId && !s.products?.some(p => p.id === targetId)) {
    fail('Produto selecionado na vitrine não foi encontrado.', 404);
  }
  if (kind === 'offer' && targetId && !s.offers?.some(o => o.id === targetId)) {
    fail('Oferta selecionada na vitrine não foi encontrada.', 404);
  }
  if (kind === 'paymentLink' && targetId && !s.paymentLinks?.some(l => l.id === targetId)) {
    fail('Link de pagamento selecionado não foi encontrado.', 404);
  }
  return {
    enabled: Boolean(raw.enabled),
    kind,
    targetId,
    title: str(raw.title, 100),
    subtitle: str(raw.subtitle, 160),
    priceText: str(raw.priceText, 40),
    badgeText: str(raw.badgeText ?? 'Oferta ao vivo', 36) || 'Oferta ao vivo',
    ctaLabel: str(raw.ctaLabel ?? 'Garantir agora', 40) || 'Garantir agora',
    url: raw.url ? safeHttpUrl(raw.url) : '',
    position: one(raw.position, WIDGET_POSITIONS, 'bottom-left'),
    showQr: raw.showQr !== false
  };
}

export const liveFields = {
  liveSessions: (s, d) => {
    const prior = d.id ? s.liveSessions?.find(row => row.id === d.id) : null;
    const pick = key => d[key] === undefined ? prior?.[key] : d[key];
    const title = str(pick('title'), 120) || fail('Dê um nome à live.');
    const youtubeUrl = normalizeYoutubeUrl(pick('youtubeUrl') || '');
    const youtubeAccountId = str(pick('youtubeAccountId'), 80);
    if (youtubeAccountId && !s.socialAccounts?.some(a => a.id === youtubeAccountId && a.provider === 'youtube')) {
      fail('Canal do YouTube selecionado não está conectado.', 404);
    }
    const rawQr = d.qr === undefined ? (prior?.qr || {}) : (d.qr || {});
    const qrId = str(rawQr.qrId, 40);
    if (qrId && !s.qrCodes?.some(row => row.id === qrId)) fail('QR Code selecionado não foi encontrado.', 404);
    const rawOverlay = d.overlay === undefined ? (prior?.overlay || {}) : (d.overlay || {});
    const existingSecret = prior?.overlay?.secret && /^[0-9a-f]{32}$/.test(prior.overlay.secret) ? prior.overlay.secret : secretToken();
    const minAmount = Math.max(1, Math.min(10000, Math.round(Number(pick('minAmount') ?? 5) * 100) / 100 || 5));
    const accent = hex(pick('color'), '#ff6b1a');

    return {
      title,
      description: str(pick('description'), 2000),
      host: str(pick('host'), 80),
      active: pick('active') === undefined ? true : Boolean(pick('active')),
      status: one(pick('status'), ['draft', 'live', 'ended'], 'draft'),
      youtubeUrl,
      youtubeVideoId: youtubeVideoId(youtubeUrl),
      youtubeAccountId,
      obsNotes: str(pick('obsNotes'), 500),
      // Whose OpenAI pays for the SuperChat voice: stamped by the server from the saving session (routes/action.mjs).
      voiceKey: d.voiceKey ? keyOwner(d.voiceKey) : (prior?.voiceKey || null),
      color: accent,
      minAmount,
      pinnedMessageId: str(pick('pinnedMessageId'), 60),
      paused: Boolean(pick('paused')),
      clearedBefore: str(pick('clearedBefore'), 40),
      goalReachedTarget: Number(prior?.goalReachedTarget) || 0,
      qr: {
        enabled: rawQr.enabled !== false,
        qrId,
        label: str(rawQr.label ?? 'Mande um SuperChat na tela', 80),
        position: one(rawQr.position, ['bottom-right', 'bottom-left', 'top-right', 'top-left'], 'bottom-right'),
        size: Math.max(100, Math.min(280, Math.round(Number(rawQr.size || 152)))),
        fg: hex(rawQr.fg, '#101828'),
        bg: hex(rawQr.bg, '#ffffff'),
        showUrl: rawQr.showUrl !== false
      },
      overlay: {
        secret: existingSecret,
        showAlerts: rawOverlay.showAlerts !== false,
        showPinned: rawOverlay.showPinned !== false,
        alertDurationSec: Math.max(3, Math.min(30, Math.round(Number(rawOverlay.alertDurationSec || 8)))),
        alertPosition: one(rawOverlay.alertPosition, ['top-center', 'bottom-center', 'top-right', 'bottom-left'], 'top-center'),
        theme: one(rawOverlay.theme, ['glass', 'dark', 'light'], 'glass'),
        sound: normSound(rawOverlay.sound ?? prior?.overlay?.sound, s),
        tts: normTts(rawOverlay.tts ?? prior?.overlay?.tts),
        style: normStyle(rawOverlay.style ?? prior?.overlay?.style, accent),
        tiers: normTiers(rawOverlay.tiers ?? prior?.overlay?.tiers)
      },
      goal: normGoal(d.goal === undefined ? (prior?.goal || {}) : (d.goal || {}), accent),
      ranking: normRanking(d.ranking === undefined ? (prior?.ranking || {}) : (d.ranking || {})),
      poll: normPoll(d.poll === undefined ? (prior?.poll || {}) : (d.poll || {})),
      raffle: normRaffle(d.raffle === undefined ? (prior?.raffle || {}) : (d.raffle || {})),
      showcase: normShowcase(d.showcase === undefined ? (prior?.showcase || {}) : (d.showcase || {}), s)
    };
  },
  liveSuperchats: (s, d) => {
    const prior = d.id ? s.liveSuperchats?.find(row => row.id === d.id) : null;
    const liveId = str(d.liveId ?? prior?.liveId, 60);
    if (!s.liveSessions?.some(row => row.id === liveId)) fail('Live não encontrada.', 404);
    return {
      liveId,
      contactId: str(d.contactId ?? prior?.contactId, 60),
      authorName: str(d.authorName ?? prior?.authorName, 80) || fail('Informe o nome do remetente.'),
      authorEmail: mail(d.authorEmail ?? prior?.authorEmail ?? ''),
      amount: money(d.amount ?? prior?.amount ?? 5, 1, 50000),
      currency: 'BRL',
      message: str(d.message ?? prior?.message ?? '', 500),
      source: one(d.source ?? prior?.source, ['pix', 'manual', 'youtube'], 'manual'),
      status: one(d.status ?? prior?.status, ['pending', 'paid', 'shown', 'skipped'], 'paid'),
      pinned: Boolean(d.pinned ?? prior?.pinned),
      test: Boolean(d.test ?? prior?.test),
      replayCount: Math.max(0, Math.round(Number(d.replayCount ?? prior?.replayCount ?? 0))),
      invoiceId: str(d.invoiceId ?? prior?.invoiceId, 60),
      shownAt: str(d.shownAt ?? prior?.shownAt, 40)
    };
  }
};

export function liveBeforeDelete(s, key, rowId) {
  if (key === 'liveSessions' && Array.isArray(s.liveSuperchats)) {
    s.liveSuperchats = s.liveSuperchats.filter(row => row.liveId !== rowId);
  }
  if (key === 'qrCodes' && Array.isArray(s.liveSessions)) {
    for (const live of s.liveSessions) if (live.qr?.qrId === rowId) live.qr.qrId = '';
  }
  if (key === 'files' && Array.isArray(s.liveSessions)) {
    for (const live of s.liveSessions) {
      if (live.overlay?.sound?.fileId === rowId) {
        live.overlay.sound.fileId = '';
        if (live.overlay.sound.preset === 'custom') live.overlay.sound.preset = 'chime';
      }
    }
  }
}

export function validOverlaySecret(live, secret) {
  const expected = String(live?.overlay?.secret || '');
  const given = String(secret || '');
  if (!expected || expected.length !== given.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

function upsertLiveContact(s, { name, email, tag = 'live-superchat' }, { add, run, now }) {
  if (!email) return '';
  let contact = s.contacts.find(row => (row.email || '').toLowerCase() === email);
  if (!contact) {
    contact = add(s, 'contacts', { name, email, phone: '', tags: [tag], company: '', notes: '', custom: {} });
    run(s, 'Contact created', { contactId: contact.id });
    return contact.id;
  }
  if (tag && !(contact.tags || []).includes(tag)) {
    contact.tags = [...(contact.tags || []), tag].slice(0, 20);
  }
  contact.updated = now();
  return contact.id;
}

function trimSuperchats(s) {
  if (s.liveSuperchats.length > 2000) s.liveSuperchats.splice(0, s.liveSuperchats.length - 2000);
}

function eligibleRaffleEntries(s, live) {
  const cfg = live.raffle || {};
  const source = cfg.source || 'superchats';
  if (source === 'manual') {
    return (cfg.candidates || []).map(name => ({ name, amount: 0, detail: 'Lista manual' }));
  }
  const min = Number(cfg.minAmount || 0);
  const byPerson = new Map();
  for (const row of s.liveSuperchats || []) {
    if (row.liveId !== live.id) continue;
    if (!countsAsRaised(row)) continue;
    if (source === 'superchats' && row.source === 'manual' && min > 0 && row.amount < min) continue;
    if (row.amount < min) continue;
    const key = (row.contactId || row.authorEmail || row.authorName || '').toLowerCase();
    if (!key) continue;
    const cur = byPerson.get(key) || { name: row.authorName, amount: 0, detail: `SuperChat (${row.source.toUpperCase()})` };
    cur.amount = Math.round((cur.amount + Number(row.amount || 0)) * 100) / 100;
    byPerson.set(key, cur);
  }
  for (const name of cfg.candidates || []) {
    const key = name.toLowerCase();
    if (!byPerson.has(key)) byPerson.set(key, { name, amount: 0, detail: 'Lista extra' });
  }
  return [...byPerson.values()];
}

// Automations: what a SuperChat, the goal and the live status tell the workflows. A test alert or an alert that came
// from an automation never fires them (no money, no loop). The goal fires once per target value.
export function liveGoalProgress(s, live) {
  const goal = normGoal(live.goal, live.color);
  const paid = (s.liveSuperchats || []).filter(row => row.liveId === live.id && countsAsRaised(row));
  const fromSuperchats = goal.autoIncludeSuperchats ? (goal.unit === 'count' ? paid.length : paid.reduce((sum, r) => sum + Number(r.amount || 0), 0)) : 0;
  const current = Math.round((goal.currentManual + fromSuperchats) * 100) / 100;
  return { goal, current, percent: goal.target > 0 ? Math.min(100, Math.round((current / goal.target) * 1000) / 10) : 0 };
}

function goalCheck(s, live, emit, contactId = '') {
  const { goal, current } = liveGoalProgress(s, live);
  if (!goal.enabled || !(goal.target > 0) || current < goal.target || live.goalReachedTarget === goal.target) return;
  live.goalReachedTarget = goal.target;
  emit(s, 'live_goal_reached', { contactId, liveId: live.id, live: live.title, target: goal.target, current, unit: goal.unit });
}

export function liveStatusEvent(s, live, emit) {
  if (!['live', 'ended'].includes(live.status)) return;
  emit(s, 'live_status_changed', { contactId: '', liveId: live.id, live: live.title, status: live.status });
}

function superchatReceived(s, live, sc, emit) {
  if (!countsAsRaised(sc)) return;
  emit(s, 'live_superchat_received', { contactId: sc.contactId || '', liveId: live.id, live: live.title, superchatId: sc.id,
    name: sc.authorName, amount: sc.amount, message: sc.message, source: sc.source });
  goalCheck(s, live, emit, sc.contactId || '');
}

/** The workflow action "Mostrar alerta na live": a message on the OBS screen, outside the money raised. */
export function liveWorkflowAlert(s, { liveId, name, message, pin = false }, { add, now }) {
  const live = (s.liveSessions || []).find(row => row.id === liveId);
  if (!live) return { problem: 'live não encontrada' };
  if (live.status === 'ended' || !live.active) return { problem: 'live encerrada ou desativada' };
  const text = str(message, 500);
  if (!text) return { problem: 'mensagem vazia' };
  s.liveSuperchats ??= [];
  const row = add(s, 'liveSuperchats', { liveId: live.id, contactId: '', authorName: str(name, 80) || live.title, authorEmail: '', amount: 0, currency: 'BRL',
    message: text, source: 'workflow', status: 'paid', pinned: Boolean(pin), test: false, replayCount: 0, invoiceId: '', shownAt: '' });
  if (pin) {
    for (const item of s.liveSuperchats) if (item.liveId === live.id) item.pinned = item.id === row.id;
    live.pinnedMessageId = row.id;
  }
  trimSuperchats(s);
  live.updated = now();
  return { id: row.id };
}

export function liveCommand(s, command, { add, run, now }) {
  const { type, id: rowId, data: d = {} } = command;
  s.liveSessions ??= [];
  s.liveSuperchats ??= [];

  const live = s.liveSessions.find(row => row.id === (d.liveId || rowId));
  if (!live) fail('Live não encontrada.', 404);

  if (type === 'live-superchat-create') {
    const authorName = str(d.authorName ?? d.name, 80) || fail('Informe o nome de quem enviou.');
    const authorEmail = mail(d.authorEmail ?? d.email ?? '');
    const amount = money(d.amount ?? live.minAmount ?? 5, 1, 50000);
    const message = str(d.message, 500);
    const source = one(d.source, ['pix', 'manual', 'youtube'], 'manual');
    // A test alert plays on the OBS screen only: no contact in the CRM, no money raised.
    const test = Boolean(d.test);
    const contactId = test ? '' : upsertLiveContact(s, { name: authorName, email: authorEmail }, { add, run, now });
    const row = add(s, 'liveSuperchats', {
      liveId: live.id, contactId, authorName, authorEmail: test ? '' : authorEmail, amount, currency: 'BRL',
      message, source, status: 'paid', pinned: Boolean(d.pin), test, replayCount: 0, invoiceId: '', shownAt: ''
    });
    if (d.pin) live.pinnedMessageId = row.id;
    trimSuperchats(s);
    live.updated = now();
    superchatReceived(s, live, row, run);
    return row.id;
  }

  if (type === 'live-superchat-checkout') {
    if (!live.active || live.status === 'ended') fail('Esta live não está aceitando SuperChats no momento.', 409);
    const authorName = str(d.name ?? d.authorName, 80) || fail('Informe seu nome.');
    const authorEmail = mail(d.email ?? d.authorEmail) || fail('Informe um e-mail válido.');
    const amount = money(d.amount, Math.max(1, Number(live.minAmount || 5)), 50000);
    const message = str(d.message, 500) || fail('Escreva uma mensagem para aparecer na tela.');
    const contactId = upsertLiveContact(s, { name: authorName, email: authorEmail, tag: 'live-superchat' }, { add, run, now });
    const superchat = add(s, 'liveSuperchats', {
      liveId: live.id, contactId, authorName, authorEmail, amount, currency: 'BRL',
      message, source: 'pix', status: 'pending', pinned: false, test: false, replayCount: 0, invoiceId: '', shownAt: ''
    });
    const invoice = add(s, 'invoices', {
      title: `SuperChat · ${live.title}`.slice(0, 120),
      contactId,
      value: amount,
      due: now().slice(0, 10),
      status: 'Open',
      liveSuperchat: { liveId: live.id, superchatId: superchat.id }
    });
    superchat.invoiceId = invoice.id;
    trimSuperchats(s);
    return { invoiceId: invoice.id, superchatId: superchat.id };
  }

  if (type === 'live-superchat-state') {
    const op = one(d.op || d.state, ['pin', 'unpin', 'shown', 'skip', 'paid', 'replay', 'clear_queue'], '');
    if (!op) fail('Ação de SuperChat inválida.');
    if (op === 'clear_queue') {
      live.clearedBefore = now();
      live.updated = now();
      return live.id;
    }
    if (op === 'unpin') {
      for (const item of s.liveSuperchats) if (item.liveId === live.id) item.pinned = false;
      live.pinnedMessageId = '';
      live.updated = now();
      return live.id;
    }
    const sc = s.liveSuperchats.find(item => item.id === (d.superchatId || rowId) && item.liveId === live.id);
    if (!sc) fail('SuperChat não encontrado.', 404);
    if (op === 'pin') {
      for (const item of s.liveSuperchats) if (item.liveId === live.id) item.pinned = item.id === sc.id;
      live.pinnedMessageId = sc.id;
    } else if (op === 'shown') {
      sc.status = 'shown';
      sc.shownAt ||= now();
    } else if (op === 'skip') {
      sc.status = 'skipped';
      if (live.pinnedMessageId === sc.id) live.pinnedMessageId = '';
      sc.pinned = false;
    } else if (op === 'paid') {
      const wasPending = sc.status === 'pending';
      sc.status = 'paid';
      if (wasPending) superchatReceived(s, live, sc, run);
    } else if (op === 'replay') {
      sc.status = 'paid';
      sc.replayCount = (sc.replayCount || 0) + 1;
    }
    sc.updated = now();
    live.updated = now();
    return sc.id;
  }

  if (type === 'live-overlay-control') {
    const rawOp = String(d.op || d.action || '');
    const op = one(rawOp, ['pause', 'resume', 'toggle-pause', 'clear-screen', 'rotate_secret', 'rotate-secret', 'status'], '');
    if (!op) fail('Comando de overlay inválido.');
    if (op === 'pause') live.paused = true;
    else if (op === 'resume') live.paused = false;
    else if (op === 'toggle-pause') live.paused = !live.paused;
    else if (op === 'clear-screen') {
      for (const item of s.liveSuperchats) if (item.liveId === live.id) item.pinned = false;
      live.pinnedMessageId = '';
      live.clearedBefore = now();
    }
    else if (op === 'rotate_secret' || op === 'rotate-secret') live.overlay.secret = secretToken();
    else if (op === 'status') {
      const prior = live.status;
      live.status = one(d.status, ['draft', 'live', 'ended'], live.status);
      if (prior !== live.status) liveStatusEvent(s, live, run);
    }
    live.updated = now();
    return live.id;
  }

  if (type === 'live-qr-create') {
    const mode = one(d.mode, ['live', 'url', 'whatsapp', 'store', 'form'], 'live');
    const name = str(d.name, 80) || `QR · ${live.title}`.slice(0, 80);
    const fg = hex(d.fg, live.qr?.fg || '#101828');
    const bg = hex(d.bg, live.qr?.bg || '#ffffff');
    let qrData;
    if (mode === 'live') qrData = { name, type: 'live', targetId: live.id, active: true, fg, bg };
    else if (mode === 'url') qrData = { name, type: 'url', url: str(d.url, 1000) || fail('Informe o endereço https:// do QR Code.'), active: true, fg, bg };
    else if (mode === 'whatsapp') qrData = { name, type: 'whatsapp', phone: str(d.phone, 30), message: str(d.message, 500), active: true, fg, bg };
    else if (mode === 'store') qrData = { name, type: 'store', targetId: str(d.targetId, 40), active: true, fg, bg };
    else qrData = { name, type: 'form', targetId: str(d.targetId, 40), active: true, fg, bg };
    const created = add(s, 'qrCodes', qrFields.qrCodes(s, qrData));
    live.qr = { ...(live.qr || {}), enabled: true, qrId: created.id, fg, bg, ...(d.label !== undefined ? { label: str(d.label, 80) } : {}) };
    live.updated = now();
    return created.id;
  }

  if (type === 'live-goal-adjust') {
    live.goal = normGoal({ ...(live.goal || {}), ...d, enabled: d.enabled !== undefined ? d.enabled : live.goal?.enabled }, live.color);
    live.updated = now();
    goalCheck(s, live, run);
    return live.id;
  }

  if (type === 'live-poll-save') {
    const rawOpts = Array.isArray(d.options) ? d.options : (live.poll?.options || []);
    const cleanOpts = rawOpts.map((item, idx) => {
      const label = typeof item === 'string' ? str(item, 80) : str(item?.label, 80);
      if (!label) return null;
      const priorOpt = !d.resetVotes && typeof item === 'object' ? (live.poll?.options || []).find(o => o.id === item.id) : null;
      return { id: str(item?.id, 36) || `opt_${idx + 1}`, label, votes: d.resetVotes ? 0 : (priorOpt ? priorOpt.votes : Number(item?.votes || 0)) };
    }).filter(Boolean).slice(0, 5);
    if (cleanOpts.length < 2) fail('Informe pelo menos 2 opções para a enquete.');
    const question = str(d.question ?? live.poll?.question, 140) || fail('Informe a pergunta da enquete.');
    live.poll = normPoll({
      id: d.resetVotes ? secretToken().slice(0, 12) : (live.poll?.id || 'poll_1'),
      enabled: d.enabled !== undefined ? Boolean(d.enabled) : true,
      status: one(d.status ?? live.poll?.status, ['draft', 'open', 'closed'], 'open'),
      question,
      position: d.position ?? live.poll?.position ?? 'bottom-left',
      options: cleanOpts
    });
    live.updated = now();
    return live.poll.id;
  }

  if (type === 'live-poll-vote') {
    if (!live.active || !live.poll?.enabled || live.poll?.status !== 'open') fail('A enquete não está aberta para votação no momento.', 409);
    const optId = str(d.optionId, 36);
    const opt = live.poll.options?.find(row => row.id === optId);
    if (!opt) fail('Opção da enquete inválida.', 404);
    opt.votes = Number(opt.votes || 0) + 1;
    live.updated = now();
    return opt.votes;
  }

  if (type === 'live-raffle-draw') {
    live.raffle = normRaffle({ ...(live.raffle || {}), ...(d.config || {}), enabled: true });
    const entries = eligibleRaffleEntries(s, live);
    if (!entries.length) fail('Não há participantes elegíveis para sortear com os filtros atuais.', 400);
    const picked = entries[randomInt(0, entries.length)];
    live.raffle.lastWinner = {
      drawId: secretToken().slice(0, 12),
      name: picked.name,
      amount: picked.amount,
      detail: picked.detail,
      drawnAt: now()
    };
    live.updated = now();
    return live.raffle.lastWinner;
  }

  // An on-screen message without money (MCP and the chat of the sub-account); the workflow action uses the same path.
  if (type === 'live-alert') {
    const out = liveWorkflowAlert(s, { liveId: live.id, name: d.name, message: d.message, pin: Boolean(d.pin) }, { add, now });
    if (out.problem) fail(`Não deu para mostrar o alerta: ${out.problem}.`, 409);
    return out.id;
  }

  if (type === 'live-raffle-clear') {
    live.raffle = normRaffle({ ...(live.raffle || {}), lastWinner: null });
    live.updated = now();
    return live.id;
  }

  if (type === 'live-payment-link-create') {
    const productId = str(d.productId, 60);
    const product = s.products?.find(p => p.id === productId);
    if (!product) fail('Produto não encontrado.', 404);
    const link = add(s, 'paymentLinks', { name: str(d.name || product.name, 120), productId: product.id, active: true });
    live.showcase = normShowcase({
      ...(live.showcase || {}),
      enabled: true,
      kind: 'paymentLink',
      targetId: link.id,
      title: live.showcase?.title || product.name
    }, s);
    live.updated = now();
    return link.id;
  }

  fail('Comando de live desconhecido.');
}

/** Called from AbacatePay invoice settlement when a SuperChat invoice is paid. */
export function settleLiveSuperchat(s, invoice, at = new Date().toISOString(), emit = null) {
  const info = invoice?.liveSuperchat;
  if (!info?.liveId || !info?.superchatId) return null;
  const live = s.liveSessions?.find(row => row.id === info.liveId);
  const sc = s.liveSuperchats?.find(row => row.id === info.superchatId && row.liveId === info.liveId);
  if (!sc) return null;
  const wasPending = sc.status === 'pending';
  if (wasPending) sc.status = 'paid';
  sc.updated = at;
  if (live) live.updated = at;
  if (wasPending && live && emit) superchatReceived(s, live, sc, emit);
  return sc;
}

function resolveShowcase(s, live, { base, workspace }) {
  const cfg = live.showcase || {};
  if (!cfg.enabled) return { enabled: false };
  let title = cfg.title || '';
  let subtitle = cfg.subtitle || '';
  let priceText = cfg.priceText || '';
  let targetUrl = cfg.url || '';

  if (cfg.kind === 'offer' && cfg.targetId) {
    const offer = s.offers?.find(o => o.id === cfg.targetId);
    if (offer) {
      title ||= offer.title;
      subtitle ||= offer.description;
      priceText ||= offer.type === 'free' ? 'Gratuito' : (offer.priceLabel || brl(offer.price));
      if (!targetUrl && offer.status === 'published') targetUrl = `${base}/o/${workspace}/${offer.id}`;
    }
  } else if (cfg.kind === 'paymentLink' && cfg.targetId) {
    const link = s.paymentLinks?.find(l => l.id === cfg.targetId);
    const product = link ? s.products?.find(p => p.id === link.productId) : null;
    if (link) {
      title ||= product?.name || link.name;
      subtitle ||= product?.description || '';
      priceText ||= product ? brl(product.price) : '';
      if (!targetUrl && link.active) targetUrl = `${base}/pagar/${workspace}/${link.id}`;
    }
  } else if (cfg.kind === 'product' && cfg.targetId) {
    const product = s.products?.find(p => p.id === cfg.targetId);
    const link = s.paymentLinks?.find(l => l.productId === cfg.targetId && l.active);
    if (product) {
      title ||= product.name;
      subtitle ||= product.description || '';
      priceText ||= brl(product.price);
      if (!targetUrl && link) targetUrl = `${base}/pagar/${workspace}/${link.id}`;
    }
  }

  const qrSvgMarkup = cfg.showQr && targetUrl
    ? qrSvg(targetUrl, { fg: '#101828', bg: '#ffffff', size: 108, margin: 2, label: title || 'Oferta' })
    : '';

  return {
    enabled: Boolean(title || targetUrl),
    kind: cfg.kind || 'custom',
    title,
    subtitle: str(subtitle, 110),
    priceText,
    badgeText: cfg.badgeText || 'Oferta ao vivo',
    ctaLabel: cfg.ctaLabel || 'Garantir agora',
    url: targetUrl,
    displayUrl: targetUrl ? targetUrl.replace(/^https?:\/\//, '') : '',
    position: cfg.position || 'bottom-left',
    showQr: Boolean(cfg.showQr && targetUrl),
    qrSvgMarkup
  };
}

/** Build the safe public OBS overlay snapshot + SHA-256 delta mark (similar to inbox-live.mjs). */
export function overlaySnapshot(s, liveId, { base, workspace }) {
  const live = s.liveSessions?.find(row => row.id === liveId);
  if (!live) return null;
  const clearedAt = live.clearedBefore ? Date.parse(live.clearedBefore) : 0;
  const items = (s.liveSuperchats || []).filter(row => row.liveId === live.id);
  const paidItems = items.filter(countsAsRaised);

  const alerts = items
    .filter(row => row.status === 'paid' && (!clearedAt || Date.parse(row.updated || row.created) >= clearedAt))
    .sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')))
    .slice(-20)
    .map(({ id, authorName, amount, message, source, replayCount, created, test }) => ({ id, authorName, amount, message, source, replayCount: replayCount || 0, created, test: Boolean(test) }));

  const pinnedRow = live.pinnedMessageId ? items.find(row => row.id === live.pinnedMessageId && row.status !== 'skipped') : null;
  const pinned = pinnedRow ? { id: pinnedRow.id, authorName: pinnedRow.authorName, amount: pinnedRow.amount, message: pinnedRow.message } : null;

  // Compute Goal
  const { goal: goalCfg, current: goalCurrent, percent: goalPercent } = liveGoalProgress(s, live);

  // Compute Top Supporters Ranking
  const rankCfg = normRanking(live.ranking);
  const rankMap = new Map();
  for (const row of paidItems) {
    const key = (row.contactId || row.authorEmail || row.authorName || '').toLowerCase();
    if (!key) continue;
    const prev = rankMap.get(key) || { name: row.authorName, total: 0, count: 0 };
    prev.total = Math.round((prev.total + Number(row.amount || 0)) * 100) / 100;
    prev.count += 1;
    rankMap.set(key, prev);
  }
  const topDonors = [...rankMap.values()]
    .sort((a, b) => b.total - a.total || b.count - a.count)
    .slice(0, rankCfg.limit);

  // Compute Poll
  const pollCfg = normPoll(live.poll);
  const totalVotes = pollCfg.options.reduce((sum, o) => sum + Number(o.votes || 0), 0);
  const poll = {
    ...pollCfg,
    totalVotes,
    options: pollCfg.options.map(o => ({
      ...o,
      pct: totalVotes > 0 ? Math.round((Number(o.votes || 0) / totalVotes) * 100) : 0
    }))
  };

  // Compute Raffle
  const raffleCfg = normRaffle(live.raffle);
  const raffleEligibleCount = eligibleRaffleEntries(s, live).length;

  // Compute QR
  let qrUrl = '';
  let displayUrl = '';
  let qrFg = live.qr?.fg || '#101828';
  let qrBg = live.qr?.bg || '#ffffff';
  if (live.qr?.enabled !== false) {
    if (live.qr?.qrId) {
      const qr = s.qrCodes?.find(row => row.id === live.qr.qrId && row.active);
      if (qr && qrTarget(s, qr, { base, workspace })) {
        qrUrl = `${base}/q/${workspace}/${qr.id}`;
        displayUrl = qrUrl.replace(/^https?:\/\//, '');
        qrFg = qr.fg || qrFg;
        qrBg = qr.bg || qrBg;
      }
    } else if (live.active) {
      qrUrl = `${base}/ao-vivo/${workspace}/${live.id}`;
      displayUrl = qrUrl.replace(/^https?:\/\//, '');
    }
  }
  const qrSvgMarkup = qrUrl
    ? qrSvg(qrUrl, { fg: qrFg, bg: qrBg, size: Number(live.qr?.size || 152), margin: 2, label: live.qr?.label || 'QR Code' })
    : '';

  const soundCfg = normSound(live.overlay?.sound, s);
  const customAudioSrc = soundCfg.preset === 'custom'
    ? (soundCfg.fileId
      ? `/api/live/overlay-audio/${encodeURIComponent(workspace)}/${encodeURIComponent(live.id)}/${encodeURIComponent(soundCfg.fileId)}?secret=${encodeURIComponent(live.overlay?.secret || '')}`
      : soundCfg.customUrl)
    : '';

  const payload = {
    liveId: live.id,
    title: live.title,
    status: live.status,
    color: live.color,
    paused: Boolean(live.paused),
    showAlerts: live.overlay?.showAlerts !== false,
    showPinned: live.overlay?.showPinned !== false,
    alertDurationSec: Number(live.overlay?.alertDurationSec || 8),
    alertPosition: live.overlay?.alertPosition || 'top-center',
    theme: live.overlay?.theme || 'glass',
    sound: { ...soundCfg, customAudioSrc },
    tts: normTts(live.overlay?.tts),
    style: normStyle(live.overlay?.style, live.color),
    tiers: normTiers(live.overlay?.tiers),
    alerts,
    pinned,
    goal: { ...goalCfg, current: goalCurrent, percent: goalPercent },
    ranking: { ...rankCfg, items: topDonors },
    poll,
    raffle: { ...raffleCfg, eligibleCount: raffleEligibleCount },
    showcase: resolveShowcase(s, live, { base, workspace }),
    qr: {
      enabled: Boolean(qrUrl) && live.qr?.enabled !== false,
      position: live.qr?.position || 'bottom-right',
      size: Number(live.qr?.size || 152),
      label: live.qr?.label || '',
      showUrl: live.qr?.showUrl !== false,
      targetUrl: qrUrl,
      displayUrl,
      fg: qrFg,
      bg: qrBg
    },
    qrSvgMarkup
  };
  const mark = createHash('sha256').update(JSON.stringify(payload)).digest('base64url').slice(0, 16);
  return { ...payload, mark };
}

const shortHash = value => createHash('sha256').update(JSON.stringify(value)).digest('base64url').slice(0, 16);

/** What changed in the lives since the studio's last look (mark = "sessions.superchats"), like inbox-live.mjs. */
export function liveChanges(state, mark = '') {
  const seen = String(mark).split('.'), changed = {};
  const now = ['liveSessions', 'liveSuperchats'].map((key, index) => {
    const value = state?.[key] || [];
    const sum = shortHash(value);
    if (sum !== seen[index]) changed[key] = value;
    return sum;
  }).join('.');
  return Object.keys(changed).length ? { mark: now, state: changed } : { mark: now };
}

/** The part of a live the public page may show while it is open: no OBS key, no e-mails, no test alerts. */
export function publicLiveState(s, liveId, { base, workspace }) {
  const snap = overlaySnapshot(s, liveId, { base, workspace });
  if (!snap) return null;
  const live = s.liveSessions.find(row => row.id === liveId);
  const feed = (s.liveSuperchats || [])
    .filter(row => row.liveId === liveId && countsAsRaised(row))
    .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))
    .slice(0, 25)
    .map(row => ({ id: row.id, authorName: row.authorName, amount: row.amount, message: row.message, pinned: live.pinnedMessageId === row.id }));
  const { qrSvgMarkup: _qr, ...showcase } = snap.showcase;
  const payload = {
    status: live.status,
    accepting: Boolean(live.active && live.status !== 'ended'),
    goal: snap.goal,
    ranking: snap.ranking,
    poll: snap.poll,
    showcase,
    feed
  };
  return { ...payload, mark: shortHash(payload) };
}

/** The text the server voice reads for a SuperChat of the live ("teste" = the editor's sample), or why it cannot. */
export function voiceRequest(s, liveId, superchatId) {
  const live = s.liveSessions?.find(row => row.id === liveId);
  if (!live) fail('Live não encontrada.', 404);
  const tts = normTts(live.overlay?.tts);
  if (!tts.enabled || tts.engine !== 'openai') fail('A voz da IA não está ligada nesta live.', 409);
  if (superchatId === 'teste') return { live, tts, text: voiceLine(tts.template, VOICE_SAMPLE) };
  const sc = s.liveSuperchats?.find(row => row.id === superchatId && row.liveId === liveId && row.status !== 'skipped' && row.status !== 'pending');
  if (!sc || Number(sc.amount || 0) < tts.minAmount) fail('Este SuperChat não tem voz.', 404);
  return { live, tts, text: voiceLine(tts.template, sc) };
}
