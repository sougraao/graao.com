-- Acesso do servidor às tabelas e funções do Sotaque (migração 20261215120000_go_sotaque.sql).
-- Rode depois de provision-rede.sql: a política usa public.go_rede_authorized(), definida lá. Troque
-- GO_STORAGE_KEY_SHA256 pelo SHA-256 hexadecimal da GO_STORAGE_KEY (o mesmo dos outros provision). Trocar a chave
-- exige rodar todos os provision de novo. Tabela e função novas do Sotaque entram nas listas abaixo.
begin;

grant select, insert, update, delete on table
  public.go_sotaque_learners, public.go_sotaque_link_codes, public.go_sotaque_unknown_numbers
to anon;

drop policy if exists go_sotaque_server on public.go_sotaque_learners;
drop policy if exists go_sotaque_server on public.go_sotaque_link_codes;
drop policy if exists go_sotaque_server on public.go_sotaque_unknown_numbers;
create policy go_sotaque_server on public.go_sotaque_learners for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_link_codes for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_unknown_numbers for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));

grant execute on function
  public.go_sotaque_link_start(uuid, text, text), public.go_sotaque_link_claim(text, text),
  public.go_sotaque_learner_by_phone(text), public.go_sotaque_unlink(uuid), public.go_sotaque_settings(uuid, jsonb),
  public.go_sotaque_profile(uuid, text), public.go_sotaque_forget(uuid)
to anon;

commit;
