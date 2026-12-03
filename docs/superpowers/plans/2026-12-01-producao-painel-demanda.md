# Painel da demanda em duas colunas — plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhar.

**Objetivo:** reorganizar o painel da demanda da Produção em duas colunas, com:
- trabalho à esquerda e propriedades à direita, salvando por campo;
- etapas do fluxo no cabeçalho;
- uma barra de ação fixa com Avançar.

**Arquitetura:**
- **HTML:** sai de funções puras em `ui/production.js`, testadas sem DOM.
- **Estado de edição:** fica em `view.panel`, que guarda o modo de edição do briefing, os rascunhos, o "Ver tudo" e o "Salvo". O estado entra no HTML por `opts.panel`.
- **Ouvintes:** os de `installProduction` são estendidos; nenhum tipo de evento ganha um segundo ouvinte.
- **Servidor:** não muda.

**Stack:** JS puro (ES modules), CSS, `node:test`, Playwright (roteiros de prints), Starlight (docs).

**Spec:** `docs/superpowers/specs/2026-12-01-producao-painel-demanda-design.md`

## Restrições globais

- Textos em português do Brasil, "o graao" no masculino.
- Cores: laranja `#FF6B1A`, brasa `#C2410C`, neon `#1FE5F0`. Cinzas neutros nos dois temas.
- Um único botão `primary` no painel: "Avançar para X". Os outros são `secondary`, `icon-btn` ou `danger`.
- `public/` é espelho de `ui/`: rode `node scripts/sync-public.mjs` depois de mexer em `ui/` e confira com `--check`.
- O servidor e os comandos (`demand-save`, `demand-move`, `demand-comment`, `demand-checklist`, `demand-delete`) não mudam.
- O mapa `people` vai sempre inteiro no `demand-save`. Trocar o dono só pelo dono atual ou por um administrador.
- Ficam como estão: `data-pd-move`, `data-from`, `data-to`, `data-pd-move-to`, `data-pd-edit-post`, `data-pd-act="recreate-post|check-remove|file-remove|delete"`, `data-pd-check`, `data-pd-checklist`, `data-pd-file`, `data-pd-comment` e `#pd-check-text`.
- O teste falso de `document` guarda um ouvinte por tipo: estenda os ouvintes que já existem (click, change, input, keydown, submit). `focusout` é tipo novo e pode ganhar o seu.
- Prints só da Agência Demo local. `reports/`, `research_notes/` e `docs/google-verificacao/` não entram em commit.
- Commit e push só quando a pessoa pedir.

## Pontos de atenção na revisão

1. **Texto em andamento e redesenho:** se a tela redesenha (checklist marcado, mudança de outra pessoa) enquanto alguém digita o briefing ou um comentário, o texto continua lá. Os testes estão nas Tarefas 3 e 4.
2. **Salvar que falha** (o planejador recusa a data, título vazio): aparece a mensagem e o campo volta ao valor gravado. Teste na Tarefa 2.
3. **Quem não pode trocar o dono:** vê o nome como texto, mas troca a pessoa por etapa normalmente. Teste na Tarefa 2.
4. **Esc** no título ou no briefing em edição cancela só a edição. Fora deles, fecha o painel. Teste na Tarefa 3.
5. **Fluxo removido** (`flow` indefinido) e fluxo com 7 ou mais etapas: o painel abre sem erro e as etapas rolam de lado. O teste está na Tarefa 1 e a conferência visual na Tarefa 5.

---

### Task 1: cabeçalho com etapas e barra de ação

**Arquivos:**
- Modificar: `ui/production.js` (`movesHtml`, `demandPanelHtml`)
- Teste: `test/production-ui.test.mjs`

**Interfaces:**
- Produz `stepsHtml(flow, demand) -> string`:
  - um `<ol class="pd-steps">` com um `<li>` por etapa;
  - a etapa atual com `aria-current="step"` e classe `is-current`;
  - as anteriores com classe `is-done` e `icon('check', 13)`.
- Produz `actionBarHtml(demand, flow, people, nowMs, zone, me) -> string`: um `<div class="pd-actionbar">` com
  - `.pd-turn`: "Sua vez" quando `turnPerson(...) === me`, senão "Vez de <b>Nome</b>";
  - "Prazo da etapa dd/mm/aaaa hh:mm" e o selo `Atrasada` quando `isLate`;
  - o `movesHtml` reescrito: o select "Mover para" vira compacto, com `aria-label="Mover para outra etapa"` e primeira opção "Mover para…".
- `demandPanelHtml` passa a ter, no `<header class="pd-panel-head">`:
  - a linha `código · fluxo` com o botão Fechar;
  - o campo de título (só o markup, sem ouvinte: `<input class="pd-title-input" data-pd-prop="title" data-saved="<título>" aria-label="Título da demanda" maxlength="200" required>`);
  - `stepsHtml` e `actionBarHtml`.
  - O `<aside>` troca `aria-labelledby` por `aria-label="<título>"`.
  - Sai o selo de fase e sai o `dl.pd-facts`.

- [ ] **Passo 1: escrever os testes que falham.** Teste `Painel: etapas do fluxo e barra de ação`:

```js
const html = demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'u1' });
assert.match(html, /<li[^>]*class="[^"]*is-current[^"]*"[^>]*aria-current="step"[^>]*>[\s\S]*?Redação/);
assert.equal(count(html, 'aria-current="step"'), 1);
assert.match(html, /<li[^>]*class="[^"]*is-done[^"]*"[^>]*>[\s\S]*?Pauta/);
assert.match(html, /Sua vez/);
assert.doesNotMatch(demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'owner' }), /Sua vez/);
assert.match(demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'owner' }), /Vez de <b>Bia Lima<\/b>/);
assert.doesNotMatch(html, /pd-facts/);
assert.match(html, /data-pd-prop="title"[^>]*value="Post de Natal"|value="Post de Natal"[^>]*data-pd-prop="title"/);
// Atrasada na barra: prazo da etapa no passado.
assert.match(demandPanelHtml(demand({ due: '2027-11-20T13:00:00.000Z' }), postFlow, post, people, now, zone), /pd-actionbar[\s\S]*Atrasada/);
// Fluxo removido: abre sem erro, sem etapas.
const orphan = demandPanelHtml(demand({ flowId: 'sumiu' }), undefined, null, people, now, zone);
assert.match(orphan, /Fluxo removido/);
assert.equal(count(orphan, 'aria-current="step"'), 0);
```

Confira os ids e nomes das etapas de `presetFlows()` (`ui/production-data.js`) antes de fixar "Pauta" e "Redação".

- [ ] **Passo 2: rodar e ver falhar.** `node --test test/production-ui.test.mjs`. Esperado: FAIL em `Painel: etapas do fluxo e barra de ação`.
- [ ] **Passo 3: implementar** `stepsHtml`, `actionBarHtml` e o novo cabeçalho em `ui/production.js`. Os testes antigos do painel (`Painel: botões levam data-from…`, o de escape e o do checklist) têm que continuar passando sem mudança.
- [ ] **Passo 4: rodar e ver passar.** `node --test test/production-ui.test.mjs`. Esperado: tudo PASS.

### Task 2: coluna das propriedades com salvamento por campo

**Arquivos:**
- Modificar: `ui/production.js` (`demandPanelHtml`, `productionScreen`, `installProduction`)
- Teste: `test/production-ui.test.mjs`

**Interfaces:**
- Consome: o `data-pd-prop="title"` da Tarefa 1.
- Produz `propsHtml(demand, flow, people, zone, o) -> string`: um `<aside class="pd-props" aria-label="Propriedades">` com
  - o campo de data: `<input type="datetime-local" data-pd-prop="due" data-saved="<wallValue>">`, com rótulo "Publicação" ou "Entrega";
  - o dono: `<select data-pd-prop="owner">` quando `o.admin || o.me === demand.owner`, senão `<p class="pd-prop-text" title="Só o dono ou um administrador troca">Nome</p>`;
  - um `<select data-pd-prop="people" name="person:<stepId>">` por etapa fora da fase `done`, com "prazo dd/mm" no rótulo. A linha da etapa atual tem `is-current`;
  - o botão `data-pd-act="delete"` no pé da coluna, quando pode.
- Cada rótulo tem `<span class="pd-saved" aria-live="polite" data-pd-saved="<campo>">`, que mostra "Salvo" quando `o.panel.saved === campo`.
- Produz o estado `view.panel = { id, saved, briefingEdit, briefingDraft, commentDraft, activityAll }`.
  - `productionScreen` reinicia esse estado quando `c.demandId` muda e o passa como `opts.panel`.
- Produz `saveProp(el)` dentro de `installProduction`:
  - **title e owner:** manda `{ [campo]: el.value }`.
  - **due:** manda `{ due: fromWall(el.value, zoneOf(c)) }`.
  - **people:** manda `{ people }`, lido de todos os `select[data-pd-prop="people"]` do painel, só com os valores preenchidos.
  - Não manda nada quando `el.value === el.dataset.saved`. Isso vale para title e due.
  - **Sucesso:** `view.panel.saved = campo`, `render()` e, depois de 2000 ms, limpa o campo e chama `render()` se ainda for o mesmo.
  - **Erro:** `await fail(error)` e `render()`, para o campo voltar ao valor gravado.
- **Quem dispara:**
  - `change` dispara title, owner e people.
  - `focusout` dispara due. O `change` de `datetime-local` dispara a cada parte digitada.
  - Enter no `keydown` dispara due e title.
- Sai: o `form[data-pd-edit]` ("Dados da demanda", "Salvar alterações") e o ramo `[data-pd-edit]` do submit.

- [ ] **Passo 1: escrever os testes que falham.**

Teste `Painel: propriedades salvam por campo, sem Salvar alterações`:

```js
const html = demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'owner' });
assert.doesNotMatch(html, /data-pd-edit=|Salvar alterações/);
assert.match(html, /<select[^>]*data-pd-prop="owner"/);
assert.match(html, /type="datetime-local"[^>]*data-pd-prop="due"[^>]*data-saved="2027-12-15T10:00"|data-pd-prop="due"[^>]*data-saved="2027-12-15T10:00"/);
const nonDone = postFlow.steps.filter(s => s.phase !== 'done').length;
assert.equal(count(html, 'data-pd-prop="people"'), nonDone);
const other = demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'u1' });
assert.doesNotMatch(other, /data-pd-prop="owner"/);
assert.match(other, /pd-prop-text[^>]*>Dona Ana/);
assert.doesNotMatch(other, /data-pd-act="delete"/);
assert.match(demandPanelHtml(demand(), postFlow, post, people, now, zone, { me: 'owner', panel: { saved: 'owner' } }), /data-pd-saved="owner"[^>]*>Salvo/);
```

Teste `Painel: salvar um campo manda só ele; people vai inteiro; erro volta o valor`:
- Usa o mesmo padrão de `document`/`location` falsos do teste de Planejar o mês.
- `c.demandId = 'd1'`, `c.s.demands = [demand()]`.
- Os casos:
  - `handlers.change` num select falso de owner (`{ value: 'u1', dataset: { pdProp: 'owner' }, matches: s => s.includes('data-pd-prop'), closest: () => panel }`): `sent.at(-1)` vale `{ type: 'demand-save', id: 'd1', data: { owner: 'u1' } }`.
  - `handlers.change` num select de people, com `panel.querySelectorAll` devolvendo dois selects (`person:post-redacao` = `u1` e `person:post-design` = `''`): `data` vale `{ people: { 'post-redacao': 'u1' } }`.
  - `handlers.focusout` num due com `value === dataset.saved`: nada é mandado.
  - `mutate` jogando `Error('Data recusada')`: a mensagem vai para `flash` como erro e `render` é chamado.

- [ ] **Passo 2: rodar e ver falhar.** `node --test test/production-ui.test.mjs`. Esperado: FAIL nos dois testes novos.
- [ ] **Passo 3: implementar** `propsHtml`, `view.panel`, `saveProp` e os gatilhos (`change`, `focusout`, Enter). Remova o formulário de edição e o ramo do submit.
- [ ] **Passo 4: rodar e ver passar.** `node --test test/production-ui.test.mjs`. Esperado: PASS.

### Task 3: briefing em modo leitura, edição com rascunho e Esc

**Arquivos:**
- Modificar: `ui/production.js`
- Teste: `test/production-ui.test.mjs`

**Interfaces:**
- Consome: `view.panel` e `opts.panel` da Tarefa 2.
- Produz `briefingHtml(demand, panel) -> string`, uma `<section class="pd-section pd-briefing">`:
  - **Leitura:** `<div class="pd-text">` com o texto escapado e `<button data-pd-act="briefing-edit" class="secondary">Editar</button>`.
  - **Sem texto:** "Sem briefing ainda." e o botão "Escrever briefing" (mesmo `data-pd-act`).
  - **Edição** (`panel.briefingEdit`): `<form data-pd-briefing="<id>">` com `<textarea id="pd-briefing-text" name="briefing" maxlength="5000">rascunho</textarea>`, "Salvar" (`secondary`), `<button type="button" data-pd-act="briefing-cancel">Cancelar</button>` e `.form-status`.
- **Ouvintes:**
  - **Clicar** em `briefing-edit`: põe `briefingEdit = true` e `briefingDraft = demand.briefing`, chama `render()` e foca `#pd-briefing-text`.
  - **Clicar** em `briefing-cancel`: zera o estado e chama `render()`.
  - **Digitar** (`input`) em `#pd-briefing-text`: guarda em `briefingDraft`.
  - **Enviar** (`submit`) `[data-pd-briefing]`: manda `demand-save { briefing }`.
    - Sucesso: zera o estado e chama `render()`.
    - Erro: a mensagem vai para o `.form-status` e a edição continua.
  - **Esc** (`keydown`):
    - Num `[data-pd-prop="title"]`: volta para `dataset.saved` e tira o foco, sem fechar o painel.
    - Dentro de `[data-pd-briefing]`: cancela a edição, sem fechar.
    - Fora desses dois: fecha, como hoje.

- [ ] **Passo 1: escrever os testes que falham.**

Teste `Painel: briefing em leitura e em edição com rascunho`:

```js
const read = demandPanelHtml(demand({ briefing: 'Linha 1\n<b>2</b>' }), postFlow, post, people, now, zone);
assert.match(read, /pd-briefing[\s\S]*Linha 1\n&lt;b&gt;2/);
assert.match(read, /data-pd-act="briefing-edit"[^>]*>Editar/);
assert.doesNotMatch(read, /data-pd-briefing=/);
assert.match(demandPanelHtml(demand(), postFlow, post, people, now, zone), /Sem briefing ainda\.[\s\S]*Escrever briefing/);
const editing = demandPanelHtml(demand({ briefing: 'gravado' }), postFlow, post, people, now, zone, { panel: { briefingEdit: true, briefingDraft: 'digitando' } });
assert.match(editing, /<textarea[^>]*id="pd-briefing-text"[^>]*>digitando<\/textarea>/);
```

Teste `Painel: Esc no título e no briefing não fecha o painel`:
- Esc com alvo `{ matches: s => s.includes('data-pd-prop="title"'), dataset: { saved: 'A' }, value: 'B', blur() {} }`: `location.hash` continua `#production/d1` e `value === 'A'`.
- Esc com alvo sem esses seletores: `location.hash` vira `#production`.

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar** `briefingHtml` e os ouvintes.
- [ ] **Passo 4: rodar e ver passar.** `node --test test/production-ui.test.mjs`.

### Task 4: Atividade (comentários e histórico juntos) e anexar recolhido

**Arquivos:**
- Modificar: `ui/production.js`
- Teste: `test/production-ui.test.mjs`

**Interfaces:**
- Produz `activityHtml(demand, flow, people, zone, panel) -> string`, uma `<section class="pd-section pd-activity">`:
  - O `form[data-pd-comment]` fica no topo, com o `#pd-comment-text` preenchido por `panel.commentDraft`.
  - Depois vem um `<ol class="pd-feed">` que junta `comments` (`<li class="pd-feed-comment">`, com nome, data, selo Cliente quando `source === 'client'` e texto em `.pd-text`) e `history` (`<li class="pd-feed-event">`, com nome, data, "De → Para" e a nota).
  - A ordem é por `at`, do mais novo para o mais antigo.
  - Mostra os 20 primeiros. Com mais, mostra `<button data-pd-act="activity-all">Ver tudo (N)</button>`; com `panel.activityAll`, mostra todos.
  - Vazio: "Nenhuma atividade."
- O formulário de arquivos vai para dentro de `<details class="pd-attach"><summary>Anexar arquivo</summary>…</details>`.
- **Ouvintes:**
  - `input` em `#pd-comment-text` guarda `commentDraft`.
  - O submit de comentário, quando dá certo, zera `commentDraft`.
  - O clique em `activity-all` põe `activityAll = true` e chama `render()`.
- Saem as seções `.pd-comments` e `.pd-history`.

- [ ] **Passo 1: escrever os testes que falham.** Teste `Painel: atividade junta comentários e histórico, do mais novo para o mais antigo`:

```js
const comments = [{ id: 'c1', by: 'u1', at: '2027-12-01T10:00:00.000Z', text: 'Oi', source: 'team' }, { id: 'c2', by: 'u1', at: '2027-12-01T12:00:00.000Z', text: 'Do cliente', source: 'client' }];
const history = [{ at: '2027-12-01T11:00:00.000Z', by: 'owner', from: 'post-pauta', to: 'post-redacao', note: '' }];
const html = demandPanelHtml(demand({ comments, history }), postFlow, post, people, now, zone, { panel: { commentDraft: 'rascunho' } });
assert.ok(html.indexOf('Do cliente') < html.indexOf('pd-feed-event') && html.indexOf('pd-feed-event') < html.indexOf('>Oi<'));
assert.match(html, /pd-feed-comment[\s\S]*Cliente/);
assert.match(html, /id="pd-comment-text"[^>]*>rascunho<\/textarea>/);
assert.doesNotMatch(html, /pd-history|pd-comments/);
assert.match(html, /<details class="pd-attach">[\s\S]*data-pd-file="d1"/);
const many = Array.from({ length: 25 }, (_, i) => ({ id: `c${i}`, by: 'u1', at: new Date(now - i * 6e4).toISOString(), text: `n${i}`, source: 'team' }));
assert.match(demandPanelHtml(demand({ comments: many }), postFlow, post, people, now, zone), /data-pd-act="activity-all"[^>]*>Ver tudo \(25\)/);
assert.equal(count(demandPanelHtml(demand({ comments: many }), postFlow, post, people, now, zone, { panel: { activityAll: true } }), 'pd-feed-comment'), 25);
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar** `activityHtml`, o `<details>` de anexar e os ouvintes.
- [ ] **Passo 4: rodar e ver passar.** Depois rode a suíte toda, `npm test`. Esperado: tudo PASS.

### Task 5: layout em duas colunas e conferência na tela

**Arquivos:**
- Modificar: `ui/production.css` (bloco "Painel da demanda", linhas ~105–164)
- Modificar: `ui/production.js` (envolver o corpo em `<div class="pd-panel-grid"><div class="pd-work">…</div>${propsHtml}</div>`)
- Gerado: `public/production.js`, `public/production.css` (sync)

**Valores fixados pela spec:**

| Largura da tela | `.pd-panel` | Corpo |
|---|---|---|
| ≥ 1024px | `width: min(960px, calc(100vw - 48px))` | `.pd-panel-grid { grid-template-columns: minmax(0,1fr) 260px }`. `.pd-props` com fundo `var(--g-surface-2)` e linha à esquerda; as duas colunas rolam juntas dentro de `.pd-panel-body` |
| 721–1023px | `width: min(640px, 100vw)` | Uma coluna, `.pd-props` depois de `.pd-work` |
| ≤ 720px | Tela cheia, como hoje | Uma coluna |

**Os outros elementos:**
- **Cabeçalho:** não rola; fica fora de `.pd-panel-body`.
- **Etapas:** `.pd-steps` com `display:flex; flex-wrap:nowrap; overflow-x:auto`.
  - A etapa atual tem `border:1.5px solid #FF6B1A`.
  - As anteriores usam `var(--g-dim)`.
- **Barra de ação:** `.pd-actionbar` com fundo `var(--g-surface-2)` e `flex-wrap: wrap`.
- **Título:** `.pd-title-input` sem borda até `:hover` ou `:focus`, com `font-size:18px; font-weight:700`.
- **Selects das propriedades:** compactos, com `width:100%`.
- **Limpeza:** apague o CSS sem uso (`.pd-facts`, `.pd-edit`, `.pd-people` fieldset, `.pd-comments`, `.pd-history`, `.pd-moves label`).

- [ ] **Passo 1: implementar** o CSS e o envoltório. Depois rode `node scripts/sync-public.mjs` e `node scripts/sync-public.mjs --check` (esperado: sem diferença).
- [ ] **Passo 2: subir o servidor local** com `preview_start` `graao-producao-checklist` (reinicie se já estiver rodando) e abrir uma demanda do fluxo de post e uma avulsa.
- [ ] **Passo 3: conferir, com prints,** cada cenário abaixo:
  - desktop 1440×900, nos temas escuro e claro;
  - 900px de largura;
  - celular (preset `mobile`);
  - título longo;
  - fluxo com 7 etapas;
  - sem erros no console.
- [ ] **Passo 4: testar na tela cada salvamento:**
  - trocar o dono: aparece "Salvo";
  - trocar pessoa por etapa;
  - mudar a data e sair do campo;
  - editar o briefing e marcar um item do checklist no meio: o rascunho continua;
  - comentar;
  - "Ver tudo";
  - Esc no título.
- [ ] **Passo 5: rodar a suíte inteira** com `npm test`. Esperado: tudo PASS. Depois, `npx biome check ui/production.js`: sem avisos novos nas linhas mexidas.

### Task 6: documentação no mesmo PR

**Arquivos:**
- Modificar: `docs-site/roteiros/producao.mjs` (passo `painel-da-demanda`: `destacar: '.pd-panel .pd-actionbar'`; passo `checklist` segue igual)
- Modificar: `docs-site/src/content/docs/marketing/producao.mdx` (o passo do painel descreve as duas colunas, o salvamento por campo, o briefing com Editar e a Atividade; o FAQ ganha "Preciso salvar depois de mudar a data ou as pessoas?")
- Modificar: `docs-site/src/content/docs/comece-aqui/novidades.mdx` (no topo: `### 2026-12-01 · Painel da demanda reorganizado`, uma frase e o link `/marketing/producao/`)

- [ ] **Passo 1: gerar os prints** com `cd docs-site && node roteiros/capturar.mjs roteiros/producao.mjs`. O servidor local precisa estar no ar; prints só da Agência Demo.
- [ ] **Passo 2: enviar os prints e conferir.** `node --env-file="D:/meus documentos/graao.com/.env.local" docs-site/scripts/midia.mjs enviar <pasta dos prints> marketing producao`, depois `… midia.mjs verificar`. Esperado: as referências `<Print src>` atualizadas no `.mdx`.
- [ ] **Passo 3: editar o texto** do artigo e das novidades.
- [ ] **Passo 4: conferir os docs.** `npm run docs:build`, depois `node --test docs-site/test/`. Esperado: build ok e testes PASS.
- [ ] **Passo 5: commit e PR, só quando a pessoa pedir.**
  - Mensagem: `feat(producao): painel da demanda em duas colunas, com salvamento por campo`.
  - O commit inclui a spec e este plano.
  - Termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
