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
    themeOk: 'Tema aprovado', themeAsk: 'Ajuste pedido', changed: 'Este conteúdo mudou. A página foi atualizada.', schedule_at: 'Publicação', openIt: 'Abrir',
    publication: 'Publicação', short: { waiting: 'Para aprovar' }, posts: 'publicações', post1: 'publicação', preview: 'Prévia do feed', carousel: 'Carrossel', video: 'Vídeo',
    allTitle: 'Tudo certo com o conteúdo?', allText: 'Ao aprovar, os posts ficam agendados e a equipe recebe o aviso.' },
  es: { open: 'Abriendo…', gone: 'Este enlace expiró o fue desactivado. Pide uno nuevo al equipo.', feed: 'Feed', stories: 'Stories', deliveries: 'Entregas', themes: 'Temas',
    all: 'Todas', production: 'Producción', waiting: 'Aprobación', approved: 'Aprobado', published: 'Publicado', inProduction: 'En producción', awaiting: 'Esperando tu aprobación',
    who: '¿Quién está aprobando?', yourName: 'Tu nombre', namePh: 'Cómo te llama el equipo', change: 'cambiar', approve: 'Aprobar', approvePost: 'Aprobar', ask: 'Pedir ajuste',
    send: 'Enviar pedido', cancel: 'Cancelar', kind: '¿Qué hay que cambiar?', content: 'Contenido', schedule: 'Fecha y hora', design: 'Diseño', notePh: 'Cuéntale al equipo qué cambiar',
    needName: 'Elige o escribe tu nombre arriba.', needNote: 'Cuenta qué hay que cambiar.', prev: 'Anterior', next: 'Siguiente', back: 'Volver al feed', close: 'Cerrar',
    approveAll: n => `Aprobar todo (${n})`, confirmAll: n => `¿Aprobar ${n} ${n === 1 ? 'ítem' : 'ítems'} a la vez?`, allDone: 'Todo aprobado. ¡Gracias!', thanks: 'Aprobado. ¡Gracias!',
    sent: 'Pedido enviado al equipo.', noArt: 'Este contenido aún no tiene arte. Puedes aprobar el texto.', firstComment: 'Primer comentario', briefing: 'Briefing',
    perNetwork: 'Texto por red', approvedBy: 'Aprobado por', missing: 'Falta aprobar', yourNotes: 'Pedidos anteriores', download: 'Descargar', expires: 'Enlace válido hasta',
    empty: 'Nada por aquí.', light: 'Claro', dark: 'Oscuro', items: 'ítems', toApprove: 'para aprobar', themesIntro: 'Revisa los temas planeados antes de la producción.',
    themeOk: 'Tema aprobado', themeAsk: 'Ajuste pedido', changed: 'Este contenido cambió. La página se actualizó.', schedule_at: 'Publicación', openIt: 'Abrir',
    publication: 'Publicación', short: { waiting: 'Por aprobar' }, posts: 'publicaciones', post1: 'publicación', preview: 'Vista previa del feed', carousel: 'Carrusel', video: 'Video',
    allTitle: '¿Todo bien con el contenido?', allText: 'Al aprobar, los posts quedan programados y el equipo recibe el aviso.' },
  en: { open: 'Opening…', gone: 'This link expired or was turned off. Ask the team for a new one.', feed: 'Feed', stories: 'Stories', deliveries: 'Deliverables', themes: 'Topics',
    all: 'All', production: 'In progress', waiting: 'To approve', approved: 'Approved', published: 'Published', inProduction: 'In progress', awaiting: 'Waiting for your approval',
    who: 'Who is approving?', yourName: 'Your name', namePh: 'How the team should call you', change: 'change', approve: 'Approve', approvePost: 'Approve', ask: 'Suggest a change',
    send: 'Send request', cancel: 'Cancel', kind: 'What needs to change?', content: 'Content', schedule: 'Date and time', design: 'Design', notePh: 'Tell the team what to change',
    needName: 'Pick or type your name at the top of the page.', needNote: 'Tell what needs to change.', prev: 'Previous', next: 'Next', back: 'Back to feed', close: 'Close',
    approveAll: n => `Approve all (${n})`, confirmAll: n => `Approve ${n} ${n === 1 ? 'item' : 'items'} at once?`, allDone: 'All approved. Thank you!', thanks: 'Approved. Thank you!',
    sent: 'Request sent to the team.', noArt: 'This content has no artwork yet. You can approve the text.', firstComment: 'First comment', briefing: 'Brief',
    perNetwork: 'Text per network', approvedBy: 'Approved by', missing: 'Still to approve', yourNotes: 'Earlier requests', download: 'Download', expires: 'Link valid until',
    empty: 'Nothing here.', light: 'Light', dark: 'Dark', items: 'items', toApprove: 'to approve', themesIntro: 'Check the planned topics before production starts.',
    themeOk: 'Topic approved', themeAsk: 'Change requested', changed: 'This content changed. The page was refreshed.', schedule_at: 'Publishing', openIt: 'Open',
    publication: 'Post', short: { waiting: 'To approve' }, posts: 'posts', post1: 'post', preview: 'Feed preview', carousel: 'Carousel', video: 'Video',
    allTitle: 'All good with the content?', allText: 'When you approve, the posts are scheduled and the team is notified.' }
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

// Ícones de traço, desenhados aqui (sem marca de ninguém). Só caminhos fixos; nada vindo do servidor entra no SVG.
const paths = {
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  comment: 'M20 11.5a8 8 0 1 1-3.3-6.5A8 8 0 0 1 20 11.5zM20 11.5 21 20l-4.3-2.4',
  send: 'M21 3 3 10.5l7 2.5 2.5 7L21 3zM10 13l5-5',
  bookmark: 'M6 3h12v18l-6-4.5L6 21z',
  back: 'M15 5l-7 7 7 7',
  stack: 'M8 8V4h12v12h-4M4 8h12v12H4z',
  play: 'M8 5v14l11-7z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'
};
function icon(name, className = 'ca-icon') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `${className} ca-i-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
const iconButton = (name, label, onClick, className = 'ca-icon-btn') => {
  const b = el('button', { type: 'button', className, ariaLabel: label, title: label }, icon(name));
  b.addEventListener('click', onClick);
  return b;
};

// ---- Perfil: a conta do Instagram que o servidor mandou, senão o nome da subconta ----
const profile = () => ({ name: view.profile?.name || view.brand || '', handle: view.profile?.handle || '', avatar: view.profile?.avatar || '' });
const handleOf = p => p.handle ? p.handle.replace(/^@/, '') : p.name;
function avatar(p, className) {
  const box = el('span', { className, ariaHidden: 'true' });
  const letter = () => box.replaceChildren(el('span', { textContent: (p.name || '?').trim().charAt(0).toUpperCase() }));
  if (!p.avatar) { letter(); return box; }
  const img = el('img', { src: p.avatar, alt: '', referrerPolicy: 'no-referrer' });
  img.addEventListener('error', letter, { once: true });
  box.append(img);
  return box;
}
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

// Topo com cara de perfil do Instagram: @ no alto, foto com anel quando há o que aprovar, números e o mês.
function header() {
  const waiting = view.items.filter(item => item.status === 'waiting').length;
  const posts = view.items.filter(item => item.kind === 'post').length;
  const p = profile();
  const stat = (value, label) => el('span', { className: 'ca-stat' }, el('b', { textContent: String(value) }), el('span', { textContent: label }));
  return [
    el('div', { className: 'ca-top' }, el('span', { className: 'ca-top-handle', textContent: handleOf(p) }),
      iconButton(isDark() ? 'sun' : 'moon', isDark() ? t.light : t.dark, () => { setTheme(!isDark()); render(); })),
    el('section', { className: 'ca-profile' },
      el('span', { className: `ca-ring${waiting ? ' on' : ''}` }, avatar(p, 'ca-avatar')),
      el('div', { className: 'ca-stats' }, stat(posts, posts === 1 ? t.post1 : t.posts), stat(waiting, t.toApprove))),
    el('div', { className: 'ca-bio' }, el('h1', { textContent: p.name }),
      view.scope === 'item' ? null : el('span', { className: 'ca-month', textContent: `${t.preview} · ${monthLabel(view.month)}` }))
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
  // Como no Instagram: ícone de carrossel ou de vídeo no canto do quadro.
  if (item.media?.length > 1) b.append(el('span', { className: 'ca-tile-kind', title: t.carousel }, icon('stack')));
  else if (media?.type === 'video') b.append(el('span', { className: 'ca-tile-kind', title: t.video }, icon('play')));
  b.append(el('span', { className: `ca-badge ${item.status}`, textContent: t.short?.[item.status] || statusText(item.status) }));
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
  const all = waiting.length > 1 ? el('section', { className: 'ca-all' }, el('h2', { textContent: t.allTitle }), tab === 'deliveries' ? null : el('p', { className: 'ca-meta', textContent: t.allText }),
    button(t.approveAll(waiting.length), () => approveAll(waiting, allStatus), 'primary'), allStatus) : '';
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
  const p = profile(), who = handleOf(p), post = item.kind === 'post';
  const files = item.media || [];

  // A arte, como no Instagram: carrossel de arrastar com o número e os pontinhos.
  let stage = null;
  if (files.length) {
    const media = el('div', { className: 'ca-media' }, files.map(m => m.type === 'video'
      ? el('video', { src: m.src, controls: true, playsInline: true, preload: 'metadata' })
      : m.type === 'file' ? el('a', { href: m.src, target: '_blank', rel: 'noopener noreferrer', textContent: m.name || t.download })
        : el('img', { src: m.src, alt: '', referrerPolicy: 'no-referrer' })));
    stage = el('div', { className: 'ca-stage' }, media);
    if (files.length > 1) {
      const count = el('span', { className: 'ca-count', textContent: `1/${files.length}` });
      const dots = el('div', { className: 'ca-dots', ariaHidden: 'true' }, files.map((_, i) => el('span', { className: i ? '' : 'on' })));
      media.addEventListener('scroll', () => {
        const at = Math.round(media.scrollLeft / Math.max(1, media.clientWidth));
        count.textContent = `${at + 1}/${files.length}`;
        [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i === at));
      }, { passive: true });
      stage.append(count, dots);
    }
  } else if (item.status !== 'production') stage = el('div', { className: 'ca-stage empty' }, el('p', { className: 'ca-media-note', textContent: t.noArt }));

  // A conta no alto da publicação e a legenda com o @ em negrito, como o cliente vai ver no feed.
  const account = post
    ? el('div', { className: 'ca-account' }, avatar(p, 'ca-avatar-sm'), el('div', {}, el('b', { textContent: who }), el('span', { className: 'ca-meta', textContent: item.title })))
    : null; // Entrega que não é post: o nome já está no alto da folha.
  const said = value => el('p', { className: 'ca-caption' }, el('b', { textContent: who }), ' ', value);
  const text = el('div', { className: 'ca-text' },
    post ? el('div', { className: 'ca-ig-actions', ariaHidden: 'true' }, icon('heart'), icon('comment'), icon('send'), el('span', { className: 'ca-grow' }), icon('bookmark')) : null,
    item.summary ? said(item.summary) : null,
    item.firstComment ? el('div', { className: 'ca-comment' }, el('span', { className: 'ca-label', textContent: t.firstComment }), said(item.firstComment)) : null,
    el('p', { className: 'ca-when' }, item.date ? el('span', { textContent: `${t.schedule_at}: ${when(item.date)}` }) : null,
      el('span', { className: `ca-badge ${item.status}`, textContent: statusText(item.status) })),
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
        render(); // a contagem e o quadro atrás já mostram a resposta
      } catch (e) {
        if (e.status === 409) { view = await api('view').catch(() => view); status.textContent = t.changed; }
        else status.textContent = e.message;
        for (const b of decide.querySelectorAll('button')) b.disabled = false;
      }
    }
    decide.append(main, askBox, status, nav);
  } else decide.append(nav);

  viewer.replaceChildren(el('div', { className: 'ca-view' },
    el('div', { className: 'ca-view-head' }, iconButton('back', t.back, () => viewer.close()),
      el('h2', { id: 'viewer-title', textContent: post ? t.publication : item.title }),
      el('span', { className: 'ca-meta', textContent: list.length > 1 ? `${index + 1}/${list.length}` : '' })),
    el('div', { className: `ca-view-body${stage ? '' : ' no-media'}` }, [account, stage, text].filter(Boolean)), decide));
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
