# Produção de agência, ponta a ponta: plano mestre (Fases 2 a 7)

Data: 16/12/2026. Continua `docs/superpowers/specs/2026-11-30-producao-fase1-design.md` (Fase 1, já no `main`). Este documento junta o que o graao já tem, o que falta para a agência rodar toda a produção dentro dele (do pedido ao post publicado e medido) e a arquitetura de dados que liga tudo com segurança. Cada fase vira, na hora de construir, um desenho e um plano próprios em `docs/superpowers/`, com testes primeiro.

## 1. O fluxo que queremos

```
Cliente contrata pacote ─▶ Virada do mês cria as demandas ─▶ Temas aprovados pelo cliente (opcional)
        │                                                          │
        ▼                                                          ▼
Roteiros / copy ─▶ Design ─▶ Revisão interna ─▶ Link de aprovação ─▶ Cliente aprova / pede ajuste (por tipo)
                                                     │                    │            │
                                                     │                    │            └─▶ volta para a etapa de produção, avisa quem faz
                                                     │                    ▼
                                                     │             Agenda sozinho (data + rede conectada) ─▶ Publica ─▶ Fecha a demanda
                                                     ▼                                                              │
                                         Automações, avisos, WhatsApp ao cliente                 Metas, ranking, painel, relatório, margem
```

Toda seta acima já existe pela metade no graao. O plano fecha as metades.

## 2. O que o graao já tem (conferido no código em 16/12)

| Área | Onde | Situação |
|---|---|---|
| Demandas com etapas, uma pessoa por etapa, prazos calculados, histórico, comentários com @, checklist | `production-model.mjs`, `ui/production.js` | Pronto (Fase 1) |
| Fluxos por tipo na agência, copiados para as subcontas, com fases e marcas protegidas | `agency.productionFlows`, `applyFlows` | Pronto |
| Índice de produção com fila e envio | `go_production_index`, `production-flush.mjs` | Pronto |
| Minhas demandas (todos os clientes), avisos de produção por push, Planejar o mês | `ui/production-agency.js`, `routes/production.mjs` | Pronto |
| Pergunte ao Graao cria e consulta demandas | `mcp-tools.mjs`, `graao-chat-tools.mjs` | Pronto |
| Demanda de post ligada ao post; post e demanda andam juntos | `reconcileDemands` | Pronto |
| **Link de aprovação**: uma página por subconta com os posts `in_review`, aprovar ou pedir ajuste com nome | `/aprovar/<subconta>#token`, `approvalView`, `ui/social-approve.js` | **Básico**: sem feed, sem post único, sem demanda que não é post, sem vários aprovadores, sem idioma, sem tipo de ajuste |
| Link para o cliente conectar as redes sem passar senha | `/social-connect/<subconta>`, `validateInvite` | Pronto |
| Portal do cliente com login por link mágico | `client-portal.mjs` | Pronto (cursos, comunidades, ofertas); **sem produção** |
| Links públicos de relatório, apresentação, grupo de marcas | `routes/shares.mjs`, `report-share.mjs` | Pronto |
| Brand boards, IA de conteúdo, base de conhecimento, Prancheta | `brand-model.mjs`, `content-ai.mjs`, `knowledge-index.mjs` | Pronto |
| WhatsApp que envia de verdade, publicação em 7+ redes, white label, SaaS, CRM, agenda, formulários, documentos com assinatura | vários | Pronto (o graao à frente) |
| Funções: 5 papéis + módulos por pessoa | `authorization.mjs`, `userAccess` | **Parcial**: sem capacidades finas; membro da agência vê todas as subcontas |

Ramos abertos que mexem na Produção e entram antes desta obra (Fase 0): `feat/conteudo-na-producao` (conteúdo automático nas demandas), `feat/calendario-unificado` (remarcar num lugar só), `feat/design-na-subconta` (Prancheta e Apresentações na subconta), `feat/automacoes-saude-e-regras` (este ramo).

## 3. O que falta, por área

Legenda: **F** falta, **P** parcial, fase entre parênteses.

**Aprovação pelo cliente (Fase 2)**
- F Gerador de link com escopo: um post, uma demanda (qualquer fluxo), o mês (feed), os temas do mês.
- F Página do cliente como um feed: grade, cabeçalho de perfil (real ou simulado), abas Feed, Stories, Temas e filtros por situação (Todas, Produção, Aprovação, Aprovado, Publicado).
- F Ajuste com tipo (conteúdo, data e horário, design) e comentário por post; aprovar tudo; anterior e próximo.
- F Vários aprovadores (2 a 8) com rodadas: quem aprovou não repete depois de um ajuste.
- F Idioma do link (pt, es, en), tema claro e escuro, baixar mídia.
- F Post só com copy (sem arte ainda) aparece e pode ser aprovado.
- F Marca "Enviado ao cliente" automática; aviso de aprovação depois do horário.
- F Respostas dos clientes em Minhas demandas; aprovação também no Portal do cliente.
- P Aprovou → agenda sozinho (já acontece para post `in_review`; falta para demanda geral e para o fim de rodada com vários aprovadores).

**Documentos aprováveis e hub (Fase 3)**
- F Link único do cliente (uma página, um botão por item compartilhado).
- F Brand board aprovável por link (aprovar, pedir ajuste; editar volta para aguardando).
- F Roteiros e planejamento como documento aprovável: aprovar, pedir ajuste, sugerir texto (diff), aceitar ou recusar; "enviar para o mês" cria as demandas.
- F Planejamento anual por cliente com ideias que viram demandas.
- P Briefing por link (há formulários; falta o formulário de briefing ligado à subconta e lido pela IA).

**Equipe (Fase 4)**
- F Capacidades por função (publicar, aprovar pelo cliente, gerar link, criar e excluir, usar IA, mudar etapa, atribuir, ver financeiro, ver relatório da equipe).
- F Membro da agência restrito a subcontas; parceiro externo só com Produção.
- F Squads, metas por pessoa e mês, avaliação de qualidade ao fechar, "Ver como", limite de IA por pessoa.

**Visões da agência (Fase 5)**
- F Quadro (Kanban) da agência, calendário da agência, painel de produção (meta, ritmo, ranking, lead time, retrabalho, qualidade, travados), relatório da equipe exportável.
- P Minhas demandas: faltam Minha semana, Por etapa, Por prazo, filtros salvos, resumo do dia pelo Graao.

**Rotinas e automações (Fase 6)**
- F Pacote contratado por subconta e virada do mês automática.
- F Gatilhos e ações de produção no motor de workflows e modelos prontos.
- F Check-in semanal que envia pelo WhatsApp da subconta.

**Profundidade (Fase 7)**
- F Cronômetro, carga da equipe, margem por cliente.
- F Projetos com modelos (prazos relativos a uma data principal).
- F Briefing com regras contáveis conferidas por código na IA.
- F Importar demandas em lote (planilha, texto colado, PDF) com IA.
- F Modo gravação (embaça dados), primeiros passos, notas pessoais.

Fica de fora deste plano: seleção de fotos para fotógrafos, versão para equipe interna de empresa, programa de níveis e fórum. O graao já cobre vendas, financeiro, formulários com pontuação, contratos e agenda por outros módulos; o plano só os liga à produção.

## 4. Arquitetura de dados

### 4.1 O princípio (mantido da Fase 1)

1. **O dado do cliente mora na subconta.** Demandas, aprovações, documentos aprováveis, pacote, tempo gasto.
2. **Gente e regras moram na agência.** Pessoas, capacidades, squads, metas, fluxos, modelos, padrões de aprovação.
3. **Visões que atravessam clientes leem tabelas de índice**, alimentadas por fila (`*Outbox` → flush), nunca abrem os estados das subcontas.
4. **Segredos ficam fora do estado que o navegador recebe**: em linhas próprias (`approval-<subconta>`, como `social-<subconta>` faz hoje) ou em campos escondidos por `workspaceView`.
5. **Página pública é montada no servidor** com uma lista fechada de campos. O navegador do cliente nunca recebe o estado.

### 4.2 Mapa das entidades

```
AGÊNCIA (documento da agência)
├── users[] ─────────────── + capabilities (via função), squadIds, title, birthday, aiLimit
├── roleCapabilities ────── { 'Agency Admin': {...}, 'Agency User': {...}, partner: {...} }        (F4)
├── squads[] ────────────── { id, name, color, leaderId, memberIds[], workspaceIds[] }            (F4)
├── goals ───────────────── { 'YYYY-MM': { [personId]: { post, reel, story, carousel, general } } } (F4)
├── productionFlows[] ───── (Fase 1) + step.color                                                   (F5)
├── approvalDefaults ────── { lang, showBriefing, onlyPending, hideInProduction, themesTab,          (F2)
│                             expiresDays, autoScheduleOnApprove }
├── productionTemplates ─── { checklists[], projects[], automations[] }                             (F6/F7)
└── productionPush[] ────── (Fase 1)

SUBCONTA (estado da subconta)
├── demands[] ───────────── (Fase 1) + type, format, approval{}, sentToClientAt, quality,           (F2/F4)
│                             reworkCount, story{ fileId }, themeApproval{}, projectId, timeTotal
├── socialPosts[] ───────── (existente) demandId ◀──▶ demands[].postId
├── approvalSettings ────── { approvers[2..8], simulatedProfile{}, lang, feedOrder, customOrder[],  (F2)
│                             themesNote, overrides dos padrões da agência }
├── clientDocs[] ────────── { id, kind: 'script'|'plan'|'yearplan'|'brandbook', title, month,       (F3)
│                             items[{ id, text, status, suggestion{} }], status, version }
├── productionPackage ───── { post, reel, story, carousel, general, rolloverDay, mode }             (F6)
├── timeEntries[] ───────── { id, demandId, personId, start, minutes, source }                      (F7)
├── productionOutbox[] ──── (Fase 1) fila do índice + eventos (escondida)
└── workflowOutbox[] ────── (existente) avisos, push, WhatsApp

SEGREDO DA SUBCONTA (linha approval-<subconta>, nunca vai ao navegador)
└── links[] ─────────────── { id, scope: 'feed'|'post'|'demand'|'themes'|'doc'|'hub',            (F2/F3)
                              target{ month?, demandId?, postId?, docId? }, hash, lang,
                              createdBy, created, expires, revokedAt, lastOpenedAt, opens }

TABELAS (Supabase com chave do servidor; SQLite no local)
├── go_production_index ─── (Fase 1) + type, format, approval_status, sent_at, quality, rework     (F2/F4)
└── go_production_events ── novo, só acrescenta: key, agency_id, workspace_id, demand_id,           (F4/F5)
                             person_id, event, phase_from, phase_to, type, at, minutes
```

As aberturas de cada link ficam só como contadores no segredo (`lastOpenedAt`, `opens`), sem tabela.

### 4.3 Chaves e ligações (o que garante dados cruzados certos)

| Ligação | Regra | Quem garante |
|---|---|---|
| demanda ↔ post | `demand.postId` e `post.demandId` sempre em par; qualquer comando que quebre um lado conserta o outro na mesma mudança | `reconcileDemands` (existe) + testes novos para aprovação por link |
| demanda → fluxo e etapa | `stepId` sempre existe no fluxo; etapa removida move a demanda (Fase 1) | `applyFlows` |
| aprovação → demanda | decisão grava `{ linkId, round, name, decision, kind, note, at }`; só vale para a **rodada atual** (`approval.round`). Link de rodada velha mostra "este post mudou, recarregue" | comando `approval-decide` no servidor |
| link → alvo | o alvo é conferido a cada abertura (a demanda ainda existe, ainda está numa etapa que se mostra ao cliente) | `approvalView` novo |
| índice → subconta | linha nasce só da fila da própria subconta; `agency_id` vem do servidor, nunca do pedido | `production-flush.mjs` |
| eventos → metas e painel | metas e ranking contam `go_production_events`, nunca o estado; reprocessar a subconta refaz os eventos de demandas abertas e mantém os antigos | flush + botão "Refazer índice" estendido |
| squad, pessoa, cliente nas visões | nomes e squads vêm do documento da agência na hora da leitura; o índice guarda só ids | leitura das rotas da agência |
| pessoa removida | a vez cai para o dono (Fase 1); metas, squads e capacidades limpam o id; eventos antigos ficam com o id e o nome "ex-membro" | `executeAgency` |
| subconta excluída | apaga linhas do índice, eventos e o segredo dos links; `account-purge.mjs` estende a limpeza | `account-purge.mjs` |
| fuso | prazos, virada do mês e "hoje" usam o fuso da subconta (`profile.timezone`) | funções de data únicas em `production-model.mjs` |

### 4.4 Segurança

**Quem pode o quê**, conferido sempre no servidor (a tela só esconde):

| Ação | Regra |
|---|---|
| Ver demandas de uma subconta | `hasModule(effectiveAccess, 'production')` + a subconta está entre as da pessoa (Fase 1, 7.4) |
| Gerar, enviar, desativar link | capacidade `clientLinks` (padrão: Owner e Admin; configurável na F4) |
| Mudar opções de aprovação da agência | `settings` (Owner, Admin) |
| Aprovar "pelo cliente" (mover para `scheduled` sem link) | capacidade `approve` |
| Publicar e programar | capacidade `publish` |
| Ver painel, metas, relatório da equipe | capacidade `teamReport` |
| Margem, custo da hora | capacidade `finance` (só Owner por padrão) |
| Ler o índice e os eventos | sempre `agency_id = who.agencyId` **e** `workspace_id IN` subcontas da pessoa; vale também para "Ver como" |

**Links públicos**:
- Segredo de 32 bytes aleatórios em base64url; no banco só o SHA-256 (padrão de `validateApproval` e do portal). Comparação em tempo constante.
- O segredo viaja no fragmento (`#`), como hoje, para não cair em logs nem em `Referer`. A rota pública identifica o link pelo `id` no caminho: `/aprovar/<subconta>/<linkId>#<segredo>`. O link antigo `/aprovar/<subconta>#token` continua valendo como escopo "feed" até expirar.
- Validade: padrão 60 dias (configurável de 1 a 180), desativar na hora, trocar o link (gera outro e mata o anterior). Link de post e de demanda morre quando a demanda fecha há mais de 30 dias.
- Limite por IP e por link (`windowLimit`): 60 leituras e 20 decisões por 10 minutos. Mais que isso responde 429.
- Página com `noindex`, `Referrer-Policy: no-referrer`, CSP sem script de terceiros, todo texto por `textContent` (como `social-approve.js`).
- Lista fechada de campos por escopo: título, data, tipo, legenda e textos por rede, mídia, comentários do cliente. **Nunca**: comentários internos, histórico, pessoas, prazos internos, briefing (só se a opção estiver ligada), outras subcontas.
- Mídia por URL assinada curta (R2) em vez de embutir o arquivo, para não pesar e não expor `files`.
- Decisão idempotente: a mesma pessoa repetindo a mesma decisão na mesma rodada não muda nada nem avisa de novo.
- Auditoria no histórico da demanda: "Aprovado por Ana (cliente, link do feed)". Sem guardar IP; o nome digitado é dado pessoal e sai com a subconta.

**Tabelas novas**: mesmo desenho de `go_production_index`: RLS ligada, nada para `public`, `anon` só com a chave do servidor (`x-go-storage-key`, conferida por hash em `provision-storage.sql`), `optionalTable` para o app rodar sem a migração. Depois de aplicar em produção, acertar a versão da migração (projeto `vqrexhlvfsjnzlazrosx`).

**LGPD**: nomes de aprovadores, comentários e perfil simulado ficam na subconta e saem com ela; eventos guardam só ids; retenção dos eventos 24 meses.

### 4.5 Limites (o estado da subconta é um documento só)

- Links ativos: até 200 por subconta; os expirados saem na gravação seguinte.
- Decisões por demanda: últimas 50 rodadas resumidas; comentários seguem o teto de 100 (Fase 1).
- `clientDocs`: até 120 documentos, 60 itens cada, 20.000 caracteres por item.
- `timeEntries`: só os últimos 120 dias na subconta; o total por demanda fica em `demand.timeTotal` e o detalhe vai para `go_production_events`.

## 5. Fases

Esforço: P (dias), M (1 a 2 semanas), G (3 semanas ou mais). Cada fase é um ramo e um PR, com testes em `test/`, artigo no doc.graao.com, linha em Novidades, `npm run docs:catalogo` quando mexer em `ui/workflow-data.js`, `npm run docs:secoes` e `cobertura.json`. Arquivo novo em `ui/` entra na lista de estáticos do `server.mjs`.

### Fase 0 · Preparação (P)

1. Levar para o `main` os ramos que mexem na Produção: `feat/conteudo-na-producao` (resolver os conflitos em `content-model.mjs`, `content-studio.js`, `mcp-tools.mjs`, `server.mjs` e levar para as demandas as regras do PR #89), `feat/calendario-unificado`, `feat/design-na-subconta`, `feat/automacoes-saude-e-regras`.
2. Migração `go_production_index` v2 (colunas novas, todas com padrão, sem quebrar quem lê) e `go_production_events`. Atualizar `provision-storage.sql`, `storage.mjs` (SQLite) e os métodos do `store`.
3. Função única `can(who, capability, workspaceId)` em `authorization.mjs`, ainda com a tabela padrão fixa (vira configurável na F4). As rotas novas já nascem chamando `can`.

Pronto quando: `npm test` passa, Minhas demandas continua igual, a tabela de eventos recebe "criada" e "movida".

### Fase 2 · Aprovação pelo cliente (G) — a prioridade

**2.1 Gerador de links** (painel da demanda, tela Produção, aba nova **Aprovação do cliente**):
- Escopos: **este post / esta demanda**, **o mês** (feed), **temas do mês**.
- Opções na hora: idioma (pt, es, en), validade, mostrar só o que falta aprovar.
- **Copiar**, **Enviar pelo WhatsApp do cliente** (envia de verdade pelo número da subconta, para o contato marcado como aprovador; com confirmação antes de enviar), **Desativar**, **Trocar link**.
- Gerar, copiar ou enviar marca `sentToClientAt` nas demandas do alcance que estão na etapa `client_approval`; sair da etapa limpa a marca.
- Comandos: `approval-link-create`, `approval-link-revoke`, `approval-link-send`, `approval-settings-save`.

**2.2 Página do cliente** (`/aprovar/<subconta>/<linkId>`, servida pelo servidor, arquivo novo `ui/client-approve.js`):
- Cabeçalho de perfil: conta conectada (foto, nome, bio, números) ou perfil simulado da subconta; marca da agência (white label).
- Abas **Temas** (se ligada), **Feed**, **Stories**; filtros Todas, Produção, Aprovação, Aprovado, Publicado com contagem.
- Grade 3 colunas como no Instagram; ordem por agendamento (cedo ou tarde primeiro) ou personalizada.
- Post aberto em tela cheia no celular: carrossel, vídeo, capa, legenda por rede, primeiro comentário, arte do Story junto; **Aprovar** e **Pedir ajuste** (tipo: conteúdo, data e horário, design; comentário obrigatório no ajuste) fixos embaixo; **Anterior** e **Próximo**.
- Post sem arte: quadrinho com o título, "este conteúdo ainda não tem arte", aprovável.
- Demanda que não é post (logo, vídeo, site): arquivos da demanda com prévia; aprovar ou pedir ajuste.
- **Aprovar tudo** no fim do feed (só o que está aguardando, mostra quantos antes de confirmar).
- **Baixar** (mídia original; carrossel em .zip; capa do Reel separada).
- Claro e escuro; textos em pt, es, en (`ui/i18n.js` ganha `en` para estas telas).

**2.3 Vários aprovadores**: em `approvalSettings.approvers` (2 a 8 nomes). A página pergunta "Quem está aprovando?" e lembra no aparelho. A demanda guarda as decisões da rodada; só sai de aguardando quando todos aprovam. Pedido de ajuste abre rodada nova; quem já tinha aprovado a rodada anterior continua aprovado, a não ser que a agência escolha "todos aprovam de novo".

**2.4 Efeitos** (dentro da mesma mudança de estado, como `reconcileDemands`):
- Aprovação completa de post → `social-review` aprovado → post `scheduled` se tem data futura, legenda válida e rede conectada → demanda vai para `scheduled`. Data já passada: demanda fica na etapa, aviso "aprovado depois do horário" para o dono e a pessoa da etapa.
- Aprovação de demanda geral → próxima etapa depois da de aprovação.
- Ajuste → volta para a última etapa `doing` antes da aprovação, comentário `source: 'client'` com o tipo, `reworkCount + 1`, aviso para a pessoa da etapa e o dono, evento `client_changes`.
- Aprovação dos **temas** marca `themeApproval` e não aprova o post.
- Aviso único para "aprovou o mês" (não repete em 1 hora).
- Eventos gravados para automações (F6) e para o painel (F5).

**2.5 Do lado da agência**: aba **Aprovação do cliente** na Produção da subconta (a mesma visão do cliente, mais: quem aprovou, quem falta, links ativos, aberturas); cartão **Respostas dos clientes** em Minhas demandas (7 dias: ajustes com tipo, aprovados, aguardando há N dias), lido do índice (`approval_status`, `sent_at`).

**2.6 Portal do cliente**: o cliente com login no portal vê a mesma aprovação, como membro identificado (o nome vem do membro, não é digitado).

**2.7 Migração**: o link antigo continua abrindo, vira escopo "feed" e expira no prazo dele; `ui/social-approve.js` sai quando não houver link antigo ativo.

Pronto quando (vira teste): link de um post aprova só aquele post; link do mês não mostra demanda de outro mês nem de outra subconta; ajuste devolve para a etapa certa e avisa; com 3 aprovadores, 2 aprovações não agendam e a terceira agenda; decisão em rodada velha é recusada; link desativado responde 404; nenhum campo interno aparece no HTML ou no JSON da página (teste que varre a resposta procurando briefing, comentários internos e ids de pessoas).

### Fase 3 · Hub do cliente e documentos aprováveis (G)

1. **Link único do cliente**: página com a marca da agência e um botão por item compartilhado (aprovação, brand board, relatório, apresentação, roteiros, referências, conectar redes). Cada item usa o link que já existe; desativado, some. Item não gerado mostra "Gerar agora" só para a equipe. Decisão em aberto: virar a página inicial do Portal do cliente sem login (ver seção 7).
2. **Brand board aprovável**: escopo `doc` com `kind: 'brandbook'`; aprovar ou pedir ajuste; salvar de novo volta para aguardando.
3. **Roteiros e planejamento**: `clientDocs` com itens; o cliente aprova, pede ajuste ou **sugere texto** (a equipe vê o diff e aceita ou recusa). **Enviar para o mês** cria as demandas (Todos, Aprovados, Gravados), com a data quando o texto traz "03/12 · Reel". Opção da agência: criar a demanda quando o cliente aprova o item.
4. **Planejamento com IA vira documento**: o que o Planejar o mês e a IA de conteúdo produzem pode ser salvo como `clientDocs` e mandado para aprovar antes de virar demanda.
5. **Planejamento anual** (mapa do ano por cliente: datas, campanhas, ideias por mês), aprovável; ideia aprovada vira demanda do mês.
6. **Briefing por link**: formulário-modelo de briefing da agência ligado à subconta; as respostas alimentam a marca e a IA.

### Fase 4 · Equipe e permissões (G)

1. **Capacidades por função** em `agency.roleCapabilities`, tela em Configurações → Equipe; servidor confere por `can()`. Owner sempre tem tudo; equipe e financeiro ficam com o Owner.
2. **Restringir membro da agência a subcontas** (`user.accounts` passa a valer para Agency User quando preenchido) e papel **Parceiro** (Account User com só Produção). Mudança de acesso reindexa as subcontas afetadas (regra da Fase 1).
3. **Squads** com líder, membros e subcontas (subconta em um squad só); filtro em todas as visões; squad organiza, não dá acesso.
4. **Metas** por pessoa e mês (por tipo), "copiar do mês anterior"; contadas em `go_production_events`.
5. **Avaliação de qualidade** (1 a 5) ao fechar a etapa de revisão, opcional por agência.
6. **Ver como** outra pessoa (Owner e Admin), só leitura, registrado em `agency-audit`.
7. Cargo, aniversário, ativar e desativar sem perder histórico, limite de IA por pessoa por mês.

### Fase 5 · Visões da agência (G)

1. **Quadro da agência**: colunas por fase, etapa, pessoa ou cliente; filtros por squad, cliente, tipo; ordenar por entrega ou publicação; arrastar chama `demand-move` na subconta com as mesmas regras e capacidades.
2. **Calendário da agência**: publicações, prazos de etapa, entregas e gravações de todas as subcontas, lido do índice; arrastar remarca pelo caminho único do `feat/calendario-unificado`.
3. **Painel de produção**: % da meta do mês (pacote × entregues), ritmo por dia, ranking (meta e geral; mês, 3 e 6 meses, ano), lead time médio, travados, retrabalho, qualidade média, clientes abaixo de 80%.
4. **Relatório da equipe** por período, pessoa, tipo e cliente, exportável em .xlsx.
5. **Minhas demandas v2**: Lista, Minha semana, Por etapa, Por prazo, contadores (atrasadas, hoje, 7 dias, abertas), filtros salvos, **resumo do dia pelo Graao**, personalizar a tela.
6. Cores das etapas nos fluxos.

### Fase 6 · Rotinas e automações (G)

1. **Pacote do cliente** (`productionPackage`) e **virada do mês**: no dia escolhido (1 a 28), o cron cria as demandas do mês seguinte pelo pacote, com a equipe padrão e posts em rascunho. Chave de idempotência `rollover:<subconta>:<AAAA-MM>`; rodar duas vezes não duplica. Modos: criar, só avisar, desligado.
2. **Gatilhos** no motor de workflows (`ui/workflow-data.js`, `workflow-engine.mjs`): demanda criada, mudou de etapa, entrou na aprovação, link enviado, cliente aprovou, cliente pediu ajuste (com tipo), mês aprovado, prazo chegando, prazo vencido, parada há N dias, cliente sem entrega há N dias, publicação falhou. Filtros: fluxo, tipo, subconta.
3. **Ações**: mover etapa, atribuir pessoa da etapa, tirar pessoas, comentar, criar demanda, avisar a equipe (push), **enviar WhatsApp ao cliente** (já existe), enviar link de aprovação, webhook.
4. **Modelos prontos** aplicados pela agência a todas as subcontas: link enviado → etapa de aprovação; ajuste → volta para quem faz; cobrar cliente que não aprova em N dias; lembrete antes do prazo; prazo vencido; falha de publicação; mês aprovado → tarefa de agendar.
5. **Check-in semanal** que envia: no dia escolhido, lista os clientes sem notícia há N dias com a mensagem pronta (números da semana) e o botão **Enviar** pelo WhatsApp da subconta; "Já atualizei" e "Adiar".

### Fase 7 · Profundidade (G, em partes)

1. **Cronômetro** na demanda (um por pessoa, lançamento manual, pergunta depois de 4 horas) → tempo por atividade.
2. **Carga da equipe** (7 dias à frente, tempo médio por tipo contra a jornada).
3. **Margem por cliente**: receita (cobrança, rebilling, contrato) menos horas × custo da hora; só com capacidade `finance`.
4. **Projetos com modelos** (Evento, Campanha, Lançamento, Onboarding de cliente), prazos relativos à data principal, generalizando `event-planner-model.mjs`; onboarding nasce com a subconta.
5. **Briefing com regras contáveis** (cota por pilar, bordões com máximo, CTAs aprovados e proibidos, palavras proibidas, tamanhos, dias e horários) conferidas por código em `content-ai.mjs`.
6. **Importar demandas em lote**: planilha, texto colado, PDF; a IA monta a prévia e a pessoa confirma.
7. **Modo gravação** (embaça nomes, e-mails, valores; serve aos prints do doc.graao.com), **primeiros passos** da agência, **notas pessoais**, **ordem das abas** da subconta.

## 6. Ordem e dependências

```
Fase 0 ─▶ Fase 2 ─▶ Fase 3
   │         └────▶ Fase 6 (precisa dos eventos de aprovação)
   └────▶ Fase 4 ─▶ Fase 5 (precisa de capacidades, squads e eventos)
                      └──▶ Fase 7 (cronômetro e margem precisam dos eventos e da capacidade finance)
```

Fases 2 e 4 podem andar em paralelo depois da Fase 0, em ramos separados, porque mexem em arquivos diferentes (aprovação: `production-model.mjs`, rotas públicas, `ui/client-approve.js`; equipe: `authorization.mjs`, `agency-model.mjs`, telas de Configurações). O ponto de encontro é `can()`, criado na Fase 0.

## 7. Decisões para o dono

1. **Começar pela Fase 2 (aprovação pelo cliente)** logo depois da Fase 0? Recomendação: sim, é o que a agência sente primeiro e o que vende.
2. **Link único do cliente**: página pública nova sem login, ou a página inicial do Portal do cliente (que já tem login por link mágico)? Recomendação: página pública com os links, e o Portal mostra a mesma página para quem tem login.
3. **Capacidades**: valem só na Produção ou em todo o graao (posts, IA, financeiro)? Recomendação: em todo o graao, começando pelas da Produção.
4. **Virada do mês**: vem ligada ("criar") ou só avisando? Recomendação: só avisando no primeiro mês, para a agência conferir o pacote.
5. **Vários aprovadores**: depois de um ajuste, quem já aprovou precisa aprovar de novo? Recomendação: não, com a opção para a agência ligar.
6. **Planos**: tudo nos três planos, como a Fase 1? Recomendação: sim.

## 8. Riscos

- **Tamanho do estado da subconta**: aprovações e documentos crescem o documento. Mitigação: tetos da seção 4.5, mídia por URL e eventos fora do estado.
- **Ramos paralelos** mexendo em `server.mjs` e `production-model.mjs`: fazer a Fase 0 antes de qualquer outra.
- **Cópia dos fluxos e padrões para centenas de subcontas** dentro da requisição: mover para segundo plano junto com a Fase 0 se passar de 2 segundos.
- **Envio de WhatsApp ao cliente** a partir de automação: sempre pelo número da subconta, respeitando `whatsapp-guard.mjs` e o horário comercial.
