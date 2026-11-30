-- Vetores das bases de conhecimento dos agentes (busca por significado, banco vetorial).
-- O app funciona com ou sem esta migração: sem ela a busca nas bases segue por palavras.
-- Depois de aplicar, rode de novo supabase/provision-storage.sql: é ele que dá acesso ao servidor (papel anon + chave).
create extension if not exists vector with schema extensions;

create table public.go_kb_chunks (
  workspace text not null,
  id text not null,
  base_id text not null,
  source_id text not null,
  ord int not null,
  hash text not null,
  model text not null,
  embedding extensions.vector(512) not null,
  updated_at timestamptz not null default now(),
  primary key (workspace, id)
);

create index go_kb_chunks_embedding on public.go_kb_chunks using hnsw (embedding extensions.vector_cosine_ops);
create index go_kb_chunks_base on public.go_kb_chunks (workspace, base_id);

alter table public.go_kb_chunks enable row level security;
revoke all on table public.go_kb_chunks from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.go_kb_chunks to service_role;

-- Os trechos mais parecidos com a pergunta, só da subconta, das bases pedidas e do mesmo modelo de embedding.
-- Roda com o acesso de quem chama (as políticas da tabela continuam valendo).
create function public.go_kb_search(p_workspace text, p_bases text[], p_embedding extensions.vector, p_model text, p_limit int)
returns table (id text, base_id text, hash text, similarity double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.base_id, c.hash, 1 - (c.embedding operator(extensions.<=>) p_embedding) as similarity
  from public.go_kb_chunks c
  where c.workspace = p_workspace and c.base_id = any (p_bases) and c.model = p_model
  order by c.embedding operator(extensions.<=>) p_embedding
  limit p_limit;
$$;

revoke all on function public.go_kb_search(text, text[], extensions.vector, text, int) from public, anon, authenticated;
grant execute on function public.go_kb_search(text, text[], extensions.vector, text, int) to service_role;
