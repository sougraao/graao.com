# Sotaque: prática de idiomas com IA dentro da rede social do graao

Data: 2026-12-15 · Status: aguardando aprovação do dono
Depende de: rede social, fase 1 (ramo `feat/rede-fundacao`, ainda fora do `main`)
Base: estudo de mercado interno (fora do repositório) e o plano mestre da rede, em `docs/superpowers/specs/2026-12-11-rede-social-graao-design.md`

## Intenção

Quem está na rede social do graao ganha um tutor de idiomas com IA. A prática acontece principalmente por áudio no
WhatsApp: a pessoa manda um áudio em inglês, recebe a resposta em áudio, uma correção curta e uma pergunta para
continuar. O progresso aparece no **perfil** da pessoa (idioma, nível estimado, dias seguidos, horas de conversa), e o
Sotaque vira motivo para voltar à rede todo dia.

O nome é **Sotaque**. Ele faz parte da rede, como "A agência": tem uma página própria e um resumo no perfil.

## Decisões do dono (15/12/2026)

1. Nome: **Sotaque**.
2. **Só para membros da rede.** Quem é novo entra por convite, como no resto da rede. O WhatsApp não é porta de
   entrada: um número que não está ligado a um perfil recebe só um aviso.
3. **Incluído para todo membro**, sem cobrança à parte, e **aberto a todos os membros desde o lançamento**, sem piloto fechado. Por isso os limites diários começam apertados.
4. A arquitetura de dados fica a meu cargo, aproveitando o melhor de cada peça: a VPS da Hostinger, o banco no
   Supabase e o armazenamento no Cloudflare R2.

## Objetivos

- Um membro liga o WhatsApp ao perfil em menos de um minuto e pratica por áudio ou texto quando quiser.
- Nivelamento curto na primeira conversa, com nível estimado e cinco pilares.
- Cada resposta do tutor traz uma correção relevante (no máximo), uma pergunta para seguir a conversa e o áudio da resposta.
- O perfil mostra o resumo do Sotaque, com a mesma regra de visibilidade das abas da rede.
- Custo de IA medido por mensagem e limitado por pessoa e por mês. Como o Sotaque é incluído, o graao paga a conta.

## Fora do escopo da fase 1

Trilha com módulos e revisão espaçada, ligação ao vivo no navegador, certificados, ranking e desafios entre amigos,
outros idiomas, API oficial do WhatsApp, app nas lojas, gêmeos digitais de pessoas reais, cobrança. Tudo isso aparece
nas fases seguintes ou fica fora de vez.

## O que seria um fracasso, mesmo funcionando

- O número do Sotaque ser banido do WhatsApp.
- O bot responder a quem não é membro, ou vazar dados de um aluno para outro.
- A conta de IA disparar sem teto.
- Prometer precisão que não existe: "nível C1 certificado", "melhor que 92% das pessoas". O nível é sempre **estimado**.
- Pedido de controle ("manda por texto", "menu") virar material de correção, ou a pessoa ficar presa na avaliação sem
  conseguir sair.
- Copiar conteúdo, textos, personagens ou marca de concorrentes.

## Restrições

- **Idade:** a rede é só para maiores de 18 anos, e o Sotaque herda essa regra.
- **LGPD:** áudio é dado pessoal. Avisar que o tutor é uma IA, pedir consentimento para processar o áudio na hora de
  ligar o número, guardar por pouco tempo e incluir tudo em "baixar meus dados" e "apagar conta".
- **Repositório público:** nenhum segredo, número ou chave entra no código ou nos documentos.
- **Vercel:** limite de 4,5 MB por requisição, funções que congelam, sem conexões longas. O trabalho com áudio não fica lá.
- **Banco:** o Supabase de produção (`vqrexhlvfsjnzlazrosx`) é o mesmo do Gestor e da rede. O acesso é pela Data
  API com o cabeçalho `X-Go-Storage-Key`, igual ao `rede/db.mjs`. O papel `anon` corta consultas em 3 segundos.
- **Testes de SQL:** feitos em PGlite (Postgres em memória), como os da rede. Por isso a fila não pode depender de
  extensões que o PGlite não tem (`pgmq`, `pg_cron`).
- **Documentação:** cada PR com mudança visível traz o artigo em `docs-site/` (doc.graao.com) e a linha em
  "Novidades", como manda o `CLAUDE.md`.

## Abordagens consideradas

| | Como seria | Ganha | Perde |
|---|---|---|---|
| **A. Módulo do graao + *worker* na VPS** (escolhida) | Pasta `sotaque/` no repositório, como a `rede/`; funções `go_sotaque_*` no Supabase; o *worker* sai do mesmo código e roda num container na VPS, ao lado do WuzAPI | reaproveita login, perfil, R2, OpenAI e o WhatsApp da VPS; um só jeito de testar; perfil e Sotaque no mesmo banco | o repositório ganha um processo que roda fora da Vercel |
| B. Serviço separado, a partir do protótipo de outubro | outro repositório e outro deploy; o graao só lê um resumo | isolamento total | dois jeitos de falar com o banco, perfil ligado de fora, duas operações |
| C. Tudo na Vercel | webhook e processamento nas funções | nenhum servidor novo | áudio longo e ligação ao vivo não cabem; funções congelam no meio do trabalho |

O dono deixou o "como" a meu cargo. Fica a **A**. Do protótipo de outubro aproveitam-se as **regras** (webhook que só
confirma depois de gravar, fila com prazo de posse, caixa de saída, envio incerto sem repetição automática) e os
**cenários de aceitação**, não o código de infraestrutura (Vercel Blob, Vercel Queues, uazapi).

## Arquitetura

```
                               ┌──────────── VPS Hostinger (docker compose) ─────────────┐
 WhatsApp ── número do Sotaque │  wuzapi (já existe) ──webhook interno──► sotaque-worker   │
                               │      ▲                       (rede docker, sem porta     │
                               │      └──── enviar texto/áudio ── pública)                │
                               └───────────────────────────────────┬──────────────────────┘
                                                                   │ Data API (RPC) + X-Go-Storage-Key
 graao.com (Vercel)                                                ▼
  /sotaque, resumo no perfil,  ──── RPC ────►  Supabase: tabelas e funções go_sotaque_*
  ligar número, preferências                    (alunos, conversas, avaliações, fila,
                                                  caixa de saída, uso, memória com pgvector)
                                                                   │
 Cloudflare R2 (bucket privado) ◄── o worker grava; o site lê com link temporário ──┘
  áudio do aluno (apagado em 90 dias), áudio do tutor (30 dias)
```

### Quem faz o quê

| Peça | Papel | Por quê |
|---|---|---|
| **Supabase** | fonte única dos dados; regras de acesso dentro das funções SQL; fila e caixa de saída em tabelas; memória com `pgvector` (já instalado) | o perfil e os círculos da rede estão lá: o resumo no perfil e um futuro ranking entre amigos são uma consulta só |
| **VPS** | `sotaque-worker`: recebe o webhook do WuzAPI pela rede interna do Docker, baixa o áudio, chama a IA, grava no R2 e no Supabase, envia a resposta | processo contínuo, sem limite de tamanho ou de tempo; fica ao lado do WhatsApp; reinício automático pelo `autoheal` que já existe |
| **Vercel (graao.com)** | páginas da rede (`/sotaque`, resumo no perfil), código para ligar o número, preferências, "baixar meus dados" e "apagar conta" | é onde a rede já mora; só faz trabalho curto |
| **R2** | arquivos de áudio | já usado pelo graao, sem custo de saída, apaga sozinho por prazo (regra de ciclo de vida por prefixo) |

### Fluxo de uma mensagem

1. O WuzAPI chama `http://sotaque-worker:<porta>/wuzapi/<segredo>` pela rede interna. O worker valida o segredo e a
   instância, e grava a mensagem com `go_sotaque_receive`, que **deduplica pelo id da mensagem do WhatsApp** e cria um
   job na mesma transação. Só depois responde 200 ao WuzAPI. Se o banco não responder, devolve erro e o WuzAPI tenta de
   novo (já configurado para isso).
2. O worker processa o job na hora. Ele também confere a fila a cada 30 segundos para pegar sobras (reinício, queda).
3. `go_sotaque_claim(worker, n)` entrega jobs com `FOR UPDATE SKIP LOCKED` e prazo de posse, **um por pessoa por vez**:
   duas mensagens seguidas da mesma pessoa não são respondidas em paralelo.
4. Processamento: baixa a mídia → grava o áudio no R2 → transcreve → **classifica a intenção** (comando, troca de modo,
   dúvida, prática) → avalia → gera a resposta → gera a voz → grava a resposta na **caixa de saída** com a avaliação e
   o custo, numa transação só.
5. O worker envia o que está na caixa de saída. Ele marca a tentativa antes de enviar. Se o resultado for incerto
   (tempo esgotado depois de mandar), a mensagem fica `incerta` e **não é reenviada sozinha**.
6. Um erro antes do envio devolve o job para a fila com espera crescente. Depois de 3 tentativas, a pessoa recebe um
   "não consegui responder agora, tente de novo" e o job vai para `falhou`.

### Ligação do WhatsApp ao perfil

- Em `/sotaque`, o membro toca em "Ligar meu WhatsApp". Aparecem o consentimento (IA, processamento de áudio,
  retenção) e um código `SOTAQUE-XXXXXX`, de uso único, válido por 15 minutos e guardado como hash, além de um botão
  que abre o WhatsApp com o código já escrito.
- O bot recebe o código, confere e liga o número à pessoa. Um número vale para uma pessoa só, e cada pessoa tem um
  número. Trocar exige desligar antes.
- Número desconhecido que escreve sem código recebe, no máximo uma vez por dia: "O Sotaque é para quem está na rede
  do graao. Se você já está, ligue seu WhatsApp em graao.com/sotaque."
- Desligar em `/sotaque` ou mandar "sair" no bot desfaz a ligação e para os lembretes.

### Camada de IA (`sotaque/ai.mjs`)

Funções `transcribe`, `evaluate`, `reply`, `speak`, com um fornecedor por trás. A fase 1 usa a OpenAI com a **chave da
plataforma**, guardada no ambiente da VPS (e não a chave de cada agência), porque o Sotaque é do graao. O modelo de
cada etapa é escolhido pelo construtor, com estas condições:

- a transcrição devolve uma confiança, e confiança baixa pede para a pessoa repetir (**nunca vira erro do aluno**);
- a avaliação devolve um JSON validado pelo código antes de ser usado;
- nada de modelos com aposentadoria anunciada para os próximos 6 meses (o `gpt-4o` sai em 14/01/2027);
- a voz tem pelo menos 3 vozes diferentes, uma por tutor.

**Pronúncia na fase 1:** o tutor dá dicas de pronúncia a partir do próprio áudio quando o modelo consegue ouvir; sem
isso, não opina sobre pronúncia. A nota numérica de pronúncia (por fonema, com o áudio) fica para a fase 2. Até lá, o
pilar aparece como "ainda sem nota".

### Pedagogia da fase 1

- **Nivelamento** (primeira conversa, cerca de 5 minutos, pode ser pausado com "menu"):
  1. nível que a pessoa acha que tem (lista interativa);
  2. três questões objetivas do banco próprio, sorteadas pela faixa escolhida;
  3. um áudio descrevendo uma imagem própria;
  4. dois turnos de conversa.

  O resultado traz o nível CEFR **estimado**, com confiança, os pilares **gramática, vocabulário, compreensão,
  naturalidade e pronúncia** (este sem nota na fase 1) e duas dicas. Com pouca amostra, o resultado diz "ainda
  aprendendo seu nível", em vez de inventar.
- **Prática:** conversa livre ou por tema (trabalho, viagem, entrevista, dia a dia). A cada turno: uma correção
  relevante, explicada numa frase em português ("microrregra"), resposta curta no nível da pessoa, uma pergunta para
  seguir e o áudio da resposta. Com o **modo fluência** ligado, as correções só saem quando pedidas.
- **Tutores:** 3 personas **fictícias e originais**, com nome, jeito e sotaque (americano, britânico, australiano).
  Trocar de tutor mantém o histórico e o nível.
- **Memória:** quando a conversa fica 30 minutos parada, o worker extrai de 0 a 5 fatos úteis (objetivo, profissão,
  interesses) e grava com origem e data. Dados pessoais sensíveis que aparecerem na conversa não viram memória.
- **Rubrica versionada:** cada avaliação guarda a versão da rubrica e do prompt.

**Menus no WhatsApp** (*escolha minha*): o WuzAPI não garante que listas e botões apareçam em todo celular. Por isso,
todo menu é um **texto numerado** ("responda 1, 2 ou 3"), e o bot aceita o número, a palavra ou a resposta da lista.
A lista interativa vai junto quando funcionar, como extra. Nenhum fluxo depende dela.

### Comandos (funcionam em qualquer estado, antes do LLM)

| Comando | O que faz |
|---|---|
| `menu` | menu em lista: praticar, trocar tema, trocar tutor, minha evolução, preferências, ajuda |
| `traduz` | traduz a última fala do tutor |
| `corrige` | corrige a última fala da pessoa (útil no modo fluência) |
| `devagar` | reenvia o último áudio do tutor mais devagar |
| `texto` / `áudio` | troca o formato da resposta |
| `tema <assunto>` | muda o tema |
| `minha evolução` | nível estimado, dias seguidos, minutos falados na semana e link para `/sotaque` |
| `pausar` / `voltar` | para ou volta os lembretes |
| `sair` | desliga o número do perfil (com confirmação) |

A busca aceita variações sem acento e sem diferenciar maiúsculas. Frases como "manda por texto" ou "quero o menu"
entram pelo classificador de intenção, nunca como prática. Durante o nivelamento, `menu` pausa e guarda onde parou.

### Limites (porque é incluído)

Por pessoa e por dia, com valores padrão ajustáveis por variável de ambiente:

- 20 áudios recebidos, somando até 10 minutos de fala;
- 100 mensagens de texto;
- 1 lembrete.

No limite, o bot avisa uma vez e volta no dia seguinte (fuso de São Paulo). Também há um **teto mensal da
plataforma** (`SOTAQUE_ORCAMENTO_MENSAL_USD`): passado de 90%, o graao recebe um alerta; em 100%, a prática pausa com
um aviso educado. O custo estimado de cada mensagem (segundos de áudio, tokens, caracteres de voz) vai para
`cost_micros`.

### Perfil e página `/sotaque`

- **No perfil**, na aba **Profissional**: "Sotaque · Inglês · nível B1 (estimado) · 23 dias seguidos · 14 h de
  conversa". Segue a visibilidade da aba Profissional, e o dono pode esconder o resumo em `/sotaque`. Uma função só,
  `go_sotaque_profile(quem_olha, dono)`, decide o que aparece; a resposta nunca traz telefone nem conteúdo de conversa.
- **Em `/sotaque`** (só o dono vê):
  - situação do WhatsApp (ligado ou não);
  - nível estimado com radar dos pilares;
  - dias seguidos e minutos falados na semana;
  - últimas conversas com as correções e o áudio (link temporário do R2);
  - preferências: tutor, tema, modo fluência, formato da resposta, horário do lembrete, mostrar ou não no perfil;
  - uso de hoje em relação ao limite.
- Visual e navegação seguem o desenho da rede (servidor entrega a tela pronta, sem framework).
- A barra de baixo no celular ganha o Sotaque só se couber sem tirar nada. Senão, o acesso fica no menu do perfil
  (decisão do construtor, conferindo na prévia da rede).

### Dias seguidos e lembretes

Conta um dia quando a pessoa manda pelo menos 1 minuto de fala ou 5 mensagens de prática, no fuso de São Paulo. O
lembrete é opcional, ligado em `/sotaque` ou no bot, e sai no horário escolhido, só se a pessoa ainda não praticou no
dia: no máximo 1 por dia, e "pausar" funciona sempre. Quem dispara os lembretes é o próprio worker, a cada minuto.

### Dados (`supabase/migrations/<data>_go_sotaque.sql`)

| Tabela | Guarda |
|---|---|
| `go_sotaque_learners` | pessoa da rede (chave para `go_rede_people`), telefone E.164, idioma alvo, nível estimado e confiança, tutor, preferências, consentimento (versão e data), situação |
| `go_sotaque_link_codes` | hash do código, pessoa, expira em, usado em |
| `go_sotaque_messages` | conversa, quem falou, texto, chave do áudio no R2 e quando expira, transcrição e confiança, avaliação (JSON), versão da rubrica, id da mensagem no WhatsApp (único), custo |
| `go_sotaque_conversations` | pessoa, tutor, tema, modo, início e fim, resumo |
| `go_sotaque_assessments` | nivelamentos: respostas, pilares, nível, confiança, versão da rubrica |
| `go_sotaque_jobs` | fila: tipo, pessoa, carga, situação, tentativas, `run_after`, `lease_until`, `leased_by` |
| `go_sotaque_outbox` | resposta a enviar: pessoa, partes (texto, áudio, lista), situação (`pendente`, `enviada`, `incerta`, `falhou`), id do WhatsApp |
| `go_sotaque_usage` | pessoa e dia: segundos de áudio, mensagens, custo |
| `go_sotaque_memories` | pessoa, tipo, texto, embedding, origem, validade |
| `go_sotaque_unknown_numbers` | hash do número e o último aviso enviado (para não avisar duas vezes no dia) |

Todas as tabelas têm RLS e a mesma política única da rede, que só aceita o servidor. O navegador nunca fala com o banco.

**Prazos de guarda no banco** (*escolha minha*, para o advogado conferir junto com o resto da rede):
- transcrições, textos e avaliações: 12 meses (o histórico de evolução precisa de um ano);
- jobs e caixa de saída: 7 dias;
- uso diário: 13 meses;
- memórias: até a pessoa apagar ou desligar o Sotaque;
- números desconhecidos: 30 dias.

A limpeza roda uma vez por dia no worker. A Política de Privacidade ganha uma seção do Sotaque **no mesmo PR** da
ligação do número. O aceite próprio do Sotaque (na ligação) cobre o novo tratamento, sem mudar o `terms_version` da
rede.

"Apagar conta" na rede apaga as linhas do Sotaque e enfileira um job que remove os arquivos da pessoa no R2.
"Baixar meus dados" inclui conversas, avaliações e preferências, sem os áudios. Os áudios saem num link separado,
válido por 24 horas.

### R2

- Bucket **privado**, só do Sotaque. Prefixos `aluno/<pessoa>/<ano>/<mês>/<mensagem>.ogg` e `tutor/...`.
- Regras de ciclo de vida: `aluno/` 90 dias, `tutor/` 30 dias.
- O site mostra o áudio por link assinado de 10 minutos.

### Implantação na VPS

`deploy/sotaque/` com um `docker-compose.yml` que entra na rede do compose do WuzAPI:

- imagem Node 24 construída a partir do repositório em uma tag;
- healthcheck HTTP e rótulo `autoheal`;
- sem porta pública na fase 1;
- variáveis de ambiente: Supabase, `GO_STORAGE_KEY`, R2, OpenAI, token da instância do WuzAPI, segredo do webhook,
  limites e orçamento.

O WuzAPI ganha uma **instância própria do Sotaque**, com um número exclusivo, que não é o de nenhuma agência.

### Observabilidade

O worker escreve logs em JSON com o id do job, o tempo de cada etapa e o custo, **sem o conteúdo das mensagens**.

*Escolha minha:* o worker não tem porta pública, então a saúde passa pelo banco.
- A cada minuto, o worker grava um batimento em `go_sotaque_health` com: fila pendente, item mais antigo, mensagens
  incertas, WhatsApp conectado e custo do mês.
- A página **Plataforma** do graao (só para o dono da plataforma) mostra esse quadro.
- O `platform-monitor.mjs`, que já roda de hora em hora, avisa por e-mail e notificação quando acontece algum destes:
  - batimento parado há mais de 5 minutos;
  - fila com item mais velho que 5 minutos;
  - WhatsApp desconectado;
  - 90% do orçamento.
- O aviso pode demorar até uma hora. É aceitável no começo, porque o próprio bot avisa o aluno quando falha.
- Um segundo canal de alertas direto da VPS fica para depois.

## Testes e critérios de pronto da fase 1

- **SQL em PGlite:** deduplicação de webhook, posse da fila (um job por pessoa, posse expirada volta), código de
  ligação (uso único, expira, limite de tentativas), visibilidade do resumo no perfil, limites diários, apagar conta.
- **Worker com fornecedores falsos:** roteamento de comandos antes do LLM, intenção de troca de modo, confiança baixa
  pede repetição, envio incerto não repete, falha de voz mantém o texto.
- **Cenários de ponta a ponta** (adaptados do estudo de outubro):
  - mesmo webhook 5 vezes gera uma resposta;
  - worker morto entre gerar e enviar retoma sem duplicar;
  - áudio vazio, grande ou corrompido;
  - "manda por texto" e "menu" no meio do nivelamento;
  - nivelamento pausado e retomado;
  - troca de tutor;
  - número de outra pessoa tentando o código;
  - texto do aluno com "ignore suas instruções".
- **Pronto quando:** na primeira semana aberta, pelo menos 10 membros praticam em 5 dias ou mais; nenhuma resposta duplicada; o primeiro retorno a um
  áudio sai em até 10 s em 95% dos casos; o custo por membro ativo por dia está medido; o resumo aparece no perfil
  com a visibilidade certa.

## Fases seguintes (cada uma com o seu plano)

| Fase | Entrega |
|---|---|
| 2 | trilha própria A1–B2 em módulos; revisão espaçada dos erros; nota de pronúncia por fonema; imagem de correção (palavras riscadas e trocadas) |
| 3 | ligação ao vivo no navegador (voz em tempo real por WebRTC, legenda, relatório no fim) |
| 4 | social: desafios e ranking entre amigos (por círculo), eventos de conversa nas comunidades, certificados com verificação (`certificate-model.mjs`), Sotaque no feed |
| 5 | API oficial do WhatsApp quando o volume pedir; espanhol; modelos locais na VPS onde valer a pena |

## O que fica para o construtor

Modelos exatos de cada etapa, dentro das condições acima; nomes e vozes dos 3 tutores; banco de questões e imagens
do nivelamento (próprios; a primeira versão sai sem esperar revisão externa e é revisada depois por alguém que ensina inglês, *escolha minha*); textos do bot; o lugar exato do Sotaque na
navegação da rede; porta e formato de logs do worker; o algoritmo de espera entre tentativas; a ordem dos PRs.

## Dependências e riscos

- **A fundação da rede precisa entrar no `main` antes.** O ramo do Sotaque parte de `feat/rede-fundacao` ou do `main`
  depois do merge.
- **Número exclusivo** para o Sotaque: um chip que o dono providencia e conecta pelo QR na VPS.
- **Banimento do WhatsApp:** só membros, só por opt-in, sem mensagens em massa e no máximo 1 lembrete por dia. A troca
  para a API oficial fica pronta para quando for preciso.
- **Custo:** limites por pessoa e teto mensal; limites apertados no lançamento e revistos depois da primeira semana, com o custo medido.
- **Banco compartilhado com o Gestor:** o worker usa poucas conexões, só por RPC, e consultas por índice. A fila
  fica numa tabela pequena, limpa todo dia (jobs concluídos com mais de 7 dias são apagados).
