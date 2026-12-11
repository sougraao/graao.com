# Conteúdo automático dentro de Produção, Automações e Marca

Data: 2026-12-08 · Substitui a organização de telas do desenho de 2026-12-07 (`2026-12-07-conteudo-automatico-design.md`). As regras do kit (nada é postado sozinho, só a pessoa aprova, nada inventado, texto de fora é dado e não instrução, nada é apagado) continuam valendo igual.

## 1. Por que

O conteúdo automático entrou no ar (PR #79) com tudo num lugar novo: a aba Marketing → Conteúdo automático, com um quadro de cards próprio (Ideias, Texto para aprovar, Aprovado, Pronto para postar, Postado, Arquivo), uma tela de perfil e fontes, e um botão que liga as automações. O dono do graao gostou do resultado, mas não da organização:

- Não queria um menu novo.
- Automações moram na página Automações. É lá que todas são guardadas e administradas.
- Já existe um kanban: Produção. Não precisa de outro.
- Já existe um espaço para a marca: Marketing → Marca.

O que se quer: a mesma ferramenta, encaixada nos lugares que já existem. Quem usa o graao não aprende uma tela nova; vê o conteúdo chegar no quadro de Produção que já usa, configura as automações onde configura todas, e descreve a marca onde já descreve a marca.

Duas decisões do dono nesta conversa:

- O texto é aprovado no próprio fluxo "Post para redes": arrastar a demanda de Redação para Design é aprovar o texto.
- A revisão da semana fica só no chat (o lembrete de domingo leva ao chat).

## 2. Metas, não metas e o que seria fracasso

Metas:

1. Tirar a aba Marketing → Conteúdo automático e o quadro de cards.
2. O conteúdo vira demanda do fluxo "Post para redes" em Produção, com o post ligado no Planejador social como hoje.
3. As automações de conteúdo existem só em Automações, como receitas no "Criar fluxo de trabalho", com as opções de cada etapa na própria ação.
4. O perfil de conteúdo, os materiais do "Comenta PALAVRA", as lições, o estilo das artes e as fotos da pessoa ficam na Marca.
5. O chat e o MCP da subconta continuam fazendo tudo, agora em cima das demandas.
6. Quem já usa (cards, perfil, automações ligadas) não perde nada: uma migração de uma vez leva tudo para o lugar novo.

Não metas (ficam para depois):

- Levar a Prancheta e as Apresentações da agência para a subconta. É um projeto separado, com PR próprio, logo depois deste. Aqui a arte continua indo para a Prancheta da subconta e abrindo direto no editor, como hoje.
- Publicar sozinho. Continua não existindo.
- Puxar os números do post das redes. A pessoa continua anotando.

Seria fracasso, mesmo funcionando:

- Qualquer tela, menu ou quadro novo para o conteúdo.
- Pedir duas vezes a mesma coisa (quem é a marca, o público, as palavras) na Marca e no conteúdo.
- A coluna Pauta encher de demandas que ninguém pediu.
- Uma demanda andar de etapa sem a pessoa ter aprovado o texto.
- Apagar card, pesquisa, lição ou post de quem já usa.

## 3. Caminhos considerados

| Caminho | Como seria | Por que não |
|---|---|---|
| **A. Demandas do "Post para redes"** (escolhido pelo dono) | Cada post de conteúdo é uma demanda do fluxo que a agência já usa. A pesquisa abre demandas em Pauta, a copy leva para Redação, aprovar é mover para Design, a arte leva para Revisão, e daí segue Aprovação do cliente, Agendado e Publicado. | — |
| B. Um fluxo "Conteúdo automático" em Produção com as colunas antigas | Outro fluxo de produção, com Ideias, Texto para aprovar etc. | É o segundo kanban que o dono não quer, só que dentro de Produção. |
| C. Manter os cards e mostrar um espelho em Produção | O quadro de cards continua por baixo e Produção mostra uma cópia. | Duas fontes da verdade: o que muda num lado precisa mudar no outro, e cedo ou tarde desencontra. |

## 4. Como fica para quem usa

### 4.1 O caminho de um post

```
Pesquisa do dia (automação)          Pauta        Redação           Design         Revisão     Aprovação do cliente → Agendado → Publicado
  pautas com fonte e calor  ──────►  demandas ──► texto escrito ──► arte montada ──► conferir ──► (já existe hoje, sem mudança)
  as mais quentes viram demanda       (até 3/dia)   pela copy do dia   na Prancheta
                                                    a pessoa revisa   (automação)
                                                    e arrasta = aprova
```

1. **Pesquisa do dia.** A automação "Conteúdo · Pesquisa do dia" roda no horário (padrão 07:00), pesquisa as fontes, dá calor de 0 a 100 a cada pauta, sempre com fonte e data, e grava a pesquisa como hoje. As pautas mais quentes viram demandas em **Pauta** do "Post para redes": no máximo 3 por dia e só com calor 70 ou mais (os dois números são opções da ação; 0 demandas = só grava a pesquisa). Pauta que já virou demanda nos últimos 14 dias não vira de novo.
   - A demanda nasce com: título da pauta, briefing com o ângulo, o gancho sugerido, as fontes com data, os cuidados e o calor, a palavra do "Comenta" só se houver material cadastrado, o post de rascunho ligado no Planejador (como toda demanda de post) e o prazo mais cedo em que nenhuma etapa nasce atrasada: o Produção calcula o prazo de cada etapa para trás a partir da data da demanda, então a data é a que faz a etapa de entrada vencer no dia seguinte às 10:00 no fuso da subconta (no "Post para redes" de fábrica, 9 dias depois). Ajustável na demanda.
   - No topo da coluna Pauta do "Post para redes" aparece uma faixa discreta: "Pesquisa de hoje · 7 pautas · a mais quente: X (82)". Ela abre um painel lateral com a pesquisa inteira; cada pauta que não virou demanda tem "Virar demanda". O painel também tem "Pesquisar agora".
2. **Copy do dia.** A automação "Conteúdo · Copy do dia" roda quando a pesquisa termina. Ela escreve até a meta de posts por dia, nesta ordem: primeiro as demandas em Pauta marcadas para a IA escrever (as que a pesquisa abriu e as que a equipe marcou com "Escrever com IA"), as de prazo mais próximo primeiro; se ainda faltar, as pautas quentes da pesquisa de hoje que não viraram demanda (abrindo a demanda). Para cada uma:
   - a legenda vai para o post ligado no Planejador (a legenda mora só lá);
   - gancho, ganchos alternativos, tese, slides, formato, fontes e os avisos de voz ficam na demanda, na seção "Texto do post";
   - a demanda vai de Pauta para **Redação**, com a pessoa da etapa definida em Produção → Equipe, que recebe o aviso de "sua vez" que já existe.
   - Demanda em Pauta criada à mão sem "Escrever com IA" não é tocada.
3. **Revisão do texto, em Redação.** A demanda mostra a seção "Texto do post" com Editar, "Pedir ajuste" e "Aprovar texto".
   - "Pedir ajuste" pede o que mudar, a IA reescreve na hora, e a tela pergunta "vale só para este post ou para sempre?". Para sempre vira lição na Marca. Pedir ajuste numa demanda que já está em Design ou Revisão a traz de volta para Redação.
   - **Aprovar o texto = mover de Redação para Design**, pelo botão, arrastando no quadro, pelo chat ou pelo MCP. Demanda de conteúdo sem texto não sai de Redação para a frente (a mensagem diz por quê).
4. **Arte, em Design.** A automação "Conteúdo · Arte" roda quando uma demanda do "Post para redes" entra em Design e tem "Texto do post". Ela monta o carrossel na Prancheta da subconta como hoje (marca padrão, estilo das artes, foto da pessoa na capa quando for o caso), liga a arte à demanda ("Abrir arte" na demanda) e move a demanda para **Revisão**. Em Revisão a pessoa confere a arte e usa "Agendar post com esta arte" da Prancheta, que, numa arte ligada a uma demanda, põe as imagens no post da demanda em vez de criar um post novo (o servidor não desenha a arte; quem gera as imagens é o editor da Prancheta).
   - Demanda do "Post para redes" feita à mão, sem "Texto do post", passa por Design sem a automação fazer nada.
   - Na demanda há também "Montar arte agora", com a OpenAI de quem clica.
5. **Revisão, Aprovação do cliente, Agendado e Publicado** funcionam como hoje. A demanda chega a Publicado quando o post é publicado.
6. **Números.** Numa demanda de conteúdo em Publicado aparece "Anotar os números" (curtidas e comentários; salvamentos, compartilhamentos e visualizações se a pessoa tiver). Os ganchos que mais engajam continuam orientando a copy.
7. **Revisão da semana**, só no chat. A receita "Conteúdo · Lembrete da revisão" (domingo 18:00, desligada por padrão) manda o aviso interno "Abra o chat da subconta e peça: revisão da semana". O chat conduz como hoje e grava as decisões, que a IA passa a seguir.

O que distingue uma demanda de conteúdo: ela tem "Texto do post" (escrito pela IA ou marcado "Escrever com IA"). No quadro ela leva um selo pequeno "Conteúdo" e o calor, quando veio da pesquisa.

### 4.2 Onde fica cada configuração

**Marketing → Marca.** O editor da marca padrão ganha uma seção **Conteúdo** (as outras marcas mostram uma linha: "O conteúdo automático usa a marca padrão, X"). Nada da voz é repetido: quem é a marca, público, traços, palavras a usar e a evitar e o exemplo continuam sendo os campos de voz que a Marca já tem.

```
Marca padrão · Clínica Exemplo
  Cores · Fontes · Logo · Voz            (como hoje)
  Conteúdo
    [Fazer a entrevista]  12 de 15 respondidas
    Perfil: objetivo, eu ou nós, @, oferta, chamada (CTA), vocativo, perfis que admira,
            post que mais deu certo, palavras proibidas, ganchos que funcionam, notas
    Materiais do "Comenta PALAVRA": PALAVRA → material
    Lições: "Nunca use 'incrível'" · #D-0042 · [tirar]
    Estilo das artes: estilo, capa, nunca fazer, enfeites
    Fotos para a capa: até 5 · capa com foto: sempre / às vezes / não
```

A entrevista, o resumo de 6 linhas e as perguntas de volta são os que já existem; as respostas sobre quem é a marca e o público vão para a voz da marca.

**Automações.** O "Criar fluxo de trabalho" ganha quatro receitas. Cada opção que antes ficava no perfil passa para a ação que a usa:

| Receita | Gatilho | Ação e opções |
|---|---|---|
| Conteúdo · Pesquisa do dia | Horário: todo dia (ou dias úteis) às 07:00 | Pesquisar pautas do dia: termos, sites, canais do YouTube, Reddit, perfis do Instagram, o que evitar; quantas pautas; quantas viram demanda (padrão 3) e o calor mínimo (padrão 70) |
| Conteúdo · Copy do dia | Pesquisa do dia pronta | Escrever posts do dia: posts por dia, formatos, calor mínimo da pesquisa; depois, notificação interna "Posts para revisar em Produção: D-0051, D-0052" |
| Conteúdo · Arte | Demanda mudou de etapa: fluxo "Post para redes", entrou em Design | Montar arte na Prancheta: imagens com IA (nenhuma, só a capa, todas) e qualidade; depois, notificação interna |
| Conteúdo · Lembrete da revisão | Horário: domingo 18:00 | Notificação interna que leva ao chat |

- **Imagem paga:** escolher "só a capa" ou "todas" na ação da automação é a permissão da pessoa para a automação gerar imagem paga. Sai a chave separada "as automações podem gerar imagens pagas". O padrão da receita é "nenhuma".
- O gatilho **"Demanda mudou de etapa"** é novo e geral (serve para qualquer automação): filtros de fluxo, etapa de origem e etapa de destino; entrega o código, o título, o fluxo e as etapas da demanda. Ele substitui "Card de conteúdo mudou de coluna".
- "Pesquisar agora" e "Escrever agora" (painel da pesquisa, demanda e chat) usam as opções da automação de pesquisa ou de copy da subconta, mesmo desligada. Sem automação criada, a mensagem diz para criar a receita em Automações.

### 4.3 Etapas, permissões e casos de borda

- **Quais etapas.** Os fluxos de Produção são da agência e podem ser renomeados ou mudados. As ações guardam o fluxo e as etapas que usam, escolhidos na própria ação: a pesquisa, o fluxo e a etapa onde a pauta entra (padrão: a primeira); a copy, a etapa do texto (padrão: Redação); o gatilho da arte, a etapa que pede a arte (padrão: Design); a arte, a etapa depois da arte (padrão: Revisão). No "Post para redes" de fábrica os padrões são os ids das etapas; num fluxo de post diferente, a 2ª, a 3ª e a 4ª etapas, desde que venham antes da aprovação do cliente. Se o fluxo escolhido for arquivado ou a etapa sumir, a rodada para com erro claro na própria automação ("o fluxo X não tem mais a etapa Design").
- **A regra "sem texto não avança"** vale a partir da etapa do texto guardada na demanda quando a IA escreveu ou quando alguém marcou "Escrever com IA".
- **Permissões.** A seção "Texto do post" é parte da demanda: ver e editar segue a permissão de Produção, e mexer na legenda segue a do Planejador social, como hoje. A seção Conteúdo da Marca segue a permissão de Marketing. As automações usam a OpenAI de quem salvou o fluxo, como hoje.
- **Demanda sem post.** Se o post ligado sumiu, a copy pula a demanda e registra no histórico "crie o post de novo para receber a legenda" (o botão "Criar post de novo" já existe).
- **Aprendizado.** Os ganchos que funcionam e a revisão da semana passam a ler os números das demandas e, até sumirem da janela, os cards antigos postados.

### 4.4 O que sai

- A aba Conteúdo automático de Marketing, a tela do quadro de cards, a tela de perfil e fontes e o botão "Ligar automações". O endereço antigo `#marketing/content` abre Produção no fluxo "Post para redes".
- O gatilho "Card de conteúdo mudou de coluna" sai do catálogo (as automações que o usam são migradas, ver 5.3).
- A opção "as automações podem gerar imagens pagas" do perfil.

## 5. Dados

### 5.1 Demanda de conteúdo

A demanda ganha um campo opcional `content`, com o que era do card e não é da demanda nem do post:

`origin` (pesquisa, equipe), `ai` (escrever com IA), `radarId`, `topic`, `heat`, `angle`, `care`, `thesis`, `hook`, `hooks`, `slides`, `format`, `goal`, `word`, `material`, `sources`, `checks`, `adjustments`, `writtenAt`, `pranchetaId`, `personCover`, `results`.

- Título, prazo, pessoas, comentários e histórico são os da demanda. A legenda é a do post ligado.
- O número que a pessoa usa no chat passa a ser o código da demanda (D-0042). O chat aceita "D-0042", "0042" e "42".
- Lição guarda o código da demanda em vez do número do card.
- A pesquisa do dia (`contentRadars`) continua igual.

### 5.2 Perfil

- Quem é a marca, público, usar e evitar: na voz da marca padrão. A migração copia `about`, `audience`, `use` e `avoid` do perfil para a voz da marca padrão quando o campo da marca estiver vazio (e junta as listas de palavras). Sem marca nenhuma, cria a marca padrão com o nome da subconta e a voz migrada.
- O resto do perfil, as lições, o estilo das artes e as fotos continuam guardados no estado de conteúdo da subconta (`contentStudio`), só editados pela seção Conteúdo da Marca. Ficam por subconta e não por marca de propósito: as fotos são arquivos da subconta e a marca pode ser compartilhada pela agência com outras subcontas por grupo de marcas.
- Fontes, posts por dia, formatos, imagens e qualidade passam a morar na configuração das ações das automações (5.3).

### 5.3 Migração (uma vez por subconta, no carregamento)

- **Cards abertos viram demandas** do "Post para redes" (o primeiro fluxo de post ativo da subconta, se a agência tiver renomeado): Ideias → Pauta; Texto para aprovar → Redação; Aprovado → Design; Pronto para postar → Revisão. Cada uma ganha o post de rascunho com a legenda do card, a arte já feita ligada e o histórico do card como uma linha "veio do card #12 do conteúdo automático". A migração não dispara automação (a arte não é refeita).
- **Cards postados e arquivados não viram demanda.** Ficam guardados como histórico, sem tela, e continuam contando na revisão da semana e nos ganchos que funcionam. Uma demanda de post só chega a Publicado pela publicação do post, e estes foram postados fora do graao.
- **Automações de conteúdo ligadas** passam para o desenho novo sem perder o nome, a pasta e o estado (ligada ou desligada): as opções do perfil entram nas ações (fontes na pesquisa; posts por dia e formatos na copy; imagens na arte só se a permissão paga estava ligada, senão "nenhuma"); a arte troca o gatilho para "Demanda mudou de etapa → Design"; os textos das notificações trocam "Marketing → Conteúdo automático" por Produção.
- Automação feita pela pessoa com o gatilho de card: as colunas viram etapas (approved → Design, review → Redação, ready → Revisão, posted → Publicado, ideas → Pauta); "archived" não tem par e a automação fica desligada com uma nota.
- A migração marca uma versão no estado de conteúdo e não roda de novo.

## 6. Chat e MCP da subconta

As ferramentas continuam com nomes em inglês no MCP e com o mesmo jeito de propor e confirmar no chat. O que muda:

| Hoje | Depois |
|---|---|
| get_content_studio | Fica: quantas demandas de conteúdo em cada etapa, as que esperam revisão em Redação, a última pesquisa, quais receitas existem e estão ligadas, a última rodada de cada etapa e o que falta da entrevista |
| list_content_cards, get_content_card | Saem. As ferramentas de demandas de Produção mostram a seção "Texto do post" e o selo de conteúdo |
| add_content_idea | Vira criar demanda em Pauta com "Escrever com IA" |
| move_content_card | Sai. Mover demanda (Redação → Design é aprovar o texto) |
| adjust_content_card, edit_content_card | Passam a agir sobre a demanda |
| prioritize_content_card | Sai: a ordem da copy é o prazo; adiantar o prazo é priorizar |
| add_content_lesson, set_content_results, get_content_review, save_content_review | Ficam, sobre demandas |
| save_content_settings | Fica para o perfil da seção Conteúdo da Marca; fontes, posts por dia, formatos e imagens mudam a ação da automação correspondente |
| content-setup (ligar as automações) | Vira "criar as receitas de conteúdo em Automações" (cria as que faltam, não duplica) |
| content-run | Fica: pesquisar agora, escrever agora, arte agora (para uma demanda) |

As regras de segurança do kit continuam nas descrições: nunca inventar números, perguntar "só este post ou para sempre?" antes de guardar lição, nada é postado.

## 7. Documentação

- O artigo `marketing/conteudo-automatico.mdx` é reescrito para o caminho novo (Automações → receitas, Marca → Conteúdo, Produção → Post para redes, chat), com prints novos da Agência Demo local. Continua no grupo Marketing para não quebrar o link.
- Uma seção curta "Conteúdo automático" nos artigos de Produção e de Marca, apontando para ele.
- Linha nova no topo de novidades.
- `npm run docs:catalogo` (o catálogo de gatilhos e ações muda), `npm run docs:secoes` e `cobertura.json`.

## 8. Testes

- A pesquisa abre no máximo N demandas com calor mínimo, não repete pauta de 14 dias, e com N = 0 só grava a pesquisa.
- A copy escreve primeiro as demandas marcadas, depois a pesquisa; a legenda vai para o post ligado; a demanda vai para Redação com a pessoa da Equipe; demanda manual sem "Escrever com IA" não é tocada.
- Demanda de conteúdo sem texto não sai de Redação para a frente; com texto, mover para Design dispara "Demanda mudou de etapa" e a arte; a arte liga a Prancheta e move para Revisão; "Agendar post com esta arte" numa arte ligada põe as imagens no post da demanda; demanda manual sem texto passa por Design sem arte.
- Automação com imagens "nenhuma" nunca gera imagem paga.
- Migração: cada coluna para a etapa certa, postados e arquivados ficam como histórico, automações migradas com as opções certas, nada roda duas vezes.
- Chat e MCP: as ferramentas mudadas respondem sobre demandas; código D-0042 aceito.
- Os testes `test/content-automatico*.test.mjs` atuais são adaptados, não apagados.

## 9. Fica a cargo de quem constrói

- O desenho exato da faixa da pesquisa em Pauta, do painel lateral e da seção "Texto do post" na demanda, seguindo os componentes de Produção que já existem.
- Como o selo "Conteúdo" e o calor aparecem no cartão do quadro.
- Os nomes das ferramentas novas do MCP.

## 10. Decisões tomadas por mim (para o dono conferir)

1. **Pauta sem enxurrada:** a pesquisa abre no máximo 3 demandas por dia, só com calor 70 ou mais; o resto fica no painel da pesquisa com "Virar demanda".
2. **A copy só escreve o que é dela:** demandas que a pesquisa abriu ou que alguém marcou "Escrever com IA". Demanda manual não é tocada.
3. **Prazo da demanda nova:** a data mais cedo em que nenhuma etapa nasce atrasada (a etapa de entrada vence no dia seguinte às 10:00), ajustável.
4. **Imagem paga:** a escolha de imagens na ação da automação é a permissão (padrão: nenhuma).
5. **Gatilho novo e geral** "Demanda mudou de etapa", que substitui o de card.
6. **Migração:** cards abertos viram demandas; postados e arquivados ficam só como histórico, sem tela.
7. **Perfil por subconta, editado na marca padrão**, sem repetir os campos de voz; a migração copia a voz para a marca.
8. **Chat:** o código da demanda substitui o número do card; priorizar vira adiantar o prazo.
9. **Prancheta e Apresentações na subconta** ficam para o PR seguinte.
