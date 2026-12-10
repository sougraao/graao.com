# Execuções dos workflows fora do documento da subconta

Data: 2026-12-09 · Estado: aguardando aprovação

## Por quê

Cada subconta é uma linha JSONB em `go_workspaces`, e cada gravação regrava a linha inteira. Medido em produção em 9/12/2026 (19 subcontas):

- maior documento: 363 kB; média: 135 kB;
- `runs` (execuções dos workflows) ocupa 138 a 170 kB nas maiores, mais que contatos (21 a 24 kB) e mensagens (31 a 71 kB) juntos;
- o motor guarda até 20.000 execuções por subconta (`workflow-engine.mjs`, `enroll`). No ritmo de uso, isso vira vários MB por documento, e toda gravação de qualquer módulo paga esse peso.

Execuções terminadas são histórico: depois de concluídas, não mudam mais (exceto quando o contato é excluído ou mesclado). É o mesmo caso do rastreamento externo, da auditoria e do livro da cobrança, que já saíram do documento.

Também prepara o grupo de automações (teste passo a passo, saúde dos fluxos), que precisa consultar execuções por workflow, status e data.

## Objetivos

- Execuções terminadas (`Completed`, `Failed`, `Removed`, `Canceled`) vão para uma tabela própria. O documento guarda só as ativas (`Running`, `Waiting`), que o motor precisa ler a cada minuto.
- As telas mostram o mesmo de hoje: histórico por workflow, histórico geral, inscrições, linha do tempo do contato, contagens e a aba "Revisar".
- Sem a migração aplicada, o app funciona exatamente como hoje (o limite de 20.000 continua valendo nesse caso).
- Cada resposta da API leva um código de rastreio, para achar o erro nos logs.
- HSTS no app e README com a paleta atual.

## Fora do escopo

- Contatos e mensagens em tabelas (fica para o início do grupo de CRM).
- Mídias (`files`), apesar de pesadas em uma subconta: outra mudança, com outro padrão de uso.
- Códigos de erro para tradução e parâmetros de lista padronizados em toda a API: entram rota a rota, começando pela rota nova deste trabalho (abaixo). Reescrever todas as rotas agora seria um PR grande sem ganho visível.
- Mudar o comportamento do motor de workflows.

## Anti-objetivos

- Perder uma execução no caminho entre documento e tabela.
- Um contato excluído continuar identificável no histórico da tabela (LGPD: hoje a exclusão limpa o `contactId` das execuções; isso tem de continuar valendo na tabela).
- A tela de automações ficar mais lenta ou mostrar números diferentes dos de hoje.

## Caminhos considerados

1. **Execuções primeiro (escolhido).** Só as execuções terminadas saem, pelo padrão que o projeto já usa três vezes. Mexe em cerca de 7 arquivos (22 pontos do código) e tira o maior peso.
2. Contatos e mensagens primeiro. Mexe em 88 arquivos (241 pontos do código) para um ganho pequeno hoje; fica para quando o CRM precisar de busca.
3. Tudo de uma vez (execuções, mídias, contatos, mensagens). PR grande e arriscado, sem benefício que justifique agora.

Escolha do Junior em 9/12/2026: caminho 1.

## Design

### Tabela

Supabase, migração `supabase/migrations/20261210120000_go_workflow_runs.sql`, no estilo de `go_tracking_events`:

```
go_workflow_runs
  workspace   text not null
  id          text not null
  workflow_id text not null default ''
  contact_id  text not null default ''
  status      text not null
  created_at  timestamptz not null
  finished_at timestamptz
  data        jsonb not null (a execução inteira, menos `graph`)
  primary key (workspace, id)
índices: (workspace, created_at desc, id desc)
         (workspace, workflow_id, created_at desc, id desc)
         (workspace, contact_id) where contact_id <> ''
         (created_at)  -- para a limpeza por idade
RLS ligada; só service_role com select, insert, update, delete.
```

`update` existe só para limpar ou trocar `contact_id` (exclusão e mesclagem de contato). `provision-storage.sql` ganha o trecho de acesso do servidor, como nas outras tabelas.

SQLite local: tabela `workflow_runs` com as mesmas colunas e respostas, como `tracking_events`. `npm run migrate:sqlite` copia também essas linhas.

Retenção: 365 dias, apagados pela mesma rotina que limpa o rastreamento. (Hoje não há prazo, só o teto de 20.000.)

### Loja

`store.runs`, opcional como `store.tracking`. Sem a tabela, responde com o código `runs_unavailable` e tudo segue no documento.

- `append(workspace, rows)`: insere em lotes de 500, ignorando repetidos pelo `id`.
- `page(workspace, { workflowId, contactId, status, before, limit })`: página por `created_at desc, id desc`, cursor no formato do rastreamento, até 100 por página.
- `eraseContact(workspace, contactId)`: troca `contact_id` por `''` e apaga `contactId` dentro de `data`.
- `reassignContact(workspace, from, to)`: para a mesclagem de contatos.
- `prune(before)` e `dropWorkspace(workspace)`.

### Saída do documento

Um `drain(workspace, state)` no molde do `drain` de `tracking-events.mjs` (`createTrackingLog`), num módulo novo `workflow-runs.mjs`. Quando `store.runs` existe:

1. separa de `state.runs` as execuções terminadas;
2. grava essas linhas na tabela (`append`, sem duplicar) e aplica as operações de `state.runsOutbox` (exclusão e mesclagem de contato, abaixo);
3. só então chama `store.change` para tirar do documento as execuções e operações que foram para a tabela, pelo `id`.

`store.change` já resolve o conflito de revisão: relê e aplica de novo. Linhas repetidas no passo 2 são ignoradas. Se o passo 2 falhar, nada sai do documento. Assim nenhuma execução se perde.

Quando roda: no ciclo de um minuto de cada subconta (depois do motor, em `server.mjs`, onde o cron passa pelas subcontas com workflows) e na leitura da rota de histórico (abaixo), como o rastreamento faz na leitura. Tabela ausente: o erro `runs_unavailable` faz pular a tabela por 5 minutos, como em `createTrackingLog`.

As execuções que já existem nos documentos saem no primeiro ciclo depois da migração. Uma subconta sem workflow publicado e sem execução esperando não passa pelo ciclo (`server.mjs`, checagem antes do motor); a dela sai quando alguém abre o histórico. Ainda assim, o passo 4 de Produção roda um `scripts/runs-drain.mjs` uma vez para todas as subcontas, com simulação antes e `--apply` depois, como o `ledger-backfill`.

### O que fica no documento

- `state.runs`: só as ativas.
- `state.workflowStats[workflowId] = { total, problems, lastAt }`: contadores atualizados quando uma execução começa e quando termina. "problems" segue a regra de hoje da tela (`problem` em `ui/automation.js`: falhou ou tem resultado de erro). Preenchido a partir das execuções existentes na primeira vez. Isso mantém a lista de workflows, a aba "Revisar" e as contagens do painel da agência e de Relatórios sem consultar a tabela.
- `state.workflowEntered[workflowId] = [contactIds]`: só para workflows com "permitir reentrada" desligado, para o motor continuar recusando a segunda inscrição. Preenchido a partir das execuções existentes. Um contato excluído sai da lista.
- `state.runsOutbox`: operações de contato pendentes (`erase` e `reassign`), aplicadas na próxima gravação.

### Motor e modelo

- `enroll`: a checagem de reentrada usa `workflowEntered`; a checagem de "já está ativo" continua em `state.runs`, que agora só tem ativas. Atualiza `workflowStats`.
- Fim de execução (todos os pontos que mudam o status para terminado): atualiza `workflowStats`.
- Exclusão de contato (`model.mjs`): limpa nas ativas como hoje e põe `erase` na fila.
- Mesclagem (`workflow-engine.mjs`): igual, com `reassign`.
- O teto de 20.000 fica só para o caso sem tabela.

### Telas

Rota nova `GET /api/workflows/runs?workflowId=&contactId=&status=&before=&limit=`. Devolve as ativas do documento seguidas das terminadas da tabela, na ordem de criação, com `next` para a próxima página. Sem a tabela, pagina o que está no documento. É a primeira rota com o formato padrão de lista (`before`, `limit`, `next`) e erro com código (`{ error, code, requestId }`).

- Histórico do workflow, histórico geral e inscrições (`ui/automation.js`): passam a buscar por essa rota, com "Carregar mais".
- Linha do tempo do contato (`ui/inbox.js`): busca as execuções do contato pela rota.
- Lista de workflows, aba "Revisar", Relatórios (`ui/screens.js`) e painel da agência (`agency-model.mjs`): leem `workflowStats`.

### Código de rastreio

Toda resposta de `/api/*` leva `X-Request-Id`: o `x-vercel-id` quando existe, senão um aleatório curto. Respostas de erro em JSON incluem `requestId`, e o `console.error` do erro começa com ele. Assim um print de erro de um cliente basta para achar a linha no log.

### HSTS e README

- Com HTTPS (Vercel ou `x-forwarded-proto: https`), o app envia `Strict-Transport-Security: max-age=31536000`. Sem `includeSubDomains` e sem `preload` (ver Perguntas).
- README: a seção "Identidade visual" passa a descrever a paleta laranja `#FF6B1A` de `ui/tokens.css`.

### Testes

- Loja (SQLite e Supabase simulado): append sem duplicar, página com filtros e cursor, erase, reassign, prune, ausência da tabela.
- Saída do documento: terminadas saem, ativas ficam; falha no append mantém tudo; conflito de revisão não duplica.
- Motor: reentrada recusada com `workflowEntered`; `workflowStats` igual ao que a tela calcula hoje para o mesmo conjunto de execuções.
- Contato excluído some da tabela (contact_id vazio) depois da gravação.
- Rota: ativas antes das terminadas, paginação, sem tabela.
- `X-Request-Id` presente; HSTS só com HTTPS.

### Produção

Cada passo com autorização:

1. Aplicar `20261210120000_go_workflow_runs.sql` e acertar a versão da migração.
2. Rodar de novo `supabase/provision-storage.sql` com o hash da chave do servidor.
3. Publicar o app. As execuções saem dos documentos nas gravações seguintes.
4. Rodar `node --env-file=.env.local scripts/runs-drain.mjs` (simulação) e, conferido, com `--apply`.
5. Conferir o tamanho dos documentos com a mesma consulta de 9/12/2026.

Sem os passos 1 e 2, o app publicado continua funcionando como hoje.

### Documentação

A tela não muda para quem usa o graao, exceto o "Carregar mais" no histórico. O PR leva: `Documentação: não se aplica — mudança de armazenamento; as telas mostram o mesmo histórico`. Se o artigo de automações descrever o histórico, ganha uma linha sobre "Carregar mais".

## Decisões do construtor (marcadas como minhas)

- Retenção de 365 dias, igual ao rastreamento.
- `graph` não vai para a tabela: só serve para execuções ativas.
- Lotes de 500 e página de 100, como o rastreamento.
- `workflowEntered` só para workflows sem reentrada, para não recriar o peso no documento.

## Perguntas em aberto

- HSTS com `includeSubDomains`: só é seguro se todo subdomínio de graao.com responder em HTTPS. Sem confirmação, fica de fora.
