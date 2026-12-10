// Execuções terminadas dos workflows fora do documento da subconta, no molde de tracking-events.mjs. O documento
// guarda só as ativas, os contadores (workflowStats), quem já entrou nos fluxos sem reentrada (workflowEntered) e a fila
// de exclusões e mesclagens de contato que ainda precisam chegar à tabela (runsOutbox).
// Regra principal: nenhuma execução sai do documento antes de estar na tabela. Sem a tabela (store.runs ausente ou
// código 'runs_unavailable'), tudo continua no documento, como antes.
import { RUNS_DAYS, archive, isActive, localRunsPage, matchStatus, runPageOptions } from './ui/workflow-runs-data.js';

const DAY = 86400000;
const isMissing = error => error?.code === 'runs_unavailable';
const newest = (a, b) => String(b.created || '').localeCompare(String(a.created || '')) || (a.id < b.id ? 1 : -1);

export function createRunLog({ store }) {
  let sweptOn = '', missingUntil = 0;
  const later = () => { missingUntil = Date.now() + 5 * 60_000; };

  /** Copies the finished runs and applies the contact operations; only then takes both out of the document, by id. Says whether it did something. */
  async function move(workspace, state) {
    const rows = (state.runs || []).filter(run => !isActive(run)), ops = state.runsOutbox || [];
    if (!rows.length && !ops.length) return false;
    if (rows.length) await store.runs.append(workspace, rows);
    // In order: a merge followed by the deletion of the kept contact must end with no contact.
    for (const op of ops) await store.runs.contact(workspace, op.from, op.to);
    const copied = new Set(rows.map(run => run.id)), applied = new Set(ops.map(op => op.id));
    await store.change(workspace, s => {
      // The document as it is now: a run copied by another server is already gone (no double count), and a contact
      // deleted meanwhile is already cleared here (its operation stays in the queue for the next drain).
      archive(s, (s.runs || []).filter(run => copied.has(run.id) && !isActive(run)));
      s.runsOutbox = (s.runsOutbox || []).filter(op => !applied.has(op.id));
    });
    return true;
  }

  /** From the cron, after the engine. A missing table does nothing; any other error is thrown and leaves the document as it was. */
  async function drain(workspace, state) {
    if (!store.runs || Date.now() < missingUntil) return;
    try { await move(workspace, state); }
    catch (error) { if (isMissing(error)) later(); else throw error; }
  }

  /** A page of runs, newest first: the first page starts with the runs still in the document (the active ones). */
  async function read(workspace, query = {}) {
    const { workflowId, contactId, status, cursor } = runPageOptions(query);
    let state = await store.load(workspace);
    if (!store.runs) return localRunsPage(state, query);
    try {
      if (await move(workspace, state)) state = await store.load(workspace);
      missingUntil = 0;
      const page = await store.runs.page(workspace, query);
      const kept = cursor ? [] : (state.runs || []).filter(run => (!workflowId || run.workflowId === workflowId) && (!contactId || run.contactId === contactId) && matchStatus(run, status)).sort(newest);
      // A run copied to the table by another server, while this copy of the document still has it, is listed once.
      const seen = new Set(kept.map(run => run.id));
      return { runs: [...kept, ...page.runs.filter(run => !seen.has(run.id))], next: page.next };
    } catch (error) {
      if (isMissing(error)) { later(); return localRunsPage(state, query); }
      console.error(`Execuções (${workspace}): ${error.message}`);
      return { ...localRunsPage(state, query), partial: true };
    }
  }

  /** Once per day (and per server), from the cron: drops what is past the retention. */
  async function sweep(at = Date.now()) {
    const today = new Date(at).toISOString().slice(0, 10);
    if (!store.runs || sweptOn === today) return;
    sweptOn = today;
    try { await store.runs.prune(new Date(at - RUNS_DAYS * DAY).toISOString()); }
    catch (error) { if (!isMissing(error)) console.error(`Execuções (limpeza): ${error.message}`); }
  }
  return { drain, read, sweep };
}
