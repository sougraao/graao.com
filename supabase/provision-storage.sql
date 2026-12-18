-- Replace GO_STORAGE_KEY_SHA256 below with the hexadecimal SHA-256 of the
-- server's random 32-byte GO_STORAGE_KEY as stored in .env.local.
-- Apply after the storage migrations (go_workspaces, go_tracking_events, go_workflow_runs, go_kb_chunks, go_agency_audit, go_production_index, go_production_events, go_member_profiles and go_member_communities). Reapply with a new hash to rotate the key, together with provision-rede.sql.
begin;

grant select, insert, update, delete on table public.go_workspaces to anon;
drop policy if exists go_storage_read on public.go_workspaces;
drop policy if exists go_storage_insert on public.go_workspaces;
drop policy if exists go_storage_update on public.go_workspaces;
drop policy if exists go_storage_delete on public.go_workspaces;

-- Subconta que venceu a lixeira (30 dias) é apagada de vez.
create policy go_storage_delete on public.go_workspaces for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_storage_read on public.go_workspaces for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_storage_insert on public.go_workspaces for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_storage_update on public.go_workspaces for update to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'))
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Eventos do rastreamento (migração 20261124030000_go_tracking_events.sql).
grant select, insert, delete on table public.go_tracking_events to anon;
grant execute on function public.go_tracking_summary(text, timestamptz) to anon;
drop policy if exists go_tracking_read on public.go_tracking_events;
drop policy if exists go_tracking_insert on public.go_tracking_events;
drop policy if exists go_tracking_delete on public.go_tracking_events;

create policy go_tracking_read on public.go_tracking_events for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_tracking_insert on public.go_tracking_events for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_tracking_delete on public.go_tracking_events for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Execuções terminadas dos workflows (migração 20261210120000_go_workflow_runs.sql).
grant select, insert, update, delete on table public.go_workflow_runs to anon;
grant execute on function public.go_workflow_runs_contact(text, text, text) to anon;
drop policy if exists go_workflow_runs_read on public.go_workflow_runs;
drop policy if exists go_workflow_runs_insert on public.go_workflow_runs;
drop policy if exists go_workflow_runs_update on public.go_workflow_runs;
drop policy if exists go_workflow_runs_delete on public.go_workflow_runs;

create policy go_workflow_runs_read on public.go_workflow_runs for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_workflow_runs_insert on public.go_workflow_runs for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_workflow_runs_update on public.go_workflow_runs for update to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'))
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_workflow_runs_delete on public.go_workflow_runs for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Vetores das bases de conhecimento dos agentes (migração 20261201120000_go_kb_chunks.sql).
grant select, insert, update, delete on table public.go_kb_chunks to anon;
grant execute on function public.go_kb_search(text, text[], extensions.vector, text, int) to anon;
drop policy if exists go_kb_read on public.go_kb_chunks;
drop policy if exists go_kb_insert on public.go_kb_chunks;
drop policy if exists go_kb_update on public.go_kb_chunks;
drop policy if exists go_kb_delete on public.go_kb_chunks;

create policy go_kb_read on public.go_kb_chunks for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_kb_insert on public.go_kb_chunks for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_kb_update on public.go_kb_chunks for update to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'))
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_kb_delete on public.go_kb_chunks for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Log de auditoria da agência (migração 20261124180000_go_agency_audit.sql).
grant select, insert, delete on table public.go_agency_audit to anon;
drop policy if exists go_audit_read on public.go_agency_audit;
drop policy if exists go_audit_insert on public.go_agency_audit;
drop policy if exists go_audit_delete on public.go_agency_audit;

create policy go_audit_read on public.go_agency_audit for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_audit_insert on public.go_agency_audit for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_audit_delete on public.go_agency_audit for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Livro da cobrança (go_billing_ledger): leitura e inclusão; nunca mudança.
drop policy if exists go_ledger_read on public.go_billing_ledger;
drop policy if exists go_ledger_insert on public.go_billing_ledger;

create policy go_ledger_read on public.go_billing_ledger for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_ledger_insert on public.go_billing_ledger for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Página Plataforma (migração 20261125120000_go_platform_usage.sql): uso do projeto, só com a chave do servidor.
create or replace function public.go_platform_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') <> 'GO_STORAGE_KEY_SHA256' then
    raise exception 'not allowed';
  end if;
  return jsonb_build_object(
    'db_bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'storage_bytes', coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0),
    'mau', (select count(*) from auth.users u where u.last_sign_in_at >= pg_catalog.date_trunc('month', pg_catalog.now()))
  );
end;
$$;
revoke all on function public.go_platform_usage() from public, anon, authenticated;
grant execute on function public.go_platform_usage() to anon;

-- Índice de produção (migração 20261201130000_go_production_index.sql): a linha muda e sai, então o servidor lê, inclui, troca e apaga.
grant select, insert, update, delete on table public.go_production_index to anon;
drop policy if exists go_production_read on public.go_production_index;
drop policy if exists go_production_insert on public.go_production_index;
drop policy if exists go_production_update on public.go_production_index;
drop policy if exists go_production_delete on public.go_production_index;

create policy go_production_read on public.go_production_index for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_production_insert on public.go_production_index for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_production_update on public.go_production_index for update to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'))
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_production_delete on public.go_production_index for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Eventos de produção (migração 20261216120000_go_production_events.sql): a linha não muda, então o servidor só lê, inclui e apaga.
grant select, insert, delete on table public.go_production_events to anon;
drop policy if exists go_production_events_read on public.go_production_events;
drop policy if exists go_production_events_insert on public.go_production_events;
drop policy if exists go_production_events_delete on public.go_production_events;

create policy go_production_events_read on public.go_production_events for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_production_events_insert on public.go_production_events for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_production_events_delete on public.go_production_events for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

-- Conta única do membro (migração 20261208120000_go_member_profiles.sql): o servidor lê, inclui, troca e apaga o perfil e o índice.
grant select, insert, update, delete on table public.go_member_profiles to anon;
drop policy if exists go_member_profiles_read on public.go_member_profiles;
drop policy if exists go_member_profiles_insert on public.go_member_profiles;
drop policy if exists go_member_profiles_update on public.go_member_profiles;
drop policy if exists go_member_profiles_delete on public.go_member_profiles;

create policy go_member_profiles_read on public.go_member_profiles for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_member_profiles_insert on public.go_member_profiles for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_member_profiles_update on public.go_member_profiles for update to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'))
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_member_profiles_delete on public.go_member_profiles for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

grant select, insert, update, delete on table public.go_member_communities to anon;
drop policy if exists go_member_communities_read on public.go_member_communities;
drop policy if exists go_member_communities_insert on public.go_member_communities;
drop policy if exists go_member_communities_update on public.go_member_communities;
drop policy if exists go_member_communities_delete on public.go_member_communities;

create policy go_member_communities_read on public.go_member_communities for select to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_member_communities_insert on public.go_member_communities for insert to anon
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_member_communities_update on public.go_member_communities for update to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'))
with check ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

create policy go_member_communities_delete on public.go_member_communities for delete to anon
using ((select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256'));

commit;
