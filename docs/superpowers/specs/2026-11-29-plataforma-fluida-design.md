# Visual fluido em toda a plataforma

**Data:** 2026-11-29 · **Aprovado por:** usuário ("Aprovo, pode fazer")

## Por quê
PR #16 trouxe o visual fluido (inspirado, sem copiar, no template Talmo Planner) só para os painéis. O usuário pediu o mesmo visual no resto da plataforma, para dar uma personalidade única ao graao.

## O que já existia
Abas em pílula, botões em pílula, busca em pílula com `Ctrl K`, botões redondos no topo, barra lateral flutuante arredondada e cartões com `--r-card` e `--g-card-shadow`.

## O que muda (só CSS, em `ui/liquid-glass.css`)
1. **Menu lateral:** o item aberto vira uma pílula cheia de `--g-brand-fill` com texto e ícone em `--g-brand-on`. No menu recolhido, vira um círculo.
2. **Tabela de registros (`.bui-rec`):** sem traço vertical entre colunas, tags `.bui-rec-tag` em pílula, cartão com `--r-card` e `--g-card-shadow`.
3. **Campos:** `input`, `select`, `textarea`, `.g-select-trigger` e `.phone-combo` com `--r-group` (16px). O foco continua no anel `--g-focus`.
4. **Cartões:** `.deal` (pipeline) e `.choice` com `--g-card-shadow`. Ao passar o mouse, sobem 2px e ganham `--g-card-shadow-hover`. Com movimento reduzido, a subida é desligada.
5. **Filtros pequenos:** já usam `.g-utabs` em pílula, então nada muda.
6. **Títulos:** `.page-head h1::after` desenha um traço de 28×4px em `--g-brand-fill`.

## Fora do escopo
- Trocar a barra lateral por uma navegação no topo.
- Mudar a estrutura de qualquer tela.
- Copiar código, imagem ou texto do template.

## Abordagens
- **Escolhida:** regras finais em `liquid-glass.css`, a última folha carregada. É uma mudança pequena, fácil de reverter e vale para todos os módulos.
- **Descartada:** editar a folha de cada módulo. É mais arriscado e mais longo, e o resultado visual seria o mesmo.

## Verificação
- `test/plataforma-fluida.test.mjs`
- Capturas no tema escuro e no claro a 1440px, e no celular a 390px, sem rolagem horizontal.
