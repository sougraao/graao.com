// Execuções dos workflows fora do documento da subconta: regras puras, usadas pelo servidor e pelas telas.
// As execuções terminadas vão para uma tabela; o documento guarda só as ativas, os contadores (workflowStats)
// e a lista de quem já entrou (workflowEntered) nos fluxos que não aceitam reentrada.

/** How long a finished run is kept in the table. */
export const RUNS_DAYS = 365;
export const RUNS_PAGE = 100;

export const isActive = run => ['Running', 'Waiting'].includes(run.status);
export const isProblem = run => run.status === 'Failed' || Boolean(run.results?.some(result => /: (no linked contact|sem contato|erro: .*|campo removido|campo inválido)$/.test(result)));

/** The run as it is stored in a table: without the graph copy, and with a valid date. */
const isoOf = value => { const at = Date.parse(value); return new Date(Number.isFinite(at) ? at : Date.now()).toISOString(); };
const validDate = value => Number.isFinite(Date.parse(value)) ? new Date(Date.parse(value)).toISOString() : '';
export function storedRun(run) {
  const { graph, ...rest } = run;
  return { ...rest, created: isoOf(rest.created) };
}

const fail = (message, status, code) => { throw Object.assign(new Error(message), { status, code }); };
function parseCursor(value) {
  if (!value) return null;
  const found = String(value).match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)_([\w-]{1,64})$/);
  if (!found) fail('Página inválida.', 400, 'BAD_CURSOR');
  return { created: found[1], id: found[2] };
}
const statusOf = value => ['', 'active', 'problem'].includes(value) || /^[A-Za-z]{1,32}$/.test(value) ? value : '';

/** The query of a page, checked: { workflowId, contactId, status, cursor, limit }. */
export function runPageOptions({ workflowId = '', contactId = '', status = '', before = '', limit = RUNS_PAGE } = {}) {
  return {
    workflowId: String(workflowId || ''), contactId: String(contactId || ''), status: statusOf(String(status || '')),
    cursor: parseCursor(before), limit: Math.min(Math.max(Math.trunc(Number(limit)) || RUNS_PAGE, 1), RUNS_PAGE)
  };
}
/** One extra row was asked for: it only says that there is a next page. */
export function runPageOf(rows, limit) {
  const runs = rows.slice(0, limit), tail = runs[limit - 1];
  return { runs, next: rows.length > limit ? `${tail.created}_${tail.id}` : '' };
}

/** Moves finished runs out of the document, keeping only the counters the screens and the reentry rule need. */
export function archive(s, rows) {
  s.workflowStats ??= {};
  s.workflowEntered ??= {};
  for (const run of rows) {
    const stats = s.workflowStats[run.workflowId] ??= { done: 0, problems: 0, lastAt: '' };
    stats.done++;
    if (isProblem(run)) stats.problems++;
    const at = validDate(run.created);
    if (at > stats.lastAt) stats.lastAt = at;
    const flow = (s.workflows || []).find(row => row.id === run.workflowId);
    if (flow?.allowReentry === false && run.contactId) {
      const entered = s.workflowEntered[run.workflowId] ??= [];
      if (!entered.includes(run.contactId)) entered.push(run.contactId);
    }
  }
  const gone = new Set(rows.map(run => run.id));
  s.runs = (s.runs || []).filter(run => !gone.has(run.id));
}

/** Per workflow: how many runs, how many active, and whether some needs review (archived ones included). */
export function workflowSummary(s) {
  const summary = new Map();
  const of = id => { let row = summary.get(id); if (!row) summary.set(id, row = { total: 0, active: 0, review: false }); return row; };
  for (const [id, stats] of Object.entries(s.workflowStats || {})) {
    const row = of(id);
    row.total += stats.done || 0;
    if (stats.problems > 0) row.review = true;
  }
  for (const run of s.runs || []) {
    const row = of(run.workflowId);
    row.total++;
    if (isActive(run)) row.active++;
    if (isProblem(run)) row.review = true;
  }
  return summary;
}

// ---- The same answers as the table, from the runs still in the document ----------------------------
const newest = (a, b) => b.created.localeCompare(a.created) || (a.id < b.id ? 1 : -1);
export const matchStatus = (run, status) => !status || (status === 'active' ? isActive(run) : status === 'problem' ? isProblem(run) : run.status === status);
export function localRunsPage(s, query) {
  const { workflowId, contactId, status, cursor, limit } = runPageOptions(query);
  // A date that is missing or invalid sorts as the oldest, the same on every page, and the cursor stays parseable.
  const found = (s.runs || []).map(run => ({ ...run, created: validDate(run.created) || '1970-01-01T00:00:00.000Z' })).filter(run => (!workflowId || run.workflowId === workflowId) && (!contactId || run.contactId === contactId) && matchStatus(run, status)
    && (!cursor || run.created < cursor.created || (run.created === cursor.created && run.id < cursor.id)));
  return runPageOf(found.sort(newest).slice(0, limit + 1), limit);
}

/** How many runs the sub-account ever had: the archived ones (counters) plus those still in the document. */
export const runsTotal = s => Object.values(s.workflowStats || {}).reduce((sum, stats) => sum + (stats.done || 0), 0) + (s.runs || []).length;

/** The runs of a list, newest first (a copy). Page 1 puts the document runs ahead of the table rows; this reads them by date.
 * Equal dates: the larger id first, as the route orders them. A missing or invalid date sorts as the oldest. */
export function newestRuns(runs) {
  const at = run => validDate(run.created) || '1970-01-01T00:00:00.000Z';
  return runs.map(run => [at(run), run]).sort(([a, x], [b, y]) => b.localeCompare(a) || (x.id < y.id ? 1 : x.id > y.id ? -1 : 0)).map(([, run]) => run);
}

/** Adds the next page to what is on screen. A run can leave the document for the table between two pages: it is shown once. */
export function appendRunPage(shown, page) {
  const seen = new Set(shown.map(run => run.id));
  return [...shown, ...page.filter(run => !seen.has(run.id))];
}
