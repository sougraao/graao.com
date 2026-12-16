import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { hydrateWorkspace, uid } from './model.mjs';
import { auditOptions, auditPage, storedEntry } from './agency-audit.mjs';
import { listedEvent, pageOf, pageOptions, storedEvent } from './tracking-events.mjs';
import { isProblem, runPageOf, runPageOptions, storedRun } from './ui/workflow-runs-data.js';
import { sqliteProfiles, supabaseProfiles } from './member-profiles-store.mjs';

export function workspaceMissing() {
  return Object.assign(new Error('Workspace not found.'), { status: 404 });
}

export const isDocument = id => id === 'agency' || /^(agency|studio|setup|ghl|social|openai|chat|ask|portal|community|waha|whatsapp|asaas|abacatepay|marketplace|google|ads|email|media|platform|phone|mural)-/.test(id);

// Livro da cobrança: só inclusão, com chave única por fato (ledger-model.mjs monta as linhas).
const ledgerLayers = ['platform', 'agency', 'account'];
const ledgerKinds = ['sale', 'manual_sale', 'refund', 'dispute_opened', 'dispute_won', 'dispute_lost', 'adjustment', 'plan_payment', 'wallet_topup', 'wallet_credit', 'wallet_debit', 'wallet_usage'];
const ledgerJson = ['source', 'seller', 'payer', 'detail'], ledgerText = ['method', 'provider', 'provider_ref'];
const ledgerColumns = ['key', 'layer', 'agency_id', 'workspace_id', 'kind', 'amount_cents', 'fee_cents', 'usage_micros', ...ledgerText, ...ledgerJson, 'occurred_at'];
const ledgerValue = (row, column) => row[column] ?? (ledgerJson.includes(column) ? {} : ledgerText.includes(column) ? '' : null);
const sqlList = list => list.map(item => `'${item}'`).join(', ');
const ledgerSchema = `CREATE TABLE IF NOT EXISTS go_billing_ledger (key TEXT PRIMARY KEY, layer TEXT NOT NULL CHECK (layer IN (${sqlList(ledgerLayers)})),
  agency_id TEXT NOT NULL, workspace_id TEXT, kind TEXT NOT NULL CHECK (kind IN (${sqlList(ledgerKinds)})), amount_cents INTEGER NOT NULL, fee_cents INTEGER, usage_micros INTEGER,
  method TEXT NOT NULL DEFAULT '', provider TEXT NOT NULL DEFAULT '', provider_ref TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '{}', seller TEXT NOT NULL DEFAULT '{}',
  payer TEXT NOT NULL DEFAULT '{}', detail TEXT NOT NULL DEFAULT '{}', occurred_at TEXT NOT NULL, recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))) STRICT;
  CREATE INDEX IF NOT EXISTS go_billing_ledger_agency ON go_billing_ledger (agency_id, layer, occurred_at DESC, key DESC);
  CREATE INDEX IF NOT EXISTS go_billing_ledger_workspace ON go_billing_ledger (workspace_id, layer, occurred_at DESC, key DESC);
  CREATE TRIGGER IF NOT EXISTS go_billing_ledger_no_update BEFORE UPDATE ON go_billing_ledger BEGIN SELECT RAISE(ABORT, 'livro imutável'); END;
  CREATE TRIGGER IF NOT EXISTS go_billing_ledger_no_delete BEFORE DELETE ON go_billing_ledger BEGIN SELECT RAISE(ABORT, 'livro imutável'); END;`;
// Índice de produção (spec 7.1): uma linha por demanda, trocada por key e apagada quando a demanda sai. Sem gatilho de imutável.
const productionText = ['agency_id', 'workspace_id', 'demand_id', 'code', 'title', 'flow_id', 'flow_name', 'kind', 'step_id', 'step_name', 'phase', 'person_id', 'owner_id', 'post_status'];
const productionTimes = ['step_due', 'due', 'closed_at', 'updated_at'];
const productionColumns = ['key', ...productionText, ...productionTimes];
const productionValue = (row, column) => productionTimes.includes(column) ? (row[column] ? new Date(row[column]).toISOString() : null) : String(row[column] ?? (column === 'phase' ? 'todo' : ''));
const productionRow = row => Object.fromEntries(productionColumns.map(column => [column, productionValue(row, column)]));
const productionFromDb = row => Object.fromEntries(productionColumns.map(column => [column, productionTimes.includes(column) ? (row[column] ? new Date(row[column]).toISOString() : null) : row[column]]));
const productionSchema = `CREATE TABLE IF NOT EXISTS go_production_index (key TEXT PRIMARY KEY, ${productionText.map(column => `${column} TEXT NOT NULL DEFAULT ''`).join(', ')},
  ${productionTimes.map(column => `${column} TEXT`).join(', ')}) STRICT;
  CREATE INDEX IF NOT EXISTS go_production_index_person ON go_production_index (agency_id, person_id, phase, step_due);
  CREATE INDEX IF NOT EXISTS go_production_index_owner ON go_production_index (agency_id, owner_id, phase, step_due);
  CREATE INDEX IF NOT EXISTS go_production_index_workspace ON go_production_index (workspace_id);`;
const productionPage = (rows, limit) => ({ rows: rows.slice(0, limit), next: rows.length > limit ? `${rows[limit - 1].step_due}|${rows[limit - 1].key}` : '' });
// Eventos de produção (production-flush.mjs, eventRows): só inclusão, chave fixa por fato, lidos por agência e período.
const eventText = ['agency_id', 'workspace_id', 'demand_id', 'person_id', 'event', 'phase_from', 'phase_to', 'step_from', 'step_to', 'type'];
const eventColumns = ['key', ...eventText, 'minutes', 'at'];
const eventValue = (row, column) => column === 'at' ? new Date(row.at).toISOString() : column === 'minutes' ? Math.max(0, Math.round(Number(row.minutes) || 0)) : String(row[column] ?? '');
const eventRow = row => Object.fromEntries(eventColumns.map(column => [column, eventValue(row, column)]));
const eventSchema = `CREATE TABLE IF NOT EXISTS go_production_events (key TEXT PRIMARY KEY, ${eventText.map(column => `${column} TEXT NOT NULL DEFAULT ''`).join(', ')},
  minutes INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS go_production_events_agency_at ON go_production_events (agency_id, at, key);
  CREATE INDEX IF NOT EXISTS go_production_events_person ON go_production_events (agency_id, person_id, at);
  CREATE INDEX IF NOT EXISTS go_production_events_workspace ON go_production_events (workspace_id, at);`;
const eventPage = (rows, limit) => ({ rows: rows.slice(0, limit), next: rows.length > limit ? `${rows[limit - 1].at}|${rows[limit - 1].key}` : '' });
const eventLimit = wanted => Math.max(1, Math.min(Number(wanted) || 1000, 999));
const eventKinds = events => (Array.isArray(events) ? events : []).map(String).filter(Boolean);
/** personId e ownerId são as duas abas de Minhas demandas: uma ou outra. */
function productionQuery({ personId, ownerId, limit = 200 }) {
  if (personId !== undefined && ownerId !== undefined) throw Object.assign(new Error('Escolha a pessoa da vez ou o dono, não os dois.'), { status: 400 });
  return Math.max(1, Math.min(Number(limit) || 200, 999));
}
const readCursor = after => {
  const cut = String(after).indexOf('|'), at = Date.parse(String(after).slice(0, Math.max(cut, 0)));
  if (Number.isNaN(at)) throw Object.assign(new Error('Página inválida.'), { status: 400 });
  return { at: new Date(at).toISOString(), key: String(after).slice(cut + 1) };
};
const page = (rows, limit) => ({ rows: rows.slice(0, limit), next: rows.length > limit ? `${rows[limit - 1].occurred_at}|${rows[limit - 1].key}` : '' });

function containsJson(value, expected) {
  if (Array.isArray(expected)) return Array.isArray(value) && expected.every(item => value.some(entry => containsJson(entry, item)));
  if (expected && typeof expected === 'object') {
    return Boolean(value) && Object.entries(expected).every(([key, item]) => containsJson(value[key], item));
  }
  return value === expected;
}

/** The knowledge-base vectors of the local database: same answers as go_kb_chunks (the cosine is computed here). */
function sqliteKnowledge(db) {
  db.exec('CREATE TABLE IF NOT EXISTS kb_chunks (workspace TEXT NOT NULL, id TEXT NOT NULL, base_id TEXT NOT NULL, source_id TEXT NOT NULL, ord INTEGER NOT NULL, hash TEXT NOT NULL, model TEXT NOT NULL, embedding BLOB NOT NULL, PRIMARY KEY (workspace, id)) STRICT;'
    + ' CREATE INDEX IF NOT EXISTS kb_chunks_base ON kb_chunks (workspace, base_id);');
  const upsert = db.prepare(`INSERT INTO kb_chunks (workspace, id, base_id, source_id, ord, hash, model, embedding) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (workspace, id) DO UPDATE SET base_id = excluded.base_id, source_id = excluded.source_id, ord = excluded.ord, hash = excluded.hash, model = excluded.model, embedding = excluded.embedding`);
  const list = db.prepare('SELECT id, hash, model FROM kb_chunks WHERE workspace = ? AND base_id = ? ORDER BY id');
  const ofBase = db.prepare('DELETE FROM kb_chunks WHERE workspace = ? AND base_id = ?');
  const one = db.prepare('DELETE FROM kb_chunks WHERE workspace = ? AND base_id = ? AND id = ?');
  const dropWorkspace = db.prepare('DELETE FROM kb_chunks WHERE workspace = ?');
  const candidates = db.prepare('SELECT id, base_id, hash, embedding FROM kb_chunks WHERE workspace = ? AND model = ?');
  const unit = vector => { const norm = Math.hypot(...vector) || 1; return vector.map(n => n / norm); };
  return {
    async list(workspace, baseId) { return list.all(workspace, baseId).map(({ id, hash, model }) => ({ id, hash, model })); },
    async upsert(workspace, rows) {
      for (const row of rows) upsert.run(workspace, row.id, row.baseId, row.sourceId, row.ord, row.hash, row.model, new Uint8Array(new Float32Array(row.embedding).buffer));
    },
    async removeBase(workspace, baseId, keepIds = []) {
      if (!keepIds.length) return void ofBase.run(workspace, baseId);
      const keep = new Set(keepIds);
      for (const { id } of list.all(workspace, baseId)) if (!keep.has(id)) one.run(workspace, baseId, id);
    },
    async search(workspace, { bases, embedding, model, limit }) {
      const wanted = new Set(bases), query = unit(embedding);
      return candidates.all(workspace, model).filter(row => wanted.has(row.base_id)).map(row => {
        const raw = row.embedding, vector = unit(Array.from(new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)));
        return { id: row.id, baseId: row.base_id, hash: row.hash, similarity: vector.reduce((sum, n, i) => sum + n * (query[i] ?? 0), 0) };
      }).sort((a, b) => b.similarity - a.similarity).slice(0, limit);
    },
    async removeWorkspace(workspace) { dropWorkspace.run(workspace); }
  };
}

/** The finished workflow runs of the local database: same answers as go_workflow_runs. `problem` is computed in JS (isProblem) before writing, in both banks. */
function sqliteRuns(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS workflow_runs (workspace TEXT NOT NULL, id TEXT NOT NULL, workflow_id TEXT NOT NULL DEFAULT '', contact_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
      created_at TEXT NOT NULL, finished_at TEXT, problem INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, PRIMARY KEY (workspace, id)) STRICT;
    CREATE INDEX IF NOT EXISTS workflow_runs_recent ON workflow_runs (workspace, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS workflow_runs_flow ON workflow_runs (workspace, workflow_id, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS workflow_runs_contact ON workflow_runs (workspace, contact_id) WHERE contact_id <> '';
    CREATE INDEX IF NOT EXISTS workflow_runs_age ON workflow_runs (created_at);`);
  const insert = db.prepare('INSERT INTO workflow_runs (workspace, id, workflow_id, contact_id, status, created_at, finished_at, problem, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING');
  const page = db.prepare(`SELECT data FROM workflow_runs WHERE workspace = ?1 AND (?2 = '' OR workflow_id = ?2) AND (?3 = '' OR contact_id = ?3)
    AND (?4 = '' OR (?4 = 'active' AND status IN ('Running', 'Waiting')) OR (?4 = 'problem' AND problem = 1) OR (?4 NOT IN ('active', 'problem') AND status = ?4))
    AND (?5 = '' OR created_at < ?5 OR (created_at = ?5 AND id < ?6)) ORDER BY created_at DESC, id DESC LIMIT ?7`);
  const contact = db.prepare("UPDATE workflow_runs SET contact_id = ?3, data = json_set(data, '$.contactId', ?3) WHERE workspace = ?1 AND contact_id = ?2");
  const prune = db.prepare('DELETE FROM workflow_runs WHERE created_at < ?');
  const dropWorkspace = db.prepare('DELETE FROM workflow_runs WHERE workspace = ?');
  return {
    async append(workspace, rows) {
      for (const row of rows.map(storedRun)) {
        const finished = Date.parse(row.finished);
        insert.run(workspace, row.id, row.workflowId || '', row.contactId || '', row.status, row.created, Number.isFinite(finished) ? new Date(finished).toISOString() : null, isProblem(row) ? 1 : 0, JSON.stringify(row));
      }
    },
    async page(workspace, query) {
      const { workflowId, contactId, status, cursor, limit } = runPageOptions(query);
      return runPageOf(page.all(workspace, workflowId, contactId, status, cursor?.created || '', cursor?.id || '', limit + 1).map(row => JSON.parse(String(row.data))), limit);
    },
    // An empty `from` would stamp every contactless run; `from === to` changes nothing.
    async contact(workspace, from, to) { if (from && from !== to) contact.run(workspace, from, to); },
    async prune(before) { prune.run(before); },
    async removeWorkspace(workspace) { dropWorkspace.run(workspace); }
  };
}

/** The tracking events of the local database: same answers as the Supabase table (P2.5). */
function sqliteTracking(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS tracking_events (workspace TEXT NOT NULL, id TEXT NOT NULL, created TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (workspace, id)) STRICT;
    CREATE INDEX IF NOT EXISTS tracking_events_recent ON tracking_events (workspace, created DESC, id DESC);`);
  const insert = db.prepare('INSERT INTO tracking_events (workspace, id, created, data) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING');
  const page = db.prepare(`SELECT data FROM tracking_events WHERE workspace = ?1 AND (?2 = '' OR data ->> 'type' = ?2)
    AND (?3 = '' OR created < ?3 OR (created = ?3 AND id < ?4)) ORDER BY created DESC, id DESC LIMIT ?5`);
  const counts = db.prepare(`SELECT count(*) FILTER (WHERE data ->> 'type' = 'pageview') AS views, count(*) FILTER (WHERE data ->> 'type' = 'form') AS forms,
    count(DISTINCT nullif(data ->> 'contactId', '')) AS known, count(DISTINCT data ->> 'vid') AS visitors FROM tracking_events WHERE workspace = ? AND created >= ?`);
  // With max(), SQLite takes the other columns from the newest row of the group.
  const byForm = db.prepare(`SELECT data ->> 'formKey' AS name, data ->> 'url' AS url, count(*) AS total, count(DISTINCT nullif(data ->> 'contactId', '')) AS contacts, max(created) AS last
    FROM tracking_events WHERE workspace = ? AND data ->> 'type' = 'form' GROUP BY 1 ORDER BY last DESC, name LIMIT 200`);
  const prune = db.prepare('DELETE FROM tracking_events WHERE created < ?');
  const dropWorkspace = db.prepare('DELETE FROM tracking_events WHERE workspace = ?');
  return {
    removeWorkspace(workspace) { dropWorkspace.run(workspace); },
    append(workspace, rows) {
      for (const row of rows.map(storedEvent)) insert.run(workspace, row.id, row.created, JSON.stringify(row));
    },
    page(workspace, query) {
      const { type, cursor, limit } = pageOptions(query);
      return pageOf(page.all(workspace, type, cursor?.created || '', cursor?.id || '', limit + 1).map(row => JSON.parse(String(row.data))), limit);
    },
    summary(workspace, since) {
      const [last] = page.all(workspace, '', '', '', 1);
      return { last: last ? listedEvent(JSON.parse(String(last.data))) : null, ...counts.get(workspace, since), byForm: byForm.all(workspace).map(row => ({ ...row })) };
    },
    prune(before) { prune.run(before); }
  };
}

/** The agency audit log of the local database: same answers as the Supabase table (P2.5). */
function sqliteAudit(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS agency_audit (agency TEXT NOT NULL, id TEXT NOT NULL, created TEXT NOT NULL, target TEXT NOT NULL, search TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (agency, id)) STRICT;
    CREATE INDEX IF NOT EXISTS agency_audit_recent ON agency_audit (agency, created DESC, id DESC);`);
  const insert = db.prepare('INSERT INTO agency_audit (agency, id, created, target, search, data) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING');
  const page = db.prepare(`SELECT data FROM agency_audit WHERE agency = ?1 AND (?2 = '' OR instr(search, ?2) > 0)
    AND (?3 = '' OR target IN (SELECT value FROM json_each(nullif(?3, ''))))
    AND (?4 = '' OR created < ?4 OR (created = ?4 AND id < ?5)) ORDER BY created DESC, id DESC LIMIT ?6`);
  const prune = db.prepare('DELETE FROM agency_audit WHERE created < ?');
  return {
    append(agency, rows) {
      for (const { entry, search } of rows.map(storedEntry)) insert.run(agency, entry.id, entry.at, entry.target, search, JSON.stringify(entry));
    },
    page(agency, query) {
      const { q, targets, cursor, limit } = auditOptions(query);
      return auditPage(page.all(agency, q, targets ? JSON.stringify(targets) : '', cursor?.at || '', cursor?.id || '', limit + 1).map(row => JSON.parse(String(row.data))), limit);
    },
    prune(before) { prune.run(before); }
  };
}

export function createSqliteStore(path) {
  if (path !== ':memory:') {
    try {
      mkdirSync(dirname(path), { recursive: true });
    } catch (err) {
      path = resolve(tmpdir(), 'go.sqlite');
      mkdirSync(dirname(path), { recursive: true });
    }
  }
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, state TEXT NOT NULL) STRICT;');
  db.exec(ledgerSchema);
  db.exec(productionSchema);
  db.exec(eventSchema);
  let ledgerInsert = null;
  const eventInsert = db.prepare(`INSERT INTO go_production_events (${eventColumns.join(', ')}) VALUES (${eventColumns.map(() => '?').join(', ')}) ON CONFLICT(key) DO NOTHING`);
  const productionUpsert = db.prepare(`INSERT INTO go_production_index (${productionColumns.join(', ')}) VALUES (${productionColumns.map(() => '?').join(', ')})
    ON CONFLICT(key) DO UPDATE SET ${productionColumns.slice(1).map(column => `${column} = excluded.${column}`).join(', ')}`);
  const productionDelete = db.prepare('DELETE FROM go_production_index WHERE key = ?');
  const productionDeleteWorkspace = db.prepare('DELETE FROM go_production_index WHERE workspace_id = ?');
  const inTransaction = work => {
    db.exec('BEGIN IMMEDIATE');
    try { work(); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const get = db.prepare('SELECT state FROM workspaces WHERE id = ?');
  const list = db.prepare("SELECT id, json_extract(state, '$.profile.name') AS name FROM workspaces ORDER BY rowid");
  const listByAgency = db.prepare("SELECT id, json_extract(state, '$.profile.name') AS name FROM workspaces WHERE json_extract(state, '$.agencyId') IS ? ORDER BY rowid");
  const owned = db.prepare("SELECT 1 FROM workspaces WHERE id = ? AND json_extract(state, '$.agencyId') IS ?");
  const agencies = db.prepare("SELECT id, state FROM workspaces WHERE id = 'agency' OR id LIKE 'agency-%' ORDER BY rowid");
  const insert = db.prepare('INSERT INTO workspaces (id, state) VALUES (?, ?) ON CONFLICT(id) DO NOTHING');
  const update = db.prepare('UPDATE workspaces SET state = ? WHERE id = ?');
  const remove = db.prepare('DELETE FROM workspaces WHERE id = ?');

  function load(id) {
    const row = get.get(id);
    if (!row) throw workspaceMissing();
    const state = JSON.parse(row.state);
    return isDocument(id) ? state : hydrateWorkspace(state);
  }

  return {
    kind: 'SQLite',
    tracking: sqliteTracking(db),
    runs: sqliteRuns(db),
    knowledge: sqliteKnowledge(db),
    audit: sqliteAudit(db),
    profiles: sqliteProfiles(db),
    load,
    list: agencyId => agencyId === undefined ? list.all() : listByAgency.all(agencyId),
    belongsToAgency: (id, agencyId) => Boolean(owned.get(id, agencyId)),
    findAgency(filter) {
      for (const row of agencies.iterate()) {
        const state = JSON.parse(row.state);
        if (containsJson(state, filter)) return { id: row.id, state };
      }
      return null;
    },
    // A varredura da cobrança e a página Plataforma: só as agências, com a cobrança, a empresa e o responsável.
    listAgencyBilling() {
      return [...agencies.iterate()].map(row => {
        const state = JSON.parse(String(row.state));
        return { id: row.id, billing: state.billing ?? null, company: state.company ?? null, profile: state.profile ?? null };
      });
    },
    insert: (id, state) => Boolean(insert.run(id, JSON.stringify(state)).changes),
    /** Apaga o documento de vez (subconta que venceu a lixeira). */
    remove: id => { remove.run(id); },
    // Página Plataforma: num banco local só há o tamanho do arquivo; storage e usuários ativos são do Supabase.
    platformUsage: () => {
      const { page_count } = db.prepare('PRAGMA page_count').get();
      const { page_size } = db.prepare('PRAGMA page_size').get();
      return { db_bytes: page_count * page_size, storage_bytes: 0, mau: null };
    },
    change(id, mutate) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const state = load(id);
        const result = mutate(state);
        update.run(JSON.stringify(state), id);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    async ledgerAppend(rows) {
      if (!rows.length) return;
      ledgerInsert ??= db.prepare(`INSERT INTO go_billing_ledger (${ledgerColumns.join(', ')}) VALUES (${ledgerColumns.map(() => '?').join(', ')}) ON CONFLICT(key) DO NOTHING`);
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const row of rows) ledgerInsert.run(...ledgerColumns.map(column => ledgerJson.includes(column) ? JSON.stringify(ledgerValue(row, column)) : ledgerValue(row, column)));
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    async ledgerList({ layer, agencyId, workspaceId, kind, from, to, limit = 200, after = '' }) {
      const where = ['layer = ?', 'agency_id = ?', 'occurred_at >= ?', 'occurred_at < ?'], values = [layer, agencyId, from, to];
      if (workspaceId !== undefined) { where.push('workspace_id = ?'); values.push(workspaceId); }
      if (kind) { where.push('kind = ?'); values.push(kind); }
      if (after) { const c = readCursor(after); where.push('(occurred_at < ? OR (occurred_at = ? AND key < ?))'); values.push(c.at, c.at, c.key); }
      const rows = db.prepare(`SELECT * FROM go_billing_ledger WHERE ${where.join(' AND ')} ORDER BY occurred_at DESC, key DESC LIMIT ?`).all(...values, limit + 1);
      return page(rows.map(row => ({ ...row, ...Object.fromEntries(ledgerJson.map(column => [column, JSON.parse(row[column])])) })), limit);
    },
    async productionUpsert(rows) {
      if (!rows.length) return;
      inTransaction(() => { for (const row of rows) productionUpsert.run(...productionColumns.map(column => productionValue(row, column))); });
    },
    async productionRemove(keys) {
      if (!keys.length) return;
      inTransaction(() => { for (const key of keys) productionDelete.run(String(key)); });
    },
    async productionReplace(workspaceId, rows) {
      inTransaction(() => {
        productionDeleteWorkspace.run(String(workspaceId));
        for (const row of rows) productionUpsert.run(...productionColumns.map(column => productionValue(row, column)));
      });
    },
    async productionList({ agencyId, workspaceIds = null, personId, ownerId, open = true, limit: wanted = 200, after = '' }) {
      const limit = productionQuery({ personId, ownerId, limit: wanted });
      if (Array.isArray(workspaceIds) && !workspaceIds.length) return { rows: [], next: '' };
      const where = ['agency_id = ?'], values = [String(agencyId)];
      if (Array.isArray(workspaceIds)) { where.push(`workspace_id IN (${workspaceIds.map(() => '?').join(', ')})`); values.push(...workspaceIds.map(String)); }
      if (personId !== undefined) { where.push('person_id = ?'); values.push(String(personId)); }
      if (ownerId !== undefined) { where.push('owner_id = ?'); values.push(String(ownerId)); }
      if (open) where.push("phase <> 'done'");
      if (after) { const c = readCursor(after); where.push('(step_due > ? OR (step_due = ? AND key > ?))'); values.push(c.at, c.at, c.key); }
      const rows = db.prepare(`SELECT ${productionColumns.join(', ')} FROM go_production_index WHERE ${where.join(' AND ')} ORDER BY step_due ASC, key ASC LIMIT ?`).all(...values, limit + 1);
      return productionPage(rows.map(row => ({ ...row })), limit);
    },
    /** Linhas do índice por key (cartões das menções), abertas e fechadas, só da agência. */
    async productionRows(agencyId, keys) {
      const wanted = [...new Set((keys || []).map(String))].slice(0, 100);
      if (!wanted.length) return [];
      return db.prepare(`SELECT ${productionColumns.join(', ')} FROM go_production_index WHERE agency_id = ? AND key IN (${wanted.map(() => '?').join(', ')})`).all(String(agencyId), ...wanted).map(row => ({ ...row }));
    },
    async productionEventsAppend(rows) {
      if (!rows.length) return;
      inTransaction(() => { for (const row of rows) eventInsert.run(...eventColumns.map(column => eventValue(row, column))); });
    },
    /** Eventos de uma agência em ordem de tempo; `workspaceIds` (quando vem) limita às subcontas que a pessoa enxerga. */
    async productionEventsList({ agencyId, workspaceIds = null, personId, events, from, to, limit: wanted = 1000, after = '' }) {
      const limit = eventLimit(wanted), kinds = eventKinds(events);
      if (Array.isArray(workspaceIds) && !workspaceIds.length) return { rows: [], next: '' };
      const where = ['agency_id = ?'], values = [String(agencyId)];
      if (Array.isArray(workspaceIds)) { where.push(`workspace_id IN (${workspaceIds.map(() => '?').join(', ')})`); values.push(...workspaceIds.map(String)); }
      if (personId !== undefined) { where.push('person_id = ?'); values.push(String(personId)); }
      if (kinds.length) { where.push(`event IN (${kinds.map(() => '?').join(', ')})`); values.push(...kinds); }
      if (from) { where.push('at >= ?'); values.push(new Date(from).toISOString()); }
      if (to) { where.push('at < ?'); values.push(new Date(to).toISOString()); }
      if (after) { const c = readCursor(after); where.push('(at > ? OR (at = ? AND key > ?))'); values.push(c.at, c.at, c.key); }
      const rows = db.prepare(`SELECT ${eventColumns.join(', ')} FROM go_production_events WHERE ${where.join(' AND ')} ORDER BY at ASC, key ASC LIMIT ?`).all(...values, limit + 1);
      return eventPage(rows.map(row => ({ ...row })), limit);
    },
    async productionEventsRemoveWorkspace(workspaceId) { db.prepare('DELETE FROM go_production_events WHERE workspace_id = ?').run(String(workspaceId)); },
    async productionEventsPrune(before) { db.prepare('DELETE FROM go_production_events WHERE at < ?').run(new Date(before).toISOString()); },
    close: () => db.close()
  };
}

// The same document, whatever the order of the keys (jsonb has its own).
const sameJson = (a, b) => a === b || (a.length === b.length && isDeepStrictEqual(JSON.parse(a), JSON.parse(b)));
/** How long a document already read can be used again without being sent again (its revision is asked every time). */
export const KEEP_MS = 30 * 60_000;
const KEEP_ONE = 4_000_000, KEEP_ALL = 32_000_000; // characters: the largest document kept, and all of them together

export function createSupabaseStore({ projectUrl, publishableKey, storageKey, request = fetch, clock = Date.now }) {
  const base = new URL(projectUrl);
  if (base.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(base.hostname) || base.username || base.password || base.port || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('SUPABASE_URL must be an HTTPS Supabase project URL.');
  }
  if (!publishableKey || !/^[a-f0-9]{64}$/.test(storageKey || '')) {
    throw new Error('Set SUPABASE_PUBLISHABLE_KEY and the provisioned GO_STORAGE_KEY.');
  }

  async function table(query, options = {}) {
    return (await api('go_workspaces', query, options)).json();
  }
  async function api(path, query, options = {}) {
    const endpoint = new URL(`/rest/v1/${path}`, base);
    endpoint.search = new URLSearchParams(query);
    const headers = {
      apikey: publishableKey,
      'X-Go-Storage-Key': storageKey,
      Accept: 'application/json',
      ...options.headers
    };
    if (options.body) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await request(endpoint, {
        method: options.method || 'GET',
        headers,
        body: options.body && JSON.stringify(options.body),
        redirect: 'error',
        signal: AbortSignal.timeout(12000)
      });
    } catch {
      throw new Error('Could not connect to the Supabase Data API.');
    }
    if (!response.ok) {
      const { code } = await response.json().catch(() => ({})) || {};
      throw Object.assign(new Error(`Supabase Data API request failed (${response.status}).`), { dataApiCode: code });
    }
    return response;
  }

  // The tables of P2.5. Until the migration and grants of one are applied to the project, every call to it answers
  // '<name>_unavailable' (remembered for five minutes) and its rows stay in the document.
  const missingCodes = new Set(['PGRST202', 'PGRST205', '42P01', '42883', '42501']);
  function optionalTable(label, code) {
    let missingUntil = 0;
    const unavailable = () => Object.assign(new Error(`The ${label} table is not available in this database.`), { code });
    return async (path, query, options) => {
      if (clock() < missingUntil) throw unavailable();
      try { return await api(path, query, options); }
      catch (error) {
        if (!missingCodes.has(error.dataApiCode)) throw error;
        missingUntil = clock() + 5 * 60_000;
        throw unavailable();
      }
    };
  }
  const ledger = optionalTable('billing ledger', 'ledger_unavailable');
  const production = optionalTable('production index', 'production_unavailable');
  const upsertProduction = async rows => {
    for (let start = 0; start < rows.length; start += 500) {
      await production('go_production_index', { on_conflict: 'key' }, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: rows.slice(start, start + 500).map(productionRow) });
    }
  };
  const productionEvents = optionalTable('production events', 'production_events_unavailable');
  const events = optionalTable('tracking events', 'tracking_unavailable');
  const tracking = {
    async append(workspace, rows) {
      const body = rows.map(storedEvent).map(row => ({ workspace, id: row.id, created_at: row.created, data: row }));
      for (let start = 0; start < body.length; start += 500) {
        await events('go_tracking_events', { on_conflict: 'workspace,id' }, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: body.slice(start, start + 500) });
      }
    },
    async page(workspace, query) {
      const { type, cursor, limit } = pageOptions(query);
      const response = await events('go_tracking_events', { select: 'data', workspace: `eq.${workspace}`, ...(type && { type: `eq.${type}` }), order: 'created_at.desc,id.desc', limit: String(limit + 1),
        ...(cursor && { or: `(created_at.lt."${cursor.created}",and(created_at.eq."${cursor.created}",id.lt."${cursor.id}"))` }) });
      return pageOf((await response.json()).map(row => row.data), limit);
    },
    async summary(workspace, since) {
      return (await events('rpc/go_tracking_summary', {}, { method: 'POST', body: { p_workspace: workspace, p_since: since } })).json();
    },
    async prune(before) {
      await events('go_tracking_events', { created_at: `lt.${before}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },
    async removeWorkspace(workspace) {
      await events('go_tracking_events', { workspace: `eq.${workspace}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    }
  };

  const finishedRuns = optionalTable('workflow runs', 'runs_unavailable');
  const runs = {
    async append(workspace, rows) {
      const body = rows.map(storedRun).map(row => {
        const finished = Date.parse(row.finished);
        return { workspace, id: row.id, workflow_id: row.workflowId || '', contact_id: row.contactId || '', status: row.status, created_at: row.created,
          finished_at: Number.isFinite(finished) ? new Date(finished).toISOString() : null, problem: isProblem(row), data: row };
      });
      for (let start = 0; start < body.length; start += 500) {
        await finishedRuns('go_workflow_runs', { on_conflict: 'workspace,id' }, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: body.slice(start, start + 500) });
      }
    },
    async page(workspace, query) {
      const { workflowId, contactId, status, cursor, limit } = runPageOptions(query);
      const response = await finishedRuns('go_workflow_runs', { select: 'data', workspace: `eq.${workspace}`, ...(workflowId && { workflow_id: `eq.${workflowId}` }), ...(contactId && { contact_id: `eq.${contactId}` }),
        ...(status === 'active' ? { status: 'in.(Running,Waiting)' } : status === 'problem' ? { problem: 'eq.true' } : status && { status: `eq.${status}` }),
        order: 'created_at.desc,id.desc', limit: String(limit + 1),
        ...(cursor && { or: `(created_at.lt."${cursor.created}",and(created_at.eq."${cursor.created}",id.lt."${cursor.id}"))` }) });
      return runPageOf((await response.json()).map(row => row.data), limit);
    },
    async contact(workspace, from, to) {
      if (!from || from === to) return;
      await finishedRuns('rpc/go_workflow_runs_contact', {}, { method: 'POST', body: { p_workspace: workspace, p_from: from, p_to: to } });
    },
    async prune(before) {
      await finishedRuns('go_workflow_runs', { created_at: `lt.${before}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },
    async removeWorkspace(workspace) {
      await finishedRuns('go_workflow_runs', { workspace: `eq.${workspace}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    }
  };
  const vectors = optionalTable('knowledge vectors', 'knowledge_unavailable');
  const vectorText = embedding => `[${embedding.join(',')}]`;
  const knowledge = {
    // PostgREST answers at most `max-rows` (1000) rows per request and a base can hold more: read page by page.
    async list(workspace, baseId) {
      const rows = [], page = 1000;
      for (let offset = 0; ; offset += page) {
        const found = await (await vectors('go_kb_chunks', { select: 'id,hash,model', workspace: `eq.${workspace}`, base_id: `eq.${baseId}`, order: 'id.asc', limit: String(page), offset: String(offset) })).json();
        rows.push(...found);
        if (found.length < page) return rows;
      }
    },
    async upsert(workspace, rows) {
      const body = rows.map(row => ({ workspace, id: row.id, base_id: row.baseId, source_id: row.sourceId, ord: row.ord, hash: row.hash, model: row.model, embedding: vectorText(row.embedding) }));
      for (let start = 0; start < body.length; start += 500) {
        await vectors('go_kb_chunks', { on_conflict: 'workspace,id' }, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: body.slice(start, start + 500) });
      }
    },
    async removeBase(workspace, baseId, keepIds = []) {
      const drop = query => vectors('go_kb_chunks', { workspace: `eq.${workspace}`, base_id: `eq.${baseId}`, ...query }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      if (!keepIds.length) return void await drop({});
      const keep = new Set(keepIds), stale = (await knowledge.list(workspace, baseId)).map(row => row.id).filter(id => !keep.has(id));
      for (let start = 0; start < stale.length; start += 100) await drop({ id: `in.(${stale.slice(start, start + 100).map(quoted).join(',')})` });
    },
    async search(workspace, { bases, embedding, model, limit }) {
      const response = await vectors('rpc/go_kb_search', {}, { method: 'POST', body: { p_workspace: workspace, p_bases: bases, p_embedding: vectorText(embedding), p_model: model, p_limit: limit } });
      return (await response.json()).map(row => ({ id: row.id, baseId: row.base_id, hash: row.hash, similarity: row.similarity }));
    },
    async removeWorkspace(workspace) {
      await vectors('go_kb_chunks', { workspace: `eq.${workspace}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    }
  };

  const entries = optionalTable('agency audit', 'audit_unavailable');
  // In LIKE, the search is literal text; PostgREST reads * as %, with no escape, so it becomes "any one character".
  const likeText = value => value.replace(/[\\%_]/g, '\\$&').replace(/\*/g, '_');
  const quoted = value => `"${value.replace(/["\\]/g, '\\$&')}"`;
  const audit = {
    async append(agency, rows) {
      const body = rows.map(storedEntry).map(({ entry, search }) => ({ agency, id: entry.id, created_at: entry.at, target: entry.target, search, data: entry }));
      for (let start = 0; start < body.length; start += 500) {
        await entries('go_agency_audit', { on_conflict: 'agency,id' }, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: body.slice(start, start + 500) });
      }
    },
    async page(agency, query) {
      const { q, targets, cursor, limit } = auditOptions(query);
      const response = await entries('go_agency_audit', { select: 'data', agency: `eq.${agency}`, ...(q && { search: `like.*${likeText(q)}*` }),
        ...(targets && { target: `in.(${targets.map(quoted).join(',')})` }), order: 'created_at.desc,id.desc', limit: String(limit + 1),
        ...(cursor && { or: `(created_at.lt."${cursor.at}",and(created_at.eq."${cursor.at}",id.lt."${cursor.id}"))` }) });
      return auditPage((await response.json()).map(row => row.data), limit);
    },
    async prune(before) {
      await entries('go_agency_audit', { created_at: `lt.${before}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    }
  };

  // Documents already read. Every write of the app changes the revision, so a later read asks for the row only if its
  // revision is another one: an unchanged document costs an empty answer instead of the whole state. The copy is never
  // used without asking. KEEP_MS is for what does not go through the app (a state edited by hand keeps its revision).
  const kept = new Map();
  let keptSize = 0;
  function forget(id) {
    const old = kept.get(id);
    if (!old) return;
    kept.delete(id);
    keptSize -= old.text.length;
  }
  function keep(id, { revision, state }, text = JSON.stringify(state)) {
    forget(id);
    if (!revision || text.length > KEEP_ONE) return text;
    kept.set(id, { revision, text, at: clock() });
    keptSize += text.length;
    for (const oldest of kept.keys()) {
      if (keptSize <= KEEP_ALL) break;
      forget(oldest);
    }
    return text;
  }
  const usable = id => { const had = kept.get(id); return had && clock() - had.at < KEEP_MS ? had : null; };
  const hydrated = (id, state) => isDocument(id) ? state : hydrateWorkspace(state);
  async function read(id) {
    const had = usable(id);
    const [row] = await table({ select: 'state,revision', id: `eq.${id}`, ...(had && { revision: `neq.${had.revision}` }) });
    if (row) {
      const text = keep(id, row);
      return { revision: row.revision, text, state: hydrated(id, row.state) };
    }
    if (!had) { forget(id); throw workspaceMissing(); }
    if (kept.get(id) === had) { kept.delete(id); kept.set(id, had); } // the most recently used stay
    return { revision: had.revision, text: had.text, state: hydrated(id, JSON.parse(had.text)) };
  }
  /** Of these documents, the ones already read whose revision is still the same, in one request: Map of id → state. */
  async function unchanged(ids) {
    const known = ids.filter(usable), found = new Map();
    for (let start = 0; start < known.length; start += 100) {
      const before = new Map(known.slice(start, start + 100).map(id => [id, kept.get(id)]).filter(([, had]) => had));
      if (!before.size) continue;
      for (const { id, revision } of await table({ select: 'id,revision', id: `in.(${[...before.keys()].map(quoted).join(',')})` })) {
        const had = before.get(id);
        if (had && had.revision === revision) found.set(id, hydrated(id, JSON.parse(had.text)));
      }
    }
    return found;
  }

  // Subcontas de uma agência pela coluna gerada agency_id (migração 20261202120000_go_workspaces_agency_id.sql), que não
  // abre o state. Com state->>agencyId o Postgres lia o documento de toda linha da tabela (subcontas, setups, linhas do
  // GHL) e, com o cache frio, passava dos 3 s da chave anon (500 em GET /api/agency). Até a migração ser aplicada, o
  // PostgREST responde 42703 (ou PGRST204) e o filtro volta a ser o antigo; a falta da coluna fica lembrada por cinco minutos.
  const noColumnCodes = new Set(['42703', 'PGRST204']);
  let noAgencyColumnUntil = 0;
  async function byAgency(query, agencyId) {
    const filter = agencyId === null ? 'is.null' : `eq.${agencyId}`;
    if (clock() >= noAgencyColumnUntil) {
      try { return await table({ ...query, agency_id: filter }); }
      catch (error) {
        if (!noColumnCodes.has(error.dataApiCode)) throw error;
        noAgencyColumnUntil = clock() + 5 * 60_000;
      }
    }
    return table({ ...query, 'state->>agencyId': filter });
  }
  return {
    kind: 'Supabase',
    tracking,
    runs,
    knowledge,
    audit,
    profiles: supabaseProfiles(optionalTable('member profiles', 'profiles_unavailable')),
    load: async id => (await read(id)).state,
    unchanged,
    list: agencyId => {
      const query = { select: 'id,name', order: 'created_at.asc,id.asc' };
      return agencyId === undefined ? table(query) : byAgency(query, agencyId);
    },
    // Página Plataforma: tamanho do banco, do Storage e usuários ativos no mês (função go_platform_usage).
    async platformUsage() {
      return (await api('rpc/go_platform_usage', {}, { method: 'POST', body: {} })).json();
    },
    async belongsToAgency(id, agencyId) {
      const rows = await byAgency({ select: 'id', id: `eq.${id}` }, agencyId);
      return rows.length !== 0;
    },
    // Só as linhas de agência podem abrir o state. O Postgres testa os filtros do mais barato para o mais caro: com
    // state=cs.{…} (um operador) na frente do OR do id (dois), ele lia o documento de toda linha da tabela (subcontas,
    // setups, pedaços do GHL) e, com o cache frio, passava dos 3 s que o Supabase dá à chave anon (500). id LIKE
    // 'agency%' custa um operador e state->chave @> valor custa dois, então o id vem antes. Valor simples no topo fica
    // em state=cs.{…}: com ->, um array conteria o valor e a resposta mudaria.
    async findAgency(filter) {
      const keys = Object.keys(filter);
      const byKey = keys.length > 0 && keys.every(key => /^[A-Za-z_]\w*$/.test(key) && filter[key] && typeof filter[key] === 'object');
      const contains = byKey ? Object.fromEntries(keys.map(key => [`state->${key}`, 'cs.' + JSON.stringify(filter[key])])) : { state: 'cs.' + JSON.stringify(filter) };
      const [row] = await table({ select: 'id,state', id: 'like.agency*', or: '(id.eq.agency,id.like.agency-*)',
        ...contains, order: 'created_at.asc,id.asc', limit: 1 });
      return row || null;
    },
    // Só os pedaços do documento que a cobrança usa, de 500 em 500: o state inteiro de cada agência não vem.
    async listAgencyBilling() {
      const out = [], size = 500;
      for (let offset = 0; ; offset += size) {
        const rows = await table({ select: 'id,billing:state->billing,company:state->company,profile:state->profile', id: 'like.agency*',
          or: '(id.eq.agency,id.like.agency-*)', order: 'created_at.asc,id.asc', limit: size, offset });
        out.push(...rows);
        if (rows.length < size) return out;
      }
    },
    async insert(id, state) {
      const rows = await table({ on_conflict: 'id', select: 'id' }, {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
        body: { id, state }
      });
      return rows.length === 1;
    },
    /**
     * Apaga o documento de vez (subconta que venceu a lixeira). Enquanto o banco não libera DELETE para a chave do
     * servidor (supabase/provision-storage.sql), a linha fica vazia e fora de toda agência: os dados somem do mesmo jeito.
     */
    async remove(id) {
      forget(id);
      try {
        await api('go_workspaces', { id: `eq.${id}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      } catch (error) {
        if (error.dataApiCode !== '42501') throw error;
        await api('go_workspaces', { id: `eq.${id}` }, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: { state: { agencyId: 'removida', removedAt: new Date(clock()).toISOString(), profile: { name: '' } }, revision: uid() } });
      }
    },
    async change(id, mutate) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const { state, revision, text } = await read(id);
        const result = mutate(state);
        // Nothing to save (the cron asks every minute): writing it again would only make everyone read it again.
        const written = JSON.stringify(state);
        if (sameJson(written, text)) return result;
        const next = uid();
        const saved = await table({ select: 'id', id: `eq.${id}`, revision: `eq.${revision}` }, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: { state, revision: next }
        });
        // Saved: what was sent is the document under the new revision, so the next read (the index of the Produção,
        // the next click) asks only whether the revision is still this one instead of downloading the whole state again.
        // Changed by someone else: the copy is not good.
        if (saved.length === 1) { keep(id, { revision: next, state }, written); return result; }
        forget(id);
      }
      throw Object.assign(new Error('The workspace changed concurrently. Please retry.'), { status: 409 });
    },
    async ledgerAppend(rows) {
      if (!rows.length) return;
      await ledger('go_billing_ledger', { on_conflict: 'key' }, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: rows.map(row => Object.fromEntries(ledgerColumns.map(column => [column, ledgerValue(row, column)]))) });
    },
    async ledgerList({ layer, agencyId, workspaceId, kind, from, to, limit: wanted = 200, after = '' }) {
      // PostgREST answers at most 1000 rows, and one more than the page is asked to know whether there is a next one.
      const limit = Math.min(wanted, 999), literal = value => `"${String(value).replace(/["\\]/g, char => `\\${char}`)}"`;
      const both = [`occurred_at.gte.${from}`, `occurred_at.lt.${to}`];
      if (after) { const c = readCursor(after); both.push(`or(occurred_at.lt.${c.at},and(occurred_at.eq.${c.at},key.lt.${literal(c.key)}))`); }
      const rows = await (await ledger('go_billing_ledger', { select: '*', layer: `eq.${layer}`, agency_id: `eq.${agencyId}`, ...(workspaceId !== undefined && { workspace_id: `eq.${workspaceId}` }),
        ...(kind && { kind: `eq.${kind}` }), and: `(${both.join(',')})`, order: 'occurred_at.desc,key.desc', limit: limit + 1 }, {})).json();
      return page(rows.map(row => ({ ...row, occurred_at: new Date(row.occurred_at).toISOString() })), limit);
    },
    productionUpsert: upsertProduction,
    async productionRemove(keys) {
      for (let start = 0; start < keys.length; start += 100) {
        await production('go_production_index', { key: `in.(${keys.slice(start, start + 100).map(key => quoted(String(key))).join(',')})` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      }
    },
    async productionReplace(workspaceId, rows) {
      await production('go_production_index', { workspace_id: `eq.${workspaceId}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      await upsertProduction(rows);
    },
    async productionList({ agencyId, workspaceIds = null, personId, ownerId, open = true, limit: wanted = 200, after = '' }) {
      const limit = productionQuery({ personId, ownerId, limit: wanted });
      if (Array.isArray(workspaceIds) && !workspaceIds.length) return { rows: [], next: '' };
      const query = { select: productionColumns.join(','), agency_id: `eq.${agencyId}`, order: 'step_due.asc,key.asc', limit: String(limit + 1) };
      if (Array.isArray(workspaceIds)) query.workspace_id = `in.(${workspaceIds.map(id => quoted(String(id))).join(',')})`;
      if (personId !== undefined) query.person_id = `eq.${personId}`;
      if (ownerId !== undefined) query.owner_id = `eq.${ownerId}`;
      if (open) query.phase = 'neq.done';
      if (after) { const c = readCursor(after); query.or = `(step_due.gt.${c.at},and(step_due.eq.${c.at},key.gt.${quoted(String(c.key))}))`; }
      const rows = await (await production('go_production_index', query, {})).json();
      return productionPage(rows.map(productionFromDb), limit);
    },
    async productionRows(agencyId, keys) {
      const wanted = [...new Set((keys || []).map(String))].slice(0, 100);
      if (!wanted.length) return [];
      const rows = await (await production('go_production_index', { select: productionColumns.join(','), agency_id: `eq.${agencyId}`, key: `in.(${wanted.map(quoted).join(',')})` }, {})).json();
      return rows.map(productionFromDb);
    },
    async productionEventsAppend(rows) {
      for (let start = 0; start < rows.length; start += 500) {
        await productionEvents('go_production_events', { on_conflict: 'key' }, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: rows.slice(start, start + 500).map(eventRow) });
      }
    },
    async productionEventsList({ agencyId, workspaceIds = null, personId, events, from, to, limit: wanted = 1000, after = '' }) {
      const limit = eventLimit(wanted), kinds = eventKinds(events);
      if (Array.isArray(workspaceIds) && !workspaceIds.length) return { rows: [], next: '' };
      const both = [];
      if (from) both.push(`at.gte.${new Date(from).toISOString()}`);
      if (to) both.push(`at.lt.${new Date(to).toISOString()}`);
      if (after) { const c = readCursor(after); both.push(`or(at.gt.${c.at},and(at.eq.${c.at},key.gt.${quoted(c.key)}))`); }
      const query = { select: eventColumns.join(','), agency_id: `eq.${agencyId}`, order: 'at.asc,key.asc', limit: String(limit + 1) };
      if (Array.isArray(workspaceIds)) query.workspace_id = `in.(${workspaceIds.map(id => quoted(String(id))).join(',')})`;
      if (personId !== undefined) query.person_id = `eq.${personId}`;
      if (kinds.length) query.event = `in.(${kinds.map(quoted).join(',')})`;
      if (both.length) query.and = `(${both.join(',')})`;
      const rows = await (await productionEvents('go_production_events', query, {})).json();
      return eventPage(rows.map(row => ({ ...row, at: new Date(row.at).toISOString() })), limit);
    },
    async productionEventsRemoveWorkspace(workspaceId) {
      await productionEvents('go_production_events', { workspace_id: `eq.${workspaceId}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },
    async productionEventsPrune(before) {
      await productionEvents('go_production_events', { at: `lt.${new Date(before).toISOString()}` }, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },
    close() {}
  };
}

export function supabaseFromEnv(env = process.env) {
  const projectUrl = env.SUPABASE_URL;
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY;
  const storageKey = env.GO_STORAGE_KEY;
  if (!projectUrl && !publishableKey && !storageKey) return null;
  if (!projectUrl) throw new Error('Set SUPABASE_URL to the project URL.');
  return createSupabaseStore({ projectUrl, publishableKey, storageKey });
}

/** The tracking events of a local database, sent to another store (npm run migrate:sqlite). Says how many. */
export async function copyTrackingEvents(db, target) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tracking_events'").get()) return 0;
  let total = 0;
  for (const { workspace } of db.prepare('SELECT DISTINCT workspace FROM tracking_events').all()) {
    const rows = db.prepare('SELECT data FROM tracking_events WHERE workspace = ? ORDER BY created').all(workspace).map(row => JSON.parse(String(row.data)));
    await target.tracking.append(workspace, rows);
    total += rows.length;
  }
  return total;
}

/** The finished workflow runs of a local database, sent to another store (npm run migrate:sqlite). Says how many. */
export async function copyWorkflowRuns(db, target) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'workflow_runs'").get()) return 0;
  let total = 0;
  for (const { workspace } of db.prepare('SELECT DISTINCT workspace FROM workflow_runs').all()) {
    const rows = db.prepare('SELECT data FROM workflow_runs WHERE workspace = ? ORDER BY created_at').all(workspace).map(row => JSON.parse(String(row.data)));
    await target.runs.append(workspace, rows);
    total += rows.length;
  }
  return total;
}

/** The audit log of the agencies of a local database, sent to another store (npm run migrate:sqlite). Says how many. */
export async function copyAuditEntries(db, target) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'agency_audit'").get()) return 0;
  let total = 0;
  for (const { agency } of db.prepare('SELECT DISTINCT agency FROM agency_audit').all()) {
    const rows = db.prepare('SELECT data FROM agency_audit WHERE agency = ? ORDER BY created').all(agency).map(row => JSON.parse(String(row.data)));
    await target.audit.append(agency, rows);
    total += rows.length;
  }
  return total;
}
