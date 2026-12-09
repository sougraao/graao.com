# Planos da agência com cartão na criação da conta

Data: 30/11/2026. Parte do desenho de 25/11 (`2026-11-25-cobranca-agencia-design.md`) e troca o que o usuário decidiu de novo hoje.

O que continua valendo de 25/11:

- 5.2: celular confirmado pelo WhatsApp. Já está em produção.
- 5.4: tabela de limites dos planos.
- 5.5: afiliados. Fica para depois.

O que este documento substitui: as seções 5.1 (linha do tempo) e 5.3 (teste, extensão e pagamento).

## 1. Para que serve

Hoje a pessoa entra com o Google, confirma o celular e ganha 15 dias de teste. Depois disso, nada acontece:

- o plano da agência é só um nome, que a própria agência troca em Configurações sem pagar;
- ninguém é cobrado e ninguém é bloqueado;
- o site graao.com não mostra preço.

Esta entrega faz o graao receber das agências como o GHL recebe. O cartão é cadastrado na criação da conta, o teste é de 15 dias grátis e a cobrança é automática a partir do 15º dia. Quem não paga é bloqueado, cada plano libera só o que a tabela diz e os preços ficam públicos no site.

Decisões do usuário (30/11/2026):

- **Cartão na criação da conta**, como no GHL, no lugar dos 15 dias sem cartão decididos em 25/11.
- **O cartão é digitado na página do AbacatePay.** O graao cria uma assinatura com 15 dias de teste no produto e o AbacatePay cuida da cobrança e das renovações.
- **Tabela de limites de 25/11 sem mudanças.** Nenhuma outra restrição.
- **Agência bloqueada perde também as chaves de API e o MCP** (opção 1A). Páginas, formulários, webhooks que chegam e automações continuam.
- **O dono do graao ganha um ajuste manual** na página Plataforma (opção 2A): liberar uma agência sem cobrança, com motivo, e reler o estado no AbacatePay.

Continuam valendo de 25/11: planos de R$ 97, R$ 297 e R$ 497 por mês; sem cupom; sem plano anual; um celular por agência; a agência raiz (o próprio graao) isenta.

## 2. Objetivos, não objetivos e o que seria fracasso

Objetivos:

1. Nenhuma agência nova usa o graao sem uma assinatura com cartão cadastrado.
2. No 15º dia o AbacatePay cobra o plano escolhido, sem ninguém fazer nada.
3. Quem não paga perde o acesso ao painel. Quem paga não percebe nada.
4. Cada plano libera exatamente o que está na tabela da seção 5.4.
5. O graao.com mostra os três planos com preço, e o botão leva direto ao cadastro.

Não objetivos:

- plano anual, cupom e cobrança proporcional na troca de plano;
- nota fiscal do graao;
- afiliados (PR 4 de 25/11);
- extensão do teste;
- formulário de cartão dentro do graao;
- troca de gateway.

Seria fracasso, mesmo funcionando:

- Cobrar a agência duas vezes, por exemplo com dois cliques ou duas abas gerando duas assinaturas.
- Cobrar alguém durante o teste, ou cobrar quem cancelou antes do 15º dia.
- A agência cadastrar o cartão e ficar presa na tela de plano porque o aviso do AbacatePay atrasou.
- Bloquear quem pagou.
- Os clientes finais das agências (sites, formulários, lojas, automações) pararem por causa do bloqueio da agência.
- Uma agência atual perder dados ou acesso sem aviso.
- Um evento do plano de uma agência mexer nas subcontas da própria raiz, ou o contrário.

## 3. Restrições

**AbacatePay v2:**
- O teste grátis vai de 1 a 90 dias, aceita só cartão e é definido no produto (`trialDays`). O código atual cria o produto com o sufixo `-t<dias>` (`abacatepay.mjs:261`).
- Não existe rota para estender um teste que já começou.
- A troca de plano vale no próximo ciclo, sem cobrança proporcional.
- O cancelamento pela API vale na hora.
- `retryPolicy` aceita até 10 tentativas, com intervalo de 1 a 30 dias.
- Assinaturas em produção exigem que a conta tenha "assinaturas liberadas".

**A conta do graao no AbacatePay** é a conexão de agência da agência raiz (`AGENCY_ID = 'agency'`, escopo `agency`). Ela também cobra os planos SaaS das subcontas da própria raiz (`subscriptionEvent`, `abacatepay.mjs:328`). Os dois fluxos usam o mesmo webhook (`/api/abacatepay/webhook/agency/agency`) e não podem se misturar.

**Livro:** a tabela `go_billing_ledger` já aceita `layer = 'platform'` e `kind = 'plan_payment'`. Não precisa de migração.

**Confirmação do celular:** hoje a confirmação chama `startTrial` (`routes/verify.mjs:94`). Isso muda (seção 5.1).

**O comando `billing-plan`** (`agency-model.mjs:770`) deixa a agência escolher o próprio plano de graça. Ele precisa sair da mão da agência.

**Padrões das telas:**
- front-end só em `ui/`, espelhado em `public/` por `scripts/sync-public.mjs`;
- tokens de `ui/tokens.css`;
- sem `confirm`, `alert` ou `prompt` (usar `ui/ask.js`);
- textos em português e espanhol;
- a tela que cobre o app segue o padrão de `ui/verify.js` (`gateView`, `.vf-card`).

**Documentação:** artigo na doc.graao.com e linha nas novidades no mesmo PR (CLAUDE.md).

**Copia de trabalho:** a cópia atual tem alterações de outro trabalho ainda não salvas no git, inclusive `landing-site/index.html` e `public/index.html`. A construção é feita em uma branch nova a partir de `main`.

## 4. Abordagens consideradas

**Quando pedir o cartão** (escolha do usuário: A)

| | Como fica | Troca |
|---|---|---|
| **A. Na criação da conta** | Depois do celular, escolher o plano e cadastrar o cartão. Hoje paga R$ 0 e a primeira cobrança é no 15º dia. | Afasta curiosos e quem não cancela vira cliente. Perde a extensão de +15 dias e o teste fica só no cartão. |
| B. Depois de 15 dias sem cartão (desenho de 25/11) | A página de pagamento aparece no fim do teste. | Entra mais gente, mas mais gente some no 15º dia. |

**Como cadastrar o cartão** (escolha do usuário: A)

| | Como fica | Troca |
|---|---|---|
| **A. Página do AbacatePay, com o teste no produto** | O graao cria a assinatura e redireciona. A pessoa digita o cartão no AbacatePay e volta. | Reaproveita o que as subcontas já usam. O AbacatePay renova e tenta de novo. O cartão nunca passa pelo graao. A pessoa sai do graao por alguns segundos. |
| B. Formulário dentro do graao (checkout transparente) | Sem redirecionamento. | É cobrança avulsa, sem teste e sem renovação: o graao teria que cobrar e tentar de novo sozinho. Recusada em 25/11. |
| C. Stripe | Teste com cartão pronto e formulário embutido. | Outro contrato e outro gateway, e a cobrança das subcontas teria que ser refeita. Recusada na entrega 1. |

## 5. O desenho

### 5.1 Linha do tempo da agência

```
Google ─► confirmar celular ─► Escolha seu plano ─► AbacatePay (cartão, R$ 0 hoje) ─► Teste (15 dias) ─► 15º dia cobra ─► Ativa
                                (app fechado)

Teste ─► Cancelar ─► acesso até o fim do teste, sem cobrança ─► Bloqueada
Ativa ─► cobrança recusada ─► Em atraso (acesso normal; 8 tentativas a cada 3 dias) ─► tentativas esgotadas ─► Bloqueada
Ativa ─► Cancelar ─► acesso até o fim do mês pago ─► Bloqueada
Bloqueada ─► Pagar (cartão ou Pix, sem teste, cobra hoje) ─► Ativa
```

Estado em `agency.billing.status`. Entra um estado novo, `PlanRequired`, entre `Unverified` e `Trial`:

| Estado | Quando | O que a agência vê |
|---|---|---|
| `Unverified` | Conta criada, celular não confirmado | Tela do celular (já existe) |
| `PlanRequired` | Celular confirmado, sem assinatura começada | Tela **Escolha seu plano** (402, `code: 'PLAN_REQUIRED'`) |
| `Trial` | AbacatePay avisou `subscription.trial_started` | App aberto; limites do plano escolhido |
| `Active` | Primeira cobrança paga (`subscription.renewed`, ou `completed` no pagamento sem teste) | App aberto |
| `PastDue` | `subscription.payment_failed` de quem já pagou ao menos uma vez | App aberto, com faixa vermelha |
| `Blocked` | Tentativas esgotadas, contestação, cancelamento chegando à data, ou fim do teste antigo sem cartão | Tela de pagamento |
| `Courtesy` | O dono do graao liberou sem cobrança (seção 5.9) | App aberto, com os limites do plano que o dono escolheu |
| `Exempt` | Só a agência raiz | Nunca é cobrada nem travada |

- `blockedReason`: `payment_failed`, `cancelled`, `dispute` ou `trial_ended`. `trial_ended` só acontece para as agências que já estavam em teste antes desta entrega (seção 5.6).
- Ao confirmar o celular, `Unverified` vai para `PlanRequired`. O teste não começa mais na confirmação.
- `trialEndsAt` vem do próprio evento do AbacatePay, se ele trouxer a data da próxima cobrança. Se não trouxer, vale o momento do evento mais 15 dias.
- A função pura `agencyAccess` (`agency-billing-model.mjs`) continua sendo a única que decide o acesso. Ela passa a devolver `PLAN_REQUIRED`.
- **O que fecha:** em `PlanRequired` e em `Blocked`, ficam fechados o painel da agência e das subcontas, as chaves de API e as integrações privadas da agência (`apiCredential`, `server.mjs:913`) e o MCP. Eles respondem 402 com o mesmo `code`.
- **O que continua funcionando:** páginas publicadas, formulários, lojas, webhooks que chegam (WhatsApp, gateways), cron e automações das subcontas.

### 5.2 Tela "Escolha seu plano"

Cobre o app como a tela do celular: mais um caso de `gateView` em `ui/verify.js`, com o mesmo cartão e o mesmo "Sair".

```
┌ Escolha seu plano ──────────────────────────────────────────────┐
│ 15 dias grátis. Hoje você paga R$ 0.                            │
│ ( ) Starter R$ 97/mês     (•) Growth R$ 297/mês      ( ) Agency Pro R$ 497/mês │
│     até 3 subcontas           até 15 subcontas           até 50 subcontas      │
│                               app desktop com a marca    + modo SaaS           │
│                               repasse com margem         + subconta pela API   │
│ Primeira cobrança de R$ 297 em 15/12. Cancele antes e não paga nada.          │
│                    [ Cadastrar cartão → ]                       │
│ O cartão é cadastrado no AbacatePay. O graao não vê o número.   │
└─────────────────────────────────────────────────────────────────┘
```

- **Plano já marcado:** o que veio do site (seção 5.7). Sem isso, vem marcado o Growth.
- **Data e valor da primeira cobrança** mudam conforme o plano marcado.
- **Cadastrar cartão** chama `POST /api/billing/agency/subscribe { plan }`. O servidor cria a assinatura no AbacatePay da raiz com:
  - produto `graao-agency-<plano>-t15`, mensal, `trialDays: 15`;
  - `methods: ['CARD']`;
  - `retryPolicy: { maxRetry: 8, retryEvery: 3 }`;
  - `metadata: { agency: <id>, plan }`;
  - `completionUrl` em `/app?assinatura=ok`;
  - `returnUrl` em `/app`.

  Grava em `billing.subscription` (`checkoutId`, `url`, `plan`, `amount`, `trial: true`, `status: 'Pending'`, `createdAt`) e a tela vai para a URL do AbacatePay na mesma aba.
- **Dois cliques, duas abas ou voltar e clicar de novo:** se já existe uma assinatura `Pending` do mesmo plano, a URL dela é reaproveitada. Se o plano for outro, nasce outra assinatura, a anterior vai para `billing.previous` e a regra de duas assinaturas (seção 5.3) protege contra pagar as duas.
- **Volta do AbacatePay** (`?assinatura=ok`): a tela mostra "Confirmando seu cartão…" e consulta o estado da cobrança a cada 3 s, por até 2 min.
  - Enquanto o estado for `PlanRequired` com assinatura pendente, o servidor pergunta ao AbacatePay pela assinatura, se a API permitir ler o estado (ver seção 10).
  - Se a resposta disser teste começado ou pago, o servidor aplica como se fosse o aviso.
  - Passados os 2 min: "Ainda não recebemos a confirmação do AbacatePay. Se você cadastrou o cartão, ela chega em alguns minutos e esta tela abre sozinha." Junto aparece o botão **Cadastrar de novo**, que reaproveita o link.
- **Cartão recusado:** o AbacatePay mostra a recusa na página dele. Se a pessoa voltar sem concluir, a tela de plano aparece de novo. Se houver motivo conhecido, ele aparece numa linha de erro.
- **Quem vê os botões:** o dono da agência e quem tem permissão de configurações. Os demais convidados veem "A agência ainda não foi ativada pelo responsável" (o `AGENCY_NOT_ACTIVE` que já existe) e, se ela estiver bloqueada, "A agência está bloqueada. Fale com o responsável."

**Agência bloqueada** usa a mesma tela, com outras diferenças:
- título "Sua agência está bloqueada" e o motivo numa linha;
- sem teste: produto mensal sem `-t15`, `methods: ['CARD', 'PIX']`, cobra hoje;
- o botão vira **Pagar R$ X agora**;
- `subscription.completed` leva a `Active`.

### 5.3 Avisos do AbacatePay

O webhook de agência da raiz recebe tanto os planos das agências quanto os planos SaaS das subcontas da raiz. Para eventos `subscription.*` e para reembolso e contestação:

1. **Achar a agência pela cobrança:** procurar a agência cujo `billing.subscription` ou `billing.previous` tenha o mesmo `checkoutId` ou `subscriptionId` (por exemplo com `store.findAgency`). O `metadata.agency` serve de pista, mas só vale se bater com o que estiver gravado.
2. **Achou:** aplica a transição pura (`platformEvent`) na agência encontrada e não toca em `accounts` da raiz.
3. **Não achou:** segue o caminho de hoje (`subscriptionEvent` das subcontas da raiz).

Transições:

| Evento | Efeito |
|---|---|
| `trial_started` | `PlanRequired` → `Trial` |
| `completed` | Pagamento sem teste → `Active` |
| `renewed` | Primeira cobrança após o teste, ou renovação → `Active`; limpa as falhas |
| `payment_failed` | Quem já pagou antes → `PastDue`, faixa vermelha e e-mail ao dono, um por tentativa. Quem nunca pagou (a primeira cobrança depois do teste falhou) → `Blocked`/`payment_failed` na hora; o AbacatePay segue tentando e um `renewed` depois disso leva a `Active` |
| `cancelled` por `max_payment_retries_exceeded` | → `Blocked`/`payment_failed` |
| `cancelled` por contestação | → `Blocked`/`dispute` |
| `cancelled` feito pelo graao na data agendada | → `Blocked`/`cancelled` |
| `cancelled` por qualquer outro motivo (dono do graao no painel do AbacatePay, pagador, Pix automático recusado) | Acesso até o fim do teste ou do mês já pago, depois `Blocked`/`cancelled`. Se o último pagamento foi devolvido (arrependimento, por exemplo), `Blocked`/`cancelled` na hora |
| `plan_changed` | Só entra no histórico |

- **Fora de ordem:** um `renewed` que chega depois de `cancelled` da mesma assinatura não reativa. Uma assinatura nova é outro registro.
- **Duas assinaturas vivas** (um link antigo pago depois de outro): fica a que está em `billing.subscription` e a outra é cancelada na API na hora. Se a cancelada já tiver cobrado algo, o dono do graao recebe um aviso para devolver o valor pelo painel do AbacatePay.
- **Pagamento no livro:** `layer: 'platform'`, `kind: 'plan_payment'`, `agency_id` = raiz, comprador = a agência que pagou (nome e CPF/CNPJ do cadastro fiscal, se houver), chave `platform:abacatepay:<paymentId>`.
  - Reembolso e contestação lançam o contrário com a mesma regra de chave da entrega 1.
  - Pagamento de teste (`devMode`) não entra.
- **Reembolso** não bloqueia sozinho, como na entrega 1. Só o cancelamento por contestação bloqueia.
- Conflito de gravação responde 503, como já acontece.

### 5.4 Limites por plano

A tabela é a de 09/12/2026. Ela substitui a de 25/11: o plano do meio passou a se chamar Growth e nenhum plano tem limite infinito.

| | Starter R$ 97 | Growth R$ 297 | Agency Pro R$ 497 |
|---|---|---|---|
| Subcontas ativas | até 3 | até 15 | até 50 |
| Usuários com login (agência e clientes) | até 10 | até 50 | até 200 |
| Contatos, somando as subcontas | 7.500 | 75 mil | 500 mil |
| Contatos numa subconta (limite técnico) | 10 mil | 10 mil | 10 mil |
| Números de WhatsApp | 1 por subconta | 1 por subconta | 1 por subconta |
| Chamadas de API e MCP por minuto | 60 | 120 | 300 |
| Todas as ferramentas da subconta | sim | sim | sim |
| Apps desktop e celular com a marca da agência (`desktop-app`, `desktop-app-publish`) | não | sim | sim |
| Repassar consumo às subcontas com margem (`saas-rebilling`, `rebill-account`) | não | sim | sim |
| Modo SaaS: planos, assinatura e suspensão de subcontas (`saas-mode`, `saas-suspension`, `saas-account`, `subscribe` de subconta) | não | não | sim |
| Criar subconta pela API/MCP | não | não | sim |

- **Cotas do mês** (e-mails, mensagens de WhatsApp, ações automáticas, buscas de prospecção e armazenamento) já estão em `planLimits[plano].monthly`. A cobrança do excedente na carteira da agência fica para um plano próprio, depois destes dois PRs.
- **Enterprise** (a partir de R$ 1.497, contrato de 12 meses) é vendido sob demanda, fora da assinatura do AbacatePay. Ele entra pelo ajuste manual do dono do graao, numa etapa seguinte.

- **No teste vale o plano escolhido**, não o Agency Pro. Essa é uma mudança em relação a 25/11, explicada na seção 9.
- **`PlanRequired` e `Blocked`** não chegam a usar nada, porque o painel está fechado.
- A agência raiz não tem limite.
- **Onde trava:** sempre no servidor, nunca só na tela.
  - `createAccount` (`server.mjs:869`) e a criação pela API/MCP;
  - os comandos acima em `agency-model.mjs`;
  - o `subscribe` de subconta;
  - a reativação de subconta pausada, que também confere o limite.
- **Erro:** `403` com `code: 'PLAN_LIMIT'`, `feature` e `needs` (`Growth` ou `Agency Pro`).
- **Na tela:** o recurso aparece com um selo "Growth" ou "Agency Pro" e o botão **Mudar de plano**, em vez de sumir.
- **Contagem:** contam as subcontas ativas. Pausadas e encerradas não contam.
- **"Cabe no plano"** quer dizer duas coisas:
  - as subcontas ativas e os usuários estão dentro do limite;
  - nenhum recurso que o plano não tem está ligado: modo SaaS ligado, repasse com margem ligado, app desktop ou de celular publicado.

  Isso vale nos três momentos em que a agência escolhe um plano menor: descer de plano, pagar a partir da tela de bloqueio e assinar no fim do teste antigo (seção 5.6). Quando o plano não cabe, ele aparece desabilitado, com a lista do que precisa ser desligado, pausado ou excluído antes. **O graao nunca desliga nada sozinho:** assinaturas de subcontas, repasses e app publicado continuam como estão até a agência mexer.
- **Fonte única:** a tabela é uma só (`planLimits` em `ui/agency-data.js`), usada pelo servidor e pela tela. `agencyPlans` vira `[['Starter', 97], ['Growth', 297], ['Agency Pro', 497]]` em reais. O nome antigo gravado (`Unlimited`, slug `unlimited`) passa a ler como Growth.

### 5.5 Configurações → Plano e cobrança

Substitui a página atual, em que a agência escolhe o plano livremente. O comando `billing-plan` deixa de aceitar pedido da agência: o plano só muda pelas rotas abaixo e pelos avisos do AbacatePay.

**A página mostra:**
- plano, estado, fim do teste ou próxima cobrança e valor;
- pagamentos, com o link do recibo do AbacatePay;
- a faixa de atraso, quando houver.

**Mudar de plano** (`POST /api/billing/agency/change { plan }`):
- **Subir** libera os limites na hora. O preço novo vale a partir da próxima cobrança (`change-plan` do AbacatePay). No teste, a primeira cobrança já sai pelo plano novo.
- **Descer** só se a agência já cabe no plano menor (seção 5.4). Por exemplo, com 5 subcontas ativas, o Starter é recusado com a lista das 2 que precisam ser pausadas ou excluídas.
  - Como ela já cabe, os limites menores valem na hora: ela perde só a folga.
  - O preço menor vale a partir da próxima cobrança.

**Cancelar** (`POST /api/billing/agency/cancel`, confirmado com `ask`):
- guarda `cancelAt` igual ao fim do teste ou à próxima cobrança;
- até essa data, tudo funciona normalmente;
- nessa data, a varredura cancela na API e bloqueia;
- no teste, nada é cobrado.

**Desfazer o cancelamento:** enquanto a data não chega, o botão **Manter assinatura** apaga o `cancelAt`.

### 5.6 Agências que já existem

- **A raiz** fica `Exempt`.
- **Quem ainda está `Unverified`:** ao confirmar o celular, vai para `PlanRequired`, como as novas.
- **Quem está em `Trial` sem cartão** (confirmou o celular antes desta entrega): termina o teste.
  - Até assinar, usa os limites do Agency Pro, como em 25/11. Ninguém é travado no meio do teste. O `plan` que estiver gravado (o padrão `Starter` ou o que a agência escolheu de graça) não vale até a assinatura.
  - Quem tiver menos de 7 dias de teste no dia do deploy, inclusive quem já passou do fim, ganha `trialEndsAt` igual ao deploy mais 7 dias. Assim todos veem a faixa e recebem o e-mail antes de qualquer bloqueio.
  - Nos 3 últimos dias vê a faixa "Seu teste acaba em N dias" e recebe um e-mail 3 dias antes do fim.
  - Pode assinar antes, em Plano e cobrança. A assinatura vem com os dias que faltam de teste (produto `-t<n>`, só cartão), para não perder dias.
  - Terminado o teste sem assinatura, vai para `Blocked`/`trial_ended`, com a tela de pagamento (cartão ou Pix, cobra hoje).
- Nenhum dado muda nem é apagado. Um e-mail avisa as agências antes do deploy. O texto vai na descrição do PR e o envio é manual, pelo usuário.

### 5.7 Preços no graao.com

A seção `#planos` (`landing-site/src/components/PricingAndFAQ.tsx`, dados em `landing-site/src/data/graaoContent.ts`) troca as três faixas sem preço pelos três planos:

- nome, "R$ X/mês" e as linhas da tabela 5.4;
- botão **Começar 15 dias grátis**, que leva a `/login?plano=starter|growth|agency-pro` (o `unlimited` antigo continua valendo como Growth);
- abaixo dos cartões: "Cartão na criação da conta, R$ 0 hoje. Cancele antes do 15º dia e não paga nada." e "Mais de 50 subcontas ou uma rede de agências? Fale com a gente", que abre o modal de contato que já existe;
- o visual atual da seção é mantido, com o Growth em destaque.

O plano escolhido no site chega pré-marcado na tela de plano mesmo passando pelo login do Google e pela confirmação do celular.

### 5.8 Varredura e avisos

O cron que já chama `/api/social/cron` a cada minuto roda também `agencyBillingSweep`, no máximo uma vez por hora (a marca da última execução fica na raiz). A varredura cuida de:

- **Cancelamento agendado:** chegou a data, cancela na API e bloqueia.
- **Teste antigo sem cartão:** venceu e não há assinatura viva, bloqueia com `trial_ended`. Antes de bloquear, consulta o AbacatePay se houver assinatura pendente.
- **Teste com cartão:** não bloqueia por data. Quem cobra no 15º dia é o AbacatePay. Se passar 1 dia do `trialEndsAt` sem nenhum aviso, a varredura consulta o AbacatePay e aplica o estado que ele informar. Assim, um aviso perdido não deixa a agência de graça para sempre nem a bloqueia por engano.
- **E-mails:**
  - dia 12 do teste com cartão: "seu teste acaba em 3 dias; no dia DD/MM cobramos R$ X no cartão";
  - 3 dias antes do fim do teste antigo;
  - cada tentativa recusada;
  - bloqueio.

  Todos usam chave idempotente por agência e tipo.

### 5.9 Ajuste manual do dono do graao

Na página **Plataforma**, que só o dono do graao vê (`who.platform`), entra a lista **Agências**:
- nome, dono, celular mascarado, plano, estado e fim do teste ou próxima cobrança;
- busca por nome e filtro por estado.

Ações, cada uma confirmada com `ask` e registrada na auditoria da raiz (quem, quando, motivo):

- **Liberar sem cobrança:** escolhe o plano e escreve o motivo (obrigatório). A agência vai para `Courtesy` com esse plano e os limites dele.
  - Se houver assinatura viva no AbacatePay, ela é cancelada na hora, para não cobrar quem ganhou cortesia.
  - `Courtesy` nunca é bloqueada pela varredura.
- **Encerrar cortesia:** a agência vai para `Blocked`/`courtesy_ended` e vê a tela de pagamento, sem teste, cobrando no mesmo dia. A agência não é avisada por e-mail automaticamente; o dono avisa antes.
- **Reler do AbacatePay:** consulta a assinatura atual no gateway e aplica o estado que ele informar. Serve para aviso perdido.
- **Liberar o celular:** já existe (`a5096b7`). Só passa a aparecer também nesta lista.

## 6. Partes e ordem

Três PRs, cada um com testes, artigo na doc e linha nas novidades:

1. **Plano na criação e cobrança** (5.1, 5.2, 5.3, 5.5, 5.6, 5.8, 5.9). Cria o artigo `agencia/plano-do-graao` e atualiza `comece-aqui/criar-conta`. A lista da seção 5.9 é só do dono do graao e não ganha artigo público.
2. **Limites por plano** (5.4). Atualiza os artigos das telas que ganham selo (app desktop, configurador SaaS) e o `plano-do-graao`.
3. **Preços no graao.com** (5.7).

O PR 1 só vai para produção com a conta do graao no AbacatePay ligada na raiz e com assinaturas liberadas. Sem essa conexão, o cadastro novo mostra "cadastro temporariamente fechado", como já acontece sem a linha de confirmação. O PR 3 só vai ao ar depois do PR 1.

## 7. Antes de ir para produção (do usuário)

- Conectar o AbacatePay do graao (CNPJ do graao) na agência raiz, pedir a liberação de assinaturas e conferir que o webhook recebe `subscription.trial_started`.
- Fazer uma volta completa em modo de teste do AbacatePay: criar a conta, cadastrar o cartão de teste, simular a cobrança do 15º dia e a recusa.
- Revisar com um advogado os termos de uso e a política de privacidade, para que deixem claro:
  - a cobrança automática no 15º dia;
  - como cancelar;
  - o direito de arrependimento de 7 dias do CDC (art. 49) para contratação pela internet.
- Mandar o e-mail de aviso às agências atuais.

## 8. Testes que provam a entrega

1. Celular confirmado leva a `PlanRequired`, e o app responde 402 `PLAN_REQUIRED` até chegar `trial_started`.
2. Dois cliques em **Cadastrar cartão** com o mesmo plano geram uma assinatura só. Com plano diferente, a antiga vai para `previous`.
3. Link antigo pago depois do novo: a assinatura antiga é cancelada na API e a agência continua com uma só.
4. `trial_started` de uma agência não mexe em `accounts` da raiz, e um evento de subconta da raiz não mexe em nenhuma agência.
5. Volta do AbacatePay antes do aviso: a consulta ao gateway libera o app. Sem consulta possível, o aviso atrasado libera sozinho.
6. `renewed` após o teste leva a `Active` e lança `plan_payment` na camada `platform` uma vez, mesmo se o aviso chegar repetido.
7. `payment_failed` de quem já pagou leva a `PastDue` com acesso. Tentativas esgotadas levam a `Blocked`. Pagar pela tela de bloqueio leva a `Active`.
7b. Primeira cobrança depois do teste recusada: `Blocked` na hora. Uma nova tentativa paga leva a `Active`.
7c. Cancelamento feito no painel do AbacatePay: acesso até o fim do período. Com o último pagamento devolvido: bloqueio na hora.
7d. Plano menor com modo SaaS, repasse ligado ou app publicado aparece desabilitado, com a lista. Nada é desligado sozinho.
7e. Teste antigo com 2 dias restantes no deploy passa a ter 7. Teste antigo usa os limites do Agency Pro até assinar.
8. Cancelar no teste não cobra, mantém o acesso até o fim e então bloqueia. **Manter assinatura** antes da data desfaz o cancelamento.
9. Teste antigo sem cartão vencido bloqueia com `trial_ended`. Com assinatura em teste no gateway, não bloqueia.
10. Teste com cartão sem aviso 1 dia depois do fim: a varredura consulta e aplica.
11. Starter cria a 3ª subconta ativa e recusa a 4ª. Reativar uma pausada também é recusado acima do limite.
12. Starter recusa apps com a marca, repasse e modo SaaS. Growth recusa modo SaaS e subconta pela API. Agency Pro libera tudo até os limites da tabela. A raiz nunca é travada.
13. Descer para o Starter com 5 subcontas ativas é recusado, com a lista das 2 que precisam sair.
14. A agência não consegue mais trocar o próprio plano pelo comando `billing-plan`.
15. Convidado sem permissão de configurações não vê os botões de pagar.
16. Agência bloqueada recebe 402 nas chaves de API e no MCP. Os formulários públicos e os webhooks que chegam nas subcontas dela continuam funcionando.
17. **Liberar sem cobrança** cancela a assinatura viva, põe a agência em `Courtesy` com os limites do plano escolhido e registra a auditoria. A varredura não bloqueia `Courtesy`. **Encerrar cortesia** leva à tela de pagamento.
18. **Reler do AbacatePay** aplica o estado do gateway. Só o dono do graao chega a essas ações: qualquer outra agência recebe 403.
19. A suíte que já existe continua passando.

## 9. Escolhas feitas por mim (o usuário pode mudar)

1. **No teste vale o plano escolhido, não o Agency Pro.** Com o cartão e o plano escolhidos no primeiro dia, liberar tudo criaria um precipício no 15º dia: quem escolheu o Starter e criou 6 subcontas no teste ficaria travado. Subir de plano no teste é de graça até o 15º dia.
2. Plano pré-marcado: Growth, quando a pessoa não veio do site.
3. A extensão de +15 dias sai.
4. Quem já está em teste termina o teste sem cartão e pode assinar antes sem perder os dias restantes.
5. Com duas assinaturas vivas, fica a atual e a outra é cancelada na hora.
6. Só o dono e quem tem permissão de configurações pagam e mudam de plano.
7. Pausadas não contam no limite de subcontas. Reativar confere o limite.
8. O cancelamento pode ser desfeito até a data.
9. No site, a faixa "Operação customizada" sai e vira uma linha "Fale com a gente".
10. E-mail no dia 12 do teste com cartão, avisando a data e o valor da cobrança. Diminui contestação.
11. Atraso: 8 tentativas a cada 3 dias (cerca de 21 dias com acesso), como em 25/11. Vale só para quem já pagou: quem nunca pagou é bloqueado na primeira recusa, para o teste não virar 36 dias de graça.
12. "Cabe no plano" inclui recursos ligados, não só subcontas, e o graao nunca desliga nada sozinho.
13. Descer de plano: limites menores na hora, preço menor na próxima cobrança.
14. Cancelamento que não foi agendado pelo graao: acesso até o fim do período pago, exceto se o último pagamento foi devolvido.
15. Testes antigos: limites do Agency Pro até assinar e no mínimo 7 dias depois do deploy.
16. Cortesia cancela a assinatura viva. Encerrar a cortesia leva direto à tela de pagamento, sem novo teste e sem e-mail automático.

## 10. Para quem constrói decidir

- Nomes de arquivos e funções. A sugestão é seguir 25/11: `agency-billing-model.mjs` para as regras puras e `routes/agency-plan.mjs` para as rotas.
- Como ler o estado de uma assinatura ou de um checkout no AbacatePay v2: o endpoint e os campos. Também se o `trial_started` traz a data da próxima cobrança. Conferir na documentação do AbacatePay antes de escrever a consulta. Se não houver como ler, vale só o aviso, e a tela de espera diz isso.
- Como o plano escolhido no site atravessa o login e a confirmação do celular: cookie, armazenamento do navegador ou parâmetro no `next`.
- Texto exato das mensagens e dos e-mails, no tom do graao.
- Desenho exato das telas dentro do padrão atual.
- Testes: modelo puro com relógio injetado; webhook com payloads simulados no formato do `test/helpers/abacate.mjs`.
