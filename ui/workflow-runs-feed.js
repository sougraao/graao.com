// Automações → Execuções: o histórico vem de /api/workflows/runs, uma página por vez (no molde de feed/loadFeed
// de ui/tracking.js). O documento da subconta guarda só as ativas e os contadores; as terminadas vão para a tabela.
import { appendRunPage, localRunsPage, runsTotal } from './workflow-runs-data.js';

const FRESH = 15000;
const feeds = new Map();
let fetchRuns = null, redraw = () => {};

const keyOf = (c, query) => [c.workspace, query.workflowId || '', query.contactId || '', query.limit || ''].join('|');
// What the document says about the runs. It changes when a run starts, moves on, or leaves for the table (a drain):
// the first page on screen is then old and is asked again.
const markOf = s => `${runsTotal(s)}|${(s.runs || []).map(run => `${run.id}:${run.status}:${run.results?.length || 0}`).join(',')}`;

/** api(path) → JSON · render() redraws the screen · showing() says whether a list of runs is on screen now. */
export function installRunsFeed({ api, render, showing }) {
  fetchRuns = (workspace, query) => api(`/api/workflows/runs?${new URLSearchParams({ workspace, ...Object.fromEntries(Object.entries(query).filter(([, value]) => value)) })}`);
  // Not over a field being typed in (it would drop the text). The app's render puts #screen back at the top and the open
  // conversation at its end: the scroll of the page, the conversation and the contact panel goes back where it was.
  redraw = () => {
    if (!showing() || document.querySelector('form :focus')) return;
    const places = ['#screen', '.thread-messages', '.contact-panel-body'], tops = places.map(place => document.querySelector(place)?.scrollTop);
    render();
    places.forEach((place, index) => { const el = document.querySelector(place); if (el && tops[index] !== undefined) el.scrollTop = tops[index]; });
  };
}

async function loadRuns(c, query, more = false) {
  const feed = feeds.get(keyOf(c, query));
  if (!fetchRuns || !feed || feed.busy) return;
  const mark = markOf(c.s), s = c.s;
  feed.busy = true;
  try {
    const page = await fetchRuns(c.workspace, { ...query, before: more ? feed.next : '' });
    const runs = Array.isArray(page?.runs) ? page.runs : [];
    if (more) { feed.runs = appendRunPage(feed.runs, runs); feed.next = page.next || ''; feed.more = true; }
    // Later pages already on screen stay below the new first page; their finished runs do not change.
    else if (feed.more) feed.runs = appendRunPage(runs, feed.runs);
    else { feed.runs = runs; feed.next = page.next || ''; }
    feed.partial = Boolean(page?.partial);
  } catch {
    // The route did not answer: the runs still in the document, with the notice. Pages already loaded stay.
    if (!more && !feed.more) { feed.runs = localRunsPage(s, query).runs; feed.next = ''; }
    feed.partial = true;
  }
  feed.busy = false; feed.loaded = true; feed.at = Date.now(); feed.mark = mark;
  redraw();
}

/**
 * The runs on screen for a query ({ workflowId, contactId, limit }), newest first: { runs, next, partial, loaded, busy }.
 * Asks the first page when the list opens, when the document changed or when the page got old.
 */
export function runsFeed(c, query = {}) {
  const key = keyOf(c, query);
  let feed = feeds.get(key);
  if (!feed) feeds.set(key, feed = { key, at: 0, mark: '', runs: [], next: '', partial: false, loaded: false, busy: false, more: false });
  if (!feed.busy && (!feed.loaded || feed.mark !== markOf(c.s) || Date.now() - feed.at > FRESH)) void loadRuns(c, query);
  // Until the route answers, the runs still in the document.
  return feed.loaded ? feed : { ...feed, runs: localRunsPage(c.s, query).runs, next: '' };
}

/** "Carregar mais": the next page, below the runs already shown. Says how many runs were shown before and after. */
export async function moreRuns(c, query = {}) {
  const feed = feeds.get(keyOf(c, query)), before = feed?.runs.length || 0;
  await loadRuns(c, query, true);
  return { before, after: feed?.runs.length || 0 };
}

/** A run shown in some list of this sub-account (for "Ver execução"). */
export function shownRun(c, id) {
  for (const feed of feeds.values()) {
    if (!feed.key.startsWith(`${c.workspace}|`)) continue;
    const run = feed.runs.find(row => row.id === id);
    if (run) return run;
  }
  return null;
}
