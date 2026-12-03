-- Índice de produção (Produção, Fase 1, spec 7.1): uma linha por demanda de cada subconta, alimentada pela fila
-- productionOutbox (production-flush.mjs). Minhas demandas lê só esta tabela, sem abrir os estados das subcontas.
-- Diferente do livro de cobrança, a linha muda (upsert por key) e sai quando a demanda é excluída: sem gatilho de imutável.
-- O app funciona sem esta migração (a fila espera, Minhas demandas fica vazia). Depois de aplicar, rode de novo
-- supabase/provision-storage.sql: é ele que dá acesso ao servidor (papel anon + chave).
create table public.go_production_index (
  key text primary key,
  agency_id text not null default '',
  workspace_id text not null default '',
  demand_id text not null default '',
  code text not null default '',
  title text not null default '',
  flow_id text not null default '',
  flow_name text not null default '',
  kind text not null default '',
  step_id text not null default '',
  step_name text not null default '',
  phase text not null default 'todo',
  person_id text not null default '',
  owner_id text not null default '',
  step_due timestamptz,
  due timestamptz,
  post_status text not null default '',
  closed_at timestamptz,
  updated_at timestamptz
);

create index go_production_index_person on public.go_production_index (agency_id, person_id, phase, step_due);
create index go_production_index_owner on public.go_production_index (agency_id, owner_id, phase, step_due);
create index go_production_index_workspace on public.go_production_index (workspace_id);

alter table public.go_production_index enable row level security;
revoke all on table public.go_production_index from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.go_production_index to service_role;
