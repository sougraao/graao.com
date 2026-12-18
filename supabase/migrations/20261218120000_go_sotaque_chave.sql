-- Sotaque: chave própria do worker. O worker na VPS deixa de receber a GO_STORAGE_KEY (que abre o Gestor inteiro) e
-- passa a usar a SOTAQUE_CHAVE_BANCO, enviada no cabeçalho X-Go-Sotaque-Key e conferida por go_sotaque_authorized()
-- (provision-sotaque.sql, com o hash). Com ela, o worker lê e escreve só as tabelas go_sotaque_* e vê, da rede, só id,
-- nome e status de quem é aluno, pela visão go_sotaque_people. As funções que o worker chama passam a ler a visão.
-- O site continua com a chave da rede. Depois de aplicar, rode supabase/provision-sotaque.sql de novo.

-- As duas conferências de chave vêm do provisionamento, com o hash. Se esta migração rodar antes dele, elas existem
-- já recusando tudo; nunca substitui uma conferência que já existe.
do $do$
begin
  if to_regprocedure('public.go_rede_authorized()') is null then
    create function public.go_rede_authorized() returns boolean
    language sql stable security invoker set search_path = '' as $f$ select false $f$;
  end if;
  if to_regprocedure('public.go_sotaque_authorized()') is null then
    create function public.go_sotaque_authorized() returns boolean
    language sql stable security invoker set search_path = '' as $f$ select false $f$;
  end if;
end;
$do$;
revoke all on function public.go_rede_authorized() from public, authenticated;
revoke all on function public.go_sotaque_authorized() from public, authenticated;

-- Da rede, o worker vê só isto, e só de quem é aluno do Sotaque. A visão roda com os direitos do dono (passa por cima
-- da RLS da rede), por isso ela mesma confere a chave. Conexão direta ao banco (postgres, service_role) vê como antes.
create view public.go_sotaque_people with (security_barrier) as
  select person.id, person.name, person.status
  from public.go_rede_people person
  where exists (select 1 from public.go_sotaque_learners learner where learner.person_id = person.id)
    and (current_user not in ('anon', 'authenticated') or public.go_rede_authorized() or public.go_sotaque_authorized());
revoke all on public.go_sotaque_people from public, anon, authenticated;

create or replace function public.go_sotaque_link_claim(p_phone text, p_code_hash text) returns jsonb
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
  if not exists (select 1 from public.go_sotaque_people where id = link.person_id and status = 'active') then raise exception 'not_member'; end if;
  if exists (select 1 from public.go_sotaque_learners where phone = p_phone and person_id <> link.person_id) then raise exception 'phone_taken'; end if;
  update public.go_sotaque_link_codes set used_at = public.go_sotaque_now() where code_hash = p_code_hash;
  update public.go_sotaque_learners set phone = p_phone, status = 'linked', updated_at = public.go_sotaque_now()
  where person_id = link.person_id returning * into learner;
  return to_jsonb(learner);
end;
$$;

create or replace function public.go_sotaque_learner_by_phone(p_phone text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(learner)
  from public.go_sotaque_learners learner
  join public.go_sotaque_people person on person.id = learner.person_id and person.status = 'active'
  where learner.phone = p_phone and learner.status = 'linked';
$$;

create or replace function public.go_sotaque_receive(p_wa_id text, p_phone text, p_payload jsonb) returns jsonb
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
  join public.go_sotaque_people person on person.id = learner.person_id and person.status = 'active'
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

create or replace function public.go_sotaque_context(p_learner uuid) returns jsonb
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
  join public.go_sotaque_people person on person.id = learner.person_id
  left join public.go_sotaque_usage usage on usage.learner_id = learner.id and usage.day = public.go_sotaque_today()
  where learner.id = p_learner;
$$;

create or replace function public.go_sotaque_outbox_take(p_worker text, p_limit integer) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := public.go_sotaque_now();
  v_parts jsonb;
begin
  update public.go_sotaque_outbox set status = 'uncertain', lease_until = null where status = 'sending' and lease_until < v_at;
  update public.go_sotaque_outbox item set status = 'failed'
  where item.status = 'pending' and (item.to_phone is null or not exists (
    select 1 from public.go_sotaque_learners learner
    join public.go_sotaque_people person on person.id = learner.person_id and person.status = 'active'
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

create or replace function public.go_sotaque_due_reminders(p_now timestamptz) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := coalesce(p_now, public.go_sotaque_now());
  v_day date := (coalesce(p_now, public.go_sotaque_now()) at time zone 'America/Sao_Paulo')::date;
  v_time time := (coalesce(p_now, public.go_sotaque_now()) at time zone 'America/Sao_Paulo')::time;
  v_due jsonb;
begin
  with due as (
    select learner.id from public.go_sotaque_learners learner
    join public.go_sotaque_people person on person.id = learner.person_id and person.status = 'active'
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

create or replace function public.go_sotaque_memory_due(p_now timestamptz) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_at timestamptz := coalesce(p_now, public.go_sotaque_now());
  v_due jsonb;
begin
  with due as (
    select conversation.id, conversation.learner_id from public.go_sotaque_conversations conversation
    join public.go_sotaque_learners learner on learner.id = conversation.learner_id and learner.status = 'linked'
    join public.go_sotaque_people person on person.id = learner.person_id and person.status = 'active'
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
