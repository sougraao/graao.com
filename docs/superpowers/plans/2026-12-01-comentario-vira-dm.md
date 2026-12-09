# Comentário que vira DM e agente de IA como nó: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o "comente QUERO e receba o link na DM" funcionar de ponta a ponta no Instagram e no Messenger, com uma resposta só por mensagem, e transformar o agente de IA num nó da automação, sem gatilhos próprios.

**Architecture:** Tudo dentro do motor de automações que já existe (`workflow-engine.mjs`), do catálogo do editor (`ui/workflow-data.js`, `ui/workflow-builder.js`) e do webhook e envio da Meta (`meta-messaging.mjs`, `routes/meta.mjs`, `server.mjs`). A comparação de palavras-chave vira um módulo puro novo (`keyword-match.mjs`) e a migração dos agentes, outro (`agent-migration.mjs`). Quatro fases, uma por PR, cada uma entregue e testável sozinha.

**Tech Stack:** Node 24 (ESM), `node:test`, front-end sem framework (ui/ espelhado em public/), Graph API da Meta v23.0.

**Spec:** `docs/superpowers/specs/2026-12-01-comentario-vira-dm-design.md`

## Global Constraints

- Textos de interface e da central em português do Brasil, "o graao" no masculino.
- Repositório público: commits, PRs e artigos falam do produto; nada de relatórios internos nem de como outras ferramentas foram estudadas.
- Compatibilidade: gatilho salvo antes da mudança mantém o comportamento (palavra por "contém", comentários e respostas a comentários, todos os fluxos sem palavra disparando). A conversão de configurações antigas acontece em `upgradeWorkflow`, antes de `cleanConfig`, porque `cleanConfig` põe a primeira opção de um select quando o valor falta.
- Meta: resposta privada é `POST /{page-id}/messages` com `recipient: { comment_id }`, uma por comentário, até 7 dias depois dele; depois dela, mensagens novas só depois que a pessoa responder.
- Depois de mexer em `ui/`, rode `node scripts/sync-public.mjs` e confira com `node scripts/sync-public.mjs --check`.
- Toda fase muda o que o usuário vê: o PR leva artigo em `docs-site/src/content/docs/<grupo>/<artigo>.mdx` (modelo `_modelo.mdx`), linha no topo de `comece-aqui/novidades.mdx` (`### AAAA-MM-DD · Título`), `npm run docs:catalogo`, `npm run docs:secoes`, marca em `docs-site/cobertura.json`, prints só da Agência Demo local enviados com `npm run docs:midia -- enviar <pasta> <grupo> <artigo>` e `npm run docs:midia -- verificar`.
- Testes: `npm test` (todos) ou `node --test --test-isolation=none test/<arquivo>.test.mjs`. Um teste nunca é apagado ou afrouxado para ficar verde; testes que descrevem um comportamento que a spec muda são reescritos para o comportamento novo, na mesma tarefa.
- Cada fase começa numa branch nova a partir da branch da fase anterior (ou da `main`, se o PR anterior já foi mesclado). A fase 1 usa a branch `feat/instagram-comentario-dm` desta worktree.

## Review Focus

1. Fluxo antigo aberto e salvo de novo no editor, sem mexer no gatilho: continua comparando por "contém" e aceitando respostas a comentários. Teste na Tarefa 2.3 e na Tarefa 4.1.
2. Palavra com maiúscula, acento e pontuação ("Preço!!" com "é igual a" `preco`): casa. Teste na Tarefa 2.1.
3. Duas automações empatadas na força e criadas no mesmo instante: o vencedor é sempre o mesmo (desempate pelo id). Teste na Tarefa 2.3.
4. Contato com o agente assumindo a conversa manda uma DM que outra automação de palavra-chave pega: o agente não responde àquela mensagem e continua esperando. Teste na Tarefa 3.5.
5. A subconta carrega o estado duas vezes depois da mudança: a migração cria a automação do agente uma vez só. Teste na Tarefa 3.3.

## Ajuste de 2026-12-02: em cima da PR #57

Depois do plano escrito, apareceu a PR #57 (branch `feat/gatilho-comentario`, de outra sessão), e o usuário escolheu construir em cima dela. A branch desta worktree parte de `origin/feat/gatilho-comentario`. O que a #57 já entrega vale como está:

- Resposta privada: `sendMetaMessage({ commentId })`; a primeira DM de cada execução que começou num comentário (marca `run.privateReplied`) vai com `commentId` e `accountId` no item da fila, sem botões; o servidor tenta a resposta privada pela conta do comentário e, se a Meta recusa, segue pela conversa normal. Isso cobre as Tarefas 1.1, 1.2 e 1.3, que saem do plano. O controle por comentário entre fluxos (`privateReplyTo`) e o limite de 7 dias ficam com a Meta (a recusa cai na conversa normal).
- Gatilho de comentário: `keyword` (texto, palavras separadas por vírgula), `exclude` (idem), `post` (ref `socialPosts`, os posts que o Social Planner publicou) e `replies` (`''` comentários e respostas, `'root'` só os principais), em `commentMatches`. Cobre a Tarefa 4.1. Fluxos antigos ficam com `replies: ''`, que mantém o comportamento.
- Resposta pública: `variants` (uma por linha), sorteio com `Math.random`. Cobre a parte de versões da Tarefa 4.4.
- Artigo `automacoes/comentario-vira-direct.mdx` (é este o artigo que as fases seguintes atualizam, no lugar de `comentario-vira-dm.mdx`).

Mudanças no plano:

- A Tarefa 1.4 (comentário não acorda o agente) vai para a Fase 2, que vira o PR "palavras-chave, uma só automação e o agente quieto". A Tarefa 1.5 sai: as descrições e o artigo já estão na #57.
- Fase 2: os gatilhos de DM e de comentário mantêm os nomes de campo da #57: `keyword` e `exclude` (texto; aceita vírgula ou quebra de linha) e ganham `match`. Não há campo `keywords`.
- Fase 4: saem as Tarefas 4.1, 4.2 e 4.3 (a escolha de post é a da #57, pelos posts do Social Planner). Fica só a curtida da Tarefa 4.4, sem `random` injetável.
- Nenhum push nem PR durante a execução: cada fase termina com commits locais numa branch própria, empilhadas (`feat/instagram-comentario-dm` → `feat/agente-no-fluxo` → `feat/curtir-comentario`). Abrir os PRs fica para o usuário autorizar no fim.

---

## Fase 1 (PR 1) · Resposta privada e comentário sem agente de IA

### Task 1.1: Envio da resposta privada

**Files:**
- Modify: `meta-messaging.mjs` (`sendMetaMessage`, hoje nas linhas 114-130)
- Test: `test/meta-messaging.test.mjs`

**Interfaces:**
- Produces: `sendMetaMessage({ token, pageId, recipientId = '', commentId = '', text, buttons = [] }, request) -> { sent: boolean, id?: string, reason?: string, detail?: string }`. Com `commentId`, o corpo é `{ recipient: { comment_id: commentId }, message: { text } }`, sem `messaging_type` e sem `quick_replies`; `recipientId` é dispensado. Sem `commentId`, nada muda.

- [ ] **Step 1: Write the failing test**

```js
test('A private reply goes to the comment, as text only', async () => {
  const calls = [];
  const request = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ message_id: 'm_1' }) }; };
  const sent = await sendMetaMessage({ token: 't', pageId: '123456', commentId: '17900000000000003', text: 'Oi! O link: https://x.test', buttons: [{ content_type: 'text', title: 'Quero', payload: 'Quero' }] }, request);
  assert.deepEqual(sent, { sent: true, id: 'm_1' });
  assert.match(calls[0].url, /\/123456\/messages\?/);
  assert.deepEqual(calls[0].body, { recipient: { comment_id: '17900000000000003' }, message: { text: 'Oi! O link: https://x.test' } });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test --test-isolation=none test/meta-messaging.test.mjs`
Expected: FAIL, the body still has `recipient.id` and `quick_replies`.

- [ ] **Step 3: Implement the `commentId` branch in `sendMetaMessage`**

- [ ] **Step 4: Run it and see it pass**

Run: `node --test --test-isolation=none test/meta-messaging.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add meta-messaging.mjs test/meta-messaging.test.mjs
git commit -m "feat(meta): envia resposta privada a um comentário"
```

### Task 1.2: O motor manda a primeira DM como resposta privada

**Files:**
- Modify: `workflow-engine.mjs` (ações `send_instagram_dm` e `send_messenger`, hoje nas linhas 653-666)
- Test: `test/workflows.test.mjs`

**Interfaces:**
- Consumes: `run.context` do gatilho de comentário (`kind`, `network`, `accountId`, `commentId`), que `model.mjs` já passa.
- Produces: função interna `privateReplyTarget(s, run, network) -> { accountId: string, commentId: string } | null`. Mensagem registrada com `privateReplyTo: commentId`. Item da fila `{ kind: 'meta-message', ..., privateReply: { accountId, commentId } }`. Texto do registro: `registrada e na fila de envio (resposta privada ao comentário)`.

`privateReplyTarget` devolve o alvo quando: `run.context.kind === 'comment'`, `run.context.network === network`, `accountId` casa com `/^\d{3,64}$/`, `commentId` casa com `/^\d{3,64}(?:_\d{3,64})?$/`, nenhuma linha de `s.messages` tem `privateReplyTo === commentId` e `Date.parse(now()) - Date.parse(run.created) < 7 * 864e5`. Com alvo, o envio não exige `contact.metaIds` e os botões não vão (a resposta privada é só texto). Sem alvo, o caminho de hoje.

- [ ] **Step 1: Rewrite the existing test and add the new ones**

No teste `Social engagement automation: comment trigger with keyword executes Instagram DM and comment reply`, troque a asserção da DM por:

```js
const dm = s.messages.find(m => m.channel === 'Instagram' && m.body.includes('https://graao.app/oferta'));
assert.equal(dm.privateReplyTo, '17900000000000003');
assert.ok(s.workflowOutbox.some(item => item.kind === 'meta-message' && item.messageId === dm.id
  && item.privateReply?.commentId === '17900000000000003' && item.privateReply?.accountId === '17841400000000002'), 'the first DM answers the comment in private');
```

Testes novos, no mesmo arquivo, com o mesmo `social-interaction-trigger` do teste acima:

```js
test('Only the first DM of a run started by a comment is the private reply', () => {
  // fluxo: gatilho de comentário → send_instagram_dm "Primeira" → send_instagram_dm "Segunda"
  // espera: o item da fila de "Primeira" tem privateReply; o de "Segunda" não tem e usa recipients do contato
});
test('A comment that already got a private reply goes the normal way in another flow', () => {
  // dois fluxos ativos com gatilho de comentário e uma DM cada; o mesmo comentário inscreve os dois
  // espera: exatamente um item 'meta-message' com privateReply para esse commentId
});
test('A run started by a direct message never uses the private reply', () => {
  // gatilho social_dm_received, kind 'dm', mesma conta; espera: item sem privateReply
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test --test-isolation=none test/workflows.test.mjs`
Expected: FAIL nos quatro testes, sem `privateReplyTo` nem `privateReply`.

- [ ] **Step 3: Implement `privateReplyTarget` and use it in the two actions**

- [ ] **Step 4: Run them and see them pass**

Run: `node --test --test-isolation=none test/workflows.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add workflow-engine.mjs test/workflows.test.mjs
git commit -m "feat(automacoes): primeira DM de um fluxo de comentário vai como resposta privada"
```

### Task 1.3: O servidor entrega a resposta privada

**Files:**
- Modify: `server.mjs` (`deliverMetaMessage`, hoje nas linhas 2465-2476)
- Test: `test/meta-messaging.test.mjs` (teste novo no mesmo molde de `The webhook routes a page message to its sub-account…`, linha 108: `makeServer({ …, metaFetch })` com um `metaFetch` falso que guarda as chamadas a `/messages?`)

**Interfaces:**
- Consumes: item `privateReply` da Tarefa 1.2; `sendMetaMessage({ commentId })` da Tarefa 1.1.
- Produces: `deliverMetaMessage(workspace, state, { network, recipients, body, buttons, privateReply })`. Com `privateReply`, usa `metaSender(workspace, state, \`${network}:${privateReply.accountId}\`)`; sem conta, `{ sent: false, reason: 'not_connected' }`.

- [ ] **Step 1: Write the failing test** `The server sends a private reply with the token of the account that got the comment`: a chamada à Graph vai para `/{pageId da conta}/messages` com `recipient.comment_id` igual ao comentário, e o registro da execução diz `Direct: enviada` (o texto que o servidor já usa para envio feito).
- [ ] **Step 2: Run it and see it fail.** Run: `node --test --test-isolation=none test/meta-messaging.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement the `privateReply` branch.**
- [ ] **Step 4: Run it and see it pass.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(meta): servidor entrega a resposta privada pela conta do comentário`.

### Task 1.4: Comentário não acorda o agente de IA

**Files:**
- Modify: `model.mjs` (`social-interaction-trigger`, hoje na linha 645: `run(s, 'Customer replied', …)`)
- Modify: `workflow-engine.mjs` (`botInbound`, hoje na linha 1652)
- Test: `test/workflow-conversation-ai.test.mjs`

**Interfaces:**
- Produces: o evento `customer_replied` de um comentário leva `kind: 'comment'`; o de uma DM, `kind: 'dm'`. `botInbound` sai logo quando `ctx.kind === 'comment'`. `{{trigger.kind}}` fica disponível nos fluxos de "Cliente respondeu".

- [ ] **Step 1: Write the failing test** `A comment does not wake the agent that answers by itself; a direct message does`: monte o agente `ag3` como o teste `A published agent with "Cliente respondeu" answers on its own…` (linha 129), mande um `social-interaction-trigger` com `kind: 'comment'` e confira que `s.workflowOutbox` não tem item `bot: true`; depois um com `kind: 'dm'` do mesmo contato e confira que tem.
- [ ] **Step 2: Run it and see it fail.** Run: `node --test --test-isolation=none test/workflow-conversation-ai.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** o `kind` no evento e a saída em `botInbound`.
- [ ] **Step 4: Run it and see it pass.** Expected: PASS.
- [ ] **Step 5: Commit** `fix(ia): comentário não aciona o agente que responde sozinho`.

### Task 1.5: Editor, central de ajuda e PR 1

**Files:**
- Modify: `ui/workflow-data.js` (descrições de `send_instagram_dm` e `send_messenger`, linhas 423 e 427), depois `public/` pelo script
- Create: `docs-site/src/content/docs/automacoes/comentario-vira-dm.mdx`
- Modify: `docs-site/src/content/docs/comece-aqui/novidades.mdx`, `docs-site/cobertura.json`
- Add: `docs/superpowers/specs/2026-12-01-comentario-vira-dm-design.md` e este plano

Descrição nova de `send_instagram_dm` (Messenger igual, trocando "Direct" por "Messenger" e "conta profissional do Instagram" por "página do Facebook"):

> Manda uma mensagem privada pela conta profissional do Instagram conectada no Social Planner. Se o fluxo começou por um comentário, a primeira mensagem vai como resposta privada a esse comentário: uma por comentário, até 7 dias depois dele, só texto. As seguintes chegam depois que a pessoa responder. Para quem escreveu no Direct, a Meta aceita a resposta até 24 horas depois da última mensagem do contato. Os botões viram respostas rápidas.

O artigo segue `_modelo.mdx`: para que serve; requisitos (conta conectada no Social Planner, Meta com mensagens e comentários); passo a passo (gatilho "Comentário em post social" com a palavra, "Responder comentário público", "Enviar Direct no Instagram" com o link); as regras da Meta (uma resposta privada, 7 dias, depois só quando a pessoa responder); perguntas frequentes ("A pessoa não recebeu a segunda mensagem", "Funciona no Messenger?"); veja também (`automacoes/gatilhos`, `automacoes/acoes`).

- [ ] **Step 1:** Atualize as descrições e rode `node scripts/sync-public.mjs`.
- [ ] **Step 2:** Escreva o artigo, os prints da Agência Demo local, a linha em Novidades e a marca em `cobertura.json`; rode `npm run docs:catalogo` e `npm run docs:secoes`.
- [ ] **Step 3:** Run: `npm test` e `npm run docs:test` e `node scripts/sync-public.mjs --check`. Expected: tudo passa, nada fora de sincronia.
- [ ] **Step 4: Commit** `docs(central): comentário que vira DM no Instagram e no Messenger` (inclui spec e plano).
- [ ] **Step 5:** Abra o PR para a `main` com o resumo da fase e o roteiro do teste ao vivo (abaixo, "Teste ao vivo").

---

## Fase 2 (PR 2) · Palavras-chave, uma só automação por mensagem e Resposta padrão

### Task 2.1: Comparação de palavras-chave

**Files:**
- Create: `keyword-match.mjs`
- Test: `test/keyword-match.test.mjs`

**Interfaces:**
- Produces:
  - `keywordRule(config) -> { keywords: string[], match: 'equals'|'word'|'starts'|'contains', exclude: string[] }`. `keywords` vem de `config.keyword` e `exclude` de `config.exclude`: texto com palavras separadas por vírgula ou quebra de linha, sem vazias, até 20 cada. Sem `match` válido, `'contains'`.
  - `keywordMatch(config, text) -> { matched: boolean, strength: 0|1|2|3|4, keyword: string }`. `strength`: 0 sem palavras (qualquer mensagem casa), 1 `contains`, 2 `starts`, 3 `word`, 4 `equals`. Se qualquer palavra de `exclude` aparece (por "contém"), `matched: false`.
  - `normalizeText(text) -> string`: minúsculas, sem acentos (NFD sem `\p{M}`), espaços colapsados, sem espaços nas pontas.

Regras: `equals` compara o texto inteiro depois de tirar pontuação das pontas (`.,;:!?¡¿` e aspas). `word` exige limite de palavra dos dois lados: o caractere vizinho não é `\p{L}` nem `\p{N}`, ou é a ponta do texto (vale para frase e para emoji). `starts` é `word` ancorado no começo do texto. `contains` é `includes` no texto normalizado.

- [ ] **Step 1: Write the failing tests**

```js
const m = (config, text) => keywordMatch(config, text);
test('Whole word does not match inside another word', () => {
  assert.equal(m({ keyword: 'oi', match: 'word' }, 'Boi bravo').matched, false);
  assert.equal(m({ keyword: 'oi', match: 'word' }, 'Oi, tudo bem?').matched, true);
  assert.equal(m({ keyword: 'quero saber', match: 'word' }, 'Eu QUERO SABER mais').matched, true);
});
test('Accents, case and punctuation do not matter', () => {
  assert.equal(m({ keyword: 'preco', match: 'equals' }, ' Preço!! ').matched, true);
  assert.equal(m({ keyword: 'Preço', match: 'word' }, 'qual o preco?').matched, true);
});
test('Starts with, contains, any message and exclusions', () => {
  assert.equal(m({ keyword: 'quero', match: 'starts' }, 'quero o link').matched, true);
  assert.equal(m({ keyword: 'quero', match: 'starts' }, 'eu quero').matched, false);
  assert.equal(m({ keyword: 'oi', match: 'contains' }, 'boi').matched, true);
  assert.deepEqual(m({ keyword: '' }, 'qualquer coisa'), { matched: true, strength: 0, keyword: '' });
  assert.equal(m({ keyword: 'link', match: 'word', exclude: 'não quero' }, 'não quero o link').matched, false);
});
test('A list matches on any word, with the strength of its operator', () => {
  assert.deepEqual(m({ keyword: 'QUERO\nLINK, PREÇO', match: 'word' }, 'manda o link'), { matched: true, strength: 3, keyword: 'link' });
  assert.equal(m({ keyword: '👍', match: 'equals' }, '👍').strength, 4);
});
test('A keyword without a match operator keeps matching by contains', () => {
  assert.deepEqual(keywordRule({ keyword: 'QUERO, link' }), { keywords: ['QUERO', 'link'], match: 'contains', exclude: [] });
  assert.equal(m({ keyword: 'oi' }, 'boi').matched, true);
});
```

- [ ] **Step 2: Run them and see them fail.** Run: `node --test --test-isolation=none test/keyword-match.test.mjs`. Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implement `keyword-match.mjs`.**
- [ ] **Step 4: Run them and see them pass.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(automacoes): comparação de palavras-chave com lista, forma e exclusões`.

### Task 2.2: Os gatilhos de DM e de comentário usam a comparação nova

**Files:**
- Modify: `workflow-engine.mjs` (`matchTrigger`, casos `social_comment_received` e `social_dm_received`, hoje nas linhas 375-376)
- Modify: `ui/workflow-data.js` (campos dos dois gatilhos, linhas 228-235; `upgradeWorkflow`, linha 798)
- Test: `test/workflows.test.mjs`

**Interfaces:**
- Consumes: `keywordMatch`, `keywordRule` (Tarefa 2.1).
- Produces: nos dois gatilhos, `keyword` (text "Palavras-chave (separe por vírgula; vale qualquer uma)"), `match` (select logo depois de `keyword`, nesta ordem: `word` "Palavra inteira", `equals` "É igual a", `starts` "Começa com", `contains` "Contém em qualquer parte") e `exclude` (text "Ignorar mensagens com (separe por vírgula)" na DM; o do comentário fica como a #57 fez). O gatilho de DM ganha descrição; a do comentário troca "cada palavra vale em qualquer parte do comentário" pela forma de comparar. As duas terminam com "Se outra automação de palavra-chave também casar, só a de regra mais específica responde.". `commentMatches` passa a usar `keywordMatch` para palavras e exclusões e mantém `post` e `replies`. `upgradeWorkflow` passa a ajustar também fluxos no formato novo: gatilho `social_dm_received` ou `social_comment_received` sem `match` ganha `match: 'contains'`.

- [ ] **Step 1: Write the failing tests**
  - `The DM trigger matches a whole word and ignores the same letters inside another word`: gatilho `{ keyword: 'oi', match: 'word' }`; DM "boi" não inscreve, DM "Oi!" inscreve.
  - `An old trigger opened and saved again keeps matching by contains`: salve com `save(s, 'workflows', …)` um fluxo com `{ type: 'social_dm_received', config: { network: 'instagram', keyword: 'oi' } }`; confira que o config salvo tem `match: 'contains'` e que a DM "boi" inscreve. O mesmo para `social_comment_received`.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** os casos em `matchTrigger`, os campos e o ajuste em `upgradeWorkflow`.
- [ ] **Step 4: Run them and see them pass.** Run: `node --test --test-isolation=none test/workflows.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(automacoes): gatilhos de DM e comentário com lista de palavras e forma de comparar`.

### Task 2.3: Uma só automação de palavra-chave responde, e a Resposta padrão

**Files:**
- Modify: `workflow-engine.mjs` (`emit`, hoje na linha 1780; `matchTrigger`; `botInbound`)
- Modify: `model.mjs` (`run`, linha 341, passa a devolver o resultado de `engine.emit`; `social-interaction-trigger`, linhas 645-648)
- Modify: `ui/workflow-data.js` (gatilho novo)
- Test: `test/workflows.test.mjs`, `test/workflow-conversation-ai.test.mjs`

**Interfaces:**
- Consumes: `keywordMatch` (Tarefa 2.1).
- Produces:
  - `emit(s, type, ctx) -> { handled: boolean, workflowIds: string[] }` (os outros tipos devolvem `{ handled: false, workflowIds: [os inscritos] }`). `run()` em `model.mjs` devolve isso.
  - Constante `KEYWORD_EVENTS = ['social_dm_received', 'social_comment_received']`.
  - Gatilho `social_default_reply`: label "Resposta padrão no Direct e no Messenger", icon `send`, description "Quando chega uma DM no Instagram ou no Messenger e nenhuma automação de palavra-chave pegou. Use para responder com um agente de IA ou avisar a equipe.", campo `network` igual ao do gatilho de DM. Casa por rede.
  - `customer_replied` de DM leva `handledBy: workflowIds.join(',')` quando `handled`. (A spec fala em `handled: 'sim'`; os ids são necessários para a exceção "a não ser que a automação que pegou a DM seja a dona do bot".)

Regra no `emit` para `KEYWORD_EVENTS`:
1. Para cada fluxo ativo, o primeiro gatilho que casa e sua força (`keywordMatch`).
2. Os que casaram com força 0 (sem palavras) são todos inscritos, como hoje.
3. Dos que casaram com força maior que 0, só um é inscrito: maior força; empate pelo `created` mais antigo; depois pelo `id` em ordem alfabética. `handled = true` mesmo que `enroll` recuse (contato já no fluxo ou sem reentrada).
4. Em `social_dm_received` sem nenhum de força maior que 0: `emit(s, 'social_default_reply', ctx)`; `handled = true` se ele inscreveu algum fluxo.

Em `model.mjs`, a ordem passa a ser: evento social (`social_dm_received` ou `social_comment_received`) primeiro, depois `Customer replied` com `kind` e `handledBy`. `botInbound` sai quando `ctx.handledBy` existe e não contém `contact.aiBot.workflowId`.

- [ ] **Step 1: Write the failing tests**
  - `Only the most specific keyword automation answers a DM`: fluxo A `{ keywords: 'quero', match: 'contains' }`, fluxo B `{ keywords: 'quero', match: 'word' }`; DM "quero"; só B tem execução.
  - `Ties go to the oldest automation, then to the id`: dois fluxos com `match: 'word'`; ajuste `created` igual nos dois e confira que vence o de menor `id`; ajuste `created` diferente e confira que vence o mais antigo.
  - `Automations without keywords keep running next to the winner`: fluxo sem palavras + fluxo com palavra; DM com a palavra; os dois rodam.
  - `The default reply runs only when no keyword automation matched`: fluxo de palavra "quero" + fluxo `social_default_reply`; DM "oi" inscreve só a Resposta padrão; DM "quero" só o de palavra.
  - `The same rule holds for comments`: dois fluxos de comentário casando, só o mais específico roda.
  - Em `test/workflow-conversation-ai.test.mjs`: `A bot switched on by another automation stays quiet when a keyword automation takes the DM`: contato com `aiBot` ligado por um fluxo X; DM que casa com o fluxo Y de palavra; nenhum item `bot: true` na fila. A mesma DM sem fluxo de palavra gera o item.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** a regra no `emit`, o gatilho, a ordem em `model.mjs` e a saída em `botInbound`.
- [ ] **Step 4: Run them and see them pass.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(automacoes): uma só automação de palavra-chave responde e Resposta padrão`.

### Task 2.4: Central de ajuda e PR 2

- [ ] **Step 1:** `node scripts/sync-public.mjs`.
- [ ] **Step 2:** Atualize `automacoes/gatilhos.mdx` (os dois gatilhos com palavras, a forma de comparar, as exclusões, a regra da mais específica e a Resposta padrão) e a seção de palavras-chave do artigo `automacoes/comentario-vira-direct.mdx` (da #57), mais a pergunta frequente "O agente de IA respondeu um comentário?"; prints da Agência Demo local; linha em Novidades; `npm run docs:catalogo`; `npm run docs:secoes`.
- [ ] **Step 3:** Run: `npm test`, `npm run docs:test`, `node scripts/sync-public.mjs --check`. Expected: tudo passa.
- [ ] **Step 4: Commit** `docs(central): palavras-chave e Resposta padrão`.
- [ ] **Step 5:** Abra o PR 2.

---

## Fase 3 (PR 3) · Agente de IA como nó da automação

### Task 3.1: Estúdio de agentes sem gatilhos

**Files:**
- Modify: `ui/agents.js` (chips, botão "Adicionar gatilho", diálogo `[data-trigger-picker]` e o código das linhas 778-935 que cuida deles; o "Executa quando" da linha 167; os chips de modelo das linhas 116-121)
- Modify: `ui/agents-data.js` (sai `needsRepublish`, `triggerTypes`, `triggerGroups`, `triggerLabel`, `triggerType`, `scheduleOptions` quando ninguém mais usar; entra `agentUsage`)
- Modify: `agent-model.mjs` (sai `validTriggers`; o rascunho não guarda mais `triggers`)
- Modify: `agent-ai.mjs` (sai `triggers` do esquema e do texto que cria agentes)
- Test: `test/workflow-conversation-ai.test.mjs` (linhas 168-185, sobre `needsRepublish`; linha 284, que espera `triggers` no agente criado pela IA e passa a esperar que ele não tenha `triggers`), teste novo de `agentUsage`

**Interfaces:**
- Produces: `agentUsage(state, agentId) -> Array<{ id: string, name: string, active: boolean }>`: fluxos com alguma etapa (em qualquer ramo, via `eachStep`) cujo `config.agentId === agentId`, em ordem de nome. O Estúdio mostra, no lugar dos gatilhos: "Para o agente agir, use o nó Agente de IA numa automação." e a lista de `agentUsage` com link para cada fluxo (ou "Nenhuma automação usa este agente ainda.").

- [ ] **Step 1: Write the failing test** `agentUsage lists the automations that use the agent, in any branch`: um fluxo com `conversation_ai` no ramo `yes` de um `if_else` e outro com `ai_agent` na raiz, de agentes diferentes; `agentUsage(s, 'ag1')` devolve só o primeiro. Reescreva os testes de `needsRepublish` para conferir que publicar guarda a chave de quem publicou (`published.keyed`, `published.aiKey`), sem `needsRepublish`.
- [ ] **Step 2: Run it and see it fail.** Expected: FAIL.
- [ ] **Step 3: Implement** `agentUsage`, a remoção dos gatilhos nos quatro arquivos e a seção nova no Estúdio.
- [ ] **Step 4: Run it and see it pass.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(agentes): estúdio sem gatilhos e lista das automações que usam o agente`.

### Task 3.2: O agente não responde mais sozinho

**Files:**
- Modify: `workflow-engine.mjs` (`answersAlone` e `agentBot`, hoje nas linhas 1632-1646)
- Test: `test/workflow-conversation-ai.test.mjs` (o teste da linha 129)

**Interfaces:**
- Produces: `agentBot` só atualiza o canal de um bot com `origin === 'agent'` que já existe; não cria bot nem apaga os existentes. `answersAlone` sai.

- [ ] **Step 1: Rewrite the test of line 129** como `A published agent no longer answers by itself; a contact that already had it keeps it until the conversation ends`: agente com o gatilho antigo `customer-replied` publicado, contato novo manda DM e não há item `bot: true`; contato com `aiBot: { origin: 'agent', status: 'on', agentId: 'ag3', … }` manda DM e há item.
- [ ] **Step 2: Run it and see it fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run it and see it pass.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(agentes): o agente só age chamado por uma automação`.

### Task 3.3: Migração dos agentes que respondiam sozinhos

**Files:**
- Create: `agent-migration.mjs`
- Modify: `model.mjs` (`hydrateWorkspace`, linha 92, chama a migração)
- Test: `test/agent-migration.test.mjs`

**Interfaces:**
- Consumes: `AGENT_OUTCOMES` e o nó `ai_agent_step` (Tarefa 3.4; esta tarefa só grava o formato, então pode vir antes).
- Produces: `migrateAgentTriggers(state, { uid, now }) -> number` (quantas automações criou). Marca `state.migrations = { ...state.migrations, agentNode: now() }` e não faz nada se a marca já existe. Para cada agente com `published.triggers` contendo `{ type: 'customer-replied' }`, empurra em `state.workflows`:

```js
{ id: uid(), created: now(), updated: now(), name: `Agente ${agent.name} responde sozinho`, active: true, folderId: '', allowReentry: true, fired: {},
  aiKey: agent.published.aiKey || null,
  triggers: [{ id: <id>, type: 'customer_replied', config: { channel: '', keyword: '' } }],
  steps: [{ id: <id>, type: 'if_else', config: { match: 'all', conditions: [
      { subject: 'trigger', key: 'channel', op: 'not_equals', value: 'Email' },
      { subject: 'trigger', key: 'kind', op: 'not_equals', value: 'comment' }] },
    yes: [{ id: <id>, type: 'ai_agent_step', config: { agentId: agent.id, takeover: 'conversation', mode: 'auto', channel: 'last', serviceId: '', goal: '', variable: 'resposta_agente', timeoutHours: '' },
      routes: AGENT_OUTCOMES.map(([id, label]) => ({ id, label, steps: [] })) }], no: [] }] }
```

Os ids de etapa seguem o formato de `workflowRecord` (`n` + 10 hex). O gatilho `customer_replied` mantém os campos de hoje (`channel`, `keyword`, linha 86 de `ui/workflow-data.js`) e não entra na comparação nova. `hydrateWorkspace` não recebe `uid` e `now`: use `randomUUID` e `new Date().toISOString()` ali, como o resto do arquivo. A seed não tem agente com `customer-replied`, então nela a migração só grava a marca (é o que a spec chama de "não roda na seed").

- [ ] **Step 1: Write the failing tests**
  - `An agent that answered by itself gets an active automation with the same effect`: estado com o agente `ag3` publicado com `customer-replied` e `aiKey`; depois de `hydrateWorkspace`, há um fluxo ativo com o nome "Agente Atendimento responde sozinho", `aiKey` igual ao do agente e o nó `ai_agent_step` com `takeover: 'conversation'` dentro do `yes`.
  - `The migration runs once` (Review Focus 5): `hydrateWorkspace` duas vezes, um fluxo só.
  - `A workspace with no such agent gets nothing`: agente só com `chat`, nenhum fluxo novo, mas a marca é gravada.
  - `A WhatsApp message reaches the agent, an e-mail or a comment does not`: com o fluxo migrado, um `customer_replied` de WhatsApp chega ao nó do agente (há item `ai` na fila), um de e-mail e um com `kind: 'comment'` não.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** `agent-migration.mjs` e a chamada em `hydrateWorkspace`.
- [ ] **Step 4: Run them and see them pass.** Expected: PASS (o último depende da Tarefa 3.5; marque-o `{ todo: 'Tarefa 3.5' }` até lá e tire o `todo` na 3.5).
- [ ] **Step 5: Commit** `feat(agentes): agente que respondia sozinho vira automação, uma vez`.

### Task 3.4: O nó "Agente de IA" no catálogo, no salvamento e no canvas

**Files:**
- Modify: `ui/workflow-data.js` (ação nova no grupo IA, `AGENT_OUTCOMES`, `eachStep`, resumo do nó em `stepSummary`)
- Modify: `workflow-engine.mjs` (`workflowRecord`, linhas 218-245; `compile`, linhas 275-294)
- Modify: `ui/workflow-builder.js` (`newStep`, `parentOf`, `layoutFlow`)
- Modify: `ui/automation.js` (menu de adicionar esconde ações com `replacedBy`; aviso no painel da etapa)
- Test: `test/workflows.test.mjs`

**Interfaces:**
- Produces:
  - `export const AGENT_OUTCOMES = [['goal', 'Objetivo cumprido'], ['handoff', 'Passou para a equipe'], ['end', 'Encerrou'], ['book', 'Agendou'], ['timeout', 'Sem resposta']]` em `ui/workflow-data.js`.
  - Ação `ai_agent_step`: label "Agente de IA", icon `spark`, `ai: true`, description "Um agente de IA publicado conversa com o contato, com a base de conhecimento dele. Responder uma vez: responde à última mensagem e o fluxo segue. Assumir a conversa: responde cada mensagem nova e o fluxo espera; quando a conversa termina, segue pelo caminho do resultado. Usa a OpenAI de quem salvou o fluxo.". Campos, nesta ordem: `agentId` (ref `agents`, obrigatório, "Agente (publicado)"); `takeover` (select `once` "Responder uma vez", `conversation` "Assumir a conversa"); `mode` (select `auto` "Responder sozinho", `suggest` "Sugerir à equipe (nota em Conversas)"); `channel` (as mesmas opções de `conversation_ai`); `serviceId` (ref `services`, "Marcar horários do serviço (opcional)"); `goal` (textarea "Objetivo desta etapa (opcional, aceita variáveis)", placeholder "Descobrir o orçamento e marcar uma conversa com a equipe."); `variable` (text, obrigatório, valor `resposta_agente`); `timeoutHours` (number, min 1, max 720, valor 24, "Encerrar se o cliente não responder em (horas)", `when: { takeover: 'conversation' }`).
  - Passo salvo: com `takeover === 'conversation'`, `routes = AGENT_OUTCOMES.map(([id, label]) => ({ id, label, steps }))`, ids fixos (não passam por `uniqueId`); com `once`, sem `routes`.
  - `compile`: `ai_agent_step` com `routes` ganha `node.routes = [{ id, label, first }]`.
  - `conversation_ai` e `conversation_ai_status` ganham `replacedBy: 'ai_agent_step'`: somem do menu de adicionar; o painel da etapa mostra "Este nó foi substituído por Agente de IA. Ele continua funcionando neste fluxo."
  - O canvas desenha as saídas como o Roteador (sem "Caso contrário"), só no modo `conversation`, e esconde "Agendou" quando `serviceId` está vazio. (A spec cita `ai_decision` como modelo, mas ele não tem ramos: guarda a escolha numa variável. O modelo certo é o Roteador.)

- [ ] **Step 1: Write the failing tests**
  - `The agent node saves one path per outcome when it takes over the conversation`: `save` de um fluxo com `ai_agent_step` em `conversation` com um passo dentro de `handoff`; o salvo tem 5 rotas com ids `goal, handoff, end, book, timeout` e o passo dentro de `handoff`; `eachStep` visita esse passo.
  - `In "once" mode the agent node has no paths`.
  - `Old agent nodes are hidden from the add menu but still in the catalog`: `allActions` tem `conversation_ai` com `replacedBy: 'ai_agent_step'`.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** catálogo, `workflowRecord`, `compile`, `eachStep` e o canvas. Procure todo lugar que percorre `routes` por tipo (`grep -n "'router' || step.type === 'split'" ui/*.js workflow-engine.mjs`) e inclua `ai_agent_step`.
- [ ] **Step 4: Run them and see them pass,** e abra o editor (Agência Demo local, `npm start`) para conferir o nó com as 5 saídas e com 4 sem serviço. Expected: PASS e o canvas sem sobreposição.
- [ ] **Step 5: Commit** `feat(automacoes): nó Agente de IA com as saídas de cada resultado`.

### Task 3.5: O nó no motor: responder uma vez e assumir a conversa

**Files:**
- Modify: `workflow-engine.mjs` (`botDecision`, linha 62; `botInput`, linha 1573; a etapa de IA e o resultado de IA, linhas 1556 e 1734; `botAnswer`; `botResult`, linha 1668; `botInbound`; `emit` para `user_replied`; `tick`, linha 1863; `conversation_ai_status` desligar, linha 600; remoção de fluxo, linhas 1325 e 1332)
- Test: `test/workflow-conversation-ai.test.mjs`

**Interfaces:**
- Consumes: `AGENT_OUTCOMES`, `node.routes` (Tarefa 3.4).
- Produces:
  - `botDecision` reconhece `[[OBJETIVO]]` como `action: 'goal'`. Prioridade: `handoff` > `book` > `goal` > `end` > `reply`.
  - `botInput(s, contact, { channel, serviceId, goal })`: com `goal`, a linha a mais nas regras: `- Objetivo desta etapa: ${goal} Quando ele estiver cumprido, escreva [[OBJETIVO]] junto da sua mensagem.`
  - `vars.bot_acao` ganha `objetivo`; `conversation_ai_event` ganha o evento `goal`.
  - Bot de um nó: `contact.aiBot = { …os campos de hoje, workflowId, runId, stepId, goal, timeoutHours }`.
  - `finishAgentStep(s, run, outcome, note)`: tira o bot do contato se `aiBot.runId === run.id`; grava `run.vars.agente_resultado = outcome`; `run.at = node.routes?.find(route => route.id === outcome)?.first ?? node.next`; `resume(s, run, \`Agente de IA: ${label}\`)`.

Comportamento:
- `once`: igual a `conversation_ai` (mesmo payload, mesmo `botAnswer`), com `goal` no `botInput`.
- `conversation`, ao chegar no nó: se a última mensagem do contato (fora de notas) é do cliente, chama a IA como `conversation_ai` e, na volta, responde; se não, não chama a IA. Depois, se a decisão foi `handoff`, `end`, `goal` ou `book` com horário marcado, `finishAgentStep` com esse resultado; senão liga o bot do nó, deixa a execução `Waiting` com `waitFor: { type: 'agent', step }` e `wakeAt = now + timeoutHours` (vazio se `timeoutHours` vazio).
- Cada mensagem nova do cliente com o bot do nó: `botInbound` responde como hoje e renova `wakeAt` da execução. Na volta (`botResult`), as mesmas decisões terminam com `finishAgentStep`.
- `user_replied` de alguém da equipe com bot de nó: `finishAgentStep(…, 'handoff')`.
- `tick` com `waitFor.type === 'agent'` vencido: `finishAgentStep(…, 'timeout')`.
- "Ligar ou desligar o bot de IA" desligando, ou "Remover do fluxo"/"Remover de todos os fluxos": a execução que esperava fica `Finished` com o registro "Agente desligado", sem seguir por nenhuma saída, e o bot sai do contato.
- Em teste de fluxo (`run.test`), o nó faz o que `conversation_ai` faz no teste hoje e segue pela saída única.

- [ ] **Step 1: Write the failing tests** (mesmo arquivo, com o agente `ag1` publicado do começo do arquivo e respostas da IA simuladas como nos testes de `conversation_ai`):
  - `Once: the agent answers the last message and the flow goes on`.
  - `Conversation: the flow waits and follows the goal path when the agent writes [[OBJETIVO]]`: nó com `goal`, primeira resposta sem marca (execução `Waiting`, `contact.aiBot.runId` igual), nova DM, resposta com `[[OBJETIVO]]`; a etapa de dentro de `goal` roda; o bot sai do contato.
  - `Conversation: [[TRANSFERIR]] follows the handoff path, and so does a reply from the team`.
  - `Conversation: [[ENCERRAR]] follows the end path; a booked time follows the book path`.
  - `Conversation: silence past the limit follows the timeout path, and every client message renews the limit`: use `execute(s, { type: 'workflow-tick', data: { at } })`.
  - `Switching the bot off ends the wait without following any path`.
  - Review Focus 4: `A keyword automation that takes the DM keeps the agent quiet and waiting`: contato com o agente do fluxo X assumindo; DM que casa com o fluxo Y de palavra; nenhum item `bot: true`; a execução de X continua `Waiting`.
  - Tire o `todo` do último teste da Tarefa 3.3.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(automacoes): agente de IA responde uma vez ou assume a conversa até o resultado`.

### Task 3.6: Central de ajuda e PR 3

- [ ] **Step 1:** `node scripts/sync-public.mjs`.
- [ ] **Step 2:** Artigo novo `ia/agente-na-automacao.mdx` (os dois modos, as saídas, o objetivo, o limite sem resposta, exemplos: "Resposta padrão → Agente de IA" e "comentário → DM → Agente de IA assume → se agendou, manda a confirmação"); atualize `ia/agent-studio.mdx` (sem gatilhos, "onde é usado") e `automacoes/acoes.mdx`; Novidades: "Agentes de IA agora agem dentro das automações. Quem tinha agente respondendo sozinho ganhou a automação 'Agente <nome> responde sozinho', já ativa."; prints da Agência Demo local; `npm run docs:catalogo`; `npm run docs:secoes`; `cobertura.json`.
- [ ] **Step 3:** Run: `npm test`, `npm run docs:test`, `node scripts/sync-public.mjs --check`. Expected: tudo passa.
- [ ] **Step 4: Commit** `docs(central): agente de IA como nó da automação`.
- [ ] **Step 5:** Abra o PR 3, com o aviso da migração no corpo.

---

## Fase 4 (PR 4) · Gatilho de comentário completo e resposta pública

### Task 4.1: Escopo de posts e só comentários principais

**Files:**
- Modify: `workflow-engine.mjs` (`matchTrigger`, caso `social_comment_received`; `cleanConfig` aceita o kind `posts`)
- Modify: `ui/workflow-data.js` (campos do gatilho; `upgradeWorkflow`)
- Test: `test/workflows.test.mjs`

**Interfaces:**
- Produces: campos `posts` (select `any` "Qualquer post", `chosen` "Posts escolhidos"), `postIds` (kind `posts`, `when: { posts: 'chosen' }`; texto com ids separados por vírgula, cada um casando com `/^\d{3,64}(?:_\d{3,64})?$/`, até 30; `cleanConfig` descarta o resto), `rootOnly` (select `yes` "Só comentários principais", `no` "Comentários e respostas"). `upgradeWorkflow`: gatilho `social_comment_received` sem `rootOnly` ganha `'no'`. Casa quando `(c.posts !== 'chosen' || ids.includes(ctx.mediaId)) && (c.rootOnly !== 'yes' || !ctx.parentId || ctx.parentId === ctx.mediaId)`.

- [ ] **Step 1: Write the failing tests**
  - `A comment trigger with chosen posts ignores other posts`.
  - `Only root comments: a reply to a comment does not enroll, on Instagram and on Facebook`: Instagram com `parentId` de outro comentário não inscreve; Facebook com `parentId === mediaId` (comentário principal) inscreve.
  - Review Focus 1: `An old comment trigger saved again still answers replies to comments`: fluxo salvo sem `rootOnly`; o salvo tem `rootOnly: 'no'` e uma resposta a comentário inscreve.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(automacoes): gatilho de comentário por post e só comentários principais`.

### Task 4.2: Lista dos posts recentes para escolher

**Files:**
- Modify: `meta-messaging.mjs` (função nova)
- Modify: `routes/social.mjs` (rota nova)
- Test: `test/meta-messaging.test.mjs` e o teste de rotas do Social Planner (`test/social-planner.test.mjs`, seguindo como ele chama as rotas)

**Interfaces:**
- Produces:
  - `recentMetaPosts({ token, network, accountId }, request) -> Promise<Array<{ id, accountId, network, caption, thumb, permalink, at }>>`. Instagram: `GET /{accountId}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=30` (`thumb` = `thumbnail_url` ou `media_url`). Facebook: `GET /{accountId}/posts?fields=id,message,full_picture,permalink_url,created_time&limit=30`. `caption` até 80 caracteres. Erro da Meta vira lista vazia.
  - `GET /api/social/meta-posts?network=instagram|facebook`: junta as contas conectadas daquela rede no Social Planner (com o token selado delas), ordena por `at` decrescente, devolve até 30 em `{ posts }`. Sem conta conectada: `{ posts: [], connected: false }`.

- [ ] **Step 1: Write the failing tests** `recentMetaPosts reads Instagram media and Facebook posts in one shape` (fetch falso nas duas redes) e `The posts route lists the posts of the connected accounts, newest first`.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(social): lista os posts recentes das contas da Meta`.

### Task 4.3: Escolher os posts no editor

**Files:**
- Modify: o lugar que desenha os campos da etapa e do gatilho (`ui/workflow-builder.js`, procure como o kind `ref` vira `<select>`) e `ui/automation.js` (diálogo)
- Test: verificação no navegador (Agência Demo local)

**Interfaces:**
- Consumes: `GET /api/social/meta-posts` (Tarefa 4.2), campo `postIds` (Tarefa 4.1).
- Produces: o kind `posts` mostra os escolhidos como miniaturas pequenas e o botão "Escolher posts", que abre um diálogo com as miniaturas e legendas dos posts recentes da rede do gatilho (ou das duas, com "Qualquer rede"), cada um com uma caixa de marcar. Confirmar grava os ids em `postIds`. Sem conta conectada: "Conecte o Instagram ou a página do Facebook no Social Planner para escolher posts." com link para o Social Planner. Escolhido que não está entre os recentes aparece como "Post mais antigo" com o id.

- [ ] **Step 1:** Implemente.
- [ ] **Step 2:** Run: `npm start` e, no navegador, o gatilho com "Posts escolhidos" na Agência Demo local. Expected: o diálogo abre, a escolha fica salva depois de recarregar, e a mensagem de sem conta aparece numa subconta sem Meta.
- [ ] **Step 3:** Run: `npm test`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(automacoes): escolher posts por miniatura no gatilho de comentário`.

### Task 4.4: Resposta pública com versões e curtida

**Files:**
- Modify: `workflow-engine.mjs` (`createEngine` recebe `random = Math.random`; `reply_social_comment`, linha 674)
- Modify: `ui/workflow-data.js` (campos de `reply_social_comment`, linha 485)
- Modify: `meta-messaging.mjs` (função nova), `server.mjs` (`deliverMetaCommentReply` e o texto do registro, linhas 2076-2081)
- Test: `test/workflows.test.mjs`, `test/meta-messaging.test.mjs`

**Interfaces:**
- Produces:
  - Campos novos: `variations` (textarea "Outras versões da resposta (uma por linha; o graao sorteia entre a resposta e estas)"), `like` (select `no` "Não curtir", `yes` "Curtir o comentário").
  - A resposta é sorteada entre `body` e as linhas de `variations` com `random`; o item da fila ganha `like: true` quando `like === 'yes'`.
  - `likeMetaComment({ token, network, accountId, commentId }, request) -> Promise<{ liked: boolean, reason?: string }>`: Facebook `POST /{commentId}/likes`; Instagram `POST /{accountId}/likes` com `{ comment_id: commentId }`.
  - Registro da execução: "Comentário do Instagram: respondido" e, com curtida recusada, "Comentário do Instagram: respondido · curtida não aceita pela Meta". A curtida nunca transforma a resposta em falha.

- [ ] **Step 1: Write the failing tests**
  - `The public reply is drawn among the versions`: `createEngine` com `random` fixo (0 e 0.99) escolhe a primeira e a última versão.
  - `likeMetaComment calls the right endpoint on each network`.
  - `A refused like does not fail the public reply`: servidor com `fetch` falso que aceita a resposta e recusa a curtida; o registro tem "· curtida não aceita pela Meta" e a mensagem não tem `failed`.
- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(automacoes): resposta pública com versões sorteadas e curtida`.

### Task 4.5: Central de ajuda e PR 4

- [ ] **Step 1:** `node scripts/sync-public.mjs`.
- [ ] **Step 2:** Atualize `automacoes/comentario-vira-dm.mdx` (escolher posts, só comentários principais, versões da resposta, curtida) e `automacoes/acoes.mdx`; prints da Agência Demo local; Novidades; `npm run docs:catalogo`; `npm run docs:secoes`.
- [ ] **Step 3:** Run: `npm test`, `npm run docs:test`, `node scripts/sync-public.mjs --check`. Expected: tudo passa.
- [ ] **Step 4: Commit** `docs(central): gatilho de comentário por post e resposta pública com versões`.
- [ ] **Step 5:** Abra o PR 4.

---

## Teste ao vivo (fora do CI, antes de anunciar)

Numa conta de Instagram de teste conectada no Social Planner de uma subconta de teste:

1. Fluxo: comentário com "QUERO" no post escolhido → resposta pública → DM com o link.
2. De outro perfil, comente "quero" no post. Confira: a resposta pública aparece, a DM chega no Direct, o registro da execução mostra "resposta privada ao comentário".
3. Responda a DM. Confira que a resposta cai no mesmo contato do graao. Se cair em outro contato, registre os dois ids (comentário e Direct) para a correção prevista no risco "O mesmo contato?" da spec.
4. Comente de novo no mesmo post, com o mesmo perfil. Confira que esse novo comentário também ganha a resposta privada (é outro comentário, então a Meta aceita) e que nenhuma mensagem sai duas vezes.
5. Com o nó "Agente de IA" em "Assumir a conversa" depois da DM, converse até o agente encerrar e confira a saída seguida.
