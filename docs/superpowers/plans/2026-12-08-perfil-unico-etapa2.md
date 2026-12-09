# Conta única, perfil e seletor (etapa 2) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quem confirma o e-mail num portal ganha uma conta única com perfil, reaproveitada em todos os portais da plataforma, e passa de uma comunidade para outra (de qualquer infoprodutor) pelo seletor "Minhas comunidades", sem pedir e-mail de novo.

**Architecture:** duas tabelas da plataforma (`go_member_profiles`, `go_member_communities`) atrás de `store.profiles`, nas duas lojas, no padrão das tabelas opcionais (sem migração, responde `profiles_unavailable` e tudo some sem erro). Um serviço novo, `member-accounts.mjs`, junta portal, comunidade e conta: liga a conta no login, sincroniza o índice, mostra e edita o perfil e cria o passe. O registro do membro no portal guarda `profileId` e uma cópia `display: { name, photo }`, que a comunidade usa no lugar do nome do cadastro. A tela ganha um arquivo novo, `ui/portal-profile.js`.

**Tech Stack:** Node ESM (`server.mjs`, `node:sqlite`), PostgREST do Supabase, R2, front-end em JS puro (`ui/`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-comunidade-nostalgica-perfil-unico-design.md` (seção "Etapa 2", mais "Privacidade e LGPD" e "Restrições").

## Global Constraints

- Branch `feat/perfil-unico`, worktree `.claude/worktrees/perfil-unico`, saído de `feat/comunidade-nostalgica` (PR #93 ainda aberto; mexe nas mesmas telas). O PR aponta para `feat/comunidade-nostalgica` e passa a apontar para `main` quando o #93 for mesclado.
- Nada de e-mail, id da conta (`profileId`) ou nome de outra subconta em URL. O perfil abre por `#perfil=<id do membro no portal>`.
- Um infoprodutor nunca recebe dados de outro: o perfil visto em X mostra só comunidades de X; a lista "Minhas comunidades" só vai para a própria pessoa.
- Sessão de equipe (`staff`) nunca cria conta e não vê perfil, seletor nem "Meu perfil" (`profiles: false`).
- Sem a migração aplicada, etapa 1 e o resto do portal funcionam iguais; perfil, "Meu perfil" e seletor somem.
- Campos da conta: `name` (1 a 80, obrigatório), `headline` até 120, `city` até 60, `occupation` até 60, `interests` até 5 de até 30 cada, `link` https até 300, `wallOpen` (padrão verdadeiro).
- Passe: link de uso único que vence em 2 minutos, no mesmo limite de 20 links ativos por membro do portal de destino; 20 passes por hora por conta, contados em `member.passes` no portal de origem.
- O nome do cadastro do portal (`member.name`, usado pela equipe e pelo CRM) nunca muda por causa do perfil.
- Marca graao nunca aparece no portal por causa do perfil ou do seletor (marca branca).
- Arquivo novo em `ui/` entra na lista de estáticos do `server.mjs` (linha 216). `public/` só por `node scripts/sync-public.mjs`.
- Textos ao usuário em português do Brasil; "o graao" no masculino.

## Decisões deste plano (fora do texto do desenho)

- **Foto:** não há R2 público no `main` (a Mídia Drive ainda não foi mesclada). A foto vai para o R2 do app em `profiles/<chave aleatória>.jpg` e é servida por `GET /fotos-perfil/<chave>.jpg`, que redireciona para o link assinado (`redirectToR2`). `photo` guarda o caminho relativo `/fotos-perfil/<chave>.jpg`, que funciona em qualquer domínio da agência e não carrega o id da conta. Sem R2 configurado, a troca de foto some.
- **Linhas velhas do índice:** a lista não abre documentos de outras subcontas (seria lento). Um passe recusado (comunidade apagada ou inativa, portal desabilitado, membro revogado, conta desativada) apaga a linha e responde 410 `Esta comunidade não está mais disponível.`; a tela mostra o item apagado com "indisponível". A subconta apagada de vez leva as linhas junto (`account-purge.mjs`).
- **Quando sincroniza:** no login, ao entrar ou sair, nas ações da equipe sobre um membro, no pagamento do plano e ao abrir "Minhas comunidades" (subconta atual). Abrir a comunidade não escreve no índice, para não deixar a página mais lenta; ela só liga a conta de quem ainda não tem.
- **Perfil sem conta:** membro que ainda não entrou depois desta mudança tem perfil só com nome, foto, "membro desde" e comunidades (sem os campos da conta), para os links de nome nunca levarem a "Perfil indisponível" por isso.

## Review Focus

1. **Duas pessoas no mesmo e-mail em subcontas diferentes entram ao mesmo tempo:** uma conta só (o `create` com e-mail repetido devolve a que já existe). Teste na Tarefa 1.
2. **A equipe troca o e-mail do cadastro no portal:** o membro continua na mesma conta (liga por `profileId`, não por e-mail). Teste na Tarefa 2.
3. **Passe para uma subconta cuja conta graao foi desativada (`publicAccountPolicy`):** recusado com 410 e linha removida, sem criar link. Teste na Tarefa 4.
4. **Membro banido de uma comunidade de X tenta abrir o perfil de quem só divide com ele essa comunidade:** "Perfil indisponível" (só conta comunidade ativa em comum). Teste na Tarefa 3.
5. **Apagar o perfil e entrar de novo:** nasce uma conta nova, e o nome mostrado volta ao do cadastro até lá. Teste na Tarefa 3.

---

### Task 0: Base do worktree

- [ ] **Step 1:** Junção `node_modules` → `D:\meus documentos\graao.com\node_modules` (remover a junção antes de `git worktree remove --force`).
- [ ] **Step 2:** Run `npm test`. Expected: PASS (é o branch da etapa 1).
- [ ] **Step 3:** Commit deste plano: `git commit -m "Plano da conta única e do perfil (etapa 2)"`.

---

### Task 1: Tabelas e `store.profiles`

**Files:**
- Create: `supabase/migrations/20261208120000_go_member_profiles.sql`
- Modify: `supabase/provision-storage.sql` (linha 3 e bloco novo no fim, no padrão do `go_production_index`)
- Create: `member-profiles.mjs` (validação, sem banco)
- Create: `member-profiles-store.mjs` (`sqliteProfiles(db)`, `supabaseProfiles(call)`)
- Modify: `storage.mjs` (`createSqliteStore` e `createSupabaseStore` expõem `profiles`)
- Test: `test/member-profiles.test.mjs`

**Interfaces:**
- Tabelas como no desenho: `go_member_profiles` (`id uuid pk`, `email text unique` minúsculo, `name`, `photo`, `headline`, `city`, `occupation`, `interests jsonb`, `link`, `wall_open bool default true`, `created_at`, `updated_at`) e `go_member_communities` (`profile_id uuid references go_member_profiles on delete cascade`, `workspace_id`, `community_id`, `member_id`, `status` em `active|requested|pending`, `community_name`, `workspace_name`, `joined_at`, `updated_at`; pk (`profile_id`, `workspace_id`, `community_id`); índice (`workspace_id`, `community_id`)). RLS ligado, acesso só pelo `provision-storage.sql` (select/insert/update/delete com a chave).
- `member-profiles.mjs`:
  - `cleanProfileInput(input) -> { name, headline, city, occupation, interests, link, wallOpen }`. Erros exatos: `Escreva o seu nome.`; `Use um link que comece com https://.`; `Escolha até 5 interesses.`; textos longos são cortados no limite (como `str` em `community.mjs`), interesses vazios saem.
  - `publicProfile(profile) -> { name, photo, headline, city, occupation, interests, link, wallOpen }` (sem `id`, sem `email`).
- `store.profiles` (as duas lojas, mesmas respostas; formas em camelCase):
  - `byId(id) -> Profile | null`, `byEmail(email) -> Profile | null`
  - `create({ email, name, photo }) -> Profile`: e-mail repetido devolve a existente (SQLite `ON CONFLICT(email) DO NOTHING` + leitura; Supabase `Prefer: resolution=ignore-duplicates` + leitura).
  - `update(id, fields) -> Profile` (grava `updatedAt`), `remove(id) -> void` (leva as linhas do índice).
  - `memberships(profileId) -> Row[]`, ordenadas por `workspaceName`, `communityName`.
  - `replaceMemberships(profileId, workspaceId, rows) -> void` (apaga as da subconta e grava as novas).
  - `removeMembership(profileId, workspaceId, communityId)`, `removeWorkspace(workspaceId)`.
  - `Profile = { id, email, name, photo, headline, city, occupation, interests, link, wallOpen, createdAt, updatedAt }`; `Row = { profileId, workspaceId, communityId, memberId, status, communityName, workspaceName, joinedAt, updatedAt }`.
  - Sem a tabela (Supabase): toda chamada lança erro com `code: 'profiles_unavailable'` (via `optionalTable('member profiles', 'profiles_unavailable')`, já existente em `storage.mjs`).

- [ ] **Step 1: Testes que falham** (`test/member-profiles.test.mjs`)

```js
test('cleanProfileInput validates and trims', () => {
  assert.throws(() => cleanProfileInput({ name: ' ' }), /Escreva o seu nome/);
  assert.throws(() => cleanProfileInput({ name: 'Ana', link: 'http://x.test' }), /https:\/\//);
  assert.throws(() => cleanProfileInput({ name: 'Ana', interests: ['a', 'b', 'c', 'd', 'e', 'f'] }), /até 5/);
  const row = cleanProfileInput({ name: 'Ana', headline: 'x'.repeat(130), interests: ['Corrida', ' ', 'y'.repeat(40)], wallOpen: false });
  assert.deepEqual([row.headline.length, row.interests, row.wallOpen], [120, ['Corrida', 'y'.repeat(30)], false]);
});

test('SQLite profiles: one account per e-mail, memberships replaced per workspace', async () => {
  const { profiles } = createSqliteStore(':memory:');
  const a = await profiles.create({ email: 'Ana@Exemplo.test', name: 'Ana', photo: '' });
  const again = await profiles.create({ email: 'ana@exemplo.test', name: 'Outra', photo: '' });
  assert.equal(again.id, a.id); assert.equal(again.name, 'Ana'); assert.equal(a.wallOpen, true);
  await profiles.replaceMemberships(a.id, 'w1', [{ communityId: 'c1', memberId: 'm1', status: 'active', communityName: 'Clube', workspaceName: 'Loja', joinedAt: '2026-12-01T00:00:00.000Z' }]);
  await profiles.replaceMemberships(a.id, 'w2', [{ communityId: 'c9', memberId: 'm9', status: 'requested', communityName: 'Outra', workspaceName: 'Academia', joinedAt: '' }]);
  await profiles.replaceMemberships(a.id, 'w1', []);
  assert.deepEqual((await profiles.memberships(a.id)).map(row => row.communityId), ['c9']);
  await profiles.removeWorkspace('w2');
  await profiles.remove(a.id);
  assert.equal(await profiles.byEmail('ana@exemplo.test'), null);
});

test('Supabase profiles answer profiles_unavailable without the migration', async () => {
  // request falso que responde 404 { code: 'PGRST205' }
  await assert.rejects(() => store.profiles.byEmail('a@b.test'), { code: 'profiles_unavailable' });
});

test('Supabase profiles send the expected PostgREST calls', async () => {
  // request falso que registra url/método/corpo: create usa on_conflict=email e Prefer resolution=ignore-duplicates;
  // replaceMemberships faz DELETE com profile_id=eq e workspace_id=eq e depois POST das linhas em snake_case
});
```

- [ ] **Step 2:** Run `node --test test/member-profiles.test.mjs`. Expected: FAIL (módulos ausentes).
- [ ] **Step 3:** Implementar a migração, o bloco do `provision-storage.sql`, os dois módulos e a ligação em `storage.mjs` (`profiles: sqliteProfiles(db)` e `profiles: supabaseProfiles(optionalTable('member profiles', 'profiles_unavailable'))`). No SQLite, `interests` é TEXT com JSON e `wall_open` INTEGER.
- [ ] **Step 4:** Run `node --test test/member-profiles.test.mjs test/storage*.test.mjs`. Expected: PASS.
- [ ] **Step 5:** Commit `Conta do membro: tabelas de perfil e de participação nas duas lojas`.

---

### Task 2: Conta no login, cópia do nome e índice de participação

**Files:**
- Create: `member-accounts.mjs` (`makeMemberAccounts`)
- Modify: `client-portal.mjs` (`session` devolve `staff`; `updateMember`; `onSignIn`)
- Modify: `community.mjs` (`nameBook` usa `display`; `membershipRows`)
- Modify: `routes/portal.mjs` (sincroniza depois de `join`/`leave` e das ações da equipe sobre membro; `profiles` na visão)
- Modify: `server.mjs:391-416` (monta o serviço; sincroniza depois de `grantPlan`)
- Modify: `account-purge.mjs` (`local` chama `store.profiles?.removeWorkspace`, ignorando `profiles_unavailable`)
- Test: `test/member-accounts.test.mjs` (arnês de `test/community-nostalgic.test.mjs`, mais uma segunda subconta por `POST /api/workspaces { name }`)

**Interfaces:**
- `client-portal.mjs`:
  - `session(workspace, token) -> { doc, member, staff: boolean }`.
  - `updateMember(workspace, memberId, patch) -> member`: só aceita as chaves `profileId` (string ou `null` para apagar) e `display` (`{ name, photo }` ou `null` para apagar); outras chaves são ignoradas.
  - `makeClientPortal({ ..., onSignIn = null })`: depois de um `exchange` que não é de equipe, chama `onSignIn(workspace, memberId)` (falha não impede a entrada, como `onLogin`).
- `community.mjs`:
  - `nameBook`: nome `row.display?.name || displayName(row)`, foto `row.display?.photo || row.photo || ''`.
  - `membershipRows(workspace, state, memberId) -> Row[]` (sem `profileId`): uma por comunidade ativa (`active !== false`) em que o membro está `active` ou `requested`, ou tem `pendingInvoiceId` sem estar ativo (`pending`); `communityName` = `group.name`, `workspaceName` = `state.profile.name`, `joinedAt` da participação.
- `member-accounts.mjs` — `makeMemberAccounts({ store, clientPortal, community, r2 = null, originFor })` devolve, nesta tarefa:
  - `link(workspace, member, { staff }) -> member`: equipe ou sem e-mail → devolve igual. Com `member.profileId` que ainda existe → igual. Senão `byEmail` ou `create({ email, name: member.name || displayName, photo: member.photo })`, grava `profileId` e `display` (nome e foto da conta) por `updateMember` e sincroniza. `profiles_unavailable` → devolve igual, sem erro.
  - `sync(workspace, memberId) -> void`: sem `profileId` não faz nada; senão `replaceMemberships(profileId, workspace, membershipRows(...))`. `profiles_unavailable` é ignorado.
  - `enabled(member, { staff }) -> boolean`: `!staff && Boolean(member.profileId)`.
- Ligações: `onSignIn` chama `accounts.link`; a leitura da comunidade e a `home` chamam `link` quando o membro (não equipe) não tem `profileId`; a resposta de `community` e de `home` ganha `profiles: accounts.enabled(...)`.

- [ ] **Step 1: Testes que falham**

```js
test('Signing in creates one account, reused in another workspace with the same e-mail', async t => {
  // ana entra em demo e em W2 (outra subconta) com o mesmo e-mail
  const [a, b] = [await profileIdOf('demo', 'ana@exemplo.test'), await profileIdOf(w2, 'ana@exemplo.test')];
  assert.ok(a); assert.equal(a, b);   // profileIdOf lê store.profiles.byEmail + o member.profileId do portal
});

test('Staff sessions never create an account and get profiles: false', async t => {
  // POST admin-enter; GET home → profiles === false; store.profiles.byEmail(e-mail da equipe) === null
});

test('Account name and photo replace the portal name in the community, never the registration', async t => {
  // store.profiles.update(id, { name: 'Ana Perfil' }) + updateMember display → view().members tem 'Ana Perfil';
  // GET admin do portal ainda lista member.name original
});

test('Changing the registration e-mail keeps the same account', async t => {
  // equipe troca o e-mail do membro no portal; novo login pelo convite → mesmo profileId, nenhuma conta nova
});

test('Memberships index follows join, request, leave and the plan payment', async t => {
  // comunidade pública: join → status active; privada: join → requested; leave → linha some;
  // equipe aprova (ação de membro) → active; nomes de comunidade e subconta na linha
});

test('Without the profile tables everything else works', async t => {
  // store real com profiles substituído por um objeto cujos métodos lançam { code: 'profiles_unavailable' }:
  // login, join, post, view funcionam; view.profiles === false
});

test('Deleting the sub-account drops its index rows', async () => {
  // createAccountPurge({ store }).local(w) → memberships do profile sem linhas de w
});
```

- [ ] **Step 2:** Run `node --test test/member-accounts.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implementar conforme Interfaces. Pontos de `sync`: em `routes/portal.mjs`, depois de `community.act` com `join`/`leave`, e depois de `community.admin` POST com `input.memberId`; em `server.mjs`, depois de `community.grantPlan` (o membro do portal é o `memberId` da fatura).
- [ ] **Step 4:** Run `node --test test/member-accounts.test.mjs test/communities.test.mjs test/community-nostalgic.test.mjs test/client-portal.test.mjs test/routes-portal.test.mjs test/community-visit.test.mjs`. Expected: PASS.
- [ ] **Step 5:** Commit `Conta do membro: criada no login, nome nas comunidades e índice de participação`.

---

### Task 3: Perfil — ver, editar, foto e apagar

**Files:**
- Modify: `member-accounts.mjs` (`view`, `save`, `photo`, `remove`)
- Modify: `community.mjs` (ids de membro nas visões; `profileGroups`)
- Modify: `client-portal.mjs` (`directory` já serve; nada novo além da Tarefa 2)
- Modify: `routes/portal.mjs` e `server.mjs:266` (operação `profile`; rota `GET /fotos-perfil/<chave>.jpg`)
- Test: `test/member-accounts.test.mjs`

**Interfaces:**
- `community.mjs`:
  - Autores (`person` de `postView`, inclusive comentários), `members`, `leaderboard.top` e `testimonials.approved` ganham `memberId` (o id do membro no portal; a equipe não ganha).
  - `profileGroups(workspace, state, targetId, viewerId) -> { common: boolean, groups: [{ id, name, common }] }`: comunidades ativas em que o alvo está `active`; `common` quando o leitor também está `active` nela.
- Operação `profile` do portal (`/api/client-portal/<ws>/profile[/<memberId>]`):
  - `GET /profile/<memberId>` → `accounts.view(workspace, viewer, targetId, { staff })`: liberado para o próprio, para sessão de equipe e para quem tem `common`; senão 404 `Perfil indisponível.`. Resposta: `{ memberId, mine, name, photo, headline, city, occupation, interests, link, memberSince (member.joinedAt), groups }`; sem conta, os campos da conta vêm vazios.
  - `GET /profile` (sem id) → o próprio perfil para editar: o acima mais `wallOpen` e `photoUpload: Boolean(r2)`. Sem conta → 409 `Seu perfil ainda não está disponível.`.
  - `POST /profile` com `{ action: 'save', ...campos }` → `cleanProfileInput`, `update`, e a cópia `display` em cada subconta das linhas do índice (e na atual); devolve o próprio perfil.
  - `POST /profile` com `{ action: 'photo', data: 'data:image/jpeg;base64,...' }` → aceita JPEG, PNG ou WebP pelos bytes iniciais, até 300 KB decodificados (o navegador recorta em 400×400 antes); sem R2 → 409 `A troca de foto não está disponível.`; grava em `profiles/<22 caracteres aleatórios base64url>.jpg`, apaga a foto anterior se for `/fotos-perfil/...`, e propaga como em `save`.
  - `POST /profile` com `{ action: 'delete' }` → para cada subconta das linhas (e a atual): `updateMember(..., { profileId: null, display: null })`; apaga a foto no R2; `profiles.remove(id)`. Publicações e comentários ficam.
  - Equipe (sessão `staff`): só `GET /profile/<memberId>`; `GET /profile` e todo `POST /profile` → 403 `Perfil indisponível para a equipe.`.
- `GET /fotos-perfil/<chave>.jpg` (chave `[A-Za-z0-9_-]{22}`) → `redirectToR2(res, 'profiles/<chave>.jpg')`; sem R2 → 404.

- [ ] **Step 1: Testes que falham**

```js
test('Profile visibility: common active community in this workspace, or staff', async t => {
  // ana e bia ativas em A (demo); caio só em B (demo); dora banida de A; ana também em W2
  assert.equal((await profile('demo', bia, anaId)).status, 200);
  assert.equal((await profile('demo', caio, anaId)).status, 404);
  assert.equal((await profile('demo', dora, anaId)).status, 404, 'banned does not count');
  const seen = (await profile('demo', bia, anaId)).body;
  assert.deepEqual(seen.groups.map(row => [row.name, row.common]), [['A', true]]);
  assert.ok(!JSON.stringify(seen).includes('W2 Academia') && !('email' in seen) && !('id' in seen));
});

test('Editing the profile updates the name shown in every workspace of the index', async t => {
  // POST profile save { name: 'Ana Nova', headline: 'Corredora', interests: ['Corrida'] } em demo
  // view de comunidade em W2 mostra 'Ana Nova'; o cadastro do portal em W2 mantém o nome antigo
});

test('Photo upload: type, size and no R2', async t => {
  // servidor com r2 falso (put/remove registram): PNG pequeno → photo começa com /fotos-perfil/ e não contém o profileId
  // 'data:text/plain;base64,...' → 400; 400 KB → 400; servidor sem r2 → 409 e GET /profile tem photoUpload false
});

test('Deleting the profile clears the copies, and a new sign-in creates a new account', async t => {
  // POST profile delete → byEmail null, view mostra o nome do cadastro, publicação antiga continua
  // novo login → profileId novo, diferente do antigo
});

test('Community payloads carry member ids for profile links', () => {
  // post.author.memberId, comment.author.memberId, members[].memberId, leaderboard.top[].memberId; autor 'staff' sem memberId
});
```

- [ ] **Step 2:** Run `node --test test/member-accounts.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implementar conforme Interfaces. Nos testes, o R2 falso entra pela opção `r2` que o `makeServer` já aceita (`server.mjs:333`).
- [ ] **Step 4:** Run a mesma lista da Tarefa 2 mais `test/portal-community-ui.test.mjs`. Expected: PASS.
- [ ] **Step 5:** Commit `Perfil do membro: ver, editar, trocar a foto e apagar`.

---

### Task 4: "Minhas comunidades" e o passe entre portais

**Files:**
- Modify: `member-accounts.mjs` (`mine`, `pass`)
- Modify: `client-portal.mjs` (`passLink`, `notePass`)
- Modify: `routes/portal.mjs`, `server.mjs:266` (operações `my-communities` e `switch`; `originFor` = `workspaceOrigin(workspace) || publicBase(req)`)
- Test: `test/member-accounts.test.mjs`

**Interfaces:**
- `client-portal.mjs`:
  - `notePass(workspace, memberId, now = Date.now()) -> void`: mantém em `member.passes` só os horários da última hora; com 20 → 429 `Muitas trocas de comunidade em pouco tempo. Aguarde alguns minutos.`; senão acrescenta `now`.
  - `passLink(workspace, memberId, now = Date.now()) -> token`: exige portal habilitado e membro existente e não revogado (senão 410 `Esta comunidade não está mais disponível.`); limpa vencidos; 20 links ativos do membro → 429 (mensagem de hoje); grava `{ memberId, fingerprint, expires: now + 120000 }`.
- `member-accounts.mjs`:
  - `mine(workspace, member) -> { current: Item[], others: [{ workspaceName, items: Item[] }] }`: chama `sync(workspace, member.id)` antes; `Item = { workspaceId, communityId, name, status }` (`workspaceId` só nos itens de `others`, usado no POST do passe; nunca vira URL). Ordem: atual primeiro; depois agrupado por `workspaceName`.
  - `pass(workspace, member, { workspaceId, communityId }, { now, origin }) -> { url }`: mesmo `workspaceId` → 400 `Abra esta comunidade pelo portal atual.`; linha do índice ausente ou fora de `active|requested` → 404 `Comunidade não encontrada.`; `notePass` na origem; destino com conta inativa (`publicAccountPolicy` lançando), comunidade inativa ou ausente, ou `passLink` com 410 → `removeMembership` e 410. URL: `` `${origin}/portal/${workspaceId}#access=${token}&comunidade=${communityId}` ``, com `origin = await originFor(workspaceId)`.
- Operações: `GET /my-communities` → `mine`; `POST /switch` → `pass`. Equipe ou sem conta → 403 `Entre no portal para ver suas comunidades.`.

- [ ] **Step 1: Testes que falham**

```js
test('My communities: current workspace first, others grouped, nothing for staff', async t => {
  // ana ativa em A (demo) e requested em P (W2 privada) → current [A], others [{ workspaceName: 'W2 Academia', items: [{ name: 'P', status: 'requested' }] }]
});

test('Pass: opens the destination signed in, once, for 2 minutes', async t => {
  const { url } = (await sw(ana, { workspaceId: w2, communityId: p })).body;
  assert.match(url, new RegExp(`/portal/${w2}#access=[A-Za-z0-9_-]{43}&comunidade=${p}$`));
  assert.ok(!url.includes('@') && !url.includes(anaProfileId));
  const token = url.split('#access=')[1].split('&')[0];
  assert.equal((await call(`/api/client-portal/${w2}/exchange`, { token })).status, 200);
  assert.equal((await call(`/api/client-portal/${w2}/exchange`, { token })).status, 401, 'single use');
  // outro passe com now + 121000 (ou relógio injetado) → 401
});

test('Pass refusals remove the stale row', async t => {
  // portal de W2 desabilitado → 410 e linha sumiu; membro revogado em W2 → 410; comunidade P inativa → 410;
  // conta da subconta W2 desativada → 410; destino igual à origem → 400; comunidade de outra pessoa → 404
});

test('Pass limit: 20 per hour per account', async t => {
  // 20 passes → 200; o 21º → 429
});
```

- [ ] **Step 2:** Run `node --test test/member-accounts.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implementar conforme Interfaces. A entrada pelo passe é um `exchange` normal (dispara "Login no portal do cliente" e o `onSignIn`).
- [ ] **Step 4:** Run `node --test test/member-accounts.test.mjs test/client-portal.test.mjs test/routes-portal.test.mjs`. Expected: PASS.
- [ ] **Step 5:** Commit `Minhas comunidades: lista do membro e passe de uso único entre portais`.

---

### Task 5: Telas do portal

**Files:**
- Create: `ui/portal-profile.js`
- Modify: `ui/portal-page.js` (rota `#perfil=`, verbos, formulário, seletor)
- Modify: `ui/portal-community.js` (seletor no topo da lateral; nomes e fotos como links quando `view.profiles`)
- Modify: `ui/portal-community-feed.js`, `ui/portal-community-forum.js`, `ui/portal-community-personality.js` (links de nome)
- Modify: `ui/portal-community.css`, `ui/client-portal.css` (perfil, seletor, recorte)
- Modify: `server.mjs:216` (estático `portal-profile.js`)
- Test: `test/portal-profile-ui.test.mjs` (novo), `test/portal-community-ui.test.mjs`, `test/member-accounts.test.mjs` (arquivo servido)

**Interfaces:**
- `ui/portal-profile.js`:
  - `personLink(person, inner) -> html`: com `person.memberId` e `cmUi.profiles`, `<a href="#perfil=<memberId>" class="cp-person">inner</a>`; senão `inner`.
  - `profilePage(profile) -> html`: foto (ou iniciais), nome, frase, cidade, o que faz, interesses em selos, link (`rel="noopener nofollow ugc"`), "Membro desde <mês ano>", lista de comunidades com selo "em comum", botão voltar (`data-portal-public="profile-back"`); `mine` → botão "Editar perfil".
  - `myProfileForm(profile, list) -> html`: a lista completa das próprias comunidades (a mesma de `switcher`, aberta), campos com os limites da conta, interesses separados por vírgula, caixa "Receber recados no meu perfil" (`wallOpen`), foto com "Trocar foto" só com `photoUpload`, e "Apagar meu perfil" (`data-portal-public="profile-delete"`) com o texto: "Apaga sua conta e seu perfil em todas as comunidades. O que você escreveu nas comunidades continua lá."
  - `switcher(list, open) -> html`: `<details class="cp-switcher">` com resumo "Minhas comunidades"; ao abrir, busca `my-communities` uma vez; itens com ladrilho da inicial e cor estável (hash do nome sobre 8 cores do tema), "aguardando aprovação" para `requested`/`pending`, "indisponível" (desabilitado) depois de um 410. Itens atuais: `data-community`; outros: `data-portal-public="switch"` com `data-workspace`/`data-community`.
  - `cropPhoto(file) -> Promise<dataUrl>`: recusa acima de 2 MB (`Escolha uma imagem de até 2 MB.`), recorta o quadrado central em 400×400 num `canvas`, `toDataURL('image/jpeg', 0.85)`.
- `ui/portal-page.js`: `cmUi.profiles` vem de `community.profiles`/`portal.profiles`; `#perfil=<id>` abre `profilePage` (e `#perfil=eu` o formulário); `hashchange` troca entre perfil e comunidade; "Apagar meu perfil" pede confirmação no mesmo diálogo que `confirmDelete` usa; `switch` faz `POST switch` e `location.assign(url)`; 410 marca o item como indisponível.
- Topo: com `view.profiles`, a faixa do estilo Nostálgico e o topo da lateral nos dois estilos ganham o seletor e "Meu perfil" (`href="#perfil=eu"`); a página inicial do portal ganha o seletor no topo.

- [ ] **Step 1: Testes que falham** (`test/portal-profile-ui.test.mjs`, funções puras)

```js
test('Profile page shows the account fields, common badge and back button; no e-mail', () => {
  const html = profilePage({ memberId: 'm1', mine: false, name: 'Ana Souza', photo: '', headline: 'Corredora', city: 'Recife', occupation: 'Nutricionista',
    interests: ['Corrida'], link: 'https://ana.test', memberSince: '2026-03-01T00:00:00Z', groups: [{ id: 'g1', name: 'Clube', common: true }] });
  for (const bit of ['Ana Souza', 'Corredora', 'Recife', 'Nutricionista', 'Corrida', 'em comum', 'profile-back', 'noopener']) assert.ok(html.includes(bit), bit);
  assert.doesNotMatch(html, /Editar perfil/);
});

test('Switcher groups other workspaces and marks pending requests', () => {
  const html = switcher({ current: [{ communityId: 'g1', name: 'Clube', status: 'active' }], others: [{ workspaceName: 'Academia', items: [{ workspaceId: 'w2', communityId: 'g9', name: 'Corrida', status: 'requested' }] }] }, true);
  assert.match(html, /data-community="g1"/); assert.match(html, /data-portal-public="switch"[^>]*data-workspace="w2"/);
  assert.match(html, /Academia/); assert.match(html, /aguardando aprovação/);
});

test('Names link to the profile only when profiles are on', () => {
  // communityPage com view.profiles true → href="#perfil=m-ana" no autor; false → nenhum #perfil=
});
```

Mais, em `test/member-accounts.test.mjs`: `GET /portal-profile.js` responde 200.

- [ ] **Step 2:** Run `node --test test/portal-profile-ui.test.mjs test/portal-community-ui.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implementar conforme Interfaces.
- [ ] **Step 4:** Run `node --test test/portal-profile-ui.test.mjs test/portal-community-ui.test.mjs test/member-accounts.test.mjs`. Expected: PASS.
- [ ] **Step 5:** Commit `Portal: perfil do membro, Meu perfil e o seletor Minhas comunidades`.

---

### Task 6: `public/`, navegador e documentação

**Files:**
- Modify: `public/` (gerado)
- Create: `docs-site/roteiros/perfil-do-membro.mjs`, `docs-site/src/content/docs/cursos/perfil-do-membro.mdx`
- Modify: `docs-site/src/content/docs/comece-aqui/novidades.mdx`, `docs-site/cobertura.json`, `docs-site/src/content/docs/cursos/index.mdx` (por `docs:secoes`)

- [ ] **Step 1:** `node scripts/sync-public.mjs`; `npm test`. Expected: PASS.
- [ ] **Step 2: Navegador** (Agência Demo local com duas subcontas): desktop e 375 px, claro e escuro, os dois estilos. Login cria a conta; "Meu perfil" edita e troca a foto (com R2 local, ou some sem ele); nome novo aparece no feed, fórum, membros e ranking; perfil de outro membro abre pelo nome; seletor lista as duas subcontas e o passe entra na outra sem pedir e-mail; apagar o perfil volta ao nome do cadastro; sessão de equipe não mostra nada disso. Console sem erros; sem rolagem horizontal em 375 px.
- [ ] **Step 3: Artigo** pelo `_modelo.mdx` (`modulo: memberships`): para que serve (uma conta para todas as comunidades), passo a passo com prints (Meu perfil, perfil de outro membro, Minhas comunidades, trocar de comunidade), perguntas frequentes ("outro infoprodutor vê meus clientes?", "o nome do cadastro muda?", "como apagar o perfil?", "por que o seletor não aparece?" → migração ainda não aplicada ou sessão de equipe), veja também (`personalidade-da-comunidade`). Prints pelo roteiro, enviados com `npm run docs:midia -- enviar` e conferidos com `verificar`.
- [ ] **Step 4:** Linha em Novidades, `npm run docs:secoes`, entrada em `cobertura.json`, `npm run docs:build` e depois `npm run docs:test`. Expected: PASS.
- [ ] **Step 5:** Commits `Atualiza public/ com o perfil do membro` e `Central de ajuda: perfil do membro`.

O PR (quando o usuário pedir) avisa no corpo: aplicar `supabase/migrations/20261208120000_go_member_profiles.sql` à mão na produção e rodar de novo `supabase/provision-storage.sql`; antes disso, o app funciona sem perfil e sem seletor.
