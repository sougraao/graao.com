# Comunidade nostálgica e perfil único do membro — design

Data: 2026-12-08 · Status: aprovado

## Intenção

No graao, cada subconta (um infoprodutor) cria comunidades que os clientes acessam pelo portal
(`/portal/<workspace>`). Elas funcionam: canais, enquetes, eventos ao vivo, ranking com níveis, emblemas, planos
pagos, Academia, 12 temas de cor e blocos na lateral. O que falta é **personalidade**: todas as comunidades têm a
mesma cara de app genérico, e quem participa de comunidades de vários infoprodutores é tratado como uma pessoa
diferente em cada portal.

O dono do graao quer que a comunidade fique **memorável, nostálgica e acolhedora como era o Orkut**, mais
personalizável pelo dono, e que o **membro tenha um perfil único**, criado sozinho e reaproveitado em comunidades
de qualquer infoprodutor, podendo **transitar entre todas as suas comunidades**, parecido com o Skool.

Referência estudada: o clone Reorkut (`anishganapathi/Reorkut-Kiro`). A página de comunidade dele é rasa; o que
vale levar é a estética (caixas com faixa de título, três colunas, grade de fotos) e os rituais do Orkut (fórum
por tópicos, sorte do dia, ficha com dono e moderadores, comunidades relacionadas, recados, depoimentos, fãs).

## Objetivos

1. O dono escolhe entre o estilo **Moderno** (o de hoje) e o **Nostálgico** ("nostalgia repaginada"), com novos
   temas, estampa de fundo, fórum por tópicos, ficha, sorte do dia, comunidades relacionadas e depoimentos sobre
   a comunidade.
2. Toda pessoa que confirma o e-mail em qualquer portal ganha, sem fazer nada, uma **conta única** com perfil,
   reaproveitada em todos os portais da plataforma.
3. Um seletor **"Minhas comunidades"** leva a pessoa a qualquer comunidade de que participa, de qualquer
   infoprodutor, sem pedir login de novo.
4. Cada infoprodutor ganha, no seu espaço, **recados, depoimentos e fãs** entre os seus membros.
5. Nada do que existe hoje se perde, e comunidades já salvas continuam iguais até o dono mudar algo.

## Fora do escopo

- Vitrine para descobrir comunidades de outros infoprodutores (marketplace).
- Mensagens privadas e chat.
- Avisos que juntam vários infoprodutores num só lugar (cada portal avisa do que é seu).
- "Quem visitou meu perfil" e as notas confiável/legal/sexy.
- Gatilhos de automação para recados, depoimentos e fãs (podem vir depois).
- Perfil no aplicativo móvel da equipe.

## O que seria um fracasso mesmo funcionando

- Usar a marca Orkut: nome, logotipo, o rosa "orkut" como identidade. Levamos o estilo, nunca a marca.
- Um infoprodutor descobrir membros, comunidades ou conversas de outro infoprodutor.
- A marca graao aparecer num portal de marca branca por causa do perfil ou do seletor.
- Pedir e-mail de novo para trocar de comunidade.
- Deixar a página da comunidade mais lenta (por exemplo, carregando recados junto com o feed).
- Mudar o visual, as abas ou qualquer configuração de comunidades já salvas sem o dono pedir.
- Perder qualquer recurso atual (enquetes, eventos, planos, perguntas, primeiros passos, moderação, emblemas,
  níveis, canais restritos, Academia, modo claro/escuro do membro).

## Abordagens consideradas

**Visual.** (A) Fiel aos anos 2000: letra pequena, fundo azul-acinzentado, tabelas; máxima nostalgia, cara datada.
(B) Nostalgia repaginada: estrutura e rituais do Orkut com letra legível, cantos arredondados e as cores do tema do
dono. (C) Moderno com toques: o visual de hoje com sorte do dia e grade de membros; muda pouco.
**Escolhida pelo usuário: B**, vendo as prévias.

**Como o estilo é feito.** Telas separadas para o Nostálgico obrigariam a manter feed, eventos, Academia e ranking em
dobro. **Decisão (minha):** as mesmas telas de hoje, com uma marca de estilo na raiz da página (classe e atributo)
e peças novas (fórum, ficha, sorte do dia, relacionadas, estampas, grade de membros).

**Onde guardar.** (1) Tudo no documento da comunidade: simples, mas toda abertura de comunidade carregaria os
recados. (2) Documento próprio por subconta: leve, segue o padrão de documentos do graao. (3) Tabela no banco:
cresce sem limite, mas pede migração manual na produção. Depois que o usuário pediu o perfil reaproveitado entre
infoprodutores, a conta não cabe em nenhuma subconta. **Decisão (minha):**
- conta, perfil e índice de participação: **tabelas da plataforma** (abordagem 3);
- recados, depoimentos e fãs: **um documento por subconta**, `mural-<workspace>` (abordagem 2).

**Alcance da conta.** Toda a plataforma (como o Skool) ou só dentro de cada agência (marca fechada, mas duas contas
para quem está em duas agências). **Escolhido pelo usuário: toda a plataforma.**

**Quem vê o perfil.** Quem participa de pelo menos uma comunidade junto com a pessoa, ou todo o portal.
**Escolhido pelo usuário: comunidade em comum.**

## Entrega em 3 etapas (3 PRs)

| Etapa | O que entra | Depende de |
|---|---|---|
| 1. Comunidade nostálgica | estilo, temas, estampa, fórum, ficha, sorte do dia, relacionadas, depoimentos sobre a comunidade, contadores, grade de membros | nada novo no banco |
| 2. Conta única, perfil e seletor | tabelas, criação automática, perfil (ver e editar), "Minhas comunidades", passe entre portais, apagar perfil | migração manual na produção |
| 3. Recados, depoimentos e fãs | mural por subconta, aprovações, avisos, moderação pela equipe | etapa 2 para mostrar no perfil; o mural em si usa só o portal |

Cada PR leva o artigo da central de ajuda (regras do `CLAUDE.md`). Cada etapa sai de um branch novo a partir de
`origin/main`.

---

## Etapa 1 — Comunidade nostálgica

### Como fica a tela (estilo Nostálgico)

```
┌────────────────────────────────────────────────────────────────────────────────┐
│ ▌Café com Marketing   Fórum  Eventos  Membros  Academia          (etapa 2: ▾ ) │  faixa na cor principal
├──────────────┬────────────────────────────────────────────┬────────────────────┤
│ [foto CM]    │ Café com Marketing                          │ Membros (128) ver  │
│ Café com Mkt │ descrição…                                  │ [AP][RS][LM]       │
│ Pública ·128 │ [Convidar amigos] [Membro desde mar 2025]   │ [JC][BT][MF]       │
│              │ Categoria · Criada por · Moderação · Criada │ Ana Rafa Luiza…    │
│ ▸ Fórum   63 ├────────────────────────────────────────────┼────────────────────┤
│   Enquetes 4 │ ✦ Sua sorte de hoje: "Quem planta…"         │ Comunidades        │
│   Eventos  2 ├────────────────────────────────────────────┤ relacionadas       │
│   Membros128 │ Fórum                       Novo tópico +   │ [TP] Tráfego Pago  │
│   Academia   │ Apresente-se aqui! (novo) 214 · hoje · Bia  │ [EV] Escrita que…  │
│   Depoim.  9 │ Qual ferramenta de e-mail… 37 · ontem · João│                    │
└──────────────┴────────────────────────────────────────────┴────────────────────┘
```

Caixas com cantos de 14 px, faixa de título em cor suave do tema, letra do app (legível, ~13 px), contadores ao lado
de cada seção, fundo com a estampa escolhida. No celular (375 px) segue a regra de hoje: a lateral vira faixa
rolável, os blocos da direita descem para depois do conteúdo, sem rolagem horizontal.

### Configuração nova do grupo

Entra em `communityConfig` (`community-config.mjs`) com o mesmo padrão de `pick` sobre o que já existe, para não
apagar campos antigos. Valores ausentes leem como o comportamento de hoje.

| Campo | Valores | Padrão (salvo antes e novo) |
|---|---|---|
| `style` | `modern` \| `nostalgic` | `modern` |
| `discussionLayout` | `feed` \| `forum` | ausente: `forum` no Nostálgico, `feed` no Moderno |
| `pattern` | `none`, `dots` (Bolinhas), `checks` (Xadrez), `stripes` (Listras), `diamonds` (Losangos), `stars` (Estrelinhas) | `none` |
| `category` | uma da lista fixa abaixo ou `''` | `''` (não aparece) |
| `luck` | `{ enabled, phrases[] }`, até 60 frases de até 140 caracteres | `{ enabled: false, phrases: [] }` |
| `related` | até 6 ids de comunidades ativas da mesma subconta, sem a própria | `[]` |

Lista de categorias: Negócios, Marketing e vendas, Tecnologia, Finanças, Educação, Saúde e bem-estar, Esportes,
Arte e design, Música, Culinária, Moda e beleza, Espiritualidade, Maternidade e família, Hobbies, Outra.

Ao trocar para Nostálgico no editor, o formulário já liga "Sorte do dia" e escolhe "Fórum" como sugestão; o dono
pode desligar antes de salvar. Nada muda sozinho em comunidades salvas.

### Temas e token novo

- Token novo **`accent` ("Realce")**: contadores, selo "novo", ícone da sorte do dia. Temas salvos antes não têm o
  token: o valor cai para o `primary` do próprio tema (não para o Padrão). Vale para `themeStyle`, `cleanTheme` e
  `themeMode` (no modo derivado, o realce também passa pela regra de legibilidade).
- Três temas prontos novos, pensados para o Nostálgico mas disponíveis nos dois estilos:
  **Céu** (azul `#3b6fc4`, realce rosa `#e0408a`, fundo `#eef3fb`), **Lavanda** (roxo, realce laranja) e
  **Menta** (verde-água, realce coral). Todo principal e realce leem com o seu texto em 4,5:1 (teste).
- A estampa é desenhada só com CSS (gradientes), nas cores `border`/`tertiary` do tema, em baixo contraste, nunca
  atrás do texto das caixas (as caixas têm fundo `surface`).

### Peças novas na tela do portal

Arquivos: `ui/portal-community.js`, `ui/portal-community-feed.js`, `ui/portal-community.css` e um arquivo novo
para as peças do estilo (por exemplo `ui/portal-community-nostalgic.js`; arquivo novo em `ui/` entra na lista de
estáticos do `server.mjs`, senão dá 404).

- **Raiz:** `data-style="nostalgic"` e `data-pattern=...` na `div.cp-cm`; o CSS do estilo fica sob esse seletor.
- **Faixa do topo:** nome da comunidade e as abas visíveis; na etapa 2 ganha o seletor e "Meu perfil".
- **Cabeçalho com ficha:** nome, descrição, ações (entrar, convidar = copiar o link da comunidade, "membro desde")
  e a ficha: Categoria, Criada por (nome da subconta, `state.profile.name`), Moderação (nomes dos moderadores),
  Criada em (`group.created`; sem a data, o item some), Tipo e Acesso. Na aba Sobre a ficha aparece completa nos
  dois estilos.
- **Fórum** (quando `discussionLayout` é `forum`, nos dois estilos): lista de tópicos = publicações, com título,
  número de respostas (= comentários), hora e autor da última resposta, selo "novo" para tópicos com atividade nas
  últimas 24 h; fixadas no topo; ordem pela última atividade. O filtro de canal continua. Abrir um tópico mostra a
  publicação e as respostas em ordem, com o campo de responder no fim; voltar retorna à lista. Título automático
  (`titleAuto`) aparece normalmente na lista. "Novo tópico" abre o mesmo campo de publicar de hoje. Enquetes,
  curtidas, denúncia, excluir e moderação seguem iguais. Os dados vêm do que o servidor já envia (`view.posts`).
- **Sorte do dia:** cartão acima do fórum/feed, só para membros. Frase escolhida por hash de
  (`groupId`, id do membro, dia no fuso da subconta) sobre a lista do dono; lista vazia usa 30 frases prontas em
  português guardadas em `ui/community-data.js`.
- **Contadores na navegação** (só Nostálgico): Fórum/Discussão (publicações), Eventos (próximos), Membros
  (ativos), Depoimentos (aprovados).
- **Membros em grade** (só Nostálgico): fotos em quadrado arredondado com o primeiro nome, no bloco da direita e
  na aba Membros. A lista detalhada de hoje continua no Moderno.
- **Comunidades relacionadas:** bloco novo da direita (`widgetKeys` ganha `related` e `testimonials`, no fim e
  visíveis); mostra só as ativas; abrir leva à comunidade no mesmo portal (com a pré-visualização de visitante
  quando a pessoa não é membro).

### Depoimentos sobre a comunidade

- Dados no documento da comunidade: `data.testimonials = [{ id, authorId, body (até 600), created, status:
  'pending'|'approved'|'rejected', reviewedAt }]`, no máximo um por membro; editar volta para `pending`.
- Escreve quem tem acesso à comunidade (`hasAccess`). Aviso no campo: "Seu depoimento pode aparecer para quem
  ainda não entrou, com o seu primeiro nome."
- Aprovam: equipe e moderadores, numa seção nova "Depoimentos" na aba Moderação do admin.
- Aparecem: aba nova **Depoimentos** (`communityTabKeys` ganha `['testimonials', 'Depoimentos']` antes de
  `about`; em comunidades salvas antes ela entra **oculta**, como foi com a Academia; em novas, visível), bloco da
  direita e página do visitante (até 3, só texto e primeiro nome, sem foto).
- Contam para o ranking? Não (mantém os pontos de hoje).

### Editor do dono (`ui/community-admin.js`, `ui/communities.js`)

- **Aparência:** escolha de **Estilo** (dois cartões com miniatura), temas novos, **Estampa de fundo** (amostras),
  e a prévia em miniatura reflete o estilo e a estampa.
- **Layout:** "Discussão como" Feed ou Fórum; blocos novos na lista.
- Seção nova **Personalidade:** Categoria, Sorte do dia (ligar + frases, uma por linha, com contador),
  Comunidades relacionadas (escolher até 6).
- **Moderação:** seção "Depoimentos" com aprovar e recusar.
- Textos novos do admin entram no catálogo `ui/locales/es.js` (o espanhol traduz a frase em português).

---

## Etapa 2 — Conta única, perfil e seletor

### Dados da plataforma (tabelas)

Migração nova em `supabase/migrations/` e acesso em `supabase/provision-storage.sql`, no mesmo padrão do índice
da Produção; o armazenamento local (SQLite em `storage.mjs`) cria as mesmas tabelas. Métodos novos nas duas
lojas (`createSqliteStore`, `createSupabaseStore`).

- `go_member_profiles`: `id` (uuid), `email` (único, minúsculo), `name`, `photo` (URL https), `headline` (frase,
  até 120), `city` (até 60), `occupation` (até 60), `interests` (até 5, de até 30 cada), `link` (https, até 300),
  `wall_open` (bool, padrão verdadeiro), `created_at`, `updated_at`.
- `go_member_communities`: `profile_id`, `workspace_id`, `community_id`, `member_id` (o id do membro no portal
  daquela subconta), `status` (`active` | `requested` | `pending`), `community_name`, `workspace_name`,
  `joined_at`, `updated_at`; chave (`profile_id`, `workspace_id`, `community_id`); índice por
  (`workspace_id`, `community_id`).

A visão da comunidade enviada ao portal ganha `profiles: true|false`, para a tela saber se mostra perfil, links de
perfil e seletor.

**Sem a migração aplicada**, tudo da etapa 1 e o resto do portal funcionam; perfil, "Meu perfil" e o seletor
somem (a loja responde "indisponível" e a tela esconde). Teste cobre isso. A produção recebe a migração à mão
(o conector não acessa o projeto de produção) e depois roda de novo o `provision-storage.sql`.

### Quando a conta nasce e como liga ao portal

- Ao confirmar o e-mail num portal (`exchange` em `client-portal.mjs`, nunca em sessão de equipe `staff`):
  busca a conta pelo e-mail; sem conta, cria com o nome e a foto do membro daquele portal. Grava
  `member.profileId` no registro do portal.
- Membro que já está com sessão aberta e ainda não tem `profileId`: a primeira leitura de comunidade faz a mesma
  ligação. Assim "ao entrar numa comunidade ele já tem o perfil", sem migração em massa.
- O índice de participação é sincronizado por (conta, subconta) no login, ao entrar, sair, ser aprovado,
  banido, pagar ou vencer o plano, e ao abrir a comunidade (corrige nomes trocados).
- **Nome e foto exibidos** nas comunidades vêm da conta. Para a página da comunidade não consultar a tabela a cada
  membro, o registro do portal guarda uma cópia `display: { name, photo }`, que `nameBook` usa antes de
  `name`/`photo`. Ao salvar o perfil, a cópia é atualizada em cada subconta do índice. O nome do cadastro do portal
  (usado pela equipe e pelo CRM) não muda.
- A ligação é pelo id (`member.profileId`), não pelo e-mail: se a equipe trocar o e-mail do cadastro no portal,
  o membro continua na mesma conta. O e-mail só é usado para achar a conta no primeiro login.

### O perfil

- Endereço dentro do portal da subconta X: `#perfil=<id do membro no portal X>` (nunca o id global nem o
  e-mail na URL).
- **Quem vê:** quem tem comunidade ativa em comum com a pessoa **em X**, e a equipe de X. Os outros recebem
  "Perfil indisponível".
- **O que mostra:** foto, nome, frase, cidade, o que faz, interesses, link, "membro desde" (primeira entrada em
  X), as comunidades de X de que a pessoa participa (com selo "em comum") e, na etapa 3, recados, depoimentos e
  fãs. Comunidades de outros infoprodutores nunca aparecem para terceiros.
- Nomes e fotos de membros viram links para o perfil em toda a comunidade (feed, fórum, membros, ranking,
  comentários), quando a etapa 2 está ativa.
- **Meu perfil:** editar os campos; enviar foto (imagem até 2 MB, recortada quadrada no navegador e enviada ao R2
  público; sem R2 configurado, a troca de foto some e fica a foto do portal); ver a lista completa das próprias
  comunidades; fechar o mural de recados; **Apagar meu perfil**.
- **Apagar meu perfil:** confirmação em diálogo; apaga a linha da conta e as do índice, limpa as cópias `display`
  nas subcontas; cada portal volta a mostrar o nome do cadastro. Publicações, comentários e recados já escritos
  continuam em cada comunidade, como hoje acontece com as publicações. Um login novo cria uma conta nova.

### "Minhas comunidades" e o passe entre portais

- Seletor no topo da lateral da comunidade (nos dois estilos) e no topo da página inicial do portal: primeiro as
  comunidades da subconta atual, depois as outras, agrupadas pelo nome do infoprodutor (`workspace_name`).
  Cada item mostra um ladrilho com a inicial e a cor estável do nome (sem capa, para não carregar imagens de
  outras subcontas). Pedidos pendentes aparecem com "aguardando aprovação". Só a própria pessoa vê esta lista.
- **Mesma subconta:** navegação na hora, sem passe.
- **Outra subconta:** sempre com passe, mesmo quando as duas estão no mesmo domínio (a sessão do portal vale
  só para a sua subconta: o cookie fica em `/api/client-portal/<workspace>/`). `POST` numa operação nova do portal de origem (por exemplo `switch`) com a subconta e a
  comunidade de destino. O servidor confere: sessão válida na origem, `profileId`, linha do índice com status
  `active` ou `requested`, portal de destino habilitado e membro de destino não revogado. Então cria no
  `portal-<destino>` um link de entrada de uso único que vence em 2 minutos (mesmo mecanismo de `links`/`exchange`
  e o mesmo limite de links por membro) e responde com
  `<origem do destino>/portal/<destino>#access=<token>&comunidade=<id>`. A origem do destino vem de
  `clientOrigin` (domínio da agência dele ou o público da plataforma). O navegador vai para lá e já entra.
- A entrada pelo passe é um login normal no destino (dispara "Login no portal do cliente").
- Limite de 20 passes por hora por conta, contado em horários guardados no registro do membro no portal de
  origem (o servidor roda em funções sem memória entre chamadas, então nada de contador em memória).
- Linha do índice que aponta para comunidade apagada, portal desabilitado ou membro revogado aparece apagada
  ("indisponível") e é removida na próxima sincronização.

---

## Etapa 3 — Recados, depoimentos e fãs

### Dados (por subconta)

Documento novo `mural-<workspace>` (entrar no `isDocument` de `storage.mjs` e em `SATELLITE_KINDS` de
`account-purge.mjs`, para sair junto quando a subconta é apagada). Chaves pelo id do membro no portal, para o mural
funcionar mesmo sem a conta da etapa 2:

```
{ walls: { <memberId>: {
    scraps: [{ id, authorId, body, created, held?, reports[] }],            // até 500, os mais recentes
    testimonials: [{ id, authorId, body, created, status: 'pending'|'approved' }],
    fans: { <memberId>: <iso> },
    seenAt: <iso> } } }
```

### Regras

- **Quem escreve recado, depoimento ou vira fã:** quem tem comunidade ativa em comum com o dono do mural na
  subconta, e a equipe. Nunca em si mesmo.
- **Recado:** até 1000 caracteres; mural fechado (`wall_open` falso, ou `walls[id].closed` sem a etapa 2) não
  recebe. "Responder" abre o perfil de quem escreveu com o campo de recado focado. Apagam: dono do mural, autor e
  equipe.
- **Depoimento:** até 1000 caracteres; um por autor por mural; nasce `pending` e só aparece depois que o dono do
  mural aceita; o dono pode recusar ou remover depois.
- **Fã:** liga e desliga; o perfil mostra o total e até 6 fãs ("ver todos" abre a lista).
- **Moderação:** recados e depoimentos passam pelo anti-spam e pelas palavras-chave de todas as comunidades da
  subconta (união das listas); o que for retido só aparece para o autor e para a equipe. Denúncias e retidos vão
  para um painel novo **Perfis** na tela de Comunidades do admin da subconta. Moderadores de comunidade não mexem
  em perfis.
- **Avisos:** contador de não lidos (recados e depoimentos novos desde `seenAt`) em "Recados" no topo e em "Meu
  perfil"; notificação no celular pelas inscrições de push que o contato já tem naquela subconta, quando houver.

---

## Privacidade e LGPD

- A conta é da pessoa: ela vê, edita e apaga. Cada infoprodutor continua dono do cadastro do seu cliente.
- Um infoprodutor nunca recebe dados de outro: o perfil visto em X mostra só comunidades e mural de X; o seletor só
  aparece para a própria pessoa; o passe é gerado no servidor e não carrega dados de uma subconta para outra além
  do login.
- Nada de e-mail, id global ou nome de outra subconta em URL.
- A página pública de visitante mostra só texto e primeiro nome nos depoimentos.

## Restrições

- Front-end em JS puro com módulos ES e templates de string; sem framework nem build. A fonte é `ui/`; conferir
  como `public/` é atualizado antes de entregar e nunca copiar `public/` por cima de `ui/`.
- Arquivo novo em `ui/` precisa entrar na lista de estáticos do `server.mjs`.
- Configuração nova com o padrão de merge (`pick`) de `communityConfig`; temas salvos antes continuam válidos.
- Paleta oficial do graao segue sendo o tema Padrão; os temas novos são opções do dono da comunidade.
- Testes com `node --test` em `test/`.
- Cada etapa num branch novo a partir de `origin/main` (o checkout atual tem trabalho de outro assunto). Em
  worktree, cuidado com a junção do `node_modules` ao remover.
- Documentação no mesmo PR: artigo em `docs-site/src/content/docs/<grupo>/<artigo>.mdx` pelo `_modelo.mdx`,
  linha em `novidades.mdx`, prints da Agência Demo local no R2 (`npm run docs:midia`), `npm run docs:secoes` e
  `docs-site/cobertura.json`.
- Etapa 2: migração aplicada à mão na produção e `provision-storage.sql` rodado de novo; o app funciona antes disso.

## Testes e verificação

- Etapa 1: validação dos campos novos (valores fora da lista, 61 frases, frase longa, relacionada de outra subconta
  ou ela mesma, mais de 6); comunidade salva antes lê como hoje (`style` moderno, aba Depoimentos oculta);
  fallback do token `accent`; contraste dos temas novos; frase do dia estável no mesmo dia e diferente entre
  membros; depoimento (um por membro, edição volta a pendente, só aprovado aparece, visitante vê só primeiro nome);
  renderização do fórum (ordem pela última atividade, fixadas no topo, selo "novo").
- Etapa 2: conta criada no login e reaproveitada em outra subconta com o mesmo e-mail; sessão de equipe não cria
  conta; perfil negado sem comunidade em comum e para quem só está em outra subconta; perfil visto em X não lista
  comunidades de Y; passe (status aceito, portal desabilitado, membro revogado, vencimento, uso único, limite por
  hora); apagar perfil limpa índice e cópias; sem tabela, perfil e seletor somem sem erro.
- Etapa 3: permissões de recado, depoimento e fã; mural fechado; limite de 500; retenção por palavra-chave;
  contador de não lidos; mural apagado junto com a subconta.
- Navegador: desktop e 375 px, claro e escuro, os dois estilos, cada tema novo; troca entre duas subcontas da
  Agência Demo local com o passe.

## Decisões tomadas por mim (o usuário pode corrigir)

- Estilo e dados: mesmas telas com marca de estilo; conta e índice em tabelas; mural em documento por subconta.
- Comunidades novas e salvas começam no estilo Moderno; o editor sugere Fórum e Sorte do dia ao escolher Nostálgico.
- Fórum e feed são escolha separada do estilo.
- Token novo "Realce" e três temas novos (Céu, Lavanda, Menta).
- Estampas só em CSS, seis opções.
- Lista fixa de 15 categorias.
- Aba Depoimentos entra oculta nas comunidades salvas antes.
- Depoimentos sobre a comunidade não dão pontos.
- Perfil aberto pelo id local do membro; visibilidade conferida na subconta em que se está.
- Recados, depoimentos e fãs separados por infoprodutor; perfil (nome, foto, frase etc.) único.
- Nome e foto da conta substituem os do portal nas comunidades, por cópia gravada em cada subconta.
- Seletor sem capa (ladrilho com inicial); passe de 2 minutos; 20 passes por hora.
- Apagar o perfil não apaga o que a pessoa escreveu nas comunidades.
- Moderadores de comunidade não moderam perfis; a equipe da subconta modera.

## Deixado para quem for construir

- Espaçamentos, ícones, animações e o desenho exato das estampas, dentro da linguagem das prévias aprovadas.
- As 30 frases prontas da sorte do dia (curtas, positivas, sem promessas de dinheiro).
- Nomes das operações novas do portal e dos métodos novos das lojas.
- Como recortar e enviar a foto ao R2 (reaproveitando o que a Mídia Drive já faz).
- Onde exatamente ligar a sincronização do índice nas ações da comunidade.
