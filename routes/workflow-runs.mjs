// Automações → Execuções: o histórico (/api/workflows/runs), as ativas do documento primeiro e depois a tabela.
import { NEXT_ROUTE } from './next-route.mjs';

export function createWorkflowRunsRoutes(deps) {
  const { error, spaceId, privateSpace, workspaceAccess, runLog } = deps;
  return async function workflowRunsRoutes({ req, res, p, method, url, id, json }) {
    if (p === '/api/workflows/runs' && method === 'GET') {
      if (!spaceId.test(id) && !privateSpace.test(id)) throw error('Workspace not found.', 404);
      await workspaceAccess(req, res, id, { modules: ['automation'] });
      const query = Object.fromEntries(['workflowId', 'contactId', 'status', 'before', 'limit'].map(key => [key, url.searchParams.get(key) || '']));
      const page = await runLog.read(id, query);
      // The graph is a heavy copy of the flow at the time of the run; a list row never needs it.
      return json({ ...page, runs: page.runs.map(({ graph, ...run }) => run) });
    }
    return NEXT_ROUTE;
  };
}
