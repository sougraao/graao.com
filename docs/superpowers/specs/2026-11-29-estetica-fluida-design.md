# Estética fluida no app — design

Data: 2026-11-29 · Branch: `feat/estetica-fluida`

## Por quê

O dono do graao quer que a plataforma tenha a fluidez de um painel de referência (template "Talmo", da codeandchill) somada ao que o graao já tem (ícones animados, logo do gato, camada de movimento), para criar uma personalidade única. A referência é um template pago: ela serve de **inspiração** para forma, movimento e estilo de gráfico. Não reproduzimos layout, arte nem código dela (decisão confirmada com o usuário em 2026-11-29).

## O que já existe (não refazer)

- `ui/graao.js` já é uma camada de movimento: indicador que desliza no menu lateral (`spotlight`), pílula nas abas, contagem de números (`countUp`) nos KPIs e painéis, entrada da página em cascata (`g-enter`), troca de tema com View Transitions.
- Easing igual ao da referência já existe: `--ease-focus: cubic-bezier(.22,1,.36,1)`.
- Ícones animados em `ui/lucide-animated.css`; logo do gato em `ui/gato.js`.

## O que muda

1. **Superfície dos cartões (global, por tokens).** Cartões deixam a borda de 1px e passam a usar um anel interno de 1px na cor da linha mais uma sombra longa e negativa, e o raio sobe de 20px para 24px. Novos tokens em `ui/tokens.css`: `--g-card-ring` (`inset 0 0 0 1px var(--g-line)`, que herda o alto contraste sozinho), `--g-card-drop` (claro e escuro) e `--g-card-shadow`, com `--r-card: 24px`. Valem para `.surface`, `.dash-card` e `.metric`. No hover o cartão sobe 2px e a sombra cresce (`--ease-focus`).
2. **Gráficos em curva suave.** O "Crescimento de subcontas" e o "Custo por dia" (`ui/agency.js`) e o gráfico de tendência do painel da subconta (`trendChart` em `ui/dashboard.js`) trocam as barras por uma área com curva suave (spline monótona, que não passa do valor real), linha de 2px na cor da marca, preenchimento em degradê até transparente, sem grade, e rótulos de eixo só no início, meio e fim. A linha se desenha ao entrar (`stroke-dashoffset`, 0,9s) e o ponto do período atual pulsa devagar. Cada ponto mantém `<title>` com o valor, para leitura e acessibilidade. Uma função pura `smoothArea()` num módulo novo, `ui/fluid-chart.js`, gera o SVG e tem teste.
3. **KPI de destaque.** No painel da agência, o primeiro KPI ("Subcontas ativas") vira destaque: fundo com brilho da marca (`color-mix` de `--g-brand` em 14%) e um sparkline da série de crescimento. Só um cartão de destaque por grupo.
4. **Medidores em pílula.** As barras de `.dash-meter` e `.dash-funnel` ficam com ponta redonda e 8px de altura, e o preenchimento cresce da esquerda ao entrar.
5. **Movimento.** A cascata de entrada passa a valer também para os cartões dentro de `.metrics`, `.ag-two` e `.dashboard-grid` (atraso de 40ms entre eles, no máximo 8 passos). Com `prefers-reduced-motion`, nada se move: as curvas aparecem prontas e os números ficam fixos.

## Restrições

- A cor vem sempre de `--g-brand` e das variáveis derivadas, porque cada agência tem a própria marca (a Agência Demo é magenta). O laranja #FF6B1A, a brasa e o neon continuam como padrão do graao.
- Fundos em cinza neutro nos dois temas; o escuro continua padrão.
- `ui/` é a fonte e `public/` o espelho: rodar `node scripts/sync-public.mjs` (o teste `public-mirror` cobra isso).
- Nada de dependência nova. SVG feito à mão.

## Abordagens consideradas

- **Tokens + painéis (escolhida pelo usuário):** tokens globais de superfície e movimento, com o app inteiro herdando, mais o redesenho dos gráficos e KPIs dos dois painéis.
- Só painéis e navegação: menos risco, mas o resto do app ficaria com cara antiga.
- Global sem gráficos: mais rápido, mas deixa de fora os gráficos que o usuário pediu.

## Fora do escopo

- Layout das telas, navegação superior em pílula e cartões invertidos em preto (assinatura da referência).
- App mobile da agência: é outro pedido (referência campus-cash), em outro PR.

## Decisões minhas (para o usuário conferir)

- O destaque é "Subcontas ativas", porque é o único KPI da agência que tem série histórica para o sparkline.
- Não há ponto "ao vivo" decorativo. O pulso fica só no ponto do período atual, onde tem significado.
- Os gráficos de barra empilhada e o funil ficam como estão, porque a curva só serve para séries no tempo.

## Documentação

A mudança é visível. Ainda não existe artigo sobre os painéis, então o PR cria `docs-site/src/content/docs/relatorios/paineis.mdx` a partir do `_modelo.mdx` (o que cada gráfico mostra, como ler a curva, o KPI de destaque), acrescenta a linha em `comece-aqui/novidades.mdx`, envia os prints da Agência Demo local com `docs:midia`, roda `docs:secoes` e marca o artigo em `docs-site/cobertura.json`.
