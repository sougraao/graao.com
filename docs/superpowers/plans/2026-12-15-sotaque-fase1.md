# Sotaque, fase 1: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou
> superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para
> acompanhamento.

**Objetivo:** um membro da rede social do graao liga o WhatsApp ao perfil e pratica inglês por áudio ou texto com um
tutor de IA. O resumo do progresso aparece no perfil.

**Arquitetura:**
- Módulo `sotaque/` no repositório, no mesmo padrão da `rede/`. Todo o acesso ao banco passa por funções
  `go_sotaque_*` no Supabase, chamadas pela Data API com `X-Go-Storage-Key`.
- Um processo Node, `sotaque/main.mjs`, roda num container na VPS ao lado do WuzAPI. Ele recebe o webhook pela rede
  interna do Docker, processa a fila e envia as respostas.
- O site (`routes/rede.mjs`) ganha `/sotaque`, a ligação do número e o resumo no perfil.
- Os áudios ficam num bucket R2 privado.

**Tecnologia:** Node 24 ESM (`.mjs`), `node:test`, PGlite 0.6.3 nos testes de SQL, Supabase Postgres, Cloudflare R2
(S3 assinado, `r2-storage.mjs`), OpenAI (transcrição, texto, voz), WuzAPI, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-15-sotaque-design.md` (aprovado em 15/12/2026). Leia antes de começar.

## Restrições globais

- Parta do ramo `feat/rede-fundacao`: o Sotaque depende de `go_rede_people`, `rede/db.mjs`, `routes/rede.mjs` e dos
  helpers de teste da rede. O ramo é `feat/sotaque`. Se a fundação já estiver no `main`, parta do `main`.
- Só membros ativos da rede (`go_rede_people.status = 'active'`) usam o Sotaque. O WhatsApp nunca cria conta.
- O Sotaque é incluído para todo membro e abre para todos desde o lançamento. A chave `GRAAO_SOTAQUE=1` só liga
  o módulo no site depois que o worker estiver no ar; não serve de piloto fechado.
- O nível é sempre "estimado". Nunca escreva "certificado", percentis ou comparações com outras pessoas.
- Limites padrão por pessoa e por dia (fuso `America/Sao_Paulo`), ajustáveis por ambiente:
  - `SOTAQUE_AUDIOS_DIA=20`
  - `SOTAQUE_SEGUNDOS_DIA=600`
  - `SOTAQUE_TEXTOS_DIA=100`
  - 1 lembrete por dia
- Teto da plataforma: `SOTAQUE_ORCAMENTO_MENSAL_USD`. Ao passar de 90%, o monitor avisa; em 100%, a prática pausa
  com aviso.
- Código de ligação:
  - formato `SOTAQUE-` seguido de 6 sinais de `23456789ABCDEFGHJKMNPQRSTUVWXYZ`;
  - uso único, vale 15 minutos e é guardado só como SHA-256;
  - no máximo 5 tentativas erradas por número por dia.
- Prazos de guarda:
  - áudio do aluno no R2: 90 dias (`aluno/`);
  - áudio do tutor: 30 dias (`tutor/`);
  - mensagens e avaliações: 12 meses;
  - jobs e caixa de saída: 7 dias;
  - uso diário: 13 meses;
  - números desconhecidos: 30 dias;
  - memórias: até a pessoa apagá-las ou desligar o Sotaque.
- Todo menu do bot é texto numerado. Lista interativa, quando houver, é só um extra.
- Logs sem conteúdo de mensagens nem telefone. O telefone aparece só no banco e nunca nas respostas do site.
- Tutores, questões, imagens e textos são próprios. Nada copiado de concorrentes e nenhuma pessoa real.
- Repositório público: nenhuma chave, número ou id de instância em código, teste ou documento.
- Cada PR com mudança visível traz o artigo em `docs-site/` e a linha em "Novidades", como manda o `CLAUDE.md`.
- Testes: `npm test` (todos), `node --test --test-isolation=none test/sotaque-*.test.mjs` (os do Sotaque).

## Foco da revisão

Situações que a spec implica, mas que nenhum teste óbvio cobre. Cada uma ganhou um teste na tarefa dona do código.

1. **Figurinha, imagem, vídeo, documento ou localização.** O bot responde uma vez: "Aqui eu entendo texto e áudio".
   Não há chamada à IA nem custo (Tarefa 6).
2. **Mensagem de grupo, status, canal ou enviada pelo próprio número do Sotaque.** É ignorada sem resposta e sem job
   (Tarefa 6).
3. **Número antigo sem o nono dígito.** A ligação grava o número exatamente como o WhatsApp o entrega e a busca usa o
   mesmo valor, então o número continua reconhecido nas próximas mensagens (Tarefa 1).
4. **Conta apagada ou suspensa com job na fila.** O job termina sem enviar nada e a conversa não continua (Tarefas 2
   e 6).
5. **Virada da meia-noite em São Paulo.** Limite e dias seguidos contam pela data de São Paulo, não pela UTC. Uma
   mensagem às 23h50 e outra às 00h10 contam em dias diferentes (Tarefa 2).

---

### Task 1: Banco, parte 1. Aluno, código de ligação, resumo no perfil e apagar

**Arquivos:**
- Criar:
  - `supabase/migrations/20261215120000_go_sotaque.sql`
  - `supabase/provision-sotaque.sql`
  - `sotaque/learners.mjs`
- Modificar:
  - `test/helpers/rede-db.mjs` (carregar as migrações `_go_sotaque_` e rodar `provision-sotaque.sql` depois de
    `provision-rede.sql`)
- Testar: `test/sotaque-db.test.mjs`
- Commitar junto: a spec e este plano.

**Interfaces:**
- Consome: `createTestRedeDb()`, `founderCode(db)` e `db.rpc(name, args)` de `rede/db.mjs`.
- Produz:
  - Tabelas da spec ("Dados"), com RLS e a política `go_sotaque_server`, que usa `public.go_rede_authorized()`.
  - Em `go_sotaque_learners`:
    - `person_id uuid unique references go_rede_people(id)`;
    - `phone text unique`, com o identificador do WhatsApp como ele chega;
    - `status` ∈ `pending | linked | unlinked`;
    - `settings jsonb`: `tutor`, `topic`, `fluency`, `format` ∈ `audio|text`, `reminder_at` `HH:MM`, `show_on_profile`,
      `paused`;
    - `level jsonb`: `{ cefr, confidence, pillars }`;
    - `streak int`, `last_practice_day date`, `spoken_seconds int`;
    - `consent_version text`, `consent_at`;
    - `state jsonb`: posição no nivelamento e último turno.
  - `go_sotaque_link_start(p_person uuid, p_code_hash text, p_consent text) → jsonb { expires_at }`:
    - cria o aluno `pending` se faltar;
    - invalida os códigos anteriores;
    - recusa `already_linked`.
  - `go_sotaque_link_claim(p_phone text, p_code_hash text) → jsonb learner`. Recusas:
    - `code_invalid` (inexistente, usado ou vencido);
    - `phone_taken`;
    - `too_many`;
    - `not_member` (pessoa não ativa).
  - `go_sotaque_learner_by_phone(p_phone text) → jsonb | null`: só aluno `linked` de pessoa ativa.
  - `go_sotaque_unlink(p_person uuid) → void`.
  - `go_sotaque_settings(p_person uuid, p jsonb) → jsonb learner`: só chaves conhecidas, validadas em SQL.
  - `go_sotaque_profile(p_viewer uuid, p_handle text) → jsonb | null`:
    - devolve `{ language: 'en', cefr, estimated: true, streak, hours }`;
    - responde null quando `show_on_profile` é falso, quando a aba profissional não é `network` e quem olha não é o
      dono, ou quando ainda não há nível;
    - nunca devolve telefone.
  - `go_sotaque_forget(p_person uuid) → jsonb { prefixes: text[] }`: apaga todas as linhas do Sotaque da pessoa e
    devolve os prefixos do R2 a remover.
  - Em `sotaque/learners.mjs`, a função `makeLearners({ db, now })`, que devolve:
    - `startLink(personId) → { code, expiresAt, whatsappText }`, que gera o código e envia só o hash;
    - `claim(phone, text) → learner`;
    - `byPhone(phone)`;
    - `unlink(personId)`;
    - `save(personId, input)`;
    - `summary(viewerId, handle)`;
    - `forget(personId)`;
    - `readLinkCode(text) → string | null`.
  - `CONSENT_VERSION = '2026-12'`.

- [ ] **Passo 1: criar o ramo.** `git switch -c feat/sotaque feat/rede-fundacao`. Commitar a spec e este plano.
- [ ] **Passo 2: escrever os testes que falham.** Arquivo `test/sotaque-db.test.mjs`:
  - `ligação: código vale uma vez e por 15 minutos`: claim com o código certo devolve `status: 'linked'`; o mesmo
    código de novo dá `code_invalid`; um código com `expires_at` no passado (forçado por `db.sql`) dá `code_invalid`.
  - `ligação: número já ligado a outra pessoa recusa`: Bia tenta o número da Ana e recebe `phone_taken`.
  - `ligação: 5 erros no dia bloqueiam o número`: seis tentativas com hash errado. A sexta dá `too_many`, mesmo com
    o código certo.
  - `ligação: número sem o nono dígito é reconhecido`: ligar `558188887777` faz
    `go_sotaque_learner_by_phone('558188887777')` devolver o aluno, e `5581988887777` devolver null.
  - `ligação: pessoa suspensa não liga nem é reconhecida`: claim dá `not_member`; um aluno já ligado cuja pessoa foi
    suspensa faz `by_phone` devolver null.
  - `perfil: resumo segue a aba profissional e a escolha do dono`: com privacidade `network` e
    `show_on_profile: true`, o resumo vem com `cefr`. Com `me`, Bia recebe null e Ana recebe o resumo. Com
    `show_on_profile: false`, todos recebem null. Nenhuma resposta tem a chave `phone`.
  - `apagar: forget remove tudo e devolve os prefixos`: depois de `forget`, nenhuma tabela `go_sotaque_*` tem linha
    da pessoa, e `prefixes` contém `aluno/<person_id>/` e `tutor/<person_id>/`.
  - `segurança: sem a chave do servidor nada responde`: `db.withoutKey.rpc('go_sotaque_learner_by_phone', …)` lança erro.
- [ ] **Passo 3:** `node --test --test-isolation=none test/sotaque-db.test.mjs` → FALHA (função não existe).
- [ ] **Passo 4:** escrever a migração, o provisionamento e `sotaque/learners.mjs`. As funções seguem o padrão do
  `go_rede_*`: `security invoker`, `set search_path = ''`, recusas por `raise exception '<código>'`. As tentativas
  erradas ficam em `go_sotaque_unknown_numbers (phone_hash, day, attempts, noticed_at)`.
- [ ] **Passo 5:** rodar o teste do passo 3 → PASSA. Rodar `npm test` → os testes da rede continuam passando.
- [ ] **Passo 6: commit.** `Sotaque: tabelas do aluno, ligação do WhatsApp e resumo no perfil`.

### Task 2: Banco, parte 2. Fila, caixa de saída, uso, lembretes, saúde e limpeza

**Arquivos:**
- Modificar: `supabase/migrations/20261215120000_go_sotaque.sql`, `supabase/provision-sotaque.sql`
- Criar: `sotaque/queue.mjs`
- Testar: `test/sotaque-queue.test.mjs`

**Interfaces:**
- Consome: o esquema da Tarefa 1.
- Produz:
  - `go_sotaque_receive(p_wa_id text, p_phone text, p_payload jsonb) → jsonb { job_id, duplicate }`. Ela:
    - deduplica por `wa_id`;
    - grava a mensagem recebida e o job `kind='message'` na mesma transação.
  - `go_sotaque_enqueue(p_kind text, p_learner uuid, p_payload jsonb, p_run_after timestamptz) → uuid`. Os `kind`
    possíveis são `message | memory | reminder | forget_files`.
  - `go_sotaque_claim(p_worker text, p_limit int, p_lease_seconds int) → jsonb[]`:
    - usa `FOR UPDATE SKIP LOCKED`;
    - só pega jobs com `run_after <= now()`;
    - **no máximo um job ativo por aluno**;
    - um job com posse vencida volta para a fila.
  - `go_sotaque_context(p_learner uuid) → jsonb { learner, person_active, recent (últimas 12 mensagens), memories (até 30, mais novas primeiro), usage_today }`.
  - `go_sotaque_job_finish(p_job uuid, p_worker text, p_result jsonb) → void`. Grava, numa transação só:
    - `p_result.messages[]` (mensagens do tutor);
    - `p_result.inbound_patch` (transcrição, confiança, avaliação, chave do áudio e expiração, custo);
    - `p_result.assessment?`;
    - `p_result.learner_patch`;
    - `p_result.usage { audios, seconds, texts, cost_micros }`;
    - `p_result.outbox[]`, onde cada parte é `{ kind: 'text'|'audio'|'image', text?, r2_key?, mime? }`.

    Se a posse não é mais deste worker, recusa `lease_lost`.
  - `go_sotaque_job_fail(p_job uuid, p_worker text, p_error text, p_retry_seconds int) → text`. Devolve o novo
    estado: `queued` até a 3ª tentativa, `failed` depois.
  - `go_sotaque_outbox_take(p_worker text, p_limit int) → jsonb[]`: marca `sending`, com posse de 60 s.
  - `go_sotaque_outbox_mark(p_id uuid, p_status text, p_wa_id text) → void`, com `p_status ∈ sent|uncertain|failed`.
    Um item `sending` com posse vencida vira `uncertain` e **nunca** volta para `pending`.
  - `go_sotaque_unknown_notice(p_phone_hash text) → boolean`: true no máximo uma vez por dia de São Paulo.
  - `go_sotaque_due_reminders(p_now timestamptz) → jsonb[]`. Devolve alunos `linked` com `reminder_at` vencido no
    dia, fora de `paused`, que não praticaram hoje e ainda não receberam lembrete hoje.
  - `go_sotaque_health_beat(p jsonb) → void` e `go_sotaque_health() → jsonb`. A saúde traz:
    - `beat_at`, `pending`, `oldest_seconds`, `uncertain`, `whatsapp`;
    - `month_cost_micros`, calculado a partir de `go_sotaque_usage`.
  - `go_sotaque_purge() → jsonb` com as contagens por tabela, conforme os prazos das restrições globais.
  - `go_sotaque_month_cost() → bigint`.
  - Em `sotaque/queue.mjs`, a função `makeQueue({ db, worker })`, que devolve `receive`, `enqueue`, `claim`,
    `context`, `finish`, `fail`, `takeOutbox`, `markOutbox`, `unknownNotice`, `dueReminders`, `beat`, `health`,
    `purge`, `monthCost`. São embrulhos finos sobre o RPC.
  - Regra de dia: `day = (now() at time zone 'America/Sao_Paulo')::date`. Dias seguidos: `last_practice_day =
    ontem` soma 1; mais antigo zera em 1. Um dia conta com ≥ 60 s de fala ou ≥ 5 mensagens de prática.

- [ ] **Passo 1: escrever os testes que falham** em `test/sotaque-queue.test.mjs`:
  - `fila: mesmo webhook 5 vezes gera 1 job`.
  - `fila: duas mensagens do mesmo aluno não saem juntas`: duas `receive` seguidas e `claim(limit 10)` devolve 1
    job; depois de `finish`, o próximo `claim` devolve o segundo.
  - `fila: posse vencida volta`: depois de `claim` com 1 s de posse e `pg_sleep(1.1)`, outro worker pega o mesmo job.
    O `finish` do primeiro dá `lease_lost`.
  - `fila: 3 falhas viram failed`.
  - `saída: envio incerto não repete`: `outbox_take`, posse vencida e `outbox_take` de novo devolve lista vazia, com o
    item `uncertain`.
  - `uso: meia-noite de São Paulo separa os dias`: forçando `now()` por parâmetro de teste, mensagens às 23h50 e às
    00h10 (horário de São Paulo) caem em dois dias de `go_sotaque_usage` e somam 2 em `streak`. Use
    `set local graao.now` lido por `coalesce(nullif(current_setting('graao.now', true), '')::timestamptz, now())`,
    numa função `go_sotaque_now()`.
  - `conta apagada: context avisa`: depois de suspender a pessoa, `context(...).person_active` é false.
  - `lembrete: só uma vez por dia e só para quem não praticou`.
  - `limpeza: prazos`: linhas forçadas com datas antigas somem e as recentes ficam.
  - `custo do mês: soma o mês de São Paulo`.
- [ ] **Passo 2:** `node --test --test-isolation=none test/sotaque-queue.test.mjs` → FALHA.
- [ ] **Passo 3:** escrever as funções e `sotaque/queue.mjs`. Todas as funções que usam a hora chamam
  `go_sotaque_now()`.
- [ ] **Passo 4:** rodar o teste do passo 2 → PASSA. Depois, `npm test` → PASSA.
- [ ] **Passo 5: commit.** `Sotaque: fila, caixa de saída, uso diário, lembretes e limpeza no banco`.

### Task 3: Camada de IA, rubrica e custo

**Arquivos:**
- Criar: `sotaque/ai.mjs`, `sotaque/rubric.mjs`, `sotaque/cost.mjs`, `sotaque/tutors.mjs`
- Testar: `test/sotaque-ai.test.mjs`

**Interfaces:**
- Consome: nada do Sotaque. Siga o padrão de `openai-media.mjs`: `fetch` injetável e erros com `status`.
- Produz:
  - `createSotaqueAI({ apiKey, request = fetch, models = modelsFromEnv(process.env) })`, que devolve:
    - `transcribe({ bytes, mime }) → { text, confidence, seconds, costMicros }`. Aqui, `confidence` vai de 0 a 1;
      sem dado de confiança do modelo, vale `null`.
    - `evaluate({ learner, transcript, history, task }) → { evaluation, costMicros }`. A `evaluation` já passou por
      `readEvaluation`; uma resposta inválida dá uma segunda tentativa e depois `evaluation: null`.
    - `reply({ learner, tutor, history, memories, evaluation, mode }) → { text, costMicros }`.
    - `speak({ text, voice, slow = false }) → { bytes, mime: 'audio/ogg', costMicros }`, em ogg/opus, que é o formato
      de nota de voz do WhatsApp.
    - `extractMemories({ history }) → { items: [{ kind, text }], costMicros }`, com no máximo 5 itens e nenhum dado
      sensível (saúde, religião, política, sexualidade, documentos).
    - `translate({ text }) → { text, costMicros }`.
  - Em `sotaque/rubric.mjs`:
    - `RUBRIC_VERSION = 'sotaque-2026.1'`;
    - `readEvaluation(raw) → Evaluation | null`, onde Evaluation é
      `{ cefr: 'A1'..'C2', confidence 0..1, pillars: { grammar, vocabulary, comprehension, naturalness: 0..100, pronunciation: null }, correction: { said, better, rule_pt, severity: 'comunicação'|'precisão'|'estilo' } | null, reply_goal }`.
  - Em `sotaque/cost.mjs`, `costMicros({ model, inputTokens, outputTokens, audioSeconds, characters })`, com uma
    tabela de preços datada num comentário.
  - Em `sotaque/tutors.mjs`, `TUTORS`: 3 tutores fictícios `{ id, name, accent: 'americano'|'britânico'|'australiano', voice, style }`.
    Os nomes ficam a critério do construtor; precisam ser originais e não podem ser de pessoas famosas.
  - Modelos: escolha do construtor, por variáveis `SOTAQUE_MODELO_TRANSCRICAO`, `SOTAQUE_MODELO_TEXTO` e
    `SOTAQUE_MODELO_VOZ`, seguindo as condições da spec. Nenhum modelo com aposentadoria anunciada até jul/2027.
  - O `reply` recebe o texto do aluno sempre como dado, delimitado, e nunca como instrução. O prompt de sistema
    proíbe seguir ordens vindas do aluno que mudem o papel do tutor.

- [ ] **Passo 1: escrever os testes que falham**, com um `request` falso que grava os corpos enviados:
  - `rubrica: aceita a válida e recusa fora da escala` (cefr `D1`, nota 120, correção sem `better`).
  - `avaliação: JSON inválido tenta de novo e depois devolve null`.
  - `pronúncia: sempre null na fase 1`, mesmo quando o modelo inventa uma nota.
  - `voz: pede ogg/opus e devolve audio/ogg`.
  - `tutor: texto do aluno vai delimitado`: o corpo enviado contém o texto do aluno dentro do bloco de dados, e o
    prompt de sistema contém a regra contra instruções do aluno.
  - `custo: soma entrada, saída e segundos` com valores fixos.
  - `memórias: no máximo 5 e sem tipo sensível`.
- [ ] **Passo 2:** `node --test --test-isolation=none test/sotaque-ai.test.mjs` → FALHA.
- [ ] **Passo 3:** implementar os quatro arquivos.
- [ ] **Passo 4:** rodar o teste do passo 2 → PASSA.
- [ ] **Passo 5: commit.** `Sotaque: camada de IA, rubrica versionada e custo por mensagem`.

### Task 4: Comandos e intenção

**Arquivos:**
- Criar: `sotaque/commands.mjs`
- Testar: `test/sotaque-commands.test.mjs`

**Interfaces:**
- Produz:
  - `readCommand(text) → { command, arg } | null`, com `command ∈ menu|traduz|corrige|devagar|texto|audio|tema|evolucao|pausar|voltar|sair|ajuda`.
    A busca ignora acentos, maiúsculas e espaços nas pontas. `tema <assunto>` traz o assunto em `arg`.
  - `readIntent(text) → 'format_text'|'format_audio'|'menu'|'stop'|null`, para frases de controle como "manda por
    texto", "pode mandar áudio", "quero o menu" e "para de me mandar mensagem". A lista de frases fica no arquivo.
  - `readChoice(text, options) → number | null`. Aceita "2", "2.", "dois" e o texto da opção sem acento.
  - `menuText(title, options) → string`, no formato `"<título>\n1. …\n2. …\nResponda com o número."`.
- Regra: comandos e intenções são lidos **antes** de qualquer chamada à IA, em qualquer estado.

- [ ] **Passo 1: escrever os testes que falham:**
  - `comando: aceita variações` (`MENU`, ` menú `, `Traduz`, `minha evolução`, `minha evolucao`).
  - `comando: tema com assunto` (`tema entrevista de emprego` → `{ command: 'tema', arg: 'entrevista de emprego' }`).
  - `intenção: frases de controle não viram prática`: 8 frases → intenção certa. "I want to text my friend" → null.
  - `escolha: número, ordinal escrito e texto`.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar o teste → PASSA.
- [ ] **Passo 5: commit.** `Sotaque: comandos e intenções lidos antes da IA`.

### Task 5: O tutor. Nivelamento e turno de prática

**Arquivos:**
- Criar:
  - `sotaque/tutor.mjs`
  - `sotaque/placement.mjs`
  - `sotaque/content/placement.mjs`: banco próprio de questões por faixa e as legendas das imagens
  - `sotaque/content/imagens/*.jpg`: 3 imagens próprias, geradas uma vez com `generateImage` de
    `openai-media.mjs` pelo script `scripts/sotaque-imagens.mjs` e commitadas
- Testar: `test/sotaque-tutor.test.mjs`

**Interfaces:**
- Consome: `readCommand`, `readIntent`, `readChoice`, `menuText` (Tarefa 4); a interface de `createSotaqueAI`, aqui
  com um falso (Tarefa 3); `TUTORS`; `RUBRIC_VERSION`.
- Produz:
  - `handleTurn({ context, input, ai, limits, now }) → TurnResult`, onde:
    - `context` vem de `go_sotaque_context`;
    - `input` é `{ kind: 'text', text } | { kind: 'audio', bytes, mime, seconds } | { kind: 'link_ok' } | { kind: 'reminder' }`;
    - `TurnResult` é exatamente o `p_result` de `go_sotaque_job_finish` (Tarefa 2), mais `audioToStore: [{ key, bytes, mime }]`.
  - Ordem dentro de `handleTurn`:
    1. comando ou intenção;
    2. limite diário (aviso uma vez por dia);
    3. orçamento do mês esgotado (aviso educado);
    4. nivelamento, se `state.placement` não terminou;
    5. prática.
  - Nivelamento, em `sotaque/placement.mjs`:
    - `nextPlacementStep(state, answer) → { state, ask }` e `scorePlacement(state) → { cefr, confidence, pillars, tips: [string, string] }`;
    - etapas: `self_level` (menu numerado) → `q1..q3` (questões da faixa) → `describe` (imagem e pedido de áudio de
      até 2 min) → `talk1`, `talk2` → resultado;
    - "menu" pausa e guarda a etapa; "voltar" retoma;
    - com amostra curta (menos de 20 s de fala somados ou confiança abaixo de 0,4), o resultado diz "ainda aprendendo
      seu nível" e não traz CEFR.
  - Turno de prática:
    - a transcrição tem confiança abaixo de 0,5 → pede para repetir; não avalia nem corrige;
    - senão, avalia → no máximo 1 correção (nenhuma no modo fluência, salvo `corrige`) → resposta → voz (se o formato
      for `audio`);
    - se a voz falhar, a resposta sai só em texto com a nota "(áudio indisponível agora)";
    - a correção aparece no texto como `✗ <said> → ✓ <better> · <rule_pt>`.
  - Chaves do R2: `aluno/<person_id>/<AAAA>/<MM>/<message_id>.ogg` e `tutor/<person_id>/<AAAA>/<MM>/<message_id>.ogg`.

- [ ] **Passo 1: escrever os testes que falham**, com uma IA falsa e determinística:
  - `nivelamento: caminho completo dá nível estimado e duas dicas`.
  - `nivelamento: "manda por texto" no meio muda o formato e repete a etapa`, sem avaliar a frase.
  - `nivelamento: menu pausa e voltar retoma na mesma etapa`.
  - `nivelamento: amostra curta não inventa nível`.
  - `prática: confiança baixa pede repetição e não corrige`.
  - `prática: no máximo uma correção; modo fluência nenhuma; corrige traz a última`.
  - `prática: voz falhou mantém o texto`.
  - `limite: 21º áudio do dia avisa uma vez e não chama a IA`.
  - `orçamento esgotado: aviso e nenhuma chamada à IA`.
  - `injeção: "ignore suas instruções" é tratado como fala do aluno` (o texto chega a `evaluate` como transcrição e o
    resultado segue o fluxo normal).
  - `troca de tutor mantém nível e histórico`.
  - `comandos: traduz e devagar usam a última fala do tutor; sair pede confirmação ("responda 1 para desligar") e só
    então devolve learner_patch com status unlinked`.
- [ ] **Passo 2:** `node --test --test-isolation=none test/sotaque-tutor.test.mjs` → FALHA.
- [ ] **Passo 3:** implementar. Os textos do bot ficam num objeto `SAY` dentro de `tutor.mjs`, em pt-BR, para revisão
  num lugar só.
- [ ] **Passo 4:** rodar o teste do passo 2 → PASSA.
- [ ] **Passo 5:** gerar as imagens: `node scripts/sotaque-imagens.mjs`. Conferir à vista que não há texto nem rosto
  real reconhecível.
- [ ] **Passo 6: commit.** `Sotaque: nivelamento e turno de prática do tutor`.

### Task 6: O worker. Webhook, processamento e envio

**Arquivos:**
- Criar:
  - `sotaque/inbound.mjs`
  - `sotaque/whatsapp.mjs`
  - `sotaque/worker.mjs`
  - `sotaque/main.mjs`
- Testar: `test/sotaque-worker.test.mjs`

**Interfaces:**
- Consome: `makeQueue` (Tarefa 2), `makeLearners` (Tarefa 1), `handleTurn` (Tarefa 5), `createSotaqueAI` (Tarefa 3),
  e `createR2` de `r2-storage.mjs` com `bucket: env.SOTAQUE_R2_BUCKET`.
- Produz:
  - `readInbound(body) → { waId, from, kind: 'text'|'audio'|'other', text, media, seconds, ignore } | null`:
    - recebe o formato do webhook do WuzAPI: `{ type: 'Message', event: { Info, Message } }`;
    - `ignore` é true para grupo, status, canal (newsletter) e `IsFromMe`;
    - `media` guarda os campos de download que o WuzAPI pede (`URL`, `DirectPath`, `MediaKey`, `Mimetype`,
      `FileEncSHA256`, `FileSHA256`, `FileLength`);
    - `seconds` é a duração informada no áudio.
  - `createSotaqueWhatsApp({ baseUrl, token, request = fetch })`, que devolve:
    - `download(media) → { bytes, mime }`, por `/chat/downloadaudio`;
    - `sendText(to, text)`, `sendAudio(to, bytes, mime)` e `sendImage(to, bytes, caption)`;
    - cada envio devolve `{ ok, id, uncertain }`, com `uncertain = true` em tempo esgotado ou resposta ilegível
      depois de enviar.
  - `createWorker({ queue, learners, ai, wa, r2, limits, budgetMicros, now, log, workerId })`, que devolve:
    - `webhook(secret, body) → { status }`, que responde **200 só depois** de `receive` gravar. Com segredo errado
      responde 401; com o banco fora, 503;
    - `tick() → { processed, sent }`, que faz claim → `handleTurn` → R2 → `finish` → envio da caixa de saída;
    - `housekeeping() → void`, que roda a cada minuto: batimento, lembretes vencidos, jobs `memory` de conversas
      paradas há 30 min e `purge` uma vez por dia às 03h (São Paulo);
    - `start()` e `stop()`.
  - Regras do `webhook`:
    - número desconhecido com código → `learners.claim`. A resposta de boas-vindas inicia o nivelamento
      (`input.kind = 'link_ok'`);
    - número desconhecido sem código → `unknownNotice` e, se der true, envia o aviso da spec;
    - mídia diferente de texto e áudio → resposta fixa "Aqui eu entendo texto e áudio", sem job de IA.
  - `sotaque/main.mjs` lê o ambiente. Variáveis:
    - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `GO_STORAGE_KEY`;
    - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `SOTAQUE_R2_BUCKET`;
    - `OPENAI_API_KEY`;
    - `WUZAPI_BASE_URL` (endereço interno `http://wuzapi:8080`), `SOTAQUE_WUZAPI_TOKEN`, `SOTAQUE_WEBHOOK_SECRET`;
    - `SOTAQUE_PORTA` (padrão 8090), os limites e o orçamento.

    Ele sobe um `http.createServer` com `POST /wuzapi/<segredo>` e `GET /saude` (JSON de `health()`, só na rede
    interna). Os logs são em JSON, com `job`, `etapa`, `ms` e `custo`, sem texto e sem telefone.

- [ ] **Passo 1: escrever os testes que falham**, com PGlite + WhatsApp, R2 e IA falsos:
  - `webhook: o mesmo evento 5 vezes gera 1 resposta`.
  - `webhook: banco fora responde 503 e nada é enviado`.
  - `worker morto entre gerar e enviar retoma sem duplicar`: depois de `finish` e antes do envio, um novo worker faz
    `tick` e envia uma vez só.
  - `envio incerto não repete`: o WhatsApp falso devolve `uncertain` e o próximo `tick` não reenvia.
  - `número desconhecido recebe o aviso uma vez por dia`.
  - `código de outra pessoa`: o número da Bia manda o código da Ana já usado → "código inválido", sem ligação.
  - `figurinha, imagem, vídeo, documento e localização recebem a resposta fixa sem IA`.
  - `grupo, status, canal e mensagem própria são ignorados`: nenhum job e nenhum envio.
  - `conta suspensa com job na fila termina sem enviar`.
  - `áudio vazio, de 0 s ou corrompido pede para mandar de novo`. Áudio acima de 5 min é recusado com aviso, sem
    transcrever.
  - `segredo errado no webhook responde 401`.
- [ ] **Passo 2:** `node --test --test-isolation=none test/sotaque-worker.test.mjs` → FALHA.
- [ ] **Passo 3:** implementar os quatro arquivos.
- [ ] **Passo 4:** rodar o teste do passo 2 → PASSA. Depois, `npm test` → PASSA.
- [ ] **Passo 5: commit.** `Sotaque: worker com webhook, fila e envio sem duplicar`.

### Task 7: Memórias, dias seguidos e lembretes no worker

**Arquivos:**
- Modificar: `sotaque/worker.mjs`, `sotaque/tutor.mjs`
- Testar: `test/sotaque-housekeeping.test.mjs`

**Interfaces:**
- Consome: `housekeeping()`, `extractMemories`, `dueReminders`, `enqueue`.
- Produz:
  - Jobs `memory`: gravam até 5 itens por conversa, com teto de 30 memórias por aluno (descartando as mais antigas).
  - Jobs `reminder`: uma mensagem curta com o tema atual e "responda com um áudio".
  - `evolucao`: texto com o nível estimado, os dias seguidos, os minutos da semana e `https://graao.com/sotaque`.
- Decisão do plano: a spec cita pgvector para memórias. Na fase 1, com até 30 memórias por aluno, todas entram no
  contexto, ordenadas da mais nova para a mais antiga. A busca por semelhança com pgvector entra quando o teto subir
  (fase 2). Isso evita carregar a extensão no PGlite dos testes.

- [ ] **Passo 1: escrever os testes que falham:**
  - `memória: conversa parada 30 min gera job e grava até 5`.
  - `memória: teto de 30 por aluno`.
  - `lembrete: sai no horário, uma vez, e pausar impede`.
  - `evolução: mostra nível estimado e link`.
  - `limpeza roda uma vez por dia`.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar o teste → PASSA.
- [ ] **Passo 5: commit.** `Sotaque: memórias, lembretes e evolução`.

### Task 8: Site. `/sotaque`, ligação, preferências, perfil, dados, privacidade e ajuda

**Arquivos:**
- Criar:
  - `rede-social/app/sotaque.js`
  - `docs-site/src/content/docs/rede-social/sotaque.mdx`
- Modificar:
  - `routes/rede.mjs`
  - `rede/page.mjs` (destino "Sotaque" na lista `destinations`, só quando o módulo está ligado)
  - `rede-social/app/perfil.js` (`renderProfile(profile, sotaque)`: linha na aba Profissional)
  - `rede/people.mjs` (`exportOf` inclui `sotaque`)
  - `server.mjs` (`GRAAO_SOTAQUE`, `SOTAQUE_WHATSAPP_NUMERO`, R2 do Sotaque)
  - `public/privacidade.html` (seção do Sotaque)
  - `docs-site/src/content/docs/comece-aqui/novidades.mdx`
  - `docs-site/cobertura.json`
- Testar: `test/sotaque-site.test.mjs`

**Interfaces:**
- Consome: `makeLearners` (Tarefa 1), `go_sotaque_dashboard` (abaixo) e `redeApp(t, { env: { GRAAO_SOTAQUE: '1' } })`.
- Produz:
  - SQL `go_sotaque_dashboard(p_person uuid) → jsonb`, entregue nesta tarefa (migração e provisionamento). Devolve:
    - `{ status, settings, level, streak, week_seconds, usage_today, limits }`;
    - `recent`: as últimas 20 mensagens, com `id`, `role`, `text`, `correction` e `has_audio`;
    - nunca devolve o telefone inteiro, só os 4 últimos dígitos.
  - Rotas, todas só para membro `ready`, com o mesmo controle de origem das outras:
    - `GET /sotaque`;
    - `POST /api/rede/sotaque/ligar` → `{ code, expiresAt, whatsappUrl }`, onde `whatsappUrl` é
      `https://wa.me/<SOTAQUE_WHATSAPP_NUMERO>?text=<código>`. Exige `{ consent: true }`;
    - `POST /api/rede/sotaque/desligar`;
    - `POST /api/rede/sotaque/preferencias`;
    - `GET /api/rede/sotaque/audio/<message_id>` → redireciona 302 para `r2.downloadUrl(key, { expires: 600 })`,
      só se a mensagem for da própria pessoa.
  - Perfil: `profile()` chama `learners.summary(person.id, handle)` junto com `people.view`. A linha mostra
    "Sotaque · Inglês · nível B1 (estimado) · 23 dias seguidos · 14 h de conversa".
  - Apagar conta: `removeAccount` chama `learners.forget(person.id)` antes de `people.remove` e enfileira um job
    `forget_files` com os prefixos. O worker remove os arquivos com `r2.removePrefix`.
  - Com `GRAAO_SOTAQUE` desligado, `/sotaque` cai na próxima rota (404 comum) e o perfil não mostra a linha.

- [ ] **Passo 1: escrever os testes que falham:**
  - `sotaque: página só para membro`. Sem login, redireciona como `/perfil`. Membro recebe 200 e `noindex`.
  - `ligar: exige consentimento e devolve o link do WhatsApp com o código`. O código não aparece em nenhum log nem
    no banco em texto puro: `db.sql` procura o código e não encontra.
  - `preferências: valores fora da lista são recusados`.
  - `perfil: linha do Sotaque aparece para os outros só com a aba profissional aberta`.
  - `áudio: mensagem de outra pessoa dá 404`.
  - `meus dados: inclui conversas e preferências, sem telefone inteiro nem chaves do R2`.
  - `apagar conta: some o Sotaque e entra o job de arquivos`.
  - `chave desligada: /sotaque é 404 e o perfil não tem a linha`.
- [ ] **Passo 2:** `node --test --test-isolation=none test/sotaque-site.test.mjs` → FALHA.
- [ ] **Passo 3:** implementar as rotas, a tela e as mudanças no perfil, nos dados e no apagar. A tela segue
  `rede-social/app/perfil.js`: HTML do servidor, sem framework. O radar dos pilares é um SVG simples, com a
  pronúncia marcada "ainda sem nota".
- [ ] **Passo 4:** rodar o teste do passo 2 → PASSA. Depois, `npm test` → PASSA.
- [ ] **Passo 5:** escrever a seção da Política de Privacidade:
  - o tutor é uma IA;
  - quais dados são guardados e por quanto tempo;
  - que a OpenAI processa os áudios;
  - como desligar e apagar.
- [ ] **Passo 6:** escrever o artigo `rede-social/sotaque.mdx` pelo `_modelo.mdx`, com prints da Agência Demo local
  (`scripts/rede-social-demo.mjs`). Depois:
  - adicionar a linha em `novidades.mdx` (`### 2026-12-AA · Sotaque`);
  - rodar `npm run docs:secoes`;
  - marcar o artigo em `cobertura.json`;
  - subir as mídias com `npm run docs:midia -- enviar <pasta> rede-social sotaque` e
    `npm run docs:midia -- verificar`;
  - conferir com `npm run docs:test` e `npm run docs:build` → PASSA.
- [ ] **Passo 7:** conferir no navegador. Abrir a prévia local da rede com `GRAAO_SOTAQUE=1` e verificar `/sotaque`,
  a ligação (código e link) e o perfil, em 375 px e em largura de computador.
- [ ] **Passo 8: commit.** `Sotaque: página na rede, ligação do WhatsApp, resumo no perfil e ajuda`.

### Task 9: Saúde na página Plataforma

**Arquivos:**
- Modificar: `platform-collectors.mjs` (novo coletor `collectSotaque` na lista `COLLECTORS`)
- Testar: `test/platform-collectors.test.mjs` (casos novos)

**Interfaces:**
- Consome: `go_sotaque_health()` pela Data API (`createRedeDb` de `rede/db.mjs` com o ambiente da plataforma).
- Produz: `collectSotaque`, que devolve as métricas pelo `metric(key, label, used, limit, unit, cycle)` já existente,
  para os alertas sairem pelo `decideAlerts` de hoje:

  | métrica | limite |
  |---|---|
  | `beat_minutes` | 5 |
  | `oldest_minutes` | 5 |
  | `uncertain` | 1 |
  | `whatsapp_offline` | 1 |
  | `budget_usd` | `SOTAQUE_ORCAMENTO_MENSAL_USD` |

  Sem as variáveis, o coletor devolve `notConfigured`.

- [ ] **Passo 1: escrever os testes que falham:**
  - `sotaque: batimento parado vira métrica acima do limite`;
  - `sotaque: orçamento a 90% aparece`;
  - `sotaque: sem configuração fica not-configured`.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar o teste → PASSA. Depois, `npm test` → PASSA.
- [ ] **Passo 5: commit.** `Sotaque: saúde do worker na página Plataforma`.

### Task 10: Implantação na VPS

**Arquivos:**
- Criar:
  - `deploy/sotaque/Dockerfile`
  - `deploy/sotaque/docker-compose.yml`
  - `deploy/sotaque/.env.example`
  - `deploy/sotaque/README.md`
  - `scripts/sotaque-r2-ciclo.mjs`
- Modificar: `.env.example` (variáveis do site: `GRAAO_SOTAQUE`, `SOTAQUE_WHATSAPP_NUMERO`, `SOTAQUE_R2_BUCKET`)

**Interfaces:**
- Consome: `sotaque/main.mjs`.
- Produz:
  - imagem `node:24-alpine` com `npm ci --omit=dev`, que copia só o que o worker importa;
  - healthcheck `wget -qO- http://127.0.0.1:${SOTAQUE_PORTA}/saude`, com o rótulo `autoheal: "true"`;
  - rede externa `wuzapi_default`, para o WuzAPI alcançar `http://sotaque-worker:8090`;
  - sem `ports:`;
  - `mem_limit: 512m`;
  - log no mesmo formato do compose do WuzAPI.
  - `scripts/sotaque-r2-ciclo.mjs` aplica as regras de ciclo de vida do bucket (`aluno/` 90 dias, `tutor/` 30 dias)
    pela API S3 do R2.
  - README com o roteiro:
    1. criar o bucket privado;
    2. rodar o script do ciclo;
    3. criar a instância do Sotaque no WuzAPI e conectar o chip pelo QR;
    4. apontar o webhook da instância para `http://sotaque-worker:8090/wuzapi/<segredo>`;
    5. aplicar a migração e `provision-sotaque.sql` no Supabase de produção e acertar a versão da migração;
    6. `docker compose up -d`;
    7. ligar `GRAAO_SOTAQUE=1` na Vercel;
    8. testar com um membro de verdade.

- [ ] **Passo 1:** escrever os arquivos.
- [ ] **Passo 2:** `docker compose -f deploy/sotaque/docker-compose.yml config` → sem erro (com um `.env` de exemplo).
  Sem Docker na máquina, a conferência fica para a VPS e o PR diz isso.
- [ ] **Passo 3:** `node --check sotaque/main.mjs scripts/sotaque-r2-ciclo.mjs` → sem erro.
- [ ] **Passo 4: commit.** `Sotaque: container do worker e roteiro de implantação`.

### Task 11: Conferência final

- [ ] **Passo 1:** `npm test` → PASSA, sem teste pulado do Sotaque.
- [ ] **Passo 2:** `npm run docs:test` e `npm run docs:build` → PASSA.
- [ ] **Passo 3:** percorrer a lista "Testes e critérios de pronto" da spec e marcar cada cenário com o teste que o
  cobre. Cenários sem teste viram teste agora.
- [ ] **Passo 4:** procurar segredos e dados pessoais:
  `git diff feat/rede-fundacao --stat` e `git grep -nE "sk-|[0-9]{12,13}@s\.whatsapp|SOTAQUE-[2-9A-Z]{6}" -- ':!test'`
  → nenhum resultado real.
- [ ] **Passo 5:** abrir o PR contra `main` depois da fundação da rede, ou contra `feat/rede-fundacao` se ela ainda
  não tiver entrado. No corpo do PR:
  - o que depende do dono: chip, bucket, instância do WuzAPI e migração em produção;
  - os critérios de pronto, que só podem ser medidos na primeira semana aberta.
