-- Sotaque: o tutor de inglês no WhatsApp ligado ao perfil da rede social. Parte 1: aluno, código de ligação,
-- resumo no perfil e apagar. Depende de 20261211180000_go_rede_people.sql. Depois de aplicar, rode
-- supabase/provision-sotaque.sql (depois do provision-rede.sql): sem ele, nem o servidor lê estas tabelas.
-- Os dias contam em America/Sao_Paulo. O telefone fica só aqui, como o WhatsApp o entrega, e nenhuma função de
-- leitura pública o devolve.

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
  expires timestamptz := now() + interval '15 minutes';
begin
  select * into learner from public.go_sotaque_learners where person_id = p_person for update;
  if found and learner.status = 'linked' then raise exception 'already_linked'; end if;
  if not found then
    insert into public.go_sotaque_learners (person_id, consent_version) values (p_person, p_consent);
  else
    update public.go_sotaque_learners set status = 'pending', consent_version = p_consent, consent_at = now(), updated_at = now()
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
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  link public.go_sotaque_link_codes;
  learner public.go_sotaque_learners;
begin
  if coalesce((select attempts from public.go_sotaque_unknown_numbers where phone_hash = phone_key and day = today), 0) >= 5 then
    raise exception 'too_many';
  end if;
  select * into link from public.go_sotaque_link_codes where code_hash = p_code_hash and used_at is null and expires_at > now() for update;
  if not found then
    insert into public.go_sotaque_unknown_numbers (phone_hash, day, attempts) values (phone_key, today, 1)
    on conflict (phone_hash, day) do update set attempts = public.go_sotaque_unknown_numbers.attempts + 1;
    return jsonb_build_object('error', 'code_invalid');
  end if;
  if not exists (select 1 from public.go_rede_people where id = link.person_id and status = 'active') then raise exception 'not_member'; end if;
  if exists (select 1 from public.go_sotaque_learners where phone = p_phone and person_id <> link.person_id) then raise exception 'phone_taken'; end if;
  update public.go_sotaque_link_codes set used_at = now() where code_hash = p_code_hash;
  update public.go_sotaque_learners set phone = p_phone, status = 'linked', updated_at = now()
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

-- Desfaz a ligação e libera o número. Nível, dias seguidos e preferências ficam para uma ligação futura.
create function public.go_sotaque_unlink(p_person uuid) returns void
language sql volatile security invoker set search_path = '' as $$
  delete from public.go_sotaque_link_codes where person_id = p_person and used_at is null;
  update public.go_sotaque_learners set phone = null, status = 'unlinked', updated_at = now() where person_id = p_person;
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
  update public.go_sotaque_learners set settings = mine, updated_at = now() where person_id = p_person returning * into learner;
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
    'streak', learner.streak,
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
-- Sotaque ganha a sua linha aqui.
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

-- ---------------------------------------------------------------- permissões
revoke all on function
  public.go_sotaque_link_start(uuid, text, text), public.go_sotaque_link_claim(text, text),
  public.go_sotaque_learner_by_phone(text), public.go_sotaque_unlink(uuid), public.go_sotaque_settings(uuid, jsonb),
  public.go_sotaque_profile(uuid, text), public.go_sotaque_forget(uuid)
from public, anon, authenticated;
grant execute on function
  public.go_sotaque_link_start(uuid, text, text), public.go_sotaque_link_claim(text, text),
  public.go_sotaque_learner_by_phone(text), public.go_sotaque_unlink(uuid), public.go_sotaque_settings(uuid, jsonb),
  public.go_sotaque_profile(uuid, text), public.go_sotaque_forget(uuid)
to service_role;
