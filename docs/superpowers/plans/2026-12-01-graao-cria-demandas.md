# Graao cria demandas e menções com @ e # — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o Pergunte ao Graao cria e distribui demandas na Produção. Pessoas, clientes, telas e registros viram pílulas de menção (`@` e `#`) no chat e nos comentários das demandas, com identificador único por pessoa e por cliente.

**Architecture:**
- **Gramática:** um módulo único (`ui/mention-format.js`), usado pelo servidor e pelo navegador. A marca guardada no texto carrega o id; a forma curta (`@luiz`, `#producao`, `#D-0012`) é convertida pelo servidor ao salvar.
- **Servidor (`mentions.mjs`):** confere as menções contra um diretório montado do documento da agência, com as permissões de quem escreve, e serve diretório e cartões em `routes/mentions.mjs`.
- **Chat:** passa a usar ferramentas nativas da OpenAI (`graao-chat-tools.mjs`), executadas pelo mesmo `runCommand` das telas.

**Tech Stack:** Node 24 (ESM, `node:test`), `marked` + DOMPurify já vendorizados em `ui/vendor/`, SQLite/Supabase pelo `store`, OpenAI Chat Completions com `tools` e `stream: true`.

**Spec:** `docs/superpowers/specs/2026-12-01-graao-cria-demandas-design.md`. Leia junto com este plano. As seções citadas como "spec 5.3" etc. são de lá.

## Global Constraints

- **Identificador:**
  - regex `^[a-z][a-z0-9-]{1,29}$`;
  - reservados `todos, equipe, agencia, graao, dono, cliente, admin, suporte`;
  - único por agência, num espaço só para pessoas e clientes.
- **Marca guardada:** `@[Rótulo](pessoa|cliente:alvo)` e `#[Rótulo](tela|demanda|post:alvo)`. O rótulo tem de 1 a 80 caracteres, sem `]` nem quebra de linha.
- **Limites:**
  - 30 menções por pedido de cartões;
  - 4 rodadas de ferramentas por resposta;
  - 5 demandas criadas por resposta;
  - 10 avisos de menção por comentário;
  - 5 subcontas com registros conferidas por mensagem do chat.
- **Prazo de `criar_demanda`:** `AAAA-MM-DD` ou `AAAA-MM-DDTHH:mm`, no fuso da subconta (`profile.timezone`, padrão `America/Sao_Paulo`). Só a data quer dizer 18:00.
- **Paleta:**
  - pessoa: neon `#1FE5F0`;
  - cliente: laranja `#FF6B1A`;
  - `#`: cinza neutro;
  - contraste AA nos temas claro e escuro (`:root[data-theme="dark"]`, como em `ui/graao-chat.css:58`). Confira com a ferramenta `check_contrast_wcag`.
- **Textos:** "o Graao", no masculino. Todo texto novo de tela entra também em `ui/locales/es.js` (chave em português, valor em espanhol latino).
- **Frente:** `ui/` é a fonte. Todo arquivo novo de `ui/` entra em `staticFiles` (`server.mjs:196`). Antes de cada commit que mexe em `ui/`, rode `node scripts/sync-public.mjs`.
- **Commits:** na branch `feat/graao-cria-demandas`, sem push. Nunca entram `reports/`, `research_notes/` nem `docs/google-verificacao/`.
- **Verificação antes de cada commit:** `npm test`, `npm run lint` e `npm run typecheck`.

## Review Focus

1. **Menção dentro de código.** A marca ou `@luiz` dentro de crase ou bloco ``` continua código: nada de pílula e nada de conversão. Testes nas Tarefas 4 e 7.
2. **Duas subcontas criadas ao mesmo tempo com o mesmo nome** recebem identificadores diferentes (`padaria`, `padaria-2`). Teste na Tarefa 2.
3. **Identificador digitado como `@Luíz Costa`** vira `luiz-costa`, e não erro de formato. Teste na Tarefa 2.
4. **Conversa antiga** (sem marcas) e **menção a demanda excluída** desenham sem erro; a excluída aparece riscada. Testes nas Tarefas 5 e 7.
5. **Resposta interrompida no meio de uma marca:** a marca incompleta fica escondida, e a mensagem salva como interrompida também passa pela conferência. Testes nas Tarefas 7 e 11.

---

### Task 1: Gramática, identificador e catálogo de telas

**Files:**
- Create: `ui/mention-format.js`
- Modify: `server.mjs:196` (`staticFiles`: `/mention-format.js`)
- Test: `test/mention-format.test.mjs`

**Interfaces:**
- Produces:
  - `HANDLE: RegExp`, `reservedHandles: string[]`
  - `normalizeHandle(raw: string): string`
  - `handleProblem(handle: string): string`: `''` se vale; senão, a mensagem
  - `suggestHandle(name: string, taken: Set<string>, { person?: boolean }): string`
  - `mentionScreens: Array<{ key, handle, name, icon, desc, scope: 'account'|'agency', module: string|null, route: string }>`
  - `parseMentions(text): Array<{ sigil, label, kind, target, ref, start, end }>`
  - `shortMentions(text): Array<{ sigil, word, start, end }>`
  - `mentionToken({ kind, target }, label): string`
  - `refParts(ref): { kind, id, workspace?, key? } | null`
  - `plainText(text): string`

Catálogo (`handle` / `route`):
- **Subconta, `module` igual à chave:**
  - `painel`/`dashboard`, `conversas`/`conversations`, `calendarios`/`calendars`, `contatos`/`contacts`;
  - `oportunidades`/`opportunities`, `pagamentos`/`payments`, `automacao`/`automation`, `sites`/`sites`;
  - `midia`/`media`, `reputacao`/`reputation`, `relatorios`/`reporting`, `producao`/`production`.
- **Subconta, exceção:** `planejador-social`/`marketing/social`, com `module: 'marketing'`.
- **Agência, `module: null`:**
  - `painel-da-agencia`/`agency/dashboard`, `minhas-demandas`/`agency/my-demands`, `subcontas`/`agency/accounts`;
  - `fluxos-de-producao`/`agency/production-flows`, `setups-de-conta`/`agency/snapshots`, `configurador-saas`/`agency/saas`;
  - `prospeccao`/`agency/prospecting`, `prancheta`/`agency/prancheta`.
- Nomes e ícones como no menu (`subAccountModules`, `agencyNav`).

- [ ] **Step 1: Write the failing tests** in `test/mention-format.test.mjs`:
  - `normalizeHandle`:
    - `'@Luíz Costa'` → `'luiz-costa'`;
    - `'  Ana_Bia!! '` → `'ana-bia'`;
    - `'João--da   Silva'` → `'joao-da-silva'`;
    - o resultado tem no máximo 30 caracteres.
  - `handleProblem`:
    - `'luiz'` → `''`;
    - `'l'`, `'2luiz'` e `'luiz_c'` → texto que contém `'2 a 30 caracteres'`;
    - `'todos'` → texto que contém `'reservado'`.
  - `suggestHandle`:
    - `('Luiz Costa', new Set(), { person: true })` → `'luiz'`;
    - com `luiz` ocupado → `'luiz-costa'`;
    - com os dois ocupados → `'luiz-2'`;
    - `('Padaria do Zé', new Set())` → `'padaria-do-ze'`;
    - `('Equipe', new Set())` → `'equipe-2'` (reservado);
    - `('99 Burgers', new Set())` → `'cliente'` (não começa com letra).
  - `parseMentions('Oi @[luiz](pessoa:u1) e #[D-0012 Banner](demanda:w1/d1).')`:
    - duas menções, com `ref` `'pessoa:u1'` e `'demanda:w1/d1'`;
    - `start`/`end` cobrem a marca.
  - `parseMentions('@[x](tela:producao)')` e `parseMentions('#[x](pessoa:u1)')` → `[]` (sinal e tipo trocados).
  - `parseMentions('@[a]b](pessoa:u1)')` → `[]`.
  - `shortMentions('falar com @luiz e ana@soci.com sobre #D-0012 (#producao)')` → palavras `['luiz', 'D-0012', 'producao']`.
  - **Review Focus 1:** `shortMentions('use `@luiz` e\n```\n#producao\n```')` → `[]`.
  - `refParts('tela:calendars@w1')` → `{ kind: 'tela', key: 'calendars', workspace: 'w1' }`.
  - `refParts('demanda:w1/d1')` → `{ kind: 'demanda', workspace: 'w1', id: 'd1' }`.
  - `plainText('Oi @[luiz](pessoa:u1)')` → `'Oi @luiz'`.
  - Catálogo: todo `handle` passa no `HANDLE` e é único; `mentionScreens.find(s => s.handle === 'producao').route === 'production'`.
- [ ] **Step 2: Run** `node --test test/mention-format.test.mjs`. Expected: FAIL (o módulo não existe).
- [ ] **Step 3: Implement `ui/mention-format.js`.**
  - Marca: `/([@#])\[([^\]\n]{1,80})\]\((pessoa|cliente|tela|demanda|post):([A-Za-z0-9_./@-]{1,160})\)/g`. Combinações válidas: `@` com `pessoa` e `cliente`; `#` com o resto.
  - Forma curta: só no começo, ou depois de espaço, quebra ou `(`. As palavras são `[a-z][a-z0-9-]{1,29}` ou `D-\d{4,}`.
  - Ignore trechos entre crases (inline e blocos ```) e trechos já dentro de uma marca completa.
  - `suggestHandle` com `person`:
    - base 1: primeiro nome;
    - base 2: primeiro e último nome;
    - depois, a base 1 com `-2`, `-3`…
  - `suggestHandle` sem `person`: o nome inteiro, depois `-2`, `-3`…
  - Base inválida: `pessoa` ou `cliente`. Base reservada ou ocupada: vai para a próxima.
- [ ] **Step 4: Run** `node --test test/mention-format.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `node scripts/sync-public.mjs`, `git add ui/mention-format.js public/mention-format.js server.mjs test/mention-format.test.mjs` e `git commit -m "feat: gramática das menções e identificadores"`.

### Task 2: Identificadores no documento da agência

**Files:**
- Modify: `agency-model.mjs` (`sanitize`, `executeAgency` casos `save` users, `profile`, `account-meta`)
- Modify: `ui/agency-data.js:89` (campo `['handle', 'Identificador', 'handle']` em `users`)
- Modify: `server.mjs` (`createAccount` :900, `ensureAccounts` :629, `agencyPayload`)
- Test: `test/handles.test.mjs`

**Interfaces:**
- Consumes: `normalizeHandle`, `handleProblem`, `suggestHandle` (Task 1)
- Produces (`agency-model.mjs`):
  - `handleOwners(agency): Map<string, { kind: 'pessoa'|'cliente', id: string, name: string }>`. O dono tem id `'owner'` e o identificador em `agency.profile.handle`.
  - `claimHandle(agency, raw, { kind, id, name, fallback = false }): string`:
    - vazio gera uma sugestão;
    - formato errado ou reservado: `fail(mensagem, 400)`;
    - ocupado por outro: com `fallback`, devolve uma sugestão livre; sem ele, `fail('@x já é de Nome. Que tal @y?', 409)`.
  - `assignHandles(agency): boolean` dá identificador a quem não tem, nesta ordem: dono, `users` por `created`, `accounts` por `created` e id. Devolve se mudou algo.
- Produces (`server.mjs`): `handlesReady(agencyId, agency, workspaces): Promise<agency>`:
  - roda `ensureAccounts`;
  - se `assignHandles` mudaria algo, grava por `changeAgency(a => { ensureAccounts(a, workspaces); assignHandles(a); })`;
  - devolve a agência gravada.

- [ ] **Step 1: Write the failing tests** in `test/handles.test.mjs`. Use `executeAgency` direto sobre `blankAgency()` com usuários e contas de exemplo, e `makeServer` com `createSqliteStore(':memory:')` para os casos de servidor, como em `test/production-routes.test.mjs`:
  - `save` de um usuário sem `handle` grava `handle: 'luiz'`. Um segundo "Luiz Prado" grava `'luiz-prado'`.
  - `save` com `handle: 'luiz'` já usado por outro → status 409, mensagem `'@luiz já é de Luiz Costa. Que tal @luiz-prado?'`.
  - **Review Focus 3:** `save` com `handle: '@Luíz Costa'` → grava `'luiz-costa'`.
  - `account-meta` com o `handle` de uma pessoa → 409. Sem `handle` no pedido → mantém o atual.
  - `profile` com `handle: 'equipe'` → 400, mensagem com `'reservado'`.
  - `assignHandles` numa agência sem identificadores dá um a cada um, sem repetir, e devolve `true`; na segunda chamada, `false`.
  - Servidor: `POST` de criar subconta (a rota que chama `createAccount`) sem `handle`, com nome "Padaria", grava `agency.accounts[id].handle === 'padaria'`.
  - **Review Focus 2:** dois `createAccount` em paralelo (`Promise.all`) com o nome "Padaria" → identificadores `padaria` e `padaria-2`, nessa ou na ordem inversa, sem erro.
  - `createAccount` com `handle` ocupado → 409, e nenhuma subconta é criada (`listWorkspaces` não cresce).
  - `GET` do painel da agência numa agência antiga sem identificadores devolve todos preenchidos, e o documento salvo fica com eles.
- [ ] **Step 2: Run** `node --test test/handles.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `sanitize` aceita o tipo `handle` (texto até 40). A validação de verdade fica em `claimHandle`, chamado em `save` (users), `profile` e `account-meta`, que gravam o resultado.
  - `createAccount`:
    - antes do `store.insert`, valida o `input.handle` com `claimHandle(agency, …)`, sem gravar;
    - dentro do `changeAgency`, grava `claimHandle(a, handle, { …, fallback: true })`.
  - Chame `handlesReady` em `agencyPayload`. A Tarefa 11 chama na rota do chat, e a Tarefa 5 na rota das menções.
- [ ] **Step 4: Run** `node --test test/handles.test.mjs` e depois `npm test`. Expected: PASS, sem quebrar os testes de agência existentes.
- [ ] **Step 5: Commit**: `feat: identificador único por pessoa e por subconta`.

### Task 3: Campo Identificador nos formulários

**Files:**
- Create: `ui/handle-field.js`
- Modify: `ui/agency.js` (renderização do tipo `handle` nos campos de coleção; `accountForm` :496; diálogo de `account-meta`; perfil :1061)
- Modify: `ui/locales/es.js`, `server.mjs:196`
- Test: `test/handle-field.test.mjs`

**Interfaces:**
- Consumes: `normalizeHandle`, `suggestHandle` (Task 1)
- Produces:
  - `handleFieldHtml({ value = '', from, person = false, id }): string` — o rótulo "Identificador", o prefixo `@`, `name="handle"`, `maxlength="30"`, `autocomplete="off"`, `spellcheck="false"`, `data-handle-from="<nomes dos campos separados por espaço>"`, `data-handle-person` quando `person`, e a dica "Usado para mencionar com @. Letras minúsculas, números e hífen.";
  - `installHandlePrefill(root: Element): void` — enquanto o campo não foi tocado, ele acompanha os campos de origem por `suggestHandle(…, new Set(), { person })`. Digitar no campo marca `data-touched`, e sair dele aplica `normalizeHandle`.

- [ ] **Step 1: Write the failing test.** `handleFieldHtml({ value: 'soci', from: 'name' })` contém:
  - `name="handle"`;
  - `value="soci"`;
  - `data-handle-from="name"`;
  - o texto `@`.
  - Com `value: '"><script>'`, sai escapado.
- [ ] **Step 2: Run** `node --test test/handle-field.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement `ui/handle-field.js` e use em `ui/agency.js`:**
  - pessoa (`from: 'first last'`, `person: true`);
  - Criar subconta (`from: 'name'`);
  - edição da subconta (valor atual);
  - perfil do dono (`from: 'first last'`, `person: true`).
  - Chame `installHandlePrefill` quando cada diálogo e formulário abre.
  - Os erros 409 e 400 do servidor aparecem no `form-status` do formulário, como os outros erros.
  - Na lista da Equipe (`ui/agency.js:1156`) e na de Subcontas, o `@identificador` aparece embaixo do nome, em texto pequeno, para quem quiser saber como mencionar.
  - Textos em `es.js`.
- [ ] **Step 4: Run** `node --test test/handle-field.test.mjs` e `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `node scripts/sync-public.mjs` e `feat: campo Identificador no cadastro de pessoas e subcontas`.

### Task 4: Diretório e conferência das menções

**Files:**
- Create: `mentions.mjs`
- Test: `test/mentions-check.test.mjs`

**Interfaces:**
- Consumes:
  - Task 1 (gramática, catálogo) e Task 2 (`handleOwners`);
  - `productionPeople`, `canProduce` (`production-access.mjs`);
  - `inTrash` (`agency-model.mjs`);
  - `hasModule` (`authorization.mjs`).
- Produces:
  - `mentionDirectory({ agency, who, workspaces, scope, state? }): { scope, people: [{ id, handle, name, role }], clients: [{ id, handle, name }], screens: [{ key, handle, name, icon, scope, module }], demands: [{ id, code, title }] }`:
    - `scope` é `'agency'` ou o id da subconta;
    - `state` é o estado da subconta, só no escopo de subconta;
    - as regras de cada escopo estão na tabela da spec 5.6;
    - `demands` só existe no escopo de subconta.
  - `checkMentions(text, { directory, recordLabel }): Promise<{ text, refs: string[], people: string[] }>`:
    - `recordLabel(kind: 'demanda'|'post', workspace, id): Promise<string|null>` devolve o rótulo atual ou `null`;
    - `people` são os ids de pessoas mencionadas e válidas, sem repetição.

- [ ] **Step 1: Write the failing tests** with a fixture agency: dono `@ana`, usuários `@luiz` (Agency User) e `@bia` (Account User com `accounts: ['w1']`, `production: true`); subcontas `w1` `@soci` e `w2` `@lumiere`; `w3` na lixeira.
  - **Agência como o dono:**
    - `'Fale com @luiz sobre @soci'` → `'Fale com @[luiz](pessoa:u-luiz) sobre @[soci](cliente:w1)'`;
    - `people` é `['u-luiz']`.
  - **Agência como Bia:** `'@lumiere'` fica texto (ela não abre `w2`), e `'@[x](cliente:w3)'` vira `'x'` (lixeira).
  - **Rótulo ajustado:** `'@[luizinho](pessoa:u-luiz)'` → `'@[luiz](pessoa:u-luiz)'`.
  - **Tela no chat:**
    - `'#producao da @soci'` → `'#[Produção](tela:production@w1) da @[soci](cliente:w1)'`;
    - `'#producao de @soci e @lumiere'` → `#producao` fica texto;
    - `'#minhas-demandas'` → `'#[Minhas demandas](tela:agency/my-demands)'`.
  - **Comentário (escopo `w1`):**
    - `'@soci'` fica texto;
    - `'#D-0001'` → `'#[D-0001 Banner](demanda:w1/d1)'`;
    - `'@luiz'` vira menção só se `canProduce(agency, 'u-luiz', 'w1')`. Monte um caso de cada.
  - **Registros:** `recordLabel` devolvendo `null` → `'#[x](demanda:w1/zz)'` vira `'x'`.
  - **Limite:** marcas de registro de 6 subcontas diferentes → as da 6ª viram texto.
  - **Review Focus 1:** `'`@luiz`'` e um bloco ``` com `@[luiz](pessoa:u-luiz)` saem iguais à entrada.
- [ ] **Step 2: Run** `node --test test/mentions-check.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement `mentions.mjs`.** Converta primeiro a forma curta (spec 5.6), depois confira as marcas, de trás para frente para não perder posições.
- [ ] **Step 4: Run** `node --test test/mentions-check.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: diretório e conferência das menções`.

### Task 5: Cartões, leitura do índice por chave e rotas

**Files:**
- Modify: `storage.mjs` (`productionRows` no SQLite, perto de `:258`, e no Supabase)
- Modify: `production-access.mjs` (extrair `productionWorkspaceIds`)
- Modify: `routes/production.mjs:20` (usar o helper)
- Modify: `mentions.mjs` (`mentionCards`)
- Create: `routes/mentions.mjs`
- Modify: `server.mjs` (registrar a rota, perto de `:2603` e `:2748`)
- Test: `test/mentions-routes.test.mjs`

**Interfaces:**
- Produces:
  - `store.productionRows(keys: string[]): Promise<Row[]>`: linhas de `go_production_index` por `key`, abertas e fechadas;
  - `productionWorkspaceIds(agency, who, activeWorkspaces): { ids: string[]|null, open: Set<string> }`: o mesmo resultado de `allowedWorkspaces` hoje, sem os nomes;
  - `mentionCards({ refs, detail, agency, who, workspaces, store }): Promise<Record<ref, { label, deleted?: true, card?: object } | null>>`:
    - os campos de cartão são os da spec 5.3, e `card` só vem com `detail`;
    - o cartão de pessoa leva `teamUrl: '/app#agency/settings/users'` só quando `who.settings`;
    - `refs` chegam como `ref|rótulo`, separados por vírgula e com `encodeURIComponent` em cada item;
  - rotas:
    - `GET /api/mentions/directory?scope=agency|<ws>`;
    - `GET /api/mentions/cards?refs=<a,b>&detail=1`.

- [ ] **Step 1: Write the failing tests** (servidor SQLite, no padrão de `test/production-routes.test.mjs`):
  - Diretório `scope=agency` como dono traz pessoas e clientes com `handle`. Como Account User, só as subcontas de `accounts`.
  - Diretório `scope=w1` sem a Produção → 403. Com a Produção, traz `demands`.
  - Cartões de `pessoa`, `cliente`, `tela` e `demanda`, com e sem `detail`, **sem nenhum `store.load` de subconta**. Envolva `store.load` num contador e filtre os ids de subconta.
  - Cartão de `post` com `detail=1` carrega a subconta uma vez.
  - Cartão de pessoa: tem `teamUrl` para o dono e não tem para um Agency User.
  - Cliente fora do acesso → `null`.
  - **Review Focus 4:** demanda excluída → `{ label: 'D-0001 …', deleted: true }`. O rótulo vem da marca pedida: a rota recebe `refs` como `ref|rótulo`.
  - 31 menções → 400, `'Peça no máximo 30 menções por vez.'`.
- [ ] **Step 2: Run** `node --test test/mentions-routes.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - A rota chama `handlesReady` antes de montar diretório ou cartão.
  - A contagem "na vez" da pessoa usa `store.productionList({ agencyId, workspaceIds, personId, open: true, limit: 999 })`, mostrando "999+" acima disso.
  - Os contadores do cliente vêm de `productionList({ workspaceIds: [ws] })` com `dueBucket`.
- [ ] **Step 4: Run** `node --test test/mentions-routes.test.mjs test/production-routes.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: cartões e diretório das menções`.

### Task 6: Menção nos comentários avisa a pessoa

**Files:**
- Modify: `routes/action.mjs:28-38` (deps `loadAgency`, `listWorkspaces` já existe; pré-passo de `demand-comment`)
- Modify: `server.mjs:2562` (passar `loadAgency`)
- Modify: `production-model.mjs:479` (`commentDemand`)
- Test: `test/production-mentions.test.mjs`

**Interfaces:**
- Consumes: `mentionDirectory`, `checkMentions` (Task 4)
- Produces:
  - em `runCommand`, para `demand-comment`: `command.data.text` conferido e `command.data.mentions: string[]`, sempre definidos pelo servidor;
  - em `commentDemand`, um `notice` por pessoa:
    - título `` `${person.name || 'Alguém'} mencionou você: ${demand.title}` ``;
    - corpo `stepLine`;
    - `url` da demanda;
    - `tag` `` `mention-${commentId}` ``.

- [ ] **Step 1: Write the failing tests** (pela rota `/api/action`, como em `test/production-demands.test.mjs`):
  - Dona Ana comenta `'@bia veja'` → o comentário salvo tem `'@[bia](pessoa:u1) veja'`, e `workflowOutbox` ganha um `production-push` com `personId: 'u1'` e título `'Dona Ana mencionou você: Post de Natal'`.
  - Comentar `'@ana'` sendo a Ana → nenhum aviso.
  - Mencionar quem não tem a Produção em `w1` → texto comum e nenhum aviso.
  - Enviar `data.mentions: ['u2']` pelo navegador, sem `@` no texto → nenhum aviso.
  - 12 pessoas mencionadas → 10 avisos.
- [ ] **Step 2: Run** `node --test test/production-mentions.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** O pré-passo fica junto ao bloco que já define `command.person` (`routes/action.mjs:34`).
- [ ] **Step 4: Run** `node --test test/production-mentions.test.mjs test/production-demands.test.mjs test/production-push.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: menção em comentário de demanda avisa a pessoa`.

### Task 7: Pílulas e cartão na tela

**Files:**
- Create: `ui/mentions.js`, `ui/mentions.css`
- Modify: `server.mjs:196` (`/mentions.js`, `/mentions.css`), `ui/locales/es.js`
- Test: `test/mentions-ui.test.mjs`

**Interfaces:**
- Consumes: `parseMentions`, `refParts`, `mentionScreens` (Task 1)
- Produces:
  - `mentionExtension`: extensão inline do `marked` (`name: 'mention'`, `start`, `tokenizer`, `renderer`);
  - `pillHtml(mention): string`. A pílula é `<a>` com destino, ou `<button type="button">` para pessoa. Leva `class="mention mention-<kind>"`, `data-mention="<ref>"`, `data-label` e um ícone;
  - `mentionHtml(text): string`, para texto simples: escapa tudo e troca as marcas por pílulas;
  - `hidePartialMention(text): string`, que tira uma marca começada (`@[`, `#[`) e sem `)` no fim;
  - `mentionHref(ref): string|null`, com os destinos da spec 5.3. Post: `/app?workspace=<ws>#marketing/social/<id>`;
  - `cardHtml(ref, data): string`, o cartão de cada tipo;
  - `actionCardHtml(action): string`, o cartão da demanda criada no chat;
  - `installMentions(root, { request }): void`, a parte de DOM:
    - `refreshMentions(container)` pede os rótulos em lotes de 30, no formato `ref|rótulo` da Tarefa 5;
    - aplica o identificador atual, troca `null` por texto e marca `is-deleted`;
    - abre o cartão depois de 300 ms com mouse ou foco, usando `popover`;
    - Esc fecha; no toque, o primeiro toque abre o cartão.

- [ ] **Step 1: Write the failing tests** (importe `Marked` de `../ui/vendor/marked.js`):
  - Com a extensão, `'Oi @[luiz](pessoa:u1)'` gera `class="mention mention-pessoa"` e `data-mention="pessoa:u1"`.
  - **Review Focus 1:** `` '`@[luiz](pessoa:u1)`' `` gera `<code>` e nenhuma `mention`.
  - Rótulo `'<script>'` sai escapado em `pillHtml` e em `mentionHtml`.
  - `mentionHtml('a <b> @[soci](cliente:w1)')` contém `&lt;b&gt;` e um `href="/app?workspace=w1#dashboard"`.
  - **Review Focus 5:** `hidePartialMention('Criei a #[D-0012 Ban')` → `'Criei a '`. `hidePartialMention('ok @[a](pessoa:u1)')` não muda nada.
  - `mentionHref` dá `null` para `pessoa` e `'/app#agency/my-demands'` para `tela:agency/my-demands`.
  - **Review Focus 4:** `cardHtml('demanda:w1/d1', { deleted: true, label: 'D-0001' })` contém `'Demanda excluída'`.
  - `actionCardHtml({ code: 'D-0012', title: '<i>x</i>', client: 'soci', turn: 'Luiz Costa', due: '2026-12-08T21:00:00.000Z', url: '/app?workspace=w1#production/d1' })`:
    - escapa o título;
    - tem o link `Abrir`;
    - mostra `08/12`.
- [ ] **Step 2: Run** `node --test test/mentions-ui.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** o JS e o CSS:
  - tons das pílulas com contraste AA nos dois temas;
  - `.mention.is-deleted` riscada;
  - o cartão com `max-width: min(320px, 100vw - 32px)`.
- [ ] **Step 4: Run** `node --test test/mentions-ui.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `node scripts/sync-public.mjs` e `feat: pílulas e cartões de menção`.

### Task 8: Sugestões ao digitar

**Files:**
- Create: `ui/mention-input.js`
- Modify: `ui/mentions.css`, `server.mjs:196`, `ui/locales/es.js`
- Test: `test/mention-input.test.mjs`

**Interfaces:**
- Consumes: diretório no formato de `mentionDirectory` (Task 4)
- Produces:
  - `mentionQueryAt(text, caret): { sigil, query, start } | null`;
  - `suggestions(directory, sigil, query, limit = 8): Array<{ kind, insert, label, hint }>`:
    - `@`: pessoas, depois clientes;
    - `#`: telas, depois demandas;
    - prefixo do identificador ou do nome primeiro, depois "contém", ignorando acentos;
  - `applySuggestion(text, at, item): { text, caret }`, que insere `item.insert + ' '`;
  - `highlightHtml(text, directory): string`, que escapa o texto e põe `<mark class="mention-mark mention-<kind>">` nas formas curtas conhecidas;
  - `attachMentionInput(textarea, { loadDirectory }): { destroy() }`, a parte de DOM:
    - `role="listbox"` e `aria-activedescendant`;
    - setas, Enter, Tab e Esc;
    - camada espelhada atrás do `textarea`, acompanhando rolagem e redimensionamento.

- [ ] **Step 1: Write the failing tests**:
  - `mentionQueryAt('oi @lu', 6)` → `{ sigil: '@', query: 'lu', start: 3 }`;
  - `mentionQueryAt('ana@so', 6)` → `null`;
  - `mentionQueryAt('#', 1)` → `{ sigil: '#', query: '', start: 0 }`;
  - `suggestions(dir, '@', 'lu')` → `luiz` antes de `lumiere`, com `hint` `'Agency User'` e `'Subconta'`;
  - `suggestions(dir, '@', 'jo')` acha "João" pelo nome;
  - `applySuggestion('oi @lu', { start: 3, query: 'lu' }, { insert: '@luiz' })` → `{ text: 'oi @luiz ', caret: 9 }`;
  - `highlightHtml('<b> @luiz @ninguem', dir)` → `&lt;b&gt;`, um `mention-mark mention-pessoa`, e `@ninguem` sem marca.
- [ ] **Step 2: Run** `node --test test/mention-input.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** No celular, a lista abre acima do campo.
- [ ] **Step 4: Run** `node --test test/mention-input.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `node scripts/sync-public.mjs` e `feat: sugestões de menção ao digitar`.

### Task 9: Comentários da Produção com pílulas e sugestões

**Files:**
- Modify: `ui/production.js:201-203` (lista e campo de comentário) e a instalação do painel
- Modify: o lugar que carrega `/production.css`, para carregar também `/mentions.css`
- Test: `test/production-ui.test.mjs`

**Interfaces:**
- Consumes: `mentionHtml`, `installMentions` (Task 7); `attachMentionInput` (Task 8); `/api/mentions/directory?scope=<ws>` (Task 5)

- [ ] **Step 1: Write the failing tests** em `test/production-ui.test.mjs`:
  - `demandPanelHtml` com um comentário `'@[bia](pessoa:u1) ok'` da equipe → contém `data-mention="pessoa:u1"`;
  - o mesmo texto com `source: 'client'` → contém `@[bia](pessoa:u1)` escapado como texto e nenhum `data-mention`;
  - o teste existente de `<script>` continua passando.
- [ ] **Step 2: Run** `node --test test/production-ui.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Os comentários da equipe usam `mentionHtml`.
  - O `textarea#pd-comment-text` recebe `attachMentionInput`, e o painel, `installMentions`.
  - Placeholder: "Escreva um comentário. Use @ para mencionar.", com a versão em espanhol.
- [ ] **Step 4: Run** `node --test test/production-ui.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `node scripts/sync-public.mjs` e `feat: menções nos comentários da Produção`.

### Task 10: Ferramentas do chat

**Files:**
- Create: `graao-chat-tools.mjs`
- Test: `test/graao-chat-tools.test.mjs`

**Interfaces:**
- Consumes:
  - `productionPeople`;
  - `zonedIso` e `zonedParts` (`ui/social-data.js:72-80`);
  - `stepOf` e `turnOf` (`ui/production-data.js`);
  - `mentionToken` (Task 1).
- Produces:
  - `chatToolDefs`: o array `tools` da OpenAI, com `ver_producao_do_cliente({ cliente })` e `criar_demanda({ cliente, titulo, fluxo?, responsavel?, pessoas?: Record<etapa, pessoa>, prazo, briefing? })`. As descrições em português dizem que `cliente` e `responsavel` aceitam identificador, id ou nome;
  - `dueFor(prazo, zone): string`, ISO em UTC. Lança `Error` com a mensagem `'Informe o prazo como AAAA-MM-DD ou AAAA-MM-DDTHH:mm.'`;
  - `findOne(items, query, fields): { match } | { options: string[] }`: identificador exato, depois id, depois nome exato, depois um único "contém", ignorando maiúsculas e acentos;
  - `runChatTool(name, args, ctx): Promise<{ result: object, action?: object }>`. O `ctx` é `{ agency, who, workspaces, loadState(ws), access(ws) → whoWs, runCommand({ who, id, command }) → { id, state }, created: { count } }`:
    - `result` volta ao modelo;
    - `action` é `{ type: 'demand', workspace, id, code, title, client, step, turn, due, url }`;
    - um erro vira `{ result: { ok: false, erro, opcoes? } }`.

- [ ] **Step 1: Write the failing tests.** Use um `ctx` falso, com o estado de `test/production-demands.test.mjs` e um `runCommand` que chama `productionCommand`:
  - `dueFor('2026-12-08', 'America/Sao_Paulo')` → `'2026-12-08T21:00:00.000Z'`;
  - `dueFor('2026-12-08T09:30', 'America/Sao_Paulo')` → `'2026-12-08T12:30:00.000Z'`;
  - `dueFor('08/12')` lança a mensagem;
  - `criar_demanda({ cliente: '@soci', titulo: 'Banner de Natal', responsavel: 'luiz', prazo: '2026-12-08', briefing: 'Formato 19:9' })`:
    - cria no fluxo avulso;
    - `owner === 'u-luiz'`;
    - `people` tem `u-luiz` em todas as etapas;
    - `due` é o do teste acima;
    - `briefing` foi salvo;
    - `action.code === 'D-0001'`;
    - `result.demanda.mencoes.demanda === '#[D-0001 Banner de Natal](demanda:w1/<id>)'`;
  - `responsavel: 'Lu'`, com Luiz e Luiza → `ok: false`, `opcoes` com os dois, nada criado;
  - responsável sem a Produção em `w1` → `ok: false`, e `opcoes` lista quem pode receber;
  - `access` lançando 403 → `ok: false`, com a mensagem do servidor;
  - a 6ª criação com o mesmo `ctx.created` → `ok: false`, `'Crio no máximo 5 demandas por resposta.'`;
  - `ver_producao_do_cliente({ cliente: 'w1' })` devolve fluxos com etapas, pessoas com identificador e equipe padrão.
- [ ] **Step 2: Run** `node --test test/graao-chat-tools.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Sem `fluxo`: o primeiro fluxo não arquivado com `kind: 'general'`.
  - Com `fluxo` de post: `accountIds: []`.
  - O comando é `{ type: 'demand-save', data: { flowId, title, owner, people, due, briefing } }`.
- [ ] **Step 4: Run** `node --test test/graao-chat-tools.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: ferramentas do Graao para ver a produção e criar demandas`.

### Task 11: Laço de ferramentas, prompt e conferência no chat (servidor)

**Files:**
- Modify: `graao-chat.mjs`:
  - `createOpenAIProvider.stream` (:560);
  - `GRAAO_PERSONALITY` (:645);
  - `buildAgencyContext` (:410);
  - `buildLLMHistory`;
  - `createLocalProvider`;
  - `handleAsk` POST `conversation`.
- Modify: `routes/ask.mjs`, `server.mjs:2613` (deps `runCommand`, `requireWorkspaceAccess`, `loadAgency`, `store`, `handlesReady`)
- Test: `test/graao-chat-tools-live.test.mjs`

**Interfaces:**
- Consumes: Tasks 2, 4 e 10
- Produces:
  - `stream({ model, messages, tools?, signal, onDelta, onReasoning }) → { finish, model, toolCalls: Array<{ id, name, arguments: string }> }`, que junta `delta.tool_calls[i]` por `index`;
  - evento SSE `tool`: `{ id, name, state: 'start'|'done', ok?, label }`;
  - `metadata.actions` na mensagem do assistente;
  - `loadContext()` também devolve `directory` (escopo agência) e `tools` (o `ctx` da Tarefa 10, sem `created`).
- Linha "Limites" do prompt, texto exato: `Limites: você enxerga os dados da agência listados abaixo e pode criar demandas na Produção com as ferramentas; fora isso, não executa nada na plataforma. Crie só quando o usuário pedir para criar, cadastrar ou distribuir. Antes, confira cliente, título e prazo e pergunte o que faltar. Nunca invente número nem diga que fez algo que a ferramenta não confirmou. Se pedirem outra ação, diga em uma linha onde fazer.`
- Novo bloco do prompt, texto exato: `Menções: cite pessoas e clientes por @identificador (ex.: @luiz, @soci) e telas por #identificador (ex.: #producao), só os desta lista. Registros (demandas) só com a marca completa que as ferramentas devolvem.`

- [ ] **Step 1: Write the failing tests**, copiando `start()` e `sse()` de `test/graao-chat-live.test.mjs`:
  - **Fluxo completo.** A OpenAI falsa responde:
    1. com `tool_calls` de `criar_demanda`, com os argumentos em dois pedaços;
    2. depois, com o texto `'Criei a #[D-0001 Banner](demanda:demo/<id>) para @demo.'`.
  - O que o teste confere nesse fluxo:
    - a Demo tem a demanda;
    - o SSE teve `tool` com `start` e `done`;
    - a mensagem salva tem `metadata.actions[0].code === 'D-0001'`;
    - o texto salvo tem a marca de demanda e `@[demo](cliente:demo)` (ou o identificador da Demo);
    - o segundo pedido à OpenAI tem a mensagem `role: 'tool'`.
  - **Mensagem do usuário:** `'@luiz'` (inexistente) fica texto; `'@demo'` vira marca.
  - **Rodadas:** a OpenAI falsa pede ferramenta 5 vezes seguidas → a 5ª não roda, e a resposta termina (no máximo 4 rodadas).
  - **Recusa de `tools`:** uma resposta 400 com `"tools"` na mensagem → o chat refaz sem `tools` e responde com texto.
  - **Histórico:** o segundo turno da mesma conversa leva ao modelo a linha de ações feitas.
  - **Review Focus 5:** abortar depois de um delta `'Criei a #[D-0001 Ba'` → a mensagem salva como `interrupted` passou por `checkMentions` (o texto salvo não tem marca quebrada que vire pílula).
  - **Assistente local:** `'crie uma demanda para a demo'` → resposta com `'conecte sua OpenAI'`, e nenhuma demanda criada.
- [ ] **Step 2: Run** `node --test test/graao-chat-tools-live.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Contexto da agência:**
    - `- @soci · Soci | Status…` para cada subconta;
    - um bloco `Equipe:` com `- @luiz · Luiz Costa (Agency User)`;
    - um bloco `Telas:` com `#identificador · Nome`.
  - **Prompt:** traz a data com o dia da semana.
  - **Histórico:** para cada mensagem do assistente com `metadata.actions`, acrescenta `[Ações feitas nesta resposta: D-0001 "Banner" criada em @soci, vez de @luiz, prazo 08/12]`.
  - **Rótulos do evento `tool`:** "Vendo a produção de @soci…" e "Criando demanda na @soci…".
  - **Sem marcas no que não desenha pílula** (spec 5.8): `generateTitle` recebe `plainText` da pergunta e da resposta, e `summarizeList` e a busca de conversas (`chatStore.search`) comparam com `plainText`. Acrescente ao teste: o título e o resultado da busca não contêm `](`.
- [ ] **Step 4: Run** `node --test test/graao-chat-tools-live.test.mjs test/graao-chat-live.test.mjs test/graao-chat.test.mjs test/ask.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: Graao cria demandas pelo chat e confere menções`.

### Task 12: Chat na tela

**Files:**
- Modify: `ui/graao-chat.js`:
  - `marked.use` (:84);
  - `renderMarkdownInto` (:97);
  - `assistantTurn` (:664);
  - `onDelta` (:965);
  - mensagens do usuário (:1063);
  - leitor de eventos (:914);
  - composer (:242).
- Modify: `ui/graao-chat.css`, `ui/locales/es.js`
- Test: `test/chat-topo.test.mjs` (ou um novo `test/graao-chat-mentions.test.mjs` no mesmo estilo, que lê o código-fonte quando não há função pura)

**Interfaces:**
- Consumes:
  - `mentionExtension`, `hidePartialMention`, `installMentions`, `actionCardHtml`, `mentionHtml` (Task 7);
  - `attachMentionInput` (Task 8);
  - o evento `tool` e `metadata.actions` (Task 11).

- [ ] **Step 1: Write the failing test.** No código de `ui/graao-chat.js`:
  - `marked.use` recebe `mentionExtension`;
  - `onDelta` passa por `hidePartialMention`;
  - existe um tratamento para `event === 'tool'`;
  - `assistantTurn` chama `actionCardHtml` para `meta.actions`.
- [ ] **Step 2: Run** o teste. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Depois de cada `renderMarkdownInto`, chame `refreshMentions` (por `installMentions` no `scroller`).
  - A linha de andamento usa o `label` do evento e vira um ícone de concluído no `done`.
  - O composer recebe `attachMentionInput(els.prompt, { loadDirectory: () => api('/api/mentions/directory?scope=agency') })`.
  - O placeholder vira "Pergunte ao Graao. Use @ para pessoas e clientes, # para telas.", com a versão em espanhol.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `node scripts/sync-public.mjs` e `feat: chat com pílulas, sugestões e cartão da demanda criada`.

### Task 13: Central de ajuda

**Files:**
- Create: `docs-site/src/content/docs/ia/pergunte-ao-graao.mdx` (seguindo `_modelo.mdx`)
- Modify:
  - `docs-site/src/content/docs/marketing/producao.mdx` (seção "Mencionar alguém num comentário");
  - `docs-site/src/content/docs/configuracoes/usuarios-e-permissoes.mdx`;
  - `docs-site/src/content/docs/agencia/criar-subconta.mdx`;
  - `docs-site/src/content/docs/comece-aqui/novidades.mdx` (no topo: `### 2026-12-01 · Graao cria demandas e menções com @ e #`, uma frase e o link de `ia/pergunte-ao-graao`);
  - `docs-site/cobertura.json`.

- [ ] **Step 1:** Escreva o artigo novo:
  - para que serve;
  - requisitos: OpenAI conectada e a Produção na subconta;
  - passo a passo de criar uma demanda pelo chat;
  - menções com `@` e `#`;
  - perguntas frequentes: "Por que a pílula virou texto?", "Posso trocar meu identificador?" e "O Graao cria sem eu pedir?";
  - veja também.
- [ ] **Step 2:** Atualize os outros três artigos e as novidades.
- [ ] **Step 3:** Tire os prints da **Agência Demo local** (servidor local, nunca dados reais). Rode `npm run docs:midia -- enviar <pasta> ia pergunte-ao-graao` e `npm run docs:midia -- verificar`. Expected: tudo verificado.
- [ ] **Step 4:** Rode `npm run docs:secoes`, marque o artigo em `docs-site/cobertura.json` e rode `npm run docs:test` e `npm run docs:build`. Expected: PASS.
- [ ] **Step 5: Commit**: `docs: Pergunte ao Graao cria demandas e menções`.

### Task 14: Verificação de ponta a ponta

- [ ] **Step 1:** Rode `npm test`, `npm run lint` e `npm run typecheck`. Expected: tudo PASS.
- [ ] **Step 2:** Com o servidor local e a Agência Demo, no navegador do app:
  - cadastre uma pessoa e confira o identificador preenchido pelo nome;
  - no chat, digite `@` e escolha a pessoa e a Demo;
  - peça "crie uma demanda de banner para @demo, responsável @<pessoa>, prazo em uma semana";
  - confira a linha de andamento, o cartão e as pílulas;
  - passe o mouse em cada tipo;
  - clique na demanda, e no painel comente mencionando a pessoa;
  - confira o aviso na fila e o tema escuro.
  - Tire um print de cada passo.
- [ ] **Step 3:** Rode `node scripts/sync-public.mjs` e confira que `git status` não mostra `public/` diferente de `ui/`.
