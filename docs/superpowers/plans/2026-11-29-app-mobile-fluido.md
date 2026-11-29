# App mobile fluido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao app mobile da agência o visual fluido aprovado (herói no Início, cartões com sombra suave, barra de abas flutuante com botão +, entrada com bolhas) sem sair do tema `--cm-*`.

**Architecture:** As peças continuam HTML puro em `ui/mobile-app-view.js` (app, página de instalação e prévia usam as mesmas). `ui/mobile-home-data.js` ganha a contagem de tarefas de hoje. `ui/mobile-shell.js` ganha o estado da folha "Criar". Estilo em `ui/mobile-app.css`. `public/` é espelho (`node scripts/sync-public.mjs`).

**Tech Stack:** JS puro (ESM), CSS, `node --test`.

**Spec:** docs/superpowers/specs/2026-11-29-app-mobile-fluido-design.md

## Global Constraints
- Cores só de `--cm-*` (e branco/quase-preto no herói). Herói: `color-mix(in srgb,var(--cm-primary) 38%,#0b0d10)` → `#0b0d10`, texto branco.
- `prefers-reduced-motion: reduce` desliga bolhas, cascata e animações (regra já existente cobre `.ma-*`; incluir `.ma-dock`).
- Alvos de toque ≥ 44px; sem rolagem lateral em 360px.
- Tudo que a pessoa digita é escapado (`h()`).
- `ui/` e `public/` idênticos.

## Review Focus
- Pessoa sem permissão de conversas, contatos e calendários: nenhum botão + (teste na Task 2).
- Pessoa sem permissão de oportunidades: Início sem herói, blocos normais (teste na Task 1).
- Tarefas: só as com vencimento hoje contam na barra; atrasadas não; feitas hoje contam como feitas (teste na Task 1).
- Nome do app/conta com HTML nas novas peças (folha Criar, bolhas) continua escapado (teste existente "The pieces escape" estendido na Task 2).
- Aba ativa com nome longo em 360px não empurra o botão + para fora (verificação no navegador, Task 4).

---

### Task 1: Início com herói e blocos com ícone
**Files:** Modify `ui/mobile-home-data.js`, `ui/mobile-app-view.js` (homeView, sampleHome); Test `test/mobile-home.test.mjs`
**Interfaces — Produces:** `homeData(...)` devolve também `today: { done: number, total: number }` (tarefas com `due` = hoje, feitas ou não; 0/0 sem bloco tasks). `homeView(data)` sem `.ma-chips`; com `<section class="ma-hero">` quando `blocks` inclui `deals` e não `empty`.
- [ ] Testes: (a) `homeData` conta `today` (2 vencem hoje, 1 feita, 1 atrasada → `{done:1,total:2}`); (b) `homeView(sampleHome())` tem `class="ma-hero"`, o valor, `6 em andamento`, `role="progressbar"` com `aria-valuenow`, e não tem `ma-chip` nem o bloco antigo `ma-total`; (c) sem `deals` em blocks → sem `ma-hero`; (d) cada bloco tem `class="ma-ico"`. Ajustar o teste antigo que esperava `new-thread` no Início.
- [ ] Ver falhar; implementar; ver passar; `npm test`; commit `feat(app-mobile): Início com cartão herói e ícones nos blocos`.

### Task 2: Barra flutuante e botão + com a folha Criar
**Files:** Modify `ui/mobile-app-view.js` (tabsView, novo `quickActions`, novo `quickView`), `ui/mobile-shell.js`, `ui/agency-mobile.js` (prévia passa `quick`); Test `test/mobile-home.test.mjs`
**Interfaces — Produces:** `quickActions(allowed:(route)=>boolean) => {act?:string, edit?:string, label:string, icon:string}[]` na ordem Nova conversa (`data-act="new-thread"`, conversations), Contato (`data-edit="contacts"`, contacts), Agendar (`data-edit="appointments"`, calendars). `tabsView({ name, tabs, current, open, quick = [], quickOpen = false })` devolve `<div class="ma-dock"><nav class="ma-tabs">…</nav>${quick.length ? '<button class="ma-fab" data-ma-quick aria-haspopup="dialog" aria-expanded aria-label="Criar">' : ''}</div>`. `quickView(actions)` devolve `.ma-veil` > `.ma-sheet` com `aria-label="Criar"` e um `.ma-grid` de botões com `data-ma-close`.
- [ ] Testes: quickActions filtra por permissão (só contacts → só Contato; nada → []); tabsView sem quick não tem `ma-fab`; com quick tem `data-ma-quick` e `aria-expanded="false"`; quickView tem os data-act/data-edit e escapa o rótulo.
- [ ] Shell: estado `open` vira `''|'more'|'quick'`; `[data-ma-quick]` alterna a folha Criar; Escape e o véu fecham; `--ma-bar` = `calc(84px + env(safe-area-inset-bottom))`.
- [ ] Ver falhar; implementar; ver passar; `npm test`; commit `feat(app-mobile): barra de abas flutuante e botão + com atalhos`.

### Task 3: Entrada com bolhas
**Files:** Modify `ui/mobile-app-view.js` (entryView); Test `test/mobile-home.test.mjs`
- [ ] Teste: `entryView({name:'X'})` tem `class="ma-bubbles" aria-hidden="true"` com 3 `<i>` e o tile grande dentro de `.ma-entry-mark`.
- [ ] Ver falhar; implementar; ver passar; commit `feat(app-mobile): entrada com o ícone em destaque e bolhas`.

### Task 4: Estilo e verificação
**Files:** Modify `ui/mobile-app.css`; espelho `public/`
- [ ] CSS: `.ma-card` raio 22px, borda `color-mix(in srgb,var(--cm-border) 55%,transparent)`, sombra `--ma-shadow`; `.ma-hero`; `.ma-ico` (ladrilho 34px, cor por bloco via `--ic`); `.ma-dock` (fixo no modo app, em fluxo no `.ma-frame`), `.ma-tabs` pílula, aba ativa com nome e as outras só ícone (nome com clip visual), `.ma-fab` 56px; `.ma-grid a svg` em ladrilho; `.ma-entry-mark`, `.ma-bubbles` com `ma-float`; cascata `.ma-home>*`; reduzir movimento.
- [ ] `node scripts/sync-public.mjs`; `npm test`.
- [ ] Navegador (Agência Demo local): prévia do criador (Início, Mais, Entrada) claro e escuro; app em modo app a 390 e 360 px, folha Criar abre e "Nova conversa" abre o diálogo; sem erros no console. Capturas antes/depois.
- [ ] Commit `feat(app-mobile): cartões com sombra suave, herói, barra flutuante e bolhas`.

### Task 5: Documentação e PR
- [ ] Atualizar o artigo do app mobile em `docs-site` (prints novos via `docs:midia enviar`/`verificar`), linha em `novidades.mdx`, `docs:secoes` se renomear, `docs:build` + `docs:test`.
- [ ] Push `feat/app-mobile-fluido`, PR com antes/depois.
