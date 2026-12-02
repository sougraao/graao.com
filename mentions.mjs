// Menções (spec 5.6): o diretório de quem escreve e a conferência do texto antes de salvar.
// O diretório sai só do documento da agência (e, no comentário, do estado da subconta que já está aberto).
import { inTrash } from './agency-model.mjs';
import { effectiveAccess, hasModule } from './authorization.mjs';
import { productionPeople } from './production-access.mjs';
import { mentionScreens, mentionToken, parseMentions, refParts, shortMentions } from './ui/mention-format.js';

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
export function openClients(agency, who, workspaces) {
  return (workspaces || []).filter(w => !inTrash(agency, w.id) && (!who.accounts || who.accounts.includes(w.id)));
}

export function mentionDirectory({ agency, who, workspaces = [], scope, state }) {
  const handleOf = id => id === 'owner' ? agency.profile?.handle || '' : agency.users?.find(u => u.id === id)?.handle || '';
  if (scope === 'agency') {
    const people = [{ id: 'owner', handle: handleOf('owner'), name: agency.profile?.name || personName(agency.profile) || 'Dono da agência', role: 'Agency Owner' },
      ...(agency.users || []).filter(u => u?.id).map(u => ({ id: u.id, handle: u.handle || '', name: personName(u) || u.email || u.id, role: u.role }))];
    const clients = openClients(agency, who, workspaces).map(w => ({
      id: w.id, handle: agency.accounts?.[w.id]?.handle || '', name: agency.accounts?.[w.id]?.name || w.name || w.id, screens: screensIn(agency, who, w.id)
    }));
    return { scope, people, clients, screens: mentionScreens.map(screenView) };
  }
  const allowed = new Set(screensIn(agency, who, scope));
  const people = productionPeople(agency, scope).map(p => ({ id: p.id, handle: handleOf(p.id), name: p.name, role: p.role }));
  return {
    scope, people, clients: [],
    screens: accountScreens.filter(s => allowed.has(s.key)).map(screenView),
    demands: (state?.demands || []).map(d => ({ id: d.id, code: d.code, title: d.title }))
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
