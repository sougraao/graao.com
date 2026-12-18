-- Acesso às tabelas e funções do Sotaque (migrações 20261215120000_go_sotaque.sql e 20261218120000_go_sotaque_chave.sql).
-- Duas chaves passam: a da rede (o site na Vercel, public.go_rede_authorized() de provision-rede.sql) e a própria do
-- worker na VPS, SOTAQUE_CHAVE_BANCO, no cabeçalho X-Go-Sotaque-Key. Troque GO_SOTAQUE_KEY_SHA256 pelo SHA-256
-- hexadecimal da SOTAQUE_CHAVE_BANCO e rode depois de provision-rede.sql. A chave do worker não abre a rede nem o
-- Gestor: da rede ela vê só id, nome e status de quem é aluno (go_sotaque_people). Trocar uma das chaves exige rodar
-- de novo o arquivo dela. Tabela e função novas do Sotaque entram nas listas abaixo.
begin;

create or replace function public.go_sotaque_authorized() returns boolean
language sql stable security invoker set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-go-sotaque-key', ''), 'UTF8')), 'hex') = 'GO_SOTAQUE_KEY_SHA256';
$$;
revoke all on function public.go_sotaque_authorized() from public, anon, authenticated;
grant execute on function public.go_sotaque_authorized() to anon;

grant select on public.go_sotaque_people to anon;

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
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_link_codes for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_unknown_numbers for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_conversations for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_messages for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_assessments for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_jobs for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_outbox for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_usage for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_memories for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));
create policy go_sotaque_server on public.go_sotaque_health for all to anon
using ((select public.go_rede_authorized() or public.go_sotaque_authorized())) with check ((select public.go_rede_authorized() or public.go_sotaque_authorized()));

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
