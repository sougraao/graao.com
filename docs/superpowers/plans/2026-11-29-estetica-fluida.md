# Estética fluida Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cartões com anel e sombra suave, gráficos em curva de área, KPI de destaque e medidores em pílula nos painéis do graao, herdando a cor da marca de cada agência.

**Architecture:** Tokens novos em `ui/tokens.css` aplicados por `ui/graao.css` a `.surface`, `.dash-card` e `.metric`. Um módulo puro, `ui/fluid-chart.js`, gera o SVG das curvas (testável em Node). `ui/agency.js` e `ui/dashboard.js` passam a chamar esse módulo, e `ui/graao.js` dispara a animação de desenho e a cascata.

**Tech Stack:** JS puro (módulos ES), CSS, SVG, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-29-estetica-fluida-design.md`

## Global Constraints

- Cor sempre de `--g-brand` e derivadas (cada agência tem a sua; a Agência Demo é magenta). Fundos em cinza neutro; o escuro é o padrão.
- Raio do cartão `--r-card: 24px`; easing `--ease-focus` (`cubic-bezier(.22,1,.36,1)`).
- `prefers-reduced-motion`: sem desenho, sem pulso, sem cascata.
- `ui/` é a fonte. Depois de cada task, rodar `node scripts/sync-public.mjs`.
- Nenhuma dependência nova.

## Review Focus

- Série com um ponto só: desenha o ponto e uma linha reta, sem `NaN` no path.
- Série toda em zero: mostra a mensagem de vazio que já existe ("Nenhum dado no período") e não desenha uma curva rente ao chão.
- Valores iguais vizinhos (platô): a curva não pode passar acima nem abaixo do valor real (spline monótona).
- Alto contraste (`tokens.css` linhas 199-200): o anel usa `var(--g-line)` e herda as linhas fortes sozinho.
- Re-render por `innerHTML` (o app redesenha regiões inteiras): a animação de desenho roda só na primeira vez por chave, não a cada render.

---

### Task 1: Gerador de curva `smoothArea`

**Files:**
- Create: `ui/fluid-chart.js`
- Test: `test/fluid-chart.test.mjs`

**Interfaces:**
- Produces: `smoothPath(points: {x:number,y:number}[]) -> string` (comando `d` do SVG, spline monótona de Fritsch–Carlson em cúbicas de Bézier); `areaChart({ values: number[], labels: string[], titles: string[], width?: number, height?: number, className?: string, label: string }) -> string` (o `<svg>` completo com `<path class="fc-area">`, `<path class="fc-line" pathLength="1">`, um `<circle class="fc-dot">` por ponto contendo `<title>`, `<circle class="fc-now">` no último ponto e rótulos de eixo `<text>` no índice 0, no do meio e no último); `sparkline({ values: number[], label: string }) -> string` (`<svg class="fc-spark">` só com área e linha, 120×36, sem rótulos).

- [ ] **Step 1: Escrever os testes** em `test/fluid-chart.test.mjs`:
  - `smoothPath` com `[{x:0,y:10},{x:10,y:10},{x:20,y:0}]` não tem nenhuma coordenada de controle com y < 0 nem > 10 (monotonia).
  - `smoothPath` com um ponto devolve `M x y` sem `NaN`.
  - `areaChart({values:[1,1,1,1,1,5], labels:['06/26','07/26','08/26','09/26','10/26','11/26'], titles:[...], label:'Crescimento'})` contém `role="img"`, `aria-label="Crescimento"`, 6 `<title>`, `class="fc-now"` uma vez, os textos `06/26` e `11/26` e não contém `NaN`.
  - `areaChart` com `values` todos 0 devolve `''` (quem chama mostra o vazio).
  - `areaChart` escapa `<` em label e title.
- [ ] **Step 2:** `node --test test/fluid-chart.test.mjs` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `ui/fluid-chart.js`. Escala y com 10% de folga no topo, y=0 na base; área = `smoothPath` + `L` até a base + `Z`. `<defs><linearGradient id>` com id único por chamada (contador do módulo), de `currentColor` a 22% até 0%. O SVG usa `preserveAspectRatio="none"` só nos paths; os textos ficam fora do viewBox esticado (HTML posicionado embaixo, em `.fc-axis` com três `<span>`), para não deformar a fonte.
- [ ] **Step 4:** `node --test test/fluid-chart.test.mjs` → PASS.
- [ ] **Step 5:** Commit `feat(ui): gerador de curvas suaves para os gráficos`.

### Task 2: Tokens e superfície dos cartões

**Files:**
- Modify: `ui/tokens.css` (bloco claro ~linha 81-95; bloco escuro ~linha 159-164)
- Modify: `ui/graao.css` (`.surface` linha 213, `.metric` linha 220, `.dash-card` linha 407 e 1369-1377, `.g-enter` linhas 440-441 e 572-573)

**Interfaces:**
- Produces: `--g-card-ring`, `--g-card-drop`, `--g-card-shadow`, `--g-card-shadow-hover`; classe `.fc-*` (estilos da Task 1).

- [ ] **Step 1:** Em `tokens.css`: `--r-card:24px`; claro `--g-card-ring:inset 0 0 0 1px var(--g-line)`, `--g-card-drop:0 1px 1px rgba(15,17,20,.03),0 16px 32px -22px rgba(15,17,20,.28)`; escuro `--g-card-drop:0 1px 1px rgba(0,0,0,.35),0 18px 36px -22px rgba(0,0,0,.9)`; `--g-card-shadow:var(--g-card-ring),var(--g-card-drop)`; `--g-card-shadow-hover:var(--g-card-ring),0 2px 6px rgba(15,17,20,.06),0 26px 50px -24px rgba(15,17,20,.38)` (escuro com preto mais forte).
- [ ] **Step 2:** Em `graao.css`: `.surface`, `.dash-card` e `.metric` com `border-color:transparent; box-shadow:var(--g-card-shadow)`. Hover (`.metric:hover`, `.dash-card:not(.dash-element):hover`) com `transform:translateY(-2px); box-shadow:var(--g-card-shadow-hover)` e transição .45s `--ease-focus`. Manter o hover de cor de borda já existente trocado pelo anel na cor da marca: `--g-card-ring:inset 0 0 0 1px color-mix(in srgb,var(--cu-accent) 30%,var(--g-line))`. Estender `.g-enter` às filhas de `.metrics`, `.ag-two` e `.dashboard-grid` com atraso `calc(var(--i) * 40ms)` (máx. 8; `--i` posto pelo JS da Task 5).
- [ ] **Step 3:** Estilos `.fc-*`: linha 2px `stroke:var(--fc-color,var(--g-brand))`, `fill:none`, `stroke-linecap:round`; área `fill:url(#…)` com `color:var(--fc-color,var(--g-brand))`; `.fc-dot` r=3, invisível até hover/foco da coluna; `.fc-now` com `animation: fc-breathe 2.4s ease-in-out infinite` (escala 1↔1.6 e opacidade .35↔0 num halo); `.fc-draw .fc-line{stroke-dasharray:1;stroke-dashoffset:1;animation:fc-draw .9s var(--ease-focus) forwards}`; `.fc-draw .fc-area{opacity:0;animation:fc-fade .6s .3s forwards}`; `@media (prefers-reduced-motion:reduce)` zera tudo.
- [ ] **Step 4:** `node scripts/sync-public.mjs` e `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(ui): cartões com anel e sombra suave`.

### Task 3: Gráficos da agência em curva + KPI de destaque

**Files:**
- Modify: `ui/agency.js:357` ("Custo por dia"), `ui/agency.js:430-436` (KPIs e "Crescimento de subcontas"), `ui/agency.js:1280` (altura das barras, que deixa de existir para esses dois)
- Modify: `ui/agency.css:22-26`
- Test: `test/agency.test.mjs`

**Interfaces:**
- Consumes: `areaChart`, `sparkline` (Task 1).

- [ ] **Step 1: Teste** em `test/agency.test.mjs`, no padrão dos que já existem lá: o painel renderizado contém `class="fc-chart` em vez de `ag-colbar` no bloco de crescimento e o primeiro `.metric` tem `metric-hero` e um `fc-spark`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Trocar `.ag-chart` (crescimento) por `<div class="fc-chart" data-fc-key="ag-growth">${areaChart({ values: growth.map(g=>g.total), labels: growth.map(g=>mm/aa), titles: growth.map(g=>`${mm/aa}: ${g.total}`), label: 'Crescimento de subcontas' }) || empty}</div>`; mesma troca no "Custo por dia" com `formatUsd` no title, `data-fc-key="ag-ai-cost"`. O `metric()` do primeiro KPI recebe a classe `metric-hero` e, abaixo do número, `sparkline({ values: growth.map(g=>g.total), label: 'Subcontas por mês' })`. CSS `.metric-hero`: `background:color-mix(in srgb,var(--g-brand) 14%,var(--g-surface))`, anel `color-mix(in srgb,var(--g-brand) 34%,transparent)`, sparkline à direita embaixo.
- [ ] **Step 4:** Teste → PASS; `npm test` → PASS.
- [ ] **Step 5:** `sync-public`, commit `feat(agencia): crescimento e custo em curva, KPI de destaque`.

### Task 4: Tendência do painel da subconta em curva + medidores em pílula

**Files:**
- Modify: `ui/dashboard.js:132-146` (`trendChart`)
- Modify: `ui/dashboard.css` (`.dash-meter meter`, `.dash-funnel meter`, `.dash-trend svg`)
- Test: `test/dashboard.test.mjs` (criar, se não houver teste de `trendChart`; exportar `trendChart` só se preciso)

- [ ] **Step 1: Teste:** `trendChart(metric, { unit:'day', buckets:[{name:'01/11',value:2},{name:'02/11',value:0},{name:'03/11',value:5}] })` contém `fc-chart`, o total "7" e três `<title>`; com tudo zero, contém "Nenhum dado no período".
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** O corpo de `trendChart` mantém `.dash-trend-total` e troca o `<svg>` de barras por `<div class="fc-chart" data-fc-key="dash:${metric.kind}">${areaChart({...label: metric.title})}</div>`. Medidores: `height:8px; border-radius:999px` na barra e no preenchimento (`::-webkit-meter-bar`, `::-webkit-meter-optimum-value`, `::-moz-meter-bar`), com a cor de `--dash-meter`.
- [ ] **Step 4:** Teste → PASS; `npm test` → PASS.
- [ ] **Step 5:** `sync-public`, commit `feat(painel): tendência em curva e medidores em pílula`.

### Task 5: Movimento (desenho uma vez por chave, cascata)

**Files:**
- Modify: `ui/graao.js` (`enhance`, linha ~1104; `run`, linha ~1196)

- [ ] **Step 1:** Em `enhance`, `fresh('.fc-chart', n => …)`: guarda as chaves já desenhadas num `Set` (`drawn`), limpo junto com `resetCountUps()` no `hashchange` de rota. Na primeira vez da chave, quando o gráfico entra na tela (`IntersectionObserver`, threshold .3), põe `.fc-draw` nele; se `reduce`, não põe nada.
- [ ] **Step 2:** No `run`, ao aplicar `g-enter`, numerar as filhas de `.metrics`, `.ag-two` e `.dashboard-grid` dentro da página com `style.setProperty('--i', idx)` (máx. 8).
- [ ] **Step 3:** Medidores crescendo: `.g-enter .dash-meter meter` com `animation: fc-grow .7s var(--ease-focus) both` (`transform-origin:left; scaleX 0→1`).
- [ ] **Step 4:** `npm test` → PASS. Verificação no navegador (Task 6).
- [ ] **Step 5:** `sync-public`, commit `feat(ui): curvas se desenham e cartões entram em cascata`.

### Task 6: Verificação, documentação e PR

- [ ] **Step 1:** Com o servidor `graao-fluida` (porta 4501, Agência Demo), capturar via `/browse` o painel da agência e o da subconta em escuro, claro e 390px. Conferir: sem erro no console, curvas desenhando, destaque visível, nada cortado no celular, alto contraste ok.
- [ ] **Step 2:** Artigo `docs-site/src/content/docs/relatorios/paineis.mdx` seguindo o `_modelo.mdx`; linha `### 2026-11-29 · Painéis com gráficos em curva` no topo de `comece-aqui/novidades.mdx`; prints com `npm run docs:midia -- enviar <pasta> relatorios paineis` e `-- verificar`; `npm run docs:secoes`; marcar em `docs-site/cobertura.json`; `npm run docs:test`.
- [ ] **Step 3:** `npm test`, `npm run lint` → PASS.
- [ ] **Step 4:** Push e PR com as capturas de antes e depois.
