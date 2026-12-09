-- Conta única do membro (comunidade nostálgica, etapa 2): o perfil da pessoa, reaproveitado em todos os portais, e o
-- índice das comunidades de que ela participa, de qualquer subconta. O servidor lê e grava pela loja (store.profiles).
-- O app funciona sem esta migração (perfil, Meu perfil e o seletor Minhas comunidades somem). Depois de aplicar, rode
-- de novo supabase/provision-storage.sql: é ele que dá acesso ao servidor (papel anon + chave).
create table public.go_member_profiles (
  id uuid primary key,
  email text not null unique check (email = lower(email)),
  name text not null default '',
  photo text not null default '',
  headline text not null default '',
  city text not null default '',
  occupation text not null default '',
  interests jsonb not null default '[]'::jsonb,
  link text not null default '',
  wall_open boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.go_member_communities (
  profile_id uuid not null references public.go_member_profiles (id) on delete cascade,
  workspace_id text not null,
  community_id text not null,
  member_id text not null,
  status text not null check (status in ('active', 'requested', 'pending')),
  community_name text not null default '',
  workspace_name text not null default '',
  joined_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (profile_id, workspace_id, community_id)
);

create index go_member_communities_group on public.go_member_communities (workspace_id, community_id);

alter table public.go_member_profiles enable row level security;
alter table public.go_member_communities enable row level security;
revoke all on table public.go_member_profiles from public, anon, authenticated, service_role;
revoke all on table public.go_member_communities from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.go_member_profiles to service_role;
grant select, insert, update, delete on table public.go_member_communities to service_role;
