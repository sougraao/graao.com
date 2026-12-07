// Sites → Lives: YouTube Live Studio with SuperChats, visual/audio overlay editor, tiers, QR and live widgets.
import { brandHighlight, brandIcon, icon } from './icons.js';
import { h, pageShell } from './screens.js';
import { siteTabs } from './forms.js';
import { qrSvg } from './qr.js';
import { ask } from './ask.js';
import { createInboxFollower } from './inbox-live.js';
import { clientOrigin } from './app-link.js';
import {
  ALERT_POSITIONS,
  ANIMATIONS,
  LIVE_STATUSES,
  OVERLAY_THEMES,
  QR_POSITIONS,
  SOUND_PRESETS,
  SPEECH_VOICES,
  SUPERCHAT_PRESETS,
  TIER_PRESETS,
  VOICE_ENGINES,
  WIDGET_POSITIONS,
  brl,
  countsAsRaised,
  youtubeVideoId
} from './live-data.js';

export const liveTabs = ['lives', 'live'];

const lv = { id: '', rev: '', draft: null, dirty: false, section: 'youtube', ovTab: 'audio' };
let env = null;

const badge = (label, tone = '') => `<span class="badge ${tone}">${h(label)}</span>`;
const when = iso => iso
  ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  : '—';

const statusMeta = {
  draft: ['Rascunho', ''],
  live: ['Ao vivo', 'red'],
  ended: ['Encerrada', '']
};

const superchatTone = {
  paid: ['Pago', 'green'],
  pending: ['Pendente PIX', 'blue'],
  shown: ['Exibido', 'green'],
  skipped: ['Oculto', '']
};

// Marcas (YouTube, AbacatePay) com a cor delas, no lugar do ícone genérico.
const mark = (id, size = 16) => `<span class="lv-mark" style="--lv-mark:${brandHighlight(id)}">${brandIcon(id, size)}</span>`;
const sourceLabel = { pix: 'PIX', manual: 'Manual', youtube: 'YouTube', workflow: 'Automação' };
const publicUrl = (c, live) => `${clientOrigin(c)}/ao-vivo/${c.workspace}/${live.id}`;
const overlayUrl = (c, live, only = '') =>
  `${location.origin}/overlay/${c.workspace}/${live.id}?secret=${encodeURIComponent(live.overlay?.secret || '')}${only ? `&only=${only}` : ''}`;

function youtubeChannels(c) {
  return (c.s.socialAccounts || []).filter(a => a.provider === 'youtube' && a.status !== 'disconnected');
}

function audioFiles(c) {
  return (c.s.files || []).filter(f => !f.trashedAt && (String(f.data || '').startsWith('data:audio/') || /\.(mp3|wav|ogg|m4a)$/i.test(f.name || '')));
}

function qrPreviewInfo(c, live) {
  if (live.qr?.qrId) {
    const qr = (c.s.qrCodes || []).find(row => row.id === live.qr.qrId);
    if (qr) {
      return {
        url: `${clientOrigin(c)}/q/${c.workspace}/${qr.id}`,
        fg: qr.fg || '#101828',
        bg: qr.bg || '#ffffff',
        label: live.qr?.label || qr.name || 'QR Code'
      };
    }
  }
  return {
    url: publicUrl(c, live),
    fg: live.qr?.fg || '#101828',
    bg: live.qr?.bg || '#ffffff',
    label: live.qr?.label || 'Envie seu SuperChat via PIX'
  };
}

function ensureDraftShape(d) {
  d.overlay ??= {};
  d.overlay.sound ??= { preset: 'chime', fileId: '', customUrl: '', volume: 85 };
  d.overlay.tts ??= { enabled: false, engine: 'openai', voice: 'nova', minAmount: 10, rate: 1.05, pitch: 1, template: '{nome} enviou {valor}: {mensagem}' };
  d.overlay.tts.engine ??= 'browser';
  d.overlay.tts.voice ??= 'nova';
  d.overlay.style ??= {
    scale: 1, radius: 18, opacity: 0.86, blur: 16,
    bgColor: '#101218', borderColor: '#ffffff', textColor: '#ffffff', accentColor: d.color || '#ff6b1a',
    animation: 'slide', offsetX: 0, offsetY: 28, pinnedTag: 'Fixado na tela',
    showAmount: true, showMessage: true, maxChars: 280, confettiOnHigh: true
  };
  d.overlay.tiers ??= [];
  d.goal ??= { enabled: false, title: 'Meta da Live', target: 500, currentManual: 0, autoIncludeSuperchats: true, unit: 'brl', position: 'top-left', color: d.color || '#ff6b1a' };
  d.ranking ??= { enabled: false, title: 'Top Apoiadores', limit: 5, position: 'top-right', showTotal: true };
  d.poll ??= { id: 'poll_1', enabled: false, status: 'draft', question: '', position: 'bottom-left', options: [{ id: 'opt_1', label: 'Sim', votes: 0 }, { id: 'opt_2', label: 'Não', votes: 0 }] };
  d.raffle ??= { enabled: false, title: 'Sorteio da Live', source: 'superchats', minAmount: 5, position: 'bottom-center', candidates: [], lastWinner: null };
  d.showcase ??= { enabled: false, kind: 'custom', targetId: '', title: '', subtitle: '', priceText: '', badgeText: 'Oferta ao vivo', ctaLabel: 'Garantir agora', url: '', position: 'bottom-left', showQr: true };
}

function listMetrics(lives, superchats) {
  const activeCount = lives.filter(row => row.status === 'live' && row.active).length;
  const paid = superchats.filter(countsAsRaised);
  const total = paid.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  return `<div class="metrics four">
    <div class="surface metric"><span>Lives criadas</span><b>${lives.length}</b></div>
    <div class="surface metric"><span>Ao vivo agora</span><b>${activeCount}</b></div>
    <div class="surface metric"><span>SuperChats pagos</span><b>${paid.length}</b></div>
    <div class="surface metric"><span>Total arrecadado</span><b>${brl(total)}</b></div>
  </div>`;
}

function listView(c) {
  const lives = [...(c.s.liveSessions || [])].sort((a, b) => String(b.updated || b.created).localeCompare(String(a.updated || a.created)));
  const superchats = c.s.liveSuperchats || [];
  const button = `<button class="primary" data-lv-new>${icon('plus', 16)} Nova live</button>`;

  const rows = lives.map(live => {
    const items = superchats.filter(sc => sc.liveId === live.id && countsAsRaised(sc));
    const total = items.reduce((sum, sc) => sum + Number(sc.amount || 0), 0);
    const [stLabel, stTone] = statusMeta[live.status] || statusMeta.draft;
    const vid = youtubeVideoId(live.youtubeUrl);
    const qrOn = live.qr?.enabled !== false;
    return `<tr>
      <td><a class="site-name" href="#sites/live/${live.id}">${mark('youtube', 16)}<span>${h(live.title)}</span></a></td>
      <td>${vid ? `<code>${h(vid)}</code>` : '<span class="dim">Sem vídeo</span>'}</td>
      <td>${badge(stLabel, stTone)} ${live.active ? '' : badge('Desativada')}</td>
      <td>${items.length} · <b>${brl(total)}</b></td>
      <td>${qrOn ? badge('QR ativo', 'green') : badge('QR oculto')}</td>
      <td>${when(live.updated || live.created)}</td>
      <td class="site-row-actions">
        ${live.active ? `<a class="icon-btn" href="/ao-vivo/${c.workspace}/${live.id}" target="_blank" rel="noopener" title="Abrir página pública" aria-label="Abrir página pública de ${h(live.title)}">${icon('external', 15)}</a>` : ''}
        <a class="secondary site-open" href="#sites/live/${live.id}">Estúdio</a>
      </td>
    </tr>`;
  }).join('');

  return pageShell({
    title: 'Sites',
    desc: 'Gerencie lives no YouTube, receba SuperChats via PIX, enquetes, sorteios, metas e overlays editáveis no OBS.',
    cta: button,
    className: 'sites-page lv-page',
    tabs: { key: 'sites', label: 'Seções de sites', current: 'lives', items: siteTabs },
    content: `${listMetrics(lives, superchats)}${rows
      ? `<div class="surface table-shell"><table class="site-table"><thead><tr><th scope="col">Live</th><th scope="col">Vídeo YouTube</th><th scope="col">Status</th><th scope="col">SuperChats</th><th scope="col">QR Code</th><th scope="col">Atualizada</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<div class="surface empty site-empty">${mark('youtube', 28)}<strong>Nenhuma live criada ainda</strong><p>Conecte sua transmissão do YouTube, ative SuperChats por PIX, metas, enquetes e QR Codes dinâmicos no OBS.</p>${button}</div>`}`
  });
}

function loadDraft(c) {
  const live = (c.s.liveSessions || []).find(row => row.id === c.studio.project);
  if (!live) return null;
  if (lv.id !== live.id || (!lv.dirty && lv.rev !== (live.updated || live.created))) {
    if (lv.id !== live.id) lv.section = 'youtube';
    const clone = structuredClone(live);
    ensureDraftShape(clone);
    Object.assign(lv, { id: live.id, rev: live.updated || live.created, dirty: false, draft: clone });
  }
  return live;
}

function youtubeSectionHtml(c, live) {
  const d = lv.draft;
  const videoId = youtubeVideoId(d.youtubeUrl);
  const channels = youtubeChannels(c);
  const payConnected = Boolean(c.pay?.connected);
  const pub = publicUrl(c, live);

  const preview = videoId
    ? `<div class="lv-yt-frame"><iframe src="https://www.youtube-nocookie.com/embed/${h(videoId)}?rel=0" title="${h(d.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`
    : `<div class="lv-yt-frame lv-yt-empty">${mark('youtube', 32)}<strong>Cole o link da live no YouTube</strong><p>Funciona com links <code>youtube.com/watch?v=...</code>, <code>youtube.com/live/...</code> ou <code>youtu.be/...</code>.</p></div>`;

  const gatewayNotice = payConnected
    ? `<div class="lv-banner ok">${mark('abacatepay', 18)}<div><b>PIX via AbacatePay ativo</b><p>SuperChats pagos na página pública entram como alertas no OBS e criam/marcam contatos no CRM automaticamente.</p></div></div>`
    : `<div class="lv-banner">${icon('pay', 18)}<div><b>AbacatePay não conectado nesta subconta</b><p>Visitantes só conseguem pagar SuperChat por PIX depois de conectar sua chave AbacatePay em <a class="text-link" href="#settings/abacatepay">Configurações → AbacatePay</a>. Você ainda pode testar tudo na aba SuperChats.</p></div></div>`;

  return `<div class="lv-grid-2">
    <section class="surface padded lv-card">
      <div class="lv-card-head"><h2>Prévia do Player YouTube</h2><span class="badge">${videoId ? `ID: ${h(videoId)}` : 'Aguardando URL'}</span></div>
      ${preview}
      <div class="lv-url-box">
        <label>Link público da página da live (YouTube + SuperChat + Enquete + Vitrine)</label>
        <div class="lv-copy-row">
          <input type="text" readonly value="${h(pub)}">
          <button type="button" class="secondary" data-lv-copy="${h(pub)}">${icon('copy', 14)} Copiar</button>
          <a class="secondary" href="/ao-vivo/${c.workspace}/${live.id}${live.active ? '' : '?preview=1'}" target="_blank" rel="noopener">${icon('external', 14)} Abrir</a>
        </div>
      </div>
      ${gatewayNotice}
    </section>

    <section class="surface padded lv-card">
      <h2>Configuração da Transmissão</h2>
      <div class="lv-fields">
        <label>Título da live
          <input data-lv-set="title" maxlength="120" value="${h(d.title)}">
        </label>
        <label>URL ou ID do vídeo/live no YouTube
          <input data-lv-set="youtubeUrl" maxlength="600" placeholder="https://www.youtube.com/watch?v=..." value="${h(d.youtubeUrl || '')}">
        </label>
        <label>Canal conectado do YouTube (opcional)
          <select data-lv-set="youtubeAccountId">
            <option value="">Usar apenas URL da live</option>
            ${channels.map(ch => `<option value="${ch.id}" ${d.youtubeAccountId === ch.id ? 'selected' : ''}>${h(ch.name || ch.handle || 'Canal YouTube')}</option>`).join('')}
          </select>
        </label>
        <div class="lv-row-2">
          <label>Apresentador / Canal
            <input data-lv-set="host" maxlength="80" placeholder="Ex. Luiz" value="${h(d.host || '')}">
          </label>
          <label>Valor mínimo do SuperChat (R$)
            <input type="number" min="1" max="10000" step="1" data-lv-set="minAmount" value="${Number(d.minAmount || 5)}">
          </label>
        </div>
        <div class="lv-row-2">
          <label>Status da live
            <select data-lv-set="status">
              ${LIVE_STATUSES.map(([id, label]) => `<option value="${id}" ${d.status === id ? 'selected' : ''}>${h(label)}</option>`).join('')}
            </select>
          </label>
          <label>Cor de destaque
            <span class="lv-color-field"><input type="color" data-lv-set="color" value="${h(d.color || '#ff6b1a')}"><code>${h(d.color || '#ff6b1a')}</code></span>
          </label>
        </div>
        <label>Descrição / Chamada para a audiência
          <textarea rows="3" maxlength="500" data-lv-set="description" placeholder="Mande sua pergunta ou mensagem para aparecer ao vivo na tela...">${h(d.description || '')}</textarea>
        </label>
        <label class="lv-check">
          <input type="checkbox" data-lv-set="active" ${d.active ? 'checked' : ''}>
          <span>Página pública ativa (permite abrir <code>/ao-vivo/...</code>, enquete e QR Code da live)</span>
        </label>
      </div>
      <div class="lv-danger">
        <div><strong>Excluir live</strong><p class="dim">Remove esta live e todo o histórico de SuperChats associados.</p></div>
        <button type="button" class="secondary danger" data-lv-delete>${icon('trash', 14)} Excluir</button>
      </div>
    </section>
  </div>`;
}

function superchatsSectionHtml(c, live) {
  const items = [...(c.s.liveSuperchats || [])]
    .filter(row => row.liveId === live.id)
    .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  const paid = items.filter(countsAsRaised);
  const total = paid.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const pinned = live.pinnedMessageId ? items.find(row => row.id === live.pinnedMessageId && row.status !== 'skipped') : null;

  const pinnedHtml = pinned
    ? `<div class="surface padded lv-pinned-card">
        <div class="lv-pinned-meta">${badge('Fixado na tela', 'green')} <b>${h(pinned.authorName)}</b> · <b>${brl(pinned.amount)}</b></div>
        <p>${h(pinned.message)}</p>
        <button type="button" class="secondary" data-lv-sc-state="unpin" data-id="${pinned.id}">Desafixar</button>
      </div>`
    : '';

  const rows = items.map(sc => {
    const [stLabel, stTone] = superchatTone[sc.status] || superchatTone.paid;
    const isPinned = live.pinnedMessageId === sc.id;
    return `<tr>
      <td><b>${h(sc.authorName)}</b>${sc.authorEmail ? `<br><small class="dim">${h(sc.authorEmail)}</small>` : ''}</td>
      <td><span class="lv-money-pill">${brl(sc.amount)}</span></td>
      <td>${sc.test ? badge('Teste', 'blue') : badge(sourceLabel[sc.source] || sc.source)} ${badge(stLabel, stTone)} ${isPinned ? badge('Fixado', 'gold') : ''}</td>
      <td class="lv-sc-msg">${h(sc.message || '—')}</td>
      <td>${when(sc.created)}</td>
      <td class="site-row-actions">
        ${sc.status !== 'skipped' ? `<button type="button" class="secondary" data-lv-sc-state="${isPinned ? 'unpin' : 'pin'}" data-id="${sc.id}">${isPinned ? 'Desafixar' : 'Fixar'}</button>` : ''}
        ${sc.status === 'paid' ? `<button type="button" class="secondary" data-lv-sc-state="replay" data-id="${sc.id}" title="Disparar alerta novamente no OBS">${icon('refresh', 14)} Replay</button>` : ''}
        <button type="button" class="secondary" data-lv-sc-state="${sc.status === 'skipped' ? 'paid' : 'skip'}" data-id="${sc.id}">${sc.status === 'skipped' ? 'Restaurar' : 'Ocultar'}</button>
      </td>
    </tr>`;
  }).join('');

  return `<div class="lv-stack">
    <div class="surface padded lv-toolbar">
      <div class="lv-toolbar-stats">
        <span><b>${paid.length}</b> ${paid.length === 1 ? 'SuperChat pago' : 'SuperChats pagos'}</span>
        <span>Total: <b>${brl(total)}</b></span>
        <span>${live.paused ? badge('Alertas pausados no OBS', 'gold') : badge('Alertas ativos em tempo real', 'green')}</span>
      </div>
      <div class="inline-gap">
        <button type="button" class="primary" data-lv-sc-new>${icon('plus', 15)} Enviar SuperChat / Teste</button>
        <button type="button" class="secondary" data-lv-ctrl="toggle-pause">${live.paused ? icon('play', 14) : icon('stop', 14)} ${live.paused ? 'Retomar alertas' : 'Pausar alertas'}</button>
        <button type="button" class="secondary" data-lv-ctrl="clear-screen">${icon('trash', 14)} Limpar tela OBS</button>
      </div>
    </div>
    ${pinnedHtml}
    ${rows
      ? `<div class="surface table-shell"><table class="site-table"><thead><tr><th scope="col">Participante</th><th scope="col">Valor</th><th scope="col">Origem / Status</th><th scope="col">Mensagem</th><th scope="col">Horário</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<div class="surface empty site-empty">${icon('speaker', 26)}<strong>Nenhum SuperChat ainda</strong><p>Envie um SuperChat de teste para conferir o som, a voz e a animação no seu OBS ou compartilhe o link público com sua audiência.</p><button type="button" class="primary" data-lv-sc-new>${icon('plus', 15)} Enviar SuperChat de teste</button></div>`}
  </div>`;
}

function qrSectionHtml(c) {
  const d = lv.draft;
  const qrs = c.s.qrCodes || [];
  const info = qrPreviewInfo(c, d);
  const svg = qrSvg(info.url, { fg: info.fg, bg: info.bg, size: Number(d.qr?.size || 152), margin: 2, label: info.label });

  return `<div class="lv-grid-2">
    <section class="surface padded lv-card">
      <div class="lv-card-head">
        <h2>QR Code na Tela do OBS</h2>
        <button type="button" class="secondary" data-lv-qr-create>${icon('plus', 14)} Criar QR Code dinâmico</button>
      </div>
      <div class="lv-fields">
        <label class="lv-check">
          <input type="checkbox" data-lv-set="qr.enabled" ${d.qr?.enabled !== false ? 'checked' : ''}>
          <span>Exibir QR Code flutuante no overlay do OBS</span>
        </label>
        <label>Destino do QR Code
          <select data-lv-set="qr.qrId">
            <option value="" ${!d.qr?.qrId ? 'selected' : ''}>Página pública desta live (SuperChat PIX)</option>
            ${qrs.map(row => `<option value="${row.id}" ${d.qr?.qrId === row.id ? 'selected' : ''}>[QR Dinâmico] ${h(row.name)}${row.active ? '' : ' (desativado)'}</option>`).join('')}
          </select>
          <small class="dim">QRs dinâmicos contam leituras em <a class="text-link" href="#sites/qr-codes">Sites → QR Codes</a>.</small>
        </label>
        <div class="lv-row-2">
          <label>Posição na tela
            <select data-lv-set="qr.position">
              ${QR_POSITIONS.map(([id, label]) => `<option value="${id}" ${(d.qr?.position || 'bottom-right') === id ? 'selected' : ''}>${h(label)}</option>`).join('')}
            </select>
          </label>
          <label>Tamanho (${Number(d.qr?.size || 152)} px)
            <input type="range" min="100" max="280" step="4" data-lv-set="qr.size" value="${Number(d.qr?.size || 152)}">
          </label>
        </div>
        <label>Chamada acima do QR Code
          <input maxlength="80" data-lv-set="qr.label" placeholder="Ex. Escaneie para enviar SuperChat" value="${h(d.qr?.label || '')}">
        </label>
        <label class="lv-check">
          <input type="checkbox" data-lv-set="qr.showUrl" ${d.qr?.showUrl !== false ? 'checked' : ''}>
          <span>Mostrar link curto abaixo do QR Code</span>
        </label>
        ${d.qr?.qrId ? '<p class="dim"><small>As cores do módulo seguem o QR Code dinâmico selecionado.</small></p>' : `<div class="lv-row-2">
          <label>Cor do QR
            <span class="lv-color-field"><input type="color" data-lv-set="qr.fg" value="${h(d.qr?.fg || '#101828')}"><code>${h(d.qr?.fg || '#101828')}</code></span>
          </label>
          <label>Fundo do QR
            <span class="lv-color-field"><input type="color" data-lv-set="qr.bg" value="${h(d.qr?.bg || '#ffffff')}"><code>${h(d.qr?.bg || '#ffffff')}</code></span>
          </label>
        </div>`}
      </div>
    </section>

    <section class="surface padded lv-card">
      <div class="lv-card-head">
        <h2>Prévia ao Vivo na Tela (16:9)</h2>
        ${d.qr?.enabled === false ? badge('QR oculto') : badge('Visível no OBS', 'green')}
      </div>
      <div class="lv-stage-preview">
        <div class="lv-stage-grid" aria-hidden="true"></div>
        <div class="lv-stage-badge">${mark('youtube', 15)} Transmissão 1920×1080</div>
        ${d.qr?.enabled === false ? '<div class="lv-stage-off">QR Code desativado neste momento</div>' : `<div class="lv-stage-qr pos-${h(d.qr?.position || 'bottom-right')}">
          ${d.qr?.label ? `<div class="lv-stage-qr-label">${h(d.qr.label)}</div>` : ''}
          <div class="lv-stage-qr-box" style="width:${Math.round(Number(d.qr?.size || 152) * 0.6)}px">${svg}</div>
          ${d.qr?.showUrl !== false ? `<div class="lv-stage-qr-url">${h(info.url.replace(/^https?:\/\//, ''))}</div>` : ''}
        </div>`}
      </div>
      <p class="dim"><small>Destino atual: <code>${h(info.url)}</code></small></p>
    </section>
  </div>`;
}

function interactionsSectionHtml(c, live) {
  const d = lv.draft;
  const paidItems = (c.s.liveSuperchats || []).filter(r => r.liveId === live.id && countsAsRaised(r));
  const scSum = paidItems.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const goalAuto = d.goal.autoIncludeSuperchats ? (d.goal.unit === 'count' ? paidItems.length : scSum) : 0;
  const goalCurrent = Math.round((Number(d.goal.currentManual || 0) + goalAuto) * 100) / 100;
  const totalPollVotes = (d.poll.options || []).reduce((sum, o) => sum + Number(o.votes || 0), 0);

  const products = c.s.products || [];
  const offers = c.s.offers || [];
  const links = c.s.paymentLinks || [];
  const targetOptions = d.showcase.kind === 'product'
    ? products.map(p => [p.id, `${p.name} (${brl(p.price)})`])
    : d.showcase.kind === 'offer'
      ? offers.map(o => [o.id, `${o.title} (${o.status === 'published' ? 'Publicada' : 'Rascunho'})`])
      : d.showcase.kind === 'paymentLink'
        ? links.map(l => [l.id, `${l.name}${l.active ? '' : ' (inativo)'}`])
        : [];

  return `<div class="lv-grid-2">
    <!-- 1. Barra de Meta -->
    <section class="surface padded lv-card">
      <div class="lv-card-head">
        <h2>Barra de Meta ao Vivo</h2>
        ${d.goal.enabled ? badge(`${Math.min(100, Math.round((goalCurrent / (d.goal.target || 1)) * 100))}%`, 'green') : badge('Desativada')}
      </div>
      <div class="lv-fields">
        <label class="lv-check"><input type="checkbox" data-lv-set="goal.enabled" ${d.goal.enabled ? 'checked' : ''}><span>Exibir barra de meta no overlay e na página pública</span></label>
        <label>Título da meta<input maxlength="80" data-lv-set="goal.title" value="${h(d.goal.title)}"></label>
        <div class="lv-row-2">
          <label>Alvo (${d.goal.unit === 'count' ? 'Quantidade' : 'R$'})<input type="number" min="1" step="1" data-lv-set="goal.target" value="${Number(d.goal.target || 500)}"></label>
          <label>Unidade<select data-lv-set="goal.unit"><option value="brl" ${d.goal.unit === 'brl' ? 'selected' : ''}>Valor (R$)</option><option value="count" ${d.goal.unit === 'count' ? 'selected' : ''}>Qtde de apoios</option></select></label>
        </div>
        <div class="lv-row-2">
          <label>Ajuste manual inicial<input type="number" min="0" step="1" data-lv-set="goal.currentManual" value="${Number(d.goal.currentManual || 0)}"></label>
          <label>Posição no OBS<select data-lv-set="goal.position">${WIDGET_POSITIONS.map(([id, label]) => `<option value="${id}" ${d.goal.position === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select></label>
        </div>
        <div class="lv-row-2">
          <label class="lv-check"><input type="checkbox" data-lv-set="goal.autoIncludeSuperchats" ${d.goal.autoIncludeSuperchats ? 'checked' : ''}><span>Somar SuperChats automaticamente</span></label>
          <label>Cor da barra<span class="lv-color-field"><input type="color" data-lv-set="goal.color" value="${h(d.goal.color || '#ff6b1a')}"><code>${h(d.goal.color || '#ff6b1a')}</code></span></label>
        </div>
      </div>
    </section>

    <!-- 2. Ranking Top Apoiadores -->
    <section class="surface padded lv-card">
      <div class="lv-card-head">
        <h2>Ranking Top Apoiadores</h2>
        ${d.ranking.enabled ? badge('Ativo no OBS', 'green') : badge('Desativado')}
      </div>
      <div class="lv-fields">
        <label class="lv-check"><input type="checkbox" data-lv-set="ranking.enabled" ${d.ranking.enabled ? 'checked' : ''}><span>Mostrar ranking em tempo real no OBS e na página pública</span></label>
        <label>Título do ranking<input maxlength="60" data-lv-set="ranking.title" value="${h(d.ranking.title)}"></label>
        <div class="lv-row-2">
          <label>Quantas pessoas exibir (1–10)<input type="number" min="1" max="10" data-lv-set="ranking.limit" value="${Number(d.ranking.limit || 5)}"></label>
          <label>Posição no OBS<select data-lv-set="ranking.position">${WIDGET_POSITIONS.map(([id, label]) => `<option value="${id}" ${d.ranking.position === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select></label>
        </div>
        <label class="lv-check"><input type="checkbox" data-lv-set="ranking.showTotal" ${d.ranking.showTotal !== false ? 'checked' : ''}><span>Exibir o valor total contribuído ao lado de cada nome</span></label>
      </div>
    </section>

    <!-- 3. Enquete ao Vivo -->
    <section class="surface padded lv-card">
      <div class="lv-card-head">
        <h2>Enquete / Votação ao Vivo</h2>
        ${badge(d.poll.status === 'open' ? `Aberta · ${totalPollVotes} votos` : d.poll.status === 'closed' ? `Encerrada · ${totalPollVotes} votos` : 'Rascunho', d.poll.status === 'open' ? 'green' : '')}
      </div>
      <div class="lv-fields">
        <label class="lv-check"><input type="checkbox" data-lv-set="poll.enabled" ${d.poll.enabled ? 'checked' : ''}><span>Exibir enquete no overlay e liberar votos na página pública</span></label>
        <label>Pergunta da enquete<input maxlength="140" data-lv-set="poll.question" placeholder="Ex. Qual tema vocês querem na próxima aula?" value="${h(d.poll.question || '')}"></label>
        <label>Posição no OBS<select data-lv-set="poll.position">${WIDGET_POSITIONS.map(([id, label]) => `<option value="${id}" ${d.poll.position === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select></label>
        <div class="lv-poll-editor">
          <span>Opções (2 a 5)</span>
          ${(d.poll.options || []).map((opt, idx) => `<div class="lv-copy-row">
            <input type="text" maxlength="80" data-lv-poll-opt="${idx}" value="${h(opt.label)}" placeholder="Opção ${idx + 1}">
            <span class="badge">${Number(opt.votes || 0)}</span>
            ${d.poll.options.length > 2 ? `<button type="button" class="icon-btn" data-lv-poll-del="${idx}" title="Remover opção">${icon('close', 14)}</button>` : ''}
          </div>`).join('')}
          ${(d.poll.options || []).length < 5 ? `<button type="button" class="secondary" data-lv-poll-add>${icon('plus', 14)} Adicionar opção</button>` : ''}
        </div>
        <div class="inline-gap">
          <button type="button" class="primary" data-lv-poll-push="open">${icon('play', 14)} Abrir / Atualizar ao vivo</button>
          <button type="button" class="secondary" data-lv-poll-push="closed">Encerrar votação</button>
          <button type="button" class="secondary" data-lv-poll-reset>Zerar votos</button>
        </div>
      </div>
    </section>

    <!-- 4. Sorteio ao Vivo -->
    <section class="surface padded lv-card">
      <div class="lv-card-head">
        <h2>Sorteio ao Vivo</h2>
        ${d.raffle.lastWinner?.name ? badge(`Vencedor: ${d.raffle.lastWinner.name}`, 'gold') : badge('Aguardando sorteio')}
      </div>
      <div class="lv-fields">
        <label class="lv-check"><input type="checkbox" data-lv-set="raffle.enabled" ${d.raffle.enabled ? 'checked' : ''}><span>Exibir cartão do sorteado com fanfarra e confete no OBS</span></label>
        <div class="lv-row-2">
          <label>Título do sorteio<input maxlength="60" data-lv-set="raffle.title" value="${h(d.raffle.title)}"></label>
          <label>Posição no OBS<select data-lv-set="raffle.position">${WIDGET_POSITIONS.map(([id, label]) => `<option value="${id}" ${d.raffle.position === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select></label>
        </div>
        <div class="lv-row-2">
          <label>Quem participa
            <select data-lv-set="raffle.source">
              <option value="superchats" ${d.raffle.source === 'superchats' ? 'selected' : ''}>Quem enviou SuperChat (PIX/YT) + lista extra</option>
              <option value="all_superchats" ${d.raffle.source === 'all_superchats' ? 'selected' : ''}>Todos SuperChats (inclusive manuais)</option>
              <option value="manual" ${d.raffle.source === 'manual' ? 'selected' : ''}>Apenas lista manual abaixo</option>
            </select>
          </label>
          <label>Valor mínimo do SuperChat (R$)<input type="number" min="0" step="1" data-lv-set="raffle.minAmount" value="${Number(d.raffle.minAmount || 0)}"></label>
        </div>
        <label>Participantes manuais / extras (um nome por linha)
          <textarea rows="3" data-lv-raffle-candidates placeholder="João Silva&#10;Maria Oliveira">${h((d.raffle.candidates || []).join('\n'))}</textarea>
        </label>
        <div class="inline-gap">
          <button type="button" class="primary" data-lv-raffle-draw>${icon('award', 15)} Sortear vencedor agora</button>
          ${d.raffle.lastWinner?.name ? '<button type="button" class="secondary" data-lv-raffle-clear>Limpar vencedor da tela</button>' : ''}
        </div>
      </div>
    </section>

    <!-- 5. Vitrine / Oferta na Tela -->
    <section class="surface padded lv-card lv-span-2">
      <div class="lv-card-head">
        <h2>Vitrine de Produto / Oferta na Tela</h2>
        ${d.showcase.enabled ? badge('Ativa no OBS e Página Pública', 'green') : badge('Desativada')}
      </div>
      <div class="lv-fields">
        <label class="lv-check"><input type="checkbox" data-lv-set="showcase.enabled" ${d.showcase.enabled ? 'checked' : ''}><span>Exibir card de oferta na live com botão na página pública e QR de compra no OBS</span></label>
        <div class="lv-row-2">
          <label>Origem da oferta
            <select data-lv-set="showcase.kind">
              <option value="custom" ${d.showcase.kind === 'custom' ? 'selected' : ''}>Link / URL personalizada</option>
              <option value="paymentLink" ${d.showcase.kind === 'paymentLink' ? 'selected' : ''}>Link de Pagamento (Pagamentos)</option>
              <option value="product" ${d.showcase.kind === 'product' ? 'selected' : ''}>Produto (Pagamentos)</option>
              <option value="offer" ${d.showcase.kind === 'offer' ? 'selected' : ''}>Oferta (Área de Membros)</option>
            </select>
          </label>
          ${d.showcase.kind === 'custom' ? `<label>URL de checkout / destino<input data-lv-set="showcase.url" placeholder="https://..." value="${h(d.showcase.url || '')}"></label>` : `<label>Selecionar item
            <select data-lv-set="showcase.targetId">
              <option value="">Escolha...</option>
              ${targetOptions.map(([id, label]) => `<option value="${id}" ${d.showcase.targetId === id ? 'selected' : ''}>${h(label)}</option>`).join('')}
            </select>
          </label>`}
        </div>
        ${d.showcase.kind === 'product' && d.showcase.targetId ? `<div class="inline-gap"><button type="button" class="secondary" data-lv-showcase-link="${h(d.showcase.targetId)}">${icon('pay', 14)} Gerar e vincular Link de Pagamento AbacatePay para este produto</button></div>` : ''}
        <div class="lv-row-2">
          <label>Título exibido (opcional se puxar do cadastro)<input maxlength="100" data-lv-set="showcase.title" value="${h(d.showcase.title || '')}"></label>
          <label>Preço exibido (opcional)<input maxlength="40" data-lv-set="showcase.priceText" placeholder="Ex. 12x de R$ 97 ou R$ 997" value="${h(d.showcase.priceText || '')}"></label>
        </div>
        <div class="lv-row-2">
          <label>Etiqueta (Badge)<input maxlength="36" data-lv-set="showcase.badgeText" value="${h(d.showcase.badgeText || 'Oferta ao vivo')}"></label>
          <label>Texto do botão (Página pública)<input maxlength="40" data-lv-set="showcase.ctaLabel" value="${h(d.showcase.ctaLabel || 'Garantir agora')}"></label>
        </div>
        <div class="lv-row-2">
          <label>Posição no OBS<select data-lv-set="showcase.position">${WIDGET_POSITIONS.map(([id, label]) => `<option value="${id}" ${d.showcase.position === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select></label>
          <label class="lv-check"><input type="checkbox" data-lv-set="showcase.showQr" ${d.showcase.showQr !== false ? 'checked' : ''}><span>Incluir mini QR Code de compra no card do OBS</span></label>
        </div>
      </div>
    </section>
  </div>`;
}

function overlaySectionHtml(c, live) {
  const d = lv.draft;
  const files = audioFiles(c);
  const full = overlayUrl(c, live);
  const ovSrc = `${full}&preview=1`;

  const subTabs = [
    ['audio', 'Som & Voz (TTS)'],
    ['visual', 'Visual, Cores & Posição'],
    ['tiers', `Faixas de Valor (${d.overlay.tiers.length})`],
    ['urls', 'Links para OBS Studio']
  ];

  const audioHtml = `<div class="lv-fields">
    <div class="lv-row-2">
      <label>Som ao exibir SuperChat
        <select data-lv-set="overlay.sound.preset">
          ${SOUND_PRESETS.map(([id, label]) => `<option value="${id}" ${d.overlay.sound.preset === id ? 'selected' : ''}>${h(label)}</option>`).join('')}
        </select>
      </label>
      <label>Volume do alerta (${Number(d.overlay.sound.volume ?? 85)}%)
        <input type="range" min="0" max="150" step="5" data-lv-set="overlay.sound.volume" value="${Number(d.overlay.sound.volume ?? 85)}">
      </label>
    </div>
    ${d.overlay.sound.preset === 'custom' ? `<div class="lv-custom-audio">
      <div class="lv-row-2">
        <label>Áudio da Mídia Drive
          <select data-lv-set="overlay.sound.fileId">
            <option value="">Nenhum arquivo selecionado</option>
            ${files.map(f => `<option value="${f.id}" ${d.overlay.sound.fileId === f.id ? 'selected' : ''}>${h(f.name)}</option>`).join('')}
          </select>
        </label>
        <label>Ou subir áudio agora (.mp3 / .wav / .ogg)
          <input type="file" accept="audio/mpeg,audio/wav,audio/ogg,.mp3,.wav,.ogg" data-lv-audio-upload>
        </label>
      </div>
      <label>Ou URL direta de áudio (HTTPS)
        <input data-lv-set="overlay.sound.customUrl" placeholder="https://.../alerta.mp3" value="${h(d.overlay.sound.customUrl || '')}">
      </label>
    </div>` : ''}
    <hr class="lv-sep">
    <label class="lv-check"><input type="checkbox" data-lv-set="overlay.tts.enabled" ${d.overlay.tts.enabled ? 'checked' : ''}><span>Ler mensagem do SuperChat em voz alta</span></label>
    <div class="lv-row-2">
      <label>Voz
        <select data-lv-set="overlay.tts.engine">${VOICE_ENGINES.map(([id, label]) => `<option value="${id}" ${d.overlay.tts.engine === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select>
      </label>
      ${d.overlay.tts.engine === 'openai'
        ? `<label>Quem fala<select data-lv-set="overlay.tts.voice">${SPEECH_VOICES.map(([id, label]) => `<option value="${id}" ${d.overlay.tts.voice === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select></label>`
        : `<label>Velocidade da voz (${Number(d.overlay.tts.rate || 1.05)}x)<input type="range" min="0.7" max="1.5" step="0.05" data-lv-set="overlay.tts.rate" value="${Number(d.overlay.tts.rate || 1.05)}"></label>`}
    </div>
    ${d.overlay.tts.engine === 'openai' ? '<p class="dim lv-hint">O áudio é gerado uma vez por SuperChat com a OpenAI de quem salvar a live e entra no consumo de IA da subconta (cerca de R$ 0,01 por mensagem). Salve para o OBS e o botão de teste usarem a voz escolhida.</p>' : '<p class="dim lv-hint">A voz do computador é grátis, mas costuma ficar muda dentro do OBS. Para a voz tocar na transmissão, escolha a voz da IA.</p>'}
    <label>Valor mínimo para ler em voz (R$)<input type="number" min="1" step="1" data-lv-set="overlay.tts.minAmount" value="${Number(d.overlay.tts.minAmount || 10)}"></label>
    <div class="lv-field-text">
      <label for="lv-tts-template">Formato da fala</label>
      <input id="lv-tts-template" maxlength="140" data-lv-set="overlay.tts.template" value="${h(d.overlay.tts.template || '{nome} enviou {valor}: {mensagem}')}">
      <small class="dim">Use <code>{nome}</code>, <code>{valor}</code> e <code>{mensagem}</code>.</small>
    </div>
  </div>`;

  const visualHtml = `<div class="lv-fields">
    <div class="lv-row-2">
      <label>Tema base
        <select data-lv-set="overlay.theme">${OVERLAY_THEMES.map(([id, label]) => `<option value="${id}" ${d.overlay.theme === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select>
      </label>
      <label>Posição dos alertas
        <select data-lv-set="overlay.alertPosition">${ALERT_POSITIONS.map(([id, label]) => `<option value="${id}" ${d.overlay.alertPosition === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select>
      </label>
    </div>
    <div class="lv-row-2">
      <label>Animação de entrada
        <select data-lv-set="overlay.style.animation">${ANIMATIONS.map(([id, label]) => `<option value="${id}" ${d.overlay.style.animation === id ? 'selected' : ''}>${h(label)}</option>`).join('')}</select>
      </label>
      <label>Duração padrão (${Number(d.overlay.alertDurationSec || 8)}s)
        <input type="range" min="3" max="30" step="1" data-lv-set="overlay.alertDurationSec" value="${Number(d.overlay.alertDurationSec || 8)}">
      </label>
    </div>
    <div class="lv-row-2">
      <label>Escala dos cartões (${Math.round(Number(d.overlay.style.scale || 1) * 100)}%)
        <input type="range" min="0.75" max="1.4" step="0.05" data-lv-set="overlay.style.scale" value="${Number(d.overlay.style.scale || 1)}">
      </label>
      <label>Arredondamento (${Number(d.overlay.style.radius ?? 18)} px)
        <input type="range" min="6" max="32" step="1" data-lv-set="overlay.style.radius" value="${Number(d.overlay.style.radius ?? 18)}">
      </label>
    </div>
    <div class="lv-row-2">
      <label>Opacidade do vidro (${Math.round(Number(d.overlay.style.opacity ?? 0.86) * 100)}%)
        <input type="range" min="0.35" max="1" step="0.05" data-lv-set="overlay.style.opacity" value="${Number(d.overlay.style.opacity ?? 0.86)}">
      </label>
      <label>Blur de fundo (${Number(d.overlay.style.blur ?? 16)} px)
        <input type="range" min="0" max="28" step="1" data-lv-set="overlay.style.blur" value="${Number(d.overlay.style.blur ?? 16)}">
      </label>
    </div>
    <div class="lv-row-2">
      <label>Ajuste horizontal X (${Number(d.overlay.style.offsetX ?? 0)} px)
        <input type="range" min="-250" max="250" step="4" data-lv-set="overlay.style.offsetX" value="${Number(d.overlay.style.offsetX ?? 0)}">
      </label>
      <label>Margem vertical Y (${Number(d.overlay.style.offsetY ?? 28)} px)
        <input type="range" min="0" max="250" step="4" data-lv-set="overlay.style.offsetY" value="${Number(d.overlay.style.offsetY ?? 28)}">
      </label>
    </div>
    <div class="lv-row-2">
      <label>Cor do fundo<span class="lv-color-field"><input type="color" data-lv-set="overlay.style.bgColor" value="${h(d.overlay.style.bgColor || '#101218')}"><code>${h(d.overlay.style.bgColor || '#101218')}</code></span></label>
      <label>Cor da borda<span class="lv-color-field"><input type="color" data-lv-set="overlay.style.borderColor" value="${h(d.overlay.style.borderColor || '#ffffff')}"><code>${h(d.overlay.style.borderColor || '#ffffff')}</code></span></label>
    </div>
    <div class="lv-row-2">
      <label>Cor do texto<span class="lv-color-field"><input type="color" data-lv-set="overlay.style.textColor" value="${h(d.overlay.style.textColor || '#ffffff')}"><code>${h(d.overlay.style.textColor || '#ffffff')}</code></span></label>
      <label>Cor destaque / badge<span class="lv-color-field"><input type="color" data-lv-set="overlay.style.accentColor" value="${h(d.overlay.style.accentColor || d.color || '#ff6b1a')}"><code>${h(d.overlay.style.accentColor || d.color || '#ff6b1a')}</code></span></label>
    </div>
    <div class="lv-row-2">
      <label>Etiqueta da mensagem fixada<input maxlength="40" data-lv-set="overlay.style.pinnedTag" value="${h(d.overlay.style.pinnedTag || 'Fixado na tela')}"></label>
      <label>Máximo de caracteres (${Number(d.overlay.style.maxChars || 280)})<input type="number" min="60" max="500" step="10" data-lv-set="overlay.style.maxChars" value="${Number(d.overlay.style.maxChars || 280)}"></label>
    </div>
    <div class="lv-row-2">
      <label class="lv-check"><input type="checkbox" data-lv-set="overlay.showAlerts" ${d.overlay.showAlerts !== false ? 'checked' : ''}><span>Mostrar alertas de SuperChat</span></label>
      <label class="lv-check"><input type="checkbox" data-lv-set="overlay.showPinned" ${d.overlay.showPinned !== false ? 'checked' : ''}><span>Mostrar mensagem fixada</span></label>
    </div>
    <div class="lv-row-2">
      <label class="lv-check"><input type="checkbox" data-lv-set="overlay.style.showAmount" ${d.overlay.style.showAmount !== false ? 'checked' : ''}><span>Mostrar valor (R$) no card</span></label>
      <label class="lv-check"><input type="checkbox" data-lv-set="overlay.style.showMessage" ${d.overlay.style.showMessage !== false ? 'checked' : ''}><span>Mostrar mensagem escrita</span></label>
    </div>
    <label class="lv-check"><input type="checkbox" data-lv-set="overlay.style.confettiOnHigh" ${d.overlay.style.confettiOnHigh !== false ? 'checked' : ''}><span>Soltar confetes animados nas faixas VIP</span></label>
  </div>`;

  const tiersHtml = `<div class="lv-fields">
    <div class="lv-card-head">
      <p class="dim" style="margin:0">Personalize cor, som, confete e tempo extra conforme o valor do SuperChat.</p>
      <div class="inline-gap">
        <button type="button" class="secondary" data-lv-tier-presets>Carregar faixas sugeridas</button>
        ${d.overlay.tiers.length < 6 ? `<button type="button" class="secondary" data-lv-tier-add>${icon('plus', 14)} Nova faixa</button>` : ''}
      </div>
    </div>
    ${d.overlay.tiers.length ? d.overlay.tiers.map((t, idx) => `<div class="lv-tier-card">
      <div class="lv-row-2">
        <label>A partir de (R$)<input type="number" min="1" step="1" data-lv-tier="${idx}" data-field="minAmount" value="${Number(t.minAmount || 5)}"></label>
        <label>Rótulo da faixa<input maxlength="30" data-lv-tier="${idx}" data-field="label" value="${h(t.label)}"></label>
      </div>
      <div class="lv-row-2">
        <label>Cor destaque<span class="lv-color-field"><input type="color" data-lv-tier="${idx}" data-field="color" value="${h(t.color || '#ff6b1a')}"><code>${h(t.color || '#ff6b1a')}</code></span></label>
        <label>Cor de fundo<span class="lv-color-field"><input type="color" data-lv-tier="${idx}" data-field="bgColor" value="${h(t.bgColor || '#101218')}"><code>${h(t.bgColor || '#101218')}</code></span></label>
      </div>
      <div class="lv-row-2">
        <label>Som da faixa
          <select data-lv-tier="${idx}" data-field="soundPreset">
            <option value="inherit" ${t.soundPreset === 'inherit' ? 'selected' : ''}>Usar som padrão</option>
            ${SOUND_PRESETS.filter(([id]) => id !== 'custom').map(([id, label]) => `<option value="${id}" ${t.soundPreset === id ? 'selected' : ''}>${h(label)}</option>`).join('')}
          </select>
        </label>
        <label>Tempo extra (+seg)<input type="number" min="0" max="20" data-lv-tier="${idx}" data-field="extraSec" value="${Number(t.extraSec || 0)}"></label>
      </div>
      <div class="lv-tier-foot">
        <label class="lv-check"><input type="checkbox" data-lv-tier="${idx}" data-field="confetti" ${t.confetti ? 'checked' : ''}><span>Disparar confetes</span></label>
        <button type="button" class="secondary danger" data-lv-tier-del="${idx}">${icon('trash', 14)} Remover</button>
      </div>
    </div>`).join('') : '<p class="dim">Nenhuma faixa configurada. Clique em <b>Carregar faixas sugeridas</b> ou crie a primeira.</p>'}
  </div>`;

  const urlRow = (title, hint, onlyMode = '') => {
    const u = overlayUrl(c, live, onlyMode);
    return `<div class="lv-url-box">
      <label>${h(title)} <small class="dim">(${h(hint)})</small></label>
      <div class="lv-copy-row">
        <input type="text" readonly value="${h(u)}">
        <button type="button" class="secondary" data-lv-copy="${h(u)}">${icon('copy', 14)} Copiar</button>
        <a class="secondary" href="${h(u)}&preview=1" target="_blank" rel="noopener">${icon('external', 14)} Testar</a>
      </div>
    </div>`;
  };

  const urlsHtml = `<div class="lv-fields">
    <p class="dim" style="margin:0">No OBS Studio, adicione uma fonte <b>Navegador (1920×1080)</b> com o link copiado (100% transparente).</p>
    ${urlRow('Overlay Completo', 'Tudo-em-um: Alertas, Fixado, QR, Meta, Ranking, Enquete, Sorteio e Vitrine')}
    ${urlRow('Somente Alertas & Fixado', 'Ideal se você posiciona cada módulo em cenas separadas', 'alerts')}
    ${urlRow('Somente QR Code', 'QR Code flutuante independente', 'qr')}
    ${urlRow('Somente Barra de Meta', 'Barra de progresso ao vivo', 'goal')}
    ${urlRow('Somente Top Apoiadores', 'Ranking em tempo real', 'ranking')}
    ${urlRow('Somente Enquete', 'Votação ao vivo', 'poll')}
    ${urlRow('Somente Sorteio', 'Card do vencedor sorteado', 'raffle')}
    ${urlRow('Somente Vitrine / Oferta', 'Oferta comercial com QR Code de compra', 'showcase')}
    <div class="lv-danger">
      <div><strong>Chave secreta do OBS</strong><p class="dim">Se o link do overlay aparecer em tela sem querer, gere uma nova chave.</p></div>
      <button type="button" class="secondary" data-lv-ctrl="rotate-secret">${icon('key', 14)} Rotacionar chave</button>
    </div>
  </div>`;

  const editorBody = lv.ovTab === 'visual'
    ? visualHtml
    : lv.ovTab === 'tiers'
      ? tiersHtml
      : lv.ovTab === 'urls'
        ? urlsHtml
        : audioHtml;

  return `<div class="lv-grid-2 lv-ov-layout">
    <section class="surface padded lv-card lv-ov-preview-card">
      <div class="lv-card-head">
        <h2>Prévia em Tempo Real (16:9)</h2>
        ${badge('OBS Transparente + Web Audio')}
      </div>
      <div class="lv-ov-frame-wrap">
        <iframe id="lv-ov-preview-iframe" title="Prévia do Overlay OBS" src="${h(ovSrc)}"></iframe>
      </div>
      <div class="inline-gap">
        <button type="button" class="primary" data-lv-ov-test="normal">${icon('speaker', 14)} Testar Som & Alerta (R$ 15)</button>
        <button type="button" class="secondary" data-lv-ov-test="vip">${icon('spark', 14)} Testar VIP + Confete (R$ 100)</button>
      </div>
      <p class="dim" style="margin:0"><small>Dica: alterações nos sliders/cores aparecem na prévia instantaneamente; clique em <b>Salvar</b> no topo para enviar ao seu OBS aberto.</small></p>
    </section>

    <section class="surface padded lv-card">
      <div class="fm-range lv-ov-tabs" role="tablist" aria-label="Editor do Overlay">
        ${subTabs.map(([id, label]) => `<button type="button" role="tab" class="${lv.ovTab === id ? 'selected' : ''}" aria-selected="${lv.ovTab === id}" data-lv-ov-tab="${id}">${h(label)}</button>`).join('')}
      </div>
      ${editorBody}
    </section>
  </div>`;
}

function studioView(c) {
  const live = loadDraft(c);
  if (!live) {
    return `<div class="page sites-page"><div class="surface empty"><strong>Live não encontrada</strong><a class="primary" href="#sites/lives">Voltar às lives</a></div></div>`;
  }
  const d = lv.draft;
  const [stLabel, stTone] = statusMeta[live.status] || statusMeta.draft;
  const scCount = (c.s.liveSuperchats || []).filter(row => row.liveId === live.id && countsAsRaised(row)).length;
  const sections = [
    ['youtube', 'YouTube & Transmissão'],
    ['superchats', `SuperChats (${scCount})`],
    ['qr', 'QR Code na Tela'],
    ['interactions', 'Interações (Meta, Enquete, Sorteio, Vitrine)'],
    ['overlay', 'Overlays OBS & Som']
  ];
  const body = lv.section === 'superchats'
    ? superchatsSectionHtml(c, live)
    : lv.section === 'qr'
      ? qrSectionHtml(c)
      : lv.section === 'interactions'
        ? interactionsSectionHtml(c, live)
        : lv.section === 'overlay'
          ? overlaySectionHtml(c, live)
          : youtubeSectionHtml(c, live);

  return `<div class="fb dw-workspace lv-editor">
    <div class="lv-sticky-top">
      <header class="fb-top dw-header">
        <a class="secondary fb-back" href="#sites/lives">${icon('left', 15)} Lives</a>
        <div class="fb-title">
          <h1>${h(d.title)}</h1>
          ${badge(stLabel, stTone)}
          ${live.paused ? badge('Pausada', 'gold') : ''}
          ${lv.dirty ? badge('Alterações não salvas', 'blue') : ''}
        </div>
        <div class="fb-top-actions">
          <a class="secondary" href="/ao-vivo/${c.workspace}/${live.id}${live.active ? '' : '?preview=1'}" target="_blank" rel="noopener">${icon('external', 14)} Página pública</a>
          <button type="button" class="secondary" data-lv-toggle-live>${live.status === 'live' ? 'Encerrar live' : 'Colocar ao vivo'}</button>
          <button type="button" class="primary" data-lv-save${lv.dirty ? '' : ' disabled'}>Salvar</button>
        </div>
      </header>
      <nav class="fb-sections" aria-label="Seções do Estúdio de Live">
        ${sections.map(([id, label]) => `<button type="button" class="${lv.section === id ? 'selected' : ''}" aria-current="${lv.section === id ? 'page' : 'false'}" data-lv-section="${id}">${h(label)}</button>`).join('')}
      </nav>
    </div>
    <div class="lv-body">${body}</div>
  </div>`;
}

export function liveScreen(c) {
  if (c.tab === 'live' && lv.section === 'overlay' && typeof requestAnimationFrame === 'function' && env?.syncPreview) {
    requestAnimationFrame(env.syncPreview);
  }
  return c.tab === 'live' ? studioView(c) : listView(c);
}

function dialog(title, body, label, onSubmit) {
  const overlay = document.getElementById('overlay');
  overlay.innerHTML = `<dialog id="dialog" class="site-dialog fm-dialog" aria-labelledby="lv-dialog-title">
    <header><div><h2 id="lv-dialog-title">${h(title)}</h2></div><button class="icon-btn" type="button" aria-label="Fechar" data-lv-close>${icon('close', 17)}</button></header>
    <form><div class="modal-body">${body}<p class="form-status" role="alert"></p></div><footer><button type="button" class="secondary" data-lv-close>Cancelar</button><button class="primary">${h(label)}</button></footer></form>
  </dialog>`;
  const el = document.getElementById('dialog');
  el.showModal();
  el.querySelector('input,textarea,select')?.focus();
  el.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const status = el.querySelector('.form-status');
    const button = el.querySelector('button.primary');
    button.disabled = true;
    status.textContent = '';
    try {
      await onSubmit(Object.fromEntries(new FormData(event.target)), event.target);
      closeDialog();
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  });
}

function closeDialog() {
  const overlay = document.getElementById('overlay');
  overlay.querySelector('dialog')?.close();
  overlay.innerHTML = '';
}

function setPath(target, path, value) {
  const keys = path.split('.');
  let node = target;
  for (const key of keys.slice(0, -1)) {
    node[key] ??= {};
    node = node[key];
  }
  node[keys.at(-1)] = value;
}

export function installLive(environment) {
  env = environment;
  const { c, api, url, mutate, flash, render } = env;
  const inLive = () => c.view === 'sites' && c.tab === 'live';
  const current = () => (c.s.liveSessions || []).find(row => row.id === lv.id);
  const touch = () => {
    if (lv.dirty) return;
    lv.dirty = true;
    const saveBtn = document.querySelector('[data-lv-save]');
    if (saveBtn) saveBtn.disabled = false;
    document.querySelector('.lv-editor .fb-title')?.insertAdjacentHTML('beforeend', badge('Alterações não salvas', 'blue'));
  };
  const save = async (extra = {}) => {
    await mutate({ type: 'save', key: 'liveSessions', id: lv.id, data: { ...lv.draft, ...extra } });
    lv.dirty = false;
    lv.rev = '';
  };

  const buildDraftOverlayPatch = () => {
    const d = lv.draft;
    if (!d) return null;
    const sound = structuredClone(d.overlay.sound || {});
    if (sound.preset === 'custom') {
      sound.customAudioSrc = sound.fileId
        ? `/api/live/overlay-audio/${encodeURIComponent(c.workspace)}/${encodeURIComponent(lv.id)}/${encodeURIComponent(sound.fileId)}?secret=${encodeURIComponent(d.overlay?.secret || '')}`
        : (sound.customUrl || '');
    } else sound.customAudioSrc = '';
    return {
      color: d.color,
      theme: d.overlay.theme,
      alertPosition: d.overlay.alertPosition,
      alertDurationSec: Number(d.overlay.alertDurationSec || 8),
      showAlerts: d.overlay.showAlerts !== false,
      showPinned: d.overlay.showPinned !== false,
      sound,
      tts: structuredClone(d.overlay.tts || {}),
      style: structuredClone(d.overlay.style || {}),
      tiers: structuredClone(d.overlay.tiers || [])
    };
  };

  const postToPreview = (type, extra = {}) => {
    const frame = document.getElementById('lv-ov-preview-iframe');
    if (!frame?.contentWindow) return;
    frame.contentWindow.postMessage({ type, patch: buildDraftOverlayPatch(), ...extra }, location.origin);
  };

  let observedWrap = null;
  const wrapResize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => syncPreviewScale()) : null;
  const syncPreviewScale = () => {
    const wrap = document.querySelector('.lv-ov-frame-wrap');
    if (!wrap) return;
    if (wrapResize && wrap !== observedWrap) {
      if (observedWrap) wrapResize.unobserve(observedWrap);
      wrapResize.observe(wrap);
      observedWrap = wrap;
    }
    const w = wrap.clientWidth;
    if (w > 0) wrap.style.setProperty('--lv-pv-scale', (w / 1280).toFixed(5));
  };
  env.syncPreview = syncPreviewScale;
  const screenEl = document.getElementById('screen');
  if (screenEl && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => requestAnimationFrame(() => syncPreviewScale())).observe(screenEl, { childList: true, subtree: true });
  }
  addEventListener('resize', syncPreviewScale);
  requestAnimationFrame(syncPreviewScale);

  document.addEventListener('click', async event => {
    const target = event.target.closest('[data-lv-close],[data-lv-new],[data-lv-section],[data-lv-save],[data-lv-toggle-live],[data-lv-delete],[data-lv-copy],[data-lv-sc-new],[data-lv-sc-state],[data-lv-ctrl],[data-lv-qr-create],[data-lv-ov-tab],[data-lv-ov-test],[data-lv-tier-presets],[data-lv-tier-add],[data-lv-tier-del],[data-lv-poll-add],[data-lv-poll-del],[data-lv-poll-push],[data-lv-poll-reset],[data-lv-raffle-draw],[data-lv-raffle-clear],[data-lv-showcase-link]');
    if (!target || !(c.view === 'sites' || target.closest('#overlay'))) return;
    const d = target.dataset;
    try {
      if ('lvClose' in d) { closeDialog(); return; }
      if ('lvNew' in d) {
        const channels = youtubeChannels(c);
        dialog('Nova live no YouTube', `
          <label>Título da live<input name="title" required maxlength="120" placeholder="Ex. Aula ao vivo: Bastidores de Vendas"></label>
          <label>URL ou ID da live no YouTube<input name="youtubeUrl" maxlength="600" placeholder="https://www.youtube.com/watch?v=..."></label>
          ${channels.length ? `<label>Canal conectado do YouTube<select name="youtubeAccountId"><option value="">Nenhum</option>${channels.map(ch => `<option value="${ch.id}">${h(ch.name || ch.handle)}</option>`).join('')}</select></label>` : ''}
          <div class="lv-row-2">
            <label>Apresentador<input name="host" maxlength="80" placeholder="Seu nome"></label>
            <label>SuperChat mínimo (R$)<input name="minAmount" type="number" min="1" max="10000" step="1" value="5"></label>
          </div>
        `, 'Criar estúdio de live', async data => {
          const id = await mutate({
            type: 'save',
            key: 'liveSessions',
            data: {
              title: data.title,
              youtubeUrl: data.youtubeUrl,
              youtubeAccountId: data.youtubeAccountId || '',
              host: data.host || '',
              minAmount: Number(data.minAmount || 5),
              status: 'draft',
              active: true
            }
          });
          lv.id = '';
          location.hash = `#sites/live/${id}`;
          flash('Estúdio de live criado!');
          if (!c.pay) api(url('/api/abacatepay/workspace/status')).then(res => { c.pay = res; render(); }).catch(() => {});
        });
        return;
      }
      if ('lvCopy' in d) {
        await navigator.clipboard.writeText(d.lvCopy);
        flash('Link copiado para a área de transferência.');
        return;
      }
      if (!inLive()) return;
      if (d.lvSection) {
        lv.section = d.lvSection;
        pendingRender = false;
        render();
        if (lv.section === 'youtube' && !c.pay) {
          api(url('/api/abacatepay/workspace/status')).then(res => { c.pay = res; if (inLive()) render(); }).catch(() => {});
        }
        return;
      }
      if (d.lvOvTab) { lv.ovTab = d.lvOvTab; render(); return; }
      if (d.lvOvTest) {
        const isVip = d.lvOvTest === 'vip';
        postToPreview('live-overlay-test', {
          sample: {
            authorName: isVip ? 'Cliente VIP Teste' : 'Participante Teste',
            amount: isVip ? 100 : 15,
            message: isVip ? 'Testando tier VIP, som, voz e confete na tela!' : 'Testando som e estilo do card no overlay!'
          }
        });
        return;
      }
      if ('lvTierPresets' in d) {
        lv.draft.overlay.tiers = structuredClone(TIER_PRESETS);
        touch(); postToPreview('live-overlay-draft'); render();
        flash('Faixas sugeridas aplicadas. Clique em Salvar para persistir.');
        return;
      }
      if ('lvTierAdd' in d) {
        lv.draft.overlay.tiers.push({ minAmount: 50, label: 'Especial', color: '#ff6b1a', bgColor: '#101218', soundPreset: 'inherit', confetti: false, extraSec: 0 });
        touch(); render();
        return;
      }
      if (d.lvTierDel !== undefined) {
        lv.draft.overlay.tiers.splice(Number(d.lvTierDel), 1);
        touch(); postToPreview('live-overlay-draft'); render();
        return;
      }
      if ('lvPollAdd' in d) {
        lv.draft.poll.options.push({ id: `opt_${Date.now().toString(36)}`, label: `Opção ${lv.draft.poll.options.length + 1}`, votes: 0 });
        touch(); render();
        return;
      }
      if (d.lvPollDel !== undefined) {
        lv.draft.poll.options.splice(Number(d.lvPollDel), 1);
        touch(); render();
        return;
      }
      if (d.lvPollPush) {
        await mutate({
          type: 'live-poll-save',
          id: lv.id,
          data: {
            liveId: lv.id,
            enabled: true,
            status: d.lvPollPush,
            question: lv.draft.poll.question,
            position: lv.draft.poll.position,
            options: lv.draft.poll.options
          }
        });
        lv.dirty = false; lv.rev = ''; render();
        flash(d.lvPollPush === 'open' ? 'Enquete aberta ao vivo no OBS e na página pública!' : 'Enquete encerrada.');
        return;
      }
      if ('lvPollReset' in d) {
        await mutate({
          type: 'live-poll-save',
          id: lv.id,
          data: {
            liveId: lv.id,
            enabled: lv.draft.poll.enabled,
            status: lv.draft.poll.status === 'draft' ? 'open' : lv.draft.poll.status,
            question: lv.draft.poll.question || 'Escolha uma opção',
            position: lv.draft.poll.position,
            options: lv.draft.poll.options,
            resetVotes: true
          }
        });
        lv.dirty = false; lv.rev = ''; render();
        flash('Votos da enquete zerados.');
        return;
      }
      if ('lvRaffleDraw' in d) {
        const res = await mutate({
          type: 'live-raffle-draw',
          id: lv.id,
          data: { liveId: lv.id, config: lv.draft.raffle }
        });
        lv.dirty = false; lv.rev = ''; render();
        flash(`Sorteado: ${res?.name || 'vencedor'}!`);
        return;
      }
      if ('lvRaffleClear' in d) {
        await mutate({ type: 'live-raffle-clear', id: lv.id, data: { liveId: lv.id } });
        lv.rev = ''; render();
        flash('Vencedor limpo da tela.');
        return;
      }
      if (d.lvShowcaseLink) {
        await mutate({ type: 'live-payment-link-create', id: lv.id, data: { liveId: lv.id, productId: d.lvShowcaseLink } });
        lv.dirty = false; lv.rev = ''; render();
        flash('Link de pagamento criado e conectado na vitrine da live!');
        return;
      }
      if ('lvSave' in d) {
        target.disabled = true;
        await save();
        render();
        flash('Configurações da live salvas.');
        return;
      }
      if ('lvToggleLive' in d) {
        target.disabled = true;
        const live = current();
        const nextStatus = live?.status === 'live' ? 'ended' : 'live';
        await save({ status: nextStatus, active: true });
        render();
        flash(nextStatus === 'live' ? 'Live marcada como AO VIVO!' : 'Live encerrada.');
        return;
      }
      if ('lvDelete' in d) {
        const live = current();
        if (!await ask(`Excluir a live “${live?.title || ''}”?`, { text: 'Esta ação remove a live e todos os SuperChats registrados nela.', ok: 'Excluir', cancel: 'Cancelar' })) return;
        await mutate({ type: 'delete', key: 'liveSessions', id: lv.id });
        lv.id = ''; lv.dirty = false;
        location.hash = '#sites/lives';
        flash('Live excluída.');
        return;
      }
      if ('lvScNew' in d) {
        const live = current();
        const presets = SUPERCHAT_PRESETS.map(v => `<button type="button" class="secondary lv-preset" data-val="${v}">R$ ${v}</button>`).join('');
        dialog('Enviar SuperChat / Alerta de Teste', `
          <label>Nome de quem enviou<input name="authorName" required maxlength="80" placeholder="Ex. Maria Silva"></label>
          <label>E-mail (opcional — cria contato no CRM)<input name="authorEmail" type="email" maxlength="160" placeholder="maria@email.com"></label>
          <label>Valor (R$)<input name="amount" type="number" min="1" max="50000" step="0.01" required value="${Number(live?.minAmount || 10)}"></label>
          <div class="inline-gap">${presets}</div>
          <label>Origem<select name="source"><option value="manual">Teste / Manual</option><option value="pix">PIX externo</option><option value="youtube">YouTube SuperChat</option></select></label>
          <label>Mensagem para aparecer na tela<textarea name="message" rows="3" maxlength="500" required placeholder="Excelente conteúdo!"></textarea></label>
          <label class="lv-check"><input type="checkbox" name="pin" value="1"><span>Fixar esta mensagem no overlay imediatamente</span></label>
          <label class="lv-check"><input type="checkbox" name="test" value="1" checked><span>Só um teste: toca no OBS, mas não entra na arrecadação, na meta, no ranking, no sorteio nem no CRM</span></label>
        `, 'Disparar SuperChat', async (data, form) => {
          await mutate({
            type: 'live-superchat-create',
            id: lv.id,
            data: {
              liveId: lv.id,
              authorName: data.authorName,
              authorEmail: data.authorEmail,
              amount: Number(data.amount),
              source: data.source,
              message: data.message,
              pin: Boolean(form.querySelector('[name=pin]')?.checked),
              test: Boolean(form.querySelector('[name=test]')?.checked)
            }
          });
          render();
          flash(form.querySelector('[name=test]')?.checked ? 'Teste enviado para o overlay do OBS.' : 'SuperChat registrado e enviado para o overlay do OBS!');
        });
        document.getElementById('dialog')?.addEventListener('click', ev => {
          const btn = ev.target.closest('.lv-preset');
          if (!btn) return;
          const input = document.querySelector('#dialog [name=amount]');
          if (input) input.value = btn.dataset.val;
        });
        return;
      }
      if (d.lvScState) {
        await mutate({
          type: 'live-superchat-state',
          id: d.id,
          data: { liveId: lv.id, superchatId: d.id, op: d.lvScState }
        });
        lv.rev = '';
        render();
        flash('SuperChat atualizado.');
        return;
      }
      if (d.lvCtrl) {
        if (d.lvCtrl === 'rotate-secret') {
          if (!await ask('Gerar nova chave secreta do OBS?', { text: 'A URL atual do OBS deixará de funcionar e você precisará colar o novo link no OBS Studio.', ok: 'Gerar nova chave', cancel: 'Cancelar' })) return;
        }
        await mutate({ type: 'live-overlay-control', id: lv.id, data: { liveId: lv.id, op: d.lvCtrl } });
        lv.rev = '';
        render();
        flash(d.lvCtrl === 'clear-screen' ? 'Tela limpa no OBS.' : d.lvCtrl === 'rotate-secret' ? 'Nova chave secreta gerada.' : 'Overlay atualizado.');
        return;
      }
      if ('lvQrCreate' in d) {
        const live = current();
        const qrId = await mutate({
          type: 'live-qr-create',
          id: lv.id,
          data: {
            liveId: lv.id,
            name: `QR · ${live?.title || 'Live'}`.slice(0, 80),
            fg: lv.draft?.qr?.fg || '#101828',
            bg: lv.draft?.qr?.bg || '#ffffff'
          }
        });
        if (lv.draft) {
          lv.draft.qr ??= {};
          lv.draft.qr.qrId = qrId;
          lv.draft.qr.enabled = true;
        }
        lv.rev = '';
        render();
        flash('QR Code dinâmico criado e conectado à tela da live!');
        return;
      }
    } catch (error) {
      flash(error.message, true);
      render();
    }
  });

  document.addEventListener('input', event => {
    const el = event.target;
    if (!inLive() || !lv.draft) return;

    if (el.dataset.lvTier !== undefined) {
      const idx = Number(el.dataset.lvTier);
      const field = el.dataset.field;
      const tier = lv.draft.overlay.tiers[idx];
      if (!tier) return;
      tier[field] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
      if (el.type === 'color' && el.nextElementSibling) el.nextElementSibling.textContent = el.value;
      touch();
      postToPreview('live-overlay-draft');
      return;
    }

    if (el.dataset.lvPollOpt !== undefined) {
      const opt = lv.draft.poll.options[Number(el.dataset.lvPollOpt)];
      if (opt) { opt.label = el.value; touch(); }
      return;
    }

    if (el.matches('[data-lv-raffle-candidates]')) {
      lv.draft.raffle.candidates = el.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      touch();
      return;
    }

    const key = el.dataset.lvSet;
    if (!key) return;
    const value = el.type === 'checkbox'
      ? el.checked
      : (el.type === 'number' || el.type === 'range')
        ? Number(el.value)
        : el.value;
    setPath(lv.draft, key, value);
    touch();
    if (el.type === 'color' && el.nextElementSibling) el.nextElementSibling.textContent = el.value;
    if (key === 'title') {
      const h1 = document.querySelector('.lv-editor .fb-title h1');
      if (h1) h1.textContent = el.value;
    }
    if (lv.section === 'overlay') {
      const label = el.closest('label');
      if (el.type === 'range' && label) {
        const textNode = [...label.childNodes].find(n => n.nodeType === Node.TEXT_NODE);
        if (textNode) {
          if (key === 'overlay.sound.volume') textNode.textContent = `Volume do alerta (${value}%)\n        `;
          else if (key === 'overlay.tts.rate') textNode.textContent = `Velocidade da voz (${value}x)`;
          else if (key === 'overlay.alertDurationSec') textNode.textContent = `Duração padrão (${value}s)\n        `;
          else if (key === 'overlay.style.scale') textNode.textContent = `Escala dos cartões (${Math.round(value * 100)}%)\n        `;
          else if (key === 'overlay.style.radius') textNode.textContent = `Arredondamento (${value} px)\n        `;
          else if (key === 'overlay.style.opacity') textNode.textContent = `Opacidade do vidro (${Math.round(value * 100)}%)\n        `;
          else if (key === 'overlay.style.blur') textNode.textContent = `Blur de fundo (${value} px)\n        `;
          else if (key === 'overlay.style.offsetX') textNode.textContent = `Ajuste horizontal X (${value} px)\n        `;
          else if (key === 'overlay.style.offsetY') textNode.textContent = `Margem vertical Y (${value} px)\n        `;
        }
      }
      postToPreview('live-overlay-draft');
      return;
    }
    if (lv.section === 'qr' || key === 'youtubeUrl') {
      render();
      document.querySelector(`[data-lv-set="${key}"]`)?.focus();
    }
  });

  document.addEventListener('change', async event => {
    const el = event.target;
    if (!inLive() || !lv.draft) return;

    if (el.matches('[data-lv-audio-upload]') && el.files?.[0]) {
      const file = el.files[0];
      if (file.size > 4 * 1024 * 1024) {
        flash('Escolha um áudio de até 4 MB.', true);
        el.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result || '');
          const fileId = await mutate({ type: 'save', key: 'files', data: { name: file.name, data: dataUrl } });
          lv.draft.overlay.sound.preset = 'custom';
          lv.draft.overlay.sound.fileId = fileId;
          touch();
          postToPreview('live-overlay-draft');
          render();
          flash(`Áudio “${file.name}” enviado para Mídia Drive e selecionado!`);
        } catch (err) {
          flash(err.message, true);
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    if (el.dataset.lvTier !== undefined) {
      const idx = Number(el.dataset.lvTier);
      const field = el.dataset.field;
      const tier = lv.draft.overlay.tiers[idx];
      if (tier && el.type === 'checkbox') {
        tier[field] = el.checked;
        touch();
        postToPreview('live-overlay-draft');
      } else if (tier && el.tagName === 'SELECT') {
        tier[field] = el.value;
        touch();
        postToPreview('live-overlay-draft');
      }
      return;
    }

    const key = el.dataset.lvSet;
    if (!key || el.type === 'text' || el.type === 'textarea' || el.type === 'number' || el.type === 'range' || el.type === 'color') return;
    const value = el.type === 'checkbox' ? el.checked : el.value;
    setPath(lv.draft, key, value);
    if (key === 'showcase.kind') lv.draft.showcase.targetId = '';
    touch();
    if (lv.section === 'overlay' && key !== 'overlay.sound.preset' && key !== 'overlay.tts.engine') {
      postToPreview('live-overlay-draft');
      return;
    }
    render();
  });

  // Ao vivo: SuperChats pagos por PIX, votos e mudanças da equipe chegam ao estúdio sem recarregar a página.
  // Não redesenha enquanto alguém digita, com uma janela aberta ou na aba do overlay (a prévia recarregaria e tocaria de novo).
  let pendingRender = false;
  const busy = () => Boolean(document.getElementById('overlay')?.innerHTML) || Boolean(document.activeElement?.closest?.('.lv-editor input, .lv-editor textarea, .lv-editor select'));
  const follower = createInboxFollower({
    c,
    watching: () => c.view === 'sites' && liveTabs.includes(c.tab) && !document.hidden,
    request: mark => api(`${url('/api/live/panel')}&mark=${encodeURIComponent(mark)}`),
    changed: async apply => {
      if (!apply()) return;
      if (c.tab === 'live' && (lv.section === 'overlay' || busy())) { pendingRender = true; return; }
      render();
    }
  });
  setInterval(() => follower.tick(), 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) follower.tick({ now: true }); });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (!pendingRender || !liveTabs.includes(c.tab) || c.view !== 'sites' || busy() || (c.tab === 'live' && lv.section === 'overlay')) return;
    pendingRender = false;
    render();
  }, 0));

  let last = location.hash;
  addEventListener('hashchange', async () => {
    const was = last;
    const to = location.hash;
    last = to;
    if (!lv.dirty || !was.startsWith(`#sites/live/${lv.id}`) || to.startsWith(`#sites/live/${lv.id}`)) return;
    last = was;
    history.replaceState(null, '', was);
    dispatchEvent(new HashChangeEvent('hashchange'));
    if (!await ask('Descartar as alterações não salvas desta live?', { ok: 'Descartar', cancel: 'Continuar editando' })) return;
    lv.dirty = false; lv.rev = ''; lv.id = '';
    location.hash = to;
  }, true);
}
