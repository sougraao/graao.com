# Produção: checklist no card, arraste limpo e quadro na tela toda — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Checklist livre dentro da demanda (painel + progresso no card), fantasma do arraste opaco e quadro ocupando a tela.

**Architecture:** Novo comando `demand-checklist` em `production-model.mjs` (mesmo caminho do `demand-comment`, liberado pelo módulo Produção em `authorization.mjs`). A tela (`ui/production.js`, funções puras `boardHtml`/`demandPanelHtml`) ganha a seção e o contador; os ouvintes chamam `mutate`. CSS em `ui/production.css`. `public/` é cópia de `ui/` (sincronizar no fim).

**Tech Stack:** Node 24 ESM, `node:test`, HTML em template strings, CSS puro.

**Spec:** `docs/superpowers/specs/2026-12-01-producao-checklist-design.md`

## Global Constraints

- Até 50 itens por demanda; texto do item até 200 caracteres (cortado), vazio é recusado.
- `demand-checklist` não grava histórico; atualiza `updated` e enfileira no índice (`touch`).
- Demanda sem `checklist` (antiga) conta como `[]` em todo lugar.
- Textos em português do Brasil; "o graao" no masculino.
- Toda mudança visível ganha artigo em doc.graao.com no mesmo PR (CLAUDE.md).

## Review Focus

- Demanda antiga sem o campo `checklist`: painel e quadro abrem sem erro; o primeiro `add` cria a lista.
- Duas pessoas marcando itens diferentes ao mesmo tempo: cada `toggle` mexe só no seu item (nada de reenviar a lista inteira).
- Item com `<script>` no texto: sai escapado no painel.
- `toggle`/`remove` de item que não existe (outra pessoa tirou): 404 com mensagem clara, e a tela recarrega o estado.
- Pessoa sem o módulo Produção: `demand-checklist` recusado com 403.

---

### Task 1: Comando `demand-checklist`

**Files:**
- Modify: `production-model.mjs` (handler + função `checklistDemand`), `authorization.mjs:65`
- Test: `test/production-demands.test.mjs`, `test/production-access.test.mjs:115`

**Interfaces:**
- Produces: comando `{ type: 'demand-checklist', id, data: { op: 'add', text } | { op: 'toggle', itemId, done } | { op: 'remove', itemId } }` → devolve o id da demanda. Item: `{ id, text, done, by, at }`.

- [ ] **Step 1: Testes que falham** — `test('Checklist: adiciona, marca, desmarca e tira itens')`: add com `'  Mapear WhatsApp  '` guarda `text: 'Mapear WhatsApp', done: false, by: '', at: ''` e id; toggle `done: true` grava `by: 'u1'` e `at`; toggle `false` limpa `by`/`at`; remove tira; `updated` muda e a demanda entra na fila (`queued(s)`); `history` não cresce. `test('Checklist: recusa texto vazio, item sumido, operação desconhecida e lista cheia')`: `''` → 400 /item/i; itemId inexistente → 404; `op: 'x'` → 400; 51º item → 400 /50/. Demanda antiga sem `checklist` aceita `add`. Em `production-access.test.mjs`, incluir `'demand-checklist'` na lista de comandos.
- [ ] **Step 2:** `node --test test/production-demands.test.mjs test/production-access.test.mjs` → FAIL.
- [ ] **Step 3:** Implementar `checklistDemand(s, demand, d, { now, uid, person })` e registrar `'demand-checklist'` em `handlers` e em `authorization.mjs` (`'production'`). `max.checkItem = 200`, `max.checklist = 50`.
- [ ] **Step 4:** Rodar de novo → PASS.
- [ ] **Step 5:** Commit `feat(producao): comando de checklist na demanda`.

### Task 2: Checklist na tela, arraste e quadro na tela toda

**Files:**
- Modify: `ui/production.js` (`card`, `demandPanelHtml`, `shell`/`productionScreen`, ouvintes de click/change/submit/drag), `ui/production.css`
- Test: `test/production-ui.test.mjs`

**Interfaces:**
- Consumes: comando da Task 1.
- Produces: atributos `data-pd-check="<itemId>"` (checkbox), `data-pd-act="check-remove" data-item="<itemId>"`, formulário `data-pd-checklist="<demandId>"` com `name="text"`; no card `.pd-card-check` com texto `done/total`; página com classe `pd-page-board` na aba Quadro.

- [ ] **Step 1: Testes que falham** — painel com 2 itens (1 feito) mostra `Checklist`, `1/2`, um `data-pd-check` por item com `checked` no feito, botão de tirar por item e o formulário; texto `<script>` escapado; demanda sem `checklist` mostra "Nenhum item." e o formulário. Quadro: card com itens mostra `pd-card-check` e `1/2`; sem itens, não mostra; todos feitos ganha `is-done`.
- [ ] **Step 2:** `node --test test/production-ui.test.mjs` → FAIL.
- [ ] **Step 3:** Implementar HTML, ouvintes (`change` no checkbox → `toggle`; click em tirar → `remove`; submit do formulário → `add`, limpa e foca o campo), `requestAnimationFrame` para `is-dragging`, sem `is-over` na coluna de origem, classe `pd-page-board`, CSS (altura cheia acima de 720px, colunas `min-width: 168px`, nome da etapa em até 2 linhas, placeholder tracejado, estilos do checklist).
- [ ] **Step 4:** Rodar os testes → PASS; conferir no navegador local (arraste, altura, 6 colunas, checklist).
- [ ] **Step 5:** Commit `feat(producao): checklist no card, arraste limpo e quadro na tela toda`.

### Task 3: Documentação e cópia em `public/`

**Files:**
- Modify: artigo da Produção em `docs-site/src/content/docs/…`, `docs-site/src/content/docs/comece-aqui/novidades.mdx`, `docs-site/cobertura.json` se preciso; `public/production.js`, `public/production.css`

- [ ] **Step 1:** Seção "Checklist" no artigo do quadro da Produção com passo a passo e print da Agência Demo local; linha no topo das novidades.
- [ ] **Step 2:** Copiar `ui/production.*` para `public/` como o projeto faz; `npm test`, `npm run lint`, `npm run docs:test`.
- [ ] **Step 3:** Commit `docs(producao): checklist no card`.
