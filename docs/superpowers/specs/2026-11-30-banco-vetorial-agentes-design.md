# Banco vetorial para os agentes de IA

Data: 30/11/2026 · Fase 1 do roteiro em `reports/Boas práticas de agentes e multiagentes.md`.

## Por que

O dono da plataforma quer duas coisas dos agentes de IA:

1. **Qualidade:** achar o trecho certo da base mesmo quando o cliente usa palavras diferentes das da base ("valor" e "preço", "clarear os dentes" e "clareamento").
2. **Consumo:** mandar menos texto para a IA em cada resposta.

Hoje (`ui/ai-data.js`, `retrieveKnowledge`) a busca compara palavras, manda até 6.000 caracteres de trechos por resposta e, quando nada combina, manda os primeiros trechos mesmo assim. As fontes coladas no próprio agente (até 5 de 6.000 caracteres) vão inteiras em toda resposta (`agent-ai.mjs`, `agentInstructions`).

## Objetivos

- Busca híbrida: semelhança de significado (embeddings) somada à busca por palavras que já existe, com os resultados fundidos.
- Menos texto por resposta: no máximo 3.000 caracteres de trechos, e nenhum trecho quando nada é relevante.
- As fontes coladas no agente entram na mesma busca, em vez de irem inteiras.
- Nada quebra sem o índice: sem chave da OpenAI, sem a migração aplicada ou com o índice ainda sendo montado, vale a busca por palavras de hoje.
- Quem usa vê o estado do índice de cada base.

## Fora do escopo (desta fase)

- Reordenador (reranker) e contexto gerado por IA para cada trecho: custam uma chamada extra por pergunta ou por trecho. Ficam para depois, se a medição pedir.
- Reescrever a pergunta com uma chamada de IA. A pergunta continua sendo a última mensagem do cliente, com a anterior quando a última é curta (PR #30).
- Ler PDFs ou páginas por endereço, e aumentar os limites das bases.
- Memória por contato e ferramentas (fases 2 e 4).

## O que seria um fracasso

- Gastar mais do que hoje: a indexação tem que custar centavos e a pergunta, uma chamada mínima.
- Respostas piores quando o índice falha. Na dúvida, cai na busca por palavras.
- Exigir que o usuário faça algo além de salvar a base para o índice existir.

## Restrições

- Produção usa Supabase (Postgres) pela Data API; o desenvolvimento local usa SQLite (`storage.mjs`). Tabelas fora do documento seguem o padrão de `go_tracking_events`: migração em `supabase/migrations/`, acesso dado por `supabase/provision-storage.sql`, gêmeo em SQLite, e o app segue funcionando enquanto a tabela não existe (`optionalTable`).
- Toda IA usa a chave da OpenAI do usuário. O PR #29 tira o AI Gateway e muda `openai.mjs`; esta fase é construída **depois do merge do #29**, sobre o `openai.mjs` novo.
- A Vercel pode congelar a função quando a resposta termina; trabalho longo vai por `inBackground` (`background.mjs`) e precisa poder continuar depois.
- Limites atuais: 20 bases por subconta, 40 fontes por base, 20.000 caracteres por fonte, 5 bases por agente. No máximo uns 18 mil trechos por subconta.

## Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **A. pgvector no Supabase que já existe** (escolhido) | Sem serviço novo; mesmo banco, mesma cópia de segurança; segue o padrão de tabelas extras do projeto | Exige aplicar uma migração no Supabase |
| B. Vetores dentro do documento da subconta | Nenhuma migração | O documento é carregado inteiro a cada requisição; 18 mil vetores de 512 números deixariam tudo lento |
| C. Serviço vetorial externo (Pinecone, Turbopuffer) | Escala grande | Mais um fornecedor, mais uma chave, dados de clientes fora do banco, custo fixo |

O dono escolheu fazer o banco vetorial antes das ferramentas (fase 2), em 30/11/2026, e o caminho A foi o proposto.

## Desenho

### Modelo de embedding

`text-embedding-3-small` da OpenAI com `dimensions: 512` (a API aceita reduzir; 512 mantém quase toda a qualidade com um terço do espaço). Preço público: US$ 0,02 por milhão de tokens. Indexar uma base cheia (40 × 20.000 caracteres, ~200 mil tokens) custa ~US$ 0,004; cada pergunta, uns 30 tokens. O modelo e as dimensões ficam guardados em cada trecho: trocar de modelo invalida o índice, que é refeito.

### Trechos

- O mesmo corte de hoje (`chunkText`, ~900 caracteres em limites de parágrafo e frase), para a busca por palavras e a vetorial falarem dos mesmos trechos.
- O texto que vira embedding leva um cabeçalho barato de contexto: `Base: <nome> · Fonte: <título>` (e a pergunta, nas fontes do tipo perguntas frequentes). É a versão sem custo da Contextual Retrieval.
- Cada trecho tem um `hash` do texto com o cabeçalho. Ao salvar de novo, só trechos novos ou mudados viram embedding; os que sumiram são apagados.
- As fontes coladas no agente formam uma base implícita por agente (`agent:<id>`), indexada na **publicação** (o agente responde com a versão publicada).

### Armazenamento

Tabela `go_kb_chunks` (migração nova), uma linha por trecho:

`workspace`, `id` (base + fonte + ordem), `base_id`, `source_id`, `ord`, `hash`, `model`, `embedding vector(512)`, `updated_at`. Chave primária `(workspace, id)`; índice HNSW por cosseno em `embedding`; índice em `(workspace, base_id)`.

O texto do trecho **não** é guardado na tabela: ele já está no documento da subconta e é recortado de novo pelo mesmo `chunkText`. A tabela guarda só o que o documento não tem.

Função `go_kb_search(p_workspace, p_bases text[], p_embedding vector, p_model text, p_limit int)` que devolve `id`, `base_id`, `source_id`, `ord`, `hash` e a semelhança, dos trechos do mesmo modelo, ordenados por cosseno. Acesso igual ao de `go_tracking_events` (só o papel do servidor).

SQLite local: tabela `kb_chunks` com o vetor em `BLOB` (Float32) e a semelhança calculada em JavaScript sobre os trechos das bases pedidas. Com até ~18 mil trechos de 512 números, é rápido o bastante para desenvolvimento.

`storage.mjs` ganha `store.knowledge` com `upsert`, `remove(base)`, `search(...)` e `dropWorkspace`, nos dois bancos, como `store.tracking`.

### Indexação

- `kb-create` e `kb-save` gravam a base como hoje e marcam `index: { status: 'pending' }` na base. A chave usada é a de quem salvou (sessão, como a `aiKey` dos fluxos e dos agentes).
- Depois de responder, `inBackground` indexa: recorta, compara hashes, manda os trechos novos em lotes de até 100 para a API de embeddings, grava em `go_kb_chunks` e marca `index: { status: 'ready', chunks, model, at }`.
- Se a função for congelada no meio, o próximo ciclo periódico (o mesmo que roda as automações) retoma as bases em `pending` há mais de 2 minutos.
- Erros ficam na base: `index: { status: 'error', error }` ("conecte a OpenAI de quem salvou a base", "migração do banco vetorial não aplicada"). A tela mostra e oferece **Indexar de novo**.
- Excluir uma base apaga os trechos; excluir a subconta também (`dropWorkspace`).
- Uso registrado no livro de IA com o tipo novo `kb-index` ("Bases de conhecimento: indexação"), com preço do `text-embedding-3-small` em `modelPrices`.

### Busca na hora da resposta

1. A pergunta: a mensagem do teste ou, no bot, o `query` do PR #30.
2. Busca por palavras de hoje sobre os trechos das bases do agente e da base implícita do agente: até 20 candidatos.
3. Se as bases do agente estão indexadas no modelo atual e há chave: embedding da pergunta (1 chamada) e `go_kb_search` com limite 20.
4. Fusão por posição (Reciprocal Rank Fusion, k = 60). Trechos só da busca vetorial entram se a semelhança for ≥ 0,30. Um resultado cujo `hash` não bate com o trecho atual do documento (a base mudou e o índice ainda não foi refeito) é descartado.
5. Entram os primeiros trechos até 3.000 caracteres, no máximo 6.
6. Base pequena: se todos os trechos das bases do agente, somados às fontes coladas no agente, cabem em 3.000 caracteres, vão todos, sem busca (mais barato que a chamada de embedding).
7. Nenhum trecho relevante: nada vai, e a instrução de "dizer que vai confirmar com a equipe" continua valendo.
8. Qualquer falha nos passos 3 e 4 (sem chave, sem tabela, erro da API): segue só com a busca por palavras, com o mesmo limite de 3.000 caracteres.

`agentInstructions` deixa de pôr as fontes coladas inteiras; elas chegam como trechos encontrados, com o título da fonte.

Onde a busca roda: em `agentPreview` (modo de teste, chave da sessão) e em `agentWorkflowRequest` (automações e bot, chave do fluxo ou de quem publicou o agente). As duas passam a ser assíncronas no servidor; a parte pura (fusão, orçamento, base pequena) fica em `ui/ai-data.js` com testes.

### Tela

Em **Bases de conhecimento**, cada base mostra o estado do índice:

```
Clínica Lúmen                         Indexada · 42 trechos · busca por significado
Tabela de preços                      Indexando…
Políticas                             Busca por palavras · conecte a OpenAI de quem salvou  [Indexar de novo]
```

Na aba **Atividade** do agente, cada execução diz se usou busca por significado ou por palavras e quais fontes entraram (o campo `sources` já existe).

### Medição

- `agentRuns` ganha `retrieval: 'hybrid' | 'lexical'` e o total de caracteres de trechos enviados.
- Antes e depois, numa subconta de demonstração: tokens de entrada médios por resposta e se o trecho certo entrou, num conjunto de 20 perguntas com sinônimos e perguntas fora da base. Esse conjunto vira teste automatizado com embeddings falsos determinísticos.

### Documentação

Artigo novo ou seção em `docs-site/src/content/docs/ia/` sobre bases de conhecimento (o que é a busca por significado, o estado do índice, o que fazer quando aparece "Busca por palavras"), linha em `novidades.mdx` e prints da Agência Demo.

### O que o dono precisa fazer

Aplicar a migração `go_kb_chunks` no projeto do Supabase (inclui `create extension if not exists vector`) e rodar de novo `supabase/provision-storage.sql`. Até isso acontecer, tudo segue na busca por palavras e as bases mostram "migração do banco vetorial não aplicada".

## Escolhas deixadas para quem constrói

- Ajuste fino dos números (limiar de 0,30, 3.000 caracteres, 6 trechos, 20 candidatos) com o conjunto de 20 perguntas, registrando o que mudou.
- Formato exato do `id` do trecho e do `hash` (sugestão: SHA-256 curto).
- Parâmetros do índice HNSW (os padrões do pgvector servem).
- Nome e texto exatos das mensagens de estado, seguindo o tom da plataforma.
