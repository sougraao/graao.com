# Produção, Fase 1: demandas, fluxos por tipo e Minhas demandas

Data: 30/11/2026. É a Fase 1 do roteiro de produção (itens F1 a F4 e V1). Este documento diz o que construir.

## 1. Para que serve

Hoje o graao publica posts, mas não organiza a produção deles: o post já nasce pronto no planejador social. Agências de social media trabalham com uma equipe (redação, design, revisão) e cada pessoa precisa saber o que é da sua vez, em todos os clientes, sem abrir subconta por subconta.

Esta entrega dá ao graao a produção:

- **demandas** que andam por etapas, com uma pessoa por etapa;
- **fluxos por tipo de trabalho**, definidos na agência e copiados para as subcontas;
- **Planejar o mês**, que cria as demandas de um cliente de uma vez;
- a página **Minhas demandas**, que junta todos os clientes.

Com isso a equipe interna da agência passa a trabalhar dentro do graao. A Fase 2 (cliente) vem em seguida, com a aprovação por link de qualquer demanda.

### Decisões do usuário (30/11/2026)

1. **A demanda é uma coisa nova**, ligada a um post quando o trabalho é um post. Ela não é o próprio post, porque a agência produz mais do que posts: logo, site, relatório, vídeo de anúncio.
2. **Um fluxo por tipo de trabalho** (Post, Vídeo, Site, Identidade visual…). Ficou de fora o fluxo único com etapas puladas.
3. **Uma pessoa por etapa.** A demanda passa de mão em mão sozinha. Ficou de fora a dupla fixa "responsáveis e editor".
4. **Planejar o mês já na Fase 1.** Sem isso, "Minhas demandas" começa vazia.
5. **A agência lê uma tabela de índice alimentada por fila** (abordagem A da seção 15).
6. **A Produção é uma ferramenta interna da agência.** Não depende do plano SaaS, e usuário de conta (cliente ou freelancer) só a vê com liberação explícita (seção 11.1).
7. **Avisos por pessoa, para a agência inteira.** A pessoa liga os avisos de produção uma vez e recebe os de todos os clientes (seção 9).

Vem de decisão anterior: a produção entra nos três planos. Em 30/11 o usuário decidiu que todas as ferramentas da subconta valem em todos os planos, sem outra restrição (`docs/superpowers/specs/2026-11-30-planos-agencia-design.md`, seção 5.4).

O usuário também recebeu e não corrigiu as propostas de 30/11: equipe padrão por cliente, dono da demanda, aviso por push, volta para a produção quando o cliente pede ajuste, Minhas demandas fora das subcontas, permissões da Fase 1 e a subconta "Interno" para o trabalho da própria agência.

## 2. Objetivos, não objetivos e o que seria fracasso

Objetivos:

1. A agência monta seus fluxos por tipo, partindo de dois modelos prontos, e eles valem em todas as subcontas.
2. Na subconta, a equipe cria demandas, uma a uma ou o mês inteiro, e as move entre etapas. Cada etapa tem uma pessoa.
3. Cada pessoa abre Minhas demandas e vê o que está na sua vez, de todos os clientes que acessa. A página fica rápida com 500 subcontas.
4. A demanda de post leva o conteúdo até o planejador social, usa o link de aprovação do cliente que já existe e se fecha sozinha quando o post é publicado.
5. Quem recebe a vez é avisado no celular.

Não objetivos (ficam para as fases seguintes do roteiro):

- Fase 2:
  - link de aprovação para demandas que não são post;
  - aba Temas;
  - vários aprovadores.
- Fase 3:
  - a tabela completa de capacidades por função;
  - squads, metas e "Ver como";
  - Kanban, Calendário e Painel da agência.
- Fase 4:
  - pacote mensal e virada de mês automáticos;
  - gatilhos de produção no motor de workflows;
  - aviso por WhatsApp para a equipe.
- Fase 5:
  - cronômetro e carga da equipe;
  - checklist com modelos e avaliação de qualidade;
  - projetos.
- Sem fase definida:
  - a subconta editar os fluxos;
  - a versão House;
  - @menção com aviso.

Seria fracasso, mesmo funcionando:

- Minhas demandas mostrar a alguém uma demanda de um cliente que essa pessoa não acessa.
- Demanda e post discordarem: um post publicado com a demanda aberta, ou uma demanda em "Publicado" sem post.
- Uma edição de fluxo na agência perder, esconder ou travar demandas em andamento.
- Planejar o mês criar demandas em dobro, por exemplo com dois cliques ou duas abas.
- O índice ficar errado sem jeito de refazer.
- Mexer numa demanda deixar lentas as outras ferramentas da subconta ou o painel da agência.
- Criar uma demanda pedir tanto preenchimento que a equipe desista. A equipe padrão existe para evitar isso.

## 3. Como as partes se encaixam

```
AGÊNCIA (documento da agência)
  productionFlows ──copiados em toda gravação──▶ cada subconta (cópia só de leitura)
  usuários (agency.users) + o dono ─────────────▶ lista de pessoas de cada subconta (servidor)

SUBCONTA (estado da subconta)
  demands ──────────── comandos demand-* ──────▶ productionOutbox (fila, escondida do navegador)
     │  ▲                                              │ flush em segundo plano (como ledger-flush.mjs)
     │  └── social-review / settle do post             ▼
     └── postId ──▶ socialPosts               TABELA go_production_index (Supabase / SQLite)
                                                       │
MINHAS DEMANDAS (qualquer pessoa logada) ◀─────────────┘ filtro: agência + subcontas que a pessoa acessa
```

O princípio:

- o dado do cliente mora na subconta;
- as regras (os fluxos) descem da agência;
- as visões que atravessam os clientes leem o índice e nunca abrem os estados das subcontas.

## 4. Fluxos (F2)

### 4.1 Dados

Os fluxos ficam no documento da agência, em `agency.productionFlows`:

```js
{ id, name, kind: 'post' | 'general', archived: false, updated,
  steps: [{ id, name, phase: 'todo' | 'doing' | 'approval' | 'done', days, marker: '' | 'client_approval' | 'scheduled' | 'published' }] }
```

- **Fases fixas**: A fazer (`todo`), Produzindo (`doing`), Aprovação (`approval`) e Pronto (`done`).
  - Quadros, contadores, o índice e as fases futuras do roteiro olham para a fase, nunca para o nome da etapa.
  - A agência pode renomear e reordenar etapas à vontade.
  - As fases cumprem o papel de "etapas protegidas": as que nada pode quebrar.
- **`days`**: quanto tempo a etapa leva, em dias corridos, de 0 a 60. O prazo de cada etapa sai dele (seção 5.3).
- **Marcas**, que só existem em fluxos `kind: 'post'`:
  - `client_approval`: ao entrar nesta etapa, o post vai para aprovação do cliente;
  - `scheduled`: o post está agendado;
  - `published`: o post foi publicado.
  - Um fluxo de post precisa ter, nesta ordem, uma etapa `scheduled` e por último uma `published`.
  - A etapa `client_approval` é opcional e, se existir, vem antes de `scheduled`.
  - Cada marca aparece no máximo uma vez.
- **Outras regras de validação**:
  - todo fluxo tem pelo menos duas etapas;
  - a primeira etapa não está em `done` e a última está;
  - nomes têm até 40 caracteres;
  - um fluxo tem no máximo 20 etapas;
  - uma agência tem no máximo 30 fluxos.
- O `id` da etapa é estável: renomear não muda o id.

### 4.2 Modelos prontos

Na primeira vez que a agência abre os fluxos, ou que uma subconta é criada sem fluxos na agência, o graao cria dois:

| Post para redes (`post`) | Fase | Dias | Marca |
|---|---|---|---|
| Pauta | A fazer | 1 | |
| Redação | Produzindo | 2 | |
| Design | Produzindo | 2 | |
| Revisão interna | Produzindo | 1 | |
| Aprovação do cliente | Aprovação | 2 | `client_approval` |
| Agendado | Pronto | 1 | `scheduled` |
| Publicado | Pronto | 0 | `published` |

| Demanda avulsa (`general`) | Fase | Dias |
|---|---|---|
| Briefing | A fazer | 1 |
| Produção | Produzindo | 3 |
| Revisão | Produzindo | 1 |
| Aprovação | Aprovação | 2 |
| Entregue | Pronto | 0 |

A agência duplica e adapta esses modelos para Vídeo, Site, Identidade visual e o que mais fizer.

### 4.3 Quem edita e onde

- Na agência, na nova tela **Fluxos de produção**, no grupo "Clientes" do menu. Só quem tem `settings` (Agency Owner e Agency Admin).
- São comandos da agência em `executeAgency` (`agency-model.mjs`):
  - `production-flow-save`, que cria ou edita;
  - `production-flow-duplicate`;
  - `production-flow-archive`;
  - `production-flow-delete`, que exclui de vez.
- Um fluxo arquivado não aparece para demandas novas, e as demandas que já o usam seguem nele.
- Excluir um fluxo apaga junto as demandas dele, abertas ou fechadas, em todas as subcontas, inclusive as da lixeira (mudança de 2026-12-01; antes a exclusão era recusada). O servidor conta as demandas antes de excluir (`flowDemands` em `server.mjs`); se houver alguma, responde 409 `FLOW_HAS_DEMANDS` dizendo quantas e em quais subcontas, e só exclui quando o comando traz `data.demands` igual à contagem atual. Aí tira as demandas das subcontas (`dropFlowDemands`, o mesmo caminho da exclusão de uma demanda: sai do índice e o post ligado fica sem a ligação) e só depois o fluxo da agência; a cópia de cada subconta sai junto com qualquer demanda criada no meio do caminho. Sem a contagem, a exclusão é recusada.

### 4.4 Cópia para as subcontas

É o mesmo padrão de `syncLabs` (`server.mjs:856`):

- toda gravação de fluxo copia `agency.productionFlows` inteiro para `s.productionFlows` de cada subconta;
- a criação de subconta (`createAccount`) também copia;
- a subconta nunca edita a cópia, e a cópia nunca volta para a agência.

Na mesma gravação, para cada subconta:

- **Etapa removida com demandas dentro**: a demanda vai para a etapa anterior mais próxima que ainda existe. Se não houver, vai para a primeira etapa. O histórico registra "etapa removida do fluxo".
- **Prazo das etapas mudou**: todas as demandas abertas daquele fluxo entram de novo na fila do índice (seção 7), porque o prazo de cada etapa mudou.

O documento da agência é gravado primeiro, e só depois as subcontas recebem a cópia. Hoje `syncLabs` roda dentro da requisição (`server.mjs:1202`). Com centenas de subcontas isso pode demorar, então quem constrói decide se a cópia passa para segundo plano (seção 14).

### 4.5 O que se pode mudar num fluxo em uso (decisão do Claude)

As regras não dependem de haver demandas no fluxo, porque saber isso exigiria abrir todas as subcontas:

- **Pode à vontade:** renomear o fluxo e as etapas, mudar os dias, mudar a fase de etapas sem marca, reordenar e acrescentar etapas sem marca, e remover etapas sem marca (com a regra de 4.4).
- **Não pode:** mudar o `kind` de um fluxo, acrescentar, remover ou trocar marcas, ou mudar a fase de uma etapa com marca. A tela explica o caminho: duplicar o fluxo, ajustar a cópia e arquivar o antigo. As demandas que já estão no antigo terminam nele.
- A ordem continua valendo depois de reordenar: `client_approval` antes de `scheduled` e `published` no fim. Uma reordenação que quebre isso é recusada.

## 5. Demandas (F1)

### 5.1 Dados

A coleção é `demands`, na subconta:

```js
{ id, code,                 // code: "D-0001", sequencial por subconta (s.demandSeq)
  title, flowId, stepId,
  owner,                    // id da pessoa dona (seção 6)
  people: { [stepId]: personId },  // pessoa por etapa; vazio = o dono
  due,                      // ISO: data e hora de publicação (post; segue o scheduleDate do post) ou de entrega (avulsa)
  briefing,                 // texto, até 5.000 caracteres
  files: [],                // mesmo formato de socialPosts.media: { type, fileId | url, name }; referências e brutos
  postId,                   // post ligado, criado junto com a demanda nos fluxos de post (seção 5.4)
  postFailed: false,
  comments: [{ id, by, at, text, source: 'team' | 'client' }],   // até 100 (5.1.1)
  history:  [{ at, by, from, to, note }],                        // até 100 (5.1.1)
  batchId,                  // Planejar o mês (seção 8)
  created, updated, createdBy, closedAt }
```

- `stepId` sempre aponta para uma etapa do fluxo da demanda. A fase vem da etapa.
- Arquivos usam a Mídia que já existe. Excluir um arquivo da Mídia tira a referência da demanda, como já acontece com os posts (`social-model.mjs:147`).
- A demanda não guarda texto, legenda nem mídia do post: isso mora no post desde o começo (5.4).

### 5.1.1 Limites e retenção (decisão do Claude)

O estado da subconta é um documento só, carregado a cada pedido, então as demandas precisam de teto:

- comentários: até 100 por demanda; histórico: até 100 entradas. Os mais antigos saem;
- até 3.000 demandas por subconta, como os posts (`social-model.mjs:216`). Passando disso, as demandas fechadas mais antigas são apagadas primeiro, e as linhas delas saem do índice. Se todas estiverem abertas, criar é recusado com mensagem clara;
- demanda fechada há mais de 180 dias fica só com os últimos 10 comentários e as últimas 10 entradas de histórico. O resto se mantém.

### 5.2 Comandos

Os comandos vivem num `production-model.mjs` novo, ligado ao despacho de comandos de `model.mjs` como o `socialCommand`:

| Comando | Faz |
|---|---|
| `demand-save` | Cria ou edita título, fluxo (só enquanto a demanda está na primeira etapa e, em fluxo de post, só para outro fluxo de post), dono, pessoas, prazo, briefing e arquivos. Nos fluxos de post, criar a demanda cria também o post em rascunho, e mudar o `due` reagenda o rascunho |
| `demand-move` | Move para uma etapa (avançar, voltar ou pular), com nota opcional. Aplica as regras de post (5.4) |
| `demand-comment` | Comenta |
| `demand-delete` | Exclui, depois de confirmar. Só o dono da demanda ou um administrador. O post ligado fica e só perde a ligação |
| `demand-plan` | Planejar o mês (seção 8) |
| `production-team-save` | Equipe padrão da subconta (seção 6.2) |

Todo comando que muda uma demanda grava no histórico, atualiza `updated` e põe a demanda na fila do índice.

### 5.3 Prazos

- O prazo de uma etapa é `due` menos a soma dos `days` das etapas que vêm depois dela. Dias corridos, no fuso da subconta.
  - Com o fluxo "Post para redes" e `due` em 15/12:
    - Publicado e Agendado: 15/12;
    - Aprovação do cliente: 14/12;
    - Revisão interna: 12/12;
    - Design: 11/12;
    - Redação: 09/12;
    - Pauta: 07/12.
- Uma demanda está **atrasada** quando o prazo da etapa atual já passou e a fase não é `done`.
- Na Fase 1 o prazo de cada etapa é sempre calculado e não se edita na mão. O que se edita é o `due` da demanda.

### 5.4 Ligação com o post

Vale só para fluxos `kind: 'post'`. Decisão do Claude, que muda o que foi dito na conversa ("o post nasce na hora de agendar"): **o post nasce junto com a demanda, em rascunho, e o conteúdo mora só no post.** A demanda nunca copia texto nem mídia. Isso acaba com as duas cópias do mesmo conteúdo e dá à demanda o editor completo do planejador (texto por rede, TikTok, Reels, Stories, primeiro comentário).

**Nascimento.** Criar uma demanda de post (uma a uma ou por Planejar o mês) cria o `socialPost` com:

- `status: 'draft'`, `source: 'demand'`, `demandId` e `scheduleDate = due`;
- `accountIds` vindos de Planejar o mês, ou vazios;
- `needsApproval: true` quando o fluxo tem `client_approval`.

O rascunho não passa pela validação de post (`social-model.mjs:91`), então pode nascer vazio. Ele aparece no calendário do planejador como rascunho, na data certa, e não é publicado (`claimDue` só pega `scheduled`).

**O painel da demanda** mostra a prévia do post e o botão **Editar post**, que abre o editor do planejador. A demanda não tem editor de conteúdo próprio.

**A demanda move, o post acompanha** (`demand-move`):

| Mover para | Efeito no post |
|---|---|
| Etapa antes das marcas, saindo de uma etapa com marca | O post volta para `draft`: sai do link do cliente e da agenda |
| `client_approval` | O post passa pelo mesmo caminho de `social-post` agendando com aprovação: valida (`postIssues`, data no futuro) e vira `in_review`. Se não passa, o movimento é recusado com a lista do que falta ("TikTok: escolha a privacidade"). O post aparece no link do cliente que já existe (`approvalView`, `server.mjs:1511`) |
| `scheduled`, saindo de `client_approval` com o post `in_review` | É a equipe aprovando pelo cliente (quando ele aprovou pelo WhatsApp, por exemplo): roda `social-review` aprovado com autor "{nome} (equipe)", e o histórico registra |
| `scheduled`, vindo de antes (pulando a aprovação, ou fluxo sem `client_approval`) | Valida e vira `scheduled`. O histórico registra "aprovação do cliente pulada" quando o fluxo tinha a etapa |
| `published` | Recusado. Só a publicação real fecha a demanda |
| Qualquer etapa, com a demanda já em `published` | Recusado. A demanda está fechada |

**O post muda, a demanda acompanha.** Uma função de `production-model.mjs`, `reconcileDemand(s, postId, evento)`, roda no fim de todo comando `social-*` que mexe num post com `demandId` (`social-post`, `social-reschedule`, `social-review`, `social-account-remove`, `social-delete`, `social-bulk-delete`, `social-retry`) e no `settle`. Ela roda dentro da mesma mudança de estado, para nunca deixar um sem o outro:

| O post ficou | A demanda |
|---|---|
| `in_review` | Vai para `client_approval`, se o fluxo tiver. Se não tiver, fica onde está |
| `scheduled` | Vai para `scheduled` |
| `draft`, estando a demanda numa etapa com marca | Volta para a última etapa `doing` antes das marcas. Se foi o cliente pedindo ajuste, a nota vira comentário com `source: 'client'`, e a pessoa daquela etapa e o dono são avisados |
| `published` | Vai para `published` e ganha `closedAt` |
| `failed` | Fica em `scheduled`, com `postFailed: true`, e o dono é avisado. Um `social-retry` que publica leva a demanda para `published` |
| Excluído | Perde `postId` e, se estava numa etapa com marca, volta para a última `doing`, com nota no histórico. O painel oferece **Criar post de novo** (um rascunho novo) |
| `scheduleDate` mudou | `due` passa a ser o `scheduleDate`, e a demanda volta para a fila do índice |

Mais três regras:

- `demand-move` muda o post por funções internas marcadas para não disparar `reconcileDemand` de volta.
- `social-post` recusa recorrência num post com `demandId`.
- Na Fase 1, um post com `demandId` também pode ser editado direto no planejador. As tabelas acima mantêm os dois combinando.

Para fluxos `general`, a etapa de aprovação é marcada pela equipe depois de falar com o cliente. O link para esses fluxos vem na Fase 2.

## 6. Pessoas

### 6.1 Quem é pessoa

- **Os usuários da agência** (`agency.users`), pelo `id`.
- **O dono da agência**, com o id fixo `owner`. Hoje o dono entra pela sessão e não tem linha em `agency.users` (`agency-model.mjs:1113`, `server.mjs:730`).
- **As pessoas de uma subconta** são o dono, os usuários com função de agência e os usuários de conta que têm a subconta em `accounts`, sempre filtrados por quem tem Produção ali (11.1). A subconta não conhece os usuários da agência, então o servidor entrega essa lista num endpoint novo, `GET /api/production/<workspace>/people`, com `{ id, name, role }`. O nome do dono é `agency.profile.name` ou o nome da sessão.
- **Freelancer**: é um usuário de conta com acesso só aos clientes dele e a caixa "Acessa a Produção" marcada. Não há papel novo.

### 6.2 Equipe padrão

- O dado é `s.productionTeam = { owner: personId, flows: { [flowId]: { [stepId]: personId } } }`.
- Fica na tela Produção → **Equipe**, e é preenchida uma vez por cliente.
- Toda demanda nova copia a equipe padrão do seu fluxo para `people`, e o `owner` da equipe vira o dono. Se a equipe não tiver dono, o dono é quem criou a demanda.
- Mudar a equipe padrão não mexe nas demandas que já existem.

### 6.3 De quem é a vez

- A pessoa da vez é `people[stepId]` ou, se estiver vazio, o dono.
- Na fase `done` não há pessoa da vez.
- **Pessoa que perdeu o acesso** (removida da agência, desativada ou sem a subconta em `accounts`):
  - ao ler, a vez cai para o dono;
  - a mudança de usuários ou de acessos na agência põe na fila do índice as demandas abertas das subcontas afetadas.

## 7. Índice de produção (F3)

### 7.1 Tabela

`go_production_index`:

| Coluna | Tipo |
|---|---|
| `key` | `text`, chave primária, `${workspaceId}:${demandId}` |
| `agency_id`, `workspace_id`, `demand_id`, `code`, `title` | `text` |
| `flow_id`, `flow_name`, `kind`, `step_id`, `step_name`, `phase` | `text` |
| `person_id` | `text`, a pessoa da vez já resolvida (6.3); vazio na fase `done` |
| `owner_id` | `text` |
| `step_due`, `due` | `timestamptz` (SQLite: texto ISO) |
| `post_status` | `text`, vazio quando não há post |
| `closed_at`, `updated_at` | `timestamptz` |

Índices:

- `(agency_id, person_id, phase, step_due)`;
- `(agency_id, owner_id, phase, step_due)`;
- `(workspace_id)`.

Diferente do livro de cobrança, esta tabela **muda**: ela recebe `upsert` por `key` e apaga linhas. Por isso não leva os gatilhos de imutável.

Onde mexer:

- migração nova em `supabase/migrations/`;
- política em `supabase/provision-storage.sql`;
- esquema SQLite em `storage.mjs`;
- `optionalTable('production index', 'production_unavailable')`.

Métodos novos do `store`:

- `productionUpsert(rows)`;
- `productionRemove(keys)`;
- `productionReplace(workspaceId, rows)`, que apaga e grava a subconta inteira, para refazer o índice;
- `productionList({ agencyId, workspaceIds, personId | ownerId, open, limit, after })`.

O nome do cliente não fica na tabela. Ele vem de `listWorkspaces` na hora da leitura, então renomear uma subconta não pede reindexação.

### 7.2 Fila e envio

- **A fila:** `s.productionOutbox = [{ demandId, at }]`, com um item por demanda; entrar de novo só atualiza o `at`. Uma demanda excluída entra na fila do mesmo jeito.
- **O envio:** um `production-flush.mjs` copia o desenho de `ledger-flush.mjs`.
  - O `watchProduction(store, later)` embrulha o `change` e dispara o envio quando sobra fila.
  - O envio é serializado por documento e manda lotes de 200.
  - Ele lê a demanda **no estado atual**, na hora do envio. Se ela existe, vira `upsert`; se não existe mais, vira `remove`.
  - Só sai da fila o item cujo `at` não mudou desde a leitura.
  - Se a tabela não está disponível (`production_unavailable`), o erro vai para o log e a fila fica para a próxima vez.
- **O cron** de cada subconta (`server.mjs` ~2185) também esvazia a fila, como faz com o livro.
- **O navegador não vê a fila.** `productionOutbox` fica escondido em `workspaceView`, como `ledgerOutbox`.

### 7.3 Refazer o índice

- É um botão de administrador em Fluxos de produção, **Refazer índice**.
- Ele roda `productionReplace` subconta por subconta, em segundo plano, e grava auditoria.
- Também roda sozinho quando uma subconta é encerrada (apaga as linhas) ou reativada.

### 7.4 Segurança da leitura

Toda leitura do índice filtra `agency_id = who.agencyId` e `workspace_id IN (subcontas em que a pessoa tem Produção)`. Essa lista sai só do documento da agência, sem abrir estados: as subcontas de `who.accounts` (ou todas, quando é nulo), ativas, em que `effectiveAccess(agency, who, id)` libera o módulo `production` pela regra de 11.1. O filtro vale mesmo quando `person_id` é a própria pessoa, e isso cobre o primeiro "seria fracasso".

A lista de pessoas de uma subconta (6.1) usa a mesma regra: só aparece quem tem Produção naquela subconta.

## 8. Planejar o mês

O botão **Planejar o mês** fica na tela Produção da subconta.

1. A pessoa escolhe:
   - o mês;
   - o fluxo, com o de post já marcado;
   - os dias, por dia da semana ("terças e quintas") ou clicando datas no calendário do mês;
   - o horário de publicação (padrão 10:00, no fuso da subconta);
   - as redes, quando o fluxo é de post;
   - o título base. O padrão é "Post {n} · {dd/mm}", e a pessoa pode editar cada título na prévia.
2. A **prévia** lista as demandas que serão criadas, com título, data e a pessoa de cada etapa (da equipe padrão). Ela avisa quantas demandas daquele cliente já existem no mês, para evitar duplicar sem querer.
3. **Criar** manda um único `demand-plan` com um `batchId` gerado na tela. Repetir o mesmo `batchId` não cria nada de novo, o que cobre o duplo clique e as duas abas.

Regras:

- no máximo 62 demandas por vez;
- datas no passado ficam de fora, com aviso;
- toda demanda nasce na primeira etapa, com a equipe padrão;
- nos fluxos de post, cada demanda nasce com o seu post em rascunho, nas redes escolhidas e na data de publicação. O calendário do planejador já mostra o mês planejado.

## 9. Avisos

- **Quando avisa:**
  - uma demanda criada ou movida tem uma pessoa da vez nova, diferente de quem fez a ação;
  - o cliente pediu ajuste (avisa a pessoa da etapa e o dono);
  - a publicação falhou (avisa o dono).
- **Como avisa (decisão do usuário, 30/11): uma inscrição por pessoa, valendo para a agência inteira.** Hoje as inscrições de push ficam em cada subconta e exigem o módulo Conversas (`routes/push.mjs:16`). Quem atende 40 clientes teria de ligar 40 vezes. Por isso:
  - **Inscrição:** em Minhas demandas, o botão **Receber avisos de produção neste aparelho** usa o mesmo web push (`web-push.mjs`, chave pública de `/api/push/key`). As rotas novas são `POST /api/production/push/subscribe` e `.../unsubscribe`. Elas exigem só uma pessoa logada da agência, e não um módulo de subconta.
  - **Onde fica:** `agency.productionPush = [{ id, personId, endpoint, p256dh, auth, created }]`, no documento da agência. Cada aparelho (`endpoint`) aparece uma vez. Há no máximo 5 aparelhos por pessoa, ficando os mais novos, e 1.000 no total. O dono usa `personId: 'owner'`. O navegador não vê essa lista, e ela fica fora de `publicAgency`.
  - **Envio:** a subconta põe o aviso na sua fila de saída (`workflowOutbox`, com `kind: 'production-push'`, `personId`, `title`, `body` e `url`). O processador que já envia push (`server.mjs:1847`) lê os aparelhos da pessoa no documento da agência e manda. Antes de mandar, ele confere se a pessoa ainda tem Produção naquela subconta (11.1). Um aparelho que o serviço de push dá como sumido (404 ou 410) sai da lista.
  - **Sem aviso em dobro:** as inscrições de push que já existem em cada subconta continuam só para mensagens e não recebem avisos de produção.
- **O texto:** "Sua vez: {título} ({cliente}) · {etapa}, prazo {dd/mm}". O link abre a demanda.
- **O sino** da subconta, que hoje só conta mensagens (`ui/app.js:889`), passa a mostrar também "N demandas na sua vez neste cliente" e um link para Minhas demandas.
- **Sem WhatsApp e sem e-mail para a equipe na Fase 1.**

## 10. Minhas demandas (V1)

- **API:** `GET /api/production/mine?tab=turn|owner&client=&after=` lê só o índice, com o filtro da seção 7.4.
- **Onde fica:** no menu da agência, grupo "Início", logo depois de "Painel da agência". Também precisa ser alcançável por um usuário de conta, que talvez não abra o painel da agência. Nesse caso, entra um link no cabeçalho da subconta (seção 14).
- **Abas:**
  - **Na minha vez**: `person_id` = eu, fase diferente de `done`;
  - **Sou dono**: `owner_id` = eu, fase diferente de `done`.
- **Contadores:** Atrasadas, Para hoje, Próximos 7 dias, Todas. Clicar num contador filtra a lista.
- **Lista:** agrupada por prazo da etapa (Atrasadas, Hoje, Esta semana, Depois). Cada linha mostra código, título, cliente, etapa, prazo da etapa e, quando houver, o status do post. Clicar abre a demanda na subconta (`/app?…#production/<id>`, conforme o roteamento da subconta).
- **Filtro:** por cliente.
- **No celular:** a lista vira cartões, um por demanda.

## 11. Tela Produção na subconta (F4)

### 11.1 Módulo e permissões

- **O módulo** `production` ("Produção") entra em `subAccountModules` (`ui/agency-data.js:23`) e em `moduleOfRecord` (a coleção `demands`).
  - Em `authorization.mjs`, `readModules` ganha `demands`, `productionFlows` e `productionTeam`.
  - `commandModules` ganha os comandos `demand-*` e `production-team-save`.
- **Quem vê (decisão do usuário, 30/11): a Produção é uma ferramenta interna da agência.**
  - **Não depende do plano SaaS da subconta.** `effectiveAccess` (`authorization.mjs:89`) não corta `production` pela lista de módulos do plano (`agency.plans[].modules`). Um plano SaaS montado antes da Produção não a esconde da equipe.
  - **Funções de agência** (Agency Owner, Agency Admin e Agency User) seguem a regra de sempre. Com `inherit` ou `unspecified`, veem na hora. Com `restricted`, só veem depois que um administrador marca Produção para a pessoa. Nada é ligado sozinho para quem já está restrito.
  - **Funções de conta** (Account Admin e Account User), que podem ser o próprio cliente ou um freelancer, **nunca recebem a Produção por herança**. Só a recebem quando um administrador marca a caixa nova **Acessa a Produção** no cadastro da pessoa (`user.production === true`), qualquer que seja o `permissionMode`. Essa caixa só aparece para funções de conta.
  - O cliente continua aprovando pelo link, sem ver o quadro interno.
  - A mesma regra vale para tudo: a tela, os comandos, a leitura das coleções, Minhas demandas (7.4), a lista de pessoas (6.1) e os avisos (9).
- **O que cada um pode:**
  - **Criar, editar, mover e comentar:** quem tem escrita em `production`. A Fase 1 não restringe quem move qual etapa.
  - **Excluir demanda:** o dono da demanda ou um administrador (Agency Owner, Agency Admin e Account Admin).
  - **Equipe padrão:** quem tem escrita em `production`.
  - **Fluxos:** só na agência (4.3).

### 11.2 Telas

- **Quadro:**
  - um fluxo por vez, escolhido num seletor, com uma coluna por etapa;
  - arrastar uma demanda chama `demand-move`;
  - as colunas com marca de post mostram um ícone, e a coluna Publicado não aceita que se solte uma demanda nela.
- **Lista:** todos os fluxos, agrupados por fase, com filtros por pessoa, fluxo e atraso.
- **Equipe:** a equipe padrão, com uma linha por fluxo e uma coluna por etapa.
- **A demanda** abre num painel lateral, que vira tela cheia no celular, e mostra:
  - o código, o título, o fluxo e a etapa;
  - os botões "Avançar para {próxima}" e "Voltar";
  - as pessoas por etapa e o dono;
  - o `due` e o prazo da etapa;
  - o briefing;
  - nos fluxos de post, a prévia do post com "Editar post" (e o aviso quando a publicação falhou);
  - os arquivos;
  - os comentários;
  - o histórico.
- **Visual:** o padrão do app, com a paleta do graao (laranja `#FF6B1A`, brasa `#C2410C`, neon `#1FE5F0`, fundos cinza neutro) e o escuro como padrão.

### 11.3 Tela da agência: Fluxos de produção

- Uma lista de fluxos, com os botões Novo a partir de modelo, Duplicar, Arquivar e Excluir.
- O editor de etapas tem nome, fase, dias e marca, e permite reordenar arrastando.
- O botão Refazer índice também fica nesta tela.

### 11.4 Trabalho interno da agência

O trabalho da própria agência vai numa subconta comum, criada por ela, sugerida com o nome "Interno". Não há código especial: é uma subconta como as outras. A Ajuda explica isso no artigo.

## 12. Documentação (exigida pelo `CLAUDE.md`, no mesmo PR)

- **Artigos** novos, seguindo `docs-site/src/content/docs/_modelo.mdx`:
  - `marketing/producao.mdx`: demandas, quadro, equipe padrão, Planejar o mês, ligação com o post e aprovação;
  - `agencia/fluxos-de-producao.mdx`;
  - `agencia/minhas-demandas.mdx`.
- **Novidades:** uma linha no topo de `comece-aqui/novidades.mdx`.
- **Prints** só da Agência Demo local, enviados com `npm run docs:midia -- enviar …` e conferidos com `verificar`.
- **Por último**, rodar `npm run docs:secoes` e marcar os três artigos em `docs-site/cobertura.json`.

## 13. Critérios de aceite (viram testes em `test/`)

1. Os modelos prontos são criados uma vez e aparecem em todas as subcontas, inclusive numa subconta criada depois.
2. Fluxo inválido é recusado:
   - sem `published` no fim de um fluxo de post;
   - marca repetida;
   - primeira etapa em `done`.
3. Renomear uma etapa mantém as demandas nela. Remover uma etapa move as demandas para a anterior, com histórico. Arquivar um fluxo mantém as demandas andando. Mudar o `kind` ou mexer em marcas de um fluxo salvo é recusado (4.5).
3a. Com 3.000 demandas, criar outra apaga a fechada mais antiga (e a linha do índice). Com todas abertas, é recusado.
4. Uma demanda nova recebe a equipe padrão. Uma etapa sem pessoa cai para o dono. Uma pessoa sem acesso cai para o dono.
5. Prazos por etapa batem com o exemplo de 5.3. A demanda atrasada aparece em Atrasadas.
6. Post, pela demanda:
   - criar a demanda cria o post em rascunho, com `demandId` e `scheduleDate = due`;
   - entrar em `client_approval` valida e põe o post `in_review`, que aparece no link do cliente. Post incompleto recusa o movimento com a lista do que falta;
   - mover de `client_approval` para `scheduled` aprova em nome da equipe;
   - voltar para antes das marcas põe o post em `draft` e o tira do link e da agenda;
   - mover para `published` na mão, ou mover uma demanda fechada, é recusado.
7. Post, pelo planejador:
   - aprovar leva a demanda para `scheduled`; rejeitar a leva de volta para a última `doing`, com comentário do cliente;
   - publicar fecha a demanda; uma falha marca `postFailed`, e um `social-retry` que publica fecha a demanda;
   - reagendar muda o `due`; tirar a conta (`social-account-remove`) ou salvar como rascunho devolve a demanda para a produção;
   - excluir o post (um ou vários) desfaz a ligação; excluir a demanda mantém o post;
   - recorrência num post com `demandId` é recusada.
8. `demand-plan` com o mesmo `batchId` duas vezes cria uma vez só. Datas passadas ficam de fora. Mais de 62 é recusado.
9. Índice:
   - criar, mover e excluir refletem na tabela, em SQLite e no Supabase (com o cliente HTTP falso dos testes atuais);
   - com a tabela fora do ar, a fila sobrevive e o envio seguinte completa;
   - Refazer índice reconstrói a tabela a partir dos estados.
10. Minhas demandas:
    - um usuário de conta não vê linhas de subcontas fora de `accounts`, nem quando é a pessoa da vez;
    - os contadores e a aba "Sou dono" batem.
11. Permissões:
    - sem o módulo `production`, o usuário não lê nem muda demandas;
    - excluir uma demanda é recusado para quem não é dono nem administrador;
    - editar um fluxo é recusado para quem não é administrador da agência.
11a. Um plano SaaS com lista de módulos sem `production` não esconde a Produção da equipe da agência. Um Account User com `inherit` não vê a Produção. Com a caixa "Acessa a Produção" marcada, vê, e só nas subcontas de `accounts`.
12. Avisos:
    - o push sai para os aparelhos da pessoa da vez nova, em todas as subcontas, com uma inscrição só;
    - não sai para quem fez a ação;
    - chega ao dono (`personId: 'owner'`);
    - não sai para quem perdeu a Produção naquela subconta;
    - aparelho sumido (410) sai da lista;
    - a inscrição de mensagens da subconta não recebe avisos de produção.

## 14. O que fica com quem constrói

- Os nomes finais de coleções, comandos, arquivos e rotas. Os deste documento são sugestão, desde que fiquem consistentes.
- Como encaixar `production-model.mjs` no despacho de `model.mjs` e nas listas de coleções (`model.mjs:77` e `:106`).
- Onde um usuário de conta cai ao entrar no graao, e portanto onde ele encontra Minhas demandas: no menu da agência, no cabeçalho da subconta ou nos dois.
- Os componentes de tela: reaproveitar o quadro (`.kanban`) e os painéis que o app já tem.
- Se a cópia de fluxos para as subcontas roda dentro da requisição (como `syncLabs` hoje) ou em segundo plano. No segundo caso, cabe a quem constrói evitar que duas gravações seguidas se atropelem.
- A paginação de `productionList` (cursor por `step_due|key`, como em `ledgerList`).

## 15. Abordagens consideradas

**Como a agência enxerga as demandas de todos os clientes:**

- **A. Tabela de índice com fila. Escolhida.**
  - Escala para centenas de subcontas.
  - Serve depois ao Kanban, ao Calendário, à carga e às metas da agência.
  - Repete um padrão que já roda no graao (`ledger-flush.mjs`).
  - Custa uma tabela e uma migração novas, o comando de refazer e alguns segundos de atraso.
- **B. Resumo dentro do documento da agência.**
  - Sai mais rápido.
  - Mas qualquer mudança em qualquer cliente regrava o documento da agência inteiro: com a equipe trabalhando ao mesmo tempo, vira fila e lentidão.
- **C. Ler as subcontas na hora** (como `brandWorkspaces`, `server.mjs:842`).
  - Não pede nada novo.
  - Mas carrega o estado inteiro de cada subconta, Mídia incluída: lento com 30 clientes, inviável com 100.

**O que é uma demanda:**

- **Coisa nova ligada ao post. Escolhida.** Cobre o trabalho que não é post.
- **O próprio post com etapas.** Evitava manter dois em sincronia, mas só cobria redes sociais e misturava produção com publicação.

**Fluxo:**

- **Um por tipo. Escolhido.**
- **Um só com etapas puladas.** Era mais simples, mas exigia uma lista longa de etapas e marcar à mão o que pular.

**Pessoas:**

- **Uma por etapa, com equipe padrão por cliente. Escolhida.**
- **Dupla responsável e editor.** O campo "editor" só cabe uma pessoa, e não comporta redação, design e revisão.

**Criação:**

- **Planejar o mês já na Fase 1. Escolhido.**
- **Uma por uma.** Saía mais rápido, mas a equipe desistiria por causa do trabalho manual.
