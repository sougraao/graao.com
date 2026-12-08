// Menções (spec 5.6): o diretório de quem escreve e a conferência do texto antes de salvar.
// O diretório sai só do documento da agência (e, no comentário, do estado da subconta que já está aberto).
import { accountLifecycle, inTrash, userAccess } from './agency-model.mjs';
import { effectiveAccess, hasModule } from './authorization.mjs';
import { productionPeople, productionWorkspaceIds } from './production-access.mjs';
import { mentionScreens, mentionToken, parseMentions, refParts, shortMentions } from './ui/mention-format.js';
import { dueBucket } from './ui/production-data.js';

/** Subcontas com registros conferidas por mensagem do chat. */
export const RECORD_SPACES_LIMIT = 5;
const personName = u => `${u?.first || ''} ${u?.last || ''}`.trim();
const accountScreens = mentionScreens.filter(s => s.scope === 'account');
const screenView = ({ key, handle, name, icon, desc, scope, module }) => ({ key, handle, name, icon, desc, scope, module });
const recordScreen = { demanda: 'production', post: 'marketing/social' };

/** As telas de subconta que `who` abre nesta subconta (chaves do catálogo). */
export function screensIn(agency, who, workspaceId) {
  const access = effectiveAccess(agency, who, workspaceId);
  return accountScreens.filter(s => hasModule(access, s.module)).map(s => s.key);
}

/** Subcontas que `who` abre, fora da lixeira, na ordem de `workspaces`. */
/** Rótulo atual de uma demanda ou de um post no estado da subconta, ou null se não existe mais. */
export function recordLabelOf(state, kind, id) {
  if (kind === 'demanda') { const d = state?.demands?.find(row => row.id === id); return d ? `${d.code} ${d.title}` : null; }
  const post = state?.socialPosts?.find(row => row.id === id);
  return post ? String(post.summary || 'Post').slice(0, 60) : null;
}

export function openClients(agency, who, workspaces) {
  return (workspaces || []).filter(w => !inTrash(agency, w.id) && (!who.accounts || who.accounts.includes(w.id)));
}

/** Chat interno (08/12): a pessoa (`owner` ou o id de um usuário) lê o Chat interno desta subconta? Mesma regra de
 *  `canProduce`, com o módulo team-chat. Serve para quem é citado e para quem recebe o aviso. */
export function canChat(agency, personId, workspaceId) {
  if (!agency || typeof personId !== 'string' || !personId || typeof workspaceId !== 'string' || !workspaceId) return false;
  if (inTrash(agency, workspaceId)) return false;
  const actor = userAccess(agency, personId === 'owner' ? '' : personId);
  return Boolean(actor) && hasModule(effectiveAccess(agency, actor, workspaceId), 'team-chat');
}

/** Quem pode ser citado no Chat interno da subconta, o dono primeiro: só quem lê o chat ali. */
export function chatPeople(agency, workspaceId) {
  const people = canChat(agency, 'owner', workspaceId) ? [ownerPerson(agency)] : [];
  for (const user of agency.users || []) if (user?.id && canChat(agency, user.id, workspaceId)) people.push(personById(agency, user.id));
  return people;
}

/**
 * `chat`: o diretório do Chat interno da subconta (pessoas que leem o chat), não o dos comentários da Produção.
 * Em ambos, as demandas só entram para quem abre a Produção ali.
 */
export function mentionDirectory({ agency, who, workspaces = [], scope, state = null, chat = false }) {
  const handleOf = id => id === 'owner' ? agency.profile?.handle || '' : agency.users?.find(u => u.id === id)?.handle || '';
  if (scope === 'agency') {
    const people = [{ id: 'owner', handle: handleOf('owner'), name: agency.profile?.name || personName(agency.profile) || 'Dono da agência', role: 'Agency Owner' },
      ...(agency.users || []).filter(u => u?.id).map(u => ({ id: u.id, handle: u.handle || '', name: personName(u) || u.email || u.id, role: u.role }))];
    const clients = openClients(agency, who, workspaces).map(w => ({
      id: w.id, handle: agency.accounts?.[w.id]?.handle || '', name: agency.accounts?.[w.id]?.name || w.name || w.id, screens: screensIn(agency, who, w.id)
    }));
    return { scope, people, clients, screens: mentionScreens.filter(s => s.scope === 'account' || who.agency).map(screenView) };
  }
  const allowed = new Set(screensIn(agency, who, scope));
  const people = chat ? chatPeople(agency, scope)
    : productionPeople(agency, scope).map(p => ({ id: p.id, handle: handleOf(p.id), name: p.name, role: p.role }));
  return {
    scope, people, clients: [],
    screens: accountScreens.filter(s => allowed.has(s.key)).map(screenView),
    demands: allowed.has(recordScreen.demanda) ? (state?.demands || []).map(d => ({ id: d.id, code: d.code, title: d.title })) : []
  };
}

/**
 * Converte a forma curta em marca e confere cada marca com o diretório de quem escreve.
 * Marca válida ganha o rótulo atual; inválida vira o rótulo em texto comum.
 * `recordLabel(kind, workspace, id)` devolve o rótulo atual da demanda ou do post, ou null.
 */
export async function checkMentions(text, { directory, recordLabel }) {
  const source = String(text ?? '');
  const comment = directory.scope !== 'agency';
  const people = new Map(directory.people.map(p => [p.id, p]));
  const clients = new Map(directory.clients.map(c => [c.id, c]));
  const named = new Map();
  for (const p of directory.people) if (p.handle) named.set(p.handle, { kind: 'pessoa', id: p.id, label: p.handle });
  for (const c of directory.clients) if (c.handle) named.set(c.handle, { kind: 'cliente', id: c.id, label: c.handle });
  const screens = new Map(directory.screens.map(s => [s.handle, s]));
  const screensOf = ws => comment ? (ws === directory.scope ? directory.screens.map(s => s.key) : []) : clients.get(ws)?.screens || [];

  // 1. Forma curta. No chat, #tela de subconta vale para o único @cliente da mensagem.
  const shorts = shortMentions(source);
  const cited = new Set(parseMentions(source).filter(m => m.kind === 'cliente' && clients.has(m.target)).map(m => m.target));
  for (const s of shorts) if (s.sigil === '@' && named.get(s.word.toLowerCase())?.kind === 'cliente') cited.add(named.get(s.word.toLowerCase()).id);
  const onlyClient = cited.size === 1 ? [...cited][0] : '';
  const shortToken = ({ sigil, word }) => {
    if (sigil === '@') {
      const who = named.get(word.toLowerCase());
      return who ? mentionToken({ kind: who.kind, target: who.id }, who.label) : '';
    }
    if (/^D-\d{4,}$/.test(word)) {
      const demand = comment && directory.demands?.find(d => d.code === word);
      return demand ? mentionToken({ kind: 'demanda', target: `${directory.scope}/${demand.id}` }, `${demand.code} ${demand.title}`) : '';
    }
    const screen = screens.get(word.toLowerCase());
    if (!screen) return '';
    if (screen.scope === 'agency') return comment ? '' : mentionToken({ kind: 'tela', target: screen.key }, screen.name);
    const ws = comment ? directory.scope : onlyClient;
    return ws && screensOf(ws).includes(screen.key) ? mentionToken({ kind: 'tela', target: `${screen.key}@${ws}` }, screen.name) : '';
  };
  let converted = source;
  for (const s of [...shorts].reverse()) {
    const token = shortToken(s);
    if (token) converted = converted.slice(0, s.start) + token + converted.slice(s.end);
  }

  // 2. Cada marca, na ordem do texto (o limite de subcontas conta a partir do começo).
  const spaces = new Set();
  const resolve = async m => {
    const parts = refParts(m.ref);
    if (!parts) return null;
    if (parts.kind === 'pessoa') {
      const p = people.get(parts.id);
      return p && { label: p.handle || p.name, person: p.id };
    }
    if (parts.kind === 'cliente') {
      const c = clients.get(parts.id);
      return c && { label: c.handle || c.name };
    }
    if (parts.kind === 'tela') {
      const screen = mentionScreens.find(s => s.key === parts.key);
      if (!screen) return null;
      if (!parts.workspace) return screen.scope === 'agency' && !comment ? { label: screen.name } : null;
      return screen.scope === 'account' && screensOf(parts.workspace).includes(screen.key) ? { label: screen.name } : null;
    }
    if (!screensOf(parts.workspace).includes(recordScreen[parts.kind])) return null;
    if (!comment && !spaces.has(parts.workspace) && spaces.size >= RECORD_SPACES_LIMIT) return null;
    spaces.add(parts.workspace);
    const label = await recordLabel(parts.kind, parts.workspace, parts.id);
    return label ? { label } : null;
  };
  const marks = parseMentions(converted);
  const found = [];
  for (const m of marks) found.push(await resolve(m));
  let out = converted;
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i], ok = found[i];
    out = out.slice(0, m.start) + (ok ? mentionToken({ kind: m.kind, target: m.target }, ok.label) : m.label) + out.slice(m.end);
  }
  const refs = [...new Set(marks.filter((_, i) => found[i]).map(m => m.ref))];
  const mentioned = [...new Set(found.filter(f => f?.person).map(f => f.person))];
  return { text: out, refs, people: mentioned };
}

/** Menções por pedido de cartões (spec 5.4). */
export const CARDS_LIMIT = 30;
const COUNT_MOST = 999;
const ownerPerson = agency => ({ id: 'owner', handle: agency.profile?.handle || '', name: agency.profile?.name || personName(agency.profile) || 'Dono da agência', role: 'Agency Owner' });
const personById = (agency, id) => id === 'owner' ? ownerPerson(agency)
  : (u => u && { id: u.id, handle: u.handle || '', name: personName(u) || u.email || u.id, role: u.role })(agency.users?.find(user => user.id === id));
const countOf = page => page.next ? `${COUNT_MOST}+` : page.rows.length;

/**
 * Rótulo atual e, com `detail`, o cartão de cada menção, ou null quando quem pede não acessa (spec 5.3 e 5.4).
 * `refs` é [{ ref, label }], com o rótulo da marca pedida. Só o cartão de post com `detail` abre o estado da subconta.
 */
export async function mentionCards({ refs, detail = false, agency, who, workspaces = [], store, zone = 'America/Sao_Paulo', now = Date.now() }) {
  const clients = new Map(openClients(agency, who, workspaces).map(w => [w.id, w]));
  const clientName = id => agency.accounts?.[id]?.name || clients.get(id)?.name || id;
  const active = workspaces.filter(w => accountLifecycle(agency, w.id).status === 'Active');
  const production = productionWorkspaceIds(agency, who, active);
  const modules = new Map();
  const canUse = (ws, module) => {
    if (!clients.has(ws)) return false;
    if (!modules.has(ws)) modules.set(ws, effectiveAccess(agency, who, ws));
    return hasModule(modules.get(ws), module);
  };
  const parsed = refs.map(({ ref, label }) => ({ ref, label, parts: refParts(ref) }));
  const demandKeys = parsed.filter(r => r.parts?.kind === 'demanda' && production.open.has(r.parts.workspace)).map(r => `${r.parts.workspace}:${r.parts.id}`);
  const rows = new Map((demandKeys.length ? await store.productionRows(who.agencyId, demandKeys) : []).map(row => [row.key, row]));
  const states = new Map();
  const stateOf = async ws => {
    if (!states.has(ws)) states.set(ws, Promise.resolve(store.load(ws)));
    return states.get(ws);
  };
  const openRows = async query => {
    const page = await store.productionList({ agencyId: who.agencyId, open: true, limit: COUNT_MOST, ...query });
    return { ...page, rows: page.rows.filter(row => production.open.has(row.workspace_id)) };
  };

  const resolve = async ({ label, parts }) => {
    if (!parts) return null;
    if (parts.kind === 'pessoa') {
      const person = personById(agency, parts.id);
      if (!person) return null;
      const out = { label: person.handle || person.name };
      if (detail) {
        out.card = { kind: 'pessoa', name: person.name, handle: person.handle, role: person.role,
          turn: countOf(await openRows({ workspaceIds: production.ids, personId: person.id })) };
        if (who.settings) out.card.teamUrl = '/app#agency/settings/users';
      }
      return out;
    }
    if (parts.kind === 'cliente') {
      if (!clients.has(parts.id)) return null;
      const meta = agency.accounts?.[parts.id] || {};
      const out = { label: meta.handle || clientName(parts.id) };
      if (detail) {
        out.card = { kind: 'cliente', name: clientName(parts.id), handle: meta.handle || '', status: accountLifecycle(agency, parts.id).status,
          plan: agency.plans?.find(p => p.id === meta.plan)?.name || '', url: `/app?workspace=${parts.id}#dashboard` };
        if (production.open.has(parts.id)) {
          const page = await openRows({ workspaceIds: [parts.id] });
          Object.assign(out.card, { open: countOf(page), late: page.rows.filter(row => dueBucket(row.step_due || row.due, now, zone) === 'late').length });
        }
      }
      return out;
    }
    if (parts.kind === 'tela') {
      const screen = mentionScreens.find(s => s.key === parts.key);
      if (!screen) return null;
      const allowed = parts.workspace ? screen.scope === 'account' && canUse(parts.workspace, screen.module) : screen.scope === 'agency' && Boolean(who.agency);
      if (!allowed) return null;
      const out = { label: screen.name };
      if (detail) out.card = { kind: 'tela', name: screen.name, desc: screen.desc, icon: screen.icon,
        ...(parts.workspace && { client: clientName(parts.workspace) }),
        url: parts.workspace ? `/app?workspace=${parts.workspace}#${screen.route}` : `/app#${screen.route}` };
      return out;
    }
    if (parts.kind === 'demanda') {
      if (!production.open.has(parts.workspace)) return null;
      const row = rows.get(`${parts.workspace}:${parts.id}`);
      if (!row) return { label: label || 'Demanda excluída', deleted: true };
      const out = { label: `${row.code} ${row.title}` };
      if (detail) out.card = { kind: 'demanda', code: row.code, title: row.title, client: clientName(parts.workspace), step: row.step_name, phase: row.phase,
        person: row.person_id ? personById(agency, row.person_id)?.name || '' : '', due: row.step_due || row.due,
        url: `/app?workspace=${parts.workspace}#production/${parts.id}` };
      return out;
    }
    if (!canUse(parts.workspace, 'marketing')) return null;
    if (!detail) return { label: label || 'Post' };
    const state = await stateOf(parts.workspace);
    const post = state?.socialPosts?.find(item => item.id === parts.id);
    if (!post) return { label: label || 'Post', deleted: true };
    const networks = [...new Set((state.socialAccounts || []).filter(a => post.accountIds?.includes(a.id)).map(a => a.provider))];
    return { label: label || String(post.summary || 'Post').slice(0, 60), card: { kind: 'post', text: String(post.summary || '').slice(0, 160), status: post.status || '',
      date: post.scheduleDate || '', networks, client: clientName(parts.workspace), url: `/app?workspace=${parts.workspace}#marketing/social/${parts.id}` } };
  };
  const out = {};
  for (const item of parsed) out[item.ref] = await resolve(item);
  return out;
}
