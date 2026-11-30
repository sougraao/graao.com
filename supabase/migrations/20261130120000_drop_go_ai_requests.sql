-- Remove o log de requisições do antigo graao AI Gateway (migração 20261126150000_go_ai_requests.sql).
-- O gateway saiu da plataforma: toda IA vai direto para a OpenAI com a chave da agência, sem log central.
-- A tabela só guardava metadados (nunca prompt nem resposta). Seguro rodar mesmo se a migração antiga não foi aplicada.
begin;
drop table if exists public.go_ai_requests cascade;
drop function if exists public.go_ai_requests_summary(timestamptz);
drop function if exists public.go_ai_requests_immutable();
commit;
