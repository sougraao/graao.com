// Pergunte ao Graao (/api/ask/...): a conversa da agência com a IA sobre as subcontas.
// Extraído do server.mjs sem mudar comportamento (plano de melhoria P2.1). Recebe do servidor o que vive no
// fechamento de makeServer (deps) e, a cada requisição, o contexto da rota (ctx).
import { requireCapability } from '../authorization.mjs';
import { agencyOverview } from '../agency-model.mjs';
import { mentionDirectory, recordLabelOf } from '../mentions.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

export function createAskRoutes(deps) {
  const { accessContext, verifiedUser, handleAsk, listWorkspaces, ensureAccounts, agencyWorkspaceViews, publicAgency, abacate,
    handlesReady, requireWorkspaceAccess, ensureFlows, runCommand, store } = deps;
  return async function askRoutes({ req, res, p, method, url, json }) {
    if (p.startsWith('/api/ask/')) {
      const { agency: loaded, who } = await accessContext(req, await verifiedUser(req, res));
      requireCapability(who, 'agency', 'Seu usuário não pode acessar o Pergunte ao Graao.');
      return await handleAsk({
        req, res, url, method, who, json,
        loadContext: async () => {
          const workspaces = await listWorkspaces(who.agencyId);
          ensureAccounts(loaded, workspaces);
          // Identificadores preenchidos antes de citar (spec 5.0): agência antiga ganha os que faltam.
          const agency = handlesReady ? await handlesReady(who.agencyId, loaded, workspaces) : loaded;
          const states = await agencyWorkspaceViews(agency, who, workspaces);
          // As ferramentas (spec 4.1 e 4.2): permissão da tela, como quem perguntou, pelo mesmo runCommand das telas.
          const tools = runCommand ? {
            agency, who, workspaces,
            loadState: async id => { await ensureFlows?.(who.agencyId || 'agency', id); return store.load(id); },
            access: id => requireWorkspaceAccess(agency, who, id, { modules: ['production'] }),
            runCommand: ({ who: actor, id, command }) => runCommand({ req, res, who: actor, id, command })
          } : null;
          return {
            agency: { ...publicAgency(agency, who), abacatepay: { connected: await abacate.connected(who.agencyId, abacate.AGENCY_SCOPE) } },
            overview: agencyOverview(agency, states),
            directory: mentionDirectory({ agency, who, workspaces, scope: 'agency' }),
            // Lido na hora, sem cache: a resposta cita a demanda que a ferramenta acabou de criar.
            // O load do SQLite é síncrono e o do Supabase, assíncrono: Promise.resolve().then cobre os dois.
            recordLabel: async (kind, id, recordId) => recordLabelOf(await Promise.resolve().then(() => store.load(id)).catch(() => null), kind, recordId),
            tools
          };
        }
      });
    }
    return NEXT_ROUTE;
  };
}
