# Telefonia sai do graao e cotas de e-mail e Google Maps: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tirar a telefonia (Twilio) do graao e limitar, por plano da agência e por subconta, os e-mails enviados pelo Resend e as consultas pagas ao Google Maps da prospecção.

**Architecture:** são duas entregas que não dependem uma da outra.
- **PR A** remove a telefonia inteira: números, ligações pelo graao, discador, URA, Voice AI e consulta de número. Nenhum dado guardado é apagado.
- **PR B** cria um contador mensal atômico por agência e por subconta: tabela `go_usage`, funções `go_usage_take` e `go_usage_give`, e o mesmo esquema no SQLite. As regras puras ficam em `usage-quota-model.mjs` e as cotas entram em `planLimits`. Cada envio pede a cota antes de chamar o Resend ou o Google e devolve o que não saiu.

**Tech Stack:**
- Node 24 ESM sem framework e `node:test`;
- `node:sqlite` e Supabase/PostgREST (`storage.mjs`);
- front em `ui/`, espelhado em `public/` por `node scripts/sync-public.mjs`.

**Spec:** a seção "Desenho" abaixo. Os planos da agência vêm de `docs/superpowers/specs/2026-11-30-planos-agencia-design.md` (seção 5.4) e `docs/superpowers/plans/2026-11-30-planos-agencia.md`.

## Desenho (01/12/2026)

**Decisão do usuário:** a telefonia sai da plataforma. E-mail (Resend) e prospecção (Google Maps) ganham limite por plano da agência e por conta.

**Escolhas do plano.** O usuário pode mudar qualquer uma. Os números ficam num lugar só, em `planLimits`.

1. **Cotas mensais da agência.** O mês segue o calendário no fuso `America/Sao_Paulo`.

   | | Starter | Unlimited | Agency Pro |
   |---|---|---|---|
   | `emailMonth`: e-mails enviados pelas subcontas | 2.000 | 10.000 | 25.000 |
   | `placesMonth`: consultas pagas ao Google Maps | 100 | 400 | 1.000 |

   - A agência raiz não tem limite: o uso dela é contado, mas nada trava.
   - O teste antigo sem cartão usa as cotas do Agency Pro, a mesma regra de `effectivePlan`.
   - Um plano desconhecido ou vazio usa as cotas do Starter.
2. **Limite por subconta (só e-mail).** A agência pode pôr um teto mensal de e-mails em cada subconta. Vazio quer dizer que a subconta usa o total da agência. O envio para no que acabar primeiro. A prospecção é da agência e não roda nas subcontas, então o limite do Google Maps é só da agência.
3. **O que conta como e-mail.** Conta 1 por destinatário em:
   - campanhas e sequências;
   - e-mails de fluxos;
   - e-mail escrito em Conversas;
   - documentos, orçamentos, faturas, recibos, cartões-presente, carrinho e pedidos de avaliação;
   - relatórios agendados;
   - e-mail de teste do editor.

   **Não conta e nunca trava:** login do portal do cliente, avisos de cobrança do graao, alertas da página Plataforma e avisos de WhatsApp para a equipe.
4. **O que conta como consulta ao Google Maps.** Conta 1 por chamada paga:
   - cada termo de uma busca (Text Search);
   - cada empresa lida ao vivo (Place Details) na lista, no relatório público e na auditoria;
   - o `findPlace` da auditoria.

   A geocodificação não conta, porque o Google dá 10 mil por mês. O que vem do cache em memória também não conta.
5. **Quando a cota acaba.** O erro é `429` com `code: 'USAGE_LIMIT'`, `kind` (`'email'` ou `'places'`), `scope` (`'agency'` ou `'account'`) e `resetsAt` (ISO do 1º dia do mês seguinte, 00:00 em São Paulo).

   **E-mail:**
   - a campanha fica "Pausada: limite de e-mails do mês", com os destinatários que faltam na fila. Ela volta sozinha no mês seguinte ou quando a cota subir;
   - o e-mail de fluxo sai com o resultado `erro: limite de e-mails do mês atingido`;
   - Conversas e o e-mail de teste respondem 429;
   - os documentos registram a falha na trilha e seguem pelo WhatsApp quando ele foi escolhido.

   **Google Maps:**
   - a busca continua pelo OpenStreetMap (`prospecting-osm.mjs`, grátis), com o aviso `notice: 'places-quota'`;
   - a lista e o relatório público mostram só o que está salvo;
   - a auditoria roda sem a parte do Google.
6. **Avisos.** Quando o uso da agência passa de 80% e de 100% de uma cota, o dono da agência recebe um e-mail de sistema (que não conta) e a tela da agência mostra uma faixa. É um aviso por nível por mês.
7. **Telas:**
   - Configurações da agência → Plano e cobrança ganha o bloco "Uso do mês": duas barras com usado, total e data de renovação, e a lista de subcontas com os e-mails do mês e o teto.
   - O teto da subconta é editado no diálogo da subconta, no campo "Limite de e-mails por mês".
   - A página Plataforma (só o dono do graao) mostra o uso de cada agência.
8. **Sem cobrança de excedente** nesta entrega. Pacotes extras ficam para depois.
9. **Telefonia.** Saem:
   - os gatilhos `call_details`, `dialer_disposition`, `voice_ai_ended`, `phone_validated` e `ivr_call`;
   - as ações `call`, `voicemail_drop`, `dialer_add`, `voice_ai_call`, `phone_validate`, `ivr_say`, `ivr_gather`, `ivr_connect`, `ivr_record` e `ivr_hangup`;
   - Configurações → Telefonia e Conversas → Discador;
   - os webhooks da Twilio;
   - o leitor da Twilio na página Plataforma;
   - os produtos de carteira e repasse `phone` e `voice-ai`;
   - o item `twilio` do catálogo de integrações.

   **Ficam:**
   - `log_call` (Registrar ligação), `manual_call` e o relatório Ligações, que passam a mostrar só ligações registradas;
   - a confirmação do celular da agência, que é pelo WhatsApp (`phone-verify.mjs`);
   - o canal SMS das mensagens, que não usa a Twilio.

   **Dados:**
   - nada é apagado: `s.phone`, `s.calls`, `s.dialer` e as mensagens com `channel: 'Call'` continuam no estado;
   - fluxos com etapas removidas continuam salvos. A ação responde `erro: as ligações saíram do graao`, o gatilho nunca dispara e o editor mostra a etapa com o selo "Removida";
   - execuções paradas esperando uma ligação terminam com esse erro na primeira varredura.

   **Números comprados:** um script com prévia lista os números comprados na conta Twilio do graao e os libera. O usuário roda o script depois do deploy.

## Global Constraints

- PR A: worktree nova a partir de `main`, branch `feat/telefonia-sai`. PR B: worktree nova a partir de `main` depois que a cobrança e os limites dos planos (`feat/planos-agencia-cobranca` e `feat/planos-agencia-limites`) forem mesclados, branch `feat/cotas-email-maps`. O primeiro commit de cada PR leva este plano.
- Planos e slugs: `Starter`/`starter`, `Unlimited`/`unlimited`, `Agency Pro`/`agency-pro`. A raiz é `AGENCY_ID = 'agency'`.
- Cotas: `emailMonth` 2000 / 10000 / 25000 e `placesMonth` 100 / 400 / 1000, nessa ordem de plano.
- Mês: `'YYYY-MM'` em `America/Sao_Paulo`. Erro de cota: 429 `USAGE_LIMIT` com `kind`, `scope` e `resetsAt`.
- Textos fixos:
  - `erro: limite de e-mails do mês atingido`;
  - `erro: as ligações saíram do graao`;
  - "Pausada: limite de e-mails do mês";
  - "A cota do Google Maps deste mês acabou. Estes resultados vêm do OpenStreetMap.".
- Telas: tokens de `ui/tokens.css`. Nada de `confirm`, `alert` ou `prompt` (usar `ui/ask.js`). Textos em `ui/locales/pt.js` e `ui/locales/es.js`. Rodar `node scripts/sync-public.mjs` depois de mexer em `ui/`.
- Cada PR leva o artigo em `docs-site/`, uma linha no topo de `novidades.mdx`, `docs-site/cobertura.json`, `npm run docs:secoes`, `npm run docs:catalogo` (se `ui/workflow-data.js` mudou) e prints só da Agência Demo local (CLAUDE.md).
- Testes: `node --test --test-isolation=none <arquivo>`. Suíte inteira: `npm test`. Antes de cada PR, também `npm run lint` e `npm run typecheck`.
- Nada vai para produção, para o Supabase de produção, para a Twilio ou para o Resend real sem pedido do usuário. A migração SQL é aplicada pelo usuário. PR só é mesclado com pedido.
- Repositório público: nada de números de receita, margem ou custo interno no código, na doc ou no PR.

## Review Focus

1. **A campanha bate na cota no meio do lote.** Esperado: saem só os e-mails concedidos, os outros continuam na fila sem duplicar nem sumir, e a campanha volta no mês seguinte. Teste na Task B3.
2. **Dois envios ao mesmo tempo perto do limite** (campanha e fluxo). Esperado: a soma nunca passa da cota. Teste na Task B2.
3. **O Resend recusa depois da cota pedida.** Esperado: a unidade volta para a cota. Teste na Task B3.
4. **Um fluxo antigo parado numa etapa de URA ou ligação.** Esperado: a execução termina com `erro: as ligações saíram do graao` e não fica presa para sempre. Teste na Task A1.
5. **Virada do mês em São Paulo.** 31/12 às 21:30 (00:30 UTC de 01/01) conta em dezembro. Teste na Task B1.

## Mapa de arquivos

| Arquivo | PR | Responsabilidade |
|---|---|---|
| `workflow-engine.mjs`, `ui/workflow-data.js` | A | Tira os gatilhos e as ações de telefonia; etapa removida responde erro |
| `phone-model.mjs` | A | Fica só com `callStatusLabels` e `callReport` (relatório das ligações registradas) |
| `phone-number.mjs` (novo) | A | `e164`, que sai de `twilio.mjs` |
| `model.mjs`, `server.mjs`, `routes/phone.mjs` | A | Sem comandos `phone-*`, `ivr-*`, `dialer-*` e `voice-turn`; `/api/phone/*` responde 410 |
| `twilio.mjs`, `phone-server.mjs`, `voice-ai.mjs`, `ui/dialer.js`, `ui/phone-settings.js` | A | Apagados |
| `platform-collectors.mjs`, `platform-monitor.mjs`, `ui/platform.js` | A | Sem Twilio e sem `twilioMinUsd` |
| `ui/agency-data.js`, `wallet-model.mjs` | A, B | A: sem `phone` e `voice-ai`. B: `emailMonth` e `placesMonth` em `planLimits` |
| `scripts/liberar-numeros-twilio.mjs` (novo) | A | Lista e libera os números na Twilio |
| `ghl-convert/convert.mjs` | A | `call_status` entra no que não foi importado |
| `usage-quota-model.mjs` (novo) | B | Regras puras de cota, mês, avisos e erro |
| `supabase/migrations/20261203120000_go_usage.sql` (novo), `storage.mjs` | B | Contador atômico nos dois armazenamentos |
| `usage-quota.mjs` (novo) | B | Liga o modelo ao armazenamento, à agência e aos avisos |
| `server.mjs`, `routes/action.mjs`, `routes/email.mjs`, `routes/prospect-public.mjs`, `prospecting-places.mjs`, `prospect-audit.mjs`, `email-campaign-model.mjs` | B | Pedem e devolvem cota em cada envio e consulta |
| `agency-model.mjs`, `ui/agency.js`, `ui/prospecting.js`, `ui/platform.js` | B | Teto por subconta, "Uso do mês", aviso do OpenStreetMap, uso por agência |

---

## PR A · Telefonia sai do graao (base `main`)

### Task A1: fluxos sem telefonia

**Files:**
- Modify: `workflow-engine.mjs` (casos em 383-387, 563-600 e 1360-1390, e a retomada `callInput`), `ui/workflow-data.js` (206-224 e 509-553), `model.mjs:334` (`dialerAdd`)
- Create: `phone-number.mjs`
- Test: `test/telefonia-removida.test.mjs` (novo)

**Interfaces:**
- Produces:
  - `e164(value: string, country = '55'): string` em `phone-number.mjs`, com o mesmo corpo de `twilio.mjs:13`;
  - `removedTelephony: Set<string>` exportado de `workflow-engine.mjs`, com os 15 tipos do Desenho, item 9.

- [ ] **Step 1: Write the failing tests:**
  - um fluxo salvo com a ação `call` roda e registra `erro: as ligações saíram do graao` no histórico, e a execução segue para a próxima etapa;
  - um fluxo com gatilho `call_details` não dispara quando chega um evento `call_details`;
  - uma execução parada em `ivr_gather` termina com o mesmo erro quando a varredura passa;
  - o catálogo de `ui/workflow-data.js` não tem nenhum dos 15 tipos, mas tem `log_call` e `manual_call`;
  - `log_call` continua gravando em `calls` e em `messages` com `channel: 'Call'`.
- [ ] **Step 2:** Run `node --test --test-isolation=none test/telefonia-removida.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Tirar os casos de `workflow-engine.mjs`. O `default` da ação consulta `removedTelephony` e devolve o erro. O gatilho removido devolve `false`. Mover `e164` para `phone-number.mjs` e trocar os imports.
- [ ] **Step 4:** Run the test. Expected: PASS. Then run `npm test`. Os testes que só cobrem telefonia (`test/phone.test.mjs`, `test/dialer.test.mjs`, `test/voice-ai.test.mjs`) saem na Task A2, junto com o código.
- [ ] **Step 5:** Commit `feat(telefonia): fluxos sem ligações, URA e Voice AI`.

### Task A2: servidor, plataforma e carteira sem Twilio

**Files:**
- Modify: `server.mjs` (imports em 56 e 148, `createPhoneHandler` em 374-375, outbox em 1973-1980, `phoneEnv`/`twilioRequest`/`PHONE_PUBLIC_ORIGIN`), `routes/phone.mjs`, `model.mjs` (85 e 474-489), `phone-model.mjs`, `platform-collectors.mjs:195-205` e `275`, `platform-monitor.mjs` (`twilioMinUsd`), `ui/agency-data.js` (136, 186-187 e 196), `wallet-model.mjs` (`pricingFor`), `.env.example`
- Delete: `twilio.mjs`, `phone-server.mjs`, `voice-ai.mjs`, `test/phone.test.mjs`, `test/dialer.test.mjs`, `test/voice-ai.test.mjs`
- Test: `test/telefonia-removida.test.mjs`

**Interfaces:**
- Consumes: `e164` de `phone-number.mjs` (Task A1).
- Produces: `routes/phone.mjs` exporta só `createPhoneRoutes()`, que responde `410` `{ error: 'As ligações saíram do graao.' }` em qualquer `/api/phone/*`, inclusive nos webhooks da Twilio.

- [ ] **Step 1: Write the failing tests** (no mesmo arquivo):
  - `POST /api/phone/numbers` e `POST /api/phone/twilio/voice` respondem 410;
  - item `phone-call` na outbox de um fluxo sai com `erro: as ligações saíram do graao`;
  - as leituras da página Plataforma não têm `twilio`;
  - `pricingFor` com `saas.rebill[conta] = ['phone', 'email']` devolve só `email`;
  - `walletProducts` e `rebillProducts` não têm `phone` nem `voice-ai`;
  - uma mensagem antiga com `channel: 'Call'` aparece em Conversas;
  - o comando `phone-number-save` é recusado com 400.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar e apagar os arquivos. As gravações antigas: se `phone-server.mjs` lê a gravação da Twilio na hora (`recording`), a mensagem antiga passa a mostrar "Gravação não está mais disponível". **Step 4:** PASS, depois `npm test`.
- [ ] **Step 5:** Commit `feat(telefonia): servidor e plataforma sem Twilio`.

### Task A3: telas sem telefonia

**Files:**
- Modify: `ui/app.js` (130-145 e 331-333), `ui/screens.js`, `ui/conversations.js`, `ui/agency.js:1275`, `ui/platform.js` (14 e 88), `ui/icons.js` (554 e 574), `ui/locales/pt.js`, `ui/locales/es.js`
- Delete: `ui/dialer.js`, `ui/phone-settings.js`
- Keep: `ui/call-report.js` (sem o filtro por número do graao)
- Test: `test/telefonia-ui.test.mjs` (novo)

- [ ] **Step 1: Write the failing tests** de render:
  - Configurações não tem a aba Telefonia;
  - Conversas não tem a aba Discador;
  - os links antigos `#<subconta>/settings/phone` e `#<subconta>/conversations/dialer` abrem Configurações e Conversas;
  - Relatórios → Ligações abre e não tem o filtro "Número";
  - o editor de fluxo mostra o selo "Removida" numa etapa `call` salva.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar e rodar `node scripts/sync-public.mjs`. **Step 4:** PASS, depois `npm test`.
- [ ] **Step 5:** Ver no navegador local (Agência Demo): Configurações, Conversas e um fluxo com etapa removida, nos temas claro e escuro. Guardar os prints para a doc.
- [ ] **Step 6:** Commit `feat(telefonia): telas sem telefonia`.

### Task A4: script dos números na Twilio

**Files:**
- Create: `scripts/liberar-numeros-twilio.mjs`
- Test: `test/liberar-numeros-twilio.test.mjs` (novo)

**Interfaces:**
- Produces: `releaseNumbers({ store, request, env, apply }): Promise<Array<{ workspace, number, sid, released }>>`. Percorre `store.list()` e lê `state.phone.numbers`. Com `apply: false`, só lista. Com `apply: true`, faz `DELETE https://api.twilio.com/2010-04-01/Accounts/<sid>/IncomingPhoneNumbers/<numberSid>.json` com `TWILIO_ACCOUNT_SID` e `TWILIO_AUTH_TOKEN`. O estado não muda.
- A linha de comando é `node scripts/liberar-numeros-twilio.mjs` (prévia) ou `--aplicar`. O script imprime uma linha por número e o total.

- [ ] **Step 1: Write the failing tests:**
  - com `request` falso e dois números, a prévia não faz nenhum `DELETE`;
  - `apply: true` faz dois `DELETE`;
  - um 404 da Twilio conta como liberado;
  - sem as variáveis de ambiente, o script lança "Defina TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN".
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(telefonia): script para liberar os números da Twilio`.

### Task A5: importação do GHL, documentação, site e PR A

- [ ] `ghl-convert/convert.mjs:433`: `call_status` deixa de virar `call_details` e entra na lista do que não foi importado, com o motivo "ligações não existem no graao". Ajustar o teste do conversor que cobre esse caso.
- [ ] Documentação:
  - atualizar `docs-site/src/content/docs/automacoes/acoes.mdx`, `automacoes/gatilhos.mdx`, `conversas/index.mdx` e `ia/index.mdx`;
  - rodar `grep -rli "Twilio\|Telefonia\|Discador\|Voice AI" docs-site/src/content/docs` e não deixar nenhum resultado;
  - linha em `novidades.mdx` ("As ligações saíram do graao"), `cobertura.json`, `npm run docs:catalogo`, `docs:secoes`, `docs:build` e `docs:test`.
- [ ] Site: em `landing-site/src/data/graaoContent.ts`, "Repasse de IA, e-mail e ligações aos clientes com a sua margem" vira "Repasse de IA e e-mail aos clientes com a sua margem". Rodar o build da landing. Se a sougraao/graao.com#47 ainda estiver aberta, a troca entra nela.
- [ ] Rodar `npm test`, `npm run lint` e `npm run typecheck`. Abrir o PR A. O corpo diz o que o usuário faz depois do deploy:
  1. rodar `node scripts/liberar-numeros-twilio.mjs` e depois `--aplicar`;
  2. tirar `TWILIO_*` e `PHONE_PUBLIC_ORIGIN` da Vercel;
  3. zerar o saldo e fechar a conta da Twilio;
  4. avisar as agências que usavam ligações (texto do aviso no corpo do PR).

---

## PR B · Cotas de e-mail e Google Maps (base `main` depois dos limites dos planos)

### Task B1: regras puras das cotas

**Files:**
- Modify: `ui/agency-data.js` (`planLimits`: `emailMonth` e `placesMonth`)
- Create: `usage-quota-model.mjs`
- Test: `test/usage-quota-model.test.mjs` (novo)

**Interfaces:**
- Consumes: `effectivePlan(billing)` e `planLimits` (planos da agência).
- Produces:
  - `USAGE_KINDS = ['email', 'places']`;
  - `usageMonth(now: Date): string` (`'YYYY-MM'` em São Paulo);
  - `resetsAt(now: Date): string` (ISO do 1º dia do mês seguinte, 00:00 em São Paulo, ou seja 03:00Z);
  - `agencyQuota(billing, kind): number`. Devolve `Infinity` quando `effectivePlan` é `null` e cai no Starter quando o plano é desconhecido;
  - `accountQuota(agency, accountId, kind): number`. Lê `agency.quotas.accounts[accountId][kind]`, que é inteiro de 0 a 1.000.000. Devolve `Infinity` quando não há valor e sempre `Infinity` para `places`;
  - `grant({ want, agencyUsed, agencyLimit, accountUsed, accountLimit }): { granted: number, scope: '' | 'agency' | 'account' }`. `scope` diz qual limite cortou o pedido;
  - `alertLevel(marks, kind, used, limit, month): 0 | 80 | 100`. Devolve o nível a avisar agora, ou 0 se esse nível já foi avisado no mês (`marks[kind] = { month, level }`);
  - `usageLimitError(kind, scope, now): Error` com `status: 429`, `code: 'USAGE_LIMIT'`, `kind`, `scope` e `resetsAt`;
  - `setAccountQuota(agency, { accountId, email }): void`. `email: null` remove o teto. Outro valor fora de 0 a 1.000.000 lança 400.

- [ ] **Step 1: Write the failing tests:**
  - `usageMonth(new Date('2027-01-01T00:30:00Z')) === '2026-12'`;
  - `usageMonth(new Date('2027-01-01T03:00:00Z')) === '2027-01'`;
  - `resetsAt(new Date('2026-12-15T12:00:00Z')) === '2027-01-01T03:00:00.000Z'`;
  - `agencyQuota({ status: 'Active', plan: 'Starter' }, 'email') === 2000`;
  - `agencyQuota({ status: 'Active', plan: 'Unlimited' }, 'places') === 400`;
  - `agencyQuota({ status: 'Exempt' }, 'email') === Infinity`;
  - o teste antigo sem cartão dá 25000;
  - `grant({ want: 100, agencyUsed: 1950, agencyLimit: 2000, accountUsed: 0, accountLimit: Infinity })` dá `{ granted: 50, scope: 'agency' }`;
  - com teto de subconta 30 e uso 0, dá `{ granted: 30, scope: 'account' }`;
  - `alertLevel` com uso de 80% avisa 80 uma vez no mês e 0 na segunda vez;
  - num mês novo, avisa de novo;
  - `setAccountQuota` com -1 lança 400.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(cotas): regras das cotas de e-mail e Google Maps`.

### Task B2: contador atômico nos dois armazenamentos

**Files:**
- Create: `supabase/migrations/20261203120000_go_usage.sql`
- Modify: `storage.mjs` (`createSqliteStore` e `createSupabaseStore`), `supabase/provision-storage.sql` (política, no padrão de `go_billing_ledger`)
- Test: `test/usage-store.test.mjs` (novo)

**Interfaces:**
- Produces, nos dois armazenamentos:
  - `usageTake({ agencyId, workspace, kind, month, amount, agencyLimit, accountLimit }): Promise<{ granted, agencyUsed, accountUsed }>`.
    - O limite `-1` quer dizer sem limite.
    - `workspace: ''` serve para cotas só da agência.
    - O total da agência fica na linha `workspace = '*'`.
  - `usageGive({ agencyId, workspace, kind, month, amount }): Promise<void>`. Nunca deixa o uso abaixo de 0.
  - `usageList({ agencyId, month }): Promise<Array<{ workspace, kind, used }>>`.
  - `usageAll({ month }): Promise<Array<{ agencyId, kind, used }>>`. Devolve só as linhas `'*'`.
- Tabela `go_usage`:
  - `agency_id text`, `workspace text`, `kind text check (kind in ('email','places'))`, `month text`, `used integer not null default 0 check (used >= 0)`;
  - chave primária `(agency_id, workspace, kind, month)`.
- `go_usage_take` e `go_usage_give`: `security definer`, com a mesma checagem do cabeçalho `x-go-storage-key` de `go_platform_usage`. A take trava a linha `'*'` com `for update` antes de somar. No SQLite, a mesma conta roda em `BEGIN IMMEDIATE`.

- [ ] **Step 1: Write the failing tests** (SQLite em arquivo temporário):
  - dois `usageTake` de 60 ao mesmo tempo, com limite 100, concedem 100 no total;
  - o teto da subconta corta antes do total da agência;
  - `usageGive` de 5 com uso 3 deixa 0;
  - `usageList` devolve a linha `'*'` e a da subconta;
  - limite `-1` concede tudo;
  - o texto da migração tem `for update` e a checagem de `x-go-storage-key`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. O `createSupabaseStore` chama `rpc/go_usage_take` e `rpc/go_usage_give` como `go_platform_usage`. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(cotas): contador mensal de uso por agência e subconta`.

### Task B3: e-mail pede cota

**Files:**
- Create: `usage-quota.mjs`
- Modify:
  - `server.mjs`: campanhas em 2197-2220; outbox em 1988, 1995 e 2029; relatórios em 2189; `makeServer` recebe `quota`;
  - `email-campaign-model.mjs`: `emailTake` aceita `limit` 0; comando novo `email-quota-wait`;
  - `routes/action.mjs:95`;
  - `routes/email.mjs:32`.
- Test: `test/usage-email.test.mjs` (novo)

**Interfaces:**
- Consumes: Task B1 e Task B2.
- Produces: `createUsageQuota({ store, loadAgency, changeAgency, mail, now }): {...}`, com:
  - `take(agencyId, workspace, kind, want): Promise<number>`;
  - `give(agencyId, workspace, kind, amount): Promise<void>`;
  - `require(agencyId, workspace, kind, amount = 1): Promise<void>`. Lança `usageLimitError` e devolve o que foi concedido em parte;
  - `status(agencyId): Promise<{ month, resetsAt, email: { used, limit }, places: { used, limit }, accounts: { [workspace]: { email: { used, limit } } } }>`. `Infinity` vira `null` no JSON.

  Depois de cada `take`, se `alertLevel` mandar avisar, grava `agency.usageAlerts[kind] = { month, level }` e manda o e-mail ao dono pelo `documentMail`. Falha no aviso nunca derruba o envio.
- `email-quota-wait`: grava `campaign.waiting = { reason: 'quota', until: resetsAt }`. `emailTick` ignora a campanha até `until` ou até a cota voltar a conceder.

- [ ] **Step 1: Write the failing tests** (servidor de teste com Resend falso):
  - agência Starter com 1.995 usados e campanha de 10 destinatários: saem 5, a campanha fica com `waiting.reason === 'quota'` e 5 ficam na fila;
  - no mês seguinte (relógio injetado), saem os 5;
  - o Resend recusa 2 de um lote de 10: o uso sobe 8;
  - e-mail de fluxo sem cota devolve `erro: limite de e-mails do mês atingido`;
  - `POST` de e-mail em Conversas sem cota responde 429 `USAGE_LIMIT` com `scope`;
  - o teto da subconta de 3 para o envio no 4º com `scope: 'account'`;
  - o login do portal do cliente sai e não conta;
  - passar de 80% manda um e-mail ao dono, e o segundo envio do mês não manda outro;
  - a raiz envia sem limite.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. Na campanha, `take` de até 100 antes do `email-take` com `limit: granted`. Se concedeu 0, `email-quota-wait` e sai do laço. Depois do envio, `give` do que falhou e do que não foi usado. Nos outros pontos, `require` antes do envio e `give` se o envio falhar. **Step 4:** PASS, depois `npm test`.
- [ ] **Step 5:** Commit `feat(cotas): e-mails das subcontas respeitam a cota`.

### Task B4: Google Maps pede cota

**Files:**
- Modify: `server.mjs` (`findProspects` em 1089-1107 e o op `prospecting-places` em 1133-1138), `prospecting-places.mjs` (`placeSummaries`), `prospect-audit.mjs:304`, `routes/prospect-public.mjs:44`, `ui/prospecting.js`
- Test: `test/usage-places.test.mjs` (novo)

**Interfaces:**
- Consumes: `take` e `give` (Task B3).
- Produces: `placeSummaries(placeIds, { ..., take = async n => n })`. Chama `take` com o número de ids que não estão no cache e busca só os concedidos. Os outros saem vazios. A resposta de `findProspects` ganha `notice: 'places-quota'` quando cai no OpenStreetMap por falta de cota.

- [ ] **Step 1: Write the failing tests:**
  - busca com dois termos e cota sobrando: duas chamadas ao Google e uso +2;
  - cota zerada: `provider: 'osm'`, `notice: 'places-quota'` e nenhuma chamada ao Google;
  - `placeSummaries` com 10 ids, 3 em cache e cota de 4: faz 4 chamadas;
  - a auditoria sem cota roda com `places: false`;
  - o relatório público de uma agência sem cota abre com os dados salvos;
  - a raiz busca sem limite.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. Em `ui/prospecting.js`, o aviso aparece acima dos resultados quando vem `notice`. **Step 4:** PASS, depois `npm test`.
- [ ] **Step 5:** Commit `feat(cotas): prospecção respeita a cota do Google Maps`.

### Task B5: telas de uso, teto por subconta e uso por agência

**Files:**
- Modify:
  - `agency-model.mjs`: comando `account-quota`, que chama `setAccountQuota` e exige a permissão `settings`;
  - `server.mjs`: `GET /api/agency/usage`, que chama `quota.status`;
  - `ui/agency.js`: "Uso do mês" em Plano e cobrança, o campo no diálogo da subconta (1538) e a faixa de 80% e 100%;
  - `ui/platform.js`: colunas de uso na lista Agências;
  - `ui/agency.css`, `ui/locales/pt.js`, `ui/locales/es.js`.
- Test: `test/usage-ui.test.mjs` (novo)

- [ ] **Step 1: Write the failing tests:**
  - o render de Plano e cobrança mostra "1.500 de 2.000 e-mails" e "Renova em 01/01";
  - o render mostra a faixa quando `usageAlerts.email.level === 100` no mês atual;
  - o comando `account-quota` grava o teto, e convidado sem `settings` recebe 403;
  - a lista Agências da Plataforma mostra o uso de cada agência e só o dono do graao chega a ela;
  - o diálogo da subconta salva o campo vazio como `null`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar e rodar `node scripts/sync-public.mjs`. **Step 4:** PASS, depois `npm test`.
- [ ] **Step 5:** Ver no navegador local (Agência Demo) nos temas claro e escuro e em largura de celular. Guardar os prints.
- [ ] **Step 6:** Commit `feat(cotas): uso do mês e teto de e-mails por subconta`.

### Task B6: documentação, site e PR B

- [ ] Criar o artigo `docs-site/src/content/docs/agencia/cotas-do-plano.mdx` no modelo `_modelo.mdx`. Ele explica:
  - o que conta;
  - o que acontece quando acaba;
  - o OpenStreetMap;
  - o teto por subconta;
  - os avisos.

  Atualizar também `agencia/plano-do-graao.mdx`, `agencia/prospeccao.mdx` e o artigo de campanhas de e-mail. Depois, linha em `novidades.mdx`, `cobertura.json`, `docs:secoes`, `docs:build` e `docs:test`, e enviar os prints com `npm run docs:midia`.
- [ ] Site: `PLAN_MATRIX` em `landing-site/src/data/graaoContent.ts` ganha as linhas "E-mails por mês" (2.000 / 10.000 / 25.000) e "Consultas ao Google Maps por mês" (100 / 400 / 1.000). A pergunta `custos-adicionais` do FAQ cita as cotas. Rodar o build da landing.
- [ ] Rodar `npm test`, `npm run lint` e `npm run typecheck`. Abrir o PR B. O corpo pede ao usuário que aplique `supabase/migrations/20261203120000_go_usage.sql` no Supabase de produção, com o SHA-256 da chave trocado como no `provision-storage.sql`, antes do deploy.
