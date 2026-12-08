# Pergunte ao Graao cria demandas, e menções com @ e # no chat e nos comentários

Data: 01/12/2026. Depende da Produção, Fase 1 (`2026-11-30-producao-fase1-design.md`).

## 1. Para que serve

Hoje o Graao monta o briefing de uma demanda e manda a pessoa cadastrá-la na mão. O prompt dele proíbe agir na plataforma, e o chat não chama nenhuma ferramenta. O usuário quer pedir no chat, por exemplo "a Soci quer um banner 19:9 de Natal, o Luiz faz, prazo de uma semana: crie e distribua", e ver a demanda nascer na Produção da Soci, com o Luiz avisado.

Quando o Graao ou alguém da equipe cita uma pessoa, um cliente, uma tela ou um registro, o nome deve aparecer como uma pílula de menção. A pílula leva cor por tipo, mostra um resumo ao passar o mouse e abre o destino ao clicar. Isso vale para a plataforma toda: o chat e os comentários das demandas são os primeiros lugares.

### Decisões do usuário (01/12/2026)

1. O Graao **cria direto**, sem cartão de confirmação, quando o pedido é explícito.
2. O design curto de criar demandas foi aprovado: ferramentas nativas da OpenAI, "responsável" como dono e pessoa das etapas não nomeadas, prazo só com data às 18:00 e o primeiro fluxo avulso como padrão.
3. **Menções em pílula:**
   - `@` para pessoas e clientes, com cores diferentes para colaboradores e para clientes (subcontas);
   - `#` para ferramentas e registros ("#publicação salva para @soci no #Calendário");
   - as pílulas são clicáveis e mostram as informações ao passar o mouse.
4. **Esta entrega cobre o chat e os comentários das demandas.** Nos comentários, mencionar alguém avisa a pessoa.
5. **Cada pessoa e cada cliente tem um identificador único** (`@luiz`, `@soci`), pedido no cadastro (seção 5.0).

## 2. Objetivos, não objetivos e o que seria fracasso

Objetivos:

1. O Graao cria uma demanda numa subconta, com título, fluxo, responsável, pessoas por etapa, prazo e briefing. Antes, pergunta o que faltar.
2. Respostas do Graao e mensagens do usuário mostram pessoas, clientes, telas e registros como pílulas.
3. No campo do chat e no campo de comentário, digitar `@` ou `#` abre uma lista de sugestões.
4. A pílula mostra um cartão com dados atuais ao passar o mouse (ou ao tocar, no celular) e abre o destino ao clicar.
5. Mencionar uma pessoa num comentário de demanda avisa essa pessoa no celular.
6. A gramática, o desenho e a conferência das menções são peças únicas que qualquer tela pode adotar depois.

Não objetivos (o desenho deixa a porta aberta):

- mover, comentar ou excluir demandas, e Planejar o mês pelo chat;
- as outras ações do servidor MCP (contatos, posts, mensagens) no chat;
- menções no briefing, nas notas de contato, nas conversas e no resto da plataforma;
- mencionar contatos do CRM;
- avisar por menção no chat (o chat é de uma pessoa só);
- ferramentas no Assistente local, que não usa IA.

Seria fracasso, mesmo funcionando:

- o Graao dizer que criou sem ter criado, ou inventar código, link ou pílula;
- uma pílula ou um cartão mostrar a alguém um cliente, uma demanda ou um post que essa pessoa não acessa;
- criar numa subconta, ou para uma pessoa, que o usuário não escolheu, porque adivinhou um nome ambíguo;
- deixar alguém criar demanda onde não tem a Produção, ou numa subconta pausada;
- criar a mesma demanda duas vezes porque a conversa continuou;
- avisar por menção quem não tem a Produção naquela subconta, ou avisar a própria pessoa que comentou;
- renomear uma pessoa ou um cliente, ou trocar o identificador, quebrar as menções antigas;
- duas pessoas, dois clientes, ou uma pessoa e um cliente, ficarem com o mesmo identificador na agência;
- o identificador travar um cadastro que hoje acontece sozinho (importação do GHL, prospect convertido, setup);
- a pílula deixar o chat ou a Produção lentos: o cartão não pode carregar o estado inteiro de subcontas.

## 3. Abordagens

Escolhas do Claude. O usuário decidiu pelo resultado e deixou o "como" em aberto.

**Como o Graao age:**

- **Ferramentas nativas da OpenAI no laço do chat. Escolhida.** O modelo chama a ferramenta, o servidor executa com as permissões de quem pergunta e devolve o resultado. O chat só usa a chave OpenAI do usuário, e todos os modelos da lista aceitam ferramentas.
- **Bloco de ação no texto.** Ficou de fora: é frágil com o formato, apareceria no streaming e não devolve erro ao modelo.
- **Segunda chamada que extrai a demanda.** Ficou de fora: dobra o custo e pode agir sem pedido.

**Como guardar uma menção:**

- **Marca no próprio texto, com o id: `@[Luiz Costa](pessoa:u_123)`. Escolhida.**
  - Funciona em qualquer lugar que já guarda texto (mensagem do chat, comentário), sem campo novo.
  - Atravessa o streaming e o markdown.
  - Dois "Luiz" nunca se confundem, e renomear não quebra nada, porque o cartão busca o nome atual pelo id.
- **`@Luiz` simples, resolvido pelo nome na hora de mostrar.** Ficou de fora: nomes repetidos e renomeações quebram a menção.
- **Menções guardadas fora do texto (posição e id numa lista à parte).** Ficou de fora: quebra com edição, markdown e streaming, e cada lugar com texto precisaria de um campo paralelo.

## 4. Criar demandas pelo chat

### 4.1 Ferramentas do chat

As duas recebem o cliente e as pessoas pelo **identificador, pelo id ou pelo nome**, nesta ordem. O identificador vem quando o usuário menciona (`@soci`, `@luiz`) ou quando o modelo copia do contexto. O servidor resolve o nome ignorando maiúsculas e acentos: primeiro o nome exato, depois um trecho que só bate com um resultado. Se o nome é ambíguo ou não existe, a ferramenta devolve as opções, e o modelo pergunta ao usuário. Fluxos e etapas são resolvidos pelo nome do mesmo jeito.

1. **`ver_producao_do_cliente(cliente)`** (leitura): devolve a subconta, os fluxos ativos com as etapas, as pessoas que têm a Produção ali e a equipe padrão. Cada pessoa e a subconta vêm com a menção pronta.
2. **`criar_demanda(cliente, titulo, fluxo?, responsavel?, pessoas?, prazo, briefing?)`** (escrita): roda o comando `demand-save` pelo mesmo `runCommand` das telas e do servidor MCP, como a pessoa que perguntou. Devolve:
   - código, título, cliente, fluxo, etapa atual, pessoa da vez e prazo;
   - o link `/app?workspace=…#production/<id>`;
   - as menções prontas da demanda, do cliente e da pessoa da vez.

Campos de `criar_demanda`:

- **`fluxo`**: o nome do fluxo. Sem ele, vai o primeiro fluxo ativo de demanda avulsa (`kind: 'general'`). Um fluxo de post cria o post em rascunho, como na tela, sem redes escolhidas.
- **`responsavel`**: vira o dono da demanda e a pessoa de toda etapa que o pedido não nomear, passando por cima da equipe padrão. Sem responsável, vale a equipe padrão e o dono padrão, como na tela.
- **`pessoas`**: o nome da etapa e a pessoa ("Design": "Ana"), para quando o pedido divide o trabalho.
- **Quem pode receber:** o responsável e as pessoas precisam ter a Produção naquela subconta. Se não tiverem, a ferramenta recusa e devolve quem pode receber. Decisão do Claude.
- **Limite:** no máximo 5 demandas criadas por resposta. Decisão do Claude, contra um laço que crie demais.
- **`prazo`**: `AAAA-MM-DD` ou `AAAA-MM-DDTHH:mm`, no fuso da subconta. Só a data quer dizer 18:00. O modelo converte "uma semana" pela data de hoje, que o prompt traz com o dia da semana.
- **`briefing`**: o texto montado na conversa, até 5.000 caracteres. Pode ter menções: elas ficam como texto até o briefing ganhar pílulas (fora desta entrega).

### 4.2 Permissões

São as da tela: a subconta precisa estar entre as que a pessoa acessa (`requireWorkspaceAccess` com o módulo `production`) e estar ativa. A pessoa da vez recebe o aviso no celular como sempre, e quem pediu não recebe. Se o servidor recusar, o erro volta ao modelo, que explica em uma linha.

### 4.3 Laço do chat

- O pedido ao modelo leva as ferramentas. Se o modelo chamar uma ferramenta, o servidor executa, junta o resultado e chama o modelo de novo. São no máximo 4 rodadas por resposta, e o texto final continua em streaming.
- Enquanto a ferramenta roda, a tela mostra uma linha de andamento ("Criando demanda na @Soci…"), por um evento novo do stream.
- Cada demanda criada fica na mensagem do assistente (`metadata.actions`), e a tela desenha um cartão com código, título, cliente, pessoa da vez, prazo e **Abrir**, sempre com o dado do servidor.
- Nas mensagens seguintes, o histórico enviado ao modelo inclui uma linha com as demandas já criadas naquela resposta. Assim ele não cria de novo quando a conversa continua.
- Se a OpenAI recusar o parâmetro `tools` para o modelo escolhido, o chat refaz o pedido sem ferramentas e responde como hoje.

### 4.4 Prompt

- A linha "Limites" muda: o Graao enxerga os dados da agência e **pode criar demandas na Produção** com as ferramentas, e fora isso não executa nada.
- Ele só cria quando o usuário pede para criar, cadastrar ou distribuir. Antes, confere cliente, título e prazo e pergunta o que faltar.
- Ele nunca diz que criou sem a ferramenta confirmar.
- O prompt ensina as menções e manda usá-las ao citar pessoa, cliente, tela ou registro:
  - pessoas e clientes pelo identificador (`@luiz`, `@soci`), que o servidor converte (seção 5.6);
  - telas e registros pela marca completa (seção 5.1), só com ids do catálogo ou dos resultados das ferramentas.
- O contexto da agência passa a trazer:
  - o identificador de cada subconta;
  - a lista da equipe com identificador, nome e função (o dono e até 50 pessoas);
  - o catálogo de telas (seção 5.2).

### 4.5 Assistente local

Ele não tem ferramentas. Um pedido de criar demanda recebe uma linha dizendo que é preciso conectar a OpenAI para isso. As menções do usuário aparecem como pílulas do mesmo jeito.

## 5. Menções

### 5.0 Identificadores (pedido do usuário, 01/12)

Cada pessoa e cada cliente da agência ganha um identificador único, que é o que se digita depois do `@`.

- **Formato:**
  - letras minúsculas sem acento, números e hífen;
  - começa com letra e tem de 2 a 30 caracteres;
  - na tela aparece com o `@` na frente (`@luiz`, `@soci`).
- **Único na agência, num espaço só para pessoas e clientes.** Decisão do Claude: os dois usam `@`, então `@soci` não pode ser ao mesmo tempo uma pessoa e um cliente. Clientes de agências diferentes podem repetir.
- **Reservados**, para usos futuros como "avisar todo mundo": `todos`, `equipe`, `agencia`, `graao`, `dono`, `cliente`, `admin`, `suporte`.
- **Onde fica:** no documento da agência, para a conferência de único acontecer numa gravação só:
  - `user.handle`, para cada pessoa de `agency.users`;
  - `agency.profile.handle`, para o dono;
  - `agency.accounts[<workspaceId>].handle`, para cada cliente.
- **No cadastro** (pedido do usuário), o campo **Identificador** aparece:
  - no convite e na edição de pessoa, em Configurações → Equipe;
  - em Criar subconta, inclusive pelo setup, e na edição da subconta na lista de Subcontas;
  - no perfil do dono.
- **Preenchimento (decisão do Claude):**
  - o campo vem preenchido pelo nome enquanto se digita, e a pessoa pode trocar. Assim ele nunca fica vazio e não pede trabalho a mais;
  - para pessoas, vale o primeiro nome (`luiz`); se já existir, nome e sobrenome (`luiz-costa`); depois, um número (`luiz-2`);
  - para clientes, vale o nome inteiro (`padaria-do-ze`).
- **Validação no servidor:** um identificador repetido, reservado ou fora do formato é recusado com a mensagem e uma sugestão livre ("@luiz já é de Luiz Costa. Que tal @luiz-prado?").
- **Cadastros sem formulário** geram o identificador sozinhos, pela mesma regra, sem nunca recusar: importação do GHL, prospect convertido, cadastro pelo SaaS, API e MCP.
- **Quem já existe** ganha um identificador gerado uma vez, na primeira carga da agência depois da entrega (como `ensureAccounts` faz com as subcontas), e pode trocar depois.
- **Trocar o identificador** pode, a qualquer momento:
  - as menções antigas continuam funcionando, porque guardam o id;
  - a pílula mostra sempre o identificador atual (seção 5.3);
  - quem digitar o identificador antigo vê texto comum.
- **Subconta encerrada ou na lixeira** continua com o identificador, que só fica livre quando ela é apagada de vez.

### 5.1 Gramática

Ela fica num arquivo único, usado pelo servidor e pelo navegador, no padrão de `ui/agency-data.js`:

```
@[Rótulo](pessoa:<personId>)                    colaborador: 'owner' ou o id de agency.users
@[Rótulo](cliente:<workspaceId>)                cliente: uma subconta
#[Rótulo](tela:<chave>)                         tela da agência (#Minhas demandas, #Fluxos de produção)
#[Rótulo](tela:<chave>@<workspaceId>)           tela de uma subconta (#Calendários da Soci)
#[Rótulo](demanda:<workspaceId>/<demandId>)     uma demanda
#[Rótulo](post:<workspaceId>/<postId>)          um post do planejador social
```

Regras:

- `@` só com `pessoa` e `cliente`; `#` só com `tela`, `demanda` e `post`. Outra combinação é texto comum.
- O rótulo tem de 1 a 80 caracteres, sem `]` nem quebra de linha. Em pessoa e cliente, o rótulo é o identificador.
- O que não segue a gramática é texto comum.

**Forma guardada e forma digitada.**

- A marca acima é o que fica salvo. Por guardar o id, ela sobrevive a renomeações.
- Quem digita, e o próprio Graao, pode escrever a forma curta:
  - `@luiz` ou `@soci`, pelo identificador;
  - `#producao`, pelo identificador da tela;
  - `#D-0012`, pelo código da demanda.
- Ao salvar, o servidor troca a forma curta pela marca com o id (seção 5.6).
- A forma curta só conta no começo do texto ou depois de espaço, quebra de linha ou `(`. Por isso, um e-mail como `ana@soci.com` nunca vira menção.

### 5.2 Catálogo de telas

Ele também fica no arquivo da gramática. Cada tela tem chave, identificador sem acento (`#producao`, `#calendarios`, `#planejador-social`, `#minhas-demandas`), nome, ícone, uma frase, rota e o módulo que ela exige:

- **Telas da subconta**, que saem de `subAccountModules` e do roteamento da subconta (`ui/app.js`):
  - Painel, Conversas, Calendários, Contatos, Oportunidades e Pagamentos;
  - Planejador social (`marketing/social`), Automação, Sites e Funis, Arquivos e Mídia, Reputação, Relatórios e Produção.
- **Telas da agência**, que saem de `agencyNav`:
  - Painel da agência, Minhas demandas, Subcontas, Fluxos de produção e Setups de conta;
  - Configurador SaaS, Prospecção e Prancheta.

### 5.3 Tipos, cores e cartões

As cores seguem a paleta do graao. A pílula leva ícone e texto além da cor, então quem não distingue cores ainda lê o tipo. Os tons exatos são do construtor (seção 9), com contraste AA nos temas claro e escuro.

| Tipo | Cor | O cartão mostra | Clique |
|---|---|---|---|
| `@pessoa` | neon `#1FE5F0`, em tom suave | nome, identificador, função e quantas demandas estão na vez dela, nas subcontas que quem olha acessa | fixa o cartão; quem tem `settings` vê **Ver na Equipe** |
| `@cliente` | laranja `#FF6B1A`, em tom suave | nome, identificador, situação, plano, demandas abertas e atrasadas | abre a subconta (`/app?workspace=<id>#dashboard`) |
| `#tela` | cinza neutro, com o ícone da tela | nome, a frase e, numa tela de subconta, de qual cliente | abre a tela |
| `#demanda` | cinza neutro, com o código em fonte mono | código, título, cliente, etapa, pessoa da vez e prazo da etapa | abre a demanda (`#production/<id>`) |
| `#post` | cinza neutro, com o ícone do planejador | o começo do texto, a situação, a data e as redes | abre o post no planejador social |

Comportamento:

- **Cartão:**
  - abre depois de 300 ms com o mouse em cima, ou com foco do teclado;
  - fecha ao sair, com uma margem para o mouse alcançar o botão do cartão;
  - no celular, o primeiro toque mostra o cartão, e o botão dele leva ao destino;
  - usa o `popover` que o app já usa (`ui/graao.js`).
- **Clique e teclado:** a pílula com destino é um link; a de pessoa é um botão. Enter abre o destino, e Esc fecha o cartão.
- **Sem acesso ou registro apagado:** o servidor não devolve o cartão, e a pílula vira texto comum, sem cor nem clique. Uma demanda excluída aparece riscada, com "Demanda excluída".
- **O que a pílula mostra:**
  - pessoa e cliente: o identificador atual (`@luiz`), nunca o salvo;
  - telas e registros: o rótulo salvo.
  - Ao desenhar uma mensagem ou um comentário, a tela pede de uma vez os rótulos das menções dele (5.4). Isso também esconde o que a pessoa não acessa.

### 5.4 Dados do cartão (servidor)

- `GET /api/mentions/cards?refs=<lista>` recebe até 30 menções de uma vez.
  - **Sem `detail`**, a tela chama ao desenhar a mensagem: volta só o rótulo atual e se quem pede acessa.
  - **Com `detail=1`**, a tela chama ao passar o mouse: volta o cartão inteiro.
  - A tela guarda as duas respostas por 60 segundos.
- Para cada menção, a resposta traz o rótulo e o cartão, ou `null`, sempre conferindo o acesso de quem pede:
  - **pessoa:** quem pede é da mesma agência. A contagem "na vez" vem do índice de produção, filtrado pelas subcontas em que quem pede tem a Produção (spec da Produção 7.4);
  - **cliente:** `canOpen` da subconta. Situação e plano vêm do documento da agência; demandas abertas e atrasadas, do índice;
  - **tela:** quem pede tem o módulo da tela na subconta, ou a capacidade de agência, para as telas da agência;
  - **demanda:** quem pede tem a Produção na subconta. Os dados vêm da linha do índice; o servidor ganha uma leitura por chave (`productionRows(keys)`);
  - **post:** quem pede tem o módulo `marketing` na subconta. É o único tipo que carrega o estado da subconta, porque o post não está em índice, e isso só acontece com `detail=1`, ao passar o mouse.
- Nenhum cartão carrega o estado de subcontas para pessoas, clientes ou demandas.

### 5.5 Sugestões ao digitar

- **Quando abre:** um `@` ou `#` digitado no começo do campo ou depois de um espaço abre a lista. O que vem depois filtra, ignorando maiúsculas e acentos.
- **Teclado:** setas navegam, Enter ou Tab escolhem, e Esc fecha. O leitor de tela acompanha (`role="listbox"` com `aria-activedescendant`).
- **Fonte da lista:** `GET /api/mentions/directory?scope=agency` (chat) ou `?scope=<workspaceId>` (comentários). A tela pede uma vez por campo aberto.
- **O que a lista oferece:**
  - `@`: pessoas e clientes do escopo, com nome, identificador e função ou "Subconta";
  - `#` no chat: as telas;
  - `#` no comentário: as telas da subconta e as demandas dela, pelo código ou pelo título.
- **Ao escolher:** o campo recebe a forma curta (`@luiz`, `#producao`, `#D-0012`). Uma camada espelhada atrás do `textarea` pinta, na cor do tipo, toda forma curta que existe no diretório, mesmo digitada sem a lista.
- **Ao enviar:** o texto vai como está, e o servidor converte (5.6). Digitar `@luiz` sem usar a lista dá no mesmo resultado.
- **No celular:** a lista aparece acima do teclado.

### 5.6 Conferência no servidor

Uma função só, `checkMentions(text, scope)`, roda antes de salvar qualquer texto com menções.

Primeiro, ela **converte a forma curta** em marca:

- `@identificador` exato vira a pessoa ou o cliente do escopo;
- `#tela`:
  - no comentário, vira a tela da própria subconta;
  - no chat, vira tela da agência; sendo tela de subconta, vale a do único `@cliente` da mesma mensagem. Sem cliente, ou com mais de um, fica texto;
- `#D-0000` vira a demanda da subconta, só no comentário. No chat, o código se repete entre clientes, então só vale a marca completa que vem das ferramentas.

Depois, **confere cada marca**:

- **Menção válida:** o rótulo é ajustado (o identificador atual, ou o nome atual da tela ou do registro).
- **Menção inválida** (id inexistente, sem acesso ou fora do escopo): vira texto comum com o rótulo.
- A função devolve também as menções válidas, para quem precisar delas (os avisos).

| Escopo | Pessoas | Clientes | Telas | Registros |
|---|---|---|---|---|
| Chat (agência) | o dono e as pessoas ativas de `agency.users`, de qualquer função. Decisão do Claude: freelancers são usuários de conta e também são colaboradores; o cartão mostra a função | as subcontas que quem escreve abre (`who.accounts`), fora da lixeira | todas as do catálogo, com o módulo liberado | de subcontas que quem escreve abre; a conferência carrega só as subcontas citadas, no máximo 5 por mensagem |
| Comentário (subconta) | só quem tem a Produção nesta subconta (`productionPeople`) | nenhum | as da subconta, com o módulo liberado | só desta subconta |

Onde roda:

- **No chat:** na mensagem do usuário, antes de salvar, e na resposta do Graao, ao terminar o streaming. O evento `done` leva o texto conferido, e a tela redesenha a resposta com ele. Durante o streaming, uma marca incompleta no fim do texto fica escondida até fechar.
- **No comentário:** em `runCommand`, antes de `demand-comment`, no mesmo lugar em que o servidor já põe `command.person`. O texto chega conferido, e `command.data.mentions` recebe a lista de pessoas válidas. Uma lista mandada pelo navegador é descartada.

### 5.7 Aviso de menção nos comentários

- `demand-comment` avisa cada pessoa de `command.data.mentions`, menos quem comentou. São até 10 pessoas por comentário.
- Usa a fila que já existe (`notice` com `kind: 'production-push'`). O processador de push já confere se a pessoa ainda tem a Produção na subconta antes de mandar.
- O texto do aviso:
  - título: "{autor} mencionou você: {título da demanda}";
  - corpo: "{cliente} · {etapa}", como os avisos de vez;
  - link: a demanda;
  - `tag`: `mention-<id do comentário>`.
- A pessoa que já recebe o aviso de vez pela mesma ação recebe também o de menção, porque são assuntos diferentes. Hoje comentar não passa a vez, então isso não acontece.
- Comentários do cliente (`source: 'client'`, vindos da aprovação do post) seguem como texto puro, sem conferência nem aviso.

### 5.8 Onde as pílulas aparecem nesta entrega

- **Pergunte ao Graao:**
  - respostas do Graao e mensagens do usuário, inclusive conversas antigas, que não têm marcas e seguem como estão;
  - a linha de andamento e o cartão da demanda criada;
  - o campo de digitação.
- **Produção, painel da demanda:**
  - a lista de comentários;
  - o campo de comentário.
- **O título do chat** (gerado pela IA) e a busca de conversas mostram o rótulo, sem a marca.

## 6. Peças novas (sugestão de nomes)

- `ui/mention-format.js`: gramática, regra do identificador (formato, reservados e `suggestHandle(nome, ocupados)`), catálogo de telas, `parseMentions` e `plainText` (tira as marcas para títulos, busca e avisos). É usado pelo servidor e pelo navegador.
- **Identificadores:**
  - `agency-model.mjs`: validação de único e de formato ao salvar pessoa, perfil e subconta, mais a geração para quem não tem;
  - `server.mjs`: geração em `createAccount` e nos outros cadastros sem formulário (importação do GHL, prospect, SaaS);
  - `ui/agency.js`: o campo **Identificador**, preenchido pelo nome, nos formulários de pessoa, perfil e subconta.
- `mentions.mjs`: `checkMentions`, os diretórios por escopo e os cartões.
- `routes/mentions.mjs`: `GET /api/mentions/directory` e `GET /api/mentions/cards`.
- `ui/mentions.js`:
  - a extensão do `marked` para o chat;
  - `mentionHtml(text)` para textos simples (comentários), que escapa tudo e só depois troca as marcas por pílulas;
  - o cartão flutuante.
- `ui/mention-input.js`: as sugestões e o destaque, ligados a qualquer `textarea`.
- `graao-chat-tools.mjs`: as duas ferramentas e a resolução de nomes.
- Mudanças em:
  - `graao-chat.mjs`: o laço de ferramentas, o prompt, o contexto e a conferência;
  - `routes/ask.mjs`: as dependências de acesso e o `runCommand`;
  - `routes/action.mjs`: a conferência do comentário;
  - `production-model.mjs`: o aviso de menção;
  - `storage.mjs`: `productionRows`;
  - `ui/graao-chat.js` e `ui/production.js`;
  - `ui/locales/es.js`: todo texto novo de tela ganha a versão em espanhol, como o resto do app.

## 7. Testes (viram arquivos em `test/`)

0. **Identificadores:**
   - repetido entre duas pessoas, entre dois clientes ou entre uma pessoa e um cliente é recusado, com sugestão livre;
   - formato errado e palavra reservada são recusados;
   - `suggestHandle` gera `luiz`, depois `luiz-costa`, depois `luiz-2`, e tira acentos (`joão` → `joao`);
   - a primeira carga dá identificador a quem não tem, sem repetir;
   - criar subconta pela importação do GHL ou por prospect nunca falha por causa do identificador;
   - trocar o identificador mantém as menções antigas apontando para a mesma pessoa.
1. **Gramática:**
   - as marcas válidas são reconhecidas, e sinal e tipo trocados viram texto;
   - a forma curta é convertida (`@luiz`, `#producao`, `#D-0012` no comentário), e `ana@soci.com` não vira menção;
   - um rótulo com `]` ou quebra de linha não é marca;
   - `mentionHtml` escapa `<script>` no rótulo e no texto ao redor.
2. **Conferência:**
   - id inexistente, cliente que a pessoa não abre e subconta na lixeira viram texto comum;
   - o rótulo é ajustado para o nome atual;
   - no comentário, uma pessoa sem a Produção na subconta vira texto.
3. **Cartões:**
   - cada tipo devolve os campos da tabela 5.3;
   - um Account User não recebe cartão de cliente, demanda ou post fora das subcontas dele;
   - pessoa, cliente e demanda não carregam estado de subconta (o teste conta as cargas do `store`).
4. **Aviso de menção:**
   - comentar com `@pessoa` põe na fila um aviso para ela;
   - não avisa quem comentou nem quem não tem a Produção;
   - uma lista `mentions` mandada pelo navegador é ignorada.
5. **Ferramentas do chat** (OpenAI simulada, como em `test/graao-chat-live.test.mjs`):
   - `criar_demanda` grava dono, pessoas, prazo no fuso e briefing;
   - nome ambíguo ou desconhecido devolve as opções e não cria nada;
   - sem a Produção ou com a subconta pausada, é recusado;
   - o cartão da ação fica salvo na mensagem;
   - a resposta salva tem as menções conferidas.
6. **Assistente local:** não cria nada e mostra pílulas nas mensagens do usuário.
7. **Telas** (no padrão de `test/production-ui.test.mjs`):
   - o painel da demanda desenha comentários com pílulas;
   - o chat desenha pílulas e esconde a marca incompleta no streaming.

## 8. Documentação (exigida pelo `CLAUDE.md`, no mesmo PR)

- **Artigo novo** `ia/pergunte-ao-graao.mdx`, seguindo `_modelo.mdx`:
  - o que o chat faz;
  - criar demandas pelo chat;
  - menções com `@` e `#`;
  - perguntas frequentes ("Por que a pílula virou texto?").
- **`marketing/producao.mdx`:** uma seção "Mencionar alguém num comentário", com o aviso.
- **`configuracoes/usuarios-e-permissoes.mdx` e `agencia/criar-subconta.mdx`:** o campo Identificador, para que serve e como trocar.
- **Novidades:** uma linha no topo de `comece-aqui/novidades.mdx`.
- **Prints** só da Agência Demo local, enviados com `npm run docs:midia -- enviar …` e conferidos com `verificar`.
- **Por último:** `npm run docs:secoes`, e o artigo novo marcado em `docs-site/cobertura.json`.

## 9. O que fica com quem constrói

- Os nomes finais das ferramentas, dos eventos, dos arquivos e das rotas, desde que fiquem consistentes.
- Os tons exatos das cores, conferidos com contraste AA nos dois temas.
- A rota para abrir um post direto no planejador a partir de outra página. Hoje a Produção abre o post com um botão escondido depois de mudar o hash (`ui/production.js:395`). Uma rota `#marketing/social/<postId>` resolve os dois casos.
- O desenho da camada espelhada atrás do `textarea`. A alternativa é um campo `contenteditable`, se a camada não acompanhar a rolagem e a quebra de linha.
- O tempo de cache dos cartões e do diretório.
