# Planos da agência com cartão na criação: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a agência confirma o celular, escolhe o plano e cadastra o cartão no AbacatePay (15 dias grátis); o graao cobra, bloqueia quem não paga, aplica os limites de cada plano e mostra os preços no graao.com.

**Architecture:** regras puras em `agency-billing-model.mjs`, com relógio injetado, decidem estado, acesso, transições, varredura e se a agência cabe num plano. O servidor só aplica o veredito. A cobrança usa a conexão de agência da raiz (`AGENCY_ID = 'agency'`, escopo `agency`) no AbacatePay. Os avisos dos planos das agências são separados dos avisos das subcontas da raiz pelo id da cobrança gravado na agência. As rotas novas ficam em `routes/agency-plan.mjs`.

**Tech Stack:** Node 24 ESM sem framework, `node:test`, SQLite local e Supabase/PostgREST (`storage.mjs`), front em `ui/` espelhado em `public/` por `node scripts/sync-public.mjs`, AbacatePay v2, site de vendas em `landing-site/` (React + Vite).

**Spec:** `docs/superpowers/specs/2026-11-30-planos-agencia-design.md`. Base: `docs/superpowers/specs/2026-11-25-cobranca-agencia-design.md`.

## Global Constraints

- Trabalho numa worktree nova a partir de `main` (superpowers:using-git-worktrees), nunca na cópia principal, que tem alterações de outro trabalho ainda não salvas no git. O primeiro commit leva este plano e o desenho.
- Planos e preços mensais: `Starter` R$ 97, `Growth` R$ 297, `Agency Pro` R$ 497. Slugs: `starter`, `growth`, `agency-pro`. Sem cupom e sem plano anual. O nome antigo `Unlimited` (slug `unlimited`) lê como Growth (`planName`). Nenhum plano tem limite infinito (tabela de 09/12/2026 no desenho, seção 5.4). O Enterprise é sob demanda, fora do AbacatePay.
- Assinatura com teste: produto `graao-agency-<slug>-t15`, `trialDays: 15`, `cycle: 'MONTHLY'`, `methods: ['CARD']`. Sem teste: produto `graao-agency-<slug>`, `methods: ['CARD', 'PIX']`. Teste antigo assinando antes do fim: produto `graao-agency-<slug>-t<n>`, com os dias que faltam (1 a 15), só `CARD`.
- `retryPolicy` da assinatura da agência: `{ maxRetry: 8, retryEvery: 3 }`. `metadata: { agency: <agencyId>, plan: <nome> }`.
- `completionUrl`: `<origem>/app?assinatura=ok`. `returnUrl`: `<origem>/app`.
- Estados: `Unverified`, `PlanRequired`, `Trial`, `Active`, `PastDue`, `Blocked`, `Courtesy`, `Exempt`. `blockedReason`: `payment_failed`, `cancelled`, `dispute`, `trial_ended`, `courtesy_ended`.
- Portão: 402 com `code` `PHONE_REQUIRED`, `PLAN_REQUIRED`, `AGENCY_BLOCKED` ou `AGENCY_NOT_ACTIVE`. Limite: 403 com `code: 'PLAN_LIMIT'`, `feature` e `needs`.
- A raiz (`AGENCY_ID = 'agency'`) é `Exempt`: nunca é cobrada, travada nem bloqueada.
- Bloqueio e `PlanRequired` fecham o painel, as chaves de API, as integrações privadas e o MCP. Páginas, formulários, lojas, webhooks que chegam, cron e automações continuam.
- Livro: `layer: 'platform'`, `kind: 'plan_payment'`, `agencyId: 'agency'`, chave `platform:abacatepay:<paymentId>`. Pagamento `devMode` não entra.
- Tela de espera: consulta a cada 3 s, por até 2 min. Plano marcado por padrão: `Growth`.
- Varredura: no máximo 1 vez por hora. Consulta o gateway 1 dia depois de `trialEndsAt` sem aviso. Teste antigo: no mínimo 7 dias a partir do deploy. E-mail 3 dias antes do fim de qualquer teste.
- Telas: tokens de `ui/tokens.css`, `.set-form`, sem `confirm`, `alert` ou `prompt` (usar `ui/ask.js`), textos em `ui/locales/pt.js` e `ui/locales/es.js`, `node scripts/sync-public.mjs` depois de mexer em `ui/`.
- Cada PR leva o artigo em `docs-site/`, uma linha no topo de `novidades.mdx`, `docs-site/cobertura.json`, `npm run docs:secoes` e prints só da Agência Demo local (CLAUDE.md).
- Testes: `node --test --test-isolation=none <arquivo>`. Suíte inteira: `npm test`. Também `npm run lint` e `npm run typecheck` antes de cada PR.
- Nada vai para produção, para o Supabase de produção ou para o AbacatePay real sem pedido do usuário. Mesclar PR só com pedido.

## Review Focus

1. **A pessoa volta do AbacatePay sem cadastrar** (fecha a aba ou usa o "voltar"). Esperado: a tela de plano aparece de novo, o mesmo link é reaproveitado e nada é cobrado. Teste na Task 6.
2. **Troca de plano na tela antes de cadastrar** (Growth → Starter → Growth) e os dois links pagos depois. Esperado: fica uma assinatura viva e a outra é cancelada na API. Teste nas Tasks 2 e 6.
3. **Avisos repetidos e fora de ordem** (`renewed` duas vezes; `trial_started` depois de `renewed`). Esperado: termina em `Active` e o livro tem um lançamento só. Teste na Task 2.
4. **Cortesia dada a uma agência com assinatura em teste.** Esperado: a assinatura é cancelada, nada é cobrado no 15º dia, e encerrar a cortesia não reativa a assinatura antiga. Teste na Task 7.
5. **Teste antigo já vencido no deploy.** Esperado: ganha 7 dias e não é bloqueado na primeira varredura. Teste na Task 3.

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `agency-billing-model.mjs` | Regras puras: estados, acesso, plano efetivo, transições pelos avisos, varredura, cabe no plano |
| `ui/agency-data.js` | `agencyPlans`, `planSlugs`, `planLimits` (fonte única para servidor e tela) |
| `abacatepay.mjs` | Assinatura da agência na conta do graao, leitura, cancelamento, troca, desvio dos avisos |
| `routes/agency-plan.mjs` (novo) | `/api/billing/agency/*` (assinar, trocar, cancelar, manter, estado) e `/api/platform/agencies*` (ajuste manual) |
| `routes/payments.mjs` | Liga `onPlatformEvent` no webhook |
| `routes/verify.mjs` | Celular confirmado → `PlanRequired` |
| `routes/mcp.mjs`, `server.mjs` | Portão `PLAN_REQUIRED`, portão nas chaves de API e no MCP, cadastro fechado sem o AbacatePay do graao, varredura no cron, limites |
| `routes/social.mjs` | Cron chama a varredura |
| `routes/platform.mjs` | Exporta a checagem do dono do graao para reaproveitar |
| `storage.mjs` | `listAgencyBilling()` nos dois armazenamentos |
| `agency-model.mjs`, `authorization.mjs` | Remove `billing-plan`; travas dos comandos por plano |
| `ui/verify.js`, `ui/app.js`, `ui/login.js` | Tela "Escolha seu plano", espera da volta, plano vindo do site |
| `ui/agency.js`, `ui/agency.css`, `ui/platform.js` | Plano e cobrança, faixas, selos, lista Agências |
| `landing-site/src/data/graaoContent.ts`, `landing-site/src/components/PricingAndFAQ.tsx` | Preços no graao.com |

---

## PR 1 · Plano na criação e cobrança (branch `feat/planos-agencia-cobranca`, base `main`)

### Task 1: estados, acesso e "cabe no plano" (modelo puro)

**Files:**
- Modify: `agency-billing-model.mjs`, `ui/agency-data.js:128`
- Test: `test/agency-billing-model.test.mjs`

**Interfaces:**
- Produces:
  - `ui/agency-data.js`: `agencyPlans` (`[['Starter', 97], ['Growth', 297], ['Agency Pro', 497]]`), `planSlugs = { Starter: 'starter', Growth: 'growth', 'Agency Pro': 'agency-pro' }`, `planName(valor)` (aceita os nomes antigos), `planLimits` com subcontas, usuários, contatos, API por minuto, recursos e `monthly` (09/12/2026; a versão de 30/11 era `planLimits = { Starter: { subaccounts: 3, desktop: false, rebilling: false, saas: false, apiCreate: false }, Unlimited: { subaccounts: Infinity, desktop: true, rebilling: true, saas: false, apiCreate: false }, 'Agency Pro': { subaccounts: Infinity, desktop: true, rebilling: true, saas: true, apiCreate: true } }`.
  - `confirmPhone(billing, now): void`: `Unverified` → `PlanRequired`. Os outros estados não mudam. Substitui o uso de `startTrial` na confirmação.
  - `agencyAccess(billing, now)` → `{ status, canUse, daysLeft, gate, plan }`. `gate` é `PHONE_REQUIRED` para `Unverified`, `PLAN_REQUIRED` para `PlanRequired`, `AGENCY_BLOCKED` para `Blocked`. `plan` vem de `effectivePlan`.
  - `effectivePlan(billing): 'Starter'|'Growth'|'Agency Pro'|null`: `Exempt` → `null` (sem limite). `Trial` sem `subscription` (teste antigo) → `'Agency Pro'`. Os demais → `billing.plan`.
  - `legacyTrial(billing): boolean`: `status === 'Trial' && !billing.subscription`.
  - `planFit(plan, usage: { subaccounts: number, saas: boolean, rebilling: boolean, desktop: boolean }): string[]`: o que impede, vazio quando cabe. Itens: `'subaccounts:<excesso>'`, `'saas'`, `'rebilling'`, `'desktop'`.
  - `publicBilling(billing, now, { usage } = {})` acrescenta `effectivePlan`, `cancelAt`, `nextChargeAt`, `blockedReason`, `everPaid`, `courtesy: { plan, reason } | null` e `fit: { Starter: string[], Growth: string[], 'Agency Pro': string[] }` (só quando `usage` vem).

- [ ] **Step 1: Write the failing tests**
  - `confirmPhone` muda `Unverified` para `PlanRequired` e não mexe em `Trial`.
  - `agencyAccess`: `PlanRequired` → `{ canUse: false, gate: 'PLAN_REQUIRED' }`; `Courtesy` → `canUse: true`.
  - `effectivePlan`: `Exempt` → `null`; `{ status: 'Trial', subscription: null, plan: 'Starter' }` → `'Agency Pro'`; `{ status: 'Trial', subscription: { trial: true }, plan: 'Starter' }` → `'Starter'`.
  - `planFit('Starter', { subaccounts: 5, saas: true, rebilling: false, desktop: false })` → `['subaccounts:2', 'saas']`; `planFit('Agency Pro', …)` → `[]`.
  - `hydrateBilling` aceita `PlanRequired` e `Courtesy`; a raiz continua `Exempt`.
- [ ] **Step 2:** `node --test --test-isolation=none test/agency-billing-model.test.mjs` → FAIL.
- [ ] **Step 3:** Implementar e acrescentar os campos novos em `hydrateBilling` (`cancelAt`, `everPaid`, `previous: []`, `courtesy: null`, `warned: {}`).
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(cobranca): estados PlanRequired e Courtesy, plano efetivo e cabe no plano`.

### Task 2: transições pelos avisos do AbacatePay (modelo puro)

**Files:**
- Modify: `agency-billing-model.mjs`
- Test: `test/agency-billing-model.test.mjs`

**Interfaces:**
- Consumes: estados da Task 1.
- Produces: `platformEvent(billing, event, data, now)` → `{ effect: ''|'trial'|'active'|'past_due'|'blocked'|'scheduled_end'|'duplicate'|'ignored', payment?: { id, cents, feeCents, method, receiptUrl }, cancelSubscriptionId?: string, notify?: number }`. Muda `billing` no lugar.
  - Qual assinatura: casa `data.checkout.id` ou `data.subscription.id` com `billing.subscription`. Se casar com um item de `billing.previous` e o evento for `trial_started`, `completed` ou `renewed` com a atual viva → `effect: 'duplicate'` e `cancelSubscriptionId` da antiga. Se não casar com nada → `'ignored'`.
  - `trial_started` → `Trial`. `trialEndsAt` vem da data da próxima cobrança no evento, se houver; senão, `now` + 15 dias.
  - `completed` ou `renewed` → `Active`, `everPaid = true`, limpa `failures`, devolve `payment`.
  - `payment_failed`: com `everPaid` → `PastDue` e `notify` com o número da tentativa (uma vez por número). Sem `everPaid` → `Blocked`/`payment_failed`.
  - `cancelled` com `cancelledDueTo` `max_payment_retries_exceeded` → `Blocked`/`payment_failed`. Com `dispute_opened` → `Blocked`/`dispute`. Com `billing.cancelAt` já vencido (o graao cancelou) → `Blocked`/`cancelled`.
  - `cancelled` por outro motivo: se o último pagamento estiver marcado `refunded` → `Blocked`/`cancelled` na hora. Senão → `cancelAt` = `trialEndsAt` ou `nextChargeAt`, `effect: 'scheduled_end'`.
  - Fora de ordem: depois de `cancelled` da mesma assinatura, nada a reativa. `trial_started` depois de `Active` não volta para `Trial`.
  - `plan_changed` só entra em `billing.history`.
  - `platformRefund(billing, charge, event)` → `{ kind: 'refund'|'dispute_opened'|'dispute_won'|'dispute_lost'|'', paymentId, cents }`. Marca `refunded` no pagamento uma vez (mesma regra de `planReversal` em `abacatepay.mjs:371`).

- [ ] **Step 1: Write the failing tests**: um por linha acima, mais:
  - `renewed` repetido devolve `payment` só na primeira vez (o livro deduplica pela chave, mas o modelo não pode marcar duas vezes);
  - `trial_started` depois de `renewed` mantém `Active` (Review Focus 3);
  - link antigo em `previous` pago com a atual em `Trial` → `duplicate` com o id da antiga (Review Focus 2);
  - primeira cobrança recusada sem `everPaid` → `Blocked`; com `everPaid` → `PastDue`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar. **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(cobranca): transições do plano da agência pelos avisos`.

### Task 3: varredura (modelo puro)

**Files:**
- Modify: `agency-billing-model.mjs`
- Test: `test/agency-billing-model.test.mjs`

**Interfaces:**
- Produces:
  - `sweepDue(billing, now)` → `{ action: ''|'cancel_now'|'block_trial'|'check_gateway'|'warn_trial', key?: string }`, na ordem:
    - `cancel_now` se `cancelAt <= now`;
    - teste antigo vencido → `check_gateway` se houver assinatura pendente, senão `block_trial`;
    - teste com cartão com `trialEndsAt` + 1 dia `<= now` e ainda `Trial` → `check_gateway`;
    - faltando 3 dias ou menos e `warned.trial` vazio → `warn_trial`, com `key` `agency-trial-<trialEndsAt>`.
    - `Courtesy`, `Exempt`, `Blocked` e `PlanRequired` → `''`.
  - `legacyFloor(billing, now): boolean`: em teste antigo com menos de 7 dias, põe `trialEndsAt` = `now` + 7 dias e devolve `true`.

- [ ] **Step 1: Write the failing tests**:
  - teste antigo vencido em 2026-01-01 passa por `legacyFloor` em 2026-12-01 → `trialEndsAt` `2026-12-08T…`, e `sweepDue` no mesmo instante → `''` (Review Focus 5);
  - teste com cartão 1 dia depois do fim → `check_gateway`;
  - `cancelAt` vencido → `cancel_now`;
  - `Courtesy` vencida não faz nada;
  - aviso só uma vez.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(cobranca): varredura do plano da agência`.

### Task 4: assinatura da agência no AbacatePay do graao

**Files:**
- Modify: `abacatepay.mjs`, `test/helpers/abacate.mjs`
- Test: `test/abacatepay-platform.test.mjs` (novo)

**Interfaces:**
- Consumes: `planSlugs` (Task 1).
- Produces (no objeto devolvido por `createAbacatePayHandler`):
  - `subscribeAgency(targetAgencyId, plan, { trialDays = 0, publicOrigin })` → `{ provider: 'abacatepay', checkoutId, url, plan, amount, trial: trialDays > 0, status: 'Pending', subscriptionId: '', createdAt }`. Usa a chave da conexão `AGENCY_SCOPE` de `'agency'`. Sem conexão, erro 409 "O graao ainda não ligou a cobrança. Tente de novo mais tarde." Produto, `methods`, `retryPolicy`, `metadata`, `completionUrl` e `returnUrl` exatamente como nas Global Constraints.
  - `readAgencySubscription({ subscriptionId, checkoutId })` → `{ status: 'PENDING'|'TRIAL'|'ACTIVE'|'CANCELLED', nextChargeAt } | null`. **Primeiro**, conferir na documentação do AbacatePay v2 qual rota lê uma assinatura e quais campos traz. Sem rota, devolver `null` e anotar no PR. `null` desliga as consultas ao gateway: a tela e a varredura passam a esperar o aviso.
  - `cancelAgencySubscription(subscriptionId)`: ignora "not found" e "not active", como `cancelSubscription`.
  - `changeAgencyPlan(subscriptionId, plan)`: troca para o produto sem teste do plano novo (vale no próximo ciclo).
  - No `receive`, para `agencyId === 'agency'` e escopo `agency`, antes de `subscriptionEvent` e de `planReversal`: `findPlatformAgency({ checkoutId, subscriptionId })`, recebido como dependência, procura a agência com `store.findAgency({ billing: { subscription: { checkoutId } } })` e depois em `billing.previous`. Se achar, chama `onPlatformEvent(targetId, event, data, { devMode, charge })` e não toca em `accounts` da raiz. `metadata.agency` só é usado se bater com a agência achada.
- `test/helpers/abacate.mjs`: o falso passa a guardar `trialDays` e `cycle` dos produtos, responde à rota de leitura escolhida e a `/v2/subscriptions/change-plan`, e permite marcar o estado de uma assinatura.

- [ ] **Step 1: Write the failing tests**:
  - assinar com teste cria `graao-agency-growth-t15` uma vez, com `methods: ['CARD']` e `retryPolicy {8,3}`;
  - sem teste usa `['CARD','PIX']`;
  - sem conexão na raiz → 409 com a frase acima;
  - `trial_started` cujo `checkoutId` está em `agency-x` chega a `onPlatformEvent('agency-x', …)` e não muda `accounts` da raiz;
  - aviso de uma subconta SaaS da raiz continua indo para `subscriptionEvent`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS, mais `node --test --test-isolation=none test/abacatepay.test.mjs test/billing-webhook.test.mjs` sem regressão.
- [ ] **Step 5:** Commit `feat(cobranca): assinatura da agência no AbacatePay do graao`.

### Task 5: portão (celular, plano, API e MCP, cadastro)

**Files:**
- Modify: `routes/verify.mjs:94`, `server.mjs` (`agencyGate` ~656, `accessContext` ~721, `apiCredential` ~913), `routes/mcp.mjs` (`grantCaller`), `agency-model.mjs:770` (remover `billing-plan`), `authorization.mjs:65`
- Test: `test/agency-gate.test.mjs`, `test/verify-route.test.mjs`, `test/mcp-acesso.test.mjs`

**Interfaces:**
- Consumes: `confirmPhone`, `agencyAccess` (Task 1).
- Produces:
  - `agencyGate` devolve `{ code: 'PLAN_REQUIRED', error: 'Escolha o plano e cadastre o cartão para começar o teste grátis.' }`.
  - Para convidado: `PHONE_REQUIRED` e `PLAN_REQUIRED` viram `AGENCY_NOT_ACTIVE`, e `AGENCY_BLOCKED` vem com a frase "A agência está bloqueada. Fale com o responsável."
  - `apiCredential` e `grantCaller` recusam com 402 e o mesmo `code` quando `agencyGate(agency, false)` fecha. Usam a mesma condição `verifyOn` do painel.
  - Na Vercel, criar agência nova exige `abacate.connected('agency', 'agency')`. Sem isso, `SIGNUP_CLOSED`. Fora da Vercel continua aberto.
  - O comando `billing-plan` deixa de existir (o caso em `agency-model.mjs`, a entrada em `authorization.mjs` e o formulário em `ui/agency.js:1182`, que a Task 8 substitui).

- [ ] **Step 1: Write the failing tests**:
  - confirmar o celular leva a `PlanRequired`, e `/api/workspaces` responde 402 `PLAN_REQUIRED`;
  - convidado da mesma agência recebe `AGENCY_NOT_ACTIVE`;
  - chave de API de agência `Blocked` recebe 402 `AGENCY_BLOCKED` em `/api/mcp/<subconta>` e na API pública;
  - formulário público da subconta da agência bloqueada continua respondendo 200;
  - `POST /api/agency/action { type: 'billing-plan' }` é recusado;
  - na Vercel, sem AbacatePay na raiz, o primeiro login responde `SIGNUP_CLOSED`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS, mais `npm test` (o `test/helpers/verified-agencies.mjs` continua pondo as agências de teste em `Trial` sem assinatura, que é teste antigo e usa os limites do Agency Pro).
- [ ] **Step 5:** Commit `feat(cobranca): portão do plano, da API e do MCP`.

### Task 6: rotas, avisos, livro, e-mails e varredura

**Files:**
- Create: `routes/agency-plan.mjs`
- Modify: `server.mjs` (montar a rota; `agencyBillingSweep`), `routes/payments.mjs` (`onPlatformEvent`), `routes/social.mjs` (cron), `storage.mjs` (`listAgencyBilling`)
- Test: `test/agency-plan-route.test.mjs` (novo, sobre `startBilling` de `test/helpers/abacate.mjs`)

**Interfaces:**
- Consumes: Tasks 1 a 5.
- Produces:
  - `GET /api/billing/agency` → `publicBilling(…, { usage })`. Enquanto o estado for `PlanRequired` com assinatura pendente, consulta `readAgencySubscription` no máximo uma vez a cada 10 s por agência e aplica o resultado como aviso.
  - `POST /api/billing/agency/subscribe { plan }` → `{ url }`. Só o dono ou quem tem `settings`.
    - `PlanRequired`: teste de 15 dias.
    - Teste antigo: teste com os dias que faltam.
    - `Blocked`: sem teste.
    - O plano precisa caber (`planFit` vazio). Senão, 409 `PLAN_DOES_NOT_FIT` com a lista.
    - Assinatura `Pending` do mesmo plano: devolve a mesma `url`.
    - Plano diferente: a pendente vai para `billing.previous` (até 12) e nasce outra. Dois pedidos ao mesmo tempo: fica a primeira gravada, como em `routes/billing.mjs:28`.
  - `POST /api/billing/agency/change { plan }`:
    - subir: `changeAgencyPlan`, e `billing.plan` muda na hora;
    - descer: só com `planFit` vazio; `billing.plan` muda na hora e o preço vale no próximo ciclo.
  - `POST /api/billing/agency/cancel` grava `cancelAt` (fim do teste ou próxima cobrança). `POST /api/billing/agency/keep` apaga `cancelAt`.
  - `onPlatformEvent(targetId, event, data, { devMode, charge })` aplica `platformEvent` ou `platformRefund` em `changeAgency(targetId)`. Com `payment` e sem `devMode`, lança `postFact` na raiz (`layer: 'platform'`, `kind: 'plan_payment'`, chave `platform:abacatepay:<id>`, `detail: { agency: targetId, plan }`). Reembolsos usam a mesma chave contrária da entrega 1. `duplicate` → `cancelAgencySubscription` e e-mail ao dono do graao se a antiga já cobrou. `notify` → e-mail aos administradores da agência, com chave `agency-plan-failed-<subscriptionId>-<n>-<email>`. `blocked` → e-mail aos administradores, com chave `agency-plan-blocked-<subscriptionId>-<email>`.
  - `store.listAgencyBilling()` → `[{ id, billing, company: { name }, profile: { name, email } }]`, só agências (`id = 'agency'` ou `agency-*`). No Supabase, com `select=id,billing:state->billing,company:state->company,profile:state->profile`.
  - `agencyBillingSweep(now)`, chamado pelo cron de `/api/social/cron` depois do `platformMonitor`:
    - roda no máximo 1 vez por hora (marca `billing.sweptAt` da raiz);
    - na primeira passada, aplica `legacyFloor` em todas (marca `billing.legacyFloorAt` da raiz);
    - depois executa o `sweepDue` de cada agência: `cancel_now` → `cancelAgencySubscription` + `Blocked`/`cancelled`; `check_gateway` → `readAgencySubscription` e aplica; `block_trial` → `Blocked`/`trial_ended` + e-mail; `warn_trial` → e-mail "seu teste acaba em 3 dias; no dia DD/MM cobramos R$ X no cartão" (ou "escolha um plano", no teste antigo).

- [ ] **Step 1: Write the failing tests**:
  - assinar devolve a URL do falso, e o segundo clique devolve a mesma (Review Focus 1);
  - trocar de plano antes de cadastrar move a pendente para `previous`; pagar as duas cancela a antiga na API (Review Focus 2);
  - `trial_started` libera `/api/workspaces`;
  - `renewed` lança um `plan_payment` na camada `platform` e o reenvio não duplica (`rows('platform')`);
  - convidado sem `settings` recebe 403 ao assinar;
  - descer para o Starter com 5 subcontas ativas → 409 com `subaccounts:2`;
  - cancelar no teste e manter;
  - a varredura bloqueia o teste antigo vencido depois do piso de 7 dias e não bloqueia quando o gateway diz que há teste;
  - e-mail do aviso enviado uma vez.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS, mais `npm test`.
- [ ] **Step 5:** Commit `feat(cobranca): rotas, avisos, livro e varredura do plano da agência`.

### Task 7: ajuste manual do dono do graao

**Files:**
- Modify: `routes/platform.mjs` (exportar `platformOwner`), `routes/agency-plan.mjs`, `ui/platform.js`, `ui/agency.js` (página `plataforma`)
- Test: `test/agency-plan-route.test.mjs`, `test/platform-ui.test.mjs`

**Interfaces:**
- Consumes: `listAgencyBilling`, `cancelAgencySubscription`, `readAgencySubscription`, `recordAudit`.
- Produces (todas com `platformOwner`; as outras sessões recebem 404, como as rotas da Plataforma):
  - `GET /api/platform/agencies` → `[{ id, name, owner, phone: '•••• 1234', status, plan, effectivePlan, trialEndsAt, nextChargeAt, courtesy }]`.
  - `POST /api/platform/agencies/courtesy { agencyId, plan, reason }`: o motivo é obrigatório (3 a 200 caracteres). Faz `cancelAgencySubscription` da viva, depois `status: 'Courtesy'`, `plan`, `courtesy: { plan, reason, by, at }`, e audita na raiz.
  - `POST /api/platform/agencies/end-courtesy { agencyId }` → `Blocked`/`courtesy_ended`, `subscription: null`, e audita.
  - `POST /api/platform/agencies/resync { agencyId }` → `readAgencySubscription` e aplica. Sem leitura no gateway, 409 "O AbacatePay não permite consultar a assinatura."
  - Na tela: a seção **Agências** na página Plataforma, com busca, filtro por estado e as três ações confirmadas com `ask`. O **Liberar o celular** que já existe aparece na mesma linha.

- [ ] **Step 1: Write the failing tests**:
  - cortesia sobre uma agência em teste cancela a assinatura no falso, libera o acesso e a varredura não a bloqueia;
  - encerrar leva a 402 `AGENCY_BLOCKED` e a uma assinatura nova sem teste (Review Focus 4);
  - outra agência recebe 404;
  - motivo vazio → 400;
  - a lista mascara o celular.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(cobranca): ajuste manual do plano das agências na Plataforma`.

### Task 8: telas (escolha do plano, espera, plano e cobrança, faixas)

**Files:**
- Modify: `ui/verify.js`, `ui/app.js:182-206`, `ui/login.js`, `ui/agency.js` (`settings` → `['billing', 'Plano e cobrança']`, página nova no lugar de `ui/agency.js:1182`, faixas), `ui/agency.css`, `ui/locales/pt.js`, `ui/locales/es.js`
- Test: `test/verify-ui.test.mjs`, `test/agency-plan-ui.test.mjs` (novo)

**Interfaces:**
- Consumes: `GET/POST /api/billing/agency*` (Task 6), `agencyPlans`, `planLimits` (Task 1).
- Produces:
  - `planView(billing, state, { plan })` em `ui/verify.js`, usado por `gateView` em `PLAN_REQUIRED` e, para quem paga, em `AGENCY_BLOCKED`. Conteúdo como no desenho, seção 5.2:
    - três escolhas, com o preço e as linhas de `planLimits`;
    - frase com a data e o valor da primeira cobrança;
    - botão **Cadastrar cartão** (ou **Pagar R$ X agora** no bloqueio);
    - plano que não cabe fica desabilitado, com a lista do `fit`.
  - **Espera:** com `?assinatura=ok`, consulta `GET /api/billing/agency` a cada 3 s, por até 2 min, e recarrega quando o portão abre. Depois de 2 min, mostra a frase do desenho e o botão **Cadastrar de novo**.
  - **Plano vindo do site:** `ui/login.js` guarda `?plano=` (`starter`, `growth` ou `agency-pro`; o `unlimited` antigo vale como Growth) em `localStorage['graao.plano']` antes do login, e a tela de plano usa e apaga. Sem isso, marca `Unlimited`.
  - **Plano e cobrança:** plano, estado, datas, pagamentos com recibo, **Mudar de plano** (planos que não cabem desabilitados, com a lista), **Cancelar assinatura** / **Manter assinatura** com `ask`.
  - **Faixas no topo do painel:** teste com 3 dias ou menos, `PastDue` em vermelho e cancelamento agendado.
  - O texto da tela do celular troca "15 dias de teste grátis, sem cartão" por "Depois da confirmação você escolhe o plano e ganha 15 dias grátis."

- [ ] **Step 1: Write the failing tests** (render puro):
  - `PLAN_REQUIRED` mostra os três preços e o botão;
  - bloqueio mostra "Pagar R$ 297 agora";
  - `fit.Starter = ['subaccounts:2']` desabilita o Starter com a frase;
  - `Plano e cobrança` nos estados Trial, PastDue, Active com `cancelAt` e Courtesy;
  - a frase de espera depois de 2 min.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar e rodar `node scripts/sync-public.mjs`. **Step 4:** PASS.
- [ ] **Step 5: Verificar no navegador** (servidor local, Agência Demo): confirmar o celular de teste, escolher o plano, voltar com `?assinatura=ok`, simular `trial_started` pelo falso, abrir Plano e cobrança, cancelar e manter. Fazer os prints de cada passo para a doc.
- [ ] **Step 6:** Commit `feat(cobranca): telas do plano da agência`.

### Task 9: documentação e PR 1

- [ ] Criar `docs-site/src/content/docs/agencia/plano-do-graao.mdx` pelo `_modelo.mdx`: para que serve, escolher o plano, cadastrar o cartão, teste, trocar, cancelar, bloqueio, perguntas (cobrança no 15º dia, Pix, arrependimento).
- [ ] Atualizar `docs-site/src/content/docs/comece-aqui/criar-conta.mdx` com o passo do plano.
- [ ] Acrescentar a linha `### 2026-MM-DD · Planos do graao` no topo de `novidades.mdx`.
- [ ] Enviar os prints com `npm run docs:midia -- enviar …` e `verificar`.
- [ ] Rodar `npm run docs:secoes`, marcar `cobertura.json` e rodar `npm run docs:build && npm run docs:test`.
- [ ] Rodar `npm test`, `npm run lint` e `npm run typecheck`.
- [ ] Commit e PR com o texto do e-mail de aviso às agências atuais e a lista "Antes de ir para produção" (desenho, seção 7) na descrição.

---

## PR 2 · Limites por plano (branch `feat/planos-agencia-limites`, base PR 1)

### Task 10: travas no servidor

**Files:**
- Modify: `agency-billing-model.mjs`, `server.mjs` (`createAccount` ~869, `syncWallets` ~1201), `agency-model.mjs` (`desktop-app`, `desktop-app-publish`, `saas-mode`, `saas-suspension`, `saas-rebilling`, `saas-account`, `rebill-account`), `routes/payments.mjs:70` (`subscribe` de subconta), reativação de subconta pausada
- Test: `test/agency-limits.test.mjs` (novo)

**Interfaces:**
- Consumes: `effectivePlan`, `planLimits`, `planFit` (Task 1).
- Produces:
  - `usageOf(agency): { subaccounts, saas, rebilling, desktop }`. Conta as subcontas com `accounts[id].status === 'Active'`; `saas` é `agency.saas.enabled`; `rebilling` é a existência de algum produto com repasse ligado; `desktop` é o app publicado.
  - `requirePlan(billing, feature: 'subaccount'|'desktop'|'rebilling'|'saas'|'apiCreate', { usage })`: não faz nada quando `effectivePlan` é `null` ou o plano permite. Senão, lança 403 `PLAN_LIMIT` com `feature` e `needs` (o menor plano que permite).
  - Hoje não existe criação de subconta pela API nem pelo MCP: `apiCreate` fica só na tabela. Um comentário em `planLimits` diz que toda criação futura por API precisa chamar `requirePlan(…, 'apiCreate')`.
  - Desligar um recurso nunca é travado. Só ligar e criar.

- [ ] **Step 1: Write the failing tests**:
  - Starter cria a 3ª subconta ativa e recusa a 4ª com `needs: 'Growth'`;
  - reativar uma pausada acima do limite é recusado;
  - Starter recusa `desktop-app`, `saas-rebilling` e `saas-mode`;
  - Growth recusa `saas-mode` com `needs: 'Agency Pro'`;
  - Agency Pro, teste antigo e a raiz liberam tudo;
  - desligar o modo SaaS no Starter é aceito.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS, mais `npm test`.
- [ ] **Step 5:** Commit `feat(cobranca): limites dos planos no servidor`.

### Task 11: selos na tela, documentação e PR 2

- [ ] Em `ui/agency.js`: nos recursos travados (app desktop em White Label, Revenda com margem, Configurador SaaS, Nova subconta acima do limite), mostrar o selo com o plano necessário e o botão **Mudar de plano** (`#agency/settings/billing`) no lugar do botão de ligar. Testes de render em `test/agency-plan-ui.test.mjs`. Depois, `node scripts/sync-public.mjs` e verificação no navegador com prints.
- [ ] Atualizar os artigos `agencia/white-label.mdx` (app desktop), `agencia/criar-subconta.mdx` (limite do Starter), `agencia/plano-nao-pago.mdx` (modo SaaS só no Agency Pro) e `agencia/plano-do-graao.mdx` (tabela de limites). Também `novidades.mdx`, `cobertura.json`, `docs:secoes`, `docs:build` e `docs:test`.
- [ ] Rodar `npm test`, `lint` e `typecheck`. Commit `feat(cobranca): selos de plano nas telas` e PR.

---

## PR 3 · Preços no graao.com (branch `feat/planos-agencia-site`, base `main` depois do PR 1)

### Task 12: seção de planos do site

**Files:**
- Modify: `landing-site/src/data/graaoContent.ts` (`PRICING_SCOPE_TIERS` vira os três planos), `landing-site/src/components/PricingAndFAQ.tsx`
- Test: `test/landing.test.mjs`

**Interfaces:**
- Produces: cada cartão tem `{ id: slug, name, price, lines: string[], featured }`.
  - O Growth fica em destaque.
  - O botão **Começar 15 dias grátis** aponta para `/login?plano=<slug>` e mantém o `trackEvent('plan_selected', { tier })`.
  - Abaixo dos cartões: "Cartão na criação da conta, R$ 0 hoje. Cancele antes do 15º dia e não paga nada." e o link "Mais de 50 subcontas ou uma rede de agências? Fale com a gente", que abre `openModal('contact', …)`.
  - A faixa "Operação customizada" sai.

- [ ] **Step 1:** Teste em `test/landing.test.mjs`: o HTML gerado tem `R$ 97`, `R$ 297`, `R$ 497` e `/login?plano=growth`, e não tem "Consultar condições iniciais".
- [ ] **Step 2:** FAIL. **Step 3:** Implementar e rodar `npm run build:landing`. **Step 4:** PASS.
- [ ] **Step 5:** Ver no navegador em largura de celular e de computador, nos temas claro e escuro. Fazer o print.
- [ ] **Step 6:** Atualizar `novidades.mdx` (linha curta, link para `agencia/plano-do-graao`). Commit `feat(site): preços dos planos no graao.com` e PR.
