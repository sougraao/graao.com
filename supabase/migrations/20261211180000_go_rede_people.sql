-- Rede social do graao, fase 1: a pessoa da rede, o convite que a trouxe e o registro de acesso.
-- Depois de aplicar, rode supabase/provision-rede.sql: sem ele, nem o servidor lê estas tabelas.
-- O login (auth.users) é o mesmo do Gestor de negócios. Por isso nada aqui aponta para ele com chave estrangeira, e
-- apagar a conta da rede não apaga o login.
create table public.go_rede_people (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  handle text not null check (handle ~ '^[a-z][a-z0-9_.]{2,29}$'),
  name text not null check (char_length(name) between 1 and 80),
  photo text not null default '',
  headline text not null default '',
  city text not null default '',
  about jsonb not null default '{}'::jsonb,
  privacy jsonb not null default '{}'::jsonb,
  birth_date date,
  age_method text not null default 'declared' check (age_method in ('declared', 'signal', 'document')),
  terms_version text not null,
  terms_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'suspended', 'deleted')),
  invited_by uuid references public.go_rede_people (id),
  founder boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index go_rede_people_handle on public.go_rede_people (handle);
create index go_rede_people_invited_by on public.go_rede_people (invited_by);

create table public.go_rede_invites (
  code text primary key check (code ~ '^[2-9a-hjkmnp-z]{10}$'),
  owner_id uuid references public.go_rede_people (id), -- vazio: lote inicial ou reservado
  reserved_for uuid unique,                            -- login que já existia antes da virada
  used_by uuid unique references public.go_rede_people (id),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  check ((used_by is null) = (used_at is null)),
  check (owner_id is null or reserved_for is null)
);
create index go_rede_invites_owner on public.go_rede_invites (owner_id);

create table public.go_rede_access_log (
  person_id uuid not null references public.go_rede_people (id),
  ip inet not null,
  slot timestamptz not null,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (person_id, ip, slot)
);
create index go_rede_access_log_age on public.go_rede_access_log (last_at);

alter table public.go_rede_people enable row level security;
alter table public.go_rede_invites enable row level security;
alter table public.go_rede_access_log enable row level security;
revoke all on table public.go_rede_people, public.go_rede_invites, public.go_rede_access_log from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.go_rede_people, public.go_rede_invites, public.go_rede_access_log to service_role;

-- Dez sinais sem os que se confundem (0, 1, i, l, o). Os bytes 6 e 8 do uuid têm bits fixos e ficam de fora.
create function public.go_rede_code() returns text
language sql volatile security invoker set search_path = '' as $$
  select string_agg(substr('23456789abcdefghjkmnpqrstuvwxyz', get_byte(random.bytes, place) % 31 + 1, 1), '' order by place)
  from (select uuid_send(gen_random_uuid()) as bytes) random, unnest(array[0, 1, 2, 3, 4, 5, 7, 9, 10, 11]) place;
$$;

create function public.go_rede_person_by_auth(p_auth uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(person) from public.go_rede_people person where person.auth_user_id = p_auth;
$$;

create function public.go_rede_person_create(p_auth uuid, p jsonb, p_code text, p_open boolean) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  invite public.go_rede_invites;
  person public.go_rede_people;
  broken text;
begin
  if exists (select 1 from public.go_rede_people where auth_user_id = p_auth) then
    raise exception 'already_registered';
  end if;

  if coalesce(p_code, '') = '' then
    select * into invite from public.go_rede_invites where reserved_for = p_auth and used_by is null for update;
    if not found then raise exception 'invite_required'; end if;
  else
    select * into invite from public.go_rede_invites where code = p_code for update;
    if not found then raise exception 'invite_invalid'; end if;
    if invite.used_by is not null then raise exception 'invite_used'; end if;
    if invite.reserved_for is distinct from p_auth and invite.reserved_for is not null then raise exception 'invite_invalid'; end if;
    if invite.owner_id is not null and (p_open is not true
      or not exists (select 1 from public.go_rede_people where id = invite.owner_id and status = 'active')) then
      raise exception 'invite_invalid';
    end if;
  end if;

  begin
    insert into public.go_rede_people (auth_user_id, handle, name, birth_date, terms_version, invited_by, founder)
    values (p_auth, p ->> 'handle', p ->> 'name', (p ->> 'birth_date')::date, p ->> 'terms_version', invite.owner_id, invite.owner_id is null)
    returning * into person;
  exception when unique_violation then
    get stacked diagnostics broken = constraint_name;
    if broken = 'go_rede_people_handle' then raise exception 'handle_taken'; end if;
    raise exception 'already_registered';
  end;

  update public.go_rede_invites set used_by = person.id, used_at = now() where code = invite.code;
  insert into public.go_rede_invites (code, owner_id) select public.go_rede_code(), person.id from generate_series(1, 5);
  return to_jsonb(person);
end;
$$;

-- Para o aviso de "disponível" no cadastro. Nomes de contas suspensas contam como ocupados.
create function public.go_rede_handle_taken(p_handle text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.go_rede_people where handle = p_handle);
$$;

-- Só as chaves presentes em p mudam. terms_version novo renova a data do aceite.
create function public.go_rede_person_update(p_id uuid, p jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  person public.go_rede_people;
begin
  update public.go_rede_people set
    handle = coalesce(p ->> 'handle', handle),
    name = coalesce(p ->> 'name', name),
    photo = coalesce(p ->> 'photo', photo),
    headline = coalesce(p ->> 'headline', headline),
    city = coalesce(p ->> 'city', city),
    about = coalesce(p -> 'about', about),
    privacy = coalesce(p -> 'privacy', privacy),
    terms_version = coalesce(p ->> 'terms_version', terms_version),
    terms_at = case when p ? 'terms_version' then now() else terms_at end,
    updated_at = now()
  where id = p_id and status = 'active'
  returning * into person;
  if not found then raise exception 'not_found'; end if;
  return to_jsonb(person);
exception when unique_violation then
  raise exception 'handle_taken';
end;
$$;

-- O que uma pessoa vê de outra. Até existirem amigos (fase 2), "friends" vale como "me". O dono recebe também a privacidade.
create function public.go_rede_person_view(p_viewer uuid, p_handle text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'mine', seen.mine,
    'handle', person.handle,
    'name', person.name,
    'photo', person.photo,
    'headline', person.headline,
    'city', person.city,
    'since', to_char(person.created_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
    'birthday', case when seen.mine or person.privacy ->> 'birthday' = 'network' then coalesce(to_char(person.birth_date, 'DD/MM'), '') else '' end,
    'about', jsonb_strip_nulls(jsonb_build_object(
      'social', person.about -> 'social',
      'profissional', case when seen.mine or person.privacy ->> 'profissional' = 'network' then person.about -> 'profissional' end,
      'pessoal', case when seen.mine or person.privacy ->> 'pessoal' = 'network' then person.about -> 'pessoal' end)),
    'founder', person.founder,
    'invitedBy', case
      when host.id is null then null
      when host.birth_date is null then jsonb_build_object('name', '', 'handle', '')
      when host.status <> 'active' then jsonb_build_object('name', host.name, 'handle', '')
      else jsonb_build_object('name', host.name, 'handle', host.handle) end
  ) || case when seen.mine then jsonb_build_object('privacy', person.privacy) else '{}'::jsonb end
  from public.go_rede_people person
  cross join lateral (select coalesce(person.id = p_viewer, false) as mine) seen
  left join public.go_rede_people host on host.id = person.invited_by
  where person.handle = p_handle and person.status = 'active';
$$;

-- Conta suspensa que se apaga perde os dados, mas guarda o login: o mesmo login não volta como pessoa nova.
create function public.go_rede_person_delete(p_id uuid) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  old_photo text;
begin
  select photo into old_photo from public.go_rede_people where id = p_id and status <> 'deleted' for update;
  if not found then raise exception 'not_found'; end if;
  update public.go_rede_people set
    handle = 'x' || left(replace(gen_random_uuid()::text, '-', ''), 29),
    name = 'Conta apagada', photo = '', headline = '', city = '', about = '{}'::jsonb, privacy = '{}'::jsonb, birth_date = null,
    auth_user_id = case when status = 'suspended' then auth_user_id end,
    status = case when status = 'suspended' then 'suspended' else 'deleted' end,
    updated_at = now()
  where id = p_id;
  return jsonb_build_object('photo', old_photo);
end;
$$;

-- Quem convidou, para a página pública do convite. Usado, fechado, de conta suspensa ou inexistente: null, sem dizer qual.
create function public.go_rede_invite_view(p_code text, p_open boolean) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('name', coalesce(host.name, ''), 'photo', coalesce(host.photo, ''), 'founder', invite.owner_id is null)
  from public.go_rede_invites invite
  left join public.go_rede_people host on host.id = invite.owner_id
  where invite.code = p_code and invite.used_by is null and (invite.owner_id is null or (p_open and host.status = 'active'));
$$;

create function public.go_rede_invites_of(p_person uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', invite.code, 'used_at', invite.used_at, 'guest', case
      when guest.id is null then null
      when guest.birth_date is null then jsonb_build_object('name', '', 'handle', '', 'photo', '')
      when guest.status <> 'active' then jsonb_build_object('name', guest.name, 'handle', '', 'photo', '')
      else jsonb_build_object('name', guest.name, 'handle', guest.handle, 'photo', guest.photo) end)
    order by invite.used_at nulls last, invite.code), '[]'::jsonb)
  from public.go_rede_invites invite
  left join public.go_rede_people guest on guest.id = invite.used_by
  where invite.owner_id = p_person;
$$;

-- Marco Civil da Internet, art. 15: data, hora e IP de acesso por 6 meses.
create function public.go_rede_access_note(p_person uuid, p_ip inet) returns void
language sql volatile security invoker set search_path = '' as $$
  insert into public.go_rede_access_log (person_id, ip, slot) values (p_person, p_ip, date_trunc('hour', now()))
  on conflict (person_id, ip, slot) do update set last_at = now();
$$;

create function public.go_rede_access_of(p_person uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('ip', host(ip), 'de', first_at, 'ate', last_at) order by first_at), '[]'::jsonb)
  from public.go_rede_access_log where person_id = p_person;
$$;

create function public.go_rede_access_purge() returns integer
language plpgsql volatile security invoker set search_path = '' as $$
declare
  gone integer;
begin
  delete from public.go_rede_access_log where last_at < now() - interval '6 months';
  get diagnostics gone = row_count;
  return gone;
end;
$$;

revoke all on function
  public.go_rede_code(), public.go_rede_person_by_auth(uuid), public.go_rede_person_create(uuid, jsonb, text, boolean),
  public.go_rede_person_update(uuid, jsonb), public.go_rede_person_view(uuid, text), public.go_rede_person_delete(uuid),
  public.go_rede_invite_view(text, boolean), public.go_rede_invites_of(uuid),
  public.go_rede_handle_taken(text), public.go_rede_access_note(uuid, inet), public.go_rede_access_of(uuid), public.go_rede_access_purge()
from public, anon, authenticated;
grant execute on function
  public.go_rede_code(), public.go_rede_person_by_auth(uuid), public.go_rede_person_create(uuid, jsonb, text, boolean),
  public.go_rede_person_update(uuid, jsonb), public.go_rede_person_view(uuid, text), public.go_rede_person_delete(uuid),
  public.go_rede_invite_view(text, boolean), public.go_rede_invites_of(uuid),
  public.go_rede_handle_taken(text), public.go_rede_access_note(uuid, inet), public.go_rede_access_of(uuid), public.go_rede_access_purge()
to service_role;
