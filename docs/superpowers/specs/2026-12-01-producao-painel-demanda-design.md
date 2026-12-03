# Painel da demanda em duas colunas — desenho

Data: 2026-12-01 · Tamanho: mudança média (só a tela; o servidor não muda)

## Para que serve e por quê

O painel que abre ao clicar num card da Produção é onde a pessoa da vez trabalha. Quem abre quer, nesta ordem:

1. entender o que é a demanda e em que pé está;
2. fazer a sua parte (ler o briefing, marcar o checklist, anexar, comentar);
3. passar adiante.

Configurar a demanda (dono, pessoa por etapa, data) é raro e costuma ser de quem coordena.

O painel de hoje tem tudo isso, mas na ordem errada e com o mesmo peso para tudo:

- "Avançar" vem antes de qualquer contexto.
- O briefing fica enterrado no fim de um formulário, como caixa sempre editável.
- O título aparece duas vezes.
- A configuração está misturada com o trabalho, atrás de um único "Salvar alterações".
- Comentários e histórico viram uma rolagem longa.

O pedido foi deixar o painel "funcional e intuitivo", com organização e hierarquia.

## Objetivos

- Separar o trabalho (esquerda) das propriedades (direita).
- Mostrar, sem rolar, a posição no fluxo, de quem é a vez, o prazo da etapa e a ação de avançar.
- Briefing lido como texto, editado só quando a pessoa pede.
- Cada propriedade salva sozinha. Acaba o "Salvar alterações".
- Comentários e histórico numa linha do tempo só ("Atividade").

## Fora do escopo

- Mudar o servidor, os comandos ou as permissões. Tudo usa `demand-save`, `demand-move`, `demand-comment`, `demand-checklist` e `demand-delete` como estão.
- Trocar o fluxo da demanda pelo painel: hoje não existe na tela e continua não existindo.
- Notas de histórico mais detalhadas (hoje toda edição grava "Demanda editada"). Pode virar melhoria depois.
- Mudar o quadro, a lista, a equipe ou Planejar o mês.

## O que não pode acontecer

- Perder o que a pessoa está digitando (briefing, comentário) porque a tela redesenhou.
- Salvar sem a pessoa perceber, ou falhar sem ela saber.
- Esconder a ação principal (avançar) atrás de menu ou rolagem.

## Caminhos considerados

- **A. Uma coluna com abas** (Trabalho / Detalhes / Atividade). É a menor mudança de layout, mas esconde coisas atrás de cliques e separa os comentários do histórico.
- **B. Duas colunas, como Linear e Jira: escolhido.** Trabalho à esquerda, propriedades à direita com salvamento por campo, cabeçalho com as etapas do fluxo e uma barra de ação fixa.
- **C. Mesma largura, só reordenar** e recolher os "Detalhes". É o mais barato, mas mantém a rolagem longa e o salvar único.

A pessoa escolheu o B.

## Desenho

### Tamanho e colunas

| Largura da tela | Painel |
|---|---|
| ≥ 1024px | Gaveta à direita com `min(960px, 100vw - 48px)`. Duas colunas: trabalho (`minmax(0, 1fr)`) e propriedades (260px, fundo um tom acima). |
| 721–1023px | Gaveta com `min(640px, 100vw)`. Uma coluna, com as propriedades depois do trabalho. |
| ≤ 720px | Tela cheia, como hoje. Uma coluna, com as propriedades depois do trabalho. |

Em uma coluna, de quem é a vez e o prazo da etapa já estão na barra de ação. Por isso as propriedades no fim não escondem nada urgente.

### Cabeçalho (não rola)

1. **Linha pequena:** `código · nome do fluxo` à esquerda e o botão Fechar à direita.
2. **Título editável no lugar:** um campo com cara de título.
   - Salva com Enter ou ao sair do campo, se mudou.
   - Esc volta ao valor gravado.
   - Título vazio volta ao valor gravado e mostra a mensagem do servidor.
   - O `<aside role="dialog">` passa a ter `aria-label` com o título.
3. **Etapas do fluxo:** um `<ol>` com todas as etapas, em ordem.
   - Etapas anteriores têm ✓ e tom apagado.
   - A atual tem borda laranja `#FF6B1A`, texto forte e `aria-current="step"`.
   - As seguintes ficam em tom mudo.
   - Só mostra, não é clicável. Se não couber, rola de lado e não quebra linha.
   - Substitui o selo de fase e o nome da etapa que estão hoje no cabeçalho.
4. **Barra de ação.**
   - À esquerda: "Vez de **Nome**" (ou "**Sua vez**" quando é de quem está vendo), depois "Prazo da etapa dd/mm hh:mm", com o selo "Atrasada" quando passou.
   - À direita: Voltar (secundário), "Mover para…" como `<select>` compacto (só com mais de uma etapa de destino) e "Avançar para X" (primário, o único da tela).
   - Os casos especiais continuam com o texto de hoje: etapa seguinte é Publicado, já publicado, etapa que sumiu.
   - Os atributos ficam iguais (`data-pd-move`, `data-from`, `data-to`, `data-pd-move-to`): os ouvintes e os testes de hoje seguem valendo.

### Coluna do trabalho (rola), nesta ordem

1. **Briefing.** Texto em modo leitura (quebras de linha mantidas) com o botão "Editar".
   - Em edição: área de texto, "Salvar" e "Cancelar". Salvar manda só `briefing`.
   - Sem briefing: "Sem briefing ainda." e o botão "Escrever briefing".
2. **Post** (só fluxos de post): o conteúdo de hoje, sem mudança.
3. **Checklist:** igual ao de hoje.
4. **Arquivos:** a lista de hoje. O formulário de anexar (Mídia ou link e nome) vai para dentro de um `<details>` "Anexar arquivo", fechado por padrão.
5. **Atividade.**
   - O campo de comentário fica no topo. Abaixo vêm comentários e histórico juntos, do mais novo para o mais antigo.
   - Comentário aparece em bloco: nome, quando, selo "Cliente" quando veio do cliente, e o texto.
   - Histórico aparece numa linha pequena e cinza, com quem, quando, "De → Para" e a nota.
   - Mostra os 20 mais novos e o botão "Ver tudo (N)". Os limites do servidor são 100 comentários e 100 linhas de histórico.

### Coluna das propriedades

Cada propriedade salva sozinha, mandando no `demand-save` só aquele campo:

- **Publicação** (fluxo de post) ou **Entrega**.
  - Um `datetime-local` que salva ao sair do campo ou com Enter, se mudou. Não salva a cada dígito: no Chrome o `change` desse campo dispara a cada parte digitada.
  - Se o planejador recusar a data, aparece a mensagem e o campo volta ao valor gravado.
- **Dono.** É um select para quem pode trocar (o dono atual ou um administrador).
  - Para os outros, é texto simples com a dica "Só o dono ou um administrador troca", em vez de um select desativado.
- **Pessoa por etapa.**
  - Uma linha por etapa que não é da fase Pronto: nome da etapa, "prazo dd/mm" e um select compacto. A opção vazia é "O dono".
  - A linha da etapa atual fica destacada.
  - Mudar uma linha manda o mapa inteiro `people`, lido de todos os selects, porque o servidor troca o mapa todo.
- **Excluir demanda:** botão discreto, de perigo, no pé da coluna. Só aparece para quem pode e pede a mesma confirmação de hoje.

**Retorno de cada salvamento:**

- Deu certo: a tela redesenha e um "Salvo" discreto aparece ao lado do rótulo do campo por uns 2 segundos, numa região `aria-live="polite"`.
- Deu erro: a mensagem vai para o aviso (o `fail` de hoje) e o campo volta ao valor gravado.
- Conflito (409): igual a hoje, traz o estado novo.

### Rascunhos e teclado

- Enquanto o painel da mesma demanda está aberto, o texto do briefing em edição e o do comentário ficam guardados no estado da tela (`view`). Assim, um redesenho (marcar o checklist, mudança de outra pessoa) não apaga o que está sendo digitado.
  - O rascunho do briefing some ao salvar, cancelar, fechar o painel ou abrir outra demanda.
  - O do comentário some ao comentar.
- Esc no título ou no briefing em edição cancela aquela edição. Em qualquer outro lugar, fecha o painel, como hoje.

### O que sai

- O formulário "Dados da demanda" com "Salvar alterações".
- A caixa de fatos (Vez de / Prazo / Entrega).
- O selo de fase no cabeçalho.
- As seções separadas de Comentários e Histórico.

## Testes

Em `test/production-ui.test.mjs`. Os testes de hoje do painel continuam passando.

**Painel:**
- A etapa atual tem `aria-current="step"`. As anteriores têm a marca de feita.
- A barra mostra "Sua vez" quando `opts.me` é a pessoa da vez.
- Não existe mais formulário `data-pd-edit` nem o texto "Salvar alterações".

**Propriedades:**
- O dono só aparece como select com `admin` ou quando `me` é o dono.
- Há um select por etapa fora da fase Pronto.
- A data mostra o valor gravado.

**Briefing:**
- Em leitura, mostra o texto escapado e o botão "Editar".
- Em edição (via `opts`), mostra a área de texto com o rascunho.

**Atividade:**
- Comentários e histórico aparecem juntos, do mais novo para o mais antigo.
- Com mais de 20 itens, aparece "Ver tudo (N)".

**Segurança:** título, briefing, comentários e nomes passam pelo escape, como no teste que já existe.

Para os ouvintes, vale o mesmo cuidado de antes: o teste falso guarda um ouvinte por tipo de evento, então a gente estende os ouvintes que já existem.

## Documentação (no mesmo PR)

- `docs-site/src/content/docs/marketing/producao.mdx`: o passo do painel descreve o novo layout, com prints novos do painel e do checklist. O roteiro `docs-site/roteiros/producao.mjs` troca o `destacar` de `.pd-moves` para a barra de ação.
- `comece-aqui/novidades.mdx`: "### 2026-12-0X · Painel da demanda reorganizado".
- Prints só da Agência Demo local, enviados com `docs:midia enviar` e conferidos com `verificar`.

## Fica a critério de quem constrói

- Nomes de classes CSS e espaçamentos.
- Ícones.
- Quanto tempo o "Salvo" fica na tela, dentro de uns 2 segundos.
- Como o estado de edição e os rascunhos chegam ao `demandPanelHtml`, desde que por `opts` (função pura, testável sem DOM).
