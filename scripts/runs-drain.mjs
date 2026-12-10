// Passa para a tabela go_workflow_runs as execuções terminadas que ainda estão no documento de cada subconta.
//   node --env-file=.env.local scripts/runs-drain.mjs            só conta, por subconta, e mostra o tamanho do documento (não grava nada)
//   node --env-file=.env.local scripts/runs-drain.mjs --apply    passa de verdade
// Usa o mesmo createRunLog().drain do cron (mesma ordem, mesma espera de 10 minutos); nunca escreve na tabela por conta própria.
// Pode rodar de novo: o que já passou não volta. Se uma subconta falhar, as outras seguem e o código de saída é 1.
import { pathToFileURL } from 'node:url';
import { isDocument, supabaseFromEnv } from '../storage.mjs';
import { RUNS_GRACE_MS, createRunLog } from '../workflow-runs.mjs';
import { isActive } from '../ui/workflow-runs-data.js';

const endOf = run => { const finished = Date.parse(run.finished); return Number.isFinite(finished) ? finished : Date.parse(run.created) || 0; };

/** How many finished runs of this document would move now. */
export const pendingRuns = (state, at = Date.now()) => (state?.runs || []).filter(run => !isActive(run) && endOf(run) <= at - RUNS_GRACE_MS).length;

const kb = state => `${Math.round(JSON.stringify(state).length / 1024)} KB`;

export async function drainAll({ store, dryRun = true, at = Date.now(), log = console.log }) {
  if (!store.runs) throw new Error('Este banco não tem a tabela das execuções (go_workflow_runs). Aplique a migração antes.');
  const runLog = createRunLog({ store });
  const report = { accounts: 0, moved: 0, failed: [] };
  for (const { id } of await store.list()) {
    if (isDocument(id)) continue;
    try {
      const state = await store.load(id);
      const pending = pendingRuns(state, at);
      report.accounts++;
      if (dryRun) {
        report.moved += pending;
        log(`${id}: ${pending} a mover, ${(state.runs || []).length} no documento (${kb(state)})`);
        continue;
      }
      if (!pending && !(state.runsOutbox || []).length) { log(`${id}: nada a mover (${kb(state)})`); continue; }
      await runLog.drain(id, state, at);
      const after = await store.load(id);
      const moved = pending - pendingRuns(after, at);
      // drain pula a tabela em silêncio quando ela não existe; aqui isso conta como falha.
      if (pending && moved <= 0) throw new Error('nada saiu do documento (a tabela go_workflow_runs existe?)');
      report.moved += moved;
      log(`${id}: ${moved} movida(s), documento agora com ${kb(after)}`);
    } catch (error) {
      report.failed.push(id);
      log(`${id}: falhou (${error.message})`);
    }
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const store = supabaseFromEnv();
  if (!store) throw new Error('Defina SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e GO_STORAGE_KEY.');
  const dryRun = !process.argv.includes('--apply');
  const report = await drainAll({ store, dryRun });
  console.log(`${dryRun ? 'Simulação' : 'Passagem'}: ${report.accounts} subconta(s), ${report.moved} execução(ões) ${dryRun ? 'a mover' : 'movida(s)'}, ${report.failed.length} com erro.`);
  if (report.failed.length) process.exitCode = 1;
}
