// Leva a fila `productionOutbox` de cada subconta (production-model.mjs) para a tabela go_production_index (spec 7.2)
// e os fatos do histórico de cada demanda enviada para go_production_events (plano de implementação, Onda A).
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

/** Quanto tempo os eventos ficam na tabela (LGPD e tamanho): 24 meses. */
export const EVENTS_DAYS = 730;
const DAY = 86_400_000;
// Eventos que o modelo marca no histórico (aprovação pelo cliente, Fase 2b). Fora desta lista, o evento vem da troca de etapa.
const MARKED = new Set(['sent_to_client', 'client_approved', 'client_changes', 'theme_approved']);

/**
 * Os eventos de uma demanda, derivados do histórico dela. A chave é fixa por fato, então mandar a demanda de novo (outra
 * mudança, "Refazer índice") não duplica, e o que faltou num envio volta no próximo. Edição sem troca de etapa não é evento.
 * Voltar para uma etapa anterior do fluxo é `returned` (retrabalho); entrar na fase Pronto é `closed`; sair dela, `reopened`.
 * O `at` é o do histórico, sem ajuste: dois fatos no mesmo milissegundo empatam e a leitura desempata pela chave.
 */
export function eventRows(workspaceId, agencyId, demand, flow, { post = null } = {}) {
  const steps = flow?.steps || [], order = new Map(steps.map((step, n) => [step.id, n]));
  const phaseOf = id => steps.find(step => step.id === id)?.phase || '';
  const type = post?.type || flow?.kind || '', rows = [];
  for (const entry of Array.isArray(demand.history) ? demand.history : []) {
    const at = iso(entry?.at);
    if (!at) continue;
    const from = String(entry.from || ''), to = String(entry.to || ''), phaseFrom = phaseOf(from), phaseTo = phaseOf(to);
    const marked = MARKED.has(entry.event) ? entry.event : '';
    let event = marked;
    if (!event) {
      if (!from && to) event = 'created';
      else if (!from || !to || from === to) continue;
      else if (phaseTo === 'done' && phaseFrom !== 'done') event = 'closed';
      else if (phaseFrom === 'done' && phaseTo !== 'done') event = 'reopened';
      else event = order.has(from) && order.has(to) && order.get(to) < order.get(from) ? 'returned' : 'moved';
    }
    rows.push({ key: `${workspaceId}:${demand.id}:${at}:${from}>${to}${marked ? `:${marked}` : ''}`, agency_id: agencyId, workspace_id: workspaceId, demand_id: demand.id,
      person_id: String(entry.by || ''), event, phase_from: phaseFrom, phase_to: phaseTo, step_from: from, step_to: to, type, minutes: 0, at });
  }
  return rows;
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

  // A agência das linhas e dos eventos vem do estado da subconta, que só o servidor grava (como em todo o servidor).
  const contextOf = state => ({ agencyId: state.agencyId || 'agency', flows: new Map((state.productionFlows || []).map(flow => [flow.id, flow])),
    posts: new Map((state.socialPosts || []).map(post => [post.id, post])) });
  async function rowsOf(id, state, demands) {
    const { agencyId, flows, posts } = contextOf(state), agency = await loadOr(agencyId, null), zone = state.profile?.timezone || 'America/Sao_Paulo';
    return demands.map(demand => indexRow(id, agencyId, demand, flows.get(demand.flowId), agency, { zone, post: demand.postId ? posts.get(demand.postId) : null }));
  }
  /**
   * Os eventos das demandas enviadas. A tabela de eventos nunca segura o índice: sem ela (migração não aplicada) ou com
   * falha, o índice segue e os eventos voltam na próxima vez que a demanda mudar, porque nascem do histórico.
   */
  async function sendEvents(id, state, demands) {
    if (typeof store.productionEventsAppend !== 'function' || !demands.length) return;
    const { agencyId, flows, posts } = contextOf(state);
    const rows = demands.flatMap(demand => eventRows(id, agencyId, demand, flows.get(demand.flowId), { post: demand.postId ? posts.get(demand.postId) : null }));
    try { if (rows.length) await store.productionEventsAppend(rows); }
    catch (error) {
      log(error?.code === 'production_events_unavailable' ? `Eventos de produção (${id}): tabela indisponível, ${rows.length} evento(s) esperam a próxima mudança.`
        : `Eventos de produção (${id}): ${error?.message || error}`);
    }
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
    await sendEvents(id, state, present);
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
    await sendEvents(id, state, state.demands || []);
    if (items.length) await settle(id, items);
    return (state.demands || []).length;
  }
  /** Uma vez por dia (e por servidor), na rodada do cron: tira da tabela os eventos com mais de EVENTS_DAYS dias. */
  let sweptOn = '';
  async function sweep(at = Date.now()) {
    const today = new Date(at).toISOString().slice(0, 10);
    if (typeof store.productionEventsPrune !== 'function' || sweptOn === today) return;
    sweptOn = today;
    try { await store.productionEventsPrune(new Date(at - EVENTS_DAYS * DAY).toISOString()); }
    catch (error) { if (error?.code !== 'production_events_unavailable') log(`Eventos de produção (limpeza): ${error?.message || error}`); }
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
  return { workspace: id => once(id, drain), send: id => once(id, send), rebuild: id => once(id, rebuild), sweep };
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
