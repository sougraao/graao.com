# Banco vetorial dos agentes · plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Os agentes de IA buscam a base de conhecimento por significado e por palavras juntos e mandam no máximo 3.000 caracteres de trechos por resposta.

**Architecture:** Os vetores ficam numa tabela fora do documento da subconta (`go_kb_chunks` com pgvector no Supabase, `kb_chunks` no SQLite local), atrás de `store.knowledge`. O texto dos trechos continua no documento e é recortado de novo pelo mesmo `chunkText`. A indexação roda em segundo plano ao salvar a base ou publicar o agente; a busca funde os resultados por posição (RRF) e cai na busca por palavras em qualquer falha.

**Tech Stack:** Node 24 (ESM, `node:test`, `node:sqlite`), Supabase Data API (PostgREST) com pgvector, OpenAI Embeddings API (`text-embedding-3-small`, 512 dimensões).

**Spec:** `docs/superpowers/specs/2026-11-30-banco-vetorial-agentes-design.md`

## Global Constraints

- Construir **depois do merge do PR #29** (remove o AI Gateway), num branch saído do `main` com ele: `openai.mjs` sem `gateway`, conexões `{ apiKey, model, request }`.
- Modelo de embedding: `text-embedding-3-small` com `dimensions: 512`; preço US$ 0,02 por 1 milhão de tokens de entrada.
- Orçamento por resposta: no máximo **3.000 caracteres** e **6 trechos**; **20 candidatos** por busca; RRF com **k = 60**; trechos só da busca vetorial entram com semelhança **≥ 0,30**.
- Base pequena: se tudo (bases do agente + fontes coladas no agente) cabe em 3.000 caracteres, vai tudo, sem chamada de embedding.
- Lotes de no máximo **100** textos por chamada de embeddings. Retomar indexação parada há mais de **2 minutos**.
- Texto que vira embedding: `Base: <nome> · Fonte: <título>\n` (+ `<pergunta>\n` nas fontes `faq`) + texto do trecho.
- Toda mensagem visível em português do Brasil e espanhol latino (`ui/locales/pt.js` e `es.js`), graao sempre no masculino.
- `ui/` é a fonte; ao final de cada tarefa que mexe em `ui/`, rodar `node scripts/sync-public.mjs`.
- Sem chave, sem tabela ou com erro da API: busca por palavras, nunca erro para o cliente final.

## Review Focus

1. Base editada depois de indexada (trecho mudou, índice ainda velho): o resultado vetorial com `hash` diferente é descartado, nunca entra texto velho. Teste na Tarefa 5.
2. Migração não aplicada no Supabase (`PGRST205`/`42P01`): a base mostra "migração do banco vetorial não aplicada" e o agente responde pela busca por palavras. Teste na Tarefa 2 e na Tarefa 5.
3. Função congelada no meio da indexação (`index.status` preso em `pending`): o ciclo periódico retoma depois de 2 minutos. Teste na Tarefa 4.
4. Quem salvou a base perdeu acesso ou desconectou a OpenAI: `index.status = 'error'` com a mensagem, e **Indexar de novo** com a sessão de quem clica resolve. Teste na Tarefa 4.
5. Excluir base, agente ou subconta: os vetores somem junto (`removeBase`, `removeWorkspace`). Teste na Tarefa 4.

---

### Task 1: Recorte e fusão (funções puras)

**Files:**
- Modify: `ui/ai-data.js` (`kbLimits`, `retrieveKnowledge`, novas funções)
- Create: `test/knowledge-retrieval.test.mjs`

**Interfaces:**
- Produces:
  - `kbLimits.retrievalChars = 3000`, `kbLimits.retrievalPassages = 6`, `kbLimits.candidates = 20`, `kbLimits.minSimilarity = 0.3`
  - `knowledgeChunks(bases) -> Array<{ id, baseId, sourceId, ord, base, title, text, embedText }>`; `id = \`${baseId}:${sourceId}:${ord}\``; `bases` no formato de `state.knowledgeBases` (fontes com `id`, `kind`, `title`, `text`, `question?`).
  - `agentKnowledgeBase(agentId, draft) -> { id: \`agent:${agentId}\`, name: draft.name, sources }` com as fontes coladas (`draft.knowledge`), `id` de fonte `k${i}`, `kind: 'text'`; `null` se não houver fontes.
  - `lexicalCandidates(chunks, question, limit = kbLimits.candidates) -> chunks[]` (pontuação de hoje, só os com pontuação > 0).
  - `fuseKnowledge({ chunks, lexical, vector, budget, max, minSimilarity }) -> Array<{ base, title, text }>`; `vector` é `Array<{ id, similarity }>` já filtrado pelo chamador (a comparação de `hash` com `chunkHash`, da Tarefa 4, acontece em `searchKnowledge`, Tarefa 5).
  - `smallKnowledge(chunks, budget = kbLimits.retrievalChars) -> boolean`.
  - `retrieveKnowledge(bases, question)` passa a ser: base pequena → tudo; senão `fuseKnowledge` só com `lexicalCandidates`. Sem a regra antiga de mandar os primeiros trechos quando nada combina.

- [ ] **Step 1: Escrever os testes que falham** em `test/knowledge-retrieval.test.mjs`:
  - `knowledgeChunks` gera ids `b1:s1:0`, `b1:s1:1` para uma fonte de 2.000 caracteres e `embedText` começando com `Base: Clínica · Fonte: Preços\n`; fonte `faq` inclui a pergunta na segunda linha.
  - `fuseKnowledge` com lexical `[A, B]` e vector `[{id:C, similarity:0.8}, {id:A, similarity:0.5}]`: A primeiro (está nas duas listas), depois C e B pela pontuação RRF (k=60).
  - Trecho só vetorial com `similarity: 0.29` fica de fora; com `0.30` entra.
  - Orçamento: 10 trechos de 900 caracteres → no máximo 3 entram (2.700 ≤ 3.000) e nunca mais de 6.
  - `smallKnowledge` true com 2.900 caracteres no total, false com 3.100.
  - `retrieveKnowledge` sem nenhuma palavra em comum numa base grande devolve `[]`.
- [ ] **Step 2:** `node --test test/knowledge-retrieval.test.mjs` → FAIL (funções não exportadas).
- [ ] **Step 3:** Implementar em `ui/ai-data.js`. RRF: `score = Σ 1 / (60 + posição)` com posição começando em 1 em cada lista; empate pela ordem da lista lexical.
- [ ] **Step 4:** `node --test test/knowledge-retrieval.test.mjs` → PASS; `node --test test/workflow-conversation-ai.test.mjs` → PASS (a busca por palavras do PR #30 continua achando "Clareamento dental").
- [ ] **Step 5:** `node scripts/sync-public.mjs` e commit `feat(ia): recorte e fusão da busca na base de conhecimento`.

### Task 2: Tabela de vetores (`store.knowledge`)

**Files:**
- Create: `supabase/migrations/20261201120000_go_kb_chunks.sql`
- Modify: `supabase/provision-storage.sql` (acesso do servidor à tabela e à função, como `go_tracking_events`)
- Modify: `storage.mjs` (`sqliteKnowledge(db)`, `knowledge` no `createSqliteStore` e no `createSupabaseStore`)
- Modify: `account-purge.mjs:48` (`await store.knowledge?.removeWorkspace?.(id);`)
- Create: `test/knowledge-store.test.mjs`

**Interfaces:**
- Produces `store.knowledge` (mesma forma nos dois bancos, todos `async`):
  - `list(workspace, baseId) -> Array<{ id, hash, model }>`
  - `upsert(workspace, rows)` com `rows: Array<{ id, baseId, sourceId, ord, hash, model, embedding: number[] }>`
  - `removeBase(workspace, baseId, keepIds = [])` apaga os trechos da base que não estão em `keepIds`
  - `search(workspace, { bases, embedding, model, limit }) -> Array<{ id, baseId, hash, similarity }>` por cosseno decrescente, só linhas do mesmo `model`
  - `removeWorkspace(workspace)`
  - Tabela ausente no Supabase: lança erro com `code: 'knowledge_unavailable'` (via `optionalTable`).
- Migração: `create extension if not exists vector with schema extensions;` tabela `public.go_kb_chunks (workspace text, id text, base_id text, source_id text, ord int, hash text, model text, embedding extensions.vector(512), updated_at timestamptz default now(), primary key (workspace, id))`, índice `hnsw (embedding extensions.vector_cosine_ops)`, índice `(workspace, base_id)`, RLS ligada e só `service_role` com `select, insert, update, delete`; função `public.go_kb_search(p_workspace text, p_bases text[], p_embedding extensions.vector, p_model text, p_limit int)` `security invoker`, `search_path = ''`, devolvendo `id, base_id, hash, similarity` com `1 - (embedding <=> p_embedding)`. Cabeçalho com o mesmo aviso de `20261124030000_go_tracking_events.sql` (app funciona sem ela; rodar de novo `provision-storage.sql`).
- SQLite: `kb_chunks (workspace, id, base_id, source_id, ord, hash, model, embedding BLOB, PRIMARY KEY (workspace, id)) STRICT`; vetor gravado como `Float32Array`; `search` calcula o cosseno em JavaScript.
- Supabase: vetor enviado como texto `'[0.1,0.2,...]'`; `upsert` com `on_conflict: 'workspace,id'` e `Prefer: resolution=merge-duplicates,return=minimal`, em lotes de 500.

- [ ] **Step 1: Testes que falham** (SQLite em memória, `createSqliteStore(':memory:')`):
  - `upsert` de 3 trechos de duas bases, `search` com o vetor do trecho 2 devolve o trecho 2 primeiro com `similarity` ≈ 1 e respeita `bases` e `model`.
  - `removeBase(ws, 'b1', ['b1:s1:0'])` apaga só os outros trechos de `b1`; `removeWorkspace` apaga tudo da subconta e nada de outra.
  - Supabase com `request` falso respondendo `404 {code:'PGRST205'}`: `search` lança `code === 'knowledge_unavailable'`.
  - Supabase com `request` falso: `search` chama `rpc/go_kb_search` com `p_embedding` em texto `[...]` e `p_bases` como lista.
  - `account-purge` remove os vetores da subconta apagada (estender o teste existente de purge, se houver; senão, novo caso aqui).
- [ ] **Step 2:** `node --test test/knowledge-store.test.mjs` → FAIL.
- [ ] **Step 3:** Implementar `sqliteKnowledge(db)` ao lado de `sqliteTracking`, o bloco `knowledge` do Supabase ao lado de `tracking`, a migração, o `provision-storage.sql` e o `account-purge.mjs`.
- [ ] **Step 4:** `node --test test/knowledge-store.test.mjs test/tracking-events.test.mjs` → PASS.
- [ ] **Step 5:** Commit `feat(ia): tabela de vetores das bases de conhecimento`.

### Task 3: Chamada de embeddings e custo

**Files:**
- Modify: `openai.mjs` (exportar `openAIEmbeddings`)
- Modify: `ui/ai-data.js` (`modelPrices` com `['text-embedding-3-small', 0.02, 0]`; `usageKinds` com `['kb-index', 'Bases de conhecimento (indexação)']`)
- Modify: `ui/locales/pt.js`, `ui/locales/es.js` (rótulo do tipo de uso)
- Test: `test/knowledge-retrieval.test.mjs` (preço) e novo caso em `test/knowledge-store.test.mjs` ou arquivo próprio `test/openai-embeddings.test.mjs`

**Interfaces:**
- Produces: `export const embeddingModel = 'text-embedding-3-small'`, `export const embeddingDimensions = 512`, `openAIEmbeddings(inputs: string[], { apiKey, request, onUsage }) -> Promise<{ vectors: number[][], model }>`; POST `/embeddings` com `{ model, input, dimensions: 512 }`, vetores na ordem de `index`; `onUsage({ model, usage: { input_tokens: usage.prompt_tokens, output_tokens: 0 } })`. Erros com as mesmas mensagens de `openAIRequest`. Até 100 entradas por chamada (lança se vier mais).

- [ ] **Step 1: Testes que falham:** `request` falso recebe `dimensions: 512` e o modelo; respostas fora de ordem voltam ordenadas; `onUsage` recebe os tokens; `usageCost('text-embedding-3-small', 1_000_000, 0) === 0.02`; 101 entradas lança.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar reaproveitando `openAIRequest` (timeout 30 s, problema "Não foi possível indexar a base agora. Tente novamente.").
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5:** `node scripts/sync-public.mjs` e commit `feat(ia): embeddings da OpenAI e preço no uso de IA`.

### Task 4: Indexação em segundo plano

**Files:**
- Create: `knowledge-index.mjs`
- Modify: `ai-model.mjs` (`editKnowledgeBase`: `create`/`save` marcam `index: { status: 'pending', at }` e guardam `indexKey` vindo do servidor; `delete` devolve a base apagada para o servidor limpar os vetores)
- Modify: `routes/agents.mjs` (passa `indexKey` da sessão em `kb-create`/`kb-save`, como `aiKey` na publicação; nova operação `kb-index` = "Indexar de novo" com a sessão de quem clica; agendar `indexLater`; em `kb-delete` e `delete` de agente, `store.knowledge.removeBase`)
- Modify: `agent-model.mjs` (`publish` marca `published.index = { status: 'pending', at }` quando há fontes coladas)
- Modify: `server.mjs` (criar `indexLater(workspace)` com `inBackground`; em `runWorkflows`, **antes** do retorno antecipado, `resumeKnowledgeIndex(workspace, state)`; injeção `embedTexts` em `makeServer`, padrão `openAIEmbeddings`)
- Create: `test/knowledge-index.test.mjs`

**Interfaces:**
- Consumes: `knowledgeChunks`, `agentKnowledgeBase` (Task 1); `store.knowledge` (Task 2); `openAIEmbeddings`, `embeddingModel` (Task 3).
- Produces:
  - `indexBase({ knowledge, workspace, base, embed }) -> Promise<{ chunks: number, embedded: number, model }>`: recorta, compara `chunkHash(embedText)` (SHA-256 em hex, 16 primeiros caracteres, exportado daqui) com `knowledge.list`, chama `embed` só para os novos ou mudados em lotes de 100, `upsert`, `removeBase(workspace, base.id, idsAtuais)`.
  - `pendingIndexes(state, now) -> Array<{ kind: 'base' | 'agent', id, key }>`: bases e agentes publicados com `index.status === 'pending'` (todos, quando chamados logo após salvar; os com `at` mais velho que 2 minutos, no ciclo periódico).
  - Estados gravados: `{ status: 'pending', at }`, `{ status: 'ready', chunks, model, at }`, `{ status: 'error', error, at }`. Mensagens de erro: `'conecte a OpenAI de quem salvou a base (Visão da agência → Configurações → OpenAI)'`, `'migração do banco vetorial não aplicada'`, ou a mensagem da OpenAI.
  - `indexKey` e a chave do agente (`published.aiKey`, do PR #28) resolvem a conexão por `keyConnection`, como os fluxos.
  - Uso cobrado com `meter.charge(state, 'kb-index', '')`.

- [ ] **Step 1: Testes que falham** (`makeServer` com `dbPath: ':memory:'`, `allowLocalAccess: true` e `embedTexts` falso que conta chamadas e devolve vetores determinísticos):
  - Criar base com 2 fontes → `index.status` vai de `pending` a `ready` com `chunks` certo; `embedTexts` chamado uma vez.
  - Salvar de novo mudando uma fonte → só os trechos dessa fonte voltam ao `embedTexts`.
  - `index` em `pending` com `at` de 3 minutos atrás é retomado por `runWorkflows`; com 1 minuto, não.
  - `embedTexts` lançando "A OpenAI recusou a chave…" → `status: 'error'` com a mensagem; `kb-index` depois com `embedTexts` bom → `ready`.
  - Excluir a base → `store.knowledge.list` vazio para ela; excluir o agente → vetores de `agent:<id>` somem.
  - Publicar agente com fontes coladas → `published.index` vira `ready` e os vetores ficam em `agent:<id>`.
  - O livro de uso tem uma linha `kind: 'kb-index'`.
- [ ] **Step 2:** `node --test test/knowledge-index.test.mjs` → FAIL.
- [ ] **Step 3:** Implementar `knowledge-index.mjs`, as mudanças de modelo, rota e servidor.
- [ ] **Step 4:** `node --test test/knowledge-index.test.mjs test/ai-*.test.mjs test/agent*.test.mjs` → PASS.
- [ ] **Step 5:** Commit `feat(ia): indexação das bases de conhecimento em segundo plano`.

### Task 5: Busca híbrida na resposta

**Files:**
- Modify: `knowledge-index.mjs` (`searchKnowledge`)
- Modify: `agent-model.mjs` (`agentPreview` e `agentWorkflowRequest` deixam de buscar: devolvem `knowledge: { baseIds, agentBase, question }` e `retrieved: []`; `agentBase` = `agentKnowledgeBase(agentId, draft)` com `index` = `agent.published.index`; o teste usa o rascunho, o bot e as automações a versão publicada)
- Modify: `agent-ai.mjs` (`agentInstructions` não põe mais `JSON.stringify(draft.knowledge)`; as fontes coladas chegam em `retrieved`)
- Modify: `routes/agents.mjs` (teste do agente), `server.mjs` (`workflowAIStep` e `voiceAgentReply`): antes de `generateAgentReply`, `request.retrieved = (await searchKnowledge(...)).retrieved`
- Modify: `agent-model.mjs` `recordAgentRun` aceita `retrieval` e `retrievedChars`
- Create: `test/knowledge-search.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `searchKnowledge({ knowledge, workspace, state, baseIds, agentBase, question, embed }) -> Promise<{ retrieved: Array<{ base, title, text }>, mode: 'hybrid' | 'lexical' | 'all' }>`:
  1. bases = as de `baseIds` + `agentBase` (pode ser `null`); no teste com rascunho mudado, os trechos do agente com `hash` diferente caem fora da parte vetorial e seguem na lexical;
  2. `smallKnowledge` → `mode: 'all'`, sem `embed`;
  3. só usa o vetor se todas as bases têm `index.status === 'ready'` com `model === embeddingModel` e `embed` existe; senão `mode: 'lexical'`;
  4. vetor: `embed([question])`, `knowledge.search(..., limit: 20)`, descartar resultados cujo `hash` ≠ `chunkHash` do trecho atual, `fuseKnowledge`;
  5. qualquer erro nos passos 3–4 → `mode: 'lexical'` com `fuseKnowledge` só lexical.
  O teste do agente usa a sessão de quem testa; o bot e as automações usam a conexão que `workflowAIStep` já resolve; o Voice AI, a de `voiceAgentReply`.

- [ ] **Step 1: Testes que falham** com um `embed` falso que mapeia palavras a conceitos (dicionário de sinônimos do teste: preço/valor/custa/quanto → mesmo eixo; clareamento/clarear/branquear → outro; horário/abre/funciona → outro):
  - Pergunta "Qual o valor para branquear os dentes?" numa base com "Preços: o clareamento custa R$ 800" e "Horários" acha o trecho de preço (a busca só por palavras não acharia).
  - Conjunto de 20 perguntas (sinônimos e fora da base) em `test/fixtures/knowledge-eval.json`: com `mode: 'hybrid'`, o trecho esperado entra em pelo menos 18; perguntas fora da base não recebem trecho nenhum.
  - Trecho com `hash` velho no índice não entra (Review Focus 1).
  - `store.knowledge.search` lançando `knowledge_unavailable` → `mode: 'lexical'` e resposta normal (Review Focus 2).
  - Base pequena → `mode: 'all'` e `embed` não é chamado.
  - Nenhum `retrieved` passa de 3.000 caracteres nem de 6 trechos.
  - `agentInstructions` com fontes coladas não contém o JSON das fontes.
  - Servidor: bot do WhatsApp com base indexada grava `agentRuns[0].retrieval === 'hybrid'`.
- [ ] **Step 2:** `node --test test/knowledge-search.test.mjs` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → tudo PASS.
- [ ] **Step 5:** Commit `feat(ia): agentes buscam a base por significado e por palavras`.

### Task 6: Tela, documentação e verificação

**Files:**
- Modify: `ui/agent-hub.js` (`knowledgeList` e a página da base mostram o estado do índice; botão **Indexar de novo** com `data-kb-index` que chama `/api/ai/kb-index`)
- Modify: `ui/agents.js` (aba Atividade mostra "Busca por significado" / "Busca por palavras" / "Base inteira" por execução)
- Modify: `ui/locales/pt.js`, `ui/locales/es.js`
- Create ou modify: artigo em `docs-site/src/content/docs/ia/` sobre bases de conhecimento (modelo `_modelo.mdx`), linha em `comece-aqui/novidades.mdx`, `docs-site/cobertura.json`, `npm run docs:secoes`, prints da Agência Demo com `npm run docs:midia -- enviar`
- Test: casos em `test/knowledge-index.test.mjs` para o HTML do cartão (estado `ready`, `pending`, `error`)

**Interfaces:**
- Consumes: `index` das bases e `retrieval` das execuções (Tasks 4–5).
- Textos fixados pelo spec: "Indexada · {n} trechos · busca por significado", "Indexando…", "Busca por palavras · {motivo}", botão "Indexar de novo".

- [ ] **Step 1:** Teste que falha para os três estados do cartão.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar tela e traduções; `node scripts/sync-public.mjs`.
- [ ] **Step 4:** `npm test`, `npm run docs:test` → PASS. Na demo local (`graao-demo`), criar uma base, ver "Indexando…" virar "Indexada" (com `embedTexts` falso no roteiro da demo ou chave de teste), testar o agente com uma pergunta por sinônimo e conferir a Atividade. Print de cada passo para o artigo.
- [ ] **Step 5:** Commit `feat(ia): estado do índice nas bases e artigo da central de ajuda`, abrir o PR com o aviso da migração no corpo (aplicar `go_kb_chunks` e rodar de novo `provision-storage.sql`).
