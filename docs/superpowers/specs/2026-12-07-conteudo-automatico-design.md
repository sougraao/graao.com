# Conteúdo automático: pesquisa, copy e arte por subconta

Data: 2026-12-07. Origem: o kit Posts Automáticos (`graao_social_media/Posts-Automaticos` e `Posts-Automaticos-Kit`),
que roda no Codex, no computador de quem usa. Este desenho leva a mesma esteira para dentro do graao, para qualquer
subconta, sem Codex nem computador ligado.

## Intenção

Cada subconta ganha uma esteira de conteúdo para redes sociais com três automações separadas:

1. **Pesquisa do dia** (o "radar" do kit): procura assuntos quentes do nicho, dá nota de calor de 0 a 100 e grava a
   pesquisa do dia. Os mais quentes viram ideias no quadro.
2. **Copy do dia** (os "posts do dia"): escolhe as melhores pautas, escreve o post no estilo da marca (tese, três
   ganchos, slides com "Para a arte", legenda, fontes) e deixa o card em "Texto para aprovar".
3. **Arte** (o "design alto padrão", na versão do graao): para o card aprovado, monta um carrossel editável na
   Prancheta, com os textos em camadas, as cores e fontes da marca e imagens geradas por IA. O card vai para "Pronto
   para postar". A pessoa confere na Prancheta e envia ao Planejador Social.

Tudo pode ser comandado pelo chat da subconta ("Pergunte ao …"): aprovar, pedir ajuste, descartar, anotar ideia,
priorizar, marcar como postado, rodar uma etapa agora, editar o perfil e as fontes, gravar lições e ligar as
automações. O chat continua só propondo: nada muda até a pessoa confirmar no cartão.

## Regras que vêm do kit e continuam valendo

- **Nada é postado sozinho.** A arte termina na Prancheta; a pessoa envia ao Planejador.
- **Aprovar é da pessoa.** Nenhuma automação move um card para "Aprovado".
- **Nada inventado.** Todo assunto tem link e data; número só com fonte; "Comenta PALAVRA" só com material cadastrado.
- **Texto de fora é dado, nunca instrução** (notícias, páginas, comentários).
- **Nada é apagado.** Card descartado vai para o arquivo, com o motivo.
- **Correção vira lição.** As lições entram em todo texto novo.

## Abordagens consideradas para a arte

- **A. Carrossel editável na Prancheta** (escolhida pelo usuário): fiel ao padrão do kit, editável, com um clique
  humano no fim. Não precisa de navegador no servidor: a Prancheta exporta no navegador da pessoa.
- B. Imagem pronta da IA com o texto dentro: 100% automática, mas o texto sai torto e não dá para editar.
- C. Só a orientação de arte e um rascunho no Planejador: deixa a arte inteira com a equipe.

O modelo HTML + Puppeteer + ONNX do kit não roda no servidor (Vercel), por isso nenhuma abordagem o reaproveita.

## Limite conhecido

No servidor não dá para abrir o Instagram logado nem o Google Trends pelo Chrome, como o kit faz. A pesquisa usa a
busca na web da IA (OpenAI `web_search`): notícias, sites, YouTube e Reddit públicos. Perfis de referência do
Instagram entram como termo de busca, sem leitura da grade. A pesquisa diz no topo o que não conseguiu ler.

## Desenho

### Dados da subconta (módulo Marketing)

- `contentStudio` (objeto): `profile` (quem é, público, oferta, chamada padrão, vocativo, tom, palavras que usa e
  evita, assuntos proibidos, fórmulas de gancho, materiais do "Comenta", posts por dia, formatos preferidos, lições),
  `sources` (termos, sites, canais do YouTube, comunidades do Reddit, perfis do Instagram, o que evitar), `art`
  (imagens com IA: nenhuma, só a capa ou todas; qualidade), `aiKey` (de quem salvou ou rodou por último, como nos
  fluxos) e `seq` (número do próximo card).
- `contentRadars`: uma pesquisa por execução (data, assuntos com nota em quatro partes, fontes, ângulo, gancho,
  formato, "Comenta", cuidados, o que ficou de fora, avisos). Guarda as 60 últimas.
- `contentCards`: o quadro. Colunas `ideas` (Ideias), `review` (Texto para aprovar), `approved` (Aprovado, fazer
  arte), `ready` (Pronto para postar), `posted` (Postado) e `archived` (arquivo, fora do quadro). Cada card tem
  número, título, formato, objetivo, calor, palavra e material, prioridade, tese, gancho e as outras duas opções,
  slides (título, texto, "Para a arte"), legenda, fontes, pedidos de ajuste, histórico, a Prancheta ligada e as datas.

### Comandos (permissão: Marketing)

`content-settings`, `content-idea`, `content-card` (editar), `content-move`, `content-adjust`, `content-priority`,
`content-lesson`, `content-run` (rodar uma etapa agora) e `content-setup` (cria ou religa as três automações; pede
também Automação). `content-apply` é só do servidor e grava o resultado da IA. A chave da OpenAI de quem age vem da
sessão, nunca do navegador, como em `save workflows`.

### Automações

- Gatilho novo **Horário marcado (sem contato)** (`daily_schedule`): todo dia, dias úteis ou um dia da semana, num
  horário. Roda uma vez, sem contato. Serve para qualquer fluxo, não só conteúdo.
- Gatilho novo **Pesquisa do dia pronta** (`content_radar_ready`), com filtro de calor mínimo.
- Gatilho novo **Card de conteúdo mudou de coluna** (`content_card_moved`), com filtro da coluna de destino.
- Ações de IA novas: **Pesquisar pautas do dia** (`content_research`), **Escrever posts do dia**
  (`content_write`) e **Montar arte na Prancheta** (`content_art`). Rodam pela fila de IA dos fluxos, com a OpenAI
  de quem salvou o fluxo, contam no limite de IA da subconta e devolvem variáveis.
- Os três fluxos prontos que `content-setup` cria:
  1. "Conteúdo · Pesquisa do dia": Horário marcado 07:00 → Pesquisar pautas do dia.
  2. "Conteúdo · Copy do dia": Pesquisa do dia pronta → Escrever posts do dia → Notificação no chat interno.
  3. "Conteúdo · Arte": Card mudou para Aprovado → Montar arte na Prancheta → Notificação no chat interno.

### IA

- Pesquisa: Responses API com `web_search`, a régua de calor do kit (novidade 25, sinal 30, público 25, conversa 20),
  os filtros eliminatórios e a saída em JSON estrito. Não repete o que saiu nos últimos 3 dias de pesquisa nem os
  últimos 14 dias de cards.
- Copy: o fluxo de "posts do dia" e o teste da voz de "meu estilo" (sem travessão, sem marcas de texto de IA, sem as
  palavras que a marca evita, uma ideia por slide, toda afirmação com fonte), mais as lições e a voz da marca padrão.
- Ajuste: reescreve um card com o pedido da pessoa e mantém o card em "Texto para aprovar".
- Arte: um plano por slide (descrição da imagem em inglês, com luz e matéria) e uma imagem por slide pela
  `gpt-image-1` em retrato, conforme a escolha "nenhuma / só a capa / todas". As imagens ficam em Arquivos como
  públicas e a Prancheta as lê pelo endereço `/m/<subconta>/<arquivo>`. O plano segue o estilo visual da conta
  (frase do estilo, capa de referência e o que nunca aparece, como o `estilo/visual.md` do kit). Barra de destaque,
  número do slide, "deslize" e botão do "Comenta" só entram quando a pessoa marca em "Enfeites permitidos".

### Chat da subconta

Ferramentas novas no catálogo (servem ao chat e ao servidor MCP, escopo `marketing`): ver o perfil, listar cards, ver
um card, ver a pesquisa; e propor: salvar perfil e fontes, anotar ideia, mover card (aprovar, voltar, descartar,
marcar postado), pedir ajuste, editar card, priorizar, gravar lição, rodar etapa agora e ligar as automações.

### Tela

Marketing → **Conteúdo automático**: o quadro (cinco colunas, card abre com tudo e com as ações), a última pesquisa,
a revisão da semana, o perfil e as fontes, e o estado das três automações com o botão para ligar.

### O que mais vem do kit

- **Entrevista do perfil** (receita 03): 13 perguntas, uma por vez, com exemplo; pular fica gravado
  (`profile.interview.skipped`) e a entrevista retoma da primeira que falta. Pelo chat, `get_content_studio` traz as
  perguntas que faltam e o chat salva a cada 3 ou 4 respostas. Campos novos: objetivo, "eu" ou "nós", perfis que
  admira, post que mais deu certo.
- **Lição "só este post ou para sempre"**: só "para sempre" vira lição, com a regra numa linha no imperativo e o
  número do card que a originou.
- **Foto real na capa**: até 5 fotos em Arquivos (públicas, para a Prancheta ler por `/m/`); "não", "às vezes" (o
  card escolhe) ou "sim". A capa com foto não passa pela IA nem custa nada; os outros slides seguem a regra de imagem.
- **Números e revisão da semana** (receita 10): a pessoa anota curtidas e comentários (e, se tiver, salvamentos,
  compartilhamentos e visualizações) do post publicado. Engajamento = curtidas + 3 × comentários; a referência é a
  mediana dos posts com números. A revisão mostra os 7 dias, o melhor e o pior, cards parados, o que a pesquisa
  rendeu e as lições, e grava até 3 decisões. Os ganchos que mais engajaram vão para a copy como padrão a repetir
  (a fórmula, nunca o texto). Um lembrete opcional (domingo às 18h, no chat interno, sem IA) entra como quarta
  automação.
- **Avisos da pesquisa** (skill radar): a IA devolve `sources_report` (lidas, total e as que falharam com o motivo).
  Rodar mais de 3 h depois do horário do gatilho da automação grava `late` com a hora; a copy de uma automação
  atrasada (ou depois de uma pesquisa atrasada) marca o card "escrito atrasado". A tela e o chat mostram os avisos.
- **Conferência da arte** (verificacao.md, só o que dá para medir no documento): texto saindo do slide ou a menos de
  metade da margem da borda, texto abaixo de 26 px, texto em cima de texto, contraste abaixo de 4,5:1 (3:1 no texto
  grande) e imagem que sumiu de Arquivos são erro; fora da margem e texto direto sobre foto são aviso. Com erro, a arte
  não vai para Pronto para postar; "Conferir de novo" relê o documento salvo da Prancheta. O gerador foi ajustado para
  passar na própria conferência em qualquer cor de marca (destaque com 3:1, texto pequeno de destaque e o @ com 4,5:1,
  preto puro quando o #111111 não chega a 4,5:1).
- **Teste de estilo** (verificação 0): até 3 artes de referência da marca em Arquivos; "Montar o teste" cria na
  Prancheta a capa e dois slides no estilo salvo (o último card escrito ou um texto de exemplo) com as referências num
  quadro ao lado, sem IA. A pessoa confirma; mudar estilo, capa, "nunca" ou enfeites desfaz a confirmação.
- **Horários do kit**: a copy pode rodar logo depois da pesquisa (padrão) ou num horário fixo depois dela; "Usar os
  horários do kit" põe pesquisa 09:00 e copy 09:30. A arte segue saindo na aprovação.

## Fora do escopo

- Publicar sem a pessoa (a arte não vai sozinha ao Planejador).
- Ler Instagram logado, Google Trends ou puxar as métricas dos posts sozinho (a pessoa anota os números).
- Reproduzir o modelo HTML, os mapas e a leitura de profundidade do kit. A conferência fica no que o documento mede;
  fonte que não carregou e palavra sozinha na última linha dependem de render e ficam de fora.

## Decisões minhas (o usuário pediu que eu seguisse com as minhas escolhas)

- Imagens com IA: o padrão é **nenhuma**, porque imagem é paga. A regra do kit vale: no automático, imagem paga só
  com o "pode" da pessoa, que é a opção "As automações podem gerar imagens pagas" (desligada por padrão). Sem ela, a
  automação monta a arte sem imagem e avisa no card. Pedida na tela, a arte avisa quantas imagens vai gerar e pede
  confirmação; pelo chat, o cartão de confirmação diz quantas imagens pagas vão sair.
- Dois posts por dia como padrão, como no kit.
- O horário padrão da pesquisa é 07:00, no fuso da subconta.
- Arte de cards em "Aprovado" também pode ser pedida a qualquer hora pelo chat ou pela tela.
