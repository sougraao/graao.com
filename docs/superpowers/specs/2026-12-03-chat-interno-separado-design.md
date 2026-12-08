# Chat interno separado das conversas com clientes

Data: 2026-12-03 · Tamanho: mudança média (≈10 arquivos), desenho curto.

## Por quê

Hoje a permissão de módulo **Conversas** libera tudo junto: as conversas com contatos (leads, clientes, a "Caixa da equipe", Tickets, Discador…) e o **Chat interno** da subconta. O dono da agência não consegue dar a alguém da equipe só o chat com os colegas. Exemplo do pedido: um designer não precisa ver as conversas com os clientes, mas precisa do chat interno com a equipe.

## Objetivos

- Duas permissões independentes na grade "Permissões de módulos" do cadastro de usuário (Configurações › Equipe da agência): **Conversas com clientes** (a chave que já existe, `conversations`) e **Chat interno** (chave nova, `team-chat`). Dá para marcar uma, a outra, as duas ou nenhuma.
- Quem tem só o Chat interno lê e escreve no Chat interno da subconta e não vê nenhuma conversa com contato, nem nome ou telefone de contato por causa dela.
- Quem tem só o Chat interno vê **apenas as mensagens escritas pela equipe**. Os avisos das automações ("Lead pago: …", "Novo depoimento", falha de post) continuam só para quem tem Conversas com clientes (decisão do usuário, 03/12).
- Ninguém perde acesso na atualização: quem tem Conversas hoje passa a ter também o Chat interno.

## Fora do escopo

- Um chat único da agência, entre subcontas. O Chat interno continua sendo um por subconta, como hoje.
- Levar os avisos das automações para outro lugar (o sino, por exemplo).
- Renomear a "Caixa da equipe": ela é a caixa compartilhada das conversas com clientes e fica do lado de Conversas com clientes.

## Anti-objetivos (falha mesmo funcionando)

- Quem tem só o Chat interno ver nome, telefone ou mensagem de lead em qualquer canto: aviso de automação, contagem de não lidas, resposta da rota ao vivo, app do celular.
- Alguém que tinha Conversas perder o Chat interno depois da atualização.
- Um plano SaaS sumir com o Chat interno da equipe da agência.

## Abordagens

- **A. Caixa nova na grade de módulos (escolhida pelo usuário).** "Conversas" vira "Conversas com clientes" e "Chat interno" entra logo depois, como mais um módulo. Igual a todas as outras permissões; o servidor já bloqueia por módulo, então a separação é trocar qual módulo cuida de quê. Custa uma migração única das permissões salvas.
- B. Caixa separada embaixo da grade, como "Acessa a Produção". Fica longe de Conversas e fácil de passar despercebida; a caixa da Produção só vale para funções de conta e repetir essa regra confundiria.
- C. Trocar a caixa Conversas por uma lista "Nenhum / Só Chat interno / Chat interno e clientes". Não permite dar as conversas com clientes sem o Chat interno.

## Como fica

### Permissão (servidor)

- `ui/agency-data.js`, `subAccountModules`: `['conversations', 'Conversas com clientes']` e, logo depois, `['team-chat', 'Chat interno']`.
- `authorization.mjs`:
  - `teamMessages` sai de `conversations` e passa a ser lido com `team-chat`. Sem `conversations`, a lista chega sem os avisos das automações.
  - O comando `team-message` passa a exigir `team-chat`.
  - Quem tem `conversations` sem `team-chat` não recebe `teamMessages` (o dono tirou o chat dessa pessoa; os avisos das automações moram no chat e vão junto). *Decisão minha: é a consequência direta de as duas caixas serem independentes.*
  - O plano SaaS não corta `team-chat` (`effectiveAccess`): é ferramenta interna da agência, como a Produção. (O editor de planos na tela não tem grade de módulos; a lista do plano só chega pelo servidor, que continua aceitando a chave, sem efeito.)
- Aviso de automação: `workflow-engine.mjs` (`internal_notification`) grava `kind: 'automation'` nas mensagens novas; as antigas são reconhecidas por `author === 'Automação'`.
- `routes/inbox.mjs` (`/api/conversations/live`): aceita `conversations` **ou** `team-chat`. A resposta já sai do `workspaceView`, então quem tem só o chat recebe só o chat, filtrado.
- Migração única em `hydrateAgency` (`agency-model.mjs`), com marca no estado para não repetir: todo usuário com permissões salvas que incluem `conversations` ganha `team-chat`. Depois da marca, se o dono desmarcar o Chat interno de alguém, fica desmarcado. Usuários com acesso total (`modules: null`) já recebem tudo e não precisam de nada.

### Tela

- Menu: o item Conversas aparece para quem tem `conversations` ou `team-chat` (`allowedView` em `ui/app.js`).
- **Só Chat interno:** o item do menu se chama "Chat interno"; a página abre direto no chat, com título "Chat interno", sem as abas (Tickets, Discador, Ações manuais…) e sem a coluna de caixas. Qualquer `#conversations/<aba>` volta para `#conversations`.
- **Só Conversas com clientes:** some a caixa "Chat interno" do painel de caixas e a opção "Mensagem para a equipe" de Nova conversa.
- **As duas:** igual a hoje.
- App do celular da agência: segue a mesma regra pela rota de Conversas. "Nova conversa" e o bloco "Precisa de resposta" da tela inicial continuam exigindo Conversas com clientes.
- Textos novos com tradução em espanhol (`ui/locales/es.js`).

### Documentação (mesmo PR)

- Artigo de usuários e permissões (`docs-site/src/content/docs/configuracoes/usuarios-e-permissoes.mdx`): as duas caixas e o exemplo do designer. Se houver artigo sobre o Chat interno em Conversas, uma frase sobre a permissão.
- Linha em `comece-aqui/novidades.mdx`. Prints só da Agência Demo local.

### Testes

- Designer (só `team-chat`): o estado chega sem `messages`, `threads` nem dados de contato vindos de conversas; `teamMessages` sem avisos de automação; `team-message` passa e `message` é recusado; a rota ao vivo responde só o chat.
- Só `conversations`: sem `teamMessages`; `team-message` recusado.
- Migração: usuário com `conversations` ganha `team-chat` uma vez; desmarcado depois, continua desmarcado.
- Plano SaaS sem `team-chat` na lista não corta o chat.
- Tela: só chat renderiza só o chat, sem abas; só conversas não mostra a caixa Chat interno.

## Deixado para quem constrói

- Onde exatamente guardar a marca da migração no estado da agência.
- Como `allowedView('conversations')` se divide entre "abrir a página" e "ver conversas com clientes" nos lugares que hoje usam a mesma checagem (menu, celular, atalhos).
- O ícone do item de menu quando ele vira "Chat interno".
