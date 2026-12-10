-- Execuções terminadas dos workflows fora do documento da subconta (plano "execuções em tabela").
-- O app funciona com ou sem esta migração: sem ela as execuções seguem em go_workspaces.state.runs.
-- Depois de aplicar, rode de novo supabase/provision-storage.sql: é ele que dá acesso ao servidor (papel anon + chave).
create table public.go_workflow_runs (
  workspace text not null,
  id text not null,
  workflow_id text not null default '',
  contact_id text not null default '',
  status text not null,
  created_at timestamptz not null,
  finished_at timestamptz,
  -- "Precisa de revisão": calculada pelo servidor com isProblem (ui/workflow-runs-data.js) antes de gravar, para a regra ser uma só.
  problem boolean not null default false,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  primary key (workspace, id)
);

create index go_workflow_runs_recent on public.go_workflow_runs (workspace, created_at desc, id desc);
create index go_workflow_runs_flow on public.go_workflow_runs (workspace, workflow_id, created_at desc, id desc);
create index go_workflow_runs_contact on public.go_workflow_runs (workspace, contact_id) where contact_id <> '';
create index go_workflow_runs_age on public.go_workflow_runs (created_at);

alter table public.go_workflow_runs enable row level security;
revoke all on table public.go_workflow_runs from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.go_workflow_runs to service_role;

-- Exclusão e mesclagem de contato: troca (ou limpa, com p_to = '') o contato das execuções. Roda com o acesso de quem chama.
create function public.go_workflow_runs_contact(p_workspace text, p_from text, p_to text) returns void
language sql security invoker set search_path = '' as $$
  update public.go_workflow_runs set contact_id = p_to, data = jsonb_set(data, '{contactId}', to_jsonb(p_to))
  where workspace = p_workspace and p_from <> '' and contact_id = p_from;
$$;

revoke all on function public.go_workflow_runs_contact(text, text, text) from public, anon, authenticated;
grant execute on function public.go_workflow_runs_contact(text, text, text) to service_role;
