# Produção de agência: plano de implementação

Data: 16/12/2026. Complementa o plano mestre (`2026-12-16-producao-agencia-plano-mestre.md`): o mestre diz **o quê** e **por quê**; este diz **em que ordem, em que ramo, com que dados e com que testes**, levando em conta o que já está pronto, o que está sendo construído agora e o que ainda não começou.

## 1. Onde estamos (conferido no código em 16/12, 11h40)

| Peça | Situação | Onde |
|---|---|---|
| Produção Fase 1 (demandas, etapas, fluxos, Minhas demandas, índice, avisos) | No `main` | `production-model.mjs`, `production-flush.mjs`, `go_production_index` |
| Link antigo de aprovação (um por subconta, lista de posts `in_review`) | No `main` | `server.mjs` (`validateApproval`, `approvalView`), `routes/social.mjs`, `ui/social-approve.js` |
| **Fase 2a: links com escopo, página do cliente, vários aprovadores, rodadas, `can()`** | **Em construção** em outra sessão | ramo `feat/aprovacao-cliente`, desenho `specs/2026-12-16-aprovacao-cliente-design.md` |
| Conteúdo automático nas demandas | PR #99 aberto | `feat/conteudo-na-producao` (33 commits fora do `main`) |
| Calendário unificado | Ramo aberto | `feat/calendario-unificado` (10) |
| Prancheta e Apresentações na subconta | Ramo aberto | `feat/design-na-subconta` (11) |
| Automações: saúde e regras | Ramo aberto (este) | `feat/automacoes-saude-e-regras` (17) |
| Gatilhos de produção no motor de automações | Não existe | `ui/workflow-data.js` não tem nenhum |
| Tabela de eventos de produção | Não existe | — |

Conclusão: **ninguém deve mexer na aprovação fora do ramo `feat/aprovacao-cliente`** até ele entrar. O resto do plano se organiza em volta disso.

## 2. Itens novos desta leitura (entram no plano mestre)

| Item | Fase | Como fica no graao |
|---|---|---|
| Feed de aprovação mostra também os posts que já estão publicados na rede (inclusive os que o cliente postou sozinho e as colaborações), para o cliente ver a grade real | 2b | `clientView` mistura os itens da subconta com as últimas publicações da conta conectada (já lidas pelo módulo Social), marcadas "já publicado", sem botões |
| Post que vai para o feed **e** para os Stories ao mesmo tempo, com a arte do Story no mesmo item | 2b | `post.story = { media[], sameDay: true }`; um item na aprovação, duas publicações no agendamento |
| Story repetido (todo mês ou em várias datas) | 7 | `post.repeat = { dates[] }` gerando cópias na virada do mês |
| Código curto por demanda para achar trabalhos antigos | 0 | `demand.code` já existe no índice (`code`); falta a busca por código em Minhas demandas e no Pergunte ao Graao |
| `@` de colaboração fixos por cliente | 3 | `brand.collabHandles[]` sugeridos no editor de post |
| Recorrências na ficha do cliente (datas que voltam todo ano, entregas fixas) | 3 | alimentam o planejamento anual e a virada do mês |
| Briefing respondido por áudio no celular | 3 | o formulário de briefing aceita gravação; transcrição pela IA que o graao já usa |
| Datas importantes do cliente achadas pela IA | 3 | sugestão no planejamento anual, com custo de IA mostrado antes |
| Resultados de anúncios separados dos orgânicos no relatório do cliente | fora | vai para o backlog de Relatórios |
| Automação "deixar a mensagem de WhatsApp pronta" (não envia, só prepara) | 6 | ação `whatsapp_draft` ao lado de `send_whatsapp` |
| Ao mandar o link, a demanda vai sozinha para a etapa de aprovação; ao pedir ajuste, volta para quem faz | 6 | modelo pronto de automação (já previsto) |

## 3. Ondas de entrega

Cada onda é um ou mais ramos com PR próprio, testes primeiro, artigo no doc.graao.com, linha em Novidades e arquivo novo de `ui/` na lista de estáticos do `server.mjs`.

```
Onda A (agora)      2a aprovação ─────────────┐      Fase 0 dados (índice v2 + eventos)
                    [outra sessão]             │      [pode começar já, arquivos separados]
                                               ▼                     │
Onda B              2b aprovação (respostas, portal, perfil simulado, zip, ordem, padrões da agência)
                    Fase 4a capacidades configuráveis + restrição por subconta + parceiro
                                               │
Onda C              Fase 3 hub e documentos    Fase 6 gatilhos, ações, modelos, virada do mês
                                               │
Onda D              Fase 4b squads, metas, qualidade, "ver como"   Fase 5 quadro, calendário, painel
                                               │
Onda E              Fase 7 em partes (cronômetro, carga, margem, projetos, importação, modo gravação)
```

| Onda | Ramo | Toca | Não pode tocar ao mesmo tempo | Tamanho |
|---|---|---|---|---|
| A | `feat/aprovacao-cliente` (em curso) | `approval-model.mjs`, `routes/client-approval.mjs`, `ui/client-approve.*`, `ui/production-approval.js`, `authorization.mjs` (`can`) | qualquer outro ramo em `authorization.mjs` e `ui/production.js` | G |
| A | `feat/producao-eventos` | migração nova, `provision-storage.sql`, `storage.mjs`, `production-flush.mjs`, `routes/production.mjs` (leitura) | — (arquivos livres hoje) | M |
| B | `feat/aprovacao-cliente-2b` | mesmos da 2a + `client-portal.mjs`, `ui/production-agency.js` | precisa da 2a no `main` | M |
| B | `feat/equipe-capacidades` | `authorization.mjs`, `agency-model.mjs`, Configurações → Equipe | precisa de `can()` no `main` | G |
| C | `feat/hub-do-cliente` | `client-docs-model.mjs` (novo), rotas públicas novas, `brand-model.mjs` | — | G |
| C | `feat/automacoes-producao` | `ui/workflow-data.js`, `workflow-engine.mjs`, cron da virada | precisa dos eventos (Onda A) e do ramo de automações deste mês no `main` | G |
| D | `feat/equipe-squads-metas`, `feat/producao-visoes` | `agency-model.mjs`, telas novas da agência | precisa de 4a e dos eventos | G + G |
| E | um ramo por item | — | — | P a M cada |

## 4. Arquitetura de dados

### 4.1 Onde cada coisa mora (nomes reais, já ajustados à 2a)

```
AGÊNCIA (documento da agência)
├── users[]                 + roleId, squadIds[], title, birthday, aiLimit, active          (4a, 4b)
├── roleCapabilities        { [papel]: { publish, approve, clientLinks, create, remove,     (4a)
│                             ai, moveStep, assign, finance, teamReport, settings } }
├── squads[]                { id, name, color, leaderId, memberIds[], workspaceIds[] }      (4b)
├── goals                   { 'AAAA-MM': { [personId]: { post, reel, story, carousel, general } } } (4b)
├── productionFlows[]       (Fase 1) + step.color                                            (5)
├── approvalDefaults        { lang, showBriefing, onlyPending, hideInProduction, themes,     (2b)
│                             resetOnChange, expiresDays }  → copiados para as subcontas
└── productionTemplates     { checklists[], projects[], automations[] }                      (6, 7)

SUBCONTA (estado da subconta)
├── demands[]               (Fase 1) + clientApproval{}, themeApproval{}, sentToClientAt    (2a)
│                           + quality, reworkCount, projectId, timeTotal                      (4b, 7)
├── socialPosts[]           + clientApproval{} (2a), story{} (2b), repeat{} (7)
├── approvalSettings        { approvers[0|2..8], resetOnChange, showBriefing, onlyPending,  (2a)
│                             hideInProduction, themes, themesNote }
│                           + simulatedProfile{}, feedOrder, customOrder[]                   (2b)
├── clientDocs[]            { id, kind, title, month, items[], status, version, approval{} } (3)
├── productionPackage       { post, reel, story, carousel, general, rolloverDay, mode }      (6)
├── timeEntries[]           { id, demandId, personId, start, minutes, source }               (7)
├── productionOutbox[]      (Fase 1) fila do índice + eventos — escondida do navegador
└── workflowOutbox[]        (existente)

SEGREDO DA SUBCONTA (linha social-<subconta>, nunca vai ao navegador)
├── approval                (link antigo, até expirar)
├── approvalLinks[]         { id, scope: feed|item|themes, month, postId, demandId, lang,    (2a)
│                             hash, created, createdBy, expires, revokedAt, opens, lastOpenedAt }
│                           + scope doc|hub, docId                                           (3)
└── invite, tokens          (existentes)

TABELAS (Supabase com a chave do servidor; SQLite no local)
├── go_production_index     (Fase 1) + type, format, approval_status, sent_at, quality,      (A)
│                             rework, squad_id não (squad vem da agência na leitura)
└── go_production_events    novo, só acrescenta                                              (A)
```

### 4.2 `go_production_events` (Onda A)

```sql
create table public.go_production_events (
  key text primary key,            -- '<workspace>:<demand>:<at>:<de>><para>' — reenviar a mesma linha não duplica
  agency_id text not null,
  workspace_id text not null,
  demand_id text not null,
  person_id text not null default '',
  event text not null,             -- created | moved | returned | closed | reopened | sent_to_client | client_approved |
                                   -- client_changes | theme_approved (as quatro últimas marcadas no histórico pela 2b)
  phase_from text not null default '', phase_to text not null default '',
  step_from text not null default '', step_to text not null default '',
  type text not null default '',   -- post, reel, story, carousel, general
  minutes integer not null default 0,
  at timestamptz not null
);
create index go_production_events_agency_at on public.go_production_events (agency_id, at, key);
create index go_production_events_person on public.go_production_events (agency_id, person_id, at);
create index go_production_events_workspace on public.go_production_events (workspace_id, at);
-- RLS ligada, nada para public/anon/authenticated; acesso só pela chave do servidor (provision-storage.sql).
-- Sem update e sem delete para o servidor, salvo a limpeza por subconta excluída e a retenção de 24 meses.
```

- O evento nasce do histórico da demanda, que muda na mesma gravação do comando; o envio do índice deriva os eventos e os grava com chave fixa. Repetir o envio é inofensivo, e o que faltou volta na próxima mudança da demanda.
- `agency_id` vem de `state.agencyId`, que só o servidor grava (a mesma fonte do índice e do resto do servidor), nunca do pedido.
- Metas, ranking, lead time e retrabalho contam **só** esta tabela. Nada de painel lê os estados das subcontas.

### 4.3 Invariantes (cada uma vira teste)

| # | Invariante | Quem garante | Teste |
|---|---|---|---|
| I1 | `demand.postId` e `post.demandId` sempre em par | `reconcileDemands` | `production-post.test.mjs` + caso novo: decisão do cliente por link mantém o par |
| I2 | `demand.stepId` existe no fluxo da demanda | `applyFlows` | existente |
| I3 | decisão do cliente só vale na rodada atual do item | `client-approval-decide` | `client-approval.test.mjs` (2a, critério 6) |
| I4 | um link só alcança o seu escopo (item, mês, temas, documento) | `clientView` e `decide` | 2a, critérios 1 e 2; Fase 3 repete para `doc` e `hub` |
| I5 | toda linha do índice e de eventos tem o `agency_id` que o servidor gravou na subconta | `production-flush.mjs` | `production-events.test.mjs`: eventos e índice com o mesmo `agency_id`, e outra agência não os lê |
| I6 | leitura da agência filtra `agency_id = who.agencyId` **e** `workspace_id` entre as subcontas da pessoa | rotas da agência | novo: membro restrito a 2 subcontas não vê a terceira em Minhas demandas, quadro, calendário, painel e relatório |
| I7 | o mesmo evento enviado duas vezes conta uma vez | chave determinística | novo: flush repetido não muda a contagem de metas |
| I8 | virada do mês rodando duas vezes não duplica | chave `rollover:<subconta>:<AAAA-MM>` | novo (Fase 6) |
| I9 | pessoa removida: a vez cai para o dono, metas e squads perdem o id, eventos antigos continuam | `executeAgency` | novo (Fase 4b) |
| I10 | subconta excluída leva índice, eventos e segredos | `account-purge.mjs` | estende o teste de limpeza |
| I11 | datas de prazo, virada e "hoje" usam o fuso da subconta | funções únicas de data | novo: subconta em Lisboa vira o mês na meia-noite de Lisboa |
| I12 | nenhum campo interno chega ao navegador do cliente | lista fechada por escopo | 2a, critério 10; repete para cada página pública nova (varre o HTML e o JSON por briefing, comentários da equipe, histórico, ids de pessoas, e-mails) |

### 4.4 Proteção

**Quem pode o quê** (sempre no servidor, por `can(who, capacidade, workspaceId)`; a tela só esconde):

| Capacidade | Padrão | Usada em |
|---|---|---|
| `clientLinks` | Owner, Agency Admin, Account Admin | gerar, enviar, desativar links (2a) e hub (3) |
| `approve` | Owner, Agency Admin | aprovar pelo cliente, sem link |
| `publish` | Owner, Agency Admin, Account Admin | programar e publicar |
| `create`, `remove` | todos menos Parceiro | criar e excluir demandas e posts |
| `ai` | todos, com limite por pessoa (4b) | IA de conteúdo, planejamento |
| `moveStep`, `assign` | todos | mover etapa, atribuir (etapas protegidas só Owner e dono da demanda) |
| `teamReport` | Owner, Agency Admin | painel, metas, relatório da equipe |
| `finance` | só Owner | margem, custo da hora |
| `settings` | Owner, Agency Admin | padrões de aprovação, fluxos, capacidades |

**Ameaças e controles:**

| Ameaça | Controle | Teste |
|---|---|---|
| Alguém adivinha ou reaproveita um link | 32 bytes aleatórios, só o SHA-256 guardado, segredo no fragmento `#`, validade, desativar, trocar | 404 igual para link desconhecido, segredo errado, expirado e desativado |
| Força bruta na rota pública | `windowLimit`: 60 leituras e 20 decisões por conexão a cada 10 min; **estender à rota antiga `/api/social/approval`, que hoje não tem limite** | 21ª decisão responde 429 |
| Link de um item usado para decidir outro | o `decide` confere o alvo do link | 2a, critério 1 |
| Página pública vazando dados internos | lista fechada montada no servidor, `textContent`, CSP só `self`, `noindex`, `no-referrer` | I12 |
| Mídia pesada ou exposta | hoje o link antigo embute o arquivo inteiro (`files[].data`); a 2b passa a URL assinada curta do R2 | resposta pública sem `data:` acima de 200 KB |
| Membro vê subconta que não é dele | I6 em todas as visões da agência, inclusive "ver como" | I6 |
| Parceiro externo vê financeiro ou outras subcontas | papel Parceiro = Account User só com Produção, `user.accounts` obrigatório | novo (4a) |
| Automação manda WhatsApp ao cliente fora de hora ou em massa | envia só pelo número da subconta, `whatsapp-guard.mjs`, horário comercial, um envio por demanda por evento | novo (6) |
| Índice ou eventos lidos pelo navegador | tabelas sem acesso para `anon` sem a chave do servidor; RLS ligada | teste de provisionamento existente estendido |

**LGPD:** nomes de aprovadores, comentários do cliente e perfil simulado ficam na subconta e saem com ela; eventos guardam só ids; retenção de eventos 24 meses (rotina semanal apaga o que passou); IP não é guardado.

### 4.5 Limites do estado

Links ativos até 200 por subconta; decisões até 60 por item; `clientDocs` até 120 documentos de 60 itens; `timeEntries` só 120 dias (o detalhe vai para os eventos). Estes tetos entram nos testes de tamanho do estado.

## 5. O que fazer em cada onda, com testes primeiro

### Onda A · `feat/producao-eventos` (feito)

Decisão na hora de construir: os eventos **nascem do histórico** que cada demanda já guarda (`{ at, by, from, to, note }`), no envio do índice (`eventRows` em `production-flush.mjs`), em vez de uma fila nova no modelo. Assim `production-model.mjs`, que a 2a está mexendo, fica intocado; a chave `<subconta>:<demanda>:<at>:<de>><para>` é fixa; e o que faltou num envio (tabela fora do ar) volta na próxima mudança da demanda ou no "Refazer índice".

1. `go_production_events` no Supabase (migração `20261216120000`), no provisionamento (só ler, incluir e apagar) e no SQLite; métodos `productionEventsAppend`, `productionEventsList` (agência, subcontas, pessoa, evento, período, página), `productionEventsRemoveWorkspace`, `productionEventsPrune`.
2. Eventos `created`, `moved`, `returned` (voltou de etapa: retrabalho), `closed`, `reopened`; edição sem troca de etapa não é evento. O histórico pode marcar `event` (`sent_to_client`, `client_approved`, `client_changes`, `theme_approved`) e a 2b usa isso.
3. A tabela de eventos nunca segura o índice.
4. Limpeza diária dos eventos com mais de 730 dias, na rodada do cron.
5. Exclusão de subconta apaga as linhas do índice (faltava) e os eventos.
6. Depois de aplicar em produção (`vqrexhlvfsjnzlazrosx`), rodar de novo `provision-storage.sql` e acertar a versão da migração.

Ficaram para a **2b**, depois que a 2a estiver no `main`: colunas novas do índice (`type`, `approval_status`, `sent_at`, `rework`), porque dependem dos campos da 2a e pedem migração aplicada antes do código; os eventos de aprovação marcados no histórico; a busca por código da demanda em Minhas demandas e no Pergunte ao Graao (muda a tela e pede artigo).

### Onda B

- **2b** (depois da 2a): eventos de aprovação; cartão Respostas dos clientes em Minhas demandas (lê o índice v2); aprovação dentro do Portal do cliente com o nome do membro; perfil simulado; posts já publicados no feed; post + Story no mesmo item; baixar original e .zip; ordem personalizada; `approvalDefaults` da agência copiados para as subcontas; limite na rota antiga; mídia por URL assinada; aviso único "aprovou o mês" (não repete em 1 hora).
- **4a**: `roleCapabilities` configurável (tela em Configurações → Equipe), restrição de Agency User a subcontas, papel Parceiro, reindexar subcontas quando o acesso muda; todas as rotas da Produção e do Social passam a chamar `can()`.

### Onda C

- **Fase 3**: link único do cliente (hub), brand board aprovável, roteiros e planejamento como documentos com sugestão de texto (diff) e "enviar para o mês", planejamento anual, briefing por link com áudio, `@` de colaboração, recorrências, datas da IA.
- **Fase 6**: gatilhos e ações de produção no motor (com `npm run docs:catalogo`), modelos prontos, pacote do cliente e virada do mês (padrão "só avisar" no primeiro mês), check-in semanal com envio pelo WhatsApp da subconta, ação "deixar mensagem pronta".

### Onda D e E

Como no plano mestre (Fases 4b, 5 e 7), cada item com o teste da invariante que ele toca.

## 6. Como vamos conferir

- **Unidade e rotas**: `node --test` nos arquivos de cada ramo, mais `npm test` completo antes do PR.
- **Página do cliente e telas**: servidor local da Agência Demo (banco próprio, sem chaves de produção) aberto no navegador interno; conferir no celular (375 px) e no computador, claro e escuro, pt, es e en.
- **Varredura de vazamento** (I12) em toda rota pública nova.
- **Revisão** com `/review` antes de cada PR e `/qa` nas telas.
- **Documentação** no mesmo PR (artigo, Novidades, `docs:secoes`, `cobertura.json`; `docs:catalogo` quando mexer em `ui/workflow-data.js`).

## 7. Decisões para o dono

As seis do plano mestre continuam abertas (seção 7 de lá). Mais duas:

1. **Onda A em paralelo com a 2a?** Recomendação: sim, `feat/producao-eventos` agora, porque mexe em arquivos que a 2a não toca e destrava painel, metas e automações.
2. **Feed com os posts já publicados na rede**: mostrar por padrão ou como opção da agência? Recomendação: por padrão, porque é o que faz o cliente enxergar a grade de verdade.
