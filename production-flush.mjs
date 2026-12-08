// Leva a fila `productionOutbox` de cada subconta (production-model.mjs) para a tabela go_production_index (spec 7.2).
// A demanda é lida como está na hora do envio: se existe, vira upsert; se sumiu, a linha sai. Só sai da fila o item
// cujo `at` não mudou desde a leitura, então o que chega durante o envio fica para o próximo. Molde: ledger-flush.mjs.
import { canProduce } from './production-access.mjs';
import { stepDeadlines, stepOf } from './ui/production-data.js';

const BATCH = 200;
const iso = value => { const at = Date.parse(value || ''); return Number.isFinite(at) ? new Date(at).toISOString() : null; };

/**
 * A linha do índice de uma demanda. A pessoa da vez sai já resolvida (spec 6.3): sem etapa ou na fase Pronto, ninguém;
 * quem perdeu a Produção na subconta, o dono. Com fluxo ou etapa desconhecidos (estado antigo), a linha sai sem nomes,
 * na fase A fazer e com o prazo final, para nunca quebrar o envio.
 */
export function indexRow(workspaceId, agencyId, demand, flow, agency, { post = null, zone = 'America/Sao_Paulo' } = {}) {
  const step = flow ? stepOf(flow, demand.stepId) : undefined, known = Boolean(step);
  const phase = known ? step.phase : 'todo';
  let person = phase === 'done' ? '' : demand.people?.[demand.stepId] || demand.owner || '';
  if (person && agency && !canProduce(agency, person, workspaceId)) person = demand.owner || '';
  let stepDue = iso(demand.due);
  if (known && stepDue) { try { stepDue = stepDeadlines(flow, stepDue, zone)[step.id] || stepDue; } catch { /* prazo final */ } }
  return {
    key: `${workspaceId}:${demand.id}`, agency_id: agencyId, workspace_id: workspaceId, demand_id: demand.id, code: demand.code || '', title: demand.title || '',
    flow_id: demand.flowId || '', flow_name: known ? flow.name || '' : '', kind: flow?.kind || '', step_id: demand.stepId || '', step_name: known ? step.name || '' : '', phase,
    person_id: person, owner_id: demand.owner || '', step_due: stepDue, due: iso(demand.due), post_status: post?.status || '', closed_at: iso(demand.closedAt), updated_at: iso(demand.updated)
  };
}

export function createProductionFlush({ store, log = console.warn }) {
  const running = new Map();
  // Itens da fila que esta instância já mandou para a tabela, ainda na fila do estado: workspace → demandId → at. Depois
  // de cada comando só se envia (send), sem regravar a subconta; quem tira da fila é o drain da rodada do cron, que pula o
  // envio do que já está aqui. Um item com outro `at` (a demanda mudou de novo) não está, e vai de novo.
  const inTable = new Map();
  const wasSent = (id, item) => inTable.get(id)?.get(item.demandId) === item.at;
  const remember = (id, items) => {
    if (inTable.size > 2000) inTable.clear();
    const sent = inTable.get(id) || new Map();
    for (const item of items) sent.set(item.demandId, item.at);
    inTable.set(id, sent);
  };
  const loadOr = async (id, fallback) => { try { return await store.load(id); } catch (error) { if (error?.status === 404) return fallback; throw error; } };

  async function rowsOf(id, state, demands) {
    const agencyId = state.agencyId || 'agency', agency = await loadOr(agencyId, null), zone = state.profile?.timezone || 'America/Sao_Paulo';
    const flows = new Map((state.productionFlows || []).map(flow => [flow.id, flow])), posts = new Map((state.socialPosts || []).map(post => [post.id, post]));
    return demands.map(demand => indexRow(id, agencyId, demand, flows.get(demand.flowId), agency, { zone, post: demand.postId ? posts.get(demand.postId) : null }));
  }

  /** Tira da fila só os itens que não mudaram desde a leitura. */
  const settle = async (id, items) => {
    const seen = new Map(items.map(item => [item.demandId, item.at]));
    await store.change(id, current => { current.productionOutbox = (current.productionOutbox || []).filter(item => seen.get(item.demandId) !== item.at); });
    const sent = inTable.get(id);
    for (const item of items) if (sent?.get(item.demandId) === item.at) sent.delete(item.demandId);
    if (sent && !sent.size) inTable.delete(id);
  };
  /** Manda os itens para a tabela (upsert do que existe, remoção do que saiu). Devolve false com a tabela fora do ar. */
  async function upload(id, state, items) {
    const byId = new Map((state.demands || []).map(demand => [demand.id, demand]));
    const present = items.map(item => byId.get(item.demandId)).filter(Boolean);
    const gone = items.filter(item => !byId.has(item.demandId)).map(item => `${id}:${item.demandId}`);
    try {
      if (present.length) await store.productionUpsert(await rowsOf(id, state, present));
      if (gone.length) await store.productionRemove(gone);
    } catch (error) { unavailable(id, state, error); return false; }
    remember(id, items);
    return true;
  }
  const unavailable = (id, state, error) => {
    if (error?.code !== 'production_unavailable') throw error;
    log(`Índice de produção (${id}): tabela indisponível, ${state.productionOutbox?.length || 0} demanda(s) aguardando.`);
  };

  async function drain(id) {
    if (typeof store.productionUpsert !== 'function') return 0;
    let sent = 0;
    for (;;) {
      const state = await loadOr(id, null), items = (state?.productionOutbox || []).slice(0, BATCH);
      if (!items.length) return sent;
      const fresh = items.filter(item => !wasSent(id, item));
      if (fresh.length && !await upload(id, state, fresh)) return sent;
      await settle(id, items);
      sent += items.length;
    }
  }
  /**
   * Depois de um comando: manda para a tabela o que ainda não foi, sem gravar a subconta. Regravar o estado inteiro só
   * para esvaziar a fila custava uma gravação a mais a cada clique e disputava a revisão com o clique seguinte.
   */
  async function send(id) {
    if (typeof store.productionUpsert !== 'function') return 0;
    const state = await loadOr(id, null);
    const items = (state?.productionOutbox || []).filter(item => !wasSent(id, item));
    let sent = 0;
    for (let start = 0; start < items.length; start += BATCH) {
      const batch = items.slice(start, start + BATCH);
      if (!await upload(id, state, batch)) return sent;
      sent += batch.length;
    }
    return sent;
  }
  /** Refazer o índice (spec 7.3): a subconta inteira, a partir do estado. O que estava na fila já entra aqui. */
  async function rebuild(id) {
    if (typeof store.productionReplace !== 'function') return 0;
    const state = await loadOr(id, null);
    if (!state) { await store.productionReplace(id, []); return 0; }
    const items = [...(state.productionOutbox || [])];
    try { await store.productionReplace(id, await rowsOf(id, state, state.demands || [])); }
    catch (error) { unavailable(id, state, error); return 0; }
    if (items.length) await settle(id, items);
    return (state.demands || []).length;
  }
  // Um envio por subconta de cada vez; a segunda chamada espera a primeira e olha de novo.
  function once(id, work) {
    const previous = running.get(id) || Promise.resolve();
    const run = previous.catch(() => {}).then(() => work(id));
    running.set(id, run);
    const clean = () => { if (running.get(id) === run) running.delete(id); };
    run.then(clean, clean);
    return run;
  }
  return { workspace: id => once(id, drain), send: id => once(id, send), rebuild: id => once(id, rebuild) };
}

/** A mesma store, chamando `later(id)` sempre que uma gravação deixa demandas na fila do índice (o servidor liga em `send`). */
export function watchProduction(store, later) {
  return Object.setPrototypeOf({ change: async (id, mutate) => {
    let waiting = false;
    const result = await store.change(id, state => { const out = mutate(state); waiting = Boolean(state?.productionOutbox?.length); return out; });
    if (waiting) later(id);
    return result;
  } }, store);
}
