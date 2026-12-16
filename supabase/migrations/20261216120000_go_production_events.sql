-- Eventos de produção (plano de implementação da produção de agência, Onda A): um fato por linha, derivado do
-- histórico de cada demanda quando o índice é enviado (production-flush.mjs, eventRows). Metas, ranking, retrabalho e
-- painel contam só esta tabela, nunca os estados das subcontas.
-- A chave é fixa por fato (<subconta>:<demanda>:<quando>:<de>><para>), então reenviar não duplica. A linha não muda:
-- o servidor só lê, inclui e apaga (subconta excluída e retenção de 730 dias).
-- O app funciona sem esta migração (os eventos esperam no histórico das demandas). Depois de aplicar, rode de novo
-- supabase/provision-storage.sql: é ele que dá acesso ao servidor (papel anon + chave).
create table public.go_production_events (
  key text primary key,
  agency_id text not null default '',
  workspace_id text not null default '',
  demand_id text not null default '',
  person_id text not null default '',
  event text not null default '',
  phase_from text not null default '',
  phase_to text not null default '',
  step_from text not null default '',
  step_to text not null default '',
  type text not null default '',
  minutes integer not null default 0 check (minutes >= 0),
  at timestamptz not null
);

create index go_production_events_agency_at on public.go_production_events (agency_id, at, key);
create index go_production_events_person on public.go_production_events (agency_id, person_id, at);
create index go_production_events_workspace on public.go_production_events (workspace_id, at);

alter table public.go_production_events enable row level security;
revoke all on table public.go_production_events from public, anon, authenticated, service_role;
grant select, insert, delete on table public.go_production_events to service_role;
