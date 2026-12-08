// Menções (spec 5.4 e 5.5): o diretório para as sugestões ao digitar e os cartões das pílulas.
// Os cartões leem o documento da agência e o índice da Produção; só o de post, com detalhe, abre a subconta.
import { CARDS_LIMIT, mentionCards, mentionDirectory } from '../mentions.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

const zoneOf = value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return value; } catch { return 'America/Sao_Paulo'; } };

/** `refs` chegam como `ref|rótulo`, cada item com encodeURIComponent, separados por vírgula. */
export function readRefs(raw) {
  const items = String(raw || '').split(',').filter(Boolean).map(item => {
    let text = item;
    try { text = decodeURIComponent(item); } catch { /* fica como veio */ }
    const cut = text.indexOf('|');
    return cut < 0 ? { ref: text, label: '' } : { ref: text.slice(0, cut), label: text.slice(cut + 1, cut + 81) };
  });
  return [...new Map(items.map(item => [item.ref, item])).values()];
}

export function createMentionRoutes(deps) {
  const { error, spaceId, access, workspaceAccess, loadAgency, listWorkspaces, handlesReady, store } = deps;
  const agencyOf = async who => {
    const workspaces = await listWorkspaces(who.agencyId);
    return { workspaces, agency: await handlesReady(who.agencyId, await loadAgency(who.agencyId), workspaces) };
  };
  return async function mentionRoutes({ req, res, p, method, url, json }) {
    if (!p.startsWith('/api/mentions/')) return NEXT_ROUTE;
    if (method !== 'GET') throw error('Método não permitido.', 405);
    if (p === '/api/mentions/directory') {
      const scope = url.searchParams.get('scope') || 'agency';
      if (scope === 'agency') {
        const who = await access(req, res);
        const { agency, workspaces } = await agencyOf(who);
        return json(mentionDirectory({ agency, who, workspaces, scope }));
      }
      if (!spaceId.test(scope)) throw error('Subconta não encontrada.', 404);
      // `for=chat`: a lista do Chat interno (quem lê o chat da subconta); sem ele, a dos comentários da Produção.
      const chat = url.searchParams.get('for') === 'chat';
      const who = await workspaceAccess(req, res, scope, { modules: [chat ? 'team-chat' : 'production'] });
      const { agency, workspaces } = await agencyOf(who);
      return json(mentionDirectory({ agency, who, workspaces, scope, state: await store.load(scope), chat }));
    }
    if (p === '/api/mentions/cards') {
      const refs = readRefs(url.searchParams.get('refs'));
      if (refs.length > CARDS_LIMIT) throw error(`Peça no máximo ${CARDS_LIMIT} menções por vez.`, 400);
      const who = await access(req, res);
      const { agency, workspaces } = await agencyOf(who);
      const zone = zoneOf(url.searchParams.get('zone') || agency.company?.timezone || 'America/Sao_Paulo');
      return json(await mentionCards({ refs, detail: url.searchParams.get('detail') === '1', agency, who, workspaces, store, zone }));
    }
    return NEXT_ROUTE;
  };
}
