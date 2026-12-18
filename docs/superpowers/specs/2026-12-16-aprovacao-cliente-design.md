# Produção, Fase 2a: links de aprovação para o cliente

Data: 16/12/2026. Primeira entrega da Fase 2 do plano mestre (`docs/superpowers/plans/2026-12-16-producao-agencia-plano-mestre.md`). Diz o que construir neste ramo (`feat/aprovacao-cliente`).

## 1. Para que serve

Hoje cada subconta tem um link só de aprovação (`/aprovar/<subconta>#token`), com a lista dos posts `in_review`, aprovar ou pedir ajuste. A equipe não escolhe o que mandar, o cliente não vê o mês como um feed, não há vários aprovadores nem tipo de ajuste, e uma demanda que não é post (logo, vídeo, site) não tem como ser aprovada por link.

Esta entrega dá à equipe um **gerador de links** com escopo e ao cliente uma **página de aprovação** que funciona como um feed, sem login.

## 2. O que entra e o que fica para a 2b

Entra:

1. Links com escopo: **o mês** (feed), **um item** (um post ou uma demanda de qualquer fluxo) e **os temas do mês**.
2. Gerar, copiar, enviar pelo WhatsApp da subconta, desativar; validade de 1 a 180 dias; idioma pt, es ou en.
3. Página do cliente: abas Feed, Stories, Entregas e Temas; filtros Todas, Produção, Aprovação, Aprovado, Publicado; item aberto com Aprovar e Pedir ajuste (tipo: conteúdo, data e horário, design); anterior e próximo; aprovar tudo.
4. Vários aprovadores (2 a 8 nomes) por subconta, com rodadas.
5. Efeitos: aprovou → agenda (post) ou avança (demanda geral); pediu ajuste → volta para a produção com o comentário e o tipo; aprovou depois do horário → não publica e avisa.
6. Marca "Enviado ao cliente" na demanda.
7. Configurações de aprovação da subconta (aprovadores, mostrar briefing, só o que falta aprovar, esconder o que está em produção, aba Temas e recado).
8. A função `can(who, capacidade)` (Fase 0 do plano), com a capacidade `clientLinks`.

Fica para a 2b: cartão Respostas dos clientes em Minhas demandas (precisa do índice v2), aprovação dentro do Portal do cliente, perfil simulado no topo, baixar em .zip, ordem personalizada do feed, padrões da agência para todas as subcontas, trocar o gerador antigo do planejador pelo novo.

## 3. Dados

### 3.1 Links (segredo, nunca vão ao navegador)

Na linha `social-<subconta>` (a mesma do link antigo e dos convites), em `approvalLinks`:

```js
{ id: 'al_<12 hex>', scope: 'feed' | 'item' | 'themes', month: 'AAAA-MM', postId: '', demandId: '',
  lang: 'pt' | 'es' | 'en', hash, created, createdBy, expires, revokedAt: '', opens: 0, lastOpenedAt: '' }
```

- Segredo de 32 bytes aleatórios em hexadecimal; só o SHA-256 fica guardado.
- O endereço é `/aprovar/<subconta>/<id>#<segredo>`, na base de links do cliente (domínio do white label quando houver). O segredo fica no fragmento e não chega a logs nem ao `Referer`.
- Até 200 links por subconta; os expirados há mais de 30 dias e os desativados saem na gravação seguinte.
- O link antigo (`approval`) segue funcionando como era, até expirar.

### 3.2 Configurações (estado da subconta, visível à equipe)

`s.approvalSettings = { approvers: [], resetOnChange: false, showBriefing: false, onlyPending: false, hideInProduction: false, themes: false, themesNote: '' }`.

- `approvers`: nenhum (qualquer nome aprova) ou de 2 a 8 nomes distintos, até 60 caracteres.
- `resetOnChange`: depois de um pedido de ajuste, todos aprovam de novo. Desligado: quem já aprovou continua aprovado.
- Comando `approval-settings-save` (módulo Produção, só administradores).

### 3.3 Decisões (no item aprovado)

No post (`post.clientApproval`) ou na demanda geral (`demand.clientApproval`):

```js
{ round: 1, decisions: [{ round, name, decision: 'approved' | 'changes', kind: '' | 'content' | 'schedule' | 'design', note, at, linkId }], completeAt: '', late: false }
```

- Até 60 decisões; as mais antigas saem.
- O pedido de ajuste fecha a rodada (`round + 1`). A página manda a rodada que mostrou; rodada diferente é recusada com 409 ("Este conteúdo mudou. Atualize a página.").
- A mesma pessoa repetindo a mesma decisão na mesma rodada não muda nada.
- **Completo** quando não há aprovadores cadastrados e alguém aprova, ou quando cada aprovador tem a última decisão "aprovado" (com `resetOnChange`, só contam as da rodada atual).

### 3.4 Temas

`demand.themeApproval = { status: 'approved' | 'changes', name, note, at }`. Aprovar o tema não aprova o post. Pedido de ajuste no tema vira comentário do cliente e aviso para o dono.

### 3.5 Enviado ao cliente

`demand.sentToClientAt`: gravado quando um link que alcança a demanda é gerado, copiado ou enviado e ela está na etapa de aprovação. A tela mostra a marca só se ela é mais nova que a entrada da demanda na etapa atual (último histórico), então sair e voltar limpa a marca sem código extra.

## 4. Efeitos da decisão completa

| Item | Aprovado | Pedido de ajuste |
|---|---|---|
| Post `in_review` com data no futuro | `social-review` aprovado com autor "{nomes} (cliente)": vira `scheduled`; a demanda vai para Agendado (reconciliação que já existe) | `social-review` recusado com a nota "{Tipo}: {comentário}": volta para rascunho; a demanda volta para a última etapa de produção, com o comentário do cliente e aviso (já existe) |
| Post `in_review` com data já passada | Fica `in_review` com `completeAt` e `late: true`; aviso para o dono e a pessoa da etapa: "aprovado depois do horário, escolha nova data". Nada é publicado sozinho | igual acima |
| Demanda geral na fase `approval` | Vai para a etapa seguinte; fecha se ela for `done` | Volta para a última etapa `doing` antes da aprovação, com comentário do cliente e aviso para a pessoa da etapa e o dono |

O comando é `client-approval-decide`, só do servidor (fora de `authorization.mjs`, então `/api/action` recusa). Ele roda dentro do mesmo envoltório de reconciliação dos comandos `social-*` em `model.mjs`.

## 5. O que o cliente vê (lista fechada)

Montado no servidor (`clientView`), só com: nome da subconta, fuso, idioma, escopo, mês; por item: chave, tipo, título, data, situação para o cliente, legenda e textos por rede, primeiro comentário, mídia, rodada, quem aprovou, quem falta, comentários do próprio cliente; o briefing só com `showBriefing`. Nunca: comentários da equipe, histórico, pessoas, prazos internos, ids de pessoas, outras subcontas.

Situação para o cliente: `production` (rascunho ligado a demanda, ou demanda geral antes da aprovação: só título e data), `waiting`, `approved` (agendado, falhou, ou aprovado depois do horário), `published`. Rascunho do planejador sem demanda nunca aparece.

## 6. Rotas

- Equipe: `POST /api/production/approval?workspace=<id>`, ações `list`, `create`, `revoke`, `send-whatsapp`. Exige o módulo Produção e a capacidade `clientLinks` (padrão: Agency Owner, Agency Admin, Account Admin).
- Cliente: `GET /aprovar/<subconta>/<id>` (página), `POST /api/client-approval?workspace=<id>` com `{ linkId, token, action: 'view' | 'decide' | 'theme' }`. Limite por conexão: 60 leituras e 20 decisões a cada 10 minutos. Link desconhecido, segredo errado, expirado ou desativado: 404 com a mesma mensagem.
- Página com `noindex`, `Referrer-Policy: no-referrer`, CSP só `self`, texto por `textContent`.

## 7. Critérios de aceite (viram testes)

1. Link de item aprova só aquele item; decidir outro item com o mesmo link é recusado.
2. Link do mês não mostra item de outro mês nem rascunho do planejador sem demanda.
3. Pedido de ajuste devolve a demanda para a etapa de produção, com o comentário do cliente e o tipo, e avisa a pessoa da etapa e o dono.
4. Com 3 aprovadores, duas aprovações não agendam e a terceira agenda.
5. Com `resetOnChange` desligado, depois de um ajuste só quem pediu o ajuste precisa aprovar de novo.
6. Decisão com rodada velha é recusada com 409.
7. Aprovado depois do horário não publica e avisa.
8. Demanda geral aprovada avança; com ajuste, volta.
9. Link desativado ou expirado responde 404; segredo errado também.
10. A resposta pública não traz briefing (com a opção desligada), comentários da equipe, histórico nem ids de pessoas.
11. `/api/action` recusa `client-approval-decide`.

## 8. Documentação

Artigo novo `docs-site/src/content/docs/producao/aprovacao-do-cliente.mdx` (do modelo), linha em Novidades, `npm run docs:secoes`, marca em `docs-site/cobertura.json`. Prints da Agência Demo local.
