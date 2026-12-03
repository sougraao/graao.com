// Pergunte ao Graao (/api/ask/...): a conversa da agência com a IA sobre as subcontas.
// Pergunte ao <subconta> (/api/account-ask/...?workspace=<id>): a conversa com a IA dentro de uma subconta, só com os
// dados dela e dos módulos de quem pergunta. Só entra quem o dono da agência liberou (askAi) e o próprio dono.
// Extraído do server.mjs sem mudar comportamento (plano de melhoria P2.1). Recebe do servidor o que vive no
// fechamento de makeServer (deps) e, a cada requisição, o contexto da rota (ctx).
import { accountAssistant, askTitle } from '../account-ask.mjs';
import { checkAiBudget, recordAiUsage } from '../ai-model.mjs';
import { requireCapability, workspaceView } from '../authorization.mjs';
import { agencyOverview } from '../agency-model.mjs';
import { mentionDirectory, recordLabelOf } from '../mentions.mjs';
import { personOf } from '../production-access.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

// Conversas guardadas por pessoa numa subconta (a linha da subconta junta as de todos).
const ACCOUNT_CONVERSATIONS = 100;

export function createAskRoutes(deps) {
  const { accessContext, verifiedUser, handleAsk, listWorkspaces, ensureAccounts, agencyWorkspaceViews, publicAgency, abacate,
    handlesReady, requireWorkspaceAccess, ensureFlows, runCommand, store, error, spaceId, privateSpace, ownerKeySession } = deps;
  return async function askRoutes({ req, res, p, method, url, id, json }) {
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
    if (p.startsWith('/api/account-ask/')) {
      if (!spaceId.test(id) && !privateSpace.test(id)) throw error('Workspace not found.', 404);
      const { agency, who: actor } = await accessContext(req, await verifiedUser(req, res));
      const who = await requireWorkspaceAccess(agency, actor, id);
      requireCapability(who, 'ask', 'Seu usuário não tem acesso ao Chat com IA desta subconta. Peça ao dono da agência para liberar.');
      const name = (await store.load(id)).profile?.name || 'Subconta';
      return await handleAsk({
        req, res, url, method, who, json,
        prefix: '/api/account-ask/',
        scope: { row: `ask-${id}`, person: personOf(who), label: askTitle(name), max: ACCOUNT_CONVERSATIONS },
        assistant: accountAssistant,
        // A chave é a do dono da agência, que libera o chat; o consumo vai para o limite e o medidor de IA da subconta.
        keySession: ownerKeySession(who.agencyId),
        usage: {
          check: async () => { checkAiBudget(await store.load(id)); },
          record: calls => store.change(id, state => {
            for (const call of calls) recordAiUsage(state, { kind: 'ask', model: call.model, usage: call.usage, ms: call.ms, error: call.error || '' });
          })
        },
        loadContext: async () => {
          const act = who.act === true;
          // A Produção de uma subconta antiga ganha os fluxos antes de a IA consultar ou propor uma demanda.
          if (act) await ensureFlows?.(who.agencyId || 'agency', id);
          const state = await store.load(id);
          const { state: view, metrics } = workspaceView(who, state);
          // Ações pelo chat (askAct): leitura com o que a pessoa vê; escrita pelo caminho das telas, como ela.
          const tools = act && runCommand ? {
            who, agency, workspace: id,
            loadView: async () => workspaceView(who, await store.load(id)).state,
            runCommand: command => runCommand({ req, res, who, id, command })
          } : null;
          return { name: state.profile?.name || name, view, metrics, access: who, act, tools };
        }
      });
    }
    return NEXT_ROUTE;
  };
}
