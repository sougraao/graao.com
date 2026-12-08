// Shared helpers and HTML renderers for Live Studio (YouTube lives, SuperChats, overlay editor and live widgets).
import { qrSvg } from './qr.js';

export const LIVE_STATUSES = [
  ['draft', 'Rascunho'],
  ['live', 'Ao vivo'],
  ['ended', 'Encerrada']
];

export const QR_POSITIONS = [
  ['bottom-right', 'Inferior direita'],
  ['bottom-left', 'Inferior esquerda'],
  ['top-right', 'Superior direita'],
  ['top-left', 'Superior esquerda']
];

export const WIDGET_POSITIONS = [
  ['top-left', 'Superior esquerda'],
  ['top-right', 'Superior direita'],
  ['bottom-left', 'Inferior esquerda'],
  ['bottom-right', 'Inferior direita'],
  ['top-center', 'Superior central'],
  ['bottom-center', 'Inferior central']
];

export const ALERT_POSITIONS = [
  ['top-center', 'Superior central'],
  ['bottom-center', 'Inferior central'],
  ['top-right', 'Superior direita'],
  ['bottom-left', 'Inferior esquerda']
];

export const OVERLAY_THEMES = [
  ['glass', 'Vidro (Liquid Glass)'],
  ['dark', 'Escuro sólido'],
  ['light', 'Claro']
];

export const SOUND_PRESETS = [
  ['chime', 'Sino suave (Chime)'],
  ['coin', 'Moeda / PIX'],
  ['pop', 'Pop minimalista'],
  ['fanfare', 'Fanfarra curta'],
  ['bell', 'Campainha cristalina'],
  ['custom', 'Áudio personalizado (MP3/WAV/URL)'],
  ['none', 'Sem som (Silencioso)']
];

export const ANIMATIONS = [
  ['slide', 'Deslizar'],
  ['pop', 'Pop elástico'],
  ['zoom', 'Zoom suave'],
  ['fade', 'Fade discreto']
];

export const TIER_PRESETS = [
  { minAmount: 5, label: 'Apoio', color: '#ff6b1a', bgColor: '#121212', soundPreset: 'inherit', confetti: false, extraSec: 0 },
  { minAmount: 25, label: 'Destaque', color: '#1fe5f0', bgColor: '#062a2c', soundPreset: 'coin', confetti: false, extraSec: 2 },
  { minAmount: 100, label: 'Super VIP', color: '#ffd52a', bgColor: '#1f1606', soundPreset: 'fanfare', confetti: true, extraSec: 5 }
];

export const SUPERCHAT_PRESETS = [5, 10, 25, 50, 100];

// Voz dos SuperChats: 'openai' gera o áudio no servidor (toca no OBS); 'browser' usa a voz do computador.
export const VOICE_ENGINES = [
  ['openai', 'Voz da IA (toca no OBS, usa a OpenAI da agência)'],
  ['browser', 'Voz do computador (grátis, costuma ficar muda no OBS)']
];
export const SPEECH_VOICES = [
  ['nova', 'Nova (feminina, animada)'], ['coral', 'Coral (feminina, calorosa)'], ['shimmer', 'Shimmer (feminina, suave)'],
  ['sage', 'Sage (feminina, calma)'], ['alloy', 'Alloy (neutra)'], ['ash', 'Ash (masculina, clara)'],
  ['echo', 'Echo (masculina, firme)'], ['onyx', 'Onyx (masculina, grave)'], ['fable', 'Fable (masculina, expressiva)']
];
export const VOICE_SAMPLE = { authorName: 'Participante Teste', amount: 15, message: 'Testando a voz da live!' };

/** What the voice reads for a SuperChat, from the live's template ({nome}, {valor}, {mensagem}). */
export function voiceLine(template, item) {
  return String(template || '{nome} enviou {valor}: {mensagem}')
    .replace(/\{nome\}/gi, item?.authorName || '')
    .replace(/\{valor\}/gi, brl(item?.amount))
    .replace(/\{mensagem\}/gi, item?.message || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const hex = (value, fallback = '#ff6b1a') => /^#[0-9a-f]{6}$/i.test(value || '') ? value.toLowerCase() : fallback;
/** A SuperChat that counts as money raised: paid or already shown, and not a test alert. */
// An automation alert (source 'workflow') shows on screen like a test: it is not money raised.
export const countsAsRaised = row => (row?.status === 'paid' || row?.status === 'shown') && !row?.test && row?.source !== 'workflow';
export const brl = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));

/** Extract a 11-char YouTube video ID from watch/live/youtu.be/shorts/embed URLs or a bare ID. */
export function youtubeVideoId(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  try {
    const u = new URL(value);
    const host = u.hostname.replace(/^www\.|^m\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0] || '';
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v') || '';
      if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const marker = parts.findIndex(p => ['live', 'embed', 'shorts', 'v'].includes(p));
      if (marker >= 0 && /^[A-Za-z0-9_-]{11}$/.test(parts[marker + 1] || '')) return parts[marker + 1];
    }
  } catch { /* ignore invalid URLs */ }
  return '';
}

/** The blocks of the public page that change during the live; the page swaps them when /public-state reports a change. */
export function renderPublicFragments(view, accentColor) {
  const accent = hex(accentColor, '#ff6b1a');
  const goal = view?.goal;
  const goalHtml = goal?.enabled
    ? `<section class="lv-card">
        <div class="lv-row-between">
          <h2 class="lv-h">${esc(goal.title)}</h2>
          <span class="lv-amount">${esc(goal.unit === 'count' ? `${goal.current} / ${goal.target}` : `${brl(goal.current)} de ${brl(goal.target)}`)} (${goal.percent}%)</span>
        </div>
        <div class="lv-goal-bar"><span style="width:${Math.min(100, Number(goal.percent || 0))}%;background:${hex(goal.color, accent)}"></span></div>
      </section>`
    : '';

  const showcase = view?.showcase;
  const showcaseHtml = showcase?.enabled
    ? `<section class="lv-card lv-showcase">
        <div class="lv-row-between lv-top">
          <div class="lv-stack-4">
            <span class="lv-pill lv-self-start">${esc(showcase.badgeText)}</span>
            <h2 class="lv-h lv-h-lg">${esc(showcase.title)}</h2>
            ${showcase.subtitle ? `<p class="lv-fine">${esc(showcase.subtitle)}</p>` : ''}
          </div>
          ${showcase.priceText ? `<strong class="lv-price">${esc(showcase.priceText)}</strong>` : ''}
        </div>
        ${showcase.url ? `<a class="lv-btn lv-btn-link" href="${esc(showcase.url)}" target="_blank" rel="noopener">${esc(showcase.ctaLabel || 'Garantir agora')}</a>` : ''}
      </section>`
    : '';

  const poll = view?.poll;
  const pollHtml = poll?.enabled && poll.status !== 'draft'
    ? `<section class="lv-card" id="lv-poll-card" data-poll-id="${esc(poll.id)}" data-poll-open="${poll.status === 'open' ? '1' : '0'}">
        <div class="lv-row-between">
          <h2 class="lv-h">${esc(poll.question)}</h2>
          <span class="lv-fine">${poll.totalVotes} voto${poll.totalVotes === 1 ? '' : 's'}</span>
        </div>
        <div class="lv-poll-opts">
          ${poll.options.map(opt => `<button type="button" class="lv-poll-opt" data-opt="${esc(opt.id)}" ${poll.status === 'open' ? '' : 'disabled'}>
            <span class="lv-poll-fill" style="width:${opt.pct}%"></span>
            <span class="lv-poll-row"><b>${esc(opt.label)}</b><span>${opt.pct}%</span></span>
          </button>`).join('')}
        </div>
        <p class="lv-fine" data-poll-msg>${poll.status === 'open' ? 'Toque em uma opção para votar.' : 'Votação encerrada.'}</p>
      </section>`
    : '';

  const ranking = view?.ranking;
  const rankingHtml = ranking?.enabled && ranking.items?.length
    ? `<section class="lv-card">
        <h2 class="lv-h">${esc(ranking.title)}</h2>
        <ol class="lv-rank">
          ${ranking.items.map((item, idx) => `<li><span>${idx + 1}. ${esc(item.name)}</span>${ranking.showTotal !== false ? `<b>${esc(brl(item.total))}</b>` : ''}</li>`).join('')}
        </ol>
      </section>`
    : '';

  const feed = view?.feed || [];
  const feedHtml = feed.length
    ? feed.map(item => `<article class="lv-sc-item${item.pinned ? ' is-pinned' : ''}">
        <header><strong>${esc(item.authorName)}</strong><span class="lv-amount">${esc(brl(item.amount))}</span></header>
        ${item.message ? `<p>${esc(item.message)}</p>` : ''}
      </article>`).join('')
    : '<p class="lv-empty">Nenhum SuperChat ainda. Seja a primeira pessoa a enviar!</p>';

  return { goal: goalHtml, showcase: showcaseHtml, poll: pollHtml, ranking: rankingHtml, feed: feedHtml };
}

export function renderPublicLivePage(live, superchats, { workspace, abacateReady = false, status = '', snapshot = null, view = null, brand = null }) {
  // Whose live this is: the subaccount's logo (Marca or profile) and name above the title.
  const brandHtml = brand?.name || brand?.logo
    ? `<div class="lv-brand">${brand.logo ? `<img src="${esc(brand.logo)}" alt="">` : ''}${brand.name ? `<span>${esc(brand.name)}</span>` : ''}</div>`
    : '';
  const accent = hex(live.color, '#ff6b1a');
  const videoId = youtubeVideoId(live.youtubeUrl);
  const minAmount = Math.max(1, Number(live.minAmount || 5));
  const presets = SUPERCHAT_PRESETS.filter(v => v >= minAmount);
  if (!presets.length || presets[0] > minAmount) presets.unshift(minAmount);
  const feed = (superchats || [])
    .filter(countsAsRaised)
    .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))
    .slice(0, 25)
    .map(row => ({ authorName: row.authorName, amount: row.amount, message: row.message, pinned: live.pinnedMessageId === row.id }));
  const parts = renderPublicFragments(view || { ...(snapshot || {}), feed }, accent);
  const notice = status === 'pago'
    ? '<p class="lv-notice ok" role="status">SuperChat enviado! Assim que o pagamento PIX confirmar, seu destaque aparece na transmissão.</p>'
    : status === 'voltou'
      ? '<p class="lv-notice" role="status">O pagamento não foi concluído. Você pode tentar novamente quando quiser.</p>'
      : '';

  const player = videoId
    ? `<div class="lv-player"><iframe src="https://www.youtube-nocookie.com/embed/${esc(videoId)}?rel=0" title="${esc(live.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`
    : `<div class="lv-player lv-player-empty"><div><span class="lv-pill">${live.status === 'live' ? 'Ao vivo' : 'Transmissão YouTube'}</span><h2>${esc(live.title)}</h2><p>${live.host ? `Com ${esc(live.host)}` : 'Envie seu SuperChat via PIX para aparecer na tela da live.'}</p></div></div>`;

  const formHtml = abacateReady
    ? `<form class="lv-form" id="sc-form" novalidate>
        <div class="lv-presets" role="group" aria-label="Valores rápidos">
          ${presets.slice(0, 5).map((val, idx) => `<button type="button" class="lv-preset${idx === 0 ? ' is-on' : ''}" data-preset="${val}">${esc(brl(val))}</button>`).join('')}
        </div>
        <div class="lv-two">
          <label>Seu nome *<input name="name" required maxlength="80" autocomplete="name" placeholder="Como aparece na tela"></label>
          <label>Valor (R$) *<input name="amount" type="number" step="1" min="${minAmount}" max="50000" required value="${minAmount}"></label>
        </div>
        <label>E-mail (para recibo) *<input name="email" type="email" required maxlength="160" autocomplete="email" placeholder="voce@exemplo.com"></label>
        <label>Mensagem na tela *<textarea name="message" required rows="3" maxlength="300" placeholder="Escreva sua pergunta ou mensagem para aparecer na live..."></textarea></label>
        <p class="lv-error" id="sc-error" role="alert" hidden></p>
        <button class="lv-btn" type="submit">Enviar SuperChat via PIX</button>
        <p class="lv-fine">Pagamento processado com segurança via PIX/AbacatePay.</p>
      </form>`
    : '<div class="lv-notice">Os SuperChats por PIX ainda não estão abertos nesta live. Volte em instantes.</div>';

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(live.title)} · Ao Vivo</title>
<style>
*{box-sizing:border-box}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#f5f5f5;background:#0d0d0d;min-height:100vh}
.lv-wrap{max-width:1180px;margin:0 auto;padding:24px 16px 48px;display:grid;gap:20px}
.lv-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
.lv-head-main{display:grid;gap:10px;min-width:0}
.lv-brand{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600;color:#a2a2a2}
.lv-brand img{display:block;height:28px;max-width:140px;object-fit:contain}
.lv-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.lv-title h1{margin:0;font-size:clamp(22px,3vw,30px);line-height:1.2}
.lv-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:${accent}26;color:${accent};border:1px solid ${accent}66}
.lv-pill.is-live::before{content:"";width:7px;height:7px;border-radius:50%;background:${accent}}
.lv-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(310px,1fr);gap:20px;align-items:start}
.lv-card{background:#171717;border:1px solid rgba(255,255,255,.09);border-radius:18px;padding:20px;display:grid;gap:14px}
.lv-showcase{border-color:${accent}66;background:linear-gradient(155deg,${accent}14,#171717 60%)}
.lv-player{position:relative;width:100%;aspect-ratio:16/9;border-radius:16px;overflow:hidden;background:#080808;border:1px solid rgba(255,255,255,.1)}
.lv-player iframe{width:100%;height:100%;border:0;display:block}
.lv-player-empty{display:grid;place-items:center;text-align:center;padding:32px;background:radial-gradient(600px 300px at 50% 0%,${accent}24,transparent),#121212}
.lv-player-empty h2{margin:12px 0 6px;font-size:24px}.lv-player-empty p{margin:0;color:#a2a2a2}
.lv-desc{margin:0;color:#cbcbcb;white-space:pre-line}
.lv-goal-bar{height:12px;border-radius:999px;background:#0d0d0d;overflow:hidden;border:1px solid rgba(255,255,255,.1)}
.lv-goal-bar span{display:block;height:100%;border-radius:999px;transition:width .3s ease}
.lv-poll-opts{display:grid;gap:8px}
.lv-poll-opt{position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.14);border-radius:12px;background:#121212;color:#fff;padding:11px 14px;text-align:left;font:inherit;cursor:pointer}
.lv-poll-opt:disabled{cursor:default;opacity:.85}
.lv-poll-fill{position:absolute;inset:0 auto 0 0;background:${accent}38;transition:width .3s ease}
.lv-poll-row{position:relative;z-index:1;display:flex;justify-content:space-between;gap:8px;font-size:14px}
.lv-rank{margin:0;padding:0;list-style:none;display:grid;gap:6px}
.lv-rank li{display:flex;justify-content:space-between;padding:8px 10px;border-radius:10px;background:#1e1e1e;font-size:13.5px}
.lv-presets{display:flex;flex-wrap:wrap;gap:8px}
.lv-preset{padding:7px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#1f1f1f;color:#f5f5f5;font:inherit;font-weight:600;cursor:pointer}
.lv-preset.is-on{background:${accent};border-color:${accent};color:#111}
.lv-two{display:grid;grid-template-columns:1.3fr .7fr;gap:10px}
.lv-form{display:grid;gap:12px}
.lv-form label{display:grid;gap:5px;font-size:13px;font-weight:600;color:#d4d4d4}
.lv-form input,.lv-form textarea{width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#0f0f0f;color:#fff;font:inherit}
.lv-form input:focus,.lv-form textarea:focus{outline:2px solid ${accent};outline-offset:1px}
.lv-btn{min-height:46px;border:0;border-radius:12px;background:${accent};color:#111;font:inherit;font-weight:800;cursor:pointer;padding:12px 18px}
.lv-btn:disabled{opacity:.6;cursor:wait}
.lv-fine,.lv-empty{margin:0;font-size:12.5px;color:#a2a2a2}
.lv-error{margin:0;color:#ff6b81;font-weight:600;font-size:13.5px}
.lv-notice{padding:12px 14px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-size:13.5px;margin:0}
.lv-notice.ok{background:rgba(21,127,60,.18);border-color:rgba(46,204,113,.4);color:#b9f6ca}
.lv-feed{display:grid;gap:10px;max-height:360px;overflow:auto}
.lv-sc-item{padding:12px 14px;border-radius:12px;background:#1e1e1e;border:1px solid rgba(255,255,255,.08);display:grid;gap:5px}
.lv-sc-item.is-pinned{border-color:${accent};box-shadow:0 0 0 1px ${accent}55}
.lv-sc-item header{display:flex;justify-content:space-between;align-items:center;gap:8px}
.lv-sc-item p{margin:0;color:#e7e7e7;font-size:14px}
.lv-amount{font-weight:800;color:${accent};font-size:13.5px}
.lv-row-between{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}
.lv-row-between.lv-top{align-items:flex-start;gap:12px}
.lv-stack-4{display:grid;gap:4px}
.lv-self-start{justify-self:start}
.lv-h{margin:0;font-size:16px;line-height:1.3}.lv-h-lg{margin-top:4px;font-size:18px}
.lv-price{font-size:20px;color:${accent}}
.lv-btn-link{text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}
.lv-col{display:grid;gap:16px;align-content:start}
.lv-col > [data-part]:empty{display:none}
@media (max-width:860px){.lv-grid,.lv-two{grid-template-columns:minmax(0,1fr)}}
</style></head><body><main class="lv-wrap">
<header class="lv-head"><div class="lv-head-main">${brandHtml}<div class="lv-title"><span class="lv-pill${live.status === 'live' ? ' is-live' : ''}" id="lv-status">${live.status === 'live' ? 'AO VIVO' : 'YOUTUBE LIVE'}</span><h1>${esc(live.title)}</h1></div></div>${live.host ? `<span class="lv-fine">Apresentação: <b>${esc(live.host)}</b></span>` : ''}</header>
${notice}
<div class="lv-grid">
  <section class="lv-col">${player}<div data-part="goal">${parts.goal}</div><div data-part="showcase">${parts.showcase}</div><div data-part="poll">${parts.poll}</div>${live.description ? `<div class="lv-card"><p class="lv-desc">${esc(live.description)}</p></div>` : ''}</section>
  <aside class="lv-col">
    <section class="lv-card"><h2 class="lv-h lv-h-lg">Mandar SuperChat</h2>${formHtml}</section>
    <div data-part="ranking">${parts.ranking}</div>
    <section class="lv-card"><h2 class="lv-h">SuperChats recentes</h2><div class="lv-feed" data-part="feed">${parts.feed}</div></section>
  </aside>
</div>
</main>
<script>
const STATE_URL = ${JSON.stringify(`/api/live/public-state/${encodeURIComponent(workspace)}/${encodeURIComponent(live.id)}`)};
const VOTE_URL = ${JSON.stringify(`/api/live/${encodeURIComponent(workspace)}/${encodeURIComponent(live.id)}/vote`)};
let mark = ${JSON.stringify(view?.mark || '')};
let liveNow = ${JSON.stringify(live.status === 'live')};
const form = document.getElementById('sc-form');
if (form) {
  const err = document.getElementById('sc-error');
  const amountInput = form.elements.amount;
  for (const btn of form.querySelectorAll('[data-preset]')) {
    btn.addEventListener('click', () => {
      amountInput.value = btn.dataset.preset;
      form.querySelectorAll('[data-preset]').forEach(el => el.classList.toggle('is-on', el === btn));
    });
  }
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    err.hidden = true;
    if (!form.reportValidity()) return;
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      const res = await fetch(${JSON.stringify(`/api/live/${encodeURIComponent(workspace)}/${encodeURIComponent(live.id)}/superchat`)}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.elements.name.value,
          email: form.elements.email.value,
          amount: Number(form.elements.amount.value),
          message: form.elements.message.value
        })
      });
      const data = await res.json();
      if (!res.ok || !data.payUrl) throw new Error(data.error || 'Não foi possível iniciar o pagamento.');
      location.href = data.payUrl;
    } catch (failure) {
      err.textContent = failure.message;
      err.hidden = false;
      submitBtn.disabled = false;
    }
  });
}
// Enquete: um voto por enquete neste aparelho; os botões ficam travados depois do voto, mesmo quando o bloco se atualiza.
function lockVotedPoll(){
  const card = document.getElementById('lv-poll-card');
  if (!card) return;
  const voted = localStorage.getItem('graao_poll_voted_' + card.dataset.pollId);
  if (card.dataset.pollOpen !== '1' || !voted) return;
  card.querySelectorAll('[data-opt]').forEach(b => { b.disabled = true; });
  const msg = card.querySelector('[data-poll-msg]');
  if (msg) msg.textContent = 'Seu voto já foi registrado nesta enquete.';
}
document.addEventListener('click', async ev => {
  const btn = ev.target.closest('#lv-poll-card [data-opt]');
  if (!btn || btn.disabled) return;
  const card = btn.closest('#lv-poll-card');
  const msg = card.querySelector('[data-poll-msg]');
  card.querySelectorAll('[data-opt]').forEach(b => { b.disabled = true; });
  try {
    const res = await fetch(VOTE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ optionId: btn.dataset.opt }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao votar.');
    localStorage.setItem('graao_poll_voted_' + card.dataset.pollId, btn.dataset.opt);
    await refresh();
    lockVotedPoll();
    const after = document.querySelector('#lv-poll-card [data-poll-msg]');
    if (after) after.textContent = 'Voto computado! Obrigado por participar.';
  } catch (e) {
    if (msg) msg.textContent = e.message;
    card.querySelectorAll('[data-opt]').forEach(b => { b.disabled = false; });
  }
});
lockVotedPoll();
// Ao vivo: a página pergunta o que mudou (meta, enquete, ranking, oferta e SuperChats) e troca só esses blocos.
async function refresh(){
  try {
    const res = await fetch(STATE_URL + (mark ? '?mark=' + encodeURIComponent(mark) : ''), { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data.unchanged) return;
    mark = data.mark;
    liveNow = data.status === 'live';
    for (const [part, html] of Object.entries(data.html || {})) {
      const box = document.querySelector('[data-part="' + part + '"]');
      if (box && box.innerHTML !== html) box.innerHTML = html;
    }
    const pill = document.getElementById('lv-status');
    if (pill) { pill.textContent = liveNow ? 'AO VIVO' : 'YOUTUBE LIVE'; pill.classList.toggle('is-live', liveNow); }
    lockVotedPoll();
  } catch {}
}
function tick(){
  setTimeout(async () => { if (!document.hidden) await refresh(); tick(); }, liveNow ? 5000 : 20000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
tick();
</script></body></html>`;
}

/** Render a standalone transparent OBS Browser Source HTML page with live visual customization, audio synth/TTS, and interactive widgets. */
export function renderOverlayPage(snapshot, { workspace, liveId, secret, only = '', preview = false, stream = true }) {
  const accent = hex(snapshot.style?.accentColor || snapshot.color, '#ff6b1a');
  const theme = snapshot.theme || 'glass';
  const qrImg = snapshot.qr?.enabled && snapshot.qr?.targetUrl
    ? qrSvg(snapshot.qr.targetUrl, { fg: snapshot.qr.fg || '#101828', bg: snapshot.qr.bg || '#ffffff', size: Number(snapshot.qr.size || 152), margin: 2, label: snapshot.qr.label || 'QR Code' })
    : '';
  const initialJson = JSON.stringify({ ...snapshot, qrSvgMarkup: qrImg }).replace(/</g, '\\u003c');

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Overlay OBS · ${esc(snapshot.title || 'Live')}</title>
<style>
*{box-sizing:border-box}
:root{
  --ov-scale:1;--ov-radius:18px;--ov-alpha:.86;--ov-blur:16px;
  --ov-bg-rgb:16,18,24;--ov-border-rgb:255,255,255;--ov-text:#ffffff;--ov-accent:${accent};
  --ov-ox:0px;--ov-oy:28px;
}
html,body{margin:0;padding:0;width:100vw;height:100vh;overflow:hidden;background:transparent !important;background-color:transparent !important;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ov-text)}
.ov-root{position:relative;width:100%;height:100%;pointer-events:none}
.ov-anchor{position:absolute;z-index:16;display:flex;flex-direction:column;gap:12px;max-width:min(460px,88vw);pointer-events:none}
.ov-anchor.pos-top-left{top:var(--ov-oy);left:calc(28px + var(--ov-ox));align-items:flex-start}
.ov-anchor.pos-top-right{top:var(--ov-oy);right:calc(28px - var(--ov-ox));align-items:flex-end}
.ov-anchor.pos-bottom-left{bottom:var(--ov-oy);left:calc(28px + var(--ov-ox));align-items:flex-start}
.ov-anchor.pos-bottom-right{bottom:var(--ov-oy);right:calc(28px - var(--ov-ox));align-items:flex-end}
.ov-anchor.pos-top-center{top:var(--ov-oy);left:calc(50% + var(--ov-ox));transform:translateX(-50%);align-items:center;z-index:24;max-width:min(520px,92vw)}
.ov-anchor.pos-bottom-center{bottom:var(--ov-oy);left:calc(50% + var(--ov-ox));transform:translateX(-50%);align-items:center;z-index:22;max-width:min(520px,92vw)}
.ov-slot{display:grid;gap:12px;max-width:100%}
.ov-zone{max-width:100%}
.ov-card,.ov-qr,.ov-widget{
  padding:15px 19px;border-radius:var(--ov-radius);display:grid;gap:8px;
  transform-origin:center center;zoom:var(--ov-scale);
  background:rgba(var(--ov-bg-rgb),var(--ov-alpha));backdrop-filter:blur(var(--ov-blur));
  border:1px solid rgba(var(--ov-border-rgb),.22);color:var(--ov-text);
  box-shadow:0 18px 48px rgba(0,0,0,.44);
}
.ov-card{width:min(460px,90vw)}
.ov-widget{width:min(340px,84vw)}
.theme-dark .ov-card,.theme-dark .ov-qr,.theme-dark .ov-widget{background:rgba(var(--ov-bg-rgb),1);border:2px solid var(--ov-accent);backdrop-filter:none}
.theme-light .ov-card,.theme-light .ov-qr,.theme-light .ov-widget{background:rgba(255,255,255,.95);border:2px solid var(--ov-accent);color:#181818;backdrop-filter:none}
.ov-qr{z-index:15;justify-items:center;text-align:center;max-width:270px;gap:6px}
.ov-qr-box{background:#fff;padding:8px;border-radius:12px;line-height:0}
.ov-qr-box svg{display:block;width:100%;height:auto}
.ov-qr-label{font-weight:800;font-size:14px;line-height:1.25}
.ov-qr-url{font-size:11px;opacity:.78;word-break:break-all}
.ov-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.ov-author{font-weight:800;font-size:17px}
.ov-badge{padding:4px 10px;border-radius:999px;background:var(--ov-accent);color:#111;font-weight:900;font-size:13.5px;white-space:nowrap}
.ov-msg{margin:0;font-size:15.5px;line-height:1.4;word-break:break-word}
.ov-pin-tag,.ov-w-tag{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ov-accent)}
.ov-w-title{margin:0;font-size:15px;font-weight:800;line-height:1.3}
.ov-bar{height:10px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden}
.theme-light .ov-bar{background:rgba(0,0,0,.1)}
.ov-bar > span{display:block;height:100%;border-radius:999px;background:var(--ov-accent);transition:width .35s ease}
.ov-rank-list{margin:0;padding:0;list-style:none;display:grid;gap:5px}
.ov-rank-list li{display:flex;justify-content:space-between;gap:10px;font-size:13.5px;padding:5px 8px;border-radius:8px;background:rgba(255,255,255,.07)}
.ov-poll-list{display:grid;gap:6px}
.ov-poll-row{position:relative;overflow:hidden;border-radius:10px;padding:7px 10px;background:rgba(255,255,255,.08);display:flex;justify-content:space-between;gap:8px;font-size:13px;font-weight:600}
.ov-poll-row > i{position:absolute;inset:0 auto 0 0;background:color-mix(in srgb,var(--ov-accent) 34%,transparent);font-style:normal}
.ov-poll-row > span{position:relative;z-index:1}
.ov-showcase-grid{display:flex;align-items:center;gap:12px}
.ov-showcase-qr{flex:none;background:#fff;padding:5px;border-radius:8px;line-height:0}
.ov-showcase-qr svg{display:block;width:72px;height:72px}
.ov-anim-slide{animation:ovSlide .38s cubic-bezier(.16,1,.3,1)}
.ov-anim-pop{animation:ovPop .42s cubic-bezier(.34,1.56,.64,1)}
.ov-anim-zoom{animation:ovZoom .35s ease-out}
.ov-anim-fade{animation:ovFade .35s ease}
.is-hidden{display:none !important}
body.is-preview{background:#131313 !important;background-image:linear-gradient(45deg,#1c1c1c 25%,transparent 25%),linear-gradient(-45deg,#1c1c1c 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#1c1c1c 75%),linear-gradient(-45deg,transparent 75%,#1c1c1c 75%) !important;background-size:32px 32px !important;background-position:0 0,0 16px,16px -16px,-16px 0 !important}
.ov-preview-bar{position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:35;padding:4px 12px;border-radius:999px;background:rgba(18,18,18,.88);border:1px solid rgba(255,255,255,.16);color:#d3d3d3;font-size:11px;pointer-events:none;white-space:nowrap}
.ov-empty-guide{position:fixed;inset:50% auto auto 50%;transform:translate(-50%,-50%);z-index:10;width:min(480px,90vw);padding:20px 24px;border-radius:18px;background:rgba(18,18,18,.9);border:1px dashed rgba(255,255,255,.26);color:#fafafa;text-align:center;line-height:1.5;pointer-events:none}
.ov-empty-guide b{display:block;font-size:16px;margin-bottom:6px;color:var(--ov-accent)}
.ov-empty-guide p{margin:0;font-size:13.5px;color:#d3d3d3}
.ov-confetti{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:50}
.ov-confetti i{position:absolute;top:-12px;width:9px;height:14px;border-radius:2px;animation:ovFall 2.2s linear forwards}
@keyframes ovSlide{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes ovPop{from{opacity:0;transform:scale(.72)}to{opacity:1;transform:scale(1)}}
@keyframes ovZoom{from{opacity:0;transform:scale(1.16)}to{opacity:1;transform:scale(1)}}
@keyframes ovFade{from{opacity:0}to{opacity:1}}
@keyframes ovFall{to{transform:translateY(105vh) rotate(540deg);opacity:.2}}
</style></head><body class="theme-${esc(theme)}${preview ? ' is-preview' : ''}">
<div class="ov-root" id="ov-root">
  ${preview ? '<div class="ov-preview-bar" id="ov-preview-bar">Modo prévia · Fundo 100% transparente no OBS</div><div class="ov-empty-guide is-hidden" id="ov-empty-guide"><b>Overlay conectado e aguardando eventos</b><p id="ov-empty-reason"></p></div>' : ''}
  <div class="ov-anchor pos-top-left" id="ov-anchor-top-left"></div>
  <div class="ov-anchor pos-top-center" id="ov-anchor-top-center"></div>
  <div class="ov-anchor pos-top-right" id="ov-anchor-top-right"></div>
  <div class="ov-anchor pos-bottom-left" id="ov-anchor-bottom-left"></div>
  <div class="ov-anchor pos-bottom-center" id="ov-anchor-bottom-center"></div>
  <div class="ov-anchor pos-bottom-right" id="ov-anchor-bottom-right"></div>
  <div class="ov-slot ov-zone" id="ov-zone"><div id="ov-alert-slot"></div><div id="ov-pin-slot"></div></div>
  <div class="ov-slot" id="ov-slot-goal"></div>
  <div class="ov-slot" id="ov-slot-ranking"></div>
  <div class="ov-slot" id="ov-slot-poll"></div>
  <div class="ov-slot" id="ov-slot-raffle"></div>
  <div class="ov-slot" id="ov-slot-showcase"></div>
  <aside class="ov-slot ov-qr is-hidden" id="ov-qr">
    <div class="ov-qr-box" id="ov-qr-svg">${qrImg}</div>
    <div class="ov-qr-label" id="ov-qr-label"></div>
    <div class="ov-qr-url is-hidden" id="ov-qr-url"></div>
  </aside>
  <div class="ov-confetti" id="ov-confetti"></div>
</div>
<script>
const STATE_URL = ${JSON.stringify(`/api/live/overlay-state/${encodeURIComponent(workspace)}/${encodeURIComponent(liveId)}?secret=${encodeURIComponent(secret)}`)};
const STREAM_URL = ${JSON.stringify(`/api/live/overlay-stream/${encodeURIComponent(workspace)}/${encodeURIComponent(liveId)}?secret=${encodeURIComponent(secret)}`)};
const ONLY = ${JSON.stringify(only)};
const PREVIEW = ${JSON.stringify(Boolean(preview))};
const STREAM = ${JSON.stringify(Boolean(stream))};
const VOICE_URL = ${JSON.stringify(`/api/live/overlay-voice/${encodeURIComponent(workspace)}/${encodeURIComponent(liveId)}/`)};
const SECRET = ${JSON.stringify(String(secret || ''))};
let state = ${initialJson};
const seenAlerts = new Set();
let queue = [];
let playing = false;
let alertTimer = null;
let lastRaffleId = state.raffle?.lastWinner?.drawId || '';
let audioCtx = null;

function esc(v){ return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[ch]); }
function brl(v){ return new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' }).format(Number(v || 0)); }
function hexToRgb(h){
  const m = String(h || '').replace('#','');
  if (!/^[0-9a-f]{6}$/i.test(m)) return '16,18,24';
  return parseInt(m.slice(0,2),16)+','+parseInt(m.slice(2,4),16)+','+parseInt(m.slice(4,6),16);
}
function getAudioCtx(){
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(()=>{});
  return audioCtx;
}
function playTone(ctx, gainNode, freq, startOffset, dur, type = 'sine'){
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  g.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
  g.gain.linearRampToValueAtTime(0.24, ctx.currentTime + startOffset + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + dur);
  osc.connect(g); g.connect(gainNode);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + dur + 0.02);
}
function playSynth(preset, volumePct){
  if (!preset || preset === 'none' || volumePct <= 0) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const master = ctx.createGain();
  master.gain.value = Math.max(0, Math.min(1.5, Number(volumePct || 85) / 100));
  master.connect(ctx.destination);
  if (preset === 'coin'){ playTone(ctx, master, 987.77, 0, 0.14, 'triangle'); playTone(ctx, master, 1318.51, 0.09, 0.34, 'triangle'); return; }
  if (preset === 'pop'){ playTone(ctx, master, 420, 0, 0.1, 'sine'); playTone(ctx, master, 680, 0.06, 0.14, 'sine'); return; }
  if (preset === 'fanfare'){ playTone(ctx, master, 523.25, 0, 0.16, 'triangle'); playTone(ctx, master, 659.25, 0.12, 0.16, 'triangle'); playTone(ctx, master, 783.99, 0.24, 0.18, 'triangle'); playTone(ctx, master, 1046.5, 0.38, 0.45, 'triangle'); return; }
  if (preset === 'bell'){ playTone(ctx, master, 880, 0, 0.48, 'sine'); playTone(ctx, master, 1760, 0.02, 0.28, 'sine'); return; }
  playTone(ctx, master, 587.33, 0, 0.18, 'sine'); playTone(ctx, master, 880, 0.11, 0.36, 'sine');
}
function playAlertSound(presetOverride){
  const cfg = state.sound || {};
  const preset = presetOverride && presetOverride !== 'inherit' ? presetOverride : (cfg.preset || 'chime');
  const vol = Number(cfg.volume ?? 85);
  if (preset === 'none' || vol <= 0) return;
  if (preset === 'custom' && cfg.customAudioSrc) {
    try {
      const a = new Audio(cfg.customAudioSrc);
      a.crossOrigin = 'anonymous';
      const ctx = getAudioCtx();
      if (ctx) {
        const src = ctx.createMediaElementSource(a);
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, Math.min(1.5, vol / 100));
        src.connect(gain); gain.connect(ctx.destination);
      } else {
        a.volume = Math.min(1, vol / 100);
      }
      a.play().catch(() => playSynth('chime', vol));
      return;
    } catch {}
  }
  playSynth(preset === 'custom' ? 'chime' : preset, vol);
}
function browserVoice(text, tts){
  if (typeof window.speechSynthesis === 'undefined') return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    u.rate = Math.max(0.7, Math.min(1.5, Number(tts.rate || 1.05)));
    u.pitch = Math.max(0.7, Math.min(1.4, Number(tts.pitch || 1)));
    const pt = window.speechSynthesis.getVoices().find(v => /pt[-_]br/i.test(v.lang));
    if (pt) u.voice = pt;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {}
}
// Voz da IA: o MP3 vem do servidor (a voz do navegador costuma ficar muda no OBS). Uma voz por vez, em fila;
// se o servidor não responder, cai para a voz do computador.
let voiceChain = Promise.resolve();
function playServerVoice(url, fallback){
  return new Promise(resolve => {
    const a = new Audio(url);
    let done = false;
    const finish = ok => { if (done) return; done = true; if (!ok) fallback(); resolve(); };
    a.addEventListener('ended', () => finish(true));
    a.addEventListener('error', () => finish(false));
    try {
      const ctx = getAudioCtx();
      const vol = Math.max(0, Math.min(1.5, Number(state.sound?.volume ?? 85) / 100));
      if (ctx) { const src = ctx.createMediaElementSource(a); const gain = ctx.createGain(); gain.gain.value = vol; src.connect(gain); gain.connect(ctx.destination); }
      else a.volume = Math.min(1, vol);
    } catch {}
    a.play().catch(() => finish(false));
    setTimeout(() => finish(true), 45000);
  });
}
function speakMessage(item){
  const tts = state.tts || {};
  if (!tts.enabled || Number(item.amount || 0) < Number(tts.minAmount || 0)) return;
  const text = String(tts.template || '{nome} enviou {valor}: {mensagem}')
    .replace(/\{nome\}/gi, item.authorName || '')
    .replace(/\{valor\}/gi, brl(item.amount))
    .replace(/\{mensagem\}/gi, item.message || '');
  if (tts.engine !== 'openai') { browserVoice(text, tts); return; }
  const target = item.id ? encodeURIComponent(item.id) : 'teste';
  const url = VOICE_URL + target + '?secret=' + encodeURIComponent(SECRET) + (item.id ? '' : '&voice=' + encodeURIComponent(tts.voice || 'nova'));
  voiceChain = voiceChain.then(() => new Promise(r => setTimeout(r, 700))).then(() => playServerVoice(url, () => browserVoice(text, tts)));
}
function launchConfetti(color){
  const box = document.getElementById('ov-confetti');
  if (!box) return;
  const palette = [color || '#ff6b1a', '#ffd52a', '#1fe5f0', '#ffffff', '#ff3d8d'];
  for (let i = 0; i < 28; i++) {
    const p = document.createElement('i');
    p.style.left = Math.round(Math.random() * 100) + 'vw';
    p.style.background = palette[i % palette.length];
    p.style.animationDelay = (Math.random() * 0.45).toFixed(2) + 's';
    box.appendChild(p);
    setTimeout(() => p.remove(), 2700);
  }
}
function tierFor(amount){
  const list = Array.isArray(state.tiers) ? state.tiers : [];
  let matched = null;
  for (const t of list) if (Number(amount || 0) >= Number(t.minAmount || 0)) matched = t;
  return matched;
}
function applyVars(){
  const st = state.style || {};
  const root = document.documentElement;
  root.style.setProperty('--ov-scale', String(st.scale || 1));
  root.style.setProperty('--ov-radius', String(st.radius ?? 18) + 'px');
  root.style.setProperty('--ov-alpha', String(st.opacity ?? 0.86));
  root.style.setProperty('--ov-blur', String(st.blur ?? 16) + 'px');
  root.style.setProperty('--ov-bg-rgb', hexToRgb(st.bgColor || '#121212'));
  root.style.setProperty('--ov-border-rgb', hexToRgb(st.borderColor || '#ffffff'));
  root.style.setProperty('--ov-text', st.textColor || '#ffffff');
  root.style.setProperty('--ov-accent', st.accentColor || state.color || '#ff6b1a');
  root.style.setProperty('--ov-ox', String(st.offsetX ?? 0) + 'px');
  const minY = PREVIEW ? Math.max(36, Number(st.offsetY ?? 28)) : Number(st.offsetY ?? 28);
  root.style.setProperty('--ov-oy', String(minY) + 'px');
}
function placeInAnchor(el, pos){
  const anchor = document.getElementById('ov-anchor-' + (pos || 'top-left')) || document.getElementById('ov-anchor-top-left');
  if (anchor && el && el.parentElement !== anchor) anchor.appendChild(el);
}
function renderWidgets(){
  const g = state.goal;
  const gSlot = document.getElementById('ov-slot-goal');
  if (g?.enabled && (!ONLY || ONLY === 'goal')) {
    placeInAnchor(gSlot, g.position || 'top-left');
    gSlot.className = 'ov-slot';
    const lbl = g.unit === 'count' ? (g.current + ' / ' + g.target) : (brl(g.current) + ' / ' + brl(g.target));
    gSlot.innerHTML = '<article class="ov-widget"><span class="ov-w-tag">Meta ao vivo</span><div class="ov-head"><b class="ov-w-title">' + esc(g.title) + '</b><span class="ov-badge" style="background:' + esc(g.color || state.color) + '">' + esc(g.percent + '%') + '</span></div><div class="ov-bar"><span style="width:' + Math.min(100, Number(g.percent || 0)) + '%;background:' + esc(g.color || state.color) + '"></span></div><small style="opacity:.82">' + esc(lbl) + '</small></article>';
  } else gSlot.innerHTML = '';

  const r = state.ranking;
  const rSlot = document.getElementById('ov-slot-ranking');
  if (r?.enabled && r.items?.length && (!ONLY || ONLY === 'ranking')) {
    placeInAnchor(rSlot, r.position || 'top-right');
    rSlot.className = 'ov-slot';
    rSlot.innerHTML = '<article class="ov-widget"><span class="ov-w-tag">' + esc(r.title) + '</span><ol class="ov-rank-list">' + r.items.map((it, idx) => '<li><span>#' + (idx + 1) + ' ' + esc(it.name) + '</span><b>' + (r.showTotal !== false ? esc(brl(it.total)) : '') + '</b></li>').join('') + '</ol></article>';
  } else rSlot.innerHTML = '';

  const p = state.poll;
  const pSlot = document.getElementById('ov-slot-poll');
  if (p?.enabled && p.status !== 'draft' && (!ONLY || ONLY === 'poll')) {
    placeInAnchor(pSlot, p.position || 'bottom-left');
    pSlot.className = 'ov-slot';
    pSlot.innerHTML = '<article class="ov-widget"><span class="ov-w-tag">' + (p.status === 'open' ? 'Enquete ao vivo' : 'Resultado da enquete') + ' · ' + esc(p.totalVotes) + ' votos</span><b class="ov-w-title">' + esc(p.question) + '</b><div class="ov-poll-list">' + p.options.map(o => '<div class="ov-poll-row"><i style="width:' + o.pct + '%"></i><span>' + esc(o.label) + '</span><span>' + o.pct + '%</span></div>').join('') + '</div></article>';
  } else pSlot.innerHTML = '';

  const rf = state.raffle;
  const rfSlot = document.getElementById('ov-slot-raffle');
  if (rf?.enabled && rf.lastWinner?.name && (!ONLY || ONLY === 'raffle')) {
    placeInAnchor(rfSlot, rf.position || 'bottom-center');
    rfSlot.className = 'ov-slot';
    rfSlot.innerHTML = '<article class="ov-widget ov-anim-pop" style="border-color:var(--ov-accent);border-width:2px"><span class="ov-w-tag">' + esc(rf.title) + ' · Sorteado!</span><div class="ov-head"><span class="ov-author">' + esc(rf.lastWinner.name) + '</span>' + (rf.lastWinner.amount ? '<span class="ov-badge">' + esc(brl(rf.lastWinner.amount)) + '</span>' : '') + '</div>' + (rf.lastWinner.detail ? '<small style="opacity:.82">' + esc(rf.lastWinner.detail) + '</small>' : '') + '</article>';
  } else rfSlot.innerHTML = '';

  const sh = state.showcase;
  const shSlot = document.getElementById('ov-slot-showcase');
  if (sh?.enabled && (!ONLY || ONLY === 'showcase')) {
    placeInAnchor(shSlot, sh.position || 'bottom-left');
    shSlot.className = 'ov-slot';
    shSlot.innerHTML = '<article class="ov-widget"><span class="ov-w-tag">' + esc(sh.badgeText) + '</span><div class="ov-showcase-grid">' + (sh.qrSvgMarkup ? '<div class="ov-showcase-qr">' + sh.qrSvgMarkup + '</div>' : '') + '<div style="display:grid;gap:4px"><b class="ov-w-title">' + esc(sh.title) + '</b>' + (sh.priceText ? '<span class="ov-badge" style="justify-self:start">' + esc(sh.priceText) + '</span>' : '') + (sh.displayUrl ? '<small style="opacity:.78;word-break:break-all">' + esc(sh.displayUrl) + '</small>' : '') + '</div></div></article>';
  } else shSlot.innerHTML = '';
}
function syncPreviewGuide(showQr){
  if (!PREVIEW) return;
  const guide = document.getElementById('ov-empty-guide');
  const reason = document.getElementById('ov-empty-reason');
  const qrOn = showQr ?? Boolean(state.qr?.enabled && state.qrSvgMarkup && (!ONLY || ONLY === 'qr'));
  const hasWidgets = Boolean(
    (state.goal?.enabled && (!ONLY || ONLY === 'goal')) ||
    (state.ranking?.enabled && state.ranking?.items?.length && (!ONLY || ONLY === 'ranking')) ||
    (state.poll?.enabled && state.poll?.status !== 'draft' && (!ONLY || ONLY === 'poll')) ||
    (state.raffle?.enabled && state.raffle?.lastWinner?.name && (!ONLY || ONLY === 'raffle')) ||
    (state.showcase?.enabled && (!ONLY || ONLY === 'showcase'))
  );
  const hasVisible = Boolean((state.pinned && state.showPinned && (!ONLY || ONLY === 'pinned')) || qrOn || playing || queue.length || hasWidgets);
  if (guide && reason) {
    if (hasVisible) guide.classList.add('is-hidden');
    else {
      reason.textContent = 'Esta live ainda não tem elementos ativos visíveis nesta URL. Ative a página pública, ligue um widget (QR, Meta, Enquete, Vitrine) ou clique em "Testar som & alerta".';
      guide.classList.remove('is-hidden');
    }
  }
}
function renderStatic(){
  document.body.className = 'theme-' + (state.theme || 'glass') + (PREVIEW ? ' is-preview' : '');
  applyVars();
  const st = state.style || {};
  const zone = document.getElementById('ov-zone');
  placeInAnchor(zone, state.alertPosition || 'top-center');
  zone.className = 'ov-slot ov-zone';

  const pinSlot = document.getElementById('ov-pin-slot');
  if (state.pinned && state.showPinned && (!ONLY || ONLY === 'pinned')) {
    const msg = st.showMessage === false ? '' : String(state.pinned.message || '').slice(0, Number(st.maxChars || 280));
    pinSlot.innerHTML = '<article class="ov-card"><span class="ov-pin-tag">' + esc(st.pinnedTag || 'Fixado na tela') + '</span><div class="ov-head"><span class="ov-author">' + esc(state.pinned.authorName) + '</span>' + (st.showAmount !== false && Number(state.pinned.amount) > 0 ? '<span class="ov-badge">' + esc(brl(state.pinned.amount)) + '</span>' : '') + '</div>' + (msg ? '<p class="ov-msg">' + esc(msg) + '</p>' : '') + '</article>';
  } else {
    pinSlot.innerHTML = '';
  }

  const qrEl = document.getElementById('ov-qr');
  const showQr = Boolean(state.qr?.enabled && state.qrSvgMarkup && (!ONLY || ONLY === 'qr'));
  placeInAnchor(qrEl, state.qr?.position || 'bottom-right');
  qrEl.className = 'ov-slot ov-qr' + (showQr ? '' : ' is-hidden');
  if (state.qrSvgMarkup) document.getElementById('ov-qr-svg').innerHTML = state.qrSvgMarkup;
  document.getElementById('ov-qr-label').textContent = state.qr?.label || '';
  const urlEl = document.getElementById('ov-qr-url');
  if (state.qr?.showUrl && state.qr?.displayUrl) { urlEl.textContent = state.qr.displayUrl; urlEl.classList.remove('is-hidden'); }
  else { urlEl.classList.add('is-hidden'); }

  renderWidgets();
  if (PREVIEW) syncPreviewGuide(showQr);
}
function showAlertItem(item, soundOn = true){
  playing = true;
  syncPreviewGuide();
  const st = state.style || {};
  const tier = tierFor(item.amount);
  const anim = 'ov-anim-' + (st.animation || 'slide');
  const cardBg = tier?.bgColor ? ('rgba(' + hexToRgb(tier.bgColor) + ',' + (st.opacity ?? 0.9) + ')') : '';
  const cardAccent = tier?.color || st.accentColor || state.color || '#ff6b1a';
  const msg = st.showMessage === false ? '' : String(item.message || '').slice(0, Number(st.maxChars || 280));
  const badgeHtml = st.showAmount !== false && Number(item.amount) > 0 ? '<span class="ov-badge" style="background:' + esc(cardAccent) + '">' + esc(brl(item.amount)) + '</span>' : '';
  const tierTag = tier?.label ? '<span class="ov-pin-tag" style="color:' + esc(cardAccent) + '">' + esc(tier.label) + '</span>' : '';
  const slot = document.getElementById('ov-alert-slot');
  slot.innerHTML = '<article class="ov-card ' + anim + '" style="' + (cardBg ? 'background:' + cardBg + ';border-color:' + esc(cardAccent) + ';' : '') + '">' + tierTag + '<div class="ov-head"><span class="ov-author">' + esc(item.authorName) + '</span>' + badgeHtml + '</div>' + (msg ? '<p class="ov-msg">' + esc(msg) + '</p>' : '') + '</article>';
  if (soundOn) {
    playAlertSound(tier?.soundPreset);
    speakMessage(item);
  }
  if (tier?.confetti && st.confettiOnHigh !== false) launchConfetti(cardAccent);
  const ms = (Math.max(3, Number(state.alertDurationSec || 8)) + Number(tier?.extraSec || 0)) * 1000;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { slot.innerHTML = ''; playing = false; nextAlert(); }, ms);
}
function nextAlert(){
  if (playing) return;
  if (state.paused || (ONLY && ONLY !== 'alerts') || !state.showAlerts) { syncPreviewGuide(); return; }
  const item = queue.shift();
  if (!item) { syncPreviewGuide(); return; }
  showAlertItem(item, true);
}
function applySnapshot(next){
  if (!next || next.unchanged) return;
  const newWinnerId = next.raffle?.lastWinner?.drawId || '';
  state = next;
  renderStatic();
  if (newWinnerId && newWinnerId !== lastRaffleId) {
    lastRaffleId = newWinnerId;
    playAlertSound('fanfare');
    launchConfetti(state.style?.accentColor || state.color);
  }
  for (const item of (state.alerts || [])) {
    const key = item.id + ':' + (item.replayCount || 0);
    if (!seenAlerts.has(key)) {
      seenAlerts.add(key);
      queue.push(item);
    }
  }
  nextAlert();
}
for (const item of (state.alerts || [])) {
  const key = item.id + ':' + (item.replayCount || 0);
  seenAlerts.add(key);
  queue.push(item);
}
renderStatic();
nextAlert();

if (PREVIEW) {
  window.addEventListener('message', ev => {
    if (ev.source !== window.parent || !ev.data || typeof ev.data !== 'object') return;
    if (ev.data.type === 'live-overlay-draft' && ev.data.patch) {
      state = { ...state, ...ev.data.patch };
      renderStatic();
    } else if (ev.data.type === 'live-overlay-test') {
      if (ev.data.patch) state = { ...state, ...ev.data.patch };
      renderStatic();
      clearTimeout(alertTimer);
      playing = false;
      showAlertItem(ev.data.sample || { authorName: 'Apoiador Teste', amount: 100, message: 'Testando som, animação e visual ao vivo!' }, true);
    }
  });
}

// Live updates: the stream pushes changes at once; when it drops it comes back by itself (1 s, 2 s, 4 s … up to 30 s)
// and, while it is down or on serverless hosting, the overlay asks every few seconds so no SuperChat waits long.
let streamOpen = false;
let reconnectDelay = 1000;
let pollTimer = null;
function pollEvery(){
  if (STREAM && streamOpen) return 15000;
  return state.status === 'live' ? 3000 : 10000;
}
function schedulePoll(){
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => { await pollOnce(); schedulePoll(); }, pollEvery());
}
async function pollOnce(){
  try {
    const res = await fetch(STATE_URL + '&mark=' + encodeURIComponent(state.mark || ''));
    if (res.ok) applySnapshot(await res.json());
  } catch {}
}
function connectStream(){
  if (!STREAM || typeof EventSource === 'undefined') return;
  let es;
  try { es = new EventSource(STREAM_URL); } catch { return; }
  es.onopen = () => { streamOpen = true; reconnectDelay = 1000; schedulePoll(); };
  es.onmessage = ev => { try { applySnapshot(JSON.parse(ev.data)); } catch {} };
  es.onerror = () => {
    es.close();
    streamOpen = false;
    pollOnce();
    schedulePoll();
    setTimeout(connectStream, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 30000);
  };
}
connectStream();
schedulePoll();
</script></body></html>`;
}
