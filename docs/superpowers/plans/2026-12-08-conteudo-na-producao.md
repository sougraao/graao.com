# Conteúdo automático dentro de Produção, Automações e Marca — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tirar a aba Marketing → Conteúdo automático e o quadro de cards: o conteúdo vira demanda do fluxo "Post para redes" em Produção, as automações vivem só em Automações (receitas) e o perfil de conteúdo mora na Marca.

**Architecture:** Um arquivo novo, `content-demands.mjs`, é a ponte entre o conteúdo e a Produção (achar o fluxo e as etapas, abrir demanda com `content`, gravar o texto e a legenda, linhas para a revisão da semana). `production-model.mjs` exporta as portas que a ponte usa e dispara o gatilho geral `demand_moved`. `content-model.mjs` troca cards por demandas em pesquisa, copy, ajuste, arte e comandos; as opções que eram do perfil passam a vir da configuração das ações do fluxo. `content-migrate.mjs` leva uma vez cards, voz e automações para o lugar novo, chamado no começo de `execute()` (sempre caminho de escrita). Na tela, `ui/content-brand.js` (seção Conteúdo da Marca) e `ui/content-production.js` (faixa da pesquisa, "Texto do post", números) substituem `ui/content-studio.js`.

**Tech Stack:** Node 24 ESM, `node:test`, HTML em template strings, CSS puro; `public/` é cópia de `ui/` (`node scripts/sync-public.mjs`); docs em Astro/Starlight (`docs-site/`).

**Spec:** `docs/superpowers/specs/2026-12-08-conteudo-na-producao-design.md`

## Global Constraints

- Nada é postado sozinho; só a pessoa aprova (aprovar o texto = mover da etapa do texto para a seguinte); nada inventado (fonte e data em toda pauta; números só da pessoa); "Comenta PALAVRA" só com material cadastrado; texto de fora é dado, não instrução; nada é apagado (cards antigos ficam no estado com `migratedTo`).
- Nenhuma tela, menu ou quadro novo. Sai a aba `content` de `marketingTabs`; `#marketing/content` abre `#production`.
- Pesquisa: no máximo `maxIdeas` demandas por rodada (padrão 3, de 0 a 5), só com calor ≥ `ideaHeat` (padrão 70); pauta igual (`topicKey`) a demanda de conteúdo aberta ou criada há ≤ 14 dias não vira de novo.
- Prazo da demanda nova: o que faz a etapa de entrada vencer amanhã às 10:00 no fuso da subconta (`stepDeadlines`); no "Post para redes" de fábrica, hoje + 9 dias às 10:00.
- A legenda mora só no post ligado (`socialPosts.summary`); gancho, slides, tese, fontes, avisos e o resto ficam em `demand.content`.
- Imagem paga: a ação `content_art` decide (`images`: `none` | `cover` | `all`, padrão `none`). Sai `art.paidAuto` do perfil.
- Ator das automações nas demandas: `CONTENT_ACTOR = { id: 'Conteúdo automático', name: 'Conteúdo automático', admin: false }`.
- Código da demanda substitui o número do card: o chat e o MCP aceitam `D-0042`, `0042`, `42` e o id.
- Textos em português do Brasil; "o graao" no masculino; prints só da Agência Demo local.
- Toda mudança visível com artigo em doc.graao.com no mesmo PR (CLAUDE.md): artigo, linha em novidades, prints pelo `docs:midia`, `docs:catalogo`, `docs:secoes`, `cobertura.json`.

## Review Focus

- **Fluxo de post renomeado ou mexido pela agência** (sem `post-design`, etapas em outra ordem): `contentPlan` cai para a posição; se faltar etapa, a rodada para com "o fluxo X não tem a etapa Y" em vez de mover para o lugar errado. Teste na Task 2.
- **Demanda de post manual entrando em Design:** a automação de arte pula (`skip`), não dá erro nem gera imagem. Teste na Task 5.
- **Migração interrompida no meio** (o planejador cheio, 3.000 posts): os cards já levados ficam com `migratedTo`, o resto tenta de novo no próximo comando, nenhum card vira duas demandas. Teste na Task 7.
- **Pessoa só com Marketing (sem Produção)** pedindo "aprovo o texto" pelo chat: recusa clara de permissão, nada muda. Teste na Task 11.
- **Demanda de conteúdo arrastada para trás** (Design → Pauta) e depois para a frente de novo sem texto: a regra "sem texto não avança" vale pela etapa do texto guardada, não pela origem. Teste na Task 1.

---

### Task 1: Produção — gatilho "Demanda mudou de etapa" e portas para o conteúdo

**Files:**
- Modify: `production-model.mjs` (exports novos; `moveDemand` emite e aplica a regra do texto; `reconcileDemands` emite), `model.mjs:649` (passar `run` ao `productionCommand`) e onde chama `reconcileDemands` (passar `run`), `workflow-engine.mjs:452` (match), `ui/workflow-data.js` (gatilho novo, fontes `productionFlows` e `productionSteps`; sai `content_card_moved`)
- Test: `test/production-demand-moved.test.mjs` (novo)

**Interfaces:**
- Produces (de `production-model.mjs`):
  - `openDemand(s, data, ctx) → string` — o `createDemand` atual exportado (ctx: `{ add, now, uid, workspace, person, run? }`; `data.quiet === true` não avisa a vez).
  - `moveDemandTo(s, demand, toStepId, note, ctx) → string` — `moveDemand` com `from = demand.stepId`.
  - `noteDemand(s, demand, note, ctx)` — entrada de histórico `{ from: stepId, to: stepId, note }` e `touch`.
  - `postOf(s, demand) → post | undefined` (o `linkedPost` atual).
  - `setPostCaption(s, demand, caption, ctx) → boolean` — troca o `summary` do post ligado por `postCommand` (mantém o resto de `postData`); `false` se não há post ou se ele já saiu (`published`/`in_progress`).
  - `contentHasText(s, demand) → boolean` — algum slide com título ou texto em `demand.content.slides`, ou `summary` não vazio no post ligado.
  - Evento `demand_moved` com ctx `{ contactId: '', demandId, code, title, flowId, from, to, fromName, toName }`, emitido depois de toda mudança de etapa (comando, automação e publicação em `reconcileDemands`).
- Produces (de `ui/workflow-data.js`): fontes `productionFlows` (`[id, nome]` dos fluxos não arquivados) e `productionSteps` (`[stepId, 'Fluxo · Etapa']` de todos os fluxos não arquivados); gatilho `{ type: 'demand_moved', label: 'Demanda mudou de etapa' }` com campos `flowId` (ref productionFlows, vazio "Qualquer fluxo"), `from` e `to` (ref productionSteps, vazio "Qualquer etapa"), no grupo de gatilhos da Produção (criar o grupo "Produção" se não existir).

- [ ] **Step 1: Testes que falham** — em `test/production-demand-moved.test.mjs`, com o `workspace()` de `test/production-post.test.mjs` (fluxos de fábrica + conta) e um fluxo ativo com gatilho `demand_moved`:
  - `test('mover uma demanda dispara "Demanda mudou de etapa" com as etapas de origem e destino')`: `demand-move` de `post-pauta` para `post-redacao` cria um run do fluxo cujo trigger tem `{ to: 'post-redacao' }`; o ctx do run tem `code: 'D-0001'`, `fromName: 'Pauta'`, `toName: 'Redação'`; um fluxo com `{ to: 'post-design' }` não roda; `{ flowId: 'flow-general' }` não roda.
  - `test('a publicação do post também dispara o gatilho')`: o post ligado publicado (via `reconcileDemands`, como em `production-post.test.mjs`) emite `to: 'post-publicado'`.
  - `test('demanda de conteúdo sem texto não passa da etapa do texto')`: demanda com `content: { textStep: 'post-redacao', slides: [] }` e post sem `summary`; mover `post-redacao` → `post-design` dá 409 /ainda não tem texto/; Pauta → Redação passa; com um slide `{ title: 'Capa' }` passa; arrastada de volta para `post-pauta` e de novo para a frente sem texto (slides esvaziados) recusa de novo.
  - `test('as portas da Produção para o conteúdo')`: `openDemand` devolve id e cria o post; `setPostCaption` troca o `summary` e devolve `true`; com o post publicado devolve `false`; `noteDemand` acrescenta 1 linha ao histórico sem mudar a etapa.
  - `test('o catálogo tem o gatilho novo e não tem mais o de card')`: `triggerSpec('demand_moved')` existe com os campos `flowId`, `from`, `to`; `triggerSpec('content_card_moved')` é `undefined`.

- [ ] **Step 2: Rodar e ver falhar** — `node --test test/production-demand-moved.test.mjs` → FAIL (`openDemand` não exportado; nenhum run).

- [ ] **Step 3: Implementar** — exports acima em `production-model.mjs`; em `moveDemand`, antes de `movePost`: se `demand.content?.textStep` e o índice do destino > índice da etapa do texto e `!contentHasText(s, demand)`, `fail('Esta demanda de conteúdo ainda não tem texto. Escreva o texto ou peça para a IA escrever antes de seguir.', 409)`; depois do `touch`, `ctx.run?.(s, 'demand_moved', {...})`. `productionCommand(s, command, { add, now, uid, workspace, run })` repassa `run` no ctx. Em `workflow-engine.mjs`: `case 'demand_moved': return (!c.flowId || c.flowId === ctx.flowId) && (!c.from || c.from === ctx.from) && (!c.to || c.to === ctx.to);` (o `content_card_moved` sai). Gatilho sem contato, como o `content_radar_ready`.

- [ ] **Step 4: Rodar e ver passar** — `node --test test/production-demand-moved.test.mjs test/production-*.test.mjs` → PASS (os testes de Produção existentes continuam passando).

- [ ] **Step 5: Commit** — `git add production-model.mjs model.mjs workflow-engine.mjs ui/workflow-data.js test/production-demand-moved.test.mjs && git commit -m "feat(producao): gatilho Demanda mudou de etapa e portas para o conteúdo"`

---

### Task 2: Ponte conteúdo ↔ demanda (`content-demands.mjs`)

**Files:**
- Create: `content-demands.mjs`
- Modify: `ui/content-data.js` (as duas funções puras que a tela também usa: `contentConfig` e `contentStepsOf`)
- Test: `test/content-demands.test.mjs` (novo)

**Interfaces:**
- Consumes: Task 1 (`openDemand`, `moveDemandTo`, `noteDemand`, `postOf`, `setPostCaption`, `contentHasText`).
- Produces:
  - `CONTENT_ACTOR` (ver Global Constraints).
  - Em `ui/content-data.js` (puras, servem ao servidor e à tela): `contentConfig(s, key) → object` — o `config` do primeiro passo `content_research` / `content_write` / `content_art` do fluxo com `contentFlow === key` (`research`, `write`, `art`), mesmo desligado; `{}` se não houver. `contentStepsOf(flows, config) → { flowId, entry, text, art, after } | { problem }` com os ids, pela regra abaixo; `contentPlan` é ela com os objetos de fluxo e etapa no lugar dos ids.
  - `contentPlan(s, config = {}) → { flow, entry, text, art, after } | { problem: string }` — `config: { flowId, entryStep, textStep, artStep, afterStep }`. Fluxo: `config.flowId` se for `kind: 'post'` e não arquivado; senão `flow-post` se ativo; senão o primeiro fluxo de post ativo; nenhum → `{ problem: 'nenhum fluxo de post na Produção desta subconta' }`. Cada etapa: o id da config se existir no fluxo; senão o id de fábrica (`post-pauta`, `post-redacao`, `post-design`, `post-revisao`) se existir; senão a posição 0, 1, 2, 3 entre as etapas antes da primeira com marca. Faltou → `{ problem: \`o fluxo "${flow.name}" não tem a etapa ${rótulo}\` }` com rótulos "de entrada", "do texto", "da arte", "depois da arte".
  - `contentDue(flow, entryStepId, nowMs, zone) → string` (ISO UTC) — a data `due` às 10:00 locais em que `stepDeadlines(flow, due, zone)[entryStepId]` cai amanhã às 10:00.
  - `contentDemandOf(s, ref) → demand` — por id, `D-0042`, `0042`, `42` ou número; só demandas com `content`; senão `fail('Demanda de conteúdo não encontrada.', 404)`.
  - `cleanContent(prior, d, studio) → object` — os campos de texto do post validados (o `postFields` atual de `content-model.mjs`, mudado para cá): `title, format, goal, thesis, hook, hooks, slides, sources, word, material`; o `caption` sai à parte, não fica em `content`.
  - `openContentDemand(s, { title, briefing, content, config, stepId? }, ctx) → demand` — `openDemand` no `plan.entry` (ou `stepId`), `due: contentDue(...)`, `quiet: true`, depois `demand.content = { origin, ai: true, textStep: '', writtenAt: '', adjustments: [], checks: [], pranchetaId: '', personCover: null, results: null, ...content }`.
  - `writeContentText(s, demand, fields, ctx) → { captionSaved: boolean }` — `cleanContent` + `voiceIssues` em `content.checks` + `setPostCaption` quando vier `caption`; sem post ligado, `noteDemand(..., 'crie o post de novo para receber a legenda')`.
  - `contentRows(s) → Array<{ number, title, hook, format, column, postedAt, link, results, created, updated, movedAt, radarId }>` — demandas de conteúdo e cards antigos sem `migratedTo`, no formato que `weeklyReview` e `provenHooks` (`ui/content-data.js`) já leem: `number` = código da demanda; `column` = `ideas` (etapa de entrada), `review` (etapa do texto), `approved` (etapa da arte), `ready` (depois da arte até antes de Publicado), `posted` (marca `published`).
  - `postView(demand, post) → object` — o `postView` atual, com `code` no lugar de `number`, `step` (nome da etapa) no lugar de `column` e `caption` vindo do post.

- [ ] **Step 1: Testes que falham** — `test/content-demands.test.mjs`:
  - `test('contentPlan acha o fluxo e as etapas de fábrica, pela config e pela posição')`: fluxos de fábrica → ids `post-pauta/post-redacao/post-design/post-revisao`; com `flow-post` arquivado e um fluxo de post "Social" de ids `s1..s7` → `s1, s2, s3, s4`; config `{ textStep: 's3' }` → `text.id === 's3'`; fluxo de post com só 2 etapas antes da marca → `problem` /não tem a etapa da arte/; sem fluxo de post → `problem` /nenhum fluxo de post/.
  - `test('contentDue: a etapa de entrada vence amanhã às 10:00')`: fluxo de fábrica, `nowMs` = 2026-12-08T15:00Z, `zone` São Paulo → `'2026-12-17T13:00:00.000Z'` e `stepDeadlines(...)['post-pauta'] === '2026-12-09T13:00:00.000Z'`.
  - `test('abre a demanda com content e acha pelo código')`: `openContentDemand` cria em `post-pauta`, `content.origin === 'pesquisa'`, `content.ai === true`, post ligado em rascunho; `contentDemandOf(s, 'D-0001')`, `('0001')`, `(1)` devolvem a mesma; demanda sem `content` → 404.
  - `test('o texto vai para a demanda e a legenda para o post')`: `writeContentText` com slides, `caption: 'Legenda'` e `word: 'guia'` sem material cadastrado → `content.word === ''`, `post.summary === 'Legenda'`, `content.caption` inexistente; texto com "—" → `content.checks` acusa travessão.
  - `test('contentRows junta demandas e cards antigos no formato da revisão')`: demanda em `post-redacao` → `column: 'review'`; card antigo `posted` sem `migratedTo` entra; card com `migratedTo` não entra; `weeklyReview({ cards: contentRows(s) })` conta o postado.

- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-demands.test.mjs` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar `content-demands.mjs`** com as assinaturas acima (o `postFields`, o `sourceList` e o `slideList` de `content-model.mjs` mudam para cá).
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-demands.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(conteudo): ponte entre o conteúdo e as demandas da Produção"`

---

### Task 3: Pesquisa e copy viram demandas

**Files:**
- Modify: `content-model.mjs` (`researchRequest`, `writeRequest`, `applyContent` research/write, `contentConfig`, `content-run`, `content-adopt`, `content-idea`, `content-ai`), `workflow-engine.mjs:1515-1522` e `contentVars`, `server.mjs:2023-2050` (repassar as opções e as variáveis novas), `ui/workflow-data.js` (campos de `content_research` e `content_write`), `authorization.mjs:48-49`, `routes/action.mjs:49` (pessoa e `ensureFlows` também para `content-*`)
- Test: `test/content-automatico.test.mjs` (reescrito)

**Interfaces:**
- Consumes: Task 2 inteira (inclusive `contentConfig`).
- Produces:
  - `researchRequest(s, config, at) → { request } | { problem }` — fontes de `config.terms/sites/youtube/reddit/instagram/avoid` (texto com uma por linha → listas, os mesmos limites de `cleanSources`); `config.topics` (3–10, padrão 7); `recentCards` passa a vir dos títulos de `contentRows(s)` dos últimos 14 dias.
  - `writeRequest(s, config, at) → { request } | { problem } | { done }` — meta `config.count` (1–5, padrão 2) menos as demandas com `content.writtenAt` de hoje; `config.formats` (string com ids separados por vírgula, vazia = os 3 formatos); candidatas: demandas de conteúdo na etapa de entrada do `contentPlan(s, config)` com `content.ai`, por `due` e depois `heat` (id `demand:<id>`), depois as pautas da pesquisa de hoje com calor ≥ `config.minHeat` (padrão 60) que não viraram demanda (id `radar:<radarId>#<i>`).
  - `applyContent(s, { action: 'research', radar, ideaHeat, maxIdeas, config }) → { radarId, topics, demands: string[] /* códigos */, best, heat }` — grava a pesquisa como hoje e abre as demandas (`origin: 'pesquisa'`, `radarId`, `topic`, `heat`, `angle`, `care`, `hook`, `format`, `sources`, `word`/`material` só com material) com o briefing de `topicBriefing(topic)`; emite `content_radar_ready` como hoje.
  - `applyContent(s, { action: 'write', posts, config }) → { demands: string[] }` — `radar:` abre a demanda antes; `writeContentText`; `content.textStep = plan.text.id`, `content.writtenAt`; `moveDemandTo(plan.text.id)` com `CONTENT_ACTOR` e a nota "texto escrito pela copy do dia" quando a demanda está antes da etapa do texto.
  - `topicBriefing(topic) → string` — linhas "Ângulo: …", "Gancho sugerido: …", "Cuidados: …", "Calor: 82", "Fontes:" + "- título (data): url".
  - Comandos: `content-idea { title, notes?, format? }` → demanda de conteúdo `origin: 'equipe'`; `content-adopt { radarId, index }` → demanda da pauta (409 se a pauta já virou demanda); `content-ai { ai: boolean }` (id da demanda de post na etapa de entrada) → liga ou desliga `content.ai`, criando `content` com `origin: 'equipe'` se não houver; `content-run { step: 'research'|'write' }` usa `contentConfig`; sem fluxo da etapa → 409 "Crie a automação Conteúdo · Pesquisa do dia em Automações" (ou Copy do dia).
  - Permissões: `content-idea`, `content-adopt`, `content-ai`, `content-run` → `production`.
  - Variáveis: `content_research` guarda `pesquisa_pautas`, `pesquisa_melhor`, `pesquisa_calor`, `demandas_criadas` (códigos) e `ideias_criadas` (o mesmo valor, para fluxos antigos); `content_write` guarda `demandas_escritas` e `cards_escritos` (o mesmo valor).
- Campos das ações (`ui/workflow-data.js`):
  - `content_research`: `topics` (3–10, 7), `maxIdeas` "Viram demanda (no máximo)" (0–5, 3), `ideaHeat` "a partir do calor" (0–100, 70), `flowId` (ref productionFlows, vazio "Post para redes"), `entryStep` (ref productionSteps, vazio "A primeira etapa"), `terms`, `sites`, `youtube`, `reddit`, `instagram` (textarea, uma por linha), `avoid` (textarea "O que evitar").
  - `content_write`: `count` "Posts por dia" (1–5, 2), `formats` (select: `''` "Carrossel, post único e roteiro de Reels", `carrossel` "Só carrossel", `carrossel,post-unico` "Carrossel e post único", `post-unico` "Só post único", `reels` "Só roteiro de Reels"), `minHeat` (0–100, 60), `textStep` (ref productionSteps, vazio "Redação").
  - As descrições dizem "Produção → Post para redes" no lugar de "quadro" e "Marca → Conteúdo" no lugar de "perfil de conteúdo".

- [ ] **Step 1: Reescrever `test/content-automatico.test.mjs`** (fluxos de fábrica postos em `s.productionFlows`, voz da marca padrão preenchida, comandos com `person`):
  - `test('A pesquisa grava as pautas e abre no máximo 3 demandas quentes em Pauta')`: `content-apply` research com 5 pautas de calor 90, 85, 80, 75, 50 e `maxIdeas: 3, ideaHeat: 70` → 3 demandas em `post-pauta`, com post, `content.heat` 90/85/80, briefing com "Fontes:" e a url; rodar de novo com as mesmas pautas → 0 demandas novas; `maxIdeas: 0` → só a pesquisa; o run de um fluxo `content_radar_ready` começa.
  - `test('A copy escreve primeiro as demandas marcadas e leva para Redação')`: 1 demanda manual em Pauta com `content-ai { ai: true }` (prazo mais cedo) e 1 da pesquisa; `writeRequest(s, { count: 2 })` traz as duas nessa ordem; `content-apply` write → as duas em `post-redacao`, `content.textStep === 'post-redacao'`, legenda no post, histórico com "texto escrito pela copy do dia"; demanda manual em Pauta sem `content` não aparece nas candidatas; `writeRequest` de novo → `done`.
  - `test('Virar demanda, ideia da equipe e rodadas pedidas')`: `content-adopt` da 4ª pauta abre a demanda; de novo → 409; `content-idea` abre em Pauta com `origin: 'equipe'`; `content-run research` sem fluxo de pesquisa → 409 /Crie a automação/; com o fluxo, vai para `workflowOutbox` com a config do fluxo e a chave de quem pediu.
  - `test('Fluxo sem a etapa do texto: a copy grava o erro e não move nada')`: fluxo de post com só Pauta antes das marcas → `content-apply write` deixa `contentStudio.runs.write.status === 'error'` com /não tem a etapa do texto/ e a demanda continua em Pauta.
  - `test('Permissões: criar e rodar pedem Produção')`: pessoa só com Marketing → `content-idea` recusado (`requireWorkspaceCommand`).

- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-automatico.test.mjs` → FAIL.
- [ ] **Step 3: Implementar** as funções e comandos acima; em `workflow-engine.mjs`, `content_research` → `researchRequest(s, c)` e payload `{ request, ideaHeat, maxIdeas, config: c }`; `content_write` → `writeRequest(s, c)` e payload `{ request, config: c }`; em `server.mjs` o `apply` repassa `config` e grava as variáveis novas. `routes/action.mjs`: o bloco de `person`/`ensureFlows` passa a valer para `/^(demand|content)-/`.
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-automatico.test.mjs test/content-demands.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(conteudo): pesquisa e copy viram demandas do Post para redes"`

---

### Task 4: Ajuste, edição, lições, números e revisão sobre demandas

**Files:**
- Modify: `content-model.mjs` (`content-post`, `content-adjust`, `content-lesson`, `content-results`, `content-review`, `rewriteRequest`, `applyContent` rewrite e error, `contentSummary`, `profileFor`; saem `content-card`, `content-move`, `content-priority`), `authorization.mjs` (mapa e `content-post` com `caption` pedindo também Marketing, no padrão da linha 163), `server.mjs` (rewrite por `demandId`)
- Test: `test/content-automatico-kit.test.mjs` (reescrito)

**Interfaces:**
- Consumes: Task 2 (`contentDemandOf`, `writeContentText`, `contentRows`, `postView`), Task 1 (`moveDemandTo`, `noteDemand`).
- Produces:
  - `content-post` (id, campos de `cleanContent` + `caption`) → recusa 409 com o post já publicado.
  - `content-adjust` (id, `{ note, rewrite? }`) → `content.adjustments` (até `max.adjustments`); demanda depois da etapa do texto volta para ela (`moveDemandTo`, nota "pedido de ajuste: …"); `rewrite !== false` põe `{ kind: 'content', action: 'rewrite', demandId, note }` na fila.
  - `rewriteRequest(s, demandId, note)`; `applyContent({ action: 'rewrite', demandId, post })` → `writeContentText` e marca os ajustes como feitos.
  - `content-lesson { said, rule, demand? }` → a lição guarda `demand: 'D-0042'` (sai `card`).
  - `content-results` (id, números) → só com a demanda na marca `published` (409 "Anote os números depois que o post for publicado."); grava `content.results`.
  - `content-review` → `weeklyReview({ cards: contentRows(s), radars, lessons })`.
  - `contentSummary(s) → { steps: Array<{ name, count }>, waiting: Array<{ code, title }> /* na etapa do texto */, lastResearch, automations: { research, write, art, review: { exists: boolean, active: boolean } }, runs, profileReady, interviewLeft }`.
  - `profileProblem(s)` passa a dizer "preencha quem é a marca e o público em Marketing → Marca".
  - `profileFor` lê `about`, `audience`, `use`, `avoid` só da voz da marca padrão; `provenHooks(contentRows(s))`.
  - Permissões: `content-post`, `content-adjust`, `content-results` → `production`; `content-lesson`, `content-lesson-remove`, `content-review`, `content-settings`, `content-photo`, `content-photo-remove` → `marketing`.

- [ ] **Step 1: Reescrever `test/content-automatico-kit.test.mjs`**:
  - `test('Ajuste traz a demanda de volta para Redação e reescreve')`: demanda em `post-design` com texto; `content-adjust { note: 'Troque a pergunta final' }` → volta para `post-redacao`, item na fila com `demandId`; `content-apply rewrite` troca slides e legenda e marca o ajuste como feito.
  - `test('Lição guarda o código da demanda; editar o texto não mexe em post publicado')`: lição com `demand: 'D-0001'`; `content-post` com o post publicado → 409.
  - `test('Números só em Publicado e a revisão da semana sai das demandas')`: `content-results` em Redação → 409; publicada (via `reconcileDemands`) aceita; `get`→ `weeklyReview(contentRows)` tem `posted: 1` e `best.number === 'D-0001'`; `content-review` grava as decisões.
  - `test('Resumo para o chat')`: `contentSummary` conta por etapa, lista a demanda em Redação em `waiting`, mostra `automations.research.exists === false` sem fluxo.
  - O teste da entrevista atual continua, adaptado (respostas `about`/`audience` vão para a voz da marca — ver Task 8; aqui basta conferir `interviewLeft`).

- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-automatico-kit.test.mjs` → FAIL.
- [ ] **Step 3: Implementar** os comandos e funções acima; tirar `content-card`, `content-move`, `content-priority` (e do mapa de `authorization.mjs`).
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-automatico-kit.test.mjs test/content-automatico.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(conteudo): ajuste, lições, números e revisão da semana sobre as demandas"`

---

### Task 5: Arte em Design e a arte indo para o post da demanda

**Files:**
- Modify: `content-model.mjs` (`artRequest`, `applyContent` art, `content-run` art), `workflow-engine.mjs:1523` (`content_art`), `server.mjs` (art por `demandId`), `ui/workflow-data.js` (campos de `content_art`), `model.mjs:759` (`prancheta-to-social` com arte ligada a demanda), `content-art.mjs` (receber a vista da demanda no lugar do card, se usar campos que mudaram de nome)
- Test: `test/content-art-demand.test.mjs` (novo)

**Interfaces:**
- Consumes: Task 2 (`contentDemandOf`, `contentPlan`, `postView`), Task 1 (`moveDemandTo`, `postOf`, `contentHasText`).
- Produces:
  - `artRequest(s, demandId, { images, quality }) → { request } | { problem } | { skip }` — `skip: 'demanda sem Texto do post'` quando `!contentHasText`; `images` direto da opção (`none` padrão), sem `paidAuto`/`blocked`; a foto da pessoa na capa como hoje (`content.personCover ?? studio.art.person === 'yes'`, foto pelo número do código).
  - `content_art` config: `demand` (texto, obrigatório, `{{trigger.demandId}}`), `images` (select `artImageModes`, padrão `none`), `quality` (`artQualities`), `afterStep` (ref productionSteps, vazio "Revisão"). Sem `paidAuto` na descrição: "A imagem com IA é paga: escolha aqui se a automação pode gerar."
  - `applyContent({ action: 'art', demandId, images, config }) → { pranchetaId, code, slides, images }` — arquivo da Prancheta com `source: 'content'`, `contentDemandId`, tags `['Conteúdo automático', code]`; `content.pranchetaId`; se a demanda está na etapa da arte, `moveDemandTo(plan.after.id)` com a nota "arte pronta na Prancheta".
  - `prancheta-to-social` com `pranchetaFiles.contentDemandId` cuja demanda tem post ligado não publicado: acrescenta a imagem em `post.media` desse post (sem repetir o mesmo `name`) e devolve `{ fileId, postId: post.id }`; sem ligação, cria post novo como hoje.
  - `content-run { step: 'art', demandId, images?, quality? }` → recusa 409 sem texto; usa a OpenAI de quem pede.

- [ ] **Step 1: Testes que falham** — `test/content-art-demand.test.mjs`:
  - `test('A automação de arte roda quando a demanda com texto entra em Design')`: fluxo `demand_moved { to: 'post-design' }` → `content_art`; mover de Redação para Design → run com o passo de IA na fila com `demandId`; `content-apply art` cria o arquivo da Prancheta com `contentDemandId`, `content.pranchetaId` e a demanda vai para `post-revisao`.
  - `test('Demanda manual sem texto passa por Design sem arte')`: demanda de post sem `content` entrando em Design → o passo termina como pulado (`skip`), nada na fila de IA, demanda fica em Design.
  - `test('Imagem paga só quando a ação pede')`: `artRequest` com `images: 'none'` → `request.images === 'none'`; `'cover'` → `'cover'`; sem opção → `'none'`.
  - `test('Agendar post com esta arte numa arte ligada põe a imagem no post da demanda')`: `prancheta-to-social` com o id do arquivo ligado → `postId` é o da demanda, `media.length === 1`; segunda imagem → 2; arquivo da Prancheta sem ligação → post novo.

- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-art-demand.test.mjs` → FAIL.
- [ ] **Step 3: Implementar.** No `workflow-engine.mjs`, `skip` do `artRequest` vira o mesmo caminho do `built.done` da copy (passo concluído sem chamar a IA).
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-art-demand.test.mjs test/content-automatico*.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(conteudo): arte em Design ligada à demanda e enviada ao post dela"`

---

### Task 6: Receitas de conteúdo em Automações

**Files:**
- Modify: `content-model.mjs` (`flowDrafts`, `content-setup` cria as receitas que faltam, `content-automation-options`), `ui/automation.js:29` (`workflowRecipes`: 4 receitas), `ui/content-data.js` (`contentFlows`, `reviewFlow` com nomes e resumos novos), `authorization.mjs`
- Test: `test/content-recipes.test.mjs` (novo)

**Interfaces:**
- Produces:
  - `flowDrafts({ time = '07:00', weekdays = false })` com os rascunhos: `research` (horário diário → `content_research` com os padrões da Task 3), `write` (`content_radar_ready` → `content_write` → `internal_notification` "Posts para revisar em Produção → Post para redes: {{vars.demandas_escritas}}. Aprove arrastando para Design ou diga no chat \"aprovo o texto da D-0042\"."), `art` (`demand_moved { to: 'post-design' }` → `content_art { demand: '{{trigger.demandId}}', images: 'none' }` → `internal_notification` "Arte da {{trigger.code}} pronta na Prancheta: {{vars.arte_link}}. Confira e use \"Agendar post com esta arte\"."), `review` (domingo 18:00 → `internal_notification` "Hora da revisão da semana do conteúdo: abra o chat da subconta e peça \"revisão da semana\".").
  - Receitas em `workflowRecipes` com ids `conteudo_pesquisa`, `conteudo_copy`, `conteudo_arte`, `conteudo_revisao` e títulos "Conteúdo · Pesquisa do dia", "Conteúdo · Copy do dia", "Conteúdo · Arte", "Conteúdo · Lembrete da revisão"; cada `recipe` monta o rascunho de `flowDrafts` e marca `contentFlow` (`research`, `write`, `art`, `review`). A da revisão nasce desligada.
  - `content-setup { time?, weekdays?, active? }` → cria só as que faltam (nenhum fluxo com aquele `contentFlow`), sem tocar nas existentes; devolve `{ research, write, art, review }` com os ids. Permissão `automation`.
  - `content-automation-options { sources?, count?, formats?, images?, quality? }` → muda a config do passo da automação certa (`sources` na pesquisa; `count` e `formats` na copy; `images` e `quality` na arte); sem a automação → 409 "Crie a automação … em Automações". Permissão `automation`.

- [ ] **Step 1: Testes que falham** — `test/content-recipes.test.mjs`:
  - `test('As quatro receitas aparecem no Criar fluxo de trabalho e montam o fluxo certo')`: as receitas com esses ids existem; aplicar `conteudo_arte` dá gatilho `demand_moved` com `to: 'post-design'` e passo `content_art` com `images: 'none'`.
  - `test('content-setup cria só as que faltam')`: com a de pesquisa já criada e renomeada pela pessoa, `content-setup` cria 3 e não mexe no nome nem no horário da que existia; de novo → nada novo.
  - `test('Opções das automações pelo chat mudam o passo certo')`: `content-automation-options { images: 'cover', count: 3 }` muda o passo da arte e o da copy; sem a de arte → 409 /Crie a automação/.

- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-recipes.test.mjs` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-recipes.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(automacoes): receitas de conteúdo no Criar fluxo de trabalho"`

---

### Task 7: Migração única

**Files:**
- Create: `content-migrate.mjs`
- Modify: `model.mjs` (`execute()` chama a migração antes de `executeCommand`)
- Test: `test/content-migration.test.mjs` (novo)

**Interfaces:**
- Consumes: Task 2 (`contentPlan`, `openContentDemand`, `writeContentText`), Task 6 (`flowDrafts`).
- Produces:
  - `CONTENT_MIGRATION = 'producao-1'` gravado em `s.contentStudio.migrated`.
  - `migrateContent(s, { add, now, uid, workspace }) → { demands: number, workflows: number } | null` — `null` quando já migrou, ou quando há card aberto e ainda não há fluxo de post (espera o próximo comando).
  - Ordem: (1) voz: `about`, `audience` para a voz da marca padrão se o campo da marca estiver vazio; `use`, `avoid` somados sem repetir; sem marca e com algum desses campos, cria a marca padrão `{ name: s.profile.name || 'Marca', isDefault: true, colors: [], fonts: { heading: 'Inter', body: 'Inter' }, voice }`; (2) cada card `ideas`/`review`/`approved`/`ready` sem `migratedTo` vira demanda na etapa de entrada/texto/arte/depois da arte, com a legenda no post, `content` dos campos do card (`textStep` = etapa do texto quando o card tinha texto), `pranchetaId`, a nota "veio do card #N do conteúdo automático", e o card ganha `migratedTo: demand.id` na hora (erro num card grava `card.migrateError` e segue); `posted`/`archived` ficam como estão; (3) fluxos com `contentFlow`: research ganha as fontes do perfil; write ganha `count = profile.postsPerDay` e `formats` (a combinação de `profile.formats` se for uma das opções do select, senão `''`); art troca o gatilho para `demand_moved { flowId: plan.flow.id, to: plan.art.id }` e o passo para `{ demand: '{{trigger.demandId}}', images: studio.art.paidAuto ? (config.images || studio.art.images) : 'none', quality }`; os textos de notificação viram os de `flowDrafts`; nome, pasta e `active` ficam; (4) outros fluxos com gatilho `content_card_moved`: `to` vira etapa (`approved` → arte, `review` → texto, `ready` → depois da arte, `posted` → etapa com marca `published`, `ideas` → entrada); `archived` ou vazio → gatilho `demand_moved` sem filtro e `active: false`; (5) grava `migrated`. A migração não emite eventos (sem `run`).
  - Em `model.mjs`: `execute(s, command, options)` chama `migrateContent(s, { add, now, uid, workspace: options.workspace || 'demo' })` antes de `executeCommand`, só quando `s.contentStudio?.migrated !== CONTENT_MIGRATION`.

- [ ] **Step 1: Testes que falham** — `test/content-migration.test.mjs`:
  - `test('Cards abertos viram demandas na etapa certa; postados e arquivados ficam')`: 1 card em cada coluna → 4 demandas (`post-pauta`, `post-redacao`, `post-design`, `post-revisao`), legenda no post, `pranchetaId` mantido, nota no histórico; os 6 cards continuam em `contentCards`, 4 com `migratedTo`; `contentRows` não conta em dobro.
  - `test('Sem fluxo de post, espera; depois migra uma vez só')`: `productionFlows = []` → `null` e nada muda; com os fluxos, migra; outro comando → nada de novo.
  - `test('Parou no meio, continua de onde parou')`: `socialPosts` com 2.999 posts e 3 cards abertos → 1 demanda, 2 cards com `migrateError`; tirar 10 posts e rodar outro comando → os 2 viram demanda e nenhum card tem duas.
  - `test('A voz vai para a marca e as automações ligadas mudam sem perder nome e estado')`: perfil com `about`, `avoid` e marca padrão com voz vazia → a voz recebe; fluxos antigos de `content-setup` (como na versão atual) → art com gatilho `demand_moved` e `images: 'none'` (sem `paidAuto`), `active` e nome iguais; fluxo da pessoa com `content_card_moved { to: 'archived' }` → desligado.

- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-migration.test.mjs` → FAIL.
- [ ] **Step 3: Implementar `content-migrate.mjs` e a chamada em `execute()`.**
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-migration.test.mjs` e `npm test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(conteudo): migração única dos cards, da voz e das automações"`

---

### Task 8: Marca — seção Conteúdo

**Files:**
- Create: `ui/content-brand.js` (o que era perfil, entrevista, materiais, lições, estilo das artes e fotos em `ui/content-studio.js`)
- Modify: `ui/brand.js` (`editor` mostra a seção na marca padrão e uma linha nas outras), `ui/app.js` (instalar `installContentBrand`), `content-model.mjs` (`content-settings` grava `about`, `audience`, `use`, `avoid` na voz da marca padrão, criando a marca se não houver; sai `art.paidAuto`, `postsPerDay`, `formats` e `sources` do perfil), `ui/content-studio.css` (classes usadas pela seção)
- Test: `test/content-brand-ui.test.mjs` (novo), `test/content-automatico-kit.test.mjs` (a entrevista)

**Interfaces:**
- Produces:
  - `contentBrandSection(c, board) → string` — com `board.isDefault`: entrevista ("Fazer a entrevista" + "X de 15 respondidas"), perfil (objetivo, eu ou nós, @, oferta, CTA, vocativo, perfis admirados, post que mais deu certo, palavras proibidas, ganchos, notas), materiais do "Comenta PALAVRA", lições (regra, código da demanda, "tirar"), estilo das artes (estilo, capa, nunca, enfeites), fotos (até 5) e "capa com foto". Sem `isDefault`: `<p class="dim">O conteúdo automático usa a marca padrão, ${nome}.</p>`.
  - `installContentBrand({ c, mutate, flash, dialog, close, render })` — os mesmos ouvintes que a tela antiga tinha para essas partes (`content-settings`, `content-lesson-remove`, `content-photo`, `content-photo-remove`, a entrevista).

- [ ] **Step 1: Testes que falham** — `test/content-brand-ui.test.mjs`: `contentBrandSection` na marca padrão tem "Fazer a entrevista", "Comenta PALAVRA", "Estilo das artes" e não tem campos "Quem é a empresa" nem "Público" (esses são da voz); numa marca não padrão, só a linha; um material com `<script>` sai escapado. Em `content-automatico-kit.test.mjs`: `content-settings { profile: { about: 'X', audience: 'Y' } }` grava na voz da marca padrão; sem marca, cria a marca padrão com o nome da subconta.
- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-brand-ui.test.mjs test/content-automatico-kit.test.mjs` → FAIL.
- [ ] **Step 3: Implementar.** Depois de salvar respostas da entrevista que mudam a voz, o rascunho do editor da marca (`drafts` em `ui/brand.js`) é descartado para mostrar a voz nova.
- [ ] **Step 4: Rodar e ver passar** — mesmos testes → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(marca): seção Conteúdo na marca padrão"`

---

### Task 9: Produção na tela — faixa da pesquisa, "Texto do post", números e selo

**Files:**
- Create: `ui/content-production.js`
- Modify: `ui/production.js` (`card` com selo e calor; `boardHtml(flow, demands, people, nowMs, zone, extras = {})` com `extras.columnTop(step) → string`; `demandPanelHtml` com `opts.contentHtml` depois do briefing; `productionScreen` passa os dois; `installProduction` chama `installContentProduction`), `ui/production.css` ou `ui/content-studio.css` (estilos)
- Test: `test/content-production-ui.test.mjs` (novo)

**Interfaces:**
- Consumes: Task 2 (`contentConfig` e `contentStepsOf` de `ui/content-data.js`; `content-demands.mjs` é só do servidor).
- Produces:
  - `researchStrip(c, flow, step) → string` — só no fluxo e na etapa de entrada do conteúdo e com pesquisa de até 1,5 dia: "Pesquisa de hoje · 7 pautas · a mais quente: X (82)", botão que abre o painel.
  - `researchPanelHtml(c, radar) → string` — as pautas com calor, fontes (link e data), ângulo e cuidados; "Virar demanda" (`content-adopt`) nas que não viraram; "Pesquisar agora" (`content-run research`) e "Escrever agora" (`content-run write`).
  - `contentSectionHtml(c, demand, flow, post) → string` — "Texto do post": gancho, ganchos alternativos, slides, fontes, avisos de voz, ajustes pendentes; botões "Editar" (`content-post`), "Pedir ajuste" (`content-adjust` e depois a pergunta "Vale só para este post ou para sempre?" → `content-lesson`), "Aprovar texto" na etapa do texto (`demand-move` para a etapa seguinte), "Montar arte agora" (`content-run art`), "Abrir arte" (`#prancheta/editor/<pranchetaId>`); "Anotar os números" na marca `published` (`content-results`). Numa demanda de post na etapa de entrada sem `content`: só a chave "Escrever com IA" (`content-ai`).
  - `contentBadge(demand) → string` — selo "Conteúdo" e o calor quando houver.
  - `installContentProduction({ c, mutate, flash, dialog, close, render })`.

- [ ] **Step 1: Testes que falham** — `test/content-production-ui.test.mjs`: `boardHtml` com `extras.columnTop` põe a faixa só na coluna de entrada; o cartão de uma demanda com `content.heat: 82` tem "Conteúdo" e "82"; `contentSectionHtml` em Redação tem "Aprovar texto" e em Design não; em Publicado tem "Anotar os números"; demanda de post em Pauta sem `content` tem só "Escrever com IA"; slide com `<img onerror>` sai escapado; o painel da pesquisa tem "Pesquisar agora" e "Escrever agora" e não mostra "Virar demanda" na pauta que já virou.
- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-production-ui.test.mjs` → FAIL.
- [ ] **Step 3: Implementar.** Reaproveitar os formulários de edição, ajuste, lição e números de `ui/content-studio.js` (`editForm`, `resultsFields`, `resultsData`, o diálogo "só este post ou para sempre").
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-production-ui.test.mjs test/production-ui.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(producao): pesquisa do dia, texto do post e números nas demandas de conteúdo"`

---

### Task 10: Sai a aba antiga

**Files:**
- Delete: `ui/content-studio.js` (tudo que restou já foi para as Tasks 8 e 9)
- Modify: `ui/screens.js:47` e `:292` (import e aba `content` saem; `#marketing/content` faz `location.replace('#production')`), `ui/app.js:57`, `ui/content-studio.css` (tirar as regras do quadro e da tela antiga), `ui/content-data.js` (tirar `boardColumns`, `columnName` e `contentColumns` se nada mais usar; `contentRows` usa as strings direto)
- Sync: `node scripts/sync-public.mjs` (tira `public/content-studio.js`, copia os novos)
- Test: `test/content-production-ui.test.mjs` (redirecionamento) e `npm test`

- [ ] **Step 1: Teste que falha** — `test('Marketing não tem mais a aba Conteúdo automático')`: o HTML das abas de Marketing não tem "Conteúdo automático"; o roteador leva `marketing/content` a `production`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar e sincronizar** — `git rm ui/content-studio.js`; `node scripts/sync-public.mjs`; `rg -n "content-studio\.js|contentStudioScreen|installContentStudio" ui public` → nada.
- [ ] **Step 4: Rodar** — `npm test` e `npm run lint` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "refactor(conteudo): sai a aba Marketing → Conteúdo automático"`

---

### Task 11: Chat e MCP da subconta

**Files:**
- Modify: `mcp-tools.mjs:315-460` (`contentTools`), `graao-chat-tools.mjs` (`listDemands`: `conteudo: true` e `calor` nas linhas de conteúdo), `account-ask-tools.mjs`/`routes/ask.mjs` (contexto com o `contentSummary` novo)
- Test: `test/content-automatico-chat.test.mjs` (reescrito)

**Interfaces:**
- Produces (nome, módulo, comando):
  - `get_content_studio` (marketing, leitura) → `contentSummary` + entrevista + opções das automações.
  - `list_content_posts { step?, query? }` (production, leitura) → `[{ code, title, step, heat, due }]`.
  - `get_content_post { demand }` (production, leitura) → `postView` + link da arte + histórico.
  - `get_content_research { date? }` (marketing, leitura) → como hoje, com `demand` (código) nas pautas que viraram demanda.
  - `add_content_idea { title, notes?, format? }` → `content-idea`; `adopt_research_topic { index, radarId? }` → `content-adopt` (production).
  - `approve_content_text { demand }` (production) → `demand-move` da etapa do texto para a seguinte; fora da etapa do texto → erro "A D-0042 está em Design, não espera aprovação de texto.".
  - `adjust_content_post { demand, note }`, `edit_content_post { demand, … }`, `set_write_with_ai { demand, ai }`, `set_content_results { demand, … }` (production).
  - `add_content_lesson`, `get_content_review`, `save_content_review`, `save_content_settings` (marketing; sem fontes, posts por dia, formatos e imagens).
  - `set_content_automation_options { sources?, count?, formats?, images?, quality? }` (automation) → `content-automation-options`.
  - `run_content_step { step, demand? }` (production) → `content-run`.
  - `setup_content_automation { time?, weekdays?, active? }` (automation) → `content-setup` (cria as receitas que faltam).
  - Saem `list_content_cards`, `get_content_card`, `move_content_card`, `prioritize_content_card`, `edit_content_card`, `adjust_content_card`.
  - As descrições mantêm: nunca inventar números; perguntar "só este post ou para sempre?" antes de guardar lição; nada é postado; "aprovar o texto" = mover para a etapa seguinte.

- [ ] **Step 1: Reescrever `test/content-automatico-chat.test.mjs`**: as ferramentas de conteúdo aparecem conforme o módulo (só Marketing vê `get_content_studio` e não vê `approve_content_text`); `approve_content_text { demand: 'D-0001' }` só depois de confirmar e move para `post-design`; com a demanda em Design → erro claro; pessoa sem Produção → recusa de permissão e a demanda não muda; `list_content_posts` não mostra a chave de ninguém; o contexto do chat traz as demandas que esperam revisão.
- [ ] **Step 2: Rodar e ver falhar** — `node --test test/content-automatico-chat.test.mjs` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — `node --test test/content-automatico-chat.test.mjs test/account-production-tools.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(chat): ferramentas de conteúdo sobre as demandas"`

---

### Task 12: Ponta a ponta no servidor

**Files:**
- Modify: `test/content-automatico-server.test.mjs` (reescrito)

- [ ] **Step 1: Reescrever o teste ponta a ponta** — `test('Conteúdo ponta a ponta: receitas, pesquisa, copy, aprovação, arte e ajuste')` com o servidor de teste atual (IA falsa): `content-setup`; `content-run research` → até as demandas da copy chegarem a `post-redacao` e o run "Conteúdo · Copy do dia" ficar `Completed`; `demand-move` de uma para `post-design` → até ela chegar a `post-revisao` com `content.pranchetaId` e o run "Conteúdo · Arte" `Completed`; `content-adjust` na outra → reescrita; `ai.ledger` com `kind: 'content'`.
- [ ] **Step 2: Rodar** — `node --test test/content-automatico-server.test.mjs` → PASS (se falhar, corrigir na task dona do código e voltar aqui).
- [ ] **Step 3: Commit** — `git commit -m "test(conteudo): ponta a ponta com demandas"`

---

### Task 13: Documentação e prints

**Files:**
- Modify: `docs-site/src/content/docs/marketing/conteudo-automatico.mdx` (reescrito), `docs-site/roteiros/conteudo-automatico.mjs` (passos novos), `docs-site/src/content/docs/comece-aqui/novidades.mdx` (linha nova no topo), o artigo de Produção do fluxo de post e o artigo da Marca (seção curta "Conteúdo automático" com link), `docs-site/cobertura.json`
- Run: `npm run docs:catalogo`, `npm run docs:secoes`

- [ ] **Step 1: Roteiro dos prints** (Agência Demo local, como o roteiro atual): 1. Automações → "Criar fluxo de trabalho" com as 4 receitas; 2. a ação "Pesquisar pautas do dia" com fontes e "Viram demanda"; 3. Marca → seção Conteúdo; 4. a entrevista; 5. Produção → Post para redes com a faixa da pesquisa; 6. o painel da pesquisa com "Virar demanda"; 7. a demanda em Redação com "Texto do post"; 8. "Pedir ajuste" e a pergunta da lição; 9. a demanda em Revisão com "Abrir arte"; 10. a arte na Prancheta com "Agendar post com esta arte"; 11. "Anotar os números" em Publicado; 12. a revisão da semana no chat.
- [ ] **Step 2: Gerar e enviar** — rodar o roteiro; `node --env-file="D:/meus documentos/graao.com/.env.local" docs-site/scripts/midia.mjs enviar <pasta> marketing conteudo-automatico` e `… verificar` → todos os prints no R2.
- [ ] **Step 3: Artigo** pelo `_modelo.mdx`: para que serve; requisitos (OpenAI conectada, fluxo de post em Produção, marca padrão); passo a passo com um print por passo; automações ligadas (as 4 receitas e o gatilho "Demanda mudou de etapa"); perguntas frequentes (por que só 3 por dia; demanda manual e "Escrever com IA"; imagem paga; o que aconteceu com o quadro antigo e os cards postados; por que o prazo é daqui a 9 dias e como encurtar nas etapas do fluxo); veja também (Produção, Marca, Automações, Prancheta). Novidades: `### 2026-12-08 · Conteúdo automático agora mora em Produção, Automações e Marca`.
- [ ] **Step 4: Rodar** — `npm run docs:catalogo && npm run docs:secoes && npm run docs:build && npm run docs:test` → sem erro.
- [ ] **Step 5: Commit** — `git commit -m "docs(conteudo): artigo e prints do conteúdo dentro de Produção, Automações e Marca"`

---

### Task 14: Verificação final

- [ ] **Step 1:** `npm test`, `npm run lint`, `npm run typecheck` → PASS.
- [ ] **Step 2:** Rodar a Agência Demo local (preview do `.claude/launch.json`), conferir no navegador: Marketing sem a aba; receitas em Automações; seção Conteúdo na Marca; faixa da pesquisa em Pauta; aprovar arrastando de Redação para Design leva a arte e a demanda a Revisão; "Agendar post com esta arte" põe a imagem no post da demanda; console sem erro.
- [ ] **Step 3:** `rg -n "Marketing → Conteúdo automático" --glob '!docs/superpowers/**'` → só no texto de migração/FAQ do artigo.
- [ ] **Step 4:** Commit de ajustes, se houver.
