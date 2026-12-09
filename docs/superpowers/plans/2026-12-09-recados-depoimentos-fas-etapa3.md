# Recados, depoimentos e fãs (etapa 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada subconta ganha, no perfil dos seus membros, um mural com recados, depoimentos e fãs, moderado pela equipe num painel Perfis, com contador de não lidos e aviso no celular.

**Architecture:** Um documento por subconta, `mural-<workspace>`, guardado pelo `store` como os de comunidade. Um módulo de servidor `member-wall.mjs` aplica as regras (quem escreve, retenção, limites) e responde às rotas novas `wall` (membro) e `wall-admin` (equipe). No portal, um módulo de tela `ui/portal-wall.js` desenha o mural dentro do perfil da etapa 2, nos dois estilos; o contador chega por uma chamada própria depois que a página desenha.

**Tech Stack:** Node ESM sem build, `node --test`, JS puro em `ui/` (espelho em `public/` por `node scripts/sync-public.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-08-comunidade-nostalgica-perfil-unico-design.md`, seções "Etapa 3 — Recados, depoimentos e fãs", "O perfil", "Privacidade e LGPD" e "Restrições".

## Global Constraints

- Front-end em JS puro com módulos ES e templates de string; a fonte é `ui/`, o `public/` vem de `node scripts/sync-public.mjs`, nunca o contrário.
- Arquivo novo em `ui/` entra na lista de estáticos do `server.mjs`.
- Documento novo `mural-<workspace>`: entra no `isDocument` de `storage.mjs` e em `SATELLITE_KINDS` de `account-purge.mjs`.
- Chaves do mural pelo id do membro no portal; nada de e-mail, id global ou nome de outra subconta em URL.
- Recado e depoimento: até 1000 caracteres. Mural: até 500 recados, os mais recentes. Um depoimento por autor por mural. Fãs: o perfil mostra o total e até 6.
- Quem escreve recado, depoimento ou vira fã: quem tem comunidade ativa em comum com o dono do mural na subconta, e a equipe. Nunca em si mesmo.
- Mural fechado (`wallOpen` falso na conta) não recebe recados.
- Moderação: anti-spam e palavras-chave de todas as comunidades da subconta (união das listas); retido só aparece para o autor e para a equipe; moderadores de comunidade não mexem em perfis.
- Não deixar a página da comunidade mais lenta: o mural nunca carrega junto com o feed.
- Textos em português do Brasil; "o graao" no masculino; marca Orkut nunca.
- Documentação no mesmo PR (regras do `CLAUDE.md`): artigo pelo `_modelo.mdx`, linha em Novidades, prints da Agência Demo local no R2, `npm run docs:secoes` e `docs-site/cobertura.json`.
- Ramo `feat/recados-depoimentos-fas` a partir de `feat/perfil-unico` (PR #94): o mural mostra-se no perfil da etapa 2, que ainda não está na `main`. O PR parte do #94.

## Review Focus

1. A mesma pessoa em duas subcontas: o perfil visto em A nunca mostra recados, depoimentos ou fãs escritos em B.
2. Um membro que saiu, foi banido ou nunca teve comunidade em comum não escreve, não vira fã e não denuncia; o que já escreveu continua no mural.
3. Recado com palavra-chave de outra comunidade da subconta (não a que eles têm em comum) fica retido; o dono do mural não o vê nem o conta como não lido até a equipe liberar.
4. Recado de quem apagou o perfil continua no mural com o nome do cadastro, nunca com parte do e-mail.
5. O contador de não lidos não conta o que o próprio dono escreveu, o que está retido, nem o que ele já viu; e não deixa a abertura da comunidade mais lenta.

---

### Task 1: Mural da subconta — dados, regras e rotas do membro

**Files:**
- Create: `member-wall.mjs`
- Modify: `storage.mjs` (`isDocument`), `account-purge.mjs` (`SATELLITE_KINDS`), `member-accounts.mjs` (`wallOpen`), `push-model.mjs` (`push-contact`), `server.mjs` (cria o mural, regex `portalApi` com `wall`), `routes/portal.mjs` (operação `wall`)
- Test: `test/member-wall.test.mjs` (o `setup()` copia o padrão de `test/member-accounts.test.mjs`: servidor em memória, correio que guarda as mensagens, `signIn`, `save`, `act`)

**Interfaces:**
- Consumes: `community.profileGroups(workspace, state, targetId, viewerId)` → `{ common, groups }`; `clientPortal.directory(workspace)` → `{ members }`; `heldReason(group, ...texts)` de `community-config.mjs`; `pushTargets(s, { target: 'contact', contactId })`.
- Produces:
  - `makeMemberWall({ store, clientPortal, community, accounts, change })` → `{ page, act, unread, queue, moderate }`.
  - `page(workspace, viewer, ownerId, { staff = false, offset = 0, allFans = false })` → `WallPage`.
  - `act(workspace, viewer, ownerId, input, { staff = false })` → `WallPage` depois da ação. `input.action` ∈ `scrap` `{ body }`, `scrap-delete` `{ id }`, `scrap-report` `{ id, reason }`, `testimonial` `{ body }`, `testimonial-delete` `{ id }` (dono, autor ou equipe), `testimonial-report` `{ id, reason }`, `testimonial-accept` `{ id }`, `testimonial-refuse` `{ id }`, `fan`, `seen`.
  - `unread(workspace, member)` → `{ memberId, unread }`.
  - `WallPage` = `{ ownerId, mine, open, canWrite, fan, scraps: [{ id, author: { id, name, photo, staff }, body, created, held, canDelete, canReport, reported }], moreScraps, testimonials: [{ id, author, body, created }], pending: [{ id, author, body, created }], myTestimonial: { id, body, status } | null, fans: { count, list: [{ id, name, photo }] }, unread }`. `held` é `'Em análise'` para o autor, o motivo para a equipe, `''` para os outros (que nem recebem o item). `pending` só vem para o dono. `unread` só para o dono.
  - `accounts.wallOpen(member)` → `Promise<boolean>` (`true` sem conta).
  - `pushCommand(s, 'push-contact', { contactId, title, body, url, tag })` põe `{ kind: 'push', target: 'contact', ... }` na fila só quando o contato tem inscrição.
  - Rotas: `GET /api/client-portal/<ws>/wall` → `unread`; `GET /api/client-portal/<ws>/wall/<memberId>?offset=<n>&fans=all` → `page`; `POST /api/client-portal/<ws>/wall/<memberId>` → `act`. Sessão de membro do portal ou da equipe (equipe escreve como `authorId: 'staff'`, com o nome da subconta); `publicAccountPolicy(workspace, method === 'POST', 'memberships')` como no perfil.

- [ ] **Step 1: Write the failing tests** em `test/member-wall.test.mjs`, cada um pelo servidor:
  - `'A member with a community in common writes a scrap; one without, or on their own wall, cannot'` — 200 e o recado na página do dono; 403 `'Você precisa participar de uma comunidade com esta pessoa.'` para quem não tem comunidade em comum; 403 `'Você não pode escrever no seu próprio perfil.'` no próprio mural.
  - `'A closed wall refuses scraps but keeps testimonials and fans'` — dono salva `wallOpen: false` em Meu perfil; recado 409 `'Este mural não recebe recados.'`; depoimento e fã 200.
  - `'A scrap with a keyword of any community in the sub-account is held: only its author and the team see it'` — a palavra está numa comunidade que os dois não têm em comum; a página do dono não traz o item e `unread` é 0; o autor o vê com `held: 'Em análise'`; a sessão da equipe o vê com o motivo.
  - `'Anti-spam holds a scrap with more than two links even when no community turned it on'`.
  - `'The owner, the author and the team delete a scrap; another member cannot'` — 403 `'Você não pode apagar este recado.'`.
  - `'A member who left every community in common can no longer write, become a fan or report; what they wrote stays'`.
  - `'A wall keeps the 500 most recent scraps'` — 500 recados semeados por `store.change('mural-demo', …)`, mais um pelo servidor: 500 no documento, o mais antigo saiu.
  - `'A testimonial waits for the owner: one per author, accept shows it, refuse removes it'` — o segundo do mesmo autor substitui o primeiro e volta a `pending`; só o dono recebe `pending`; aceitar põe em `testimonials`; recusar apaga; o dono remove um aceito.
  - `'Fans: a second toggle undoes the first; the page lists 6 and every fan with fans=all'` — 7 fãs: `count: 7`, `list` com 6, e 7 com `fans=all`.
  - `'Unread counts scraps and testimonials since the last visit, never the owner own nor held ones; seen clears it'`.
  - `'A profile seen in one sub-account never shows the wall of another'` — mesma conta em `demo` e numa segunda subconta; recado em `demo`; a página na outra subconta vem vazia.
  - `'A scrap from a member who deleted the profile keeps the registration name, never part of the e-mail'` — membro sem nome no cadastro aparece como `'Membro'`.
  - `'The mural document goes with the sub-account'` — `isDocument('mural-x')` e `SATELLITE_KINDS.includes('mural')`.
  - `'A new scrap asks for a push to the owner contact; push-contact queues only with a subscription'` — `makeMemberWall` com `change` espião recebe `{ type: 'push-contact', data: { contactId, title: 'Novo recado de Bia', url: '/portal/demo#perfil=<ownerId>', tag: 'mural-<ownerId>' } }`; `pushCommand` sem inscrição não põe nada na fila, com inscrição põe um item.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test test/member-wall.test.mjs`
Expected: FAIL (`member-wall.mjs` não existe; rota `wall` responde 404).

- [ ] **Step 3: Implement** `member-wall.mjs`, os registros em `storage.mjs` e `account-purge.mjs`, `accounts.wallOpen`, `push-contact` em `push-model.mjs`, a criação em `server.mjs` (ao lado de `makeMemberAccounts`, com o `change` da subconta) e a operação `wall` em `routes/portal.mjs`. Documento: `{ walls: { <memberId>: { scraps: [{ id, authorId, body, created, held?, reports: [] }], testimonials: [{ id, authorId, body, created, status: 'pending'|'approved', held? }], fans: { <memberId>: <iso> }, seenAt } } }`, carregado e gravado como `community.mjs` faz com `community-<workspace>` (404 vira documento vazio; a primeira gravação insere). Retenção: `heldReason({ moderation: { keywords: <união das listas de todas as comunidades>, spamPack: true } }, body)`, nunca para a equipe. Nome do autor: `display.name`, depois `name` do cadastro, depois `'Membro'`. Recado novo não retido e depoimento novo não retido pedem `push-contact` para o `contactId` do dono, quando houver: título `Novo recado de <nome>` ou `Novo depoimento de <nome>`, corpo os primeiros 120 caracteres do recado ou `Aceite ou recuse no seu perfil.`. Página: 20 recados por vez, do mais novo para o mais antigo (`offset`). Quem vê o mural é quem vê o perfil (o próprio, a equipe e quem tem comunidade ativa em comum), com a mesma resposta 404 `Perfil indisponível.` para os outros. Sem conta, o mural fica aberto: `walls[id].closed` do desenho não entra, porque sem a etapa 2 não há tela para fechar.

- [ ] **Step 4: Run the tests**

Run: `node --test test/member-wall.test.mjs` e depois `npm test`
Expected: PASS; suíte inteira verde.

- [ ] **Step 5: Commit** `Mural do perfil: recados, depoimentos e fãs por subconta`

### Task 2: Painel Perfis no admin da subconta

**Files:**
- Modify: `member-wall.mjs` (`queue`, `moderate`), `routes/portal.mjs` (operação `wall-admin`), `server.mjs` (regex `portalApi` com `wall-admin`), `ui/communities.js` (painel na lista de comunidades), `ui/community-admin.js` (`profilesPanel`), `ui/locales/es.js`
- Test: `test/member-wall.test.mjs`, `test/community-admin-ui.test.mjs`

**Interfaces:**
- Consumes: Task 1 (`makeMemberWall`, documento do mural).
- Produces:
  - `queue(workspace)` → `{ items: [{ ownerId, owner, kind: 'scrap'|'testimonial', id, author, body, created, held, reports }] }`, retidos e denunciados, do mais novo ao mais antigo.
  - `moderate(workspace, { ownerId, kind, id, action: 'release'|'delete' })` → `queue`. Liberar tira `held` e zera `reports`; um retido liberado pede o push que não saiu na criação.
  - `GET|POST /api/client-portal/<ws>/wall-admin?workspace=<ws>` com `workspaceAccess(…, { modules: ['memberships'] })` e `requireActiveAccount` no POST.
  - `profilesPanel(items)` em `ui/community-admin.js` → HTML do painel (`data-cm="wall-mod"`, `data-act="release"|"delete"`).

- [ ] **Step 1: Write the failing tests**
  - `test/member-wall.test.mjs`: `'The team queue lists held and reported scraps and testimonials; release shows them, delete removes them'` e `'A community moderator cannot reach the profiles queue'` (sessão de membro moderador no `wall-admin` → 401/403).
  - `test/community-admin-ui.test.mjs`: `'Perfis panel lists each held or reported item with Liberar and Apagar, and says when there is nothing to review'` — vazio: `'Nenhum recado ou depoimento para revisar.'`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test test/member-wall.test.mjs test/community-admin-ui.test.mjs`
Expected: FAIL (`queue` e `profilesPanel` não existem).

- [ ] **Step 3: Implement** `queue`, `moderate`, a rota e o painel. O painel fica abaixo dos cartões em Assinaturas → Comunidades, com título **Perfis** e a frase `Recados e depoimentos retidos pela moderação ou denunciados pelos membros.`; carrega depois que a tela desenha (como `data-community-stats`); cada item mostra o tipo, o mural (`no perfil de <dono>`), o autor, o texto, o motivo ou as denúncias, e os botões **Liberar** e **Apagar** (apagar pede confirmação com `ask`). Toasts: `Liberado.` e `Apagado.`. Textos novos do admin com tradução em `ui/locales/es.js`.

- [ ] **Step 4: Run the tests**

Run: `node --test test/member-wall.test.mjs test/community-admin-ui.test.mjs` e `npm test`
Expected: PASS.

- [ ] **Step 5: Commit** `Comunidades: painel Perfis para recados e depoimentos retidos ou denunciados`

### Task 3: O mural no perfil do portal, contador e "Responder"

**Files:**
- Create: `ui/portal-wall.js`
- Modify: `ui/portal-profile.js` (perfil chama o mural; Meu perfil mostra os depoimentos pendentes), `ui/portal-page.js` (busca o mural, ações, contador, `Responder`), `ui/portal-community.js` (link **Recados** com contador na faixa e na lateral), `ui/portal-community.css` e `ui/client-portal.css` (estilos), `server.mjs` (estático `/portal-wall.js`)
- Test: `test/portal-wall-ui.test.mjs`, `test/portal-profile-ui.test.mjs`

**Interfaces:**
- Consumes: Task 1 (`WallPage`, rotas `wall`).
- Produces:
  - `wallSections(wall, { nostalgic = false })` → HTML das seções Recados, Depoimentos e Fãs.
  - `scrapForm(wall)` → formulário (`data-wall-form="scrap"`, `textarea name="body" maxlength="1000"`), ou `<p>Este mural não recebe recados.</p>` quando `!wall.open`.
  - `recadosLink(memberId, unread)` → `<a href="#perfil=<memberId>" class="cp-public-link" data-recados>… Recados <span class="cp-count">n</span></a>` (sem o número quando 0).

- [ ] **Step 1: Write the failing tests** em `test/portal-wall-ui.test.mjs`:
  - `'Wall sections: scraps with author link, time and Responder; approved testimonials; fans count and six faces'`.
  - `'The owner sees pending testimonials with Aceitar and Recusar; the author sees "aguardando aprovação"; others see neither'`.
  - `'A held scrap shows "Em análise" to its author; a closed wall shows "Este mural não recebe recados." instead of the form'`.
  - `'Recados link carries the unread count, and nothing when zero'`.
  - `'Nostálgico profile puts scraps and testimonials in the center column and fans in the right one'` (em `test/portal-profile-ui.test.mjs`).
  - `'Every author text is escaped'` — corpo `<img src=x onerror=1>` sai escapado.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test test/portal-wall-ui.test.mjs test/portal-profile-ui.test.mjs`
Expected: FAIL (`ui/portal-wall.js` não existe).

- [ ] **Step 3: Implement.** O perfil de outro membro (e o próprio, aberto por **Recados**) busca `GET wall/<id>` depois do perfil e desenha as seções; o próprio mural manda `seen` depois de desenhar. Ações por `data-wall="<action>"` e formulários `data-wall-form`, cada uma redesenhando só o mural com a resposta. **Responder** abre `#perfil=<autor>` e foca o campo de recado. **Ver todos** (fãs) refaz a busca com `fans=all`; **Ver mais recados** com `offset`. O contador: depois que a comunidade ou a página inicial desenha, e só com `profiles`, `GET wall` traz `{ memberId, unread }`; **Recados** com o número aparece ao lado de **Meu perfil** (faixa do Nostálgico, lateral do Moderno, início do portal) e o número também marca **Meu perfil**. Recado e depoimento escritos mostram toast `Recado enviado.` / `Depoimento enviado. Ele aparece depois que a pessoa aceitar.`; retido: `Recado enviado. Ele aparece depois da revisão da equipe.`. Apagar pede confirmação (`ask`). `node scripts/sync-public.mjs` no fim.

- [ ] **Step 4: Run the tests and look at it**

Run: `node --test test/portal-wall-ui.test.mjs test/portal-profile-ui.test.mjs` e `npm test`
Expected: PASS. Depois, no navegador com a demo de duas subcontas: os dois estilos, claro e escuro, 375 px; escrever, apagar, denunciar, aceitar depoimento, virar fã, contador some depois de abrir o mural; console sem erro.

- [ ] **Step 5: Commit** `Portal: mural no perfil, Recados com contador e Responder`

### Task 4: Central de ajuda

**Files:**
- Create: `docs-site/src/content/docs/cursos/recados-depoimentos-e-fas.mdx`, `docs-site/roteiros/recados-depoimentos-e-fas.mjs`
- Modify: `docs-site/src/content/docs/comece-aqui/novidades.mdx`, `docs-site/src/content/docs/cursos/perfil-do-membro.mdx` (a caixa "Receber recados" e o "Veja também"), `docs-site/cobertura.json`, `docs-site/src/content/docs/cursos/index.mdx` (por `npm run docs:secoes`)

**Interfaces:**
- Consumes: Tasks 1–3 (as telas que os prints mostram).

- [ ] **Step 1: Write the article** pelo `_modelo.mdx`: para que serve, requisitos (perfil do membro ativo, etapa 2), passo a passo com um print por passo (escrever recado, responder, depoimento esperando aceite, aceitar, virar fã, Recados com contador, painel Perfis), perguntas frequentes (mural fechado; quem vê; retidos; apagar), veja também.
- [ ] **Step 2: Take and send the prints**

Run: `npm --prefix docs-site run capturar -- roteiros/recados-depoimentos-e-fas.mjs`, depois `npm run docs:midia -- enviar docs-site/.midia/cursos/recados-depoimentos-e-fas cursos recados-depoimentos-e-fas` e `npm run docs:midia -- verificar`
Expected: um print por passo, só da Agência Demo local; `verificar` com todos os arquivos no bucket.

- [ ] **Step 3: Novidades, seção e cobertura**

Run: `npm run docs:secoes`, `npm run docs:build`, `npm run docs:test`
Expected: linha `### 2026-12-09 · Recados, depoimentos e fãs no perfil` no topo de Novidades; cartão na seção Cursos; `cobertura.json` marcado; build e testes passam.

- [ ] **Step 4: Commit** `Central de ajuda: recados, depoimentos e fãs`
