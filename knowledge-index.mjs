// Indexação das bases de conhecimento no banco vetorial (go_kb_chunks / kb_chunks).
// Cada trecho guarda o hash do texto que vira embedding: ao salvar de novo, só os trechos novos ou mudados voltam
// à API de embeddings, e os que sumiram são apagados. O servidor roda isto em segundo plano (server.mjs, indexLater)
// e o ciclo periódico retoma o que ficou parado em `pending` há mais de 2 minutos, tenta de novo (a cada 2 minutos)
// as bases que falharam por falta da tabela e indexa os agentes publicados antes do banco vetorial.
import { createHash } from 'node:crypto';
import { agentKnowledgeBase, fuseKnowledge, kbLimits, knowledgeChunks, lexicalCandidates, retrieveKnowledge, smallKnowledge } from './ui/ai-data.js';
import { embeddingModel } from './openai.mjs';

const batchSize = 100;
// An index still `pending` after this long was frozen mid-way (a serverless function, a restart): resume it.
export const staleIndexMs = 2 * 60000;
export const indexMessages = {
  key: 'conecte a OpenAI de quem salvou a base (Visão da agência → Configurações → OpenAI)',
  table: 'migração do banco vetorial não aplicada'
};

// SHA-256 in hex, first 16 characters: enough to tell two versions of a passage apart.
export const chunkHash = text => createHash('sha256').update(String(text)).digest('hex').slice(0, 16);

export async function indexBase({ knowledge, workspace, base, embed }) {
  const chunks = knowledgeChunks([base]);
  const stored = new Map((await knowledge.list(workspace, base.id)).map(row => [row.id, row]));
  const fresh = chunks.map(chunk => ({ chunk, hash: chunkHash(chunk.embedText) })).filter(({ chunk, hash }) => {
    const row = stored.get(chunk.id);
    return !row || row.hash !== hash || row.model !== embeddingModel;
  });
  let model = embeddingModel;
  for (let i = 0; i < fresh.length; i += batchSize) {
    const batch = fresh.slice(i, i + batchSize);
    const result = await embed(batch.map(item => item.chunk.embedText));
    model = result.model || embeddingModel;
    // Each batch is saved as it arrives, so a resumed run starts where this one stopped.
    await knowledge.upsert(workspace, batch.map(({ chunk, hash }, j) => ({
      id: chunk.id, baseId: base.id, sourceId: String(chunk.sourceId), ord: chunk.ord, hash, model, embedding: result.vectors[j]
    })));
  }
  await knowledge.removeBase(workspace, base.id, chunks.map(chunk => chunk.id));
  return { chunks: chunks.length, embedded: fresh.length, model };
}

const waiting = (index, now, olderThan) => index?.status === 'pending' && now - (Date.parse(index.at) || 0) >= olderThan;
// Saved while the vector table did not exist yet (the migration came later): retried at most once per stale window,
// so a table still missing costs one cheap request every 2 minutes, never a retry on every cycle.
const tableMissing = (index, now) => index?.status === 'error' && index.error === indexMessages.table && now - (Date.parse(index.at) || 0) >= staleIndexMs;
// What the rollout left behind and still has a key to pay with. A base with no index and no key waits for the user's
// "Indexar de novo"; an agent published before the index (no `index`) is indexed if it has pasted sources.
const leftBehind = (index, key, now) => Boolean(key) && tableMissing(index, now);
const agentLeftBehind = (agent, now) => Boolean(agent.published.aiKey) && (!agent.published.index || tableMissing(agent.published.index, now))
  && Boolean(agentKnowledgeBase(agent.id, agent.published));

// Bases and published agents waiting for their index, with the key that pays for it.
export function pendingIndexes(state, { now = Date.now(), olderThan = 0 } = {}) {
  return [
    ...(state.knowledgeBases || []).filter(base => waiting(base.index, now, olderThan) || leftBehind(base.index, base.indexKey, now))
      .map(base => ({ kind: 'base', id: base.id, key: base.indexKey || null })),
    ...(state.agents || []).filter(agent => agent.published && (waiting(agent.published.index, now, olderThan) || agentLeftBehind(agent, now)))
      .map(agent => ({ kind: 'agent', id: agent.id, key: agent.published.aiKey || null }))
  ];
}

// What is indexed for an item now: the base (an agent's pasted sources form `agent:<id>`), the object that holds
// its `index`, and a signature of the embedded text to notice edits made while it was being indexed.
export function indexTarget(state, item) {
  let base = null, holder = null;
  if (item.kind === 'base') holder = base = (state.knowledgeBases || []).find(row => row.id === item.id) || null;
  else {
    holder = (state.agents || []).find(row => row.id === item.id)?.published || null;
    base = holder && agentKnowledgeBase(item.id, holder);
  }
  if (!base) return null;
  const signature = chunkHash(knowledgeChunks([base]).map(chunk => `${chunk.id}\n${chunk.embedText}`).join('\n\n'));
  return { base, holder, signature };
}

// Writes the outcome of one run. Returns null when the base (or the agent's published sources) is gone, so the
// server drops any vector written meanwhile; an edit made during the run leaves the index `pending`.
export function settleIndex(state, item, signature, outcome) {
  const target = indexTarget(state, item);
  if (!target) return null;
  if (target.signature !== signature) {
    if (target.holder.index?.status !== 'pending') target.holder.index = { status: 'pending', at: outcome.at };
    return target.holder.index;
  }
  target.holder.index = outcome;
  return outcome;
}

// Vectors of a base that no longer exists. Never fails the caller; without the table (migration not applied)
// there is nothing to remove.
export async function dropVectors(knowledge, workspace, baseId) {
  try { await knowledge?.removeBase(workspace, baseId); }
  catch (problem) { if (problem?.code !== 'knowledge_unavailable') console.error(`Bases de conhecimento (${workspace}): ${problem?.message || problem}`); }
}

export const indexError = problem => problem?.code === 'knowledge_unavailable'
  ? indexMessages.table : String(problem?.message || problem || 'erro desconhecido').slice(0, 300);

// The passages an agent gets for one question. Small knowledge goes whole ('all'). Otherwise the word search covers
// every base and, when some of them are indexed in the current model, one embedding of the question searches those
// ('hybrid'); a vector whose hash no longer matches the passage (edited, not reindexed yet) is ignored. Any failure
// of the embedding or the vector table falls back to the words only ('lexical'), never an error for the client.
export async function searchKnowledge({ knowledge, workspace, state, baseIds = [], agentBase = null, question = '', embed = null }) {
  const bases = [...(state?.knowledgeBases || []).filter(base => baseIds.includes(base.id)), ...(agentBase ? [agentBase] : [])];
  const chunks = knowledgeChunks(bases);
  if (smallKnowledge(chunks)) return { retrieved: retrieveKnowledge(bases, question), mode: 'all' };
  const lexical = lexicalCandidates(chunks, question);
  const words = () => ({ retrieved: fuseKnowledge({ chunks, lexical }), mode: 'lexical' });
  const indexed = bases.filter(base => base.index?.status === 'ready' && base.index.model === embeddingModel).map(base => base.id);
  const text = String(question || '').trim();
  if (!text || !indexed.length || !embed || !knowledge) return words();
  try {
    const { vectors } = await embed([text]);
    const rows = await knowledge.search(workspace, { bases: indexed, embedding: vectors[0], model: embeddingModel, limit: kbLimits.candidates });
    const byId = new Map(chunks.map(chunk => [chunk.id, chunk]));
    const vector = rows.filter(row => byId.has(row.id) && row.hash === chunkHash(byId.get(row.id).embedText) && row.similarity >= kbLimits.minSimilarity)
      .map(({ id, similarity }) => ({ id, similarity }));
    // No usable row (all stale or too far from the question): the passages came from the words alone.
    if (!vector.length) return words();
    return { retrieved: fuseKnowledge({ chunks, lexical, vector }), mode: 'hybrid' };
  } catch {
    return words();
  }
}

// What the agent history keeps about the passages of one reply (an agent with no knowledge at all records no mode).
export const retrievalRun = found => ({
  sources: [...new Set(found.retrieved.map(item => item.title))],
  ...((found.retrieved.length || found.mode !== 'all') && {
    retrieval: found.mode, retrievedChars: found.retrieved.reduce((sum, item) => sum + item.text.length, 0)
  })
});

// The key owner is kept on the server only; the browser sees the index state.
export const withoutIndexKey = base => {
  if (!base || !('indexKey' in base)) return base;
  const { indexKey: _key, ...visible } = base;
  return visible;
};
