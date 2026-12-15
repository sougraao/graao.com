// A fila do Sotaque, a caixa de saída, o uso do dia, os lembretes, a saúde e a limpeza. Tudo é decidido no banco
// (supabase/migrations/20261215120000_go_sotaque.sql); aqui ficam só os nomes que o worker usa.

/** @param {{ db: { rpc(name: string, args?: object): Promise<any> }, worker: string }} options */
export function makeQueue({ db, worker }) {
  if (!worker) throw new Error('makeQueue: informe o id do worker.');
  const list = async (name, args) => (await db.rpc(name, args)) || [];
  return {
    /** Grava a mensagem recebida e o job juntos. Mesmo id do WhatsApp de novo devolve `duplicate: true`. */
    receive: (waId, phone, payload) => db.rpc('go_sotaque_receive', { p_wa_id: waId, p_phone: phone, p_payload: payload }),
    enqueue: (kind, learnerId, payload = {}, runAfter = null) =>
      db.rpc('go_sotaque_enqueue', { p_kind: kind, p_learner: learnerId, p_payload: payload, p_run_after: runAfter }),
    /** No máximo um job por aluno de cada vez; posse vencida volta para a fila. */
    claim: ({ limit = 5, leaseSeconds = 120 } = {}) =>
      list('go_sotaque_claim', { p_worker: worker, p_limit: limit, p_lease_seconds: leaseSeconds }),
    context: learnerId => db.rpc('go_sotaque_context', { p_learner: learnerId }),
    finish: (jobId, result) => db.rpc('go_sotaque_job_finish', { p_job: jobId, p_worker: worker, p_result: result }),
    /** Devolve o novo estado do job: `queued` até a 3ª tentativa, `failed` depois. */
    fail: (jobId, error, retrySeconds = 30) =>
      db.rpc('go_sotaque_job_fail', { p_job: jobId, p_worker: worker, p_error: String(error).slice(0, 200), p_retry_seconds: retrySeconds }),
    takeOutbox: (limit = 10) => list('go_sotaque_outbox_take', { p_worker: worker, p_limit: limit }),
    /** status: sent, uncertain (nunca repete), failed, ou retry (recusa certa: volta para a fila em 30 s). */
    markOutbox: (id, status, waId = null) => db.rpc('go_sotaque_outbox_mark', { p_id: id, p_status: status, p_wa_id: waId }),
    unknownNotice: phoneHash => db.rpc('go_sotaque_unknown_notice', { p_phone_hash: phoneHash }),
    /** Marca e enfileira os lembretes vencidos. Sem `now`, vale o relógio do banco. */
    dueReminders: (now = null) => list('go_sotaque_due_reminders', { p_now: now }),
    /** Marca e enfileira os jobs memory das conversas paradas há 30 minutos. */
    memoryDue: (now = null) => list('go_sotaque_memory_due', { p_now: now }),
    conversation: conversationId => list('go_sotaque_conversation', { p_conversation: conversationId }),
    beat: data => db.rpc('go_sotaque_health_beat', { p: { ...data, worker } }),
    health: () => db.rpc('go_sotaque_health'),
    purge: () => db.rpc('go_sotaque_purge'),
    monthCost: async () => Number(await db.rpc('go_sotaque_month_cost')),
  };
}
