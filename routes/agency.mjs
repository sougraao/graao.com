// Agência: o painel da agência (/api/agency), os logs de auditoria da agência e da subconta (/api/agency/audit e
// /api/audit) e as operações da agência (/api/agency/<op>).
// Extraído do server.mjs sem mudar comportamento (plano de melhoria P2.1). Recebe do servidor o que vive no fechamento
// de makeServer (deps) e, a cada requisição, o contexto da rota (ctx).
import { accountLogo, logoVersion } from '../agency-model.mjs';
import { hasModule, requireCapability } from '../authorization.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

export function createAgencyRoutes(deps) {
  const { error, spaceId, privateSpace, access, accessContext, verifiedUser, requireWorkspaceAccess, visibleWorkspaces, agencyPayload, agencyRequest, auditLog, payload, store } = deps;
  return async function agencyRoutes({ req, res, p, method, url, id, json }) {
    if (p==='/api/agency' && method!=='POST') {
      return json(await agencyPayload(req,res));
    }
    // Logo de uma subconta (marca padrão ou logo do perfil), para o seletor de subcontas. ?v= é a versão que o painel
    // recebe em overview.accounts[].logo; o endereço muda quando o logo muda, então a resposta pode ficar em cache.
    // As versões dos logos das subcontas que o usuário vê, para o seletor de dentro da subconta (Trocar de workspace).
    if (p==='/api/agency/account-logos' && method==='GET') {
      const who = await access(req,res);
      const rows = await visibleWorkspaces(who);
      const logos = {};
      await Promise.all(rows.map(async w => {
        const version = logoVersion(await store.load(w.id));
        if (version) logos[w.id] = version;
      }));
      return json({ logos });
    }
    if (p==='/api/agency/account-logo' && (method==='GET' || method==='HEAD')) {
      const workspace = url.searchParams.get('id') || '';
      if (!spaceId.test(workspace) && !privateSpace.test(workspace)) throw error('Subconta não encontrada.',404);
      const { agency, who: actor } = await accessContext(req,await verifiedUser(req,res));
      await requireWorkspaceAccess(agency, actor, workspace, { hide: true });
      const logo = accountLogo(await store.load(workspace));
      if (/^https:\/\/|^\/asset\/[0-9a-f]{64}\.(png|jpg|webp|gif)$/.test(logo)) {
        res.writeHead(302, { Location: logo, 'Cache-Control': 'private, max-age=300' });
        return res.end();
      }
      const image = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+=*)$/.exec(logo);
      if (!image) throw error('Esta subconta não tem logo.',404);
      const bytes = Buffer.from(image[2], 'base64');
      res.writeHead(200, { 'Content-Type': image[1], 'Content-Length': bytes.length, 'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
      return res.end(method === 'HEAD' ? undefined : bytes);
    }
    // Configurações da agência → Logs de auditoria: newest first (?q=, ?before=<cursor>, ?limit=).
    if (p==='/api/agency/audit' && method==='GET') {
      const who = await access(req,res);
      requireCapability(who, 'agency', 'Seu usuário não pode abrir a visualização da agência.');
      if (!who.settings) throw error('Seu usuário não tem acesso às configurações da agência.',403);
      return json(await auditLog.read(who.agencyId, { q: url.searchParams.get('q') || '', before: url.searchParams.get('before') || '', limit: url.searchParams.get('limit') || '' }));
    }
    // Configurações da subconta → Log de auditoria: só as entradas desta subconta.
    if (p==='/api/audit' && method==='GET') {
      if (privateSpace.test(id)) return json({ entries: [], next: '' });
      if (!spaceId.test(id)) throw error('Workspace not found.',404);
      const { agency, who: actor } = await accessContext(req,await verifiedUser(req,res));
      const who = await requireWorkspaceAccess(agency, actor, id, { support: true });
      if (!who.support && !hasModule(who, 'settings')) throw error('Seu usuário não tem acesso às configurações.',403);
      const account = (await visibleWorkspaces(who)).find(w => w.id === id)?.name || id;
      return json(await auditLog.read(who.agencyId, { targets: [account, id], before: url.searchParams.get('before') || '', limit: url.searchParams.get('limit') || '' }));
    }
    if (p.startsWith('/api/agency/') && method==='POST') {
      const who = await access(req,res);
      requireCapability(who, 'agency', 'Seu usuário não pode abrir a visualização da agência.');
      const op = p.slice('/api/agency/'.length), body = await payload(req);
      const result = await agencyRequest(op, who, body);
      // Opening a sub-account only stamps lastLogin; skip rebuilding the full agency payload (it loads every sub-account).
      if ((op === 'action' && body?.type === 'account-open') || op === 'domain-status') return json({ result });
      return json(await agencyPayload(req,res, { result }));
    }
    return NEXT_ROUTE;
  };
}
