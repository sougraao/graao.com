-- A agência de cada documento numa coluna própria (state->>'agencyId', gerada e guardada como a coluna name), com índice.
-- Filtrar por state->>agencyId fazia o Postgres abrir o state de toda linha da tabela (subcontas, setup-sites-*, linhas
-- temporárias ghl-import-*) e, com o cache frio, a lista de subcontas passava dos 3 s da chave anon (500 em GET /api/agency).
-- O app funciona com ou sem esta migração: sem a coluna, o PostgREST responde 42703 e o filtro volta a ser state->>agencyId.
-- O add column reescreve a tabela e trava as gravações enquanto roda: aplique num horário calmo.
-- Não precisa rodar provision-storage.sql de novo: o grant de select do papel anon é da tabela inteira, colunas novas incluídas.
alter table public.go_workspaces
  add column agency_id text generated always as (state ->> 'agencyId') stored;

-- Serve a lista (agency_id = … ou is null, em ordem de criação) e o belongsToAgency (id + agency_id).
create index go_workspaces_agency on public.go_workspaces (agency_id, created_at, id);

-- O PostgREST passa a ver a coluna na hora.
notify pgrst, 'reload schema';
