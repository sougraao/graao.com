# Produção: checklist no card, arraste limpo e quadro na tela toda

Data: 2026-12-01 · Tamanho: mudança pequena (design curto)

## Por que

Quem usa o quadro da Produção pediu três coisas:

1. Poder criar um checklist dentro do card da demanda, para quebrar o trabalho de uma etapa em itens.
2. Arrastar o card de uma coluna para outra sem o visual quebrado: o "fantasma" do card saía meio transparente e o texto do card de baixo aparecia através dele.
3. O quadro usar todo o espaço da tela: hoje as colunas param no meio da altura e, com 6 etapas, a última fica escondida atrás de uma barra de rolagem lateral.

## Objetivos

- Checklist livre por demanda: criar item, marcar/desmarcar, tirar item. O card no quadro mostra o progresso (ex.: 2/5).
- O fantasma do arraste sai inteiro (opaco) e a coluna de origem não acende como destino.
- O quadro ocupa a altura que sobra da tela; cada coluna rola os próprios cards. Até ~6 etapas cabem na largura sem rolagem lateral.

## Fora do escopo

- Checklist não trava o avanço do card (decisão do usuário: "Livre, só mostra").
- Checklist por etapa, modelos de checklist no fluxo da agência, prazos ou responsável por item.
- Entrada no histórico a cada marcação (o histórico é de etapas; marcar item geraria ruído).

## Abordagens consideradas

- **Livre, só mostra (escolhida pelo usuário):** itens no painel da demanda, progresso no card, mover continua livre.
- Trava o avanço: o card só avança com todos os itens marcados. Recusada pelo usuário por ora.
- Um checklist por etapa: mais completo e mais trabalho. Recusada pelo usuário por ora.

Para gravar, um comando próprio `demand-checklist` com operações pequenas (`add`, `toggle`, `remove`) em vez de reenviar a lista inteira pelo `demand-save`: duas pessoas marcando itens ao mesmo tempo não apagam a marcação uma da outra. (Decisão do construtor.)

## Desenho

- Dado: `demand.checklist = [{ id, text, done, by, at }]`. Demandas antigas sem o campo contam como lista vazia. Até 50 itens, texto até 200 caracteres. `by`/`at` guardam quem marcou e quando (vazio quando desmarcado).
- Comando `demand-checklist` (módulo Produção, como `demand-comment`): `{ op: 'add', text }`, `{ op: 'toggle', itemId, done }`, `{ op: 'remove', itemId }`. Item que não existe responde 404; texto vazio, 400; lista cheia, 400. Atualiza `updated` e entra na fila do índice, sem entrada no histórico.
- Painel da demanda: seção "Checklist" logo abaixo dos prazos (e do post, nos fluxos de post), antes de "Dados da demanda", para aparecer sem rolar; com contagem, barra de progresso, um checkbox por item, botão para tirar o item e um campo "Novo item" com "Adicionar".
- Card no quadro: linha com ícone e "2/5" quando há itens; fica em destaque quando tudo está feito.
- Arraste: a classe `is-dragging` entra no quadro seguinte ao `dragstart` (o Chrome fotografa o card depois do evento; com a classe aplicada na hora, o fantasma saía a 50%). A coluna de origem não ganha o contorno de destino. O card de origem vira um espaço tracejado.
- Quadro: na aba Quadro, em telas acima de 720px, a página ocupa a altura da área principal; abas, painel e quadro crescem até o fim da tela; as colunas encolhem até 168px antes de surgir rolagem lateral; o nome da etapa quebra em até 2 linhas em vez de cortar.

## Fica para o construtor

Textos exatos, ícone do checklist (do conjunto `icons.js`), estilos finos e testes.
