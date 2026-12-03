// Rotas de IA e agentes (módulo ai-agents): consumo e limite mensal de IA, bases de conhecimento e modelos de agente
// (/api/ai/<op>) e o ciclo dos agentes, com teste e construção pela IA medidos no consumo (/api/agents/<op>).
// Extraído do server.mjs sem mudar comportamento (plano de melhoria P2.1). Recebe do servidor o que vive no
// fechamento de makeServer (deps) e, a cada requisição, o contexto da rota (ctx).
import { designAgent, replyAsAgent } from '../agent-ai.mjs';
import { agentBuildRequest, agentPreview, applyAgentDesign, editAgent, recordAgentRun } from '../agent-model.mjs';
import { checkAiBudget, editAgentTemplate, editKnowledgeBase, setAiLimit, usageMeter } from '../ai-model.mjs';
import { requireCapability } from '../authorization.mjs';
import { usageSummary } from '../ui/ai-data.js';
import { dropVectors as removeVectors, retrievalRun, searchKnowledge, withoutIndexKey } from '../knowledge-index.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

function meteredUsage() {
  const meter = usageMeter();
  return {
    onUsage: meter.onUsage,
    record(state, kind, agent, run, error = '') {
      const charged = meter.charge(state, kind, agent, error);
      return recordAgentRun(state, { ...run, ...charged, error });
    }
  };
}

// The key owner comes from the session, never from the request (same rule as the workflows' aiKey).
const sessionKey = who => who.session ? { session: who.session.id, user: who.userId || '', agency: who.agencyId || '' } : null;

export function createAgentRoutes(deps) {
  const {
    store, localAccess, error, spaceId, privateSpace, agentModel, designAgentConfig, generateAgentReply, listWorkspaces, openAI, payload, recordAudit, workspaceAccess, indexLater, questionEmbed
  } = deps;
  const dropVectors = (workspace, baseId) => removeVectors(store.knowledge, workspace, baseId);
  return async function agentRoute({ req, res, p, method, url, id, json }) {
    const aiAction = p.match(/^\/api\/ai\/(kb-create|kb-save|kb-delete|kb-index|template-save|template-delete|limit|usage)$/);
    if (aiAction && (method === 'POST' || aiAction[1] === 'usage')) {
      if (!spaceId.test(id) && !privateSpace.test(id)) throw error('Subconta não encontrada.',404);
      const who = await workspaceAccess(req, res, id, { modules: ['ai-agents'] });
      const operation = aiAction[1];
      if (operation === 'usage') {
        const month = url.searchParams.get('month') || undefined;
        if (month && !/^\d{4}-\d{2}$/.test(month)) throw error('Informe o mês como AAAA-MM.', 400);
        return json({ usage: usageSummary((await store.load(id)).ai, month) });
      }
      const input = await payload(req);
      if (operation === 'limit') {
        requireCapability(who, 'agency', 'Só a agência pode alterar o limite de gastos com IA desta subconta.');
        const usage = await store.change(id, state => setAiLimit(state, input));
        return json({ usage });
      }
      if (operation.startsWith('template-')) {
        const template = await store.change(id, state => editAgentTemplate(state, operation, input));
        return json({ template }, template ? 201 : 200);
      }
      const kbOperation = operation.slice(3);
      // "Indexar de novo" is paid by whoever clicks it, like a save.
      const base = await store.change(id, state => editKnowledgeBase(state, kbOperation, { ...input, indexKey: sessionKey(who) }));
      if (kbOperation === 'delete') await dropVectors(id, base.id);
      else indexLater?.(id);
      if (!privateSpace.test(id) && (kbOperation === 'create' || kbOperation === 'delete')) {
        const account = (await listWorkspaces(who.agencyId)).find(w => w.id === id)?.name || id;
        await recordAudit(who, kbOperation === 'create' ? 'Base de conhecimento criada' : 'Base de conhecimento excluída', account, base?.name || '');
      }
      return json({ base: kbOperation === 'delete' ? null : withoutIndexKey(base) }, kbOperation === 'create' ? 201 : 200);
    }
    const agentAction = p.match(/^\/api\/agents\/(create|save|publish|unpublish|move|delete|memory|test|build)$/);
    if (agentAction && method==='POST') {
      if (!spaceId.test(id) && !privateSpace.test(id)) throw error('Subconta não encontrada.',404);
      const who = await workspaceAccess(req, res, id, { modules: ['ai-agents'] });
      const operation = agentAction[1];
      const input = await payload(req);
      if (operation === 'test') {
        const current = await store.load(id);
        const { knowledge, ...preview } = agentPreview(current, input);
        checkAiBudget(current);
        const meter = meteredUsage();
        const connection = localAccess && generateAgentReply !== replyAsAgent ? { onUsage: meter.onUsage } : { ...await openAI.requireConnection(who.session), onUsage: meter.onUsage };
        // The question is embedded with the tester's key, on the same meter as the reply.
        const found = await searchKnowledge({ knowledge: store.knowledge, workspace: id, state: current, ...knowledge, embed: questionEmbed?.(connection) });
        preview.retrieved = found.retrieved;
        const message = preview.messages.at(-1).content;
        const runInput = { agent: input.id, version: input.version, input: message, kind: 'test', ...retrievalRun(found) };
        let reply;
        try {
          reply = await generateAgentReply({ ...preview, model: preview.model || agentModel }, connection);
        } catch (problem) {
          await store.change(id, state => meter.record(state, 'agent-test', input.id, runInput, problem.message));
          throw problem;
        }
        const run = await store.change(id, state => meter.record(state, 'agent-test', input.id, { ...runInput, output: reply }));
        return json({ reply, run });
      }
      if (operation === 'build') {
        const current = await store.load(id);
        const build = agentBuildRequest(current, input);
        checkAiBudget(current);
        const meter = meteredUsage();
        const connection = localAccess && designAgentConfig !== designAgent ? { onUsage: meter.onUsage } : { ...await openAI.requireConnection(who.session), onUsage: meter.onUsage };
        const runInput = { agent: input.id, version: 'draft', input: build.request, kind: 'build' };
        let design;
        try {
          design = await designAgentConfig(build, connection);
        } catch (problem) {
          await store.change(id, state => meter.record(state, 'agent-build', input.id, runInput, problem.message));
          throw problem;
        }
        const agent = await store.change(id, state => {
          meter.record(state, 'agent-build', input.id, { ...runInput, output: design.summary });
          return applyAgentDesign(state, input, design.draft);
        });
        return json({ agent, summary: design.summary });
      }
      const agent = await store.change(id, state => editAgent(state, operation, { ...input, model: agentModel, aiKey: sessionKey(who) }));
      // The pasted sources of the published version are the base `agent:<id>`.
      if (operation === 'publish' && agent.published?.index?.status === 'pending') indexLater?.(id);
      else if (operation === 'publish' ? !agent.published?.index : operation === 'unpublish' || operation === 'delete') await dropVectors(id, `agent:${input.id}`);
      if (!privateSpace.test(id) && operation !== 'save') {
        const labels = { create: 'Agente criado', publish: 'Agente publicado', unpublish: 'Agente despublicado', delete: 'Agente excluído' };
        const account = (await listWorkspaces(who.agencyId)).find(w => w.id === id)?.name || id;
        await recordAudit(who, labels[operation], account, agent?.name || '');
      }
      return json({ agent }, operation === 'create' ? 201 : 200);
    }
    return NEXT_ROUTE;
  };
}
