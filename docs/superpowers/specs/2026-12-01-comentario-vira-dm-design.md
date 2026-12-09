# Comentário que vira DM e agente de IA como nó da automação

Data: 2026-12-01 · Tamanho: projeto (quatro PRs)

## Por que

Agências usam o Instagram e o Facebook dos clientes para captar contatos com o padrão "comente QUERO e receba o link na DM". Hoje o graao tem os gatilhos "Comentário em post social" e "Mensagem direta / DM recebida", mas o padrão não funciona de ponta a ponta:

- A ação "Enviar Direct no Instagram" (e "Enviar mensagem no Messenger") manda para o id do contato. Para quem só comentou e nunca escreveu no Direct, a Meta recusa: o único jeito de mandar mensagem a quem comentou é a **resposta privada ao comentário**.
- A palavra-chave é comparada por "contém" em qualquer parte do texto ("oi" casa com "boi"), com uma palavra só.
- Todas as automações cuja palavra casa disparam juntas, e a mesma DM ainda acorda o agente de IA. O contato recebe duas ou três respostas para a mesma mensagem.
- Todo comentário entra em Conversas e dispara "Cliente respondeu"; o agente de IA que responde sozinho tenta mandar DM para quem só comentou.

O objetivo é que uma agência monte, no editor de automações que já usa, o fluxo "comentou X no post Y → resposta pública + DM com o link", com uma resposta só por mensagem.

Junto vem uma mudança pedida pelo usuário: **o agente de IA deixa de ter gatilhos e passa a ser um nó da automação.** O Estúdio de agentes é o lugar de criar o agente (instruções, base de conhecimento, memória); quem decide quando ele age é sempre um fluxo. Hoje o Estúdio mostra 12 tipos de gatilho, mas só "Cliente respondeu" faz alguma coisa: o agente responde sozinho, fora de qualquer automação, e é isso que causa as respostas em dobro.

## Objetivos

- A primeira DM de um fluxo iniciado por comentário sai como resposta privada ao comentário (Instagram e Messenger).
- Comentários não acordam o agente de IA.
- Agentes sem gatilhos; um nó "Agente de IA" na automação, que responde uma vez ou assume a conversa, conforme a automação.
- Nenhum atendimento que hoje é feito por um agente que responde sozinho para de funcionar com a mudança.
- Palavras-chave com lista de palavras, forma de comparar e palavras que excluem, nos gatilhos de DM e de comentário.
- Entre as automações de palavra-chave que casam com a mesma DM ou o mesmo comentário, só a mais específica responde.
- Gatilho novo "Resposta padrão": responde a DM que nenhuma palavra-chave pegou.
- Gatilho de comentário com escolha de posts e "só comentários principais".
- Resposta pública com versões sorteadas e opção de curtir o comentário.

## Fora do escopo

- Clique em botão como caminho do fluxo, condições "segue a conta?" e "janela aberta?", gatilhos de story, live, ig.me e novo seguidor (prioridade 2).
- Rascunho separado do publicado, teste pela DM do dono da conta, pausar automações quando a equipe assume, assistente "Comentário → DM com link" (prioridade 3).
- "Próximo post publicado" como escopo do gatilho: não há como saber com segurança qual post é o próximo.
- Operadores de palavra-chave e regra de "uma só responde" em "Cliente respondeu", WhatsApp e anúncios de WhatsApp.
- Ordem manual (arrastar) entre automações de palavra-chave.
- Mudar "Rodar agente de IA" (texto entra, resposta vai para uma variável) e "Ligação do Voice AI".

## Não pode acontecer

- Uma automação que funciona hoje mudar de comportamento sem o usuário mexer nela, exceto o agente de IA parar de responder a comentários (que hoje falha de qualquer jeito).
- Um agente que hoje responde sozinho parar de responder no dia da mudança.
- Gastar a única resposta privada de um comentário com uma mensagem que não seja a do fluxo (por exemplo, o agente de IA).
- Uma falha da Meta (curtir, resposta privada expirada) travar o fluxo sem aparecer no registro da execução.

## Restrições da Meta

- Resposta privada: `POST /{page-id}/messages` com `recipient: { comment_id }`, uma por comentário, até 7 dias depois do comentário. Em comentário de live, só durante a transmissão. Permissões: as mesmas do Direct e do Messenger que o graao já usa.
- Depois da resposta privada, novas mensagens só depois que a pessoa responder, e por 24 horas.
- Curtir: Facebook `POST /{comment-id}/likes`; Instagram `POST /{ig-user-id}/likes` com `comment_id` (endpoint novo; pode exigir permissão que o app ainda não tem).
- Webhook do Facebook (`feed`): `parent_id` de um comentário principal é o id do post; de uma resposta, o id do comentário pai. No Instagram, `parent_id` só vem em respostas.

Referências: https://developers.facebook.com/docs/messenger-platform/instagram/features/private-replies/ , https://developers.facebook.com/docs/messenger-platform/discovery/private-replies , https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/user-likes

## Abordagens consideradas

- **Estender o motor de automações (escolhida).** Campos novos nos gatilhos que já existem, a regra de "uma só responde" no `emit` do motor, um gatilho novo e a resposta privada dentro das ações de Direct e Messenger. Tudo continua no editor, no teste e no registro de execuções.
- Um módulo separado de "Automações do Instagram". Descartada: dois motores de fluxo e duas telas para a mesma coisa, e os fluxos de hoje ficariam de fora.
- Começar pelo assistente "Comentário → DM com link". Descartada por ora: o assistente só gera um fluxo que depende das peças deste projeto.

Quando duas automações de palavra-chave casam, **a mais específica vence** (decisão do usuário). Uma ordem manual, arrastada pelo usuário, foi a alternativa recusada.

Para o agente como nó, o comportamento **depende da automação** (decisão do usuário): o nó tem os dois modos, "responder uma vez" e "assumir a conversa". Formas de construir consideradas:

- **Um nó novo que junta os dois modos, sobre o que o motor já tem (escolhida).** O "assumir" reaproveita o bot ligado no contato (`contact.aiBot`, `botInbound`, `botAnswer`) e a espera com saídas que o motor já usa.
- Manter os nós de hoje e acrescentar um "Aguardar fim do bot" com saídas. Descartada: três ou quatro peças para uma ideia só, e ligar o bot e esperar por ele ficariam em nós separados.
- Montar a conversa como laço no fluxo (agente responde → aguardar resposta → volta). Descartada: desenho confuso e cada regra repetida em todo laço.

## Desenho

### PR 1 · Resposta privada e comentário sem agente de IA

**Envio (`meta-messaging.mjs`).** `sendMetaMessage` aceita `commentId`. Com ele, o corpo vai com `recipient: { comment_id }` no lugar de `recipient: { id }`. Os demais campos seguem a documentação da resposta privada (inclusive se `messaging_type` vai ou não). Se a Meta recusar respostas rápidas numa resposta privada, os botões são tirados dessa mensagem e o registro da execução diz isso.

**Motor (`workflow-engine.mjs`, ações `send_instagram_dm` e `send_messenger`).** A mensagem vai como resposta privada quando todas as condições valem:

- a execução começou por comentário (`run.context.kind === 'comment'`), da mesma rede da ação;
- `run.context.commentId` e `run.context.accountId` são válidos;
- nenhuma mensagem já foi registrada como resposta privada a esse comentário (`privateReplyTo` igual ao `commentId` em `s.messages`);
- o comentário tem menos de 7 dias (conta a partir da criação da execução).

Nesse caso a mensagem registrada ganha `privateReplyTo: commentId` e o item da fila leva `privateReply: { accountId, commentId }`. Fora dessas condições, tudo segue como hoje (`contact.metaIds`). Uma resposta privada vencida ou já usada falha com o motivo "fora da janela de 24 horas" (`window_closed`) e o detalhe da Meta.

**Servidor (`server.mjs`, `deliverMetaMessage`).** Com `privateReply`, usa a conta `${network}:${accountId}` (via `metaSender`) e manda com `commentId`.

**Agente de IA.** Em `model.mjs`, o comentário continua entrando em Conversas e disparando "Cliente respondeu", agora com `kind: 'comment'`. Em `workflow-engine.mjs`, `botInbound` ignora eventos com `kind === 'comment'`.

**Editor (`ui/workflow-data.js`).** As descrições de "Enviar Direct no Instagram" e "Enviar mensagem no Messenger" explicam a resposta privada: quando o fluxo começa por um comentário, a primeira mensagem responde o comentário em privado (uma por comentário, até 7 dias); as seguintes só chegam depois que a pessoa responder.

**Central de ajuda.** Artigo novo `automacoes/comentario-vira-dm.mdx` (comentário que vira DM: o fluxo básico, as regras da Meta, o que fazer quando a pessoa não responde) e linha em Novidades.

### PR 2 · Palavras-chave e uma só automação por mensagem

**Comparação.** Uma função pura compartilhada, por exemplo `keywordMatch(config, text)`, que devolve se casou e com que força.

- Campos no gatilho: `keywords` (uma por linha; vírgula também separa), `match` (`equals` é igual a, `word` palavra inteira, `starts` começa com, `contains` contém) e `exclude` (uma por linha; se qualquer uma aparecer, não casa).
- Sem palavras: qualquer mensagem casa ("qualquer mensagem" / "qualquer comentário").
- Sem diferença entre maiúsculas e minúsculas nem entre letras com e sem acento ("preço" casa com "preco"). Emoji vale como palavra.
- "Palavra inteira" e "começa com" respeitam os limites de palavra: "oi" não casa com "boi"; "quero saber" casa como frase.
- Compatibilidade: um gatilho salvo com o campo antigo `keyword` e sem `match` vira `keywords: [keyword]` com `match: 'contains'`, exatamente o comportamento de hoje. Gatilho criado no editor depois desta mudança começa com `match: 'word'`.

Vale para "Mensagem direta / DM recebida" e "Comentário em post social".

**Uma só responde.** No `emit`, para `social_dm_received` e `social_comment_received`:

1. Separar os gatilhos que casam em dois grupos: com palavras e sem palavras.
2. Do grupo com palavras, só um fluxo é inscrito: o de comparação mais forte (`equals` > `word` > `starts` > `contains`). No empate, o fluxo criado primeiro (depois o id, para ser estável).
3. Os gatilhos sem palavras continuam disparando todos, como hoje. Assim fluxos de "qualquer DM" que já existem (marcar tag, avisar a equipe) não mudam.
4. Se o vencedor não puder inscrever o contato (já está rodando nele ou não aceita reentrada), a mensagem conta como atendida e nenhum outro de palavra-chave entra.

**Resposta padrão.** Gatilho novo `social_default_reply` ("Resposta padrão no Direct e no Messenger"), com o campo rede (qualquer, Instagram ou Messenger). Dispara numa DM quando nenhum gatilho de palavra-chave de `social_dm_received` casou. Vale só para DM: para comentário, "qualquer comentário" já cumpre esse papel.

**Agente de IA.** Quando uma automação de palavra-chave ou a Resposta padrão é inscrita para uma DM, o agente de IA não responde àquela mensagem. Para isso, em `model.mjs` o evento da DM roda antes de "Cliente respondeu", e "Cliente respondeu" leva `handled: 'sim'`; `botInbound` respeita. Sem automação que pegue a DM, o agente responde como hoje.

**Editor.** Os dois gatilhos mostram: palavras (textarea), forma de comparar (select), palavras que excluem (textarea, opcional) e a nota "Se outra automação também casar, responde a de regra mais específica."

**Central de ajuda.** Atualiza `automacoes/gatilhos.mdx` (os dois gatilhos e a Resposta padrão) e o artigo do PR 1 (seção de palavras-chave), mais Novidades.

### PR 3 · Agente de IA como nó da automação

**Estúdio de agentes sem gatilhos.** Sai a seção de gatilhos do editor do agente (`ui/agents.js`, `ui/agents-data.js`), da validação (`agent-model.mjs`) e do esquema que a IA usa para criar agentes (`agent-ai.mjs`). O campo `triggers` de agentes salvos é ignorado. O aviso `needsRepublish`, que dependia do gatilho "Cliente respondeu", sai junto. O Estúdio passa a dizer onde o agente é usado: "Para o agente agir, use o nó Agente de IA numa automação", com a lista das automações que usam aquele agente.

**Motor sem "responde sozinho".** Saem `answersAlone` e a parte de `agentBot` que liga o agente sozinho num contato. O bot ligado por automação (`contact.aiBot`) continua.

**Migração.** Para cada agente publicado com o gatilho "Cliente respondeu", uma migração única (por subconta, na primeira carga do estado depois da mudança) cria uma automação ativa chamada "Agente <nome> responde sozinho":

- gatilho "Cliente respondeu" em qualquer canal;
- uma condição "Se/Senão" antes do nó: segue só se o canal não for e-mail e a mensagem não for comentário (`trigger.channel` e `trigger.kind`), como o agente fazia sozinho;
- nó "Agente de IA" com o agente, no modo "Assumir a conversa", canal da última mensagem e sem objetivo;
- sem limite de tempo sem resposta.

Contatos com o bot daquele agente já ligado (`aiBot.origin === 'agent'`) continuam com ele até a conversa terminar. A migração é idempotente: marca a subconta e não cria a automação duas vezes. Ela não roda na seed e não cria nada se a subconta não tem agente com aquele gatilho.

**Nó "Agente de IA"** (`ai_agent_step`, no grupo IA do editor). Campos:

- agente (publicado, obrigatório);
- modo: "Responder uma vez" ou "Assumir a conversa";
- canal (o da última mensagem do cliente, ou um fixo);
- "Responder sozinho" ou "Sugerir à equipe" (como hoje);
- serviço para marcar horários (opcional);
- objetivo desta etapa (opcional, aceita variáveis);
- variável para guardar a última resposta (padrão `resposta_agente`);
- só no modo "Assumir a conversa": "Encerrar se o cliente não responder em" (horas; padrão 24).

*Responder uma vez:* o mesmo que "Bot de IA na conversa" faz hoje. O fluxo segue pela saída única, com `vars.bot_acao` (responder, transferir, encerrar, agendar, objetivo).

*Assumir a conversa:*

- O nó responde à última mensagem (se houver uma do cliente ainda sem resposta), liga o bot no contato com `runId` e `stepId` e deixa a execução esperando (`waitFor: { type: 'agent', step }`).
- Cada mensagem nova do contato no canal recebe a resposta do agente pelo caminho do bot ligado (`botInbound` → `botAnswer`), com o limite diário que já existe.
- A conversa termina e a execução segue pela saída do resultado:
  - **objetivo cumprido:** o agente marca `[[OBJETIVO]]`. Regra nova no texto do agente, presente só quando há objetivo;
  - **passou para a equipe:** `[[TRANSFERIR]]`, ou alguém da equipe responde em Conversas (`user_replied`);
  - **encerrou:** `[[ENCERRAR]]`;
  - **agendou:** `[[AGENDAR …]]` com o horário marcado; a saída só existe com serviço escolhido;
  - **sem resposta:** o prazo do nó vence sem mensagem nova do cliente.
- Ao terminar, o bot sai do contato. Desligar o bot por "Ligar ou desligar o bot de IA" ou remover o contato do fluxo também termina a espera, sem seguir por nenhuma saída.
- O canvas desenha uma saída por resultado, como o nó de decisão da IA (`ai_decision`) já faz com as opções dele.

**Nós antigos.** "Bot de IA na conversa" e "Ligar ou desligar o bot de IA" saem do menu de adicionar, mas fluxos salvos com eles continuam rodando e abrem no editor com o aviso "Este nó foi substituído por Agente de IA".

**Regras do bot que continuam valendo:** comentários não acordam o bot (PR 1); quando uma automação de palavra-chave ou a Resposta padrão pega a DM, o bot ligado não responde àquela mensagem (PR 2), a não ser que a própria automação que pegou a DM seja a dona do bot.

**Central de ajuda.** Artigo novo `ia/agente-na-automacao.mdx` (os dois modos, as saídas, o objetivo, exemplos: Resposta padrão → Agente; comentário → DM → Agente qualifica → se agendou, confirma), atualização de `ia/agent-studio.mdx` (sem gatilhos) e de `automacoes/acoes.mdx`, mais Novidades avisando da automação criada para quem tinha agente respondendo sozinho.

### PR 4 · Gatilho de comentário completo e resposta pública

**Escopo de posts.** No gatilho "Comentário em post social":

- `posts`: `any` (qualquer post, o padrão e o comportamento de hoje) ou `chosen`.
- `postIds`: os posts escolhidos. O gatilho casa quando `ctx.mediaId` é um deles. O config guarda também uma cópia curta para mostrar no editor sem buscar de novo (legenda com até 80 caracteres, miniatura, link).
- Escolha por miniatura: rota nova que lista os 30 posts mais recentes das contas conectadas no Social Planner. Instagram: `/{ig-id}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp`. Facebook: `/{page-id}/posts?fields=id,message,full_picture,permalink_url,created_time`. Sem conta conectada, o editor diz isso e aponta para o Social Planner.

**Só comentários principais.** Campo `rootOnly`. Casa quando `parentId` está vazio ou é igual a `mediaId` (regra do Facebook). Desligado nos gatilhos que já existem; ligado nos novos.

**Resposta pública (`reply_social_comment`).**

- Campo novo `variations` (opcional, uma por linha). Quando preenchido, o graao sorteia entre `body` e as variações. O sorteio usa o mesmo aleatório injetável do motor, para os testes.
- Campo novo `like` (checkbox "Curtir o comentário"). A curtida vai na fila junto com a resposta e é uma tentativa: se a Meta recusar, o registro mostra "curtida não aceita pela Meta" e a resposta pública segue normalmente.

**Central de ajuda.** Atualiza o artigo do PR 1 e `automacoes/acoes.mdx`, mais Novidades.

## Testes

- `test/meta-messaging.test.mjs`: corpo da resposta privada (`recipient.comment_id`), com `fetch` falso.
- `test/workflows.test.mjs`: o teste "comment trigger with keyword executes Instagram DM and comment reply" passa a conferir que a primeira DM vai como resposta privada e a segunda (sem resposta da pessoa) segue pelo caminho normal.
- Casos de comparação: igual, palavra inteira ("oi" × "boi"), começa com, contém, acentos, exclusão, lista.
- Uma só responde: duas automações (palavra inteira × contém) casando com a mesma DM → só a de palavra inteira roda; empate → a mais antiga; gatilho sem palavras continua rodando; Resposta padrão só sem palavra-chave; o agente de IA fica quieto quando há automação.
- Gatilho antigo `{ keyword: 'QUERO' }` continua casando por "contém".
- Escopo de posts e `rootOnly` com os dois formatos de `parent_id`.
- Agente como nó: "responder uma vez" segue pela saída única; "assumir a conversa" espera e segue pela saída certa para `[[OBJETIVO]]`, `[[TRANSFERIR]]`, `[[ENCERRAR]]`, `[[AGENDAR …]]`, resposta da equipe e prazo vencido; desligar o bot termina a espera sem seguir.
- Migração: subconta com agente publicado com "Cliente respondeu" ganha uma automação ativa equivalente, uma vez só; subconta sem esse agente não ganha nada; o agente deixa de responder fora de automação.
- Fluxos salvos com "Bot de IA na conversa" e "Ligar ou desligar o bot de IA" continuam rodando.
- Teste ao vivo, fora do CI e antes de anunciar: conta de Instagram de teste, comentário de outro perfil, conferir que a DM chega e que a resposta da pessoa cai no mesmo contato.

## Riscos

- **O mesmo contato?** O id de quem comentou (`from.id` no webhook) pode não ser o mesmo id que chega quando a pessoa responde no Direct. Se não for, a resposta cria outro contato. Conferir no teste ao vivo; se acontecer, corrigir com o `comment_id` da mensagem de resposta ou com a busca por @usuário.
- **Curtir no Instagram** pode exigir permissão que o app da Meta ainda não tem (revisão do app). Por isso a curtida é uma tentativa.
- **Mudança de comportamento**: só os gatilhos editados depois desta mudança usam "palavra inteira"; os salvos continuam com "contém".
- **Migração dos agentes**: a automação criada reproduz o "responde sozinho", mas a pausa de 24 horas depois que a equipe responde vira a saída "passou para a equipe". Na próxima mensagem do cliente, o gatilho "Cliente respondeu" inscreve o contato de novo e o agente volta a responder. Se a pausa precisar continuar igual, a automação ganha a condição "a equipe não respondeu nas últimas 24 horas" antes do nó.

## Fica a critério de quem constrói

- Nomes internos, a forma exata da rota de posts e o layout do seletor de posts.
- O mapeamento fino dos erros da Meta da resposta privada.
- Os nomes dos testes.
- Cada PR leva artigo, Novidades, `npm run docs:catalogo` (o editor muda), `npm run docs:secoes` e a marca em `docs-site/cobertura.json`. Prints só da Agência Demo local.
