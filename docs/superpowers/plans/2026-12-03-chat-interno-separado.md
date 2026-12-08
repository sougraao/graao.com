# Chat interno separado — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dar ao dono da agência duas permissões independentes, "Conversas com clientes" e "Chat interno", para que alguém (um designer) converse com a equipe sem ver conversa nenhuma de cliente.

**Architecture:** o Chat interno vira o módulo `team-chat`, ao lado de `conversations`. O servidor já filtra o estado por módulo (`authorization.mjs workspaceView`): `teamMessages` passa para `team-chat` e perde os avisos das automações para quem não tem `conversations`. A tela de Conversas lê os dois módulos (`chatScope`) e mostra só o chat, só as conversas ou as duas coisas.

**Tech Stack:** Node 24 ESM, `node:test`, front-end em JS puro (`ui/`, espelhado em `public/` por `scripts/sync-public.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-03-chat-interno-separado-design.md`

## Global Constraints

- Trabalho numa worktree própria a partir de `main` (branch `feat/chat-interno-permissao`); o checkout principal tem outros trabalhos pendentes e outra sessão rodando.
- Chave nova: `team-chat`. Rótulos exatos: `Conversas com clientes` (chave `conversations`) e `Chat interno` (chave `team-chat`), nessa ordem, `team-chat` logo depois de `conversations` em `subAccountModules`.
- Aviso de automação = `row.kind === 'automation' || row.author === 'Automação'`.
- O plano SaaS não corta `team-chat`.
- Todo texto novo da tela tem tradução em `ui/locales/es.js`.
- Edite só `ui/`; rode `node scripts/sync-public.mjs` antes de cada commit que muda `ui/`.
- Documentação no mesmo PR (CLAUDE.md): artigo, linha em Novidades, print só da Agência Demo local.

## Review Focus

1. Pessoa com `team-chat` mas sem `conversations` chamando `/api/conversations/live`: responde só o chat, filtrado (teste na Task 1).
2. Usuário antigo com `permissionMode: 'inherit'` e `permissions: ['conversations']` salvo: a migração adiciona `team-chat` sem mudar o modo (teste na Task 2).
3. Agência carregada duas vezes antes de salvar: a migração não duplica `team-chat` (teste na Task 2).
4. Só `team-chat` abrindo `#conversations/tickets` por link antigo: volta para `#conversations` e não desenha a aba (teste na Task 3).
5. Só `conversations` com a caixa `internal` lembrada do estado anterior (`c.inbox.box === 'internal'`): cai na Caixa da equipe, sem erro (teste na Task 3).

---

### Task 1: Permissão no servidor

**Files:**
- Modify: `ui/agency-data.js` (`subAccountModules`)
- Modify: `authorization.mjs` (`readModules`, `commandModules`, `effectiveAccess`, `workspaceView`)
- Modify: `workflow-engine.mjs` (`case 'internal_notification'`)
- Modify: `routes/inbox.mjs`
- Test: `test/chat-interno-permissao.test.mjs` (novo; siga o padrão de `test/production-access.test.mjs`: `blankAgency`, `userAccess`, `effectiveAccess`, `workspaceView`, `requireWorkspaceCommand`)

**Interfaces:**
- Produces: módulo `team-chat` em `subAccountModules`; `export const isAutomationNotice = row => boolean` em `authorization.mjs`; mensagens de `internal_notification` com `kind: 'automation'`.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('Chat interno é um módulo próprio, logo depois de Conversas com clientes', () => {
  const keys = subAccountModules.map(([key]) => key);
  assert.deepEqual(subAccountModules.slice(keys.indexOf('conversations'), keys.indexOf('conversations') + 2),
    [['conversations', 'Conversas com clientes'], ['team-chat', 'Chat interno']]);
});

test('Designer só com Chat interno: recebe só as mensagens da equipe, sem avisos nem conversas', () => {
  // estado com 1 contato, 1 mensagem de cliente, 1 teamMessage de pessoa ('Ana'),
  // 1 aviso novo (kind 'automation') e 1 aviso antigo (author 'Automação')
  const { state } = workspaceView(designer /* modules: ['team-chat'] */, s);
  assert.deepEqual(state.teamMessages.map(m => m.author), ['Ana']);
  assert.deepEqual(state.messages, []);
  assert.deepEqual(state.threads, []);
  assert.doesNotThrow(() => requireWorkspaceCommand(designer, { type: 'team-message', data: { body: 'oi' } }));
  denied(() => requireWorkspaceCommand(designer, { type: 'message', data: {} }), 403);
});

test('Só Conversas com clientes: sem Chat interno nem avisos', () => {
  const { state } = workspaceView(atendente /* modules: ['conversations'] */, s);
  assert.deepEqual(state.teamMessages, []);
  assert.equal(state.messages.length, 1);
  denied(() => requireWorkspaceCommand(atendente, { type: 'team-message', data: { body: 'oi' } }), 403);
});

test('Com as duas, os avisos das automações continuam no Chat interno', () => {
  // modules: ['conversations', 'team-chat'] → teamMessages com os 3 itens
});

test('Plano SaaS sem team-chat não corta o Chat interno', () => {
  // agency.plans = [{ id: 'p1', modules: ['contacts'] }]; usuário 'inherit' → hasModule(access, 'team-chat') === true,
  // hasModule(access, 'conversations') === false
});

test('Aviso de automação grava kind automation', () => {
  // rodar um fluxo com a ação internal_notification (veja test/workflow-channels.test.mjs, helper `notes`)
  // → a última teamMessage tem kind === 'automation' e author === 'Automação'
});

test('A rota ao vivo aceita quem tem só o Chat interno e devolve só o chat', async t => {
  // makeServer como em test/white-label-entrada.test.mjs; usuário de conta com permissions ['team-chat'];
  // GET /api/conversations/live?workspace=<id> → 200, body.teamMessages sem avisos, body.messages vazio;
  // usuário sem nenhum dos dois → 403
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/chat-interno-permissao.test.mjs`
Expected: FAIL (o módulo `team-chat` não existe; o rótulo ainda é `Conversas`).

- [ ] **Step 3: Implementar**

- `subAccountModules`: troque o rótulo de `conversations` e insira `['team-chat', 'Chat interno']` logo depois.
- `authorization.mjs`: `readModules.teamMessages = 'team-chat'`; `commandModules['team-message'] = 'team-chat'`; exporte `isAutomationNotice`; em `workspaceView`, depois do laço de `readModules`, se `!hasModule(access, 'conversations')` e houver `view.teamMessages`, filtre fora `isAutomationNotice`. O ramo `modules === null` não muda (acesso total tem os dois).
- `effectiveAccess`: quando há `planModules`, `modules` recebe também `'team-chat'` se `hasModule(actor, 'team-chat')` e o plano não o listar.
- `workflow-engine.mjs`: `internal_notification` grava `{ author: 'Automação', kind: 'automation', body }`.
- `routes/inbox.mjs`: chame `workspaceAccess(req, res, id, { support: true })` sem `modules` e recuse com 403 (`'Seu usuário não tem permissão para este módulo.'`) se `!hasModule(who, 'conversations') && !hasModule(who, 'team-chat')`. Importe `hasModule` de `../authorization.mjs`.

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/chat-interno-permissao.test.mjs test/production-access.test.mjs test/inbox.test.mjs test/inbox-live.test.mjs test/workflow-channels.test.mjs`
Expected: PASS. Ajuste testes antigos só onde esperam o rótulo `Conversas` ou `teamMessages` sob `conversations`.

- [ ] **Step 5: Commit**

```bash
node scripts/sync-public.mjs
git add ui/agency-data.js public/agency-data.js authorization.mjs workflow-engine.mjs routes/inbox.mjs test/chat-interno-permissao.test.mjs
git commit -m "feat(permissoes): Chat interno vira módulo próprio, separado das conversas com clientes"
```

---

### Task 2: Ninguém perde o Chat interno na atualização

**Files:**
- Modify: `agency-model.mjs` (`blankAgency`, `hydrateAgency`)
- Test: `test/chat-interno-permissao.test.mjs`

**Interfaces:**
- Consumes: módulo `team-chat` (Task 1).
- Produces: campo `teamChatSplit: true` no estado da agência (marca de migração feita).

- [ ] **Step 1: Escrever os testes que falham**

```js
test('Quem tinha Conversas ganha o Chat interno uma vez só', () => {
  const state = { ...blankAgency(), users: [
    { id: 'a', role: 'Account User', permissionMode: 'restricted', permissions: ['conversations', 'contacts'] },
    { id: 'b', role: 'Account User', permissionMode: 'inherit', permissions: ['conversations'] },
    { id: 'c', role: 'Account User', permissionMode: 'restricted', permissions: ['contacts'] }
  ] };
  delete state.teamChatSplit;                       // agência de antes da mudança
  hydrateAgency(state);
  assert.deepEqual(state.users.map(u => u.permissions), [['conversations', 'contacts', 'team-chat'], ['conversations', 'team-chat'], ['contacts']]);
  assert.equal(state.users[1].permissionMode, 'inherit');
  assert.equal(state.teamChatSplit, true);
  hydrateAgency(state);                             // carregada de novo
  assert.equal(state.users[0].permissions.filter(p => p === 'team-chat').length, 1);
  state.users[0].permissions = ['conversations'];   // o dono desmarcou depois
  hydrateAgency(state);
  assert.deepEqual(state.users[0].permissions, ['conversations']);
});

test('Agência nova já nasce migrada', () => assert.equal(blankAgency().teamChatSplit, true));
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/chat-interno-permissao.test.mjs`
Expected: FAIL nos dois testes novos.

- [ ] **Step 3: Implementar**

`blankAgency()` ganha `teamChatSplit: true`. Em `hydrateAgency`, **antes** do laço que copia os padrões de `blankAgency` (senão a marca vem preenchida e a migração nunca roda): se `!state.teamChatSplit`, para cada `user` de `state.users || []` com `Array.isArray(user.permissions)`, `includes('conversations')` e sem `'team-chat'`, acrescente `'team-chat'` no fim; depois `state.teamChatSplit = true`.

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/chat-interno-permissao.test.mjs test/production-access.test.mjs test/platform-storage.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add agency-model.mjs test/chat-interno-permissao.test.mjs
git commit -m "feat(permissoes): quem tinha Conversas ganha o Chat interno na atualização"
```

---

### Task 3: Tela de Conversas, menu e app do celular

**Files:**
- Modify: `ui/conversations.js` (`chatScope`, `conversationPage`)
- Modify: `ui/inbox.js` (`navPanel`, `teamChat`, `inboxPage`, o diálogo de `inboxNew` em `inboxClick`)
- Modify: `ui/app.js` (`allowedView`, `appSidebar`, `route`)
- Modify: `ui/mobile-app-view.js` (ações rápidas), `ui/mobile-home-data.js` (bloco `replies`)
- Modify: `ui/locales/es.js`
- Test: `test/chat-interno-tela.test.mjs` (novo; monte `c` como em `test/inbox-live.test.mjs`, com `access: { modules: [...] }`)

**Interfaces:**
- Consumes: módulos `conversations` e `team-chat` em `c.access.modules` (`null`/ausente = acesso total).
- Produces: `export const chatScope = modules => ({ clients: boolean, team: boolean })` em `ui/conversations.js`; em `allowedView`, os ids `'conversations'` (a página: clients ou team), `'client-chats'` (só clients) e `'team-chat'` (só team).

- [ ] **Step 1: Escrever os testes que falham**

```js
test('chatScope: acesso total tem os dois; cada módulo libera a sua parte', () => {
  assert.deepEqual(chatScope(null), { clients: true, team: true });
  assert.deepEqual(chatScope(['team-chat']), { clients: false, team: true });
  assert.deepEqual(chatScope(['conversations']), { clients: true, team: false });
});

test('Só Chat interno: a página é o chat, sem abas, sem caixas e sem conversas', () => {
  const html = conversationPage(cWith(['team-chat'], { tab: '' }), inboxPage);
  assert.match(html, /<h1>Chat interno<\/h1>/);
  assert.match(html, /data-form="team-message"/);
  for (const part of ['class="inbox-nav"', 'class="thread-items"', '#conversations/tickets', 'data-inbox-nav']) assert.ok(!html.includes(part), part);
});

test('Só Conversas com clientes: some a caixa Chat interno e a opção de falar com a equipe', () => {
  const c = cWith(['conversations']);
  c.inbox = { ...c.inbox, box: 'internal' };       // caixa lembrada de antes
  const html = inboxPage(c);
  assert.ok(!html.includes('data-inbox-box="internal"'));
  assert.ok(!html.includes('data-form="team-message"'));
  assert.match(html, /Caixa da equipe/);
});

test('Com as duas, a página fica como hoje', () => {
  const html = conversationPage(cWith(null), inboxPage);
  assert.match(html, /<h1>Conversas<\/h1>/);
  assert.ok(html.includes('data-inbox-box="internal"'));
  assert.ok(html.includes('#conversations/tickets'));
});

test('Textos novos têm tradução em espanhol', () => {
  // cada texto novo de conversations.js/inbox.js/app.js ('Chat interno', o desc da página só-chat) existe como chave em ui/locales/es.js
});
```

Para o redirecionamento de `#conversations/<aba>` e o rótulo do menu (código em `app.js`, que não roda no Node), um teste de leitura do fonte no estilo de `test/rodape.test.mjs`: `app.js` chama `location.replace('#conversations')` quando a página é só chat e há aba, e `appSidebar` troca o rótulo para `'Chat interno'`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/chat-interno-tela.test.mjs`
Expected: FAIL (`chatScope` não existe).

- [ ] **Step 3: Implementar**

- `chatScope`: `modules` que não é array conta como acesso total.
- `conversationPage`: com `!clients`, `pageShell` sem `tabs`, título `Chat interno`, desc `Converse com a equipe desta subconta. Os clientes não veem estas mensagens.`, `className: 'conversations-page is-inbox'`, `content: inbox(c)`.
- `inboxPage`: com `!clients`, devolve só o `teamChat` dentro de `.conversation-page .inbox-shell.internal`, sem `navPanel` e sem o botão `data-inbox-nav` do cabeçalho do chat. Com `!team` e `st.box === 'internal'`, `st.box = 'team'`. `navPanel` e o diálogo de `inboxNew` não mostram a opção de equipe quando `!team`.
- `allowedView`: `'conversations'` → `clients || team`; `'client-chats'` → `clients`; `'team-chat'` → `team` (leia de `c.access?.modules` via `chatScope`).
- `route`: se a view é `conversations`, há `tab` e `!clients`, `location.replace('#conversations')` e `return`. A checagem de `key === 'link'` passa a usar `allowedView('client-chats')`.
- `appSidebar`: o item `conversations` com `!clients` vira `{ label: tr('Chat interno'), icon: 'chat' }`.
- Celular: `allowed('conversations')` das ações rápidas (`new-thread`) e do bloco `replies` passa a `allowed('client-chats')`. A aba de baixo continua usando a rota `conversations` e abre o chat.
- `es.js`: as traduções dos textos novos.

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/chat-interno-tela.test.mjs test/inbox.test.mjs test/inbox-live.test.mjs test/mobile-home.test.mjs test/espanhol-revisado.test.mjs`
Expected: PASS

- [ ] **Step 5: Conferir no navegador**

`preview_start` com `graao-demo` (Agência Demo, porta 4319). Crie um usuário de conta com só `Chat interno` e use **Agir como**: menu mostra "Chat interno", a página abre no chat, `#conversations/tickets` volta, nenhum aviso de automação aparece. Repita com só `Conversas com clientes` e com as duas. Sem erros no console.

- [ ] **Step 6: Commit**

```bash
node scripts/sync-public.mjs
git add ui/conversations.js ui/inbox.js ui/app.js ui/mobile-app-view.js ui/mobile-home-data.js ui/locales/es.js public/ test/chat-interno-tela.test.mjs
git commit -m "feat(conversas): página só com o Chat interno para quem não atende clientes"
```

---

### Task 4: Documentação e verificação final

**Files:**
- Modify: `docs-site/src/content/docs/configuracoes/usuarios-e-permissoes.mdx`
- Modify: `docs-site/src/content/docs/comece-aqui/novidades.mdx`
- Modify (se mudar o print): `docs-site/roteiros/usuarios-e-permissoes.mjs`

- [ ] **Step 1: Artigo**

No passo 3 do artigo, cite as duas caixas (`Conversas com clientes` e `Chat interno`). Nova pergunta frequente: "Como libero só o chat com a equipe, sem as conversas com clientes?", com o exemplo do designer, dizendo que essa pessoa não vê os avisos das automações e que quem já tinha Conversas ganhou o Chat interno.

- [ ] **Step 2: Print**

Refaça o print `03-acesso-e-modulos` com o roteiro da Agência Demo (a grade agora mostra `Conversas com clientes` e `Chat interno`), envie com `npm run docs:midia -- enviar <pasta> configuracoes usuarios-e-permissoes` e confira com `npm run docs:midia -- verificar`. Atualize o `src` e o `alt` do `<Print>`.

- [ ] **Step 3: Novidades**

No topo de `novidades.mdx`: `### 2026-12-03 · Chat interno separado das conversas com clientes`, uma frase e o link `/configuracoes/usuarios-e-permissoes/`.

- [ ] **Step 4: Verificar tudo**

Run: `npm test`, `npm run docs:test`, `npm run docs:build`, `node scripts/sync-public.mjs --check`
Expected: tudo passa; `public está em dia com ui/.`

- [ ] **Step 5: Commit**

```bash
git add docs-site/
git commit -m "docs(permissoes): Chat interno e Conversas com clientes no artigo de usuários"
```
