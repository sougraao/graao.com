# Calendário unificado com Gantt — desenho

Data: 2026-12-10 · Status: em aprovação

## Por que

Hoje cada módulo tem a própria agenda: Calendários mostra só agendamentos, Marketing tem o calendário de posts,
Eventos tem a Linha do tempo, Produção tem o quadro com prazos. Quem cuida de um cliente precisa abrir quatro telas
para saber o que acontece na semana. O pedido: **tudo que tem data aparece em Calendários**, em mês e em Gantt, e
**arrastar remarca** o item no módulo de origem.

## Objetivos

1. Calendários → aba **Calendário** passa a mostrar todos os itens com data do workspace, não só agendamentos.
2. Nova visão **Gantt** (ao lado de Mês), com zoom Dia/Semana, agrupada por tipo de item.
3. Arrastar (mouse) ou setas do teclado remarca a data, gravando pela mesma ação que o módulo de origem usa.
4. Clicar num item abre o item na tela dele (o mesmo editor do módulo).
5. Filtro por tipo (chips com a cor de cada tipo), lembrado por pessoa.

## Fora do escopo

- Os calendários de cada módulo continuam como estão (Calendários soma, não substitui).
- Criar itens de outros tipos a partir do Calendários: o botão "Novo agendamento" continua criando agendamento.
- Mudar horário pelo Gantt: o Gantt trabalha com dias; mover um agendamento troca o dia e mantém a hora.
- Esticar barras (mudar duração) pelo arraste: só mover. Duração se muda no editor do item.

## Antiobjetivos (falha mesmo funcionando)

- Remarcar algo que não pode mudar (post publicado, fatura paga, campanha de e-mail enviada, live encerrada).
  Esses itens aparecem travados, com o motivo ao passar o mouse.
- Mostrar o mesmo compromisso duas vezes (ver "Itens ligados").
- Deslocar um dia por fuso ou horário de verão: as contas de dia seguem a regra de `ui/event-timeline.js`
  (dias AAAA-MM-DD no fuso do workspace, aritmética em UTC).
- Remarcar sem o servidor conferir: a gravação passa pela ação existente, que já valida e checa permissão
  (`authorization.mjs`, acesso da Produção por papel).

## Caminhos considerados

1. **Registro de fontes no cliente (escolhido).** Um módulo `ui/agenda-sources.js` com uma entrada por tipo:
   como ler (título, início, fim, cor, link), se pode mover (e o motivo se não pode) e qual comando grava a nova
   data (`save` genérico, `social-post`, `demand-*`, etc.). A Linha do tempo dos Eventos vira um Gantt genérico,
   usado pelo Calendários e pelos Eventos. Reaproveita a validação de cada módulo; tipo novo = entrada nova.
2. Ação única "remarcar" no servidor que despacha por tipo. Regras de "pode mover?" num lugar só, mas duplica
   validações que cada módulo já tem e as cópias divergem. Descartado.
3. Tabela própria de compromissos sincronizada. Segunda cópia de cada data; fica errada na primeira edição direta
   no módulo. Descartado.

## Fontes (primeira entrega)

Todas já estão no estado da subconta na tela (`c.s.*`).

| Tipo | Coleção | Data | Grava por | Travado quando |
|---|---|---|---|---|
| Agendamento | `appointments` | `start` (+`end`) | `save` | já passou e concluído/cancelado |
| Reunião | `meetings` | `date` | `save` | tem transcrição; com `appointmentId` aparece só o agendamento |
| Post | `socialPosts` | `scheduleDate` | `social-post` | `status === 'published'` |
| Demanda (Produção) | `demands` | `due` (data e hora; prazos por etapa calculados por `stepDeadlines`) | `demand-save` com `id` | `closedAt` |
| Evento | `eventPlans` | `eventDate` | `save` (`eventPlans`, com o `revision` atual) | — |
| Item do roteiro do evento | `eventPlans[].items` | `date` | `save` (`eventPlans`, com o `revision` atual) | entrega já enviada |
| Tarefa | `tasks` | `due` | `save` | concluída |
| Oportunidade | `opportunities` | `closeDate` | `save` | Ganha/Perdida |
| Fatura | `invoices` | `due` | `save` | `Paid` ou `Void` |
| Campanha de e-mail | `emailCampaigns` (só `scheduled`; rascunho não tem data) | `scheduledAt` | comando novo `email-campaign-reschedule` | enviada/enviando |
| Webinar | `webinars[].sessions[]` | `start` de cada sessão | `save` (`webinars`) | sessão já aconteceu; sessão com inscritos (remarcar no webinar, que avisa) |
| Evento da comunidade | `communityEvents` | `start`/`end` | `save` | já aconteceu; ocorrência de série recorrente |

Fora da primeira entrega: **Live** (`liveSessions` não tem data) e **Anúncio** (`adCampaigns` vem da sincronização
com a rede, sem `start`/`end`, fora dos `fields` do `save`).

Regras de gravação, valem para todas as fontes:
- O `save` normaliza só o que chega e sobrepõe o registro: o cliente manda **o registro inteiro** com a data nova,
  nunca só a data (senão apaga `notes` e outros campos).
- Data com hora (demanda, agendamento, campanha, sessão de webinar): o arraste troca o dia e mantém a hora, no fuso
  do workspace.
- `eventPlans` exige o `revision` atual; 409 = alguém mudou antes: a barra volta e aparece o aviso.
- Webinar: cada sessão é uma barra; arrastar move só aquela sessão. Evento da comunidade recorrente: cada
  ocorrência aparece, mas travada (a série se muda no editor).

## Itens ligados

- **Demanda ↔ post:** a demanda com post vinculado (`demand.postId`) aparece uma vez, como demanda, com o ícone
  do post. Mudar o `due` já remarca o post (`reschedulePost` em `production-model.mjs`). O post vinculado não
  aparece sozinho.
- **Evento orquestrado:** itens do roteiro com vínculo (`integration.items[id]` → `taskId`, `socialPostId`,
  `emailCampaignId`) aparecem uma vez, como item do evento. As cópias geradas (tarefa, post, campanha, agendamento
  do evento) ficam ocultas no Calendário unificado.
- **Remarcar item orquestrado leva as cópias junto (decisão do usuário).** Trabalho novo no servidor: no
  `save` de `eventPlans` (junto de `eventPlanAfterSave`), quando a `date` de um item com vínculo muda, remarcar a
  tarefa (`due`), o post (`scheduleDate`, pelo `social-post`, mantendo rascunho como rascunho) e a campanha
  (`scheduledAt`) ligados; quando `eventDate` ou a agenda mudam, remarcar o agendamento de `integration.appointmentId`.
  Não mexe em post publicado nem em campanha enviada/enviando: esses ficam como estão e a gravação devolve um
  aviso ("o post X já saiu e não foi remarcado"), calculado na tela a partir do estado (o `save` continua devolvendo o id). Vale para qualquer mudança de data do evento, feita no
  Calendários ou dentro do próprio evento.

## Tela

```
Calendários
[Calendário] [Agendamentos] [Serviços] ...           [+ Novo agendamento]

Tipos: (●Agendamentos) (●Posts) (●Demandas) (●Eventos) (●Tarefas) (●Faturas) ...   [Mês | Gantt]

Mês: a grade atual, cada dia com até 3 itens (cor do tipo) e "+N".
Gantt:
             | 1  2  3  4  5  6  7  8 ...
 Posts       |
  Post Natal |       ■
 Demandas    |
  Arte promo |    ■■■■■         (segmentos por etapa)
 Eventos     |
  Evento X   |              ◆
```

- Mês: arrastar um item para outro dia remarca. Gantt: arrastar a barra na horizontal remarca; setas do
  teclado movem um dia (somam e gravam uma vez), igual à Linha do tempo de hoje.
- Itens travados: sem alça de arraste, cadeado e o motivo no título.
- Falha na gravação: a barra volta ao lugar e aparece o aviso do servidor.

## Decisões

- Do usuário: arrastar remarca no módulo de origem; caminho 1 (registro de fontes no cliente); remarcar item de
  evento orquestrado remarca as cópias geradas.
- Minhas (corrigíveis): módulos mantêm os próprios calendários; Gantt por dia; só mover, sem esticar;
  dedupe de itens ligados como acima; filtro lembrado no navegador (`localStorage`, por workspace), porque não há
  lugar para preferência por usuário no estado (`s.preferences` é a central de preferências dos contatos);
  Live e Anúncio ficam fora da primeira entrega; reunião ligada a agendamento aparece só como agendamento.

## Para quem constrói

- Extrair de `ui/event-timeline.js` um Gantt genérico (grupos, linhas, barras/marcos, arraste, teclado) e fazer a
  Linha do tempo dos Eventos usá-lo, sem mudança visível lá.
- Arquivo novo em `ui/` precisa entrar na lista de estáticos do `server.mjs`.
- Testes por fonte: ler, travar e o comando gerado ao mover; e o dedupe.
- Documentação: artigo em `docs-site` (Calendários → Calendário unificado) e linha em Novidades, no mesmo PR.
- Ramo novo a partir do `main` (o ramo atual é de outro trabalho).
