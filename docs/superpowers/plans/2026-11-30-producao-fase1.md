# Produção, Fase 1: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** dar ao graao a produção. São quatro peças:
- demandas que andam por fluxos por tipo, com uma pessoa por etapa;
- o "Planejar o mês";
- a ligação da demanda com o post do planejador;
- um índice em tabela que alimenta "Minhas demandas" e os avisos por push.

**Arquitetura:**
- **Agência:** os fluxos vivem no documento da agência e são copiados para cada subconta.
- **Subconta:**
  - as demandas ficam no estado da subconta e mudam só por comandos `demand-*`;
  - cada mudança entra numa fila (`productionOutbox`), e um envio em segundo plano (molde: `ledger-flush.mjs`) grava a tabela `go_production_index`;
  - "Minhas demandas" lê só essa tabela.
- **Post:** a demanda de post nasce com um post em rascunho, e uma única função mantém demanda e post combinando.

**Tecnologia:** Node.js com módulos ES, sem framework. O estado fica em documentos JSON (`storage.mjs`), em SQLite local (`node:sqlite`) ou no Supabase via PostgREST. As telas são em JS puro (`ui/`). Os testes usam `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-30-producao-fase1-design.md`. Leia junto: o plano cita as seções dela.

## Restrições globais

- Todo texto de tela, mensagem de erro e artigo em português do Brasil. Sempre "o graao" (masculino).
- **Visual:**
  - paleta laranja `#FF6B1A`, brasa `#C2410C` e neon `#1FE5F0`;
  - fundos cinza neutro nos dois temas, nada de cinza quente;
  - escuro como padrão.
- **Nenhuma dependência nova.**
- **Toda regra de permissão é conferida no servidor**, nunca só na tela.
- **Fases fixas:** `todo` (A fazer), `doing` (Produzindo), `approval` (Aprovação) e `done` (Pronto).
- **Marcas:** `client_approval`, `scheduled` e `published`, só em fluxos `kind: 'post'`.
- **Limites (spec 4.1, 5.1.1, 8 e 9):**
  - 30 fluxos por agência, 20 etapas por fluxo, nomes de até 40 caracteres e `days` de 0 a 60;
  - 3.000 demandas por subconta;
  - 100 comentários e 100 entradas de histórico por demanda;
  - fechada há mais de 180 dias: fica com os últimos 10 comentários e as últimas 10 entradas;
  - 62 demandas por Planejar o mês;
  - 5 aparelhos por pessoa e 1.000 no total.
- **Ids:** o dono da agência é a pessoa `owner`. A pessoa de uma requisição é `who.userId || 'owner'`.
- **Prints da documentação** só da Agência Demo local, nunca de dados reais.
- **Documentação no mesmo PR:**
  - os artigos;
  - a linha em Novidades;
  - `npm run docs:secoes`;
  - a marcação dos artigos em `docs-site/cobertura.json`.

## Foco da revisão

Cinco situações que a spec dá a entender e que nenhum teste das tarefas cobria. Cada linha virou um teste na tarefa dona do código:

1. **Duas pessoas movendo a mesma demanda.** Quem está com a tela desatualizada recebe 409 "Esta demanda já mudou de etapa. Atualize a tela.", e não um movimento por cima do outro. Teste na Tarefa 4.
2. **Subconta em outro fuso, com prazo atravessando a mudança de horário** (`America/New_York`, março de 2027). Os prazos de etapa caem no dia local certo. Teste na Tarefa 1.
3. **Subconta sem nenhuma rede conectada.** O Planejar o mês cria os rascunhos mesmo assim. Mover para "Aprovação do cliente" é recusado com "Escolha ao menos uma conta.". Teste na Tarefa 6.
4. **Título com `<script>`.** Sai escapado no quadro, no painel e em Minhas demandas. Testes nas Tarefas 13 e 14.
5. **Demanda cujo fluxo ou etapa não está na cópia da subconta** (estado antigo). O envio do índice não quebra: a linha sai com `flow_name: ''`, `step_name: ''` e `phase: 'todo'`. Teste na Tarefa 10.

---

### Tarefa 0: Branch de trabalho com a spec e o plano

**Arquivos:**
- Copiar: `docs/superpowers/specs/2026-11-30-producao-fase1-design.md` e `docs/superpowers/plans/2026-11-30-producao-fase1.md`. Os dois ainda não estão no git, e estão no checkout `fix/agente-ve-conversa-inteira`.

- [ ] **Passo 1:** crie o worktree a partir de `main`, no branch `feat/producao-fase1`, com a skill superpowers:using-git-worktrees.
- [ ] **Passo 2:** copie os dois arquivos para os mesmos caminhos no worktree.
- [ ] **Passo 3:** rode `npm test`. Esperado: tudo passa, como em `main`. Anote qualquer falha que já exista antes de mexer em algo.
- [ ] **Passo 4:** faça o commit.

```bash
git add docs/superpowers/specs/2026-11-30-producao-fase1-design.md docs/superpowers/plans/2026-11-30-producao-fase1.md
git commit -m "docs: desenho e plano da Produção, Fase 1"
```

---

### Tarefa 1: Catálogo compartilhado da produção

Este arquivo é usado pelo servidor e pelas telas, como `ui/social-data.js`.

**Arquivos:**
- Criar: `ui/production-data.js`
- Teste: `test/production-data.test.mjs`

**Interfaces:**
- Consome: `zonedParts(iso, zone)` e `zonedIso({y,m,d,h,mi,s}, zone)`, de `ui/social-data.js`.
- Produz:
  - `productionPhases: [['todo','A fazer'],['doing','Produzindo'],['approval','Aprovação'],['done','Pronto']]`
  - `productionMarkers: [['client_approval','Aprovação do cliente'],['scheduled','Agendado'],['published','Publicado']]`
  - `markerPhase: { client_approval: 'approval', scheduled: 'done', published: 'done' }`
  - `productionLimits: { flows: 30, steps: 20, name: 40, maxDays: 60, demands: 3000, comments: 100, history: 100, keepClosed: 10, closedDays: 180, plan: 62, devicesPerPerson: 5, devices: 1000 }`
  - `presetFlows(): Flow[]`. Os ids são fixos:
    - fluxo `flow-post` ("Post para redes"), com as etapas `post-pauta`, `post-redacao`, `post-design`, `post-revisao`, `post-aprovacao` (`client_approval`), `post-agendado` (`scheduled`) e `post-publicado` (`published`);
    - fluxo `flow-general` ("Demanda avulsa"), com as etapas `gen-briefing`, `gen-producao`, `gen-revisao`, `gen-aprovacao` e `gen-entregue`;
    - fases e dias exatamente como na tabela da spec 4.2.
  - `flowProblems(flow): string[]`: os problemas de validação da spec 4.1, em português. Vazio quer dizer que o fluxo é válido.
  - `stepOf(flow, stepId): Step | undefined`
  - `stepDeadlines(flow, dueIso, zone): Record<stepId, isoString>`
  - `turnOf(demand, flow): string`: a pessoa da vez (`people[stepId] || owner`), ou `''` quando a fase é `done` ou a etapa não existe.
  - `dueBucket(iso, nowMs, zone): 'late' | 'today' | 'week' | 'later'`

`Flow = { id, name, kind: 'post'|'general', archived: boolean, updated: string, steps: Step[] }` e `Step = { id, name, phase, days, marker: '' | 'client_approval' | 'scheduled' | 'published' }`.

- [ ] **Passo 1: escreva os testes que falham**

```js
test('Modelos prontos seguem a spec 4.2', () => {
  const [post, general] = presetFlows();
  assert.deepEqual(post.steps.map(s => [s.id, s.phase, s.days, s.marker]), [
    ['post-pauta','todo',1,''], ['post-redacao','doing',2,''], ['post-design','doing',2,''], ['post-revisao','doing',1,''],
    ['post-aprovacao','approval',2,'client_approval'], ['post-agendado','done',1,'scheduled'], ['post-publicado','done',0,'published']]);
  assert.deepEqual(general.steps.map(s => s.id), ['gen-briefing','gen-producao','gen-revisao','gen-aprovacao','gen-entregue']);
  assert.deepEqual(presetFlows().map(flowProblems), [[], []]);
});
test('Prazos por etapa: exemplo da spec 5.3', () => {
  const due = '2026-12-15T13:00:00.000Z'; // 10:00 em São Paulo
  const local = iso => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
  const d = stepDeadlines(presetFlows()[0], due, 'America/Sao_Paulo');
  assert.deepEqual(Object.values(d).map(local), ['07/12','09/12','11/12','12/12','14/12','15/12','15/12']);
});
test('Fuso com horário de verão: o prazo cai no dia local certo', () => {
  const d = stepDeadlines(presetFlows()[0], '2027-03-16T14:00:00.000Z', 'America/New_York'); // 10:00 em NY, depois da troca de 14/03
  const ny = iso => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  assert.equal(ny(d['post-pauta']), '03/08, 10'); // 8 dias antes, mesma hora local
});
test('flowProblems recusa o que a spec 4.1 proíbe', () => {
  const post = presetFlows()[0];
  const without = { ...post, steps: post.steps.filter(s => s.marker !== 'published') };
  assert.match(flowProblems(without).join(' '), /Publicado/);
  assert.ok(flowProblems({ ...post, steps: [{ ...post.steps[0], phase: 'done' }, ...post.steps.slice(1)] }).length);
  assert.ok(flowProblems({ ...post, steps: [...post.steps, { ...post.steps[6], id: 'x' }] }).length, 'marca repetida');
  assert.ok(flowProblems({ ...presetFlows()[1], steps: [{ ...presetFlows()[1].steps[0], marker: 'scheduled' }, ...presetFlows()[1].steps.slice(1)] }).length, 'marca em fluxo general');
  assert.ok(flowProblems({ ...post, name: 'x'.repeat(41) }).length);
});
test('dueBucket e turnOf', () => {
  const now = Date.parse('2026-12-10T15:00:00.000Z');
  assert.deepEqual(['2026-12-09T15:00:00Z','2026-12-10T20:00:00Z','2026-12-14T12:00:00Z','2026-12-30T12:00:00Z'].map(i => dueBucket(i, now, 'America/Sao_Paulo')), ['late','today','week','later']);
  const flow = presetFlows()[0];
  assert.equal(turnOf({ stepId: 'post-design', owner: 'owner', people: { 'post-design': 'u1' } }, flow), 'u1');
  assert.equal(turnOf({ stepId: 'post-redacao', owner: 'owner', people: {} }, flow), 'owner');
  assert.equal(turnOf({ stepId: 'post-publicado', owner: 'owner', people: {} }, flow), '');
});
```

- [ ] **Passo 2:** rode `node --test test/production-data.test.mjs`. Esperado: FALHA (módulo não existe).
- [ ] **Passo 3:** implemente `ui/production-data.js` com as interfaces acima. O objeto de `stepDeadlines` sai com as chaves na ordem das etapas, que é a ordem que o teste confere.
  - **`stepDeadlines`:** o prazo da etapa *i* é o `due` recuado, no calendário local da zona, pela soma dos `days` das etapas depois dela. A hora local fica a mesma. Use `zonedParts` e `zonedIso`.
  - **`dueBucket`:** `late` se já passou; `today` se é o mesmo dia local; `week` se cai nos próximos 7 dias locais; `later` no resto.
- [ ] **Passo 4:** rode `node --test test/production-data.test.mjs`. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: catálogo da produção (fases, marcas, modelos e prazos)`).

---

### Tarefa 2: Fluxos no documento da agência

**Arquivos:**
- Criar: `production-flows.mjs`
- Modificar:
  - `agency-model.mjs`: `blankAgency` (~:73), `hydrateAgency` (~:112) e o `switch` de `executeAgency` (~:253);
  - `authorization.mjs:62`: `agencySettingsCommands`;
  - a função que monta `publicAgency` (procure `publicAgency` em `server.mjs`), que precisa omitir `productionPush`.
- Teste: `test/production-flows.test.mjs`

**Interfaces:**
- Consome: `presetFlows` e `flowProblems` (Tarefa 1).
- Produz:
  - campos novos no documento da agência:
    - `productionFlows: Flow[]` (começa com `presetFlows()`);
    - `productionFlowsVersion: string` (começa em `'preset-1'`);
    - `productionPush: []`.
  - `hydrateAgency` preenche os três campos quando faltam. Agências antigas ganham os modelos.
  - `productionFlowCommand(agency, type, id, d, { uid, now, log }): string`. Devolve o id do fluxo e troca `agency.productionFlowsVersion = uid()` a cada mudança. Tipos:
    - `production-flow-save` (com `id`, edita; sem `id`, cria);
    - `production-flow-duplicate` (cria uma cópia com ids novos de fluxo e de etapa, e nome "Cópia de …");
    - `production-flow-archive` (`d.archived` booleano).
  - `executeAgency` delega a `productionFlowCommand` os tipos que começam com `production-flow-`. Os três entram em `agencySettingsCommands`, então só Owner e Admin podem usar.

- [ ] **Passo 1: escreva os testes que falham.** Todos rodam por `executeAgency(agency, { type, id, data }, { actor: 'Ana' })`:
  - `'Agência nova e antiga recebem os dois modelos'`: `blankAgency().productionFlows.length === 2`. `hydrateAgency({ ...sem productionFlows }, 'agency')` também cria os dois.
  - `'Cria, edita e arquiva; a versão muda a cada gravação'`: as versões ficam distintas depois de cada comando. O arquivado continua na lista com `archived: true`.
  - `'Spec 4.5: kind e marcas não mudam num fluxo salvo'`. Os três casos são recusados com mensagem que contém "Duplique o fluxo":
    - trocar `kind`;
    - remover a etapa `post-aprovacao`;
    - mudar a fase de `post-agendado`.
  - `'Spec 4.5: pode renomear, mudar dias, reordenar etapas sem marca e remover etapa sem marca'`.
  - `'Reordenar que quebra a ordem das marcas é recusado'`.
  - `'Limites: 31º fluxo e 21ª etapa são recusados'`.
  - `'Só Owner e Admin'`: um `requireAgencyCommand` com ator `Agency User` lança erro para os três tipos.
  - `'Duplicar gera ids novos e mantém as marcas'`.
- [ ] **Passo 2:** rode `node --test test/production-flows.test.mjs`. Esperado: FALHA.
- [ ] **Passo 3:** implemente `production-flows.mjs` e as ligações em `agency-model.mjs` e `authorization.mjs`.
  - Ids novos vêm de `uid()`.
  - A validação junta `flowProblems` com as regras de 4.5. Essas regras comparam com o fluxo anterior de mesmo `id`: mesmo `kind`; o mesmo conjunto de pares `(stepId, marker)` com marca; a fase de cada etapa com marca igual a `markerPhase`.
  - O `log('Production flow saved', name)` vai para a auditoria, como `labs` faz.
- [ ] **Passo 4:** rode o teste e depois `npm test`. Esperado: PASSA, sem regressão.
- [ ] **Passo 5:** faça o commit (`feat: fluxos de produção na agência`).

---

### Tarefa 3: Quem tem a Produção

**Arquivos:**
- Criar: `production-access.mjs`
- Modificar:
  - `agency-model.mjs:1112`, `userAccess`;
  - o `sanitize` de `users` em `agency-model.mjs`, que passa a aceitar `production`;
  - `ui/agency-data.js`:
    - `subAccountModules` ganha `['production', 'Produção']`;
    - em `collections.users`, entra o campo booleano `production`, com rótulo "Acessa a Produção";
  - `authorization.mjs`:
    - `hasModule` (:75);
    - `effectiveAccess` (:89);
    - `readModules` (:7) e `commandModules` (:24);
    - `workspaceView` (:177).
- Teste: `test/production-access.test.mjs`

**Interfaces:**
- **`userAccess(agency, userId)`** passa a devolver `production: boolean`:
  - para o dono (sem `userId`), `true`;
  - para funções de agência, `modules === null || modules.includes('production')`;
  - para funções de conta, `user.production === true`.
- **`effectiveAccess`** mantém `production` como veio do ator e não deixa a lista de módulos do plano SaaS (`agency.plans[].modules`) cortar a Produção. Uma conta não `Active` (`accountLifecycle`) dá `production: false`.
- **`hasModule(access, 'production')`** devolve `access.production === true`. Os outros módulos não mudam.
- **`readModules`** ganha `demands: 'production'`, `productionFlows: 'production'` e `productionTeam: 'production'`.
  - `demands` **não** entra em `moduleOfRecord` nem em `writeModules`. Demanda só muda por comando, nunca pelo `save` genérico.
- **`commandModules`** ganha `'demand-save'`, `'demand-move'`, `'demand-comment'`, `'demand-delete'`, `'demand-plan'` e `'production-team-save'`, todos ligados a `'production'`.
- **`workspaceView`** tira `productionOutbox` sempre, nos dois caminhos. No caminho `modules === null`, também tira `demands`, `productionFlows` e `productionTeam` quando `production` não é `true`.
- **`production-access.mjs`:**
  - `personOf(who): string`: `who.userId || 'owner'`;
  - `isProductionAdmin(who): boolean`: o papel está em `['Agency Owner','Agency Admin','Account Admin']`, ou é o dono sem `userId`;
  - `canProduce(agency, personId, workspaceId): boolean`: usa `userAccess` e depois `effectiveAccess`; `personId === 'owner'` é tratado como o dono;
  - `productionPeople(agency, workspaceId): { id, name, role }[]`: o dono primeiro (nome: `agency.profile.name`), depois os usuários com `canProduce`.
- **O `sanitize` de `users`** guarda `production: Boolean(d.production)` só para funções de conta. Para funções de agência, guarda `false`.

- [ ] **Passo 1: escreva os testes que falham**
  - `'Plano SaaS sem production não esconde a Produção da equipe'`:
    - montar uma agência com `plans: [{ id: 'p1', modules: ['contacts'] }]` e `accounts: { demo: { plan: 'p1', status: 'Active' } }`;
    - para o dono e para um `Agency User` `inherit`, `hasModule(effectiveAccess(agency, userAccess(agency, id), 'demo'), 'production') === true`.
  - `'Account User com inherit não vê; com a caixa marcada vê só nas suas subcontas'`.
  - `'Agency User restrito sem production não vê'`.
  - `'workspaceView nunca mostra productionOutbox; sem Produção não mostra demands'`: rodar com `modules: null`, uma vez com `production: true` e outra com `production: false`.
  - `'requireWorkspaceCommand recusa demand-move sem Produção'`.
  - `'save genérico de demands é recusado (Unknown operation)'`.
  - `'productionPeople: dono primeiro, sem quem não tem acesso à subconta'`.
  - `'Funções de agência nunca guardam production: true'`.
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente as interfaces acima.
- [ ] **Passo 4:** rode o teste e depois `npm test`. Esperado: PASSA.
  - Atenção aos testes de autorização que comparam listas de módulos (procure `subAccountModules` em `test/`). Ajuste o que mudar só porque a lista ganhou um item.
- [ ] **Passo 5:** faça o commit (`feat: Produção como ferramenta interna da agência`).

---

### Tarefa 4: Demandas (núcleo)

**Arquivos:**
- Criar: `production-model.mjs`
- Modificar:
  - `model.mjs`:
    - `defaults` (~:68) ganha `...productionDefaults()` e a coleção `demands`;
    - a lista `additions` de `hydrateWorkspace` (~:106) ganha `demands`, e os campos novos entram com `??=`;
    - `executeCommand` (~:431) manda os tipos `demand-*` e `production-team-save` para `productionCommand`;
  - `routes/action.mjs:31`: para esses tipos, `runCommand` sobrescreve `command.person = { id: personOf(who), name: who.name, admin: isProductionAdmin(who) }`. Nada que venha do navegador vale.
- Teste: `test/production-demands.test.mjs`

**Interfaces:**
- Consome: Tarefas 1 e 3.
- Produz:
  - `productionCollections = ['demands']`
  - `productionDefaults(): { productionFlows: [], productionFlowsVersion: '', productionTeam: { owner: '', flows: {} }, productionOutbox: [], demandSeq: 0 }`
  - `productionCommand(s, command, { add, now, uid }): string | string[] | undefined`. Devolve `undefined` para tipos que não são dele.
  - `enqueueDemand(s, demandId, at = now())`: um item por demanda na fila (`{ demandId, at }`). Entrar de novo só atualiza o `at`.
  - `retainDemands(s, nowMs)`: aplica os limites da spec 5.1.1. Roda no fim de todo `productionCommand`.
  - A forma da demanda é a da spec 5.1. O `code` é `D-` mais `demandSeq` com 4 dígitos.
- **Comandos desta tarefa** (`data` = `d`):
  - **`demand-save`:**
    - campos `{ title*, flowId*, due*, owner?, people?, briefing?, files? }`;
    - sem `id` cria. Copia a equipe padrão do fluxo para `people`. O dono é `d.owner`, ou `productionTeam.owner`, ou `command.person.id`. O histórico ganha "Demanda criada";
    - com `id` edita. Trocar o fluxo só vale na primeira etapa e só para um fluxo do mesmo `kind`;
    - fluxo arquivado é recusado para demanda nova.
  - **`demand-move`:**
    - campos `{ to*, from*, note? }`;
    - se `from !== demand.stepId`, recusa com 409 "Esta demanda já mudou de etapa. Atualize a tela.";
    - grava o histórico `{ at, by, from, to, note }`;
    - em fluxo `general`, entrar na fase `done` grava `closedAt`, e sair dela apaga;
    - as regras de post ficam na Tarefa 5.
  - **`demand-comment`:** campo `{ text* }`, com `source: 'team'`.
  - **`demand-delete`:** só `command.person.admin` ou o dono da demanda. Os outros recebem 403. Exclusão entra na fila do índice.
  - **`production-team-save`:** `{ owner, flows: { [flowId]: { [stepId]: personId } } }`. Ids de fluxo e de etapa desconhecidos são ignorados.

- [ ] **Passo 1: escreva os testes que falham.** O estado vem de `blank('Cliente')` com `s.productionFlows = presetFlows()`, e a execução é `execute(s, { type, id, data, person: { id: 'u1', name: 'Bia', admin: false } })`:
  - `'Cria com código sequencial e equipe padrão'`:
    - primeiro `code === 'D-0001'`, segundo `'D-0002'`;
    - `people` igual a `productionTeam.flows['flow-post']`;
    - `owner` vindo da equipe;
    - `productionOutbox` com um item por demanda.
  - `'Sem dono na equipe, o dono é quem criou'`.
  - `'Mover grava histórico e recusa from desatualizado com 409'` (Foco da revisão, item 1).
  - `'Fluxo general: entrar em Entregue fecha; voltar reabre'`.
  - `'Excluir: só o dono da demanda ou administrador'`.
  - `'Fluxo arquivado não aceita demanda nova; trocar para fluxo de outro kind é recusado'`.
  - `'Limites 5.1.1'`:
    - 101º comentário derruba o mais antigo;
    - com 3.000 demandas e uma fechada, criar outra apaga a fechada mais antiga e enfileira a exclusão dela;
    - com 3.000 abertas, criar é recusado;
    - uma demanda fechada há 181 dias fica com 10 comentários.
  - `'command.person vem do servidor'`: um teste de rota por `/api/action` em que `data.person` mandado pelo navegador não muda o `createdBy`. Use `startBilling` de `test/helpers/abacate.mjs`, como em `test/ledger-routes.test.mjs`.
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste e depois `npm test`. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: demandas de produção na subconta`).

---

### Tarefa 5: Demanda e post andando juntos

**Arquivos:**
- Modificar:
  - `social-model.mjs`:
    - `postFields` (~:73): `'demand'` entra na lista de `source`;
    - `social-post` (~:211): recusa `recurrence` quando `prior?.demandId`, com "Posts de uma demanda não se repetem.";
  - `production-model.mjs`: a criação do post em `demand-save` e as regras de marca em `demand-move`;
  - `model.mjs:648`: em volta de `socialCommand`, `const marks = demandMarks(s);`, depois o comando, depois `reconcileDemands(s, marks, { now, actor: command.actor })`;
  - `server.mjs:1640`: a mesma volta em torno de `settle(...)`, com `actor: 'Publicação'`.
- Teste: `test/production-post.test.mjs`

**Interfaces:**
- Consome: `socialCommand(s, command, { add, now })`, de `social-model.mjs`, chamado direto pelo `production-model.mjs`. Não passa por `executeCommand`, então o post nunca dispara `reconcileDemands` de volta.
- Produz:
  - `demandMarks(s): Map<postId, { status, scheduleDate, demandId }>`, só com os posts que têm `demandId`;
  - `reconcileDemands(s, marks, { now, actor }): void`. Compara cada post marcado com o estado atual, incluindo posts que sumiram, e aplica a tabela "O post muda, a demanda acompanha" da spec 5.4.

Regras desta tarefa (spec 5.4):

- **Criar uma demanda de post** cria o post assim: `social-post` com `mode: 'draft'`, `scheduleDate: due`, `accountIds: d.accountIds || []`, `needsApproval: flow tem client_approval` e `source: 'demand'`. Depois grava `post.demandId` e `demand.postId`. Editar o `due` reagenda o rascunho.
- **"Criar post de novo":** `demand-save` com `{ recreatePost: true }`, numa demanda de post sem `postId`, cria um rascunho novo do mesmo jeito.
- **Entrar em `client_approval`:** chama `social-post` com os campos atuais do post, `mode: 'schedule'` e `needsApproval: true`. Se a validação lançar erro, o movimento é recusado com a mesma mensagem.
- **De `client_approval` para `scheduled`, com o post `in_review`:** `social-review` com `{ decision: 'approved' }` e ator `${person.name} (equipe)`.
- **Para `scheduled`, vindo de antes:** `social-post` com `mode: 'schedule'` e `needsApproval: false`. Se o fluxo tinha `client_approval`, o histórico registra "aprovação do cliente pulada".
- **Voltar para antes das marcas, saindo de uma etapa com marca:** o post recebe `status: 'draft'` e `approval: ''`.
- **Recusado:** mover para `published`, ou mover uma demanda que já está em `published`.
- **Reconciliação:**
  - post rejeitado (`approval === 'rejected'`, `reviewNote`) volta a demanda para a última etapa `doing` antes das marcas, com um comentário `source: 'client'`;
  - post sumido apaga o `postId`;
  - `scheduleDate` que mudou vira o `due` e põe a demanda na fila.

- [ ] **Passo 1: escreva os testes que falham.** Um caso por linha das duas tabelas da spec 5.4 e da lista 13.6 e 13.7. O estado tem uma conta social falsa válida, `s.socialAccounts = [{ id: 'a1', provider: 'facebook', name: 'Página', status: 'connected' }]`, e um post com texto e imagem:
  - `'Criar demanda de post cria rascunho ligado'`
  - `'Entrar em client_approval põe in_review e aparece em approvalView'`. Use a lógica de `server.mjs:1511` pelo `in_review`. Basta conferir `post.status`.
  - `'Post incompleto recusa o movimento com a lista do que falta'`
  - `'client_approval → scheduled aprova em nome da equipe'`: confira o `reviewedBy` que termina em `(equipe)`.
  - `'Pular a aprovação registra no histórico'`
  - `'Voltar tira do link e da agenda'`: `status` `draft` e `approval` `''`.
  - `'published na mão e demanda fechada são recusados'`
  - `'social-review rejeitado devolve para a última doing com comentário do cliente'`
  - `'settle publicado fecha; settle falho marca postFailed; social-retry que publica fecha'`. Use `settle` direto, mais `reconcileDemands`.
  - `'social-reschedule muda o due'`
  - `'social-account-remove e salvar como rascunho devolvem para a produção'`
  - `'social-delete e social-bulk-delete desfazem a ligação; excluir a demanda mantém o post'`
  - `'recreatePost cria um rascunho novo ligado; com post existente é recusado'`
  - `'Recorrência num post com demandId é recusada'`
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste e depois `npm test`, de olho em `test/social*.test.mjs`. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: demanda de produção ligada ao post do planejador`).

---

### Tarefa 6: Planejar o mês

**Arquivos:**
- Modificar: `production-model.mjs`, com o comando `demand-plan`.
- Teste: `test/production-plan.test.mjs`

**Interfaces:**
- **`demand-plan`**, com `data`:
  - `month` (`'2026-12'`), `flowId`, `batchId*` (vindo da tela), `time` (`'10:00'`);
  - `dates: ['2026-12-02', …]` **ou** `weekdays: [2, 4]`, em que 0 é domingo;
  - `accountIds`, `titleBase` (padrão `'Post {n} · {dd/mm}'`) e `titles?: string[]`.
- **Retorno:** `string[]` com os ids criados, na ordem das datas.
- **Ajudante para a prévia** (exportado e usado pela tela): `planPreview(s, d, nowMs): { items: [{ date, title, people }], skippedPast: number, existingInMonth: number }`.

- [ ] **Passo 1: escreva os testes que falham**
  - `'Cria uma demanda por data, com equipe padrão e post em rascunho'`: confira `due` em `zonedIso` às 10:00 no fuso da subconta e os títulos "Post 1 · 02/12".
  - `'Mesmo batchId duas vezes cria uma vez só e devolve os mesmos ids'`
  - `'Datas no passado ficam de fora; mais de 62 é recusado'`
  - `'weekdays [2,4] em dez/2026 gera 10 datas'`: terças 1, 8, 15, 22 e 29, e quintas 3, 10, 17, 24 e 31. O "agora" do teste é fixado em novembro.
  - `'Subconta sem redes: cria rascunhos; mover para aprovação recusa com "Escolha ao menos uma conta."'` (Foco da revisão, item 3).
  - `'planPreview conta as demandas do cliente que já existem no mês'`
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente. A criação reaproveita o caminho de `demand-save` de cada demanda e grava `batchId` em todas.
- [ ] **Passo 4:** rode o teste. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: Planejar o mês cria as demandas de uma vez`).

---

### Tarefa 7: Avisos gerados pelo modelo

**Arquivos:**
- Modificar: `production-model.mjs`
- Teste: `test/production-push-model.test.mjs`

**Interfaces:**
- **O que produz:** itens em `s.workflowOutbox` com `{ kind: 'production-push', personId, title, body, url, tag }`.
  - `title`: `'Sua vez: ' + demand.title`.
  - `body`: `` `${s.profile.name} · ${step.name}, prazo ${dd/mm}` ``, com o prazo da etapa no fuso da subconta.
  - `url`: `` `/app?workspace=${workspaceId}#production/${demand.id}` ``. Confira o formato de link da subconta usado em `ui/app.js` e mantenha o mesmo.
  - `tag`: `` `demand-${demand.id}` ``.
  - O `workspaceId` entra pelas opções de `productionCommand(s, command, { add, now, uid, workspace })`, que `executeCommand` já recebe.
- **Quando gera:**
  - a pessoa da vez muda para alguém diferente de `command.person.id` (ao criar, mover ou planejar);
  - o cliente pediu ajuste, para a pessoa da etapa e o dono, sem repetir;
  - a publicação falhou, para o dono, com o título "Falha ao publicar: …".

- [ ] **Passo 1: escreva os testes que falham**
  - `'Mover para a etapa da Bia avisa a Bia; quem moveu não recebe'`
  - `'Mesma pessoa da vez antes e depois: nenhum aviso'`
  - `'Ajuste pedido avisa a pessoa da etapa e o dono, sem repetir'`
  - `'Falha de publicação avisa o dono'`
  - `'Planejar o mês: um aviso por pessoa, não um por demanda'`: o corpo vira "N demandas novas".
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: avisos de vez na fila da subconta`).

---

### Tarefa 8: Fluxos copiados para as subcontas

**Arquivos:**
- Modificar:
  - `production-model.mjs`: `applyFlows`;
  - `server.mjs`:
    - função nova `syncFlows(agencyId, workspaces)` ao lado de `syncLabs` (:856);
    - chamada depois dos comandos `production-flow-*`, como em :1202;
    - cópia em `createAccount` (:869), depois do `blank(name)`;
    - função nova `ensureFlows(agencyId, workspaceId)`.
- Teste: `test/production-flows-sync.test.mjs`

**Interfaces:**
- **`applyFlows(s, flows, version, { now }): { moved: number, requeued: number }`:**
  - copia `structuredClone(flows)` para `s.productionFlows` e grava `s.productionFlowsVersion = version`;
  - uma demanda cuja etapa sumiu vai para a etapa anterior mais próxima que ainda existe, ou para a primeira. O histórico registra "Etapa removida do fluxo";
  - as demandas abertas de fluxos que mudaram voltam para a fila do índice.
- **`syncFlows(agencyId, workspaces): Promise<void>`:** carrega a agência e roda `store.change(w.id, s => applyFlows(...))` para cada subconta. Roda dentro da requisição, como `syncLabs` (spec 14).
- **`ensureFlows(agencyId, workspaceId): Promise<void>`:** se `state.productionFlowsVersion !== agency.productionFlowsVersion`, roda `applyFlows`. Quem chama é a rota `setup` (Tarefa 11) e o `runCommand`, antes de comandos de produção. Assim as subcontas que já existem recebem os fluxos sem migração.

- [ ] **Passo 1: escreva os testes que falham**
  - `'applyFlows copia e grava a versão'`
  - `'Etapa removida move a demanda para a anterior, com histórico'`
  - `'Dias mudados reenfileiram só as demandas abertas daquele fluxo'`
  - `'Subconta criada depois já nasce com os fluxos'`: pela rota de criação de subconta, com `startBilling`.
  - `'Gravar um fluxo na agência atualiza as subcontas'`: pela rota de ação da agência, com `production-flow-save`.
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: fluxos da agência copiados para as subcontas`).

---

### Tarefa 9: Tabela do índice

**Arquivos:**
- Criar: `supabase/migrations/20261201120000_go_production_index.sql`
- Modificar:
  - `supabase/provision-storage.sql`: políticas de select, insert, update e delete para `anon` com a chave do servidor, no molde das linhas 57 a 65;
  - `storage.mjs`:
    - o esquema SQLite, ao lado de `ledgerSchema` (:24);
    - os métodos da store SQLite, perto de :166;
    - os métodos da store Supabase, perto de :414, com `optionalTable('production index', 'production_unavailable')`.
- Teste: `test/production-store.test.mjs`. Molde: `test/ledger-store.test.mjs`, nos dois armazenamentos e com o cliente HTTP falso.

**Interfaces:**
- **Colunas e índices:** exatamente os da spec 7.1. Sem gatilho de imutável.
- **Métodos novos das duas stores:**
  - `productionUpsert(rows): Promise<void>`: no Supabase, `on_conflict=key` com `Prefer: resolution=merge-duplicates`;
  - `productionRemove(keys): Promise<void>`;
  - `productionReplace(workspaceId, rows): Promise<void>`: apaga as linhas da subconta e grava as novas;
  - `productionList({ agencyId, workspaceIds = null, personId, ownerId, open = true, limit = 200, after = '' }): Promise<{ rows, next }>`:
    - `personId` e `ownerId` são exclusivos;
    - `open` filtra `phase <> 'done'`;
    - `workspaceIds: null` quer dizer sem filtro de subconta;
    - a ordem é `step_due ASC, key ASC`, e o cursor é `` `${step_due}|${key}` ``.
- Sem a tabela, o Supabase lança erro com `code: 'production_unavailable'`.

- [ ] **Passo 1: escreva os testes que falham.** Nos dois armazenamentos:
  - `'upsert troca a linha pela key'`
  - `'remove e replace'`
  - `'list filtra por agência, pessoa ou dono, abertas, subcontas; pagina pelo cursor'`
  - `'Supabase sem a tabela: production_unavailable'`
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: tabela go_production_index`).

---

### Tarefa 10: Envio para o índice

**Arquivos:**
- Criar: `production-flush.mjs`
- Modificar: `server.mjs`:
  - `:330`: `store = watchProduction(store, id => inBackground(\`Índice de produção (${id})\`, () => productionFlush.workspace(id)))`;
  - no cron (~:2198), `else if (state.productionOutbox?.length) await productionFlush.workspace(w.id)`, num `try` próprio;
  - em `purgeTrash`, `store.productionReplace(id, [])` para a subconta apagada.
- Teste: `test/production-flush.test.mjs`

**Interfaces:**
- **`createProductionFlush({ store, log }): { workspace(id): Promise<number>, rebuild(id): Promise<number> }`:**
  - `workspace` copia `drain`/`once` de `ledger-flush.mjs:37-66`;
  - lê a demanda **atual** de cada item da fila. Se ela existe, vira `upsert`; se não, `remove`;
  - só tira da fila o item cujo `at` não mudou;
  - com `production_unavailable`, grava no log e sai.
- **`rebuild(id)`:** chama `productionReplace(id, linhas de todas as demandas)`.
- **`indexRow(workspaceId, agencyId, demand, flow, agency): row`:**
  - `person_id` é `turnOf`, com a pessoa trocada por `owner` quando `!canProduce(agency, person, workspaceId)` (spec 6.3);
  - `step_due` vem de `stepDeadlines`;
  - `post_status` é o status do post ligado, ou `''`;
  - com fluxo ou etapa desconhecidos, sai `flow_name: ''`, `step_name: ''` e `phase: 'todo'`.
- **`watchProduction(store, later)`:** igual a `watchLedger` (`ledger-flush.mjs:69`), olhando `productionOutbox`.
- **`requeuePerson(agencyId, userId)`, no `server.mjs`:** roda em segundo plano depois de `save` e `delete` de `users` que mudem papel, `accounts`, `permissions`, `permissionMode` ou `production`, ou que apaguem a pessoa. Para cada subconta, faz `load`, e só faz `change` se alguma demanda aberta tem a pessoa em `owner` ou `people`, pondo essas demandas na fila.

- [ ] **Passo 1: escreva os testes que falham.** Use SQLite em memória, como em `test/ledger-flush.test.mjs`:
  - `'Cria, move e exclui refletem na tabela; a fila esvazia'`
  - `'O que chega durante o envio fica para o próximo'`: molde do teste "racing" do livro.
  - `'Tabela fora do ar: a fila sobrevive e o envio seguinte completa'`
  - `'Pessoa sem acesso vira owner no person_id'`
  - `'rebuild reconstrói a partir do estado'`
  - `'Fluxo desconhecido não quebra o envio'` (Foco da revisão, item 5).
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste e depois `npm test`. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: fila e envio do índice de produção`).

---

### Tarefa 11: Rotas da produção

**Arquivos:**
- Criar: `routes/production.mjs`, com `createProductionRoutes(deps)` no molde de `routes/push.mjs`.
- Modificar: `server.mjs`:
  - criar a rota ao lado de `pushRoute` (~:2477) e chamá-la ao lado de `pushRoute(...)` (~:2622);
  - `routes/action.mjs` (ou o `runCommand`) chama `ensureFlows` antes de comandos de produção.
- Teste: `test/production-routes.test.mjs` (`startBilling`, cabeçalho `X-Go-User`).

**Interfaces:**
- **`GET /api/production/setup?workspace=<id>`:**
  - exige `workspaceAccess(..., { modules: ['production'] })`;
  - roda `ensureFlows`;
  - devolve `{ people: productionPeople(agency, id), me: personOf(who), admin: isProductionAdmin(who) }`.
- **`GET /api/production/mine?tab=turn|owner&client=&after=`:**
  - vale para qualquer pessoa logada da agência;
  - monta `workspaceIds` assim:
    - para funções de conta, `who.accounts ∩ subcontas ativas com canProduce`;
    - para funções de agência, `null`, desde que `who.production` (com `production: false`, devolve lista vazia);
  - filtra as linhas de subcontas não `Active` na memória;
  - devolve `{ rows: [{ ...linha, client: nome da subconta }], next, counts: { late, today, week, all } }`;
  - os contadores usam `dueBucket` no fuso do pedido (`?zone=`, padrão `America/Sao_Paulo`);
  - `client=` filtra uma subconta, que tem de estar no conjunto permitido; fora dele, 404.
- **`POST /api/production/rebuild`:**
  - exige `requireCapability(who, 'settings')`;
  - roda `productionFlush.rebuild` em segundo plano para cada subconta e grava auditoria "Índice de produção refeito";
  - devolve `{ started: n }`.

- [ ] **Passo 1: escreva os testes que falham**
  - `'Account User não vê linha de subconta fora de accounts, nem sendo a pessoa da vez'` (spec 13.10)
  - `'Sem Produção: setup 403 e mine vazio'`
  - `'Contadores e aba Sou dono batem'`
  - `'client= fora do conjunto dá 404'`
  - `'rebuild só para Owner e Admin'`
  - `'Subconta antiga, sem fluxos, recebe os fluxos ao abrir a Produção (setup)'`
  - `'Comando de produção numa subconta com versão antiga dos fluxos roda ensureFlows antes'`
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: rotas de Minhas demandas e da produção`).

---

### Tarefa 12: Avisos no celular para a agência inteira

**Arquivos:**
- Modificar:
  - `routes/production.mjs`: subscribe e unsubscribe;
  - `server.mjs`: `flushWorkflows` (:1824), no tratamento de `kind: 'production-push'`, ao lado de `item.kind === 'push'` (:1845);
  - `agency-model.mjs`: funções `productionPushAdd(agency, row)` e `productionPushGone(agency, endpoints)`.
- Teste: `test/production-push.test.mjs`. Para o push, use o mesmo `pushRequest` falso dos testes de push que já existem (procure `sendPush` em `test/`).

**Interfaces:**
- **`POST /api/production/push`:** com `{ action: 'subscribe', subscription, app }` ou `{ action: 'unsubscribe', endpoint }`.
  - Vale para qualquer pessoa logada.
  - Valida com `pushSubscription` de `routes/push.mjs` (exporte, se ainda não for exportado).
  - Grava `{ id, personId: personOf(who), endpoint, p256dh, auth, created }` em `agency.productionPush`.
  - O mesmo `endpoint` substitui a linha antiga. Ficam no máximo 5 por pessoa (os mais novos) e 1.000 no total.
- **`production-push` em `flushWorkflows`:**
  - carrega a agência da subconta (`state.agencyId || 'agency'`);
  - só envia se `canProduce(agency, item.personId, workspace)`;
  - os aparelhos são os de `agency.productionPush` com o mesmo `personId`;
  - aparelhos `gone` saem com `changeAgency(..., a => productionPushGone(a, endpoints))`.
- As inscrições de cada subconta (`pushTargets`) não recebem `production-push`.

- [ ] **Passo 1: escreva os testes que falham.** São os itens da spec 13.12:
  - `'Uma inscrição recebe avisos de duas subcontas'`
  - `'Quem perdeu a Produção na subconta não recebe'`
  - `'O dono recebe pelo personId owner'`
  - `'410 tira o aparelho da lista'`
  - `'Inscrição de mensagens da subconta não recebe production-push'`
  - `'Sexto aparelho da pessoa derruba o mais antigo'`
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste. Esperado: PASSA.
- [ ] **Passo 5:** faça o commit (`feat: avisos de produção por pessoa, para a agência inteira`).

---

### Tarefa 13: Tela Produção na subconta

**Arquivos:**
- Criar:
  - `ui/production.js`: a tela e os ouvintes, no molde de `ui/reputation.js`;
  - `ui/production.css`.
- Modificar:
  - `ui/screens.js`:
    - em `nav` (:60), entra `['production','Produção','check','Production']` depois de `marketing`;
    - em `screens` (:421), entra `production: productionScreen`;
  - `ui/app.js`:
    - em `validTabs` (:232), entra `production: ['board','list','team','plan']`;
    - o filtro do menu passa a usar `access.production` para `production`;
    - o sino (:889) ganha a contagem "N demandas na sua vez neste cliente" e o link para Minhas demandas;
    - a rota `#production/<id>` abre o painel da demanda;
  - `server.mjs:203`: em `staticFiles`, entram `'/production.js'`, `'/production.css'` e `'/production-data.js'`.
- Teste: `test/production-ui.test.mjs`. O teste importa as funções puras, sem DOM.

**Interfaces:**
- Consome: Tarefa 1; `mutate(command)` de `ui/app.js:230`; `GET /api/production/setup`.
- Produz (funções puras exportadas por `ui/production.js`):
  - `boardHtml(flow, demands, people, nowMs, zone): string`: uma coluna por etapa. As colunas com marca levam um ícone, e a coluna `published` tem `data-drop="no"`.
  - `listHtml(flows, demands, people, filters, nowMs, zone): string`: agrupada por fase.
  - `teamHtml(flows, team, people): string`
  - `demandPanelHtml(demand, flow, post, people, nowMs, zone): string`. Tem os botões "Avançar para {próxima}" e "Voltar", com `data-from` igual ao `stepId` atual. Em fluxo de post, mostra a prévia do post, o botão "Editar post", que abre o editor do planejador (`#marketing/social`, com o id do post), e o aviso "Falhou ao publicar" quando `postFailed`.
  - `planFormHtml(flows, accounts, preview): string`
- **Comportamento:**
  - arrastar uma demanda manda `demand-move` com `from`. Um 409 mostra a mensagem e recarrega o estado;
  - "Criar" do Planejar o mês gera `batchId` com `crypto.randomUUID()` uma vez por abertura do formulário;
  - "Excluir" pede confirmação e avisa que o post ligado continua no planejador;
  - sem `postId` numa demanda de post, o painel mostra "Criar post de novo", que manda `demand-save` com `{ recreatePost: true }`.

- [ ] **Passo 1: escreva os testes que falham**
  - `'Quadro: uma coluna por etapa; Publicado não aceita soltar'`
  - `'Título com <script> sai escapado no quadro e no painel'` (Foco da revisão, item 4)
  - `'Painel: botões levam data-from da etapa atual; post mostra Editar post'`
  - `'Lista agrupa por fase e marca atrasadas'`
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente a tela e as ligações. Siga as classes e os componentes que o app já tem (`pageShell`, `.kanban` e os painéis laterais) e a paleta das Restrições globais.
- [ ] **Passo 4:** rode o teste e depois `npm test`. Esperado: PASSA.
- [ ] **Passo 5: verificação no navegador.** Suba o app (`npm start`, pelo `preview_start` do `.claude/launch.json`) na Agência Demo local e confira:
  - crie duas demandas e o Planejar o mês;
  - mova as demandas pelo quadro;
  - abra "Editar post";
  - confira o celular (375 px) e o tema claro.

  Tire um print para o relatório da tarefa.
- [ ] **Passo 6:** faça o commit (`feat: tela Produção na subconta`).

---

### Tarefa 14: Telas da agência (Minhas demandas e Fluxos de produção)

**Arquivos:**
- Criar: `ui/production-agency.js`, com as funções puras e os ouvintes.
- Modificar:
  - `ui/agency-data.js`, em `agencyNav` (:9):
    - `['my-demands','Minhas demandas','check','inicio']`, logo depois de `dashboard`;
    - `['production-flows','Fluxos de produção','flow','clientes']`, depois de `brand-groups`;
  - `ui/agency.js`:
    - `pages['my-demands']` e `pages['production-flows']`, no molde de `pages['brand-groups']` (:263), carregando os dados por fetch;
    - o formulário de usuário mostra "Acessa a Produção" só para funções de conta;
  - **cabeçalho da subconta** (`ui/app.js`, ferramentas do topo :341): um link "Minhas demandas" para quem não abre o painel da agência. Confira, com um Account User na Demo, onde ele cai ao entrar no graao. O link precisa funcionar para ele (spec 14).
- Teste: `test/production-agency-ui.test.mjs`

**Interfaces:**
- **`myDemandsHtml({ rows, counts, tab, client, clients, pushState }, nowMs, zone): string`:**
  - abas "Na minha vez" e "Sou dono";
  - contadores clicáveis;
  - grupos Atrasadas, Hoje, Esta semana e Depois;
  - em cada linha: código, título, cliente, etapa, prazo e status do post;
  - o link de cada linha leva para a demanda na subconta;
  - o botão "Receber avisos de produção neste aparelho" ou "Avisos ligados neste aparelho". Ele usa `/api/push/key` e `POST /api/production/push`.
- **`flowsHtml(flows): string`** e **`flowEditorHtml(flow, problems): string`:**
  - o editor tem nome, fase, dias, marca e reordenar;
  - marca e fase de etapa com marca ficam travadas num fluxo salvo, com o texto "Para mudar isto, duplique o fluxo";
  - os botões Novo a partir de modelo, Duplicar, Arquivar e "Refazer índice" (este chama `POST /api/production/rebuild`).

- [ ] **Passo 1: escreva os testes que falham**
  - `'Minhas demandas agrupa por prazo e escapa o título'` (Foco da revisão, item 4)
  - `'Contadores mostram os números da resposta'`
  - `'Editor trava marca e fase das etapas com marca num fluxo salvo'`
  - `'Menu da agência tem Minhas demandas em Início e Fluxos de produção em Clientes'`
- [ ] **Passo 2:** rode o teste. Esperado: FALHA.
- [ ] **Passo 3:** implemente.
- [ ] **Passo 4:** rode o teste e depois `npm test`. Esperado: PASSA.
- [ ] **Passo 5: verificação no navegador**, na Agência Demo local:
  - edite um fluxo (renomeie e mude os dias) e veja a demanda acompanhar;
  - abra Minhas demandas como dono e como um Account User com a caixa marcada;
  - ligue os avisos;
  - confira o celular (375 px).

  Tire um print.
- [ ] **Passo 6:** faça o commit (`feat: Minhas demandas e Fluxos de produção na agência`).

---

### Tarefa 15: Documentação do doc.graao.com

**Arquivos:**
- Criar (cada um segue `docs-site/src/content/docs/_modelo.mdx`, com para que serve, requisitos, vídeo, passo a passo com um print por passo, automações ligadas, perguntas frequentes e veja também):
  - `docs-site/src/content/docs/marketing/producao.mdx`: demandas, quadro, equipe padrão, Planejar o mês, ligação com o post, aprovação e a subconta "Interno";
  - `docs-site/src/content/docs/agencia/fluxos-de-producao.mdx`: modelos, fases, marcas, o que pode mudar num fluxo em uso e Refazer índice;
  - `docs-site/src/content/docs/agencia/minhas-demandas.mdx`: abas, contadores, avisos no celular e a caixa "Acessa a Produção".
- Modificar:
  - `docs-site/src/content/docs/comece-aqui/novidades.mdx`: no topo, `### 2026-12-XX · Produção: demandas, fluxos e Minhas demandas`, uma frase e o link de `marketing/producao`, com a data do PR;
  - `docs-site/cobertura.json`: os três artigos.

- [ ] **Passo 1:** escreva os três artigos e a linha de Novidades. Responda nas perguntas frequentes:
  - "O cliente vê o quadro?" (não; aprova pelo link);
  - "Por que não consigo tirar a etapa de aprovação?" (duplique o fluxo);
  - "Por que a demanda sumiu da minha lista?" (a vez passou, ou você perdeu acesso).
- [ ] **Passo 2:** tire os prints na Agência Demo local, um por passo. Depois rode `npm run docs:midia -- enviar <pasta> marketing producao` (e o equivalente para os outros dois artigos) e `npm run docs:midia -- verificar`. Esperado: tudo verificado.
- [ ] **Passo 3:** rode `npm run docs:secoes` e marque os três artigos em `docs-site/cobertura.json`.
- [ ] **Passo 4:** rode `npm run docs:test` e `npm run docs:build`. Esperado: os dois passam.
- [ ] **Passo 5:** faça o commit (`docs: Produção, Fluxos de produção e Minhas demandas`).

---

### Tarefa 16: Verificação final

- [ ] **Passo 1:** rode `npm test`. Esperado: tudo passa.
- [ ] **Passo 2: percorra a spec seção 13, item por item.** Aponte o teste que cobre cada critério e corrija qualquer buraco.
- [ ] **Passo 3: faça o fluxo completo no navegador**, na Agência Demo local:
  1. o Planejar o mês cria 4 posts;
  2. a primeira demanda percorre o fluxo até "Aprovação do cliente";
  3. o cliente rejeita pelo link de aprovação, e a demanda volta com o comentário;
  4. a demanda vai de novo para a aprovação e o cliente aprova;
  5. o post publica numa conta de teste (ou `settle` simulado no ambiente local), e a demanda fecha;
  6. Minhas demandas acompanha cada passo, e o aviso chega.
- [ ] **Passo 4:** confira que nada em `ui/`, `routes/` ou `*-model.mjs` ficou sem artigo. Assim o workflow "Documentação" do CI passa.
- [ ] **Passo 5:** faça o commit do que a verificação corrigir.
