-- Acesso do servidor às tabelas e funções do Sotaque (migração 20261215120000_go_sotaque.sql).
-- Rode depois de provision-rede.sql: a política usa public.go_rede_authorized(), definida lá com o hash da chave
-- (GO_STORAGE_KEY_SHA256), então este arquivo não tem placeholder. Trocar a chave exige rodar o provision-rede.sql
-- de novo. Tabela e função novas do Sotaque entram nas listas abaixo.
begin;

grant select, insert, update, delete on table
  public.go_sotaque_learners, public.go_sotaque_link_codes, public.go_sotaque_unknown_numbers, public.go_sotaque_conversations,
  public.go_sotaque_messages, public.go_sotaque_assessments, public.go_sotaque_jobs, public.go_sotaque_outbox,
  public.go_sotaque_usage, public.go_sotaque_memories, public.go_sotaque_health
to anon;

drop policy if exists go_sotaque_server on public.go_sotaque_learners;
drop policy if exists go_sotaque_server on public.go_sotaque_link_codes;
drop policy if exists go_sotaque_server on public.go_sotaque_unknown_numbers;
drop policy if exists go_sotaque_server on public.go_sotaque_conversations;
drop policy if exists go_sotaque_server on public.go_sotaque_messages;
drop policy if exists go_sotaque_server on public.go_sotaque_assessments;
drop policy if exists go_sotaque_server on public.go_sotaque_jobs;
drop policy if exists go_sotaque_server on public.go_sotaque_outbox;
drop policy if exists go_sotaque_server on public.go_sotaque_usage;
drop policy if exists go_sotaque_server on public.go_sotaque_memories;
drop policy if exists go_sotaque_server on public.go_sotaque_health;
create policy go_sotaque_server on public.go_sotaque_learners for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_link_codes for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_unknown_numbers for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_conversations for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_messages for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_assessments for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_jobs for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_outbox for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_usage for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_memories for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));
create policy go_sotaque_server on public.go_sotaque_health for all to anon
using ((select public.go_rede_authorized())) with check ((select public.go_rede_authorized()));

grant execute on function
  public.go_sotaque_link_start(uuid, text, text), public.go_sotaque_link_claim(text, text),
  public.go_sotaque_learner_by_phone(text), public.go_sotaque_unlink(uuid), public.go_sotaque_settings(uuid, jsonb),
  public.go_sotaque_profile(uuid, text), public.go_sotaque_forget(uuid),
  public.go_sotaque_receive(text, text, jsonb), public.go_sotaque_enqueue(text, uuid, jsonb, timestamptz),
  public.go_sotaque_claim(text, integer, integer), public.go_sotaque_context(uuid), public.go_sotaque_job_finish(uuid, text, jsonb),
  public.go_sotaque_job_fail(uuid, text, text, integer), public.go_sotaque_outbox_take(text, integer),
  public.go_sotaque_outbox_mark(uuid, text, text), public.go_sotaque_unknown_notice(text), public.go_sotaque_due_reminders(timestamptz),
  public.go_sotaque_health_beat(jsonb), public.go_sotaque_health(), public.go_sotaque_purge(), public.go_sotaque_month_cost(),
  public.go_sotaque_memory_due(timestamptz), public.go_sotaque_conversation(uuid),
  public.go_sotaque_dashboard(uuid), public.go_sotaque_audio_key(uuid, uuid), public.go_sotaque_export(uuid)
to anon;

commit;
