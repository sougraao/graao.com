# Calendário unificado com Gantt — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Calendários → aba Calendário mostra tudo que tem data no workspace, em Mês e Gantt, e arrastar remarca no módulo de origem.

**Architecture:** Um registro de fontes no cliente (`ui/agenda-sources.js`) lê cada coleção de `c.s`, diz o que está travado e monta o comando que grava a nova data pela ação que o módulo já usa. O Gantt da Linha do tempo dos Eventos vira um componente genérico (`ui/gantt.js`), usado pelos Eventos e pelo Calendário. No servidor: remarcar campanha agendada, e remarcar um item de evento orquestrado leva junto as cópias geradas.

**Tech Stack:** Node ESM, UI em JS puro com strings HTML, testes `node --test` (`npm test`), Biome (`npm run lint`), `tsc` (`npm run typecheck`).

**Spec:** `docs/superpowers/specs/2026-12-10-calendario-unificado-design.md`

## Global Constraints

- Ramo `feat/calendario-unificado`, a partir do `origin/main`.
- Textos de tela em português do Brasil; "o graao" no masculino.
- Dias são `AAAA-MM-DD` no fuso do workspace (`c.s.profile.timezone`, padrão `America/Sao_Paulo`); aritmética de dia em UTC, como `ui/event-timeline.js`.
- Data com hora: arrastar troca o dia e mantém a hora local, no fuso do workspace.
- Toda gravação manda o registro inteiro (o `save` sobrepõe o registro com o que chega).
- `eventPlans` grava com o `revision` atual; 409 devolve a barra ao lugar e avisa.
- Arquivo novo em `ui/` entra na lista de estáticos de `server.mjs` (linha ~237), senão o app trava em "Abrindo…".
- Os calendários de cada módulo continuam funcionando como hoje.
- Live e Anúncio ficam fora.
- Mesmo PR: artigo em `docs-site`, linha em Novidades, `npm run docs:secoes`, `docs-site/cobertura.json`.

## Review Focus

1. Fuso: um agendamento às 23h30 em São Paulo arrastado um dia cai no dia seguinte às 23h30 locais, não dois dias depois → teste em Task 4.
2. Item travado não se move nem por arraste no Mês, nem por arraste ou setas no Gantt → testes em Task 4 (regra) e Task 5 (tela).
3. Gravação recusada pelo servidor (permissão da Produção, 409 do evento, validação) devolve o item ao dia antigo e mostra a mensagem do servidor → teste em Task 5.
4. Item ligado aparece uma vez: demanda com post, item de evento com cópias, reunião com agendamento → teste em Task 4.
5. Workspace sem nada com data mostra o vazio "Nada com data neste mês" e o Gantt não quebra → teste em Task 5.

---

### Task 1: Remarcar campanha de e-mail agendada

**Files:**
- Modify: `email-campaign-model.mjs` (em `emailCommand`, ao lado de `email-campaign-schedule`, ~linha 201)
- Modify: `routes/action.mjs:175` (a nova ação também chama `emailLater(id)`)
- Modify: `authorization.mjs` (a nova ação tem a mesma permissão de `email-campaign-schedule`)
- Test: `test/email-campaign-reschedule.test.mjs`

**Interfaces:**
- Produces: comando `{ type: 'email-campaign-reschedule', id, data: { at: ISO } }` → devolve `{ scheduledAt }`.

- [ ] **Step 1: Write the failing tests**
  - `test('A scheduled campaign moves to a new instant')`: campanha `scheduled` com `scheduledAt` amanhã; `execute` com `at` = depois de amanhã → `row.scheduledAt === at`, `status === 'scheduled'`.
  - `test('Only a scheduled campaign can be rescheduled')`: `draft`, `sending`, `sent` → lança com status 409 e a mensagem `'Só uma campanha agendada pode ser remarcada.'`.
  - `test('The new instant follows the schedule limits')`: `at` inválido → `'Data de envio inválida.'`; mais de 365 dias → `'Agende para no máximo um ano à frente.'`; no passado → `scheduledAt` vira agora (como no agendamento).
- [ ] **Step 2: Run** `node --test test/email-campaign-reschedule.test.mjs` → FAIL.
- [ ] **Step 3: Implement** o ramo `email-campaign-reschedule` em `emailCommand`, reaproveitando as checagens de instante de `email-campaign-schedule` (extrair um `whenOf(d.at, at)` usado pelos dois). Ligar em `routes/action.mjs` e `authorization.mjs`.
- [ ] **Step 4: Run** o teste novo e `node --test test/email*.test.mjs` → PASS.
- [ ] **Step 5: Commit** `Calendário: remarcar campanha de e-mail agendada`.

### Task 2: Remarcar post, num lugar só

**Files:**
- Modify: `social-model.mjs` (exportar `postData` e `reschedulePost`)
- Modify: `production-model.mjs:213-235` (usar os exportados; apagar as cópias locais)
- Test: `test/social-reschedule.test.mjs`

**Interfaces:**
- Produces: `postData(post) -> object` (o formato que `social-post` recebe, igual ao de hoje em `production-model.mjs`) e `reschedulePost(s, postId, scheduleDate: ISO, { add, now, actor }) -> 'moved' | 'published' | 'same' | 'missing'`. Rascunho continua rascunho (`mode: 'draft'`), o resto vai com `mode: 'schedule'`.

- [ ] **Step 1: Write the failing tests**: post rascunho remarcado → `'moved'`, `status === 'draft'`, `scheduleDate` novo; post agendado → `'moved'`, continua agendado; post publicado → `'published'` e nada muda; mesma data → `'same'`; id inexistente → `'missing'`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** em `social-model.mjs`; trocar o `reschedulePost` da Produção por uma chamada ao novo (mantendo `demand.postFailed`).
- [ ] **Step 4: Run** o teste novo e `node --test test/production-*.test.mjs test/social*.test.mjs` → PASS (refatoração sem mudança de comportamento).
- [ ] **Step 5: Commit** `Posts: remarcar num lugar só, usado pela Produção e pelo Calendário`.

### Task 3: Remarcar item de evento orquestrado leva as cópias junto

**Files:**
- Modify: `event-planner-model.mjs` (nova `eventPlanCascade`)
- Modify: `model.mjs` (no ramo `save` com `key === 'eventPlans'`, ~linha 905, chamar depois de `eventSendsAfterSave`)
- Test: `test/event-planner-cascade.test.mjs`

**Interfaces:**
- Consumes: `reschedulePost` (Task 2); comando `email-campaign-reschedule` (Task 1), chamado por dentro via `emailCommand`.
- Produces: `eventPlanCascade(s, prior, row, { add, now, actor, zone }) -> void`.

Regras (do spec): para cada item cuja `date` mudou e que tem vínculo em `row.orchestration.items[item.id]`:
tarefa (`taskId`) → `due` = mesmo horário local no dia novo; post (`socialPostId`) → `reschedulePost`; campanha (`emailCampaignId`) → só se `status === 'scheduled'`, mesmo horário local no dia novo. Se a agenda (itens `kind === 'agenda'`) ou `eventDate` mudou e há `orchestration.appointmentId` → recalcula `start`/`end` do agendamento como a orquestração faz (primeiro e último item da agenda). Post publicado e campanha `sending`/`sent` ficam como estão. Nada acontece em evento nunca orquestrado.

- [ ] **Step 1: Write the failing tests** (montar com `execute(s, { type: 'save', key: 'eventPlans', ... })` e `event-plan-orchestrate`, como em `test/event-planner-actions.test.mjs`):
  - `test('Moving an orchestrated task item moves its task')`: `due` passa para o dia novo, mesma hora local.
  - `test('Moving an orchestrated post item moves its draft post, and leaves a published one')`.
  - `test('Moving a message item moves its scheduled campaign, not a sent one')`.
  - `test('Changing the agenda moves the event appointment')`.
  - `test('An event that was never orchestrated changes nothing else')`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `eventPlanCascade`; o instante com hora local vem de `zonedInstant` (já usado no ramo `save`).
- [ ] **Step 4: Run** o teste novo e `node --test test/event-planner*.test.mjs` → PASS.
- [ ] **Step 5: Commit** `Eventos: remarcar item orquestrado remarca a tarefa, o post, a campanha e o agendamento gerados`.

### Task 4: Registro de fontes

**Files:**
- Create: `ui/agenda-sources.js`
- Modify: `server.mjs` (lista de estáticos)
- Test: `test/agenda-sources.test.mjs`

**Interfaces:**
- Consumes: `shiftDay` de `ui/event-timeline.js` (ou de `ui/gantt.js` depois da Task 5 — manter reexportado).
- Produces:
  - `agendaKinds: Array<[kind: string, label: string]>` na ordem: `appointments` Agendamentos, `meetings` Reuniões, `socialPosts` Posts, `demands` Demandas, `eventPlans` Eventos, `eventItems` Roteiro de eventos, `tasks` Tarefas, `opportunities` Oportunidades, `invoices` Faturas, `emailCampaigns` E-mails, `webinars` Webinars, `communityEvents` Comunidade.
  - `agendaItems(s, { zone, now }) -> AgendaItem[]`, com `AgendaItem = { key: string /* "<kind>:<id>[:<subId>]" */, kind, id, subId?, title, day: 'AAAA-MM-DD', endDay?: 'AAAA-MM-DD', time?: 'HH:mm', locked: string /* '' ou o motivo */, open: { edit: string } | { view: string, tab: string, select: string } }`.
  - `moveCommand(s, item: AgendaItem, day: 'AAAA-MM-DD', { zone }) -> command` (o objeto que `mutate` recebe).
  - `afterMoveNote(s, item, day) -> string` (o aviso "o post “X” já saiu e não foi remarcado" para itens de evento com cópia publicada/enviada; '' quando nada).
  - `instantOnDay(instant: ISO, day, zone) -> ISO` (mesmo horário local no dia novo).

Travas, comando e abrir por tipo (valores exatos):

| kind | locked quando (texto) | comando | open |
|---|---|---|---|
| appointments | `status` Cancelled/Completed ou fim no passado: `'Agendamento já encerrado.'` | `save` `appointments` registro inteiro, `start`/`end` por `instantOnDay` | `{ edit: 'appointments' }` |
| meetings | tem transcrição: `'Reunião já gravada.'`; com `appointmentId` não aparece | `save` `meetings` | `{ view: 'calendars', tab: 'meetings', select: id }` |
| socialPosts | `published`: `'Post já publicado.'`; com `demandId` não aparece | `social-post` com `postData` + `scheduleDate`, `mode` draft/schedule | `{ view: 'marketing', tab: 'social', select: id }` |
| demands | `closedAt`: `'Demanda concluída.'` | `demand-save` `{ id, data: { due } }` | `{ view: 'production', tab: '', select: id }` |
| eventPlans | — | `save` `eventPlans` com `eventDate` e `revision` | `{ view: 'marketing', tab: 'events', select: id }` |
| eventItems | `movable(event, item)` de `event-timeline.js` | `save` `eventPlans` com o `plan` alterado e `revision` | idem, `select: eventId` |
| tasks | `done`: `'Tarefa concluída.'`; cópia de evento orquestrado não aparece | `save` `tasks` | `{ edit: 'tasks' }` |
| opportunities | Won/Lost: `'Oportunidade encerrada.'` | `save` `opportunities` (`closeDate` dia) | `{ edit: 'opportunities' }` |
| invoices | Paid/Void: `'Fatura paga ou cancelada.'` | `save` `invoices` | `{ edit: 'invoices' }` |
| emailCampaigns | só `scheduled` aparece; `sending`/`sent` não; cópia de evento não aparece | `email-campaign-reschedule` | `{ view: 'marketing', tab: 'emails', select: id }` |
| webinars (uma linha por sessão) | passou: `'Sessão já aconteceu.'`; com inscritos: `'Tem inscritos: remarque no webinar, que avisa.'` | `save` `webinars` com a sessão trocada | `{ view: 'marketing', tab: 'webinars', select: id }` |
| communityEvents (uma por ocorrência) | passou ou `recurrence`: `'Evento recorrente: mude a série no editor.'` | `save` `communityEvents` | `{ view: 'communities', tab: 'events', select: id }` |

(Os `view`/`tab` são os do roteador `go(view, tab)` de `ui/app.js:279`; conferir cada um contra a navegação real e corrigir aqui se diferir.)

- [ ] **Step 1: Write the failing tests**:
  - `test('Every kind is read with its day, time and lock')`: um registro de cada tipo em `blank()`; `agendaItems` devolve um item por registro com `day`/`time`/`locked` da tabela.
  - `test('Linked items show once')`: demanda com post → só a demanda; evento orquestrado → só o item do roteiro (sem tarefa, post, campanha nem agendamento gerados); reunião com `appointmentId` → só o agendamento.
  - `test('A move keeps the local time across time zones')`: `instantOnDay('2026-12-11T02:30:00.000Z', '2026-12-12', 'America/Sao_Paulo') === '2026-12-12T02:30:00.000Z'`; e com `America/New_York` atravessando 2027-03-14 a hora local se mantém.
  - `test('Each kind builds the command its module uses')`: para cada linha da tabela, `moveCommand` devolve o `type`/`key`/campos esperados, com o registro inteiro (ex.: `tasks` mantém `notes`).
  - `test('Locked items build no command')`: `moveCommand` de item travado lança com o texto da trava.
  - `test('Moving an orchestrated item warns about a copy already out')`: `afterMoveNote` com post publicado → `'O post “<título>” já saiu e não foi remarcado.'`.
- [ ] **Step 2: Run** `node --test test/agenda-sources.test.mjs` → FAIL.
- [ ] **Step 3: Implement** `ui/agenda-sources.js` (uma entrada por tipo: `read`, `lock`, `command`, `open`); adicionar `['/agenda-sources.js', 'text/javascript; charset=utf-8']` em `server.mjs`.
- [ ] **Step 4: Run** → PASS; `npm run lint` e `npm run typecheck` sem erros novos.
- [ ] **Step 5: Commit** `Calendário: registro de tudo que tem data`.

### Task 5: Gantt genérico e a tela do Calendário

**Files:**
- Create: `ui/gantt.js` (núcleo extraído de `ui/event-timeline.js`: `timelineRange`, `shiftDay`, `timelineZooms`, cabeçalho de dias, arraste por ponteiro, setas, Esc, foco)
- Modify: `ui/event-timeline.js` (vira adaptador do `ui/gantt.js`; API pública igual)
- Create: `ui/agenda.js` (tela: chips de tipo, Mês/Gantt, instalação dos handlers)
- Modify: `ui/screens.js:154-170` (`calendars()` com `tab === 'calendar'` chama `agendaView(c, calendarTabs)`)
- Modify: `ui/app.js` (chamar `installAgenda(...)` junto de `installScheduling`, ~linha 1476)
- Modify: CSS da tela de calendários (o arquivo que hoje tem `.calendar-grid`), reaproveitando as classes `ep-tl-*` no Gantt
- Modify: `server.mjs` (estáticos `/gantt.js`, `/agenda.js`)
- Test: `test/gantt.test.mjs`, `test/agenda-ui.test.mjs`; `test/event-timeline.test.mjs` e `test/calendars-standard.test.mjs` continuam passando

**Interfaces:**
- Consumes: Task 4 inteira.
- Produces:
  - `ganttHtml({ scope: string, groups: Array<{ key, label, rows: Array<{ key, title, day, locked, className? }> }>, zoom: 'day'|'week', today }) -> string` — contêiner com `data-gantt="<scope>"`; barras com `data-gantt-bar="<key>"`.
  - `installGantt({ scope, lookup(key) -> { day, locked, title } | null, move(key, day) -> Promise, open(key) -> Promise, repaint, flash, ask?, settled?, now?, listen?, later?, drop? }) -> { flush }` — ignora barras de outro `scope` (o Calendário e os Eventos ficam instalados ao mesmo tempo).
  - `agendaView(c, tabs) -> string` e `installAgenda({ c, mutate, flash, render, go })`.

Comportamento da tela (do spec):
- Linha de chips `Tipos:` um por `agendaKinds` que tenha itens, cor por tipo (classe `agenda-k-<kind>`), clicar liga/desliga; estado em `localStorage` chave `graao.agenda.kinds.<workspace>`.
- Alternador `Mês | Gantt`, em `localStorage` `graao.agenda.view.<workspace>`.
- Mês: a grade atual (`calendar-grid`, semana começa no domingo), até 3 itens por dia e `+N`; item não travado é `draggable`, soltar em outro dia chama `moveCommand` e `mutate`; travado mostra cadeado e o motivo em `title`.
- Gantt: grupos na ordem de `agendaKinds`, uma linha por item, zoom Dia/Semana e botão Hoje como nos Eventos.
- Clicar: `open.edit` → mesmo `data-edit` que a grade usa hoje (abre o diálogo ali); senão `go(view, tab)` e `c.pendingOpen = { kind, id: select }`.
- Gravação: `flash('Remarcado para <dia>.')` mais `afterMoveNote`, se houver; erro → redesenha (item volta) e `flash(error.message, true)`.
- Vazio do mês: `'Nada com data neste mês. Clique em um dia para marcar um agendamento.'` (troca o texto atual; atualizar `calendars-standard.test.mjs`).

- [ ] **Step 1: Write the failing tests**
  - `gantt.test.mjs`: `ganttHtml` escapa títulos e põe cada barra no dia; `installGantt` grava uma vez ao arrastar, setas somam e gravam uma vez, travado não grava, outro `scope` é ignorado.
  - `agenda-ui.test.mjs`: Mês mostra um post, uma demanda e um agendamento no mesmo dia; chip desligado esconde o tipo; Gantt agrupa por tipo; soltar num dia chama `mutate` com o comando da Task 4; falha do `mutate` redesenha e avisa com a mensagem; workspace vazio mostra o texto de vazio.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `ui/gantt.js` e passar `ui/event-timeline.js` a usá-lo (mantendo `data-ep-tl-bar`/`data-ep-event` como atributos extras nos Eventos, se os testes os pedirem). Depois `ui/agenda.js`, `screens.js`, `app.js`, CSS e `server.mjs`.
- [ ] **Step 4: Run** `npm test` inteiro → PASS (em especial `event-timeline`, `event-planner-*`, `calendars-standard`); `npm run lint`; `npm run typecheck`.
- [ ] **Step 5: Ver na tela**: subir o app local (Agência Demo), criar um post, uma demanda, um evento orquestrado e um agendamento; arrastar cada um no Mês e no Gantt; conferir no módulo de origem que a data mudou; conferir que os Eventos continuam iguais.
- [ ] **Step 6: Commit** `Calendário: tudo que tem data em Mês e Gantt, arrastar remarca`.

### Task 6: Abrir o item na tela dele

**Files:**
- Modify: `ui/social.js`, `ui/production.js`, `ui/event-planner.js`, `ui/email-marketing.js`, `ui/webinars.js` (ou o arquivo da tela de webinars), `ui/community-events.js`, e a tela de Reuniões
- Test: `test/agenda-open.test.mjs`

**Interfaces:**
- Consumes: `c.pendingOpen = { kind, id }` (Task 5).
- Produces: em cada tela, ao desenhar, se `c.pendingOpen?.kind` for o dela: abre o item como o clique próprio da tela abriria (mesmo handler) e limpa `c.pendingOpen`.

- [ ] **Step 1: Write the failing test**: para cada tipo com `open.view`, montar a tela com `c.pendingOpen` e conferir que o editor do item foi aberto e que `c.pendingOpen` ficou `null`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** em cada tela, chamando o mesmo caminho do clique existente (ex.: `data-pd-open` na Produção, `data-ep-open` nos Eventos).
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `Calendário: clicar abre o item na tela dele`.

### Task 7: Central de ajuda

**Files:**
- Create: `docs-site/src/content/docs/<grupo de Calendários>/calendario-unificado.mdx` (seguindo `_modelo.mdx`)
- Modify: `docs-site/src/content/docs/comece-aqui/novidades.mdx` (topo: `### 2026-12-10 · Calendário unificado com Gantt`)
- Modify: `docs-site/cobertura.json`

- [ ] **Step 1:** Escrever o artigo: para que serve; tipos que aparecem; Mês e Gantt; arrastar e travas (com a tabela de motivos); item de evento orquestrado leva as cópias; perguntas frequentes (por que um post sumiu? está dentro da demanda); veja também (Planejador social, Produção, Planejador de eventos).
- [ ] **Step 2:** Prints da Agência Demo local (um por passo) e `npm run docs:midia -- enviar <pasta> <grupo> calendario-unificado`, depois `npm run docs:midia -- verificar`.
- [ ] **Step 3:** `npm run docs:secoes`, marcar em `cobertura.json`, `npm run docs:build` e `npm run docs:test` → PASS.
- [ ] **Step 4: Commit** `Central de ajuda: Calendário unificado`.
