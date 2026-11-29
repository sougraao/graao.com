// Notificações push da equipe (/api/push/key|subscribe|unsubscribe).
// Extraído do server.mjs sem mudar comportamento (plano de melhoria P2.1). Recebe do servidor o que vive no
// fechamento de makeServer (deps) e, a cada requisição, o contexto da rota (ctx).
import { pushConfigured, pushSubscription } from '../web-push.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

export function createPushRoutes(deps) {
  const { error, spaceId, privateSpace, change, payload, pushEnv, workspaceAccess } = deps;
  return async function pushRoutes({ req, res, p, method, id, json }) {
    if (p === '/api/push/key' && method === 'GET') return json({ key: pushConfigured(pushEnv) ? pushEnv.WEB_PUSH_PUBLIC_KEY : '' });
    if ((p === '/api/push/subscribe' || p === '/api/push/unsubscribe') && method === 'POST') {
      if (!spaceId.test(id) || privateSpace.test(id)) throw error('Subconta não encontrada.', 404);
      const who = await workspaceAccess(req, res, id, { modules: ['conversations'] });
      const body = await payload(req);
      if (p === '/api/push/unsubscribe') return json({ removed: (await change(id, { type: 'push-unsubscribe', data: { endpoint: String(body.endpoint || '') } })).id });
      const sub = pushSubscription(body.subscription);
      if (!sub) throw error('Inscrição de notificação inválida.', 400);
      return json({ id: (await change(id, { type: 'push-subscribe', data: { ...sub, kind: 'team', userId: who.userId || 'local', app: String(body.app || '').slice(0, 80), messages: body.messages !== false } })).id });
    }
    return NEXT_ROUTE;
  };
}
