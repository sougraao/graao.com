-- Acesso do servidor às tabelas da rede social (migração 20261211180000_go_rede_people.sql).
-- Troque GO_STORAGE_KEY_SHA256 pelo SHA-256 hexadecimal da GO_STORAGE_KEY, o mesmo de provision-storage.sql, e rode
-- depois da migração. Trocar a chave exige rodar os dois arquivos de novo.
begin;

create or replace function public.go_rede_authorized() returns boolean
language sql stable security invoker set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-storage-key', ''), 'UTF8')), 'hex') = 'GO_STORAGE_KEY_SHA256';
$$;
revoke all on function public.go_rede_authorized() from public, anon, authenticated;
grant execute on function public.go_rede_authorized() to anon;

grant select, insert, update, delete on table public.go_rede_people, public.go_rede_invites, public.go_rede_access_log to anon;
drop policy if exists go_rede_server on public.go_rede_people;
drop policy if exists go_rede_server on public.go_rede_invites;
drop policy if exists go_rede_server on public.go_rede_access_log;
create policy go_rede_server on public.go_rede_people for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_rede_server on public.go_rede_invites for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_rede_server on public.go_rede_access_log for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));

grant execute on function
  public.go_rede_code(), public.go_rede_person_by_auth(uuid), public.go_rede_person_create(uuid, jsonb, text, boolean),
  public.go_rede_person_update(uuid, jsonb), public.go_rede_person_view(uuid, text), public.go_rede_person_delete(uuid),
  public.go_rede_invite_view(text, boolean), public.go_rede_invites_of(uuid),
  public.go_rede_handle_taken(text), public.go_rede_access_note(uuid, inet), public.go_rede_access_of(uuid), public.go_rede_access_purge()
to anon;

commit;
