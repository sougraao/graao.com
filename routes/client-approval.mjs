// Aprovação pelo cliente por link (Fase 2a, docs/superpowers/specs/2026-12-16-aprovacao-cliente-design.md, seção 6).
// Equipe: POST /api/production/approval?workspace=<id> (listar, gerar, marcar enviado, enviar pelo WhatsApp, desativar).
// Cliente: GET /aprovar/<subconta>/<link> (página) e POST /api/client-approval?workspace=<id> (ver e decidir), sem login.
// Os links moram na linha secreta `social-<subconta>`; a página recebe só o que clientView monta.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { approvalSettingsOf, clientView, createApprovalLink, findApprovalLink, openedApprovalLink, publicLinks, revokeApprovalLink } from '../approval-model.mjs';
import { can } from '../authorization.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

const LINK_ID = /^al_[a-f0-9]{12}$/;
const TOKEN = /^[a-f0-9]{64}$/;

/** Limite por conexão em janelas de 10 minutos. */
function limiter(max) {
  const hits = new Map();
  return key => {
    const at = Date.now(), hit = hits.get(key);
    if (!hit || hit.reset < at) { if (hits.size > 5000) hits.clear(); hits.set(key, { count: 1, reset: at + 600_000 }); return true; }
    return ++hit.count <= max;
  };
}
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim().slice(0, 64);

export function createClientApprovalRoutes(deps) {
  const { error, spaceId, privateSpace, workspaceSegment, root, store, payload, workspaceAccess, socialRow, socialSecrets, change, clientBase, publicAccountPolicy, whatsapp, accountIsActive, AGENCY_ID } = deps;
  const pagePath = new RegExp(`^/aprovar/${workspaceSegment}/(al_[a-f0-9]{12})/?$`);
  const reads = limiter(60), writes = limiter(20);
  const valid = id => spaceId.test(id) || privateSpace.test(id);
  const urlOf = async (req, id, linkId, token) => `${await clientBase(req, id)}/aprovar/${id}/${linkId}#${token}`;
  const linkOf = async (id, linkId) => publicLinks(await socialRow(`social-${id}`)).find(link => link.id === linkId) || (() => { throw error('Link não encontrado ou já desativado.', 404); })();

  async function team({ req, res, id, json }) {
    if (!valid(id)) throw error('Subconta não encontrada.', 404);
    const who = await workspaceAccess(req, res, id, { modules: ['production'] });
    const input = await payload(req);
    if (input.action === 'list') {
      const state = await store.load(id);
      return json({ links: publicLinks(await socialRow(`social-${id}`)), settings: approvalSettingsOf(state), canLink: can(who, 'clientLinks') });
    }
    if (!can(who, 'clientLinks')) throw error('Só o dono e os administradores geram e desativam links para o cliente.', 403);
    if (input.action === 'create') {
      const state = await store.load(id), token = randomBytes(32).toString('hex'), linkId = `al_${randomBytes(6).toString('hex')}`;
      let link;
      await socialSecrets(id, row => { link = createApprovalLink(row, state, { ...input, createdBy: who.userId || 'owner' }, { now: Date.now(), token, id: linkId }); });
      await change(id, { type: 'approval-sent', data: { link } });
      return json({ link, url: await urlOf(req, id, linkId, token) });
    }
    if (input.action === 'sent') {
      await change(id, { type: 'approval-sent', data: { link: await linkOf(id, String(input.linkId || '')) } });
      return json({ ok: true });
    }
    if (input.action === 'revoke') {
      let link;
      await socialSecrets(id, row => { link = revokeApprovalLink(row, String(input.linkId || '')); });
      return json({ link });
    }
    if (input.action === 'send-whatsapp') {
      const link = await linkOf(id, String(input.linkId || ''));
      const address = String(input.url || ''), prefix = `${await clientBase(req, id)}/aprovar/${id}/${link.id}#`;
      if (!address.startsWith(prefix) || !TOKEN.test(address.slice(prefix.length))) throw error('Gere o link de novo para enviar pelo WhatsApp.', 400);
      const phone = String(input.phone || '').trim();
      if (!phone) throw error('Informe o número de WhatsApp do cliente.', 400);
      const state = await store.load(id), brand = state.profile?.name || '';
      const message = String(input.message || '').trim().slice(0, 2000)
        || `Olá! ${brand ? `Os conteúdos de *${brand}* estão` : 'Os conteúdos estão'} prontos para sua aprovação. Aprove ou peça ajustes por este link:\n${address}`;
      const sent = await whatsapp.sendWorkspaceText(state.agencyId || who.agencyId || AGENCY_ID, id, phone, message.includes(address) ? message : `${message}\n${address}`,
        (agencyId, workspace) => accountIsActive(agencyId, workspace, 'conversations')).catch(problem => { throw error(problem.message || 'Erro ao enviar pelo WhatsApp.', problem.status || 502); });
      if (!sent?.sent) {
        if (sent?.reason === 'not-connected') throw error('O WhatsApp desta subconta não está conectado. Conecte em Conversas para enviar.', 400);
        if (sent?.reason === 'invalid-phone') throw error('Número de WhatsApp inválido. Digite com DDD (ex.: 11999999999).', 400);
        throw error('Não foi possível enviar a mensagem por WhatsApp.', 502);
      }
      await change(id, { type: 'approval-sent', data: { link } });
      return json({ ok: true });
    }
    throw error('Ação inválida.', 400);
  }

  async function client({ req, id, json }) {
    if (!valid(id)) throw error('Link de aprovação inválido.', 404);
    const input = await payload(req), write = input.action === 'decide' || input.action === 'theme';
    if (!(write ? writes : reads)(`${ipOf(req)}|${id}`)) throw error('Muitas tentativas. Espere alguns minutos e tente de novo.', 429);
    const linkId = String(input.linkId || ''), token = String(input.token || '');
    if (!LINK_ID.test(linkId) || !TOKEN.test(token)) throw error('Este link de aprovação expirou ou foi desativado.', 404);
    const link = findApprovalLink(await socialRow(`social-${id}`), linkId, token);
    await publicAccountPolicy(id, write);
    if (input.action === 'view') {
      if (input.first === true) await socialSecrets(id, row => openedApprovalLink(row, linkId, new Date().toISOString()));
      return json(clientView(await store.load(id), link));
    }
    if (write) {
      const data = { link, key: String(input.key || ''), decision: input.decision, kind: input.kind, note: input.note, name: input.name, round: input.round };
      await change(id, { type: input.action === 'theme' ? 'client-theme-decide' : 'client-approval-decide', data });
      return json(clientView(await store.load(id), link));
    }
    throw error('Ação inválida para este link.', 400);
  }

  return async function clientApprovalRoutes({ req, res, p, method, id, json, send }) {
    const page = method === 'GET' && p.match(pagePath);
    if (page) {
      await publicAccountPolicy(page[1], false);
      res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data: https:; media-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return send(200, 'text/html; charset=utf-8', readFileSync(resolve(root, 'ui/client-approve.html')));
    }
    if (p === '/api/production/approval' && method === 'POST') return team({ req, res, id, json });
    if (p === '/api/client-approval' && method === 'POST') return client({ req, id, json });
    return NEXT_ROUTE;
  };
}
