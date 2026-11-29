# App mobile da agência com visual fluido — design (curto)

**Pedido:** "replique essa estetica para o aplicativo mobile que a agencia cria para seus usuarios" (referência: demo Campus Cash da codeandchill).
**Direção aprovada:** só inspiração, no estilo do graao; nada de código, imagens, textos ou layout copiados do template pago.
**Desenho aprovado em 2026-11-29** ("Aprovo, pode fazer").

## Por quê
O app que a agência entrega aos clientes deve parecer um app de verdade, calmo e arredondado, com um número que importa no topo, e continuar com a cor de cada agência.

## Escopo
Só as telas que o próprio app desenha em `ui/mobile-app-view.js` (usadas pelo app, pela página de instalação e pela prévia do criador):
1. **Início:** cartão herói escuro (cor da agência misturada com quase-preto, texto branco) com "Oportunidades abertas", o valor grande, pílulas "N em andamento" e "N para responder", e barra de progresso "X de Y tarefas de hoje feitas" quando há tarefas do dia. O bloco antigo de oportunidades sai (o herói o substitui). Blocos com ícone em ladrilho de cor suave no título (conversas, agenda, tarefas). Os atalhos (Nova conversa, Contato, Agendar) saem do Início.
2. **Cartões:** raio 22px, borda quase invisível, sombra longa e suave; entrada em cascata.
3. **Barra de abas:** pílula flutuante com sombra; a aba ativa mostra ícone + nome numa pílula, as outras só o ícone (o nome continua no DOM, visualmente escondido). Botão redondo **+** separado, à direita, que abre a folha "Criar" com os atalhos que a pessoa pode usar (conversas → Nova conversa, contatos → Contato, calendários → Agendar). Sem nenhum atalho permitido, não há botão.
4. **Entrada:** ícone do app com sombra suave na cor da marca e três bolhas pequenas (conversa, agenda, estrela) flutuando devagar em volta; botão "Entrar" em pílula na largura toda (já é).
5. **Folha "Mais":** mesmos cartões; ícones dos módulos em ladrilho de cor suave.

**Fora:** as telas da plataforma dentro do app (Conversas, Contatos, Agenda...).

## Restrições
- Cores só do tema do app (`--cm-*`); funciona com qualquer cor de marca, claro e escuro. Texto branco do herói com contraste ≥ 4,5 para qualquer primária (mistura de 38% da primária com #0b0d10).
- "Reduzir movimento" desliga bolhas, cascata e animações.
- Toques de 44px no mínimo; nada corta em 360px.

## Abordagens
- **A (escolhida): mudar as peças compartilhadas** em `mobile-app-view.js` + `mobile-app.css` e o estado do botão + em `mobile-shell.js`. Uma mudança chega aos três lugares.
- B: um tema "fluido" opcional que a agência liga no criador. Mais trabalho e duas aparências para manter; ninguém pediu escolha.
- C: refazer também as telas da plataforma no modo app. Muito maior; fica para depois.

## Decisões minhas
- O número do herói é o valor das oportunidades abertas (dado real que já existe); sem permissão de oportunidades, não há herói.
- A barra mede tarefas de hoje feitas / tarefas com vencimento hoje (dado honesto; atrasadas não entram).
- O botão + abre uma folha (mesmo padrão da "Mais"), não um menu flutuante.
