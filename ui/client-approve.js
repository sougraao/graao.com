// Página pública de aprovação do cliente (/aprovar/<subconta>/<link>#<segredo>). O segredo fica no fragmento, então não
// chega a logs nem ao Referer. Todo texto entra por textContent. O servidor manda só a visão montada por clientView.
import { ask } from './ask.js';
const [, , workspace, linkId] = location.pathname.split('/');
const token = location.hash.slice(1);
const app = document.getElementById('app');
const viewer = document.getElementById('viewer');
const nameKey = `graao.approver.${workspace}`;

const dict = {
  pt: { open: 'Abrindo…', gone: 'Este link expirou ou foi desativado. Peça um novo para a equipe.', feed: 'Feed', stories: 'Stories', deliveries: 'Entregas', themes: 'Temas',
    all: 'Todas', production: 'Produção', waiting: 'Aprovação', approved: 'Aprovado', published: 'Publicado', inProduction: 'Em produção', awaiting: 'Aguardando sua aprovação',
    who: 'Quem está aprovando?', yourName: 'Seu nome', namePh: 'Como a equipe deve te chamar', change: 'trocar', approve: 'Aprovar', approvePost: 'Aprovar', ask: 'Pedir ajuste',
    send: 'Enviar pedido', cancel: 'Cancelar', kind: 'O que precisa mudar?', content: 'Conteúdo', schedule: 'Data e horário', design: 'Design', notePh: 'Conte para a equipe o que mudar',
    needName: 'Escolha ou escreva seu nome no topo da página.', needNote: 'Conte o que precisa mudar.', prev: 'Anterior', next: 'Próximo', back: 'Voltar ao feed', close: 'Fechar',
    approveAll: n => `Aprovar tudo (${n})`, confirmAll: n => `Aprovar ${n} ${n === 1 ? 'item' : 'itens'} de uma vez?`, allDone: 'Tudo aprovado. Obrigado!', thanks: 'Aprovado. Obrigado!',
    sent: 'Pedido enviado para a equipe.', noArt: 'Este conteúdo ainda não tem arte. Você pode aprovar o texto.', firstComment: 'Primeiro comentário', briefing: 'Briefing',
    perNetwork: 'Texto por rede', approvedBy: 'Aprovado por', missing: 'Falta aprovar', yourNotes: 'Pedidos anteriores', download: 'Baixar', expires: 'Link válido até',
    empty: 'Nada por aqui.', light: 'Claro', dark: 'Escuro', items: 'itens', toApprove: 'para aprovar', themesIntro: 'Confira os temas planejados antes da produção.',
    themeOk: 'Tema aprovado', themeAsk: 'Ajuste pedido', changed: 'Este conteúdo mudou. A página foi atualizada.', schedule_at: 'Publicação', openIt: 'Abrir' },
  es: { open: 'Abriendo…', gone: 'Este enlace expiró o fue desactivado. Pide uno nuevo al equipo.', feed: 'Feed', stories: 'Stories', deliveries: 'Entregas', themes: 'Temas',
    all: 'Todas', production: 'Producción', waiting: 'Aprobación', approved: 'Aprobado', published: 'Publicado', inProduction: 'En producción', awaiting: 'Esperando tu aprobación',
    who: '¿Quién está aprobando?', yourName: 'Tu nombre', namePh: 'Cómo te llama el equipo', change: 'cambiar', approve: 'Aprobar', approvePost: 'Aprobar', ask: 'Pedir ajuste',
    send: 'Enviar pedido', cancel: 'Cancelar', kind: '¿Qué hay que cambiar?', content: 'Contenido', schedule: 'Fecha y hora', design: 'Diseño', notePh: 'Cuéntale al equipo qué cambiar',
    needName: 'Elige o escribe tu nombre arriba.', needNote: 'Cuenta qué hay que cambiar.', prev: 'Anterior', next: 'Siguiente', back: 'Volver al feed', close: 'Cerrar',
    approveAll: n => `Aprobar todo (${n})`, confirmAll: n => `¿Aprobar ${n} ${n === 1 ? 'ítem' : 'ítems'} a la vez?`, allDone: 'Todo aprobado. ¡Gracias!', thanks: 'Aprobado. ¡Gracias!',
    sent: 'Pedido enviado al equipo.', noArt: 'Este contenido aún no tiene arte. Puedes aprobar el texto.', firstComment: 'Primer comentario', briefing: 'Briefing',
    perNetwork: 'Texto por red', approvedBy: 'Aprobado por', missing: 'Falta aprobar', yourNotes: 'Pedidos anteriores', download: 'Descargar', expires: 'Enlace válido hasta',
    empty: 'Nada por aquí.', light: 'Claro', dark: 'Oscuro', items: 'ítems', toApprove: 'para aprobar', themesIntro: 'Revisa los temas planeados antes de la producción.',
    themeOk: 'Tema aprobado', themeAsk: 'Ajuste pedido', changed: 'Este contenido cambió. La página se actualizó.', schedule_at: 'Publicación', openIt: 'Abrir' },
  en: { open: 'Opening…', gone: 'This link expired or was turned off. Ask the team for a new one.', feed: 'Feed', stories: 'Stories', deliveries: 'Deliverables', themes: 'Topics',
    all: 'All', production: 'In progress', waiting: 'To approve', approved: 'Approved', published: 'Published', inProduction: 'In progress', awaiting: 'Waiting for your approval',
    who: 'Who is approving?', yourName: 'Your name', namePh: 'How the team should call you', change: 'change', approve: 'Approve', approvePost: 'Approve', ask: 'Suggest a change',
    send: 'Send request', cancel: 'Cancel', kind: 'What needs to change?', content: 'Content', schedule: 'Date and time', design: 'Design', notePh: 'Tell the team what to change',
    needName: 'Pick or type your name at the top of the page.', needNote: 'Tell what needs to change.', prev: 'Previous', next: 'Next', back: 'Back to feed', close: 'Close',
    approveAll: n => `Approve all (${n})`, confirmAll: n => `Approve ${n} ${n === 1 ? 'item' : 'items'} at once?`, allDone: 'All approved. Thank you!', thanks: 'Approved. Thank you!',
    sent: 'Request sent to the team.', noArt: 'This content has no artwork yet. You can approve the text.', firstComment: 'First comment', briefing: 'Brief',
    perNetwork: 'Text per network', approvedBy: 'Approved by', missing: 'Still to approve', yourNotes: 'Earlier requests', download: 'Download', expires: 'Link valid until',
    empty: 'Nothing here.', light: 'Light', dark: 'Dark', items: 'items', toApprove: 'to approve', themesIntro: 'Check the planned topics before production starts.',
    themeOk: 'Topic approved', themeAsk: 'Change requested', changed: 'This content changed. The page was refreshed.', schedule_at: 'Publishing', openIt: 'Open' }
};
let t = dict[new URLSearchParams(location.search).get('lang')] || dict.pt;
let view = null, tab = 'feed', filter = 'all', name = '';
// Recado que aparece uma vez no topo da página, no próximo render (por exemplo, depois de aprovar tudo).
let banner = '';
try { name = localStorage.getItem(nameKey) || ''; } catch {}

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter(x => x !== null && x !== undefined && x !== false && x !== ''));
  return node;
};
const button = (label, onClick, className = 'secondary') => { const b = el('button', { type: 'button', className, textContent: label }); b.addEventListener('click', onClick); return b; };
const locale = () => ({ pt: 'pt-BR', es: 'es', en: 'en' })[view?.lang] || 'pt-BR';
const when = iso => iso ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: view?.zone || 'America/Sao_Paulo' }).format(new Date(iso)) : '';
const monthLabel = month => month ? new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`)) : '';

// ---- Tema claro e escuro ----
function setTheme(dark) {
  document.documentElement.toggleAttribute('data-theme', false);
  if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  try { localStorage.setItem('graao.theme', dark ? 'dark' : 'light'); } catch {}
}
try {
  const saved = localStorage.getItem('graao.theme');
  setTheme(saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
} catch { setTheme(false); }
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';

// ---- Servidor ----
async function api(action, data = {}) {
  const r = await fetch(`/api/client-approval?workspace=${encodeURIComponent(workspace)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, linkId, token, ...data }) });
  const result = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(result.error || t.gone), { status: r.status });
  return result;
}

// ---- Partes da tela ----
const tabsOf = () => {
  const items = view.items;
  const out = [];
  if (view.themes.length || view.scope === 'themes') out.push(['themes', t.themes]);
  if (items.some(item => item.kind === 'post' && item.type !== 'story')) out.push(['feed', t.feed]);
  if (items.some(item => item.type === 'story')) out.push(['stories', t.stories]);
  if (items.some(item => item.kind === 'general')) out.push(['deliveries', t.deliveries]);
  if (!out.length) out.push(['feed', t.feed]);
  return out;
};
const inTab = item => tab === 'stories' ? item.type === 'story' : tab === 'deliveries' ? item.kind === 'general' : item.kind === 'post' && item.type !== 'story';
const shown = () => view.items.filter(inTab).filter(item => filter === 'all' || item.status === filter);

function header() {
  const waiting = view.items.filter(item => item.status === 'waiting').length;
  const tools = el('div', { className: 'ca-top-tools' },
    button(isDark() ? t.light : t.dark, () => { setTheme(!isDark()); render(); }, 'ca-chip-btn'));
  return [
    el('div', { className: 'ca-top' }, el('span', { className: 'ca-meta', textContent: view.scope === 'item' ? '' : monthLabel(view.month) }), tools),
    el('section', { className: 'ca-profile' },
      el('div', { className: 'ca-avatar', textContent: (view.brand || '?').trim().charAt(0).toUpperCase(), ariaHidden: 'true' }),
      el('div', {}, el('h1', { textContent: view.brand }),
        el('div', { className: 'ca-stats' },
          el('span', {}, el('b', { textContent: String(view.items.length) }), t.items),
          el('span', {}, el('b', { textContent: String(waiting) }), t.toApprove))))
  ];
}

function whoBox() {
  const box = el('section', { className: 'ca-who' }, el('b', { textContent: view.approvers.length ? t.who : t.yourName }));
  if (view.approvers.length) {
    box.append(el('div', { className: 'ca-who-names' }, view.approvers.map(person => {
      const b = button(person, () => { remember(person); render(); }, 'ca-chip-btn');
      b.setAttribute('aria-pressed', String(person.toLowerCase() === name.toLowerCase()));
      return b;
    })));
  } else {
    const input = el('input', { value: name, maxLength: 80, autocomplete: 'name', placeholder: t.namePh });
    input.setAttribute('aria-label', t.yourName);
    input.addEventListener('change', () => remember(input.value.trim()));
    box.append(input);
  }
  return box;
}
function remember(value) { name = value; try { localStorage.setItem(nameKey, value); } catch {} }

function tile(item, index, list) {
  const media = item.media?.[0];
  const b = el('button', { type: 'button', className: 'ca-tile', ariaLabel: `${item.title} · ${statusText(item.status)}` });
  if (media?.type === 'video') b.append(el('video', { src: media.src, muted: true, preload: 'metadata', playsInline: true }));
  else if (media) b.append(el('img', { src: media.src, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }));
  else b.append(el('span', { className: 'ca-tile-text', textContent: item.title }));
  b.append(el('span', { className: `ca-badge ${item.status}`, textContent: statusText(item.status) }));
  b.addEventListener('click', () => openItem(list, index));
  return b;
}
const statusText = status => ({ production: t.inProduction, waiting: t.awaiting, approved: t.approved, published: t.published })[status] || status;

function feed() {
  const list = shown();
  const counts = Object.fromEntries(['all', 'production', 'waiting', 'approved', 'published'].map(key => [key, view.items.filter(inTab).filter(item => key === 'all' || item.status === key).length]));
  const filters = el('div', { className: 'ca-filters', role: 'group' }, ['all', 'production', 'waiting', 'approved', 'published'].filter(key => key === 'all' || counts[key]).map(key => {
    const b = button(`${t[key]} ${counts[key]}`, () => { filter = key; render(); }, 'ca-chip-btn');
    b.setAttribute('aria-pressed', String(filter === key));
    return b;
  }));
  const body = !list.length ? el('p', { className: 'ca-empty', textContent: t.empty })
    : tab === 'deliveries' ? el('div', { className: 'ca-list' }, list.map((item, i) => {
      const row = el('article', { className: 'ca-row' }, el('header', {}, el('span', { textContent: when(item.date) }), el('span', { className: `ca-badge ${item.status}`, textContent: statusText(item.status) })),
        el('h3', { textContent: item.title }));
      row.append(button(t.openIt, () => openItem(list, i)));
      return row;
    }))
    : el('div', { className: `ca-grid${tab === 'stories' ? ' stories' : ''}` }, list.map((item, i) => tile(item, i, list)));
  const waiting = view.items.filter(inTab).filter(item => item.status === 'waiting');
  const allStatus = el('p', { className: 'ca-status', role: 'alert' });
  const all = waiting.length > 1 ? el('div', { className: 'ca-all' }, button(t.approveAll(waiting.length), () => approveAll(waiting, allStatus), 'primary'), allStatus) : '';
  return [filters, body, all];
}

function themesList() {
  const intro = el('p', { className: 'ca-meta', textContent: view.themesNote || t.themesIntro });
  if (!view.themes.length) return [intro, el('p', { className: 'ca-empty', textContent: t.empty })];
  return [intro, el('div', { className: 'ca-list' }, view.themes.map(theme => {
    const status = el('p', { className: 'ca-status', role: 'alert' });
    const row = el('article', { className: 'ca-row' },
      el('header', {}, el('span', { textContent: `${when(theme.date)} · ${theme.type}` }),
        theme.status !== 'waiting' ? el('span', { className: `ca-badge ${theme.status === 'approved' ? 'approved' : 'waiting'}`, textContent: theme.status === 'approved' ? t.themeOk : t.themeAsk }) : null),
      el('h3', { textContent: theme.title }), theme.caption ? el('p', { className: 'ca-caption', textContent: theme.caption }) : null, status);
    const note = el('textarea', { maxLength: 1000, placeholder: t.notePh, rows: 2 });
    note.setAttribute('aria-label', t.notePh);
    const decideTheme = decision => async () => {
      status.textContent = '';
      if (!name) { status.textContent = t.needName; return; }
      if (decision === 'changes' && !note.value.trim()) { note.focus(); status.textContent = t.needNote; return; }
      try { view = await api('theme', { key: theme.key, decision, note: note.value, name }); render(); }
      catch (e) { status.textContent = e.message; }
    };
    row.append(note, el('div', { className: 'ca-actions' }, button(t.approve, decideTheme('approved'), 'primary'), button(t.ask, decideTheme('changes'))));
    return row;
  }))];
}

function render() {
  app.replaceChildren();
  document.documentElement.lang = locale();
  const tabs = tabsOf();
  if (!tabs.some(([key]) => key === tab)) tab = tabs[0][0];
  const tabBar = el('div', { className: 'ca-tabs', role: 'tablist' }, tabs.map(([key, label]) => {
    const b = button(label, () => { tab = key; filter = 'all'; render(); }, 'ca-tab');
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(tab === key));
    return b;
  }));
  const note = banner ? el('p', { className: 'ca-done', role: 'status', textContent: banner }) : '';
  banner = '';
  app.append(...header(), note, whoBox(), tabs.length > 1 ? tabBar : '', ...(tab === 'themes' ? themesList() : feed()),
    el('p', { className: 'ca-foot', textContent: `${t.expires} ${when(new Date(view.expires).toISOString())}` }));
}

// ---- Item aberto ----
function openItem(list, index) {
  const item = list[index];
  if (!item) { viewer.close(); render(); return; }
  const status = el('p', { className: 'ca-status', role: 'alert' });
  const media = item.media?.length ? el('div', { className: 'ca-media' }, item.media.map(m => m.type === 'video'
    ? el('video', { src: m.src, controls: true, playsInline: true, preload: 'metadata' })
    : m.type === 'file' ? el('a', { href: m.src, target: '_blank', rel: 'noopener noreferrer', textContent: m.name || t.download })
      : el('img', { src: m.src, alt: '', referrerPolicy: 'no-referrer' })))
    : item.status !== 'production' ? el('p', { className: 'ca-media-note', textContent: t.noArt }) : null;
  const text = el('div', { className: 'ca-text' },
    el('p', { className: 'ca-meta', textContent: `${t.schedule_at}: ${when(item.date)} · ${statusText(item.status)}` }),
    item.summary ? el('p', { className: 'ca-caption', textContent: item.summary }) : null,
    item.firstComment ? el('div', { className: 'ca-box' }, el('b', { textContent: t.firstComment }), el('span', { className: 'ca-caption', textContent: item.firstComment })) : null,
    item.overrides?.length ? el('details', { className: 'ca-box' }, el('summary', { textContent: t.perNetwork }),
      item.overrides.map(o => el('div', {}, el('b', { textContent: o.network }), el('p', { className: 'ca-caption', textContent: o.text })))) : null,
    item.briefing ? el('div', { className: 'ca-box' }, el('b', { textContent: t.briefing }), el('span', { className: 'ca-caption', textContent: item.briefing })) : null,
    item.approvedBy?.length ? el('p', { className: 'ca-meta', textContent: `${t.approvedBy}: ${item.approvedBy.join(', ')}` }) : null,
    item.waitingFor?.length ? el('p', { className: 'ca-meta', textContent: `${t.missing}: ${item.waitingFor.join(', ')}` }) : null,
    item.notes?.length ? el('div', { className: 'ca-box' }, el('b', { textContent: t.yourNotes }),
      item.notes.map(n => el('span', { textContent: `${n.name}: ${n.note || t.approved}` }))) : null,
    item.media?.length ? el('div', { className: 'ca-downloads' }, item.media.map((m, i) => el('a', { href: m.src, target: '_blank', rel: 'noopener noreferrer', download: '',
      textContent: `${t.download}${item.media.length > 1 ? ` ${i + 1}` : ''}` }))) : null);

  const decide = el('div', { className: 'ca-decide' });
  const nav = el('div', { className: 'ca-nav' },
    index > 0 ? button(t.prev, () => openItem(list, index - 1)) : el('span'),
    index < list.length - 1 ? button(t.next, () => openItem(list, index + 1)) : button(t.back, () => { viewer.close(); render(); }));
  if (item.status === 'waiting') {
    let kind = '';
    const note = el('textarea', { maxLength: 1000, placeholder: t.notePh });
    note.setAttribute('aria-label', t.notePh);
    const kinds = el('div', { className: 'ca-kinds', role: 'group' }, ['content', 'schedule', 'design'].map(key => {
      const b = button(t[key], () => { kind = key; for (const x of kinds.children) x.setAttribute('aria-pressed', String(x === b)); }, 'ca-chip-btn');
      b.setAttribute('aria-pressed', 'false');
      return b;
    }));
    const askBox = el('div', { hidden: true }, el('b', { textContent: t.kind }), kinds, note,
      el('div', { className: 'ca-decide-row' }, button(t.cancel, () => { askBox.hidden = true; main.hidden = false; }), button(t.send, () => send('changes'), 'primary')));
    const main = el('div', { className: 'ca-decide-row' }, button(t.ask, () => { askBox.hidden = false; main.hidden = true; note.focus(); }), button(t.approvePost, () => send('approved'), 'primary'));
    async function send(decision) {
      status.textContent = '';
      if (!name) { status.textContent = t.needName; return; }
      if (decision === 'changes' && !note.value.trim()) { note.focus(); status.textContent = t.needNote; return; }
      // Anterior e Próximo continuam valendo: só os botões da decisão esperam a resposta.
      for (const b of decide.querySelectorAll('button')) if (!nav.contains(b)) b.disabled = true;
      try {
        view = await api('decide', { key: item.key, round: item.round, decision, kind, note: note.value, name });
        const next = view.items.find(row => row.key === item.key);
        status.textContent = '';
        decide.replaceChildren(el('p', { className: 'ca-done', textContent: decision === 'approved' ? t.thanks : t.sent }), nav);
        if (next) list[index] = next;
      } catch (e) {
        if (e.status === 409) { view = await api('view').catch(() => view); status.textContent = t.changed; }
        else status.textContent = e.message;
        for (const b of decide.querySelectorAll('button')) b.disabled = false;
      }
    }
    decide.append(main, askBox, status, nav);
  } else decide.append(nav);

  viewer.replaceChildren(el('div', { className: 'ca-view' },
    el('div', { className: 'ca-view-head' }, el('h2', { id: 'viewer-title', textContent: item.title }), button(t.close, () => { viewer.close(); render(); }, 'ca-chip-btn')),
    el('div', { className: 'ca-view-body' }, media, text), decide));
  if (!viewer.open) viewer.showModal();
  viewer.querySelector('.ca-view-body').scrollTop = 0;
}
viewer.addEventListener('close', () => render());

async function approveAll(items, status) {
  status.textContent = '';
  if (!name) { status.textContent = t.needName; return; }
  if (!await ask(t.confirmAll(items.length), { ok: t.approve, cancel: t.cancel, danger: false })) return;
  let failed = '';
  for (const item of items) {
    try { view = await api('decide', { key: item.key, round: item.round, decision: 'approved', name }); }
    catch (e) { if (e.status !== 409) { failed = e.message; break; } }
  }
  banner = failed || t.allDone;
  render();
}

// ---- Começo ----
(async () => {
  document.getElementById('notice').textContent = t.open;
  try {
    if (!/^al_[a-f0-9]{12}$/.test(linkId || '') || !/^[a-f0-9]{64}$/.test(token)) throw new Error(t.gone);
    view = await api('view', { first: true });
    t = dict[new URLSearchParams(location.search).get('lang')] || dict[view.lang] || dict.pt;
    if (view.scope === 'themes') tab = 'themes';
    render();
  } catch (e) {
    app.replaceChildren(el('div', { className: 'ca-error' }, el('b', { textContent: e.status === 404 || !e.status ? t.gone : e.message })));
  }
})();
