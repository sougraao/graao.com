// Cobrança pelo Asaas: o webhook (/api/asaas/webhook/...), a conta da agência com as assinaturas das subcontas
// (/api/asaas/agency/...), a conta da subconta (/api/asaas/workspace/...) e a recarga da carteira de créditos
// (/api/wallet/topup). Extraído do server.mjs sem mudar comportamento (plano de melhoria P2.1). Recebe do servidor o que
// vive no fechamento de makeServer (deps) e, a cada requisição, o contexto da rota (ctx).
import { replaceBilling } from '../agency-model.mjs';
import { hasModule, requireCapability, workspaceView } from '../authorization.mjs';
import { addTopup, disputeTopup, paidTopup, reverseTopup, walletLimits } from '../wallet-model.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

export function createAsaasRoutes(deps) {
  const { store, ready, error, asaas, access, payload, publicBase, listWorkspaces, loadAgency, changeAgency, agencyPayload, recordAudit, requireFiscal, stamp, documentMail, mailSent, flushLater, grantOffer, grantEventTicket, grantLiveSuperchat, community, onPlatformEvent, requirePlanNow = async () => {} } = deps;
  return async function asaasRoutes({ req, res, p, method, url, json }) {
    if (p.startsWith('/api/asaas/webhook/') && method === 'POST') {
      await ready;
      return await asaas.handleWebhook({ req, url, json, listWorkspaces, changeAgency, onPlatformEvent,
        onSubscription: async (agencyId, { accountId, effect, notify, name, plan, subscriptionId }) => {
          const twice = effect === 'duplicate';
          if (!notify && !twice) return;
          const agency = await loadAgency(agencyId);
          const to = new Set([agency.profile.email, ...agency.users.filter(user => ['Agency Owner', 'Agency Admin'].includes(user.role)).map(user => user.email)].filter(Boolean).map(email => email.toLowerCase()));
          const payUrl = agency.accounts[accountId]?.billing?.payUrl || '', { enabled, days: limit } = agency.saas.autoSuspend, days = enabled ? limit : 0;
          const text = twice ? `A subconta ${name} pagou o plano ${plan} em uma assinatura que já tinha sido trocada por outra, que continua ativa.\n\nAs duas seguem cobrando. No painel do Asaas, cancele a assinatura ${subscriptionId} e devolva o pagamento, se for o caso.` : `O pagamento do plano ${plan} da subconta ${name} não entrou.\n\n${payUrl ? `O cliente pode pagar com outro cartão por esta fatura: ${payUrl}\n\n` : ''}${days ? `Se continuar em aberto por ${days} ${days === 1 ? 'dia' : 'dias'}, a assinatura é cancelada e a subconta é suspensa. ` : ''}Acompanhe em Configurador SaaS → Subcontas SaaS.`;
          for (const email of to) {
            const outcome = await documentMail.email(email, { subject: `${twice ? 'Pagamento em dobro' : 'Pagamento recusado'}: ${name}`, text }, twice ? `plan-twice-${subscriptionId || accountId}-${email}` : `plan-failed-${subscriptionId || accountId}-${notify}-${email}`, { fromName: agency.company.name });
            if (!mailSent(outcome)) console.warn(`Aviso de plano recusado (${accountId}): ${outcome}`);
          }
        },
        onWalletReversal: async (agencyId, { workspace, checkoutId, event, status }) => {
          const owned = (await listWorkspaces(agencyId)).map(w => w.id);
          for (const candidate of workspace ? owned.filter(item => item === workspace) : owned) {
            if (await store.change(candidate, s => event === 'checkout.refunded' ? reverseTopup(s, { checkoutId }) : disputeTopup(s, { checkoutId, opened: status === 'UNDER_DISPUTE' }))) return true;
          }
          return false;
        },
        onWalletTopup: async (agencyId, { workspace, checkoutId, method, paidCents, feeCents, devMode }) => {
          const owned = (await listWorkspaces(agencyId)).map(w => w.id);
          for (const candidate of workspace ? [workspace].filter(item => owned.includes(item)) : owned) {
            const credited = await store.change(candidate, s => paidTopup(s, { checkoutId, method, paidCents, feeCents, devMode }));
            if (credited) { flushLater(candidate); return credited; }
          }
          return false;
        },
        onInvoicePaid: async (workspace, invoice) => {
          if (invoice.offerId && !invoice.offerGrantedAt) await grantOffer(workspace, invoice.offerId, invoice.contactId, invoice.id);
          if (invoice.eventTicket && !invoice.ticketGrantedAt) await grantEventTicket(workspace, invoice);
          if (invoice.liveSuperchat && grantLiveSuperchat) await grantLiveSuperchat(workspace, invoice);
          if (invoice.communityPlan) await community.grantPlan(workspace, await store.load(workspace), invoice.communityPlan, invoice.id);
          flushLater(workspace);
        } });
    }
    if (p.startsWith('/api/asaas/agency/')) {
      const who = await access(req, res);
      requireCapability(who, 'settings', 'Seu usuário não pode gerenciar a cobrança da agência.');
      const op = p.slice('/api/asaas/agency/'.length).replace(/\/+$/, ''), origin = publicBase(req), scope = asaas.AGENCY_SCOPE;
      if (op === 'status' && method === 'GET') return json(await asaas.status(who.agencyId, scope, origin));
      if (method !== 'POST') throw error('Method not allowed.', 405);
      const body = await payload(req);
      if (op === 'connect') {
        await requireFiscal((await loadAgency(who.agencyId)).fiscal, who.agencyId, scope);
        const view = await asaas.connect(who.agencyId, scope, body.apiKey, origin);
        await recordAudit(who, 'Asaas conectado', view.storeName || 'Agência');
        return json(view);
      }
      if (op === 'refresh-webhook') {
        const view = await asaas.refreshWebhook(who.agencyId, scope, origin);
        await recordAudit(who, 'Avisos do Asaas atualizados', view.storeName || 'Agência');
        return json(view);
      }
      if (op === 'disconnect') {
        const view = await asaas.disconnect(who.agencyId, scope, origin);
        await recordAudit(who, 'Asaas desconectado', 'Agência');
        return json(view);
      }
      if (op === 'subscribe' || op === 'cancel') {
        const workspace = String(body.workspace || '');
        if (!(await listWorkspaces(who.agencyId)).some(w => w.id === workspace)) throw error('Subconta não encontrada.', 404);
        const agency = await loadAgency(who.agencyId);
        const meta = agency.accounts[workspace] || {};
        if (op === 'subscribe') {
          // Cobrar a subconta por assinatura é o modo SaaS: só no plano que o libera. Cancelar segue sempre.
          await requirePlanNow(who.agencyId, 'saas');
          const running = billing => billing?.provider === 'asaas' && ['Active', 'Trial', 'PastDue'].includes(billing.status), refuse = () => error('Esta subconta já tem uma assinatura ativa. Cancele antes de gerar outra.', 409);
          if (running(meta.billing)) throw refuse();
          const billing = await asaas.subscribe(who.agencyId, workspace, agency.plans.find(plan => plan.id === meta.plan), origin);
          // The customer may have paid the earlier link while this one was being made.
          if (!await changeAgency(who.agencyId, current => !running(current.accounts[workspace]?.billing) && Boolean(replaceBilling(current, workspace, billing)))) throw refuse();
          await recordAudit(who, 'Assinatura Asaas gerada', meta.name || workspace, billing.planName);
          return json(await agencyPayload(req, res, { result: billing }));
        }
        await asaas.cancelSubscription(who.agencyId, meta.billing);
        await changeAgency(who.agencyId, current => {
          const billing = current.accounts[workspace]?.billing;
          if (billing) Object.assign(billing, { status: 'Cancelled', cancelledAt: stamp(), updatedAt: stamp() });
        });
        await recordAudit(who, 'Assinatura Asaas cancelada', meta.name || workspace);
        return json(await agencyPayload(req, res));
      }
      throw error('Not found.', 404);
    }
    return NEXT_ROUTE;
  };
}

export function createAsaasWorkspaceRoutes(deps) {
  const { store, error, asaas, spaceId, workspaceAccess, payload, publicBase, requireFiscal } = deps;
  return async function asaasWorkspaceRoutes({ req, res, p, method, id, json }) {
    if (p.startsWith('/api/asaas/workspace/')) {
      if (!spaceId.test(id)) throw error('Subconta não encontrada.', 404);
      const op = p.slice('/api/asaas/workspace/'.length).replace(/\/+$/, ''), origin = publicBase(req);
      const who = await workspaceAccess(req, res, id, { modules: ['connect', 'disconnect', 'refresh-webhook'].includes(op) ? ['settings', 'payments'] : ['payments'] });
      if (op === 'status' && method === 'GET') {
        const view = await asaas.status(who.agencyId, id, origin);
        return json(hasModule(who, 'settings') ? view : { ...view, webhookSecret: undefined });
      }
      if (method !== 'POST') throw error('Method not allowed.', 405);
      const body = await payload(req);
      if (op === 'connect') {
        await requireFiscal((await store.load(id)).fiscal, who.agencyId, id);
        return json(await asaas.connect(who.agencyId, id, body.apiKey, origin));
      }
      if (op === 'disconnect') return json(await asaas.disconnect(who.agencyId, id, origin));
      if (op === 'refresh-webhook') return json(await asaas.refreshWebhook(who.agencyId, id, origin));
      if (op === 'charge') {
        const payment = await asaas.chargeInvoice(who.agencyId, id, String(body.invoiceId || ''), origin);
        return json({ payment, ...workspaceView(who, await store.load(id)) });
      }
      throw error('Not found.', 404);
    }
    return NEXT_ROUTE;
  };
}

export function createWalletRoutes(deps) {
  const { store, error, asaas, spaceId, workspaceAccess, payload, publicBase, flushLater } = deps;
  return async function walletRoutes({ req, res, p, method, id, json }) {
    // Reselling: the client recharges its wallet by Pix or card, paid to the agency's Asaas account.
    if (p === '/api/wallet/topup' && method === 'POST') {
      if (!spaceId.test(id)) throw error('Subconta não encontrada.',404);
      const who = await workspaceAccess(req, res, id, { modules: ['settings'] });
      const body = await payload(req);
      const state = await store.load(id);
      if (!Object.keys(state.wallet?.pricing || {}).length) throw error('Esta subconta não tem carteira de créditos ativa.', 409);
      const amount = Math.round(Number(body.amount) * 100) / 100;
      if (!(amount >= walletLimits.minTopup && amount <= walletLimits.maxTopup)) throw error(`A recarga vai de R$ ${walletLimits.minTopup} a R$ ${walletLimits.maxTopup.toLocaleString('pt-BR')}.`, 400);
      if (!(await asaas.connected(who.agencyId, asaas.AGENCY_SCOPE))) throw error('A recarga por Pix ainda não foi ativada pela agência. Fale com ela para lançar os créditos.', 409);
      const back = `${publicBase(req)}/app?workspace=${encodeURIComponent(id)}#settings/wallet`;
      const payment = await asaas.createCheckout(who.agencyId, asaas.AGENCY_SCOPE, { name: 'Recarga de créditos', amount, returnUrl: back, completionUrl: back, metadata: { walletTopup: id } });
      await store.change(id, s => { addTopup(s, payment); });
      flushLater(id);
      return json({ url: payment.url, checkoutId: payment.checkoutId, amount: payment.amount });
    }
    return NEXT_ROUTE;
  };
}
