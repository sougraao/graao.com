// Rotas da Produção (spec 6.1, 7.3, 7.4 e 10): a lista de pessoas da subconta, Minhas demandas e Refazer índice.
// Minhas demandas lê só o índice (go_production_index), com o filtro de acesso montado a partir do documento da
// agência, sem abrir os estados das subcontas. Recebe do servidor o que vive no fechamento de makeServer (deps).
import { accountLifecycle, productionPushAdd } from '../agency-model.mjs';
import { requireCapability } from '../authorization.mjs';
import { canProduce, isProductionAdmin, personOf, productionPeople } from '../production-access.mjs';
import { dueBucket } from '../ui/production-data.js';
import { pushSubscription } from '../web-push.mjs';
import { NEXT_ROUTE } from './next-route.mjs';

const PAGE = 200, MOST = 3000;
const buckets = ['late', 'today', 'week', 'later'];
const zoneOf = value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return value; } catch { return 'America/Sao_Paulo'; } };

export function createProductionRoutes(deps) {
  const { error, spaceId, privateSpace, access, payload, loadAgency, changeAgency, workspaceAccess, listWorkspaces, store, ensureFlows, productionFlush, recordAudit, inBackground, uid } = deps;

  /** As subcontas em que a pessoa tem a Produção (spec 7.4): ativas, e para funções de conta só as de `accounts`. */
  async function allowedWorkspaces(who) {
    const agency = await loadAgency(who.agencyId), me = personOf(who);
    const active = (await listWorkspaces(who.agencyId)).filter(w => accountLifecycle(agency, w.id).status === 'Active');
    const names = new Map(active.map(w => [w.id, w.name || '']));
    if (who.agency) return { names, ids: who.production ? null : [], open: new Set(who.production ? active.map(w => w.id) : []) };
    const ids = active.filter(w => (who.accounts || []).includes(w.id) && canProduce(agency, me, w.id)).map(w => w.id);
    return { names, ids, open: new Set(ids) };
  }

  /** Todas as linhas abertas da pessoa (até 3.000), já filtradas pelo acesso. */
  async function rowsOf(who, tab, client) {
    const { names, ids, open } = await allowedWorkspaces(who);
    if (client && !open.has(client)) throw error('Cliente não encontrado.', 404);
    const workspaceIds = client ? [client] : ids, rows = [];
    if (Array.isArray(workspaceIds) && !workspaceIds.length) return { rows, names };
    const query = { agencyId: who.agencyId, workspaceIds, open: true, limit: 999, ...(tab === 'owner' ? { ownerId: personOf(who) } : { personId: personOf(who) }) };
    for (let after = ''; rows.length < MOST;) {
      const page = await store.productionList({ ...query, after }).catch(problem => {
        // Banco sem a migração go_production_index: a fila espera nas subcontas (production-flush.mjs), e a tela diz o que falta.
        if (problem?.code === 'production_unavailable') throw error('Minhas demandas ainda não está disponível: falta criar o índice de produção no banco de dados.', 503);
        throw problem;
      });
      rows.push(...page.rows.filter(row => open.has(row.workspace_id)));
      if (!page.next) break;
      after = page.next;
    }
    return { rows, names };
  }

  return async function productionRoutes({ req, res, p, method, url, id, json }) {
    if (!p.startsWith('/api/production/')) return NEXT_ROUTE;
    if (p === '/api/production/setup' && method === 'GET') {
      if (!spaceId.test(id) && !privateSpace.test(id)) throw error('Subconta não encontrada.', 404);
      const who = await workspaceAccess(req, res, id, { modules: ['production'] });
      await ensureFlows(who.agencyId, id);
      const people = productionPeople(await loadAgency(who.agencyId), id);
      // O dono sem nome no perfil da agência aparece com o nome da sessão (spec 6.1).
      if (people[0]?.id === 'owner' && who.owner && who.name && !(await loadAgency(who.agencyId)).profile?.name) people[0].name = who.name;
      return json({ people, me: personOf(who), admin: isProductionAdmin(who) });
    }
    if (p === '/api/production/mine' && method === 'GET') {
      const who = await access(req, res);
      const tab = url.searchParams.get('tab') === 'owner' ? 'owner' : 'turn', client = url.searchParams.get('client') || '';
      const zone = zoneOf(url.searchParams.get('zone') || 'America/Sao_Paulo'), bucket = buckets.includes(url.searchParams.get('bucket')) ? url.searchParams.get('bucket') : '';
      const { rows, names } = await rowsOf(who, tab, client);
      const now = Date.now(), counts = { late: 0, today: 0, week: 0, all: rows.length };
      const tagged = rows.map(row => ({ ...row, client: names.get(row.workspace_id) || '', bucket: dueBucket(row.step_due || row.due, now, zone) }));
      for (const row of tagged) if (row.bucket in counts) counts[row.bucket]++;
      const shown = bucket ? tagged.filter(row => row.bucket === bucket) : tagged;
      const after = url.searchParams.get('after') || '', start = after ? shown.findIndex(row => `${row.step_due}|${row.key}` === after) + 1 : 0;
      const pageRows = shown.slice(start, start + PAGE), last = pageRows.at(-1);
      return json({ rows: pageRows, next: start + PAGE < shown.length && last ? `${last.step_due}|${last.key}` : '', counts });
    }
    // Avisos de produção neste aparelho (spec 9): uma inscrição por pessoa, para a agência inteira. Basta estar logado.
    if (p === '/api/production/push' && method === 'POST') {
      const who = await access(req, res), body = await payload(req), me = personOf(who);
      const endpoint = String(body.endpoint || '');
      if (body.action === 'status') return json({ on: (await loadAgency(who.agencyId)).productionPush?.some(item => item.endpoint === endpoint && item.personId === me) || false });
      if (body.action === 'unsubscribe') {
        let removed = false;
        await changeAgency(who.agencyId, agency => {
          const before = agency.productionPush?.length || 0;
          agency.productionPush = (agency.productionPush || []).filter(item => !(item.endpoint === endpoint && item.personId === me));
          removed = agency.productionPush.length < before;
        });
        return json({ removed });
      }
      if (body.action !== 'subscribe') throw error('Ação de aviso desconhecida.', 400);
      const sub = pushSubscription(body.subscription);
      if (!sub) throw error('Inscrição de notificação inválida.', 400);
      const row = { id: uid(), personId: me, ...sub, app: String(body.app || '').slice(0, 80), created: new Date().toISOString() };
      await changeAgency(who.agencyId, agency => productionPushAdd(agency, row));
      return json({ id: row.id });
    }
    if (p === '/api/production/rebuild' && method === 'POST') {
      const who = await access(req, res);
      requireCapability(who, 'settings', 'Só o dono e os administradores da agência refazem o índice de produção.');
      await payload(req);
      const workspaces = await listWorkspaces(who.agencyId);
      inBackground('Índice de produção (refazer)', async () => { for (const w of workspaces) await productionFlush.rebuild(w.id); });
      await recordAudit(who, 'Índice de produção refeito', 'Produção', `${workspaces.length} subconta(s)`);
      return json({ started: workspaces.length });
    }
    return NEXT_ROUTE;
  };
}
