# Execuções dos workflows em tabela própria — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tirar as execuções terminadas dos workflows do documento JSONB da subconta e guardá-las em `go_workflow_runs` (Supabase) / `workflow_runs` (SQLite), sem mudar o que as telas mostram.

**Architecture:** Mesmo padrão do rastreamento externo (`tracking-events.mjs`): um módulo puro com as regras (`workflow-runs.mjs`), uma tabela opcional na loja (`store.runs`, erro `runs_unavailable` quando falta), um `drain` que copia para a tabela e só depois tira do documento por `store.change`. O documento guarda só as execuções ativas e contadores pequenos por workflow.

**Tech Stack:** Node 24 (ESM, `node:test`, `node:sqlite`), Supabase Data API (PostgREST), JavaScript puro nas telas.

**Spec:** `docs/superpowers/specs/2026-12-09-execucoes-em-tabela-design.md`

## Global Constraints

- Sem a tabela, o app funciona como hoje, inclusive o teto `if (s.runs.length > 20000)` em `workflow-engine.mjs`.
- Ativas = `Running`, `Waiting`. Terminadas = qualquer outro status (`Completed`, `Failed`, `Removed`, `Canceled`).
- `graph` nunca vai para a tabela.
- Retenção na tabela: 365 dias (`RUNS_DAYS = 365`). Lotes de 500 na gravação; página de até 100 (`RUNS_PAGE = 100`).
- Cursor de página no formato do rastreamento: `<created ISO com ms>_<id>`.
- Tabela ausente: erro com `code: 'runs_unavailable'`, lembrado por 5 minutos.
- Nenhuma execução pode sair do documento antes de estar na tabela.
- Exclusão de contato apaga o `contactId` também na tabela (LGPD).
- HSTS: `Strict-Transport-Security: max-age=31536000`, só com HTTPS, sem `includeSubDomains`/`preload`.
- Textos de tela em português do Brasil; "o graao" no masculino.
- Repositório público: nada de dado real de cliente em teste, commit ou PR.

## Review Focus

1. Execução que termina entre a cópia para a tabela e o `store.change`: só sai do documento o que foi copiado (por `id`); o resto sai no próximo ciclo. Teste em Task 3.
2. Contato excluído com execuções já na tabela e outras ainda ativas: as duas ficam sem `contactId`; `workflowEntered` perde o contato. Teste em Task 3.
3. Workflow sem reentrada cujo histórico já foi para a tabela: o contato continua recusado. Teste em Task 3.
4. Mesma página pedida enquanto execuções saem do documento: a rota devolve ativas do documento + terminadas da tabela sem repetir nem pular (ids iguais aparecem uma vez). Teste em Task 4.
5. Tela de automações com a tabela fora do ar (erro 5xx do Supabase, não "ausente"): o histórico mostra o que está no documento e um aviso, a lista de workflows continua com os números certos. Teste em Task 4.

---

### Task 1: Regras puras das execuções (`ui/workflow-runs-data.js`)

As regras são usadas pelo servidor e pelas telas, então ficam em `ui/`, como `ui/labs-data.js` (importado por `labs-model.mjs`). `workflow-runs.mjs` (Task 3) reexporta o que precisa.

**Files:**
- Create: `ui/workflow-runs-data.js`
- Modify: `server.mjs:219` (lista de estáticos: `['/workflow-runs-data.js','text/javascript; charset=utf-8']` — sem ela a tela dá 404 e trava em "Abrindo…")
- Modify: `ui/automation.js:253-254` (apagar `problem`/`pending` locais e importar `isProblem`/`isActive`)
- Test: `test/workflow-runs.test.mjs`

**Interfaces:**
- Produces:
  - `RUNS_DAYS = 365`, `RUNS_PAGE = 100`
  - `isActive(run): boolean` — status `Running` ou `Waiting`
  - `storedRun(run): object` — cópia sem `graph`, com `created` ISO válido
  - `runPageOptions({ workflowId = '', contactId = '', status = '', before = '', limit = RUNS_PAGE }): { workflowId, contactId, status, cursor: {created,id}|null, limit }` — `status` aceita `''`, `'active'`, `'problem'` ou um status exato; cursor inválido lança `{ status: 400, code: 'BAD_CURSOR' }`
  - `runPageOf(rows, limit): { runs, next }` — igual a `pageOf` do rastreamento
  - `isProblem(run): boolean` — mesma regra de `problem` em `ui/automation.js:253` (mover a regra para cá e importar na tela)
  - `archive(s, rows): void` — para cada run de `rows`: soma em `s.workflowStats[workflowId] = { done, problems, lastAt }`; se o workflow tem `allowReentry === false` e há `contactId`, inclui em `s.workflowEntered[workflowId]` (sem repetir); tira o run de `s.runs` pelo `id`
  - `workflowSummary(s): Map<workflowId, { total, active, review }>` — `total = stats.done + runs do documento`, `active = runs ativas`, `review = stats.problems > 0 || algum run do documento com problema`
  - `localRunsPage(s, query): { runs, next }` — página das execuções do documento, mesma ordem e filtros da tabela (para quando ela falta)

- [ ] **Step 1: Write the failing tests**

```js
test('archive moves finished runs into the counters and out of the document', () => {
  const s = { runs: [run('a', 'Completed', 'w1', 'c1'), run('b', 'Failed', 'w1', 'c2'), run('c', 'Waiting', 'w1', 'c3')], workflows: [{ id: 'w1', allowReentry: false }] };
  archive(s, s.runs.filter(r => !isActive(r)));
  assert.deepEqual(s.runs.map(r => r.id), ['c']);
  assert.equal(s.workflowStats.w1.done, 2);
  assert.equal(s.workflowStats.w1.problems, 1);
  assert.deepEqual(s.workflowEntered.w1.sort(), ['c1', 'c2']);
});
test('workflowSummary matches what the screen counted before, with or without archived runs', () => { /* mesmo conjunto, uma vez todo no documento e outra metade arquivada: total, active e review iguais */ });
test('storedRun drops graph and keeps everything else', () => { assert.equal('graph' in storedRun(run('a', 'Completed', 'w1', 'c1', { graph: {} })), false); });
test('runPageOptions rejects a malformed cursor with 400', () => { assert.throws(() => runPageOptions({ before: 'x' }), { status: 400 }); });
test('localRunsPage pages newest first and filters by workflow, contact and status', () => { /* 7 runs no mesmo instante, limit 3: sem pular nem repetir; status 'problem' filtra Failed */ });
```

- [ ] **Step 2: Run** `node --test test/workflow-runs.test.mjs` — Expected: FAIL (módulo não existe)
- [ ] **Step 3: Implement** `workflow-runs.mjs` com as funções acima. `ui/automation.js` passa a importar `isProblem` daqui (o arquivo da UI já importa módulos da raiz? se não, mover para `ui/workflow-runs-rules.js` e importar dos dois lados — confira como `ui/message-media.js` é importado por `message-media.mjs` e siga igual).
- [ ] **Step 4: Run** `node --test test/workflow-runs.test.mjs` — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "Execuções: regras para guardar fora do documento"`

---

### Task 2: Tabela nos dois bancos

**Files:**
- Create: `supabase/migrations/20261210120000_go_workflow_runs.sql`
- Modify: `supabase/provision-storage.sql` (linha 3 e novo bloco depois do rastreamento, linha ~41)
- Modify: `storage.mjs` (nova `sqliteRuns(db)` junto de `sqliteTracking`, linha ~98; `runs` no retorno SQLite linha ~191 e Supabase linha ~502; nova `copyWorkflowRuns(db, target)` junto de `copyTrackingEvents`, linha ~632)
- Modify: `migrate-sqlite.mjs` (chamar `copyWorkflowRuns`)
- Test: `test/workflow-runs-store.test.mjs`

**Interfaces:**
- Consumes: `storedRun`, `runPageOptions`, `runPageOf`, `isProblem` (Task 1, de `ui/workflow-runs-data.js`)
- Produces: `store.runs` com
  - `append(workspace, rows): Promise<void>` — ignora `id` repetido
  - `page(workspace, query): Promise<{ runs, next }>` — `created_at desc, id desc`
  - `contact(workspace, from, to): Promise<void>` — troca `contact_id` e `data.contactId` de `from` para `to` (`to = ''` apaga)
  - `prune(before): Promise<void>`, `removeWorkspace(workspace): Promise<void>`
  - Supabase: erros de tabela ausente viram `code: 'runs_unavailable'` via `optionalTable('workflow runs', 'runs_unavailable')`

Migração: colunas e índices como na spec (seção "Tabela"), mais a função

```sql
create function public.go_workflow_runs_contact(p_workspace text, p_from text, p_to text) returns void
language sql security invoker set search_path = '' as $$
  update public.go_workflow_runs set contact_id = p_to, data = jsonb_set(data, '{contactId}', to_jsonb(p_to))
  where workspace = p_workspace and contact_id = p_from;
$$;
```

`provision-storage.sql`: `grant select, insert, update, delete` na tabela e `execute` na função para `anon`, com as quatro políticas (read, insert, update, delete) no mesmo formato de `go_tracking_*` (checagem do hash `GO_STORAGE_KEY_SHA256`). Atualizar a lista da linha 3.

- [ ] **Step 1: Write the failing tests** (estilo de `test/tracking-events.test.mjs`)
  - `SQLite: one row per id, separated by sub-account`
  - `SQLite: pages follow the cursor without skipping runs created in the same instant`
  - `SQLite: filters by workflowId, contactId and status ('active' nunca aparece na tabela; 'problem' = Failed ou resultado de erro)`
  - `SQLite: contact(ws, 'c1', '') clears contact_id and data.contactId; contact(ws, 'c1', 'c9') reassigns`
  - `SQLite: prune drops rows older than the date`
  - `Supabase (fetch simulado): append sends batches of 500 with ignore-duplicates; a PGRST205 answer becomes runs_unavailable and is remembered for 5 minutes`
  - `copyWorkflowRuns copies every row to another store and says how many`
- [ ] **Step 2: Run** `node --test test/workflow-runs-store.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement** `sqliteRuns(db)`, o `runs` do Supabase, a migração, o trecho de `provision-storage.sql` e `copyWorkflowRuns`. Filtro `problem` no SQL: `status = 'Failed' or data->'results'` com o mesmo padrão de `isProblem` — no Supabase use coluna gerada `problem boolean` na migração, calculada com a mesma regex (`~`), e no SQLite calcule em JS antes do insert e guarde numa coluna `problem INTEGER`.
- [ ] **Step 4: Run** `node --test test/workflow-runs-store.test.mjs` — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "Execuções: tabela go_workflow_runs e loja nos dois bancos"`

---

### Task 3: Saída do documento, contatos e reentrada

**Files:**
- Create: `workflow-runs.mjs` (`createRunLog({ store })`, no molde de `createTrackingLog`)
- Modify: `server.mjs` (`runWorkflows`, linha ~2351; sweep diário junto de `trackingLog.sweep`, linha ~2554; criar `runLog` junto de `trackingLog`, linha ~1611)
- Modify: `workflow-engine.mjs` (`enroll`, linhas 481-486; mesclagem, linhas 1062-1065)
- Modify: `model.mjs` (exclusão de contato, linhas ~957-962)
- Test: `test/workflow-runs-drain.test.mjs`

**Interfaces:**
- Consumes: `archive`, `isActive`, `storedRun` (Task 1); `store.runs` (Task 2)
- Produces: `createRunLog({ store })` → `{ drain(workspace, state): Promise<void>, read(workspace, query): Promise<{ runs, next, partial?: true }>, sweep(at?: number): Promise<void> }`
  - `state.runsOutbox`: lista de `{ id, from, to }` (exclusão: `to = ''`; mesclagem: `to = keeper`)
  - `drain`: copia terminadas (`append`), aplica cada `runsOutbox` (`contact`), depois `store.change` que chama `archive(s, copiadas)` e remove do `runsOutbox` os `id` aplicados. Tabela ausente: não faz nada e não lança.
  - `read`: `drain` e então página = ativas do documento (filtradas, só na primeira página) + `store.runs.page`; sem tabela, `localRunsPage`; tabela com outro erro: `localRunsPage` + `partial: true`
  - `sweep`: uma vez por dia, `prune(agora − RUNS_DAYS)`

Mudanças no motor e no modelo:
- `enroll` (linha 481): recusa também se `s.workflowEntered?.[workflow.id]?.includes(contactId)` quando `allowReentry === false`.
- Exclusão de contato (`model.mjs`): além do que já faz, `s.runsOutbox.push({ id: uid, from: id, to: '' })` e remove `id` de todas as listas de `s.workflowEntered`.
- Mesclagem (`workflow-engine.mjs:1062`): `s.runsOutbox.push({ id, from: dup.id, to: keeper.id })` e troca `dup.id` por `keeper.id` em `s.workflowEntered`.
- `runWorkflows`: depois de `flushWorkflows(workspace)`, `await runLog.drain(workspace, await store.load(workspace)).catch(e => console.error(\`Execuções (${workspace}): ${e.message}\`))`.
- `hydrateWorkspace`/`blank` (em `model.mjs`): `workflowStats: {}`, `workflowEntered: {}`, `runsOutbox: []` como padrão.

- [ ] **Step 1: Write the failing tests**
  - `drain copies finished runs and only then takes them out; active runs stay`
  - `drain with a failing append leaves the document untouched`
  - `a run that finishes between the copy and the change leaves on the next drain` (Review Focus 1: muda o status dentro de um `store.change` simulado entre append e change)
  - `drain twice does not duplicate rows nor double the counters`
  - `deleting a contact clears it in the table, in active runs and in workflowEntered` (Review Focus 2)
  - `merging contacts moves archived runs to the kept contact`
  - `a contact already archived in a no-reentry workflow is refused again` (Review Focus 3)
  - `without the table nothing changes and the 20000 cap still applies`
  - `sweep runs once per day and drops rows past 365 days`
- [ ] **Step 2: Run** `node --test test/workflow-runs-drain.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement** o descrito em Interfaces.
- [ ] **Step 4: Run** `node --test test/workflow-runs-drain.test.mjs` e `npm test` — Expected: PASS em tudo (os `workflow-*.test.mjs` existentes provam que o motor não mudou)
- [ ] **Step 5: Commit** `git commit -m "Execuções: saem do documento depois de gravadas na tabela"`

---

### Task 4: Rota de histórico, código de rastreio e HSTS

**Files:**
- Create: `routes/workflow-runs.mjs` (no molde de `routes/tracking.mjs`)
- Modify: `server.mjs` (registrar a rota junto de `trackingRoute`, linha ~2856; cabeçalhos junto do CSP, linha ~2855; `json` de erro, linha ~3068)
- Test: `test/workflow-runs-route.test.mjs`, `test/request-id.test.mjs`

**Interfaces:**
- Consumes: `runLog.read` (Task 3)
- Produces:
  - `GET /api/workflows/runs?workspace=&workflowId=&contactId=&status=&before=&limit=` → `{ runs, next, partial? }`; acesso com `workspaceAccess(req, res, id, { modules: ['automation'] })`; cursor inválido → 400 `{ error, code: 'BAD_CURSOR', requestId }`
  - Toda resposta: cabeçalho `X-Request-Id` = `x-vercel-id` da requisição ou 12 hex aleatórios
  - JSON de erro do handler central ganha `requestId`; o `console.error` do erro sem `status` começa com `[<requestId>]`
  - HSTS quando `isVercel` ou `x-forwarded-proto` contém `https`

- [ ] **Step 1: Write the failing tests**
  - `the route lists active runs first, then archived, without repeating an id` (Review Focus 4: uma execução arquivada entre duas páginas)
  - `the route without the table pages the document`
  - `the route with the table failing (500) answers the document with partial: true` (Review Focus 5)
  - `a bad cursor answers 400 with code BAD_CURSOR and requestId`
  - `a user without the automation module gets 403`
  - `every response carries X-Request-Id; x-vercel-id is reused`
  - `HSTS only over https`
- [ ] **Step 2: Run** `node --test test/workflow-runs-route.test.mjs test/request-id.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** os dois testes e `npm test` — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "Execuções: rota de histórico; código de rastreio e HSTS"`

---

### Task 5: Telas e contagens

**Files:**
- Modify: `ui/automation.js` (lista de workflows linha ~279; `history` linha ~345; `overview` linha ~360; aba do workflow linha ~489; histórico geral linha ~528; detalhe `op === 'run'` linha ~1072)
- Modify: `ui/inbox.js:316` (linha do tempo do contato)
- Modify: `ui/screens.js:340` e `agency-model.mjs:1141` (contagem "Fluxos")
- Test: `test/workflow-runs.test.mjs` (casos novos de `workflowSummary` usados pelas telas)

**Interfaces:**
- Consumes: `workflowSummary`, `isProblem`, `isActive` (Task 1); `GET /api/workflows/runs` (Task 4)
- Produces (UI): um cache de páginas por `workspace + filtro` no molde de `feed`/`loadFeed` de `ui/tracking.js` (linhas 15-30 e 209), com redesenho que preserva a rolagem como `redrawTracking`

Comportamento:
- Lista de workflows e aba "Revisar": `workflowSummary(c.s)` em vez do laço sobre `s.runs`.
- Visão geral: "Total de inscrições" = soma de `total` do resumo; "Inscrições ativas" = ativas do documento; "Execuções recentes" = primeira página da rota (10 itens).
- Histórico do workflow e histórico geral: primeira página da rota ao abrir; "Carregar mais" quando `next`; aviso "Mostrando só as execuções recentes: o histórico completo não respondeu." quando `partial`.
- Detalhe "Ver execução": procura o run no cache da página, depois em `c.s.runs`.
- Linha do tempo do contato: primeira página da rota com `contactId`.
- Contagens "Fluxos" (Relatórios e painel da agência): soma de `workflowStats[*].done` + `runs.length`.

- [ ] **Step 1: Write the failing test** `screen totals stay the same after half the runs are archived` (usa `workflowSummary` e a soma do painel)
- [ ] **Step 2: Run** `node --test test/workflow-runs.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement** as telas
- [ ] **Step 4: Verify** `npm test`, `npm run lint`, `npm run typecheck` — Expected: sem falhas. Depois, no navegador (`npm.cmd start`, SQLite local com `GO_DEV_NO_AUTH=1`): criar um workflow, inscrever 3 contatos de teste da Agência Demo, deixar o ciclo rodar e conferir Visão geral, histórico com "Carregar mais", aba Revisar e linha do tempo do contato. Print da tela de histórico como prova.
- [ ] **Step 5: Commit** `git commit -m "Execuções: telas leem o histórico pela rota e os contadores do documento"`

---

### Task 6: Script de passagem, README e PR

**Files:**
- Create: `scripts/runs-drain.mjs` (no molde de `scripts/ledger-backfill.mjs`)
- Modify: `README.md` (seção "Identidade visual e movimento": paleta laranja `#FF6B1A`, brasa `#C2410C`, como em `ui/tokens.css` linhas 15-48; nova seção curta "Execuções dos workflows" com os 5 passos de produção da spec)
- Test: `test/runs-drain-script.test.mjs`

**Interfaces:**
- Consumes: `createRunLog` (Task 3), `store.list()`
- Produces: `node --env-file=.env.local scripts/runs-drain.mjs [--apply]` — sem `--apply`, lista por subconta quantas execuções sairiam e o tamanho atual do documento; com `--apply`, roda `drain` em cada subconta e imprime o total movido. Pode rodar de novo sem duplicar.

- [ ] **Step 1: Write the failing test** `dry run changes nothing; --apply moves every finished run; a second --apply moves zero`
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement** script e README
- [ ] **Step 4: Run** `npm test` — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "Execuções: script de passagem e README atualizado"`
- [ ] **Step 6:** Abrir o PR com o corpo terminando em `Documentação: não se aplica — mudança de armazenamento; as telas mostram o mesmo histórico`, mais os passos de produção da spec. Aplicar a migração em produção só com autorização explícita, um passo de cada vez.
