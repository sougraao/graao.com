-- Sotaque: o tutor de inglês no WhatsApp ligado ao perfil da rede social. Parte 1: aluno, código de ligação,
-- resumo no perfil e apagar. Depende de 20261211180000_go_rede_people.sql. Depois de aplicar, rode
-- supabase/provision-sotaque.sql (depois do provision-rede.sql): sem ele, nem o servidor lê estas tabelas.
-- Os dias contam em America/Sao_Paulo. O telefone fica só aqui, como o WhatsApp o entrega, e nenhuma função de
-- leitura pública o devolve.

-- ---------------------------------------------------------------- relógio
-- A hora de todas as funções do Sotaque. Os testes fixam graao.now para cruzar a meia-noite de São Paulo; em
-- produção ninguém define essa variável e vale o now() da transação.
create function public.go_sotaque_now() returns timestamptz
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('graao.now', true), '')::timestamptz, now());
$$;

-- O dia que conta para limites, dias seguidos e lembretes: o de São Paulo.
create function public.go_sotaque_today() returns date
language sql stable set search_path = '' as $$
  select (public.go_sotaque_now() at time zone 'America/Sao_Paulo')::date;
$$;

-- ---------------------------------------------------------------- tabelas
create table public.go_sotaque_learners (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null unique references public.go_rede_people (id),
  phone text unique,
  status text not null default 'pending' check (status in ('pending', 'linked', 'unlinked')),
  settings jsonb not null default '{"tutor":"","topic":"","fluency":false,"format":"audio","reminder_at":null,"show_on_profile":true,"paused":false}'::jsonb,
  level jsonb not null default '{}'::jsonb,   -- { cefr, confidence, pillars }
  streak integer not null default 0 check (streak >= 0),
  last_practice_day date,
  spoken_seconds integer not null default 0 check (spoken_seconds >= 0),
  consent_version text not null,
  consent_at timestamptz not null default now(),
  state jsonb not null default '{}'::jsonb,   -- posição no nivelamento e último turno
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'linked' or phone is not null)
);

create table public.go_sotaque_link_codes (
  code_hash text primary key check (code_hash ~ '^[a-f0-9]{64}$'),
  person_id uuid not null references public.go_rede_people (id),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index go_sotaque_link_codes_person on public.go_sotaque_link_codes (person_id);

-- Tentativas erradas por número e por dia. Só o hash do número fica aqui (guarda de 30 dias).
create table public.go_sotaque_unknown_numbers (
  phone_hash text not null check (phone_hash ~ '^[a-f0-9]{64}$'),
  day date not null,
  attempts integer not null default 0,
  noticed_at timestamptz,
  primary key (phone_hash, day)
);

alter table public.go_sotaque_learners enable row level security;
alter table public.go_sotaque_link_codes enable row level security;
alter table public.go_sotaque_unknown_numbers enable row level security;
revoke all on table public.go_sotaque_learners, public.go_sotaque_link_codes, public.go_sotaque_unknown_numbers
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.go_sotaque_learners, public.go_sotaque_link_codes, public.go_sotaque_unknown_numbers
  to service_role;

-- ---------------------------------------------------------------- ligação
-- Cria o aluno (pendente) se faltar, invalida os códigos anteriores e guarda o novo, que vale 15 minutos.
create function public.go_sotaque_link_start(p_person uuid, p_code_hash text, p_consent text) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  learner public.go_sotaque_learners;
  expires timestamptz := public.go_sotaque_now() + interval '15 minutes';
begin
  select * into learner from public.go_sotaque_learners where person_id = p_person for update;
  if found and learner.status = 'linked' then raise exception 'already_linked'; end if;
  if not found then
    insert into public.go_sotaque_learners (person_id, consent_version) values (p_person, p_consent);
  else
    update public.go_sotaque_learners set status = 'pending', consent_version = p_consent, consent_at = public.go_sotaque_now(), updated_at = public.go_sotaque_now()
    where person_id = p_person;
  end if;
  delete from public.go_sotaque_link_codes where person_id = p_person and used_at is null;
  insert into public.go_sotaque_link_codes (code_hash, person_id, expires_at) values (p_code_hash, p_person, expires);
  return jsonb_build_object('expires_at', expires);
end;
$$;

-- Liga o número à pessoa dona do código. Recusas: too_many (5 erros no dia), not_member, phone_taken.
-- Código inexistente, usado ou vencido devolve {"error":"code_invalid"} em vez de exceção: uma exceção desfaz a
-- transação e a tentativa errada não ficaria contada.
create function public.go_sotaque_link_claim(p_phone text, p_code_hash text) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  phone_key text := encode(sha256(convert_to(p_phone, 'UTF8')), 'hex');
  today date := public.go_sotaque_today();
  link public.go_sotaque_link_codes;
  learner public.go_sotaque_learners;
begin
  if coalesce((select attempts from public.go_sotaque_unknown_numbers where phone_hash = phone_key and day = today), 0) >= 5 then
    raise exception 'too_many';
  end if;
  select * into link from public.go_sotaque_link_codes where code_hash = p_code_hash and used_at is null and expires_at > public.go_sotaque_now() for update;
  if not found then
    insert into public.go_sotaque_unknown_numbers (phone_hash, day, attempts) values (phone_key, today, 1)
    on conflict (phone_hash, day) do update set attempts = public.go_sotaque_unknown_numbers.attempts + 1;
    return jsonb_build_object('error', 'code_invalid');
  end if;
  if not exists (select 1 from public.go_rede_people where id = link.person_id and status = 'active') then raise exception 'not_member'; end if;
  if exists (select 1 from public.go_sotaque_learners where phone = p_phone and person_id <> link.person_id) then raise exception 'phone_taken'; end if;
  update public.go_sotaque_link_codes set used_at = public.go_sotaque_now() where code_hash = p_code_hash;
  update public.go_sotaque_learners set phone = p_phone, status = 'linked', updated_at = public.go_sotaque_now()
  where person_id = link.person_id returning * into learner;
  return to_jsonb(learner);
end;
$$;

-- Só aluno ligado, de pessoa ativa. O número é comparado exatamente como foi gravado.
create function public.go_sotaque_learner_by_phone(p_phone text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(learner)
  from public.go_sotaque_learners learner
  join public.go_rede_people person on person.id = learner.person_id and person.status = 'active'
  where learner.phone = p_phone and learner.status = 'linked';
$$;

-- Desfaz a ligação e libera o número. Nível, dias seguidos e preferências ficam para uma ligação futura; as memórias
-- do tutor saem (a spec as guarda "até a pessoa apagar ou desligar o Sotaque"). Em plpgsql porque a tabela das
-- memórias vem na parte 2, e o corpo plpgsql só é conferido quando roda.
create function public.go_sotaque_unlink(p_person uuid) returns void
language plpgsql volatile security invoker set search_path = '' as $$
begin
  delete from public.go_sotaque_link_codes where person_id = p_person and used_at is null;
  delete from public.go_sotaque_memories where learner_id in (select id from public.go_sotaque_learners where person_id = p_person);
  update public.go_sotaque_learners set phone = null, status = 'unlinked', updated_at = public.go_sotaque_now() where person_id = p_person;
end;
$$;

-- ---------------------------------------------------------------- preferências
-- Só as chaves conhecidas mudam, cada uma com o valor validado aqui. Chave desconhecida é ignorada.
create function public.go_sotaque_settings(p_person uuid, p jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  learner public.go_sotaque_learners;
  mine jsonb;
  key text;
  value jsonb;
begin
  select * into learner from public.go_sotaque_learners where person_id = p_person for update;
  if not found then raise exception 'not_found'; end if;
  mine := learner.settings;
  for key, value in select * from jsonb_each(coalesce(p, '{}'::jsonb)) loop
    continue when key not in ('tutor', 'topic', 'fluency', 'format', 'reminder_at', 'show_on_profile', 'paused');
    if not (case key
      when 'tutor' then jsonb_typeof(value) = 'string' and char_length(value #>> '{}') <= 40
      when 'topic' then jsonb_typeof(value) = 'string' and char_length(value #>> '{}') <= 80
      when 'format' then value in ('"audio"', '"text"')
      when 'reminder_at' then jsonb_typeof(value) = 'null' or (jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
      else jsonb_typeof(value) = 'boolean' end) then -- fluency, show_on_profile, paused
      raise exception 'invalid_settings';
    end if;
    mine := mine || jsonb_build_object(key, value);
  end loop;
  update public.go_sotaque_learners set settings = mine, updated_at = public.go_sotaque_now() where person_id = p_person returning * into learner;
  return to_jsonb(learner) - 'phone' - 'state'; -- o site chama esta função: telefone e estado do tutor não saem
end;
$$;

-- ---------------------------------------------------------------- perfil
-- O resumo que aparece no perfil: nível estimado, dias seguidos e horas. Null quando a pessoa não quer mostrar, quando
-- a aba profissional não é pública (e quem olha não é o dono) ou quando ainda não há nível. Nunca devolve o telefone.
create function public.go_sotaque_profile(p_viewer uuid, p_handle text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'language', 'en',
    'cefr', learner.level ->> 'cefr',
    'estimated', true,
    'streak', case when learner.last_practice_day >= public.go_sotaque_today() - 1 then learner.streak else 0 end,
    'hours', round(learner.spoken_seconds / 3600.0, 1))
  from public.go_rede_people person
  join public.go_sotaque_learners learner on learner.person_id = person.id
  where person.handle = p_handle and person.status = 'active'
    and learner.status = 'linked'
    and learner.settings ->> 'show_on_profile' = 'true'
    and coalesce(learner.level ->> 'cefr', '') <> ''
    and (person.id = p_viewer or person.privacy ->> 'profissional' = 'network');
$$;

-- ---------------------------------------------------------------- apagar
-- Apaga tudo do Sotaque da pessoa e devolve os prefixos do R2 que o servidor precisa remover. Cada tabela nova do
-- Sotaque que não dependa de go_sotaque_learners (on delete cascade) ganha a sua linha aqui.
create function public.go_sotaque_forget(p_person uuid) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  old_phone text;
begin
  select phone into old_phone from public.go_sotaque_learners where person_id = p_person;
  if old_phone is not null then
    delete from public.go_sotaque_unknown_numbers where phone_hash = encode(sha256(convert_to(old_phone, 'UTF8')), 'hex');
  end if;
  delete from public.go_sotaque_link_codes where person_id = p_person;
  delete from public.go_sotaque_learners where person_id = p_person;
  return jsonb_build_object('prefixes', jsonb_build_array('aluno/' || p_person || '/', 'tutor/' || p_person || '/'));
end;
$$;

-- ================================================================ parte 2: fila, caixa de saída, uso, lembretes,
-- saúde e limpeza. Cada mensagem do WhatsApp vira uma linha em messages e um job na mesma transação; o worker pega
-- um job por aluno de cada vez, grava tudo o que o turno produziu numa transação só e envia pela caixa de saída.

create table public.go_sotaque_conversations (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.go_sotaque_learners (id) on delete cascade,
  tutor text not null default '',
  topic text not null default '',
  mode text not null default 'practice' check (mode in ('practice', 'fluency')),
  started_at timestamptz not null default public.go_sotaque_now(),
  last_at timestamptz not null default public.go_sotaque_now(),
  ended_at timestamptz,
  summary text not null default '',
  memory_at timestamptz -- quando as memórias desta conversa foram extraídas
);
create index go_sotaque_conversations_learner on public.go_sotaque_conversations (learner_id, last_at desc);

create table public.go_sotaque_messages (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.go_sotaque_learners (id) on delete cascade,
  conversation_id uuid references public.go_sotaque_conversations (id) on delete set null,
  role text not null check (role in ('learner', 'tutor')),
  kind text not null default 'text' check (kind in ('text', 'audio', 'other')),
  text text not null default '',
  audio_key text,
  audio_expires_at timestamptz,
  audio_seconds integer,
  transcript text,
  confidence real,
  evaluation jsonb,
  rubric_version text,
  wa_id text unique, -- id da mensagem no WhatsApp: a deduplicação do webhook
  job_id uuid,
  cost_micros bigint not null default 0,
  created_at timestamptz not null default public.go_sotaque_now()
);
create index go_sotaque_messages_learner on public.go_sotaque_messages (learner_id, created_at desc);

create table public.go_sotaque_assessments (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.go_sotaque_learners (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  pillars jsonb not null default '{}'::jsonb,
  cefr text,
  confidence real,
  rubric_version text not null default '',
  created_at timestamptz not null default public.go_sotaque_now()
);
create index go_sotaque_assessments_learner on public.go_sotaque_assessments (learner_id, created_at desc);

create table public.go_sotaque_jobs (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  kind text not null check (kind in ('message', 'memory', 'reminder', 'forget_files')),
  learner_id uuid references public.go_sotaque_learners (id) on delete cascade, -- vazio em forget_files
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts integer not null default 0,
  run_after timestamptz not null default public.go_sotaque_now(),
  lease_until timestamptz,
  leased_by text,
  last_error text,
  created_at timestamptz not null default public.go_sotaque_now(),
  finished_at timestamptz
);
create index go_sotaque_jobs_open on public.go_sotaque_jobs (learner_id, seq) where status in ('queued', 'running');
create index go_sotaque_jobs_created on public.go_sotaque_jobs (created_at);

-- O telefone é copiado na hora da resposta: o "pronto, desliguei" do comando sair ainda chega depois da ligação desfeita.
create table public.go_sotaque_outbox (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  learner_id uuid not null references public.go_sotaque_learners (id) on delete cascade,
  job_id uuid,
  to_phone text,
  part jsonb not null check (part ->> 'kind' in ('text', 'audio', 'image')),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'uncertain', 'failed')),
  attempts integer not null default 0,
  lease_until timestamptz,
  leased_by text,
  wa_id text,
  created_at timestamptz not null default public.go_sotaque_now(),
  sent_at timestamptz
);
create index go_sotaque_outbox_open on public.go_sotaque_outbox (seq) where status in ('pending', 'sending');
create index go_sotaque_outbox_learner on public.go_sotaque_outbox (learner_id);

-- Uso por aluno e por dia de São Paulo: limites, dias seguidos, custo, aviso de limite e lembrete do dia.
create table public.go_sotaque_usage (
  learner_id uuid not null references public.go_sotaque_learners (id) on delete cascade,
  day date not null,
  audios integer not null default 0,
  seconds integer not null default 0,
  texts integer not null default 0,
  practice integer not null default 0,
  cost_micros bigint not null default 0,
  limit_noticed_at timestamptz,
  reminder_sent_at timestamptz,
  primary key (learner_id, day)
);
create index go_sotaque_usage_day on public.go_sotaque_usage (day);

-- Fase 1 sem pgvector: até 30 memórias por aluno entram todas no contexto (decisão do plano).
create table public.go_sotaque_memories (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.go_sotaque_learners (id) on delete cascade,
  kind text not null,
  text text not null check (char_length(text) <= 300),
  source uuid, -- conversa de origem
  expires_at timestamptz,
  created_at timestamptz not null default public.go_sotaque_now()
);
create index go_sotaque_memories_learner on public.go_sotaque_memories (learner_id, created_at desc);

-- O batimento do worker: uma linha só.
create table public.go_sotaque_health (
  id smallint primary key default 1 check (id = 1),
  beat_at timestamptz not null,
  data jsonb not null default '{}'::jsonb
);

alter table public.go_sotaque_conversations enable row level security;
alter table public.go_sotaque_messages enable row level security;
alter table public.go_sotaque_assessments enable row level security;
alter table public.go_sotaque_jobs enable row level security;
alter table public.go_sotaque_outbox enable row level security;
alter table public.go_sotaque_usage enable row level security;
alter table public.go_sotaque_memories enable row level security;
alter table public.go_sotaque_health enable row level security;
revoke all on table public.go_sotaque_conversations, public.go_sotaque_messages, public.go_sotaque_assessments,
  public.go_sotaque_jobs, public.go_sotaque_outbox, public.go_sotaque_usage, public.go_sotaque_memories, public.go_sotaque_health
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.go_sotaque_conversations, public.go_sotaque_messages,
  public.go_sotaque_assessments, public.go_sotaque_jobs, public.go_sotaque_outbox, public.go_sotaque_usage,
  public.go_sotaque_memories, public.go_sotaque_health
  to service_role;

-- ---------------------------------------------------------------- entrada
-- Grava a mensagem e o job juntos. O mesmo id do WhatsApp de novo devolve o job já criado (duplicate). Número que
-- não é de aluno ligado, de pessoa ativa, devolve unknown: o worker cuida do código de ligação ou do aviso.
create function public.go_sotaque_receive(p_wa_id text, p_phone text, p_payload jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_learner public.go_sotaque_learners;
  v_conversation uuid;
  v_message uuid;
  v_job uuid;
  v_kind text := coalesce(p_payload ->> 'kind', 'text');
begin
  if coalesce(p_wa_id, '') = '' then raise exception 'invalid_message'; end if;
  select message.job_id into v_job from public.go_sotaque_messages message where message.wa_id = p_wa_id;
  if found then return jsonb_build_object('job_id', v_job, 'duplicate', true); end if;
  select learner.* into v_learner
  from public.go_sotaque_learners learner
  join public.go_rede_people person on person.id = learner.person_id and person.status = 'active'
  where learner.phone = p_phone and learner.status = 'linked'
  for update of learner;
  if not found then return jsonb_build_object('job_id', null, 'duplicate', false, 'unknown', true); end if;
  if v_kind not in ('text', 'audio', 'other') then v_kind := 'other'; end if;

  -- Conversa: a aberta segue se a última mensagem tem menos de 30 minutos; senão fecha e abre outra.
  select conversation.id into v_conversation from public.go_sotaque_conversations conversation
  where conversation.learner_id = v_learner.id and conversation.ended_at is null and conversation.last_at > v_at - interval '30 minutes'
  order by conversation.last_at desc limit 1;
  if found then
    update public.go_sotaque_conversations set last_at = v_at where id = v_conversation;
  else
    update public.go_sotaque_conversations set ended_at = last_at where learner_id = v_learner.id and ended_at is null;
    insert into public.go_sotaque_conversations (learner_id, tutor, topic, mode, started_at, last_at)
    values (v_learner.id, coalesce(v_learner.settings ->> 'tutor', ''), coalesce(v_learner.settings ->> 'topic', ''),
      case when v_learner.settings ->> 'fluency' = 'true' then 'fluency' else 'practice' end, v_at, v_at)
    returning id into v_conversation;
  end if;

  insert into public.go_sotaque_messages (learner_id, conversation_id, role, kind, text, audio_seconds, wa_id, created_at)
  values (v_learner.id, v_conversation, 'learner', v_kind, left(coalesce(p_payload ->> 'text', ''), 4000),
    round((p_payload ->> 'seconds')::numeric)::integer, p_wa_id, v_at)
  on conflict (wa_id) do nothing
  returning id into v_message;
  if v_message is null then -- outra entrega do mesmo evento chegou junto
    select message.job_id into v_job from public.go_sotaque_messages message where message.wa_id = p_wa_id;
    return jsonb_build_object('job_id', v_job, 'duplicate', true);
  end if;
  insert into public.go_sotaque_jobs (kind, learner_id, payload, run_after, created_at)
  values ('message', v_learner.id, p_payload || jsonb_build_object('message_id', v_message, 'conversation_id', v_conversation), v_at, v_at)
  returning id into v_job;
  update public.go_sotaque_messages set job_id = v_job where id = v_message;
  return jsonb_build_object('job_id', v_job, 'duplicate', false);
end;
$$;

create function public.go_sotaque_enqueue(p_kind text, p_learner uuid, p_payload jsonb, p_run_after timestamptz) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_job uuid;
begin
  if p_kind is null or p_kind not in ('message', 'memory', 'reminder', 'forget_files') then raise exception 'invalid_kind'; end if;
  insert into public.go_sotaque_jobs (kind, learner_id, payload, run_after, created_at)
  values (p_kind, p_learner, coalesce(p_payload, '{}'::jsonb), coalesce(p_run_after, v_at), v_at)
  returning id into v_job;
  return v_job;
end;
$$;

-- ---------------------------------------------------------------- fila
-- Só o job mais antigo em aberto de cada aluno pode sair, e só se estiver na fila e na hora, ou com a posse vencida.
-- Assim duas mensagens da mesma pessoa nunca são respondidas em paralelo nem fora de ordem. Cada posse conta uma tentativa.
create function public.go_sotaque_claim(p_worker text, p_limit integer, p_lease_seconds integer) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_jobs jsonb;
begin
  -- Job cuja posse venceu 3 vezes derrubou o worker: vira failed e, se era mensagem, o aluno fica sabendo (o mesmo texto
  -- de SAY.failed em sotaque/tutor.mjs). Assim a fila do aluno anda.
  with dead as (
    update public.go_sotaque_jobs job set status = 'failed', finished_at = v_at, lease_until = null, leased_by = null,
      last_error = 'posse_vencida'
    where job.id in (
      select stuck.id from public.go_sotaque_jobs stuck
      where stuck.status = 'running' and stuck.lease_until < v_at and stuck.attempts >= 3
      for update skip locked)
    returning job.id, job.kind, job.learner_id
  )
  insert into public.go_sotaque_outbox (learner_id, job_id, to_phone, part, created_at)
  select dead.learner_id, dead.id, learner.phone,
    jsonb_build_object('kind', 'text', 'text', 'Tive um problema para responder agora. Pode mandar de novo daqui a pouco?'), v_at
  from dead join public.go_sotaque_learners learner on learner.id = dead.learner_id
  where dead.kind = 'message' and learner.phone is not null;

  with heads as (
    select distinct on (coalesce(open.learner_id, open.id)) open.id, open.status, open.run_after, open.lease_until
    from public.go_sotaque_jobs open
    where open.status in ('queued', 'running')
    order by coalesce(open.learner_id, open.id), open.seq
  ), ready as (
    select job.id from public.go_sotaque_jobs job
    join heads on heads.id = job.id
    -- As condições se repetem na linha travada: o Postgres reconfere só as colunas dela depois do lock, então outro
    -- worker que já pegou o job não o entrega de novo.
    where ((job.status = 'queued' and job.run_after <= v_at) or (job.status = 'running' and job.lease_until < v_at and job.attempts < 3))
      and ((heads.status = 'queued' and heads.run_after <= v_at) or (heads.status = 'running' and heads.lease_until < v_at))
    order by job.run_after, job.seq
    limit greatest(least(coalesce(p_limit, 1), 50), 0)
    for update of job skip locked
  ), taken as (
    update public.go_sotaque_jobs job set status = 'running', leased_by = p_worker, attempts = job.attempts + 1,
      lease_until = v_at + make_interval(secs => greatest(coalesce(p_lease_seconds, 120), 1))
    from ready where job.id = ready.id
    returning job.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', taken.id, 'kind', taken.kind, 'learner_id', taken.learner_id,
      'payload', taken.payload, 'attempts', taken.attempts) order by taken.seq), '[]'::jsonb)
  into v_jobs from taken;
  return v_jobs;
end;
$$;

-- ---------------------------------------------------------------- custo do mês
create function public.go_sotaque_month_cost() returns bigint
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(usage.cost_micros), 0)::bigint from public.go_sotaque_usage usage
  where usage.day >= date_trunc('month', public.go_sotaque_today())::date
    and usage.day < (date_trunc('month', public.go_sotaque_today()) + interval '1 month')::date;
$$;

-- O que o tutor precisa para responder. Sem telefone. person_active falso: o job termina sem enviar nada.
-- streak é o efetivo: quem não praticou ontem nem hoje está com 0.
create function public.go_sotaque_context(p_learner uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'learner', (to_jsonb(learner) - 'phone') || jsonb_build_object('name', person.name,
      'streak', case when learner.last_practice_day >= public.go_sotaque_today() - 1 then learner.streak else 0 end),
    'person_active', person.status = 'active' and learner.status = 'linked',
    'recent', coalesce((select jsonb_agg(recent order by recent.created_at) from (
        select message.id, message.role, message.kind, message.text, message.transcript, message.confidence,
          message.evaluation, message.created_at
        from public.go_sotaque_messages message where message.learner_id = learner.id
        order by message.created_at desc limit 12) recent), '[]'::jsonb),
    'memories', coalesce((select jsonb_agg(memory order by memory.created_at desc) from (
        select item.id, item.kind, item.text, item.created_at from public.go_sotaque_memories item
        where item.learner_id = learner.id and (item.expires_at is null or item.expires_at > public.go_sotaque_now())
        order by item.created_at desc limit 30) memory), '[]'::jsonb),
    'usage_today', jsonb_build_object('audios', coalesce(usage.audios, 0), 'seconds', coalesce(usage.seconds, 0),
      'texts', coalesce(usage.texts, 0), 'practice', coalesce(usage.practice, 0), 'cost_micros', coalesce(usage.cost_micros, 0),
      'limit_noticed', usage.limit_noticed_at is not null),
    'week_seconds', (select coalesce(sum(week.seconds), 0) from public.go_sotaque_usage week
      where week.learner_id = learner.id and week.day > public.go_sotaque_today() - 7),
    'month_cost_micros', public.go_sotaque_month_cost())
  from public.go_sotaque_learners learner
  join public.go_rede_people person on person.id = learner.person_id
  left join public.go_sotaque_usage usage on usage.learner_id = learner.id and usage.day = public.go_sotaque_today()
  where learner.id = p_learner;
$$;

-- Grava, numa transação só, tudo o que o turno produziu. A posse precisa ser deste worker (lease_lost).
create function public.go_sotaque_job_finish(p_job uuid, p_worker text, p_result jsonb) returns void
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_today date := public.go_sotaque_today();
  v_result jsonb := coalesce(p_result, '{}'::jsonb);
  v_job public.go_sotaque_jobs;
  v_learner public.go_sotaque_learners;
  v_patch jsonb;
  v_item jsonb;
  v_usage public.go_sotaque_usage;
begin
  select * into v_job from public.go_sotaque_jobs where id = p_job for update;
  if not found or v_job.status <> 'running' or v_job.leased_by is distinct from p_worker then raise exception 'lease_lost'; end if;
  if v_job.learner_id is not null then
    select * into v_learner from public.go_sotaque_learners where id = v_job.learner_id for update;
  end if;

  if v_learner.id is not null then
    v_patch := v_result -> 'inbound_patch';
    if jsonb_typeof(v_patch) = 'object' and v_job.payload ? 'message_id' then
      update public.go_sotaque_messages set
        transcript = coalesce(v_patch ->> 'transcript', transcript),
        confidence = coalesce((v_patch ->> 'confidence')::real, confidence),
        evaluation = coalesce(nullif(v_patch -> 'evaluation', 'null'::jsonb), evaluation),
        rubric_version = coalesce(v_patch ->> 'rubric_version', rubric_version),
        audio_key = coalesce(v_patch ->> 'audio_key', audio_key),
        audio_expires_at = coalesce((v_patch ->> 'audio_expires_at')::timestamptz, audio_expires_at),
        cost_micros = cost_micros + coalesce((v_patch ->> 'cost_micros')::bigint, 0)
      where id = (v_job.payload ->> 'message_id')::uuid;
    end if;

    for v_item in select value from jsonb_array_elements(case when jsonb_typeof(v_result -> 'messages') = 'array' then v_result -> 'messages' else '[]'::jsonb end) loop
      insert into public.go_sotaque_messages (id, learner_id, conversation_id, role, kind, text, audio_key, audio_expires_at, cost_micros, created_at)
      values (coalesce((v_item ->> 'id')::uuid, gen_random_uuid()), v_learner.id, (v_job.payload ->> 'conversation_id')::uuid, 'tutor',
        case when v_item ->> 'audio_key' is not null then 'audio' else 'text' end, left(coalesce(v_item ->> 'text', ''), 4000),
        v_item ->> 'audio_key', (v_item ->> 'audio_expires_at')::timestamptz, coalesce((v_item ->> 'cost_micros')::bigint, 0), v_at);
    end loop;

    v_item := v_result -> 'assessment';
    if jsonb_typeof(v_item) = 'object' then
      insert into public.go_sotaque_assessments (learner_id, answers, pillars, cefr, confidence, rubric_version, created_at)
      values (v_learner.id, coalesce(v_item -> 'answers', '{}'::jsonb), coalesce(v_item -> 'pillars', '{}'::jsonb), v_item ->> 'cefr',
        (v_item ->> 'confidence')::real, coalesce(v_item ->> 'rubric_version', ''), v_at);
    end if;

    -- Memórias de uma conversa (job memory): até 5 por vez e no máximo 30 por aluno; as mais antigas saem.
    if jsonb_typeof(v_result -> 'memories') = 'array' then
      insert into public.go_sotaque_memories (learner_id, kind, text, source, created_at)
      select v_learner.id, left(item ->> 'kind', 40), left(item ->> 'text', 300), (v_job.payload ->> 'conversation_id')::uuid, v_at
      from (select value as item from jsonb_array_elements(v_result -> 'memories') limit 5) items
      where coalesce(item ->> 'kind', '') <> '' and coalesce(btrim(item ->> 'text'), '') <> '';
      delete from public.go_sotaque_memories where id in (
        select memory.id from public.go_sotaque_memories memory where memory.learner_id = v_learner.id
        order by memory.created_at desc, memory.id desc offset 30);
    end if;

    -- Caixa de saída antes do learner_patch: o telefone é o de agora, mesmo que o turno desfaça a ligação.
    for v_item in select value from jsonb_array_elements(case when jsonb_typeof(v_result -> 'outbox') = 'array' then v_result -> 'outbox' else '[]'::jsonb end) loop
      if coalesce(v_item ->> 'kind', '') not in ('text', 'audio', 'image') then raise exception 'invalid_outbox'; end if;
      insert into public.go_sotaque_outbox (learner_id, job_id, to_phone, part, created_at) values (v_learner.id, v_job.id, v_learner.phone, v_item, v_at);
    end loop;

    v_patch := v_result -> 'usage';
    if jsonb_typeof(v_patch) = 'object' then
      insert into public.go_sotaque_usage as usage (learner_id, day, audios, seconds, texts, practice, cost_micros, limit_noticed_at)
      values (v_learner.id, v_today, coalesce((v_patch ->> 'audios')::integer, 0), coalesce((v_patch ->> 'seconds')::integer, 0),
        coalesce((v_patch ->> 'texts')::integer, 0),
        coalesce((v_patch ->> 'practice')::integer, coalesce((v_patch ->> 'audios')::integer, 0) + coalesce((v_patch ->> 'texts')::integer, 0)),
        coalesce((v_patch ->> 'cost_micros')::bigint, 0), case when v_patch ->> 'limit_notice' = 'true' then v_at end)
      on conflict (learner_id, day) do update set
        audios = usage.audios + excluded.audios, seconds = usage.seconds + excluded.seconds, texts = usage.texts + excluded.texts,
        practice = usage.practice + excluded.practice, cost_micros = usage.cost_micros + excluded.cost_micros,
        limit_noticed_at = coalesce(usage.limit_noticed_at, excluded.limit_noticed_at)
      returning * into v_usage;
      -- Um dia conta com 60 s de fala ou 5 mensagens de prática. Ontem soma 1; mais antigo recomeça em 1.
      update public.go_sotaque_learners set
        spoken_seconds = spoken_seconds + coalesce((v_patch ->> 'seconds')::integer, 0),
        streak = case when v_usage.seconds >= 60 or v_usage.practice >= 5 then
          case when last_practice_day = v_today then streak when last_practice_day = v_today - 1 then streak + 1 else 1 end else streak end,
        last_practice_day = case when v_usage.seconds >= 60 or v_usage.practice >= 5 then v_today else last_practice_day end
      where id = v_learner.id;
    end if;

    v_patch := v_result -> 'learner_patch';
    if jsonb_typeof(v_patch) = 'object' then
      if jsonb_typeof(v_patch -> 'settings') = 'object' then perform public.go_sotaque_settings(v_learner.person_id, v_patch -> 'settings'); end if;
      update public.go_sotaque_learners set
        state = coalesce(nullif(v_patch -> 'state', 'null'::jsonb), state),
        level = coalesce(nullif(v_patch -> 'level', 'null'::jsonb), level),
        updated_at = v_at
      where id = v_learner.id;
      if v_patch ->> 'status' = 'unlinked' then perform public.go_sotaque_unlink(v_learner.person_id); end if;
    end if;
  end if;

  update public.go_sotaque_jobs set status = 'done', lease_until = null, finished_at = v_at where id = v_job.id;
end;
$$;

create function public.go_sotaque_job_fail(p_job uuid, p_worker text, p_error text, p_retry_seconds integer) returns text
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_job public.go_sotaque_jobs;
  v_status text;
begin
  select * into v_job from public.go_sotaque_jobs where id = p_job for update;
  if not found or v_job.status <> 'running' or v_job.leased_by is distinct from p_worker then raise exception 'lease_lost'; end if;
  v_status := case when v_job.attempts >= 3 then 'failed' else 'queued' end;
  update public.go_sotaque_jobs set status = v_status, lease_until = null, leased_by = null, last_error = left(p_error, 200),
    run_after = v_at + make_interval(secs => greatest(coalesce(p_retry_seconds, 0), 0)),
    finished_at = case when v_status = 'failed' then v_at end
  where id = p_job;
  return v_status;
end;
$$;

-- ---------------------------------------------------------------- caixa de saída
-- Marca "enviando" antes de mandar, com posse de 60 s. Posse vencida vira "incerta" e nunca volta para "pendente":
-- melhor perder uma resposta do que mandar duas. Conta suspensa ou apagada não recebe nada. Um pendente com
-- lease_until no futuro está esperando a vez de tentar de novo (retry).
create function public.go_sotaque_outbox_take(p_worker text, p_limit integer) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_parts jsonb;
begin
  update public.go_sotaque_outbox set status = 'uncertain', lease_until = null where status = 'sending' and lease_until < v_at;
  update public.go_sotaque_outbox item set status = 'failed'
  where item.status = 'pending' and (item.to_phone is null or not exists (
    select 1 from public.go_sotaque_learners learner
    join public.go_rede_people person on person.id = learner.person_id and person.status = 'active'
    where learner.id = item.learner_id));
  with ready as (
    select item.id from public.go_sotaque_outbox item
    where item.status = 'pending' and (item.lease_until is null or item.lease_until < v_at)
    order by item.seq limit greatest(least(coalesce(p_limit, 10), 50), 0)
    for update skip locked
  ), taken as (
    update public.go_sotaque_outbox item set status = 'sending', leased_by = p_worker, lease_until = v_at + interval '60 seconds',
      attempts = item.attempts + 1
    from ready where item.id = ready.id
    returning item.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', taken.id, 'learner_id', taken.learner_id, 'to', taken.to_phone, 'part', taken.part)
    order by taken.seq), '[]'::jsonb)
  into v_parts from taken;
  return v_parts;
end;
$$;

-- retry: o WhatsApp recusou com certeza (nada saiu). Volta para "pendente" daqui a 30 s, até a 8ª tentativa.
create function public.go_sotaque_outbox_mark(p_id uuid, p_status text, p_wa_id text) returns void
language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_status is null or p_status not in ('sent', 'uncertain', 'failed', 'retry') then raise exception 'invalid_status'; end if;
  if p_status = 'retry' then
    update public.go_sotaque_outbox set lease_until = public.go_sotaque_now() + interval '30 seconds', leased_by = null,
      status = case when attempts >= 8 then 'failed' else 'pending' end
    where id = p_id and status = 'sending';
    return;
  end if;
  update public.go_sotaque_outbox set status = p_status, wa_id = coalesce(p_wa_id, wa_id), lease_until = null,
    sent_at = case when p_status = 'sent' then public.go_sotaque_now() end
  where id = p_id and status in ('sending', 'uncertain');
end;
$$;

-- ---------------------------------------------------------------- avisos e lembretes
-- Verdadeiro no máximo uma vez por número e por dia de São Paulo.
create function public.go_sotaque_unknown_notice(p_phone_hash text) returns boolean
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_first boolean;
begin
  insert into public.go_sotaque_unknown_numbers as known (phone_hash, day, noticed_at)
  values (p_phone_hash, public.go_sotaque_today(), public.go_sotaque_now())
  on conflict (phone_hash, day) do update set noticed_at = excluded.noticed_at where known.noticed_at is null
  returning true into v_first;
  return coalesce(v_first, false);
end;
$$;

-- Marca o lembrete do dia e já enfileira o job, na mesma transação: no máximo um por dia, mesmo com o worker caindo.
-- Só para quem não mandou nada hoje, fora de "pausar", e depois do horário escolhido.
create function public.go_sotaque_due_reminders(p_now timestamptz) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := coalesce(p_now, public.go_sotaque_now());
  v_day date := (coalesce(p_now, public.go_sotaque_now()) at time zone 'America/Sao_Paulo')::date;
  v_time time := (coalesce(p_now, public.go_sotaque_now()) at time zone 'America/Sao_Paulo')::time;
  v_due jsonb;
begin
  with due as (
    select learner.id from public.go_sotaque_learners learner
    join public.go_rede_people person on person.id = learner.person_id and person.status = 'active'
    left join public.go_sotaque_usage usage on usage.learner_id = learner.id and usage.day = v_day
    where learner.status = 'linked'
      and coalesce(learner.settings ->> 'paused', 'false') <> 'true'
      and coalesce(learner.settings ->> 'reminder_at', '') ~ '^[0-2][0-9]:[0-5][0-9]$'
      and (learner.settings ->> 'reminder_at')::time <= v_time
      and coalesce(usage.audios + usage.texts, 0) = 0
      and usage.reminder_sent_at is null
    for update of learner skip locked
  ), marked as (
    insert into public.go_sotaque_usage as usage (learner_id, day, reminder_sent_at)
    select due.id, v_day, v_at from due
    on conflict (learner_id, day) do update set reminder_sent_at = excluded.reminder_sent_at
      where usage.reminder_sent_at is null
    returning usage.learner_id
  ), queued as (
    insert into public.go_sotaque_jobs (kind, learner_id, payload, run_after, created_at)
    select 'reminder', marked.learner_id, '{}'::jsonb, v_at, v_at from marked
    returning id, learner_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('learner_id', queued.learner_id, 'job_id', queued.id)), '[]'::jsonb) into v_due from queued;
  return v_due;
end;
$$;

-- Conversas paradas há 30 minutos, de aluno ligado e ativo, que ainda não deram memórias: marca e enfileira o job
-- memory na mesma transação, então cada conversa gera um job só.
create function public.go_sotaque_memory_due(p_now timestamptz) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := coalesce(p_now, public.go_sotaque_now());
  v_due jsonb;
begin
  with due as (
    select conversation.id, conversation.learner_id from public.go_sotaque_conversations conversation
    join public.go_sotaque_learners learner on learner.id = conversation.learner_id and learner.status = 'linked'
    join public.go_rede_people person on person.id = learner.person_id and person.status = 'active'
    where conversation.memory_at is null and conversation.last_at < v_at - interval '30 minutes'
      and exists (select 1 from public.go_sotaque_messages message where message.conversation_id = conversation.id
        and message.role = 'learner' and coalesce(nullif(message.transcript, ''), message.text) <> '')
    for update of conversation skip locked
  ), marked as (
    update public.go_sotaque_conversations conversation set memory_at = v_at, ended_at = coalesce(conversation.ended_at, conversation.last_at)
    from due where conversation.id = due.id
    returning conversation.id, conversation.learner_id
  ), queued as (
    insert into public.go_sotaque_jobs (kind, learner_id, payload, run_after, created_at)
    select 'memory', marked.learner_id, jsonb_build_object('conversation_id', marked.id), v_at, v_at from marked
    returning id, learner_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('learner_id', queued.learner_id, 'job_id', queued.id)), '[]'::jsonb) into v_due from queued;
  return v_due;
end;
$$;

-- As últimas 40 falas de uma conversa, para extrair as memórias. Sem telefone.
create function public.go_sotaque_conversation(p_conversation uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('role', recent.role, 'text', recent.text, 'transcript', recent.transcript) order by recent.created_at), '[]'::jsonb)
  from (select message.role, message.text, message.transcript, message.created_at from public.go_sotaque_messages message
    where message.conversation_id = p_conversation order by message.created_at desc limit 40) recent;
$$;

-- ---------------------------------------------------------------- site
-- A página /sotaque do dono. Null quando a pessoa ainda não começou a ligar o WhatsApp. Do telefone, só os 4 últimos
-- dígitos; das mensagens, o texto, a correção e se há áudio (a chave do R2 nunca sai daqui).
create function public.go_sotaque_dashboard(p_person uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'status', learner.status,
    'phone_last4', case when learner.status = 'linked' then right(learner.phone, 4) end,
    'settings', learner.settings,
    'level', learner.level,
    'streak', case when learner.last_practice_day >= public.go_sotaque_today() - 1 then learner.streak else 0 end,
    'spoken_seconds', learner.spoken_seconds,
    'week_seconds', (select coalesce(sum(week.seconds), 0) from public.go_sotaque_usage week
      where week.learner_id = learner.id and week.day > public.go_sotaque_today() - 7),
    'usage_today', jsonb_build_object('audios', coalesce(usage.audios, 0), 'seconds', coalesce(usage.seconds, 0), 'texts', coalesce(usage.texts, 0)),
    'recent', coalesce((select jsonb_agg(recent order by recent.created_at desc) from (
        select message.id, message.role, coalesce(nullif(message.transcript, ''), message.text) as text,
          message.evaluation -> 'correction' as correction,
          message.audio_key is not null and coalesce(message.audio_expires_at > public.go_sotaque_now(), true) as has_audio,
          message.created_at
        from public.go_sotaque_messages message
        where message.learner_id = learner.id and message.kind <> 'other'
        order by message.created_at desc limit 20) recent), '[]'::jsonb))
  from public.go_sotaque_learners learner
  left join public.go_sotaque_usage usage on usage.learner_id = learner.id and usage.day = public.go_sotaque_today()
  where learner.person_id = p_person;
$$;

-- A chave do áudio de uma mensagem, só se a mensagem é da própria pessoa e o áudio ainda vale.
create function public.go_sotaque_audio_key(p_person uuid, p_message uuid) returns text
language sql stable security invoker set search_path = '' as $$
  select message.audio_key from public.go_sotaque_messages message
  join public.go_sotaque_learners learner on learner.id = message.learner_id
  where message.id = p_message and learner.person_id = p_person and message.audio_key is not null
    and coalesce(message.audio_expires_at > public.go_sotaque_now(), true);
$$;

-- "Baixar meus dados": tudo o que o Sotaque guarda da pessoa, sem o telefone inteiro e sem as chaves do R2.
create function public.go_sotaque_export(p_person uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'situacao', learner.status,
    'telefoneFinal', right(learner.phone, 4),
    'preferencias', learner.settings,
    'nivelEstimado', learner.level,
    'diasSeguidos', learner.streak,
    'segundosFalados', learner.spoken_seconds,
    'consentimento', jsonb_build_object('versao', learner.consent_version, 'em', learner.consent_at),
    'conversas', coalesce((select jsonb_agg(jsonb_build_object('inicio', item.started_at, 'fim', item.ended_at, 'tutor', item.tutor,
        'tema', item.topic, 'modo', item.mode, 'resumo', item.summary) order by item.started_at)
        from public.go_sotaque_conversations item where item.learner_id = learner.id), '[]'::jsonb),
    'mensagens', coalesce((select jsonb_agg(jsonb_build_object('em', message.created_at, 'quem', message.role, 'tipo', message.kind,
        'texto', message.text, 'transcricao', message.transcript, 'avaliacao', message.evaluation, 'temAudio', message.audio_key is not null)
        order by message.created_at) from public.go_sotaque_messages message where message.learner_id = learner.id), '[]'::jsonb),
    'avaliacoes', coalesce((select jsonb_agg(jsonb_build_object('em', item.created_at, 'nivel', item.cefr, 'confianca', item.confidence,
        'pilares', item.pillars, 'rubrica', item.rubric_version) order by item.created_at)
        from public.go_sotaque_assessments item where item.learner_id = learner.id), '[]'::jsonb),
    'memorias', coalesce((select jsonb_agg(jsonb_build_object('tipo', item.kind, 'texto', item.text, 'em', item.created_at) order by item.created_at)
        from public.go_sotaque_memories item where item.learner_id = learner.id), '[]'::jsonb),
    'usoPorDia', coalesce((select jsonb_agg(jsonb_build_object('dia', item.day, 'audios', item.audios, 'segundos', item.seconds, 'textos', item.texts) order by item.day)
        from public.go_sotaque_usage item where item.learner_id = learner.id), '[]'::jsonb))
  from public.go_sotaque_learners learner where learner.person_id = p_person;
$$;

-- ---------------------------------------------------------------- saúde e limpeza
create function public.go_sotaque_health_beat(p jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  insert into public.go_sotaque_health (id, beat_at, data) values (1, public.go_sotaque_now(), coalesce(p, '{}'::jsonb))
  on conflict (id) do update set beat_at = excluded.beat_at, data = excluded.data;
$$;

-- Para a página Plataforma: batimento, fila pendente, item mais antigo, incertas nas últimas 24 h, WhatsApp e custo do mês.
create function public.go_sotaque_health() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'beat_at', (select beat_at from public.go_sotaque_health where id = 1),
    'whatsapp', (select data ->> 'whatsapp' from public.go_sotaque_health where id = 1),
    'pending', (select count(*) from public.go_sotaque_jobs where status in ('queued', 'running'))
      + (select count(*) from public.go_sotaque_outbox where status in ('pending', 'sending')),
    'oldest_seconds', coalesce(round(extract(epoch from public.go_sotaque_now() - least(
      (select min(created_at) from public.go_sotaque_jobs where status in ('queued', 'running')),
      (select min(created_at) from public.go_sotaque_outbox where status in ('pending', 'sending')))))::integer, 0),
    'uncertain', (select count(*) from public.go_sotaque_outbox where status = 'uncertain' and created_at > public.go_sotaque_now() - interval '24 hours'),
    'month_cost_micros', public.go_sotaque_month_cost());
$$;

-- Os prazos de guarda do banco. Roda uma vez por dia no worker e devolve quantas linhas saíram de cada tabela.
create function public.go_sotaque_purge() returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_today date := public.go_sotaque_today();
  v_counts jsonb := '{}'::jsonb;
  v_rows integer;
begin
  delete from public.go_sotaque_messages where created_at < v_at - interval '12 months';
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('messages', v_rows);
  delete from public.go_sotaque_assessments where created_at < v_at - interval '12 months';
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('assessments', v_rows);
  delete from public.go_sotaque_conversations where last_at < v_at - interval '12 months';
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('conversations', v_rows);
  delete from public.go_sotaque_jobs where created_at < v_at - interval '7 days';
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('jobs', v_rows);
  delete from public.go_sotaque_outbox where created_at < v_at - interval '7 days';
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('outbox', v_rows);
  delete from public.go_sotaque_usage where day < v_today - interval '13 months';
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('usage', v_rows);
  delete from public.go_sotaque_unknown_numbers where day < v_today - 30;
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('unknown_numbers', v_rows);
  delete from public.go_sotaque_link_codes where expires_at < v_at - interval '1 day';
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('link_codes', v_rows);
  delete from public.go_sotaque_memories where expires_at < v_at;
  get diagnostics v_rows = row_count; v_counts := v_counts || jsonb_build_object('memories', v_rows);
  return v_counts;
end;
$$;

-- ---------------------------------------------------------------- permissões
revoke all on function
  public.go_sotaque_link_start(uuid, text, text), public.go_sotaque_link_claim(text, text),
  public.go_sotaque_learner_by_phone(text), public.go_sotaque_unlink(uuid), public.go_sotaque_settings(uuid, jsonb),
  public.go_sotaque_profile(uuid, text), public.go_sotaque_forget(uuid),
  public.go_sotaque_receive(text, text, jsonb), public.go_sotaque_enqueue(text, uuid, jsonb, timestamptz),
  public.go_sotaque_claim(text, integer, integer), public.go_sotaque_context(uuid), public.go_sotaque_job_finish(uuid, text, jsonb),
  public.go_sotaque_job_fail(uuid, text, text, integer), public.go_sotaque_outbox_take(text, integer),
  public.go_sotaque_outbox_mark(uuid, text, text), public.go_sotaque_unknown_notice(text), public.go_sotaque_due_reminders(timestamptz),
  public.go_sotaque_health_beat(jsonb), public.go_sotaque_health(), public.go_sotaque_purge(), public.go_sotaque_month_cost(),
  public.go_sotaque_memory_due(timestamptz), public.go_sotaque_conversation(uuid),
  public.go_sotaque_dashboard(uuid), public.go_sotaque_audio_key(uuid, uuid), public.go_sotaque_export(uuid)
from public, anon, authenticated;
grant execute on function
  public.go_sotaque_link_start(uuid, text, text), public.go_sotaque_link_claim(text, text),
  public.go_sotaque_learner_by_phone(text), public.go_sotaque_unlink(uuid), public.go_sotaque_settings(uuid, jsonb),
  public.go_sotaque_profile(uuid, text), public.go_sotaque_forget(uuid),
  public.go_sotaque_receive(text, text, jsonb), public.go_sotaque_enqueue(text, uuid, jsonb, timestamptz),
  public.go_sotaque_claim(text, integer, integer), public.go_sotaque_context(uuid), public.go_sotaque_job_finish(uuid, text, jsonb),
  public.go_sotaque_job_fail(uuid, text, text, integer), public.go_sotaque_outbox_take(text, integer),
  public.go_sotaque_outbox_mark(uuid, text, text), public.go_sotaque_unknown_notice(text), public.go_sotaque_due_reminders(timestamptz),
  public.go_sotaque_health_beat(jsonb), public.go_sotaque_health(), public.go_sotaque_purge(), public.go_sotaque_month_cost(),
  public.go_sotaque_memory_due(timestamptz), public.go_sotaque_conversation(uuid),
  public.go_sotaque_dashboard(uuid), public.go_sotaque_audio_key(uuid, uuid), public.go_sotaque_export(uuid)
to service_role;
