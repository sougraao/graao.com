# Comunidade nostálgica (etapa 1) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o dono da comunidade escolhe entre o estilo Moderno e o Nostálgico, com tema de realce, estampa, fórum por tópicos, ficha, sorte do dia, comunidades relacionadas e depoimentos sobre a comunidade, sem mudar nada nas comunidades já salvas.

**Architecture:** as mesmas telas de hoje ganham uma marca de estilo na raiz (`data-style`, `data-pattern`) e peças novas em dois arquivos de UI (`portal-community-forum.js`, `portal-community-personality.js`). A configuração nova entra em `communityConfig` com o padrão `pick`; os depoimentos ficam no documento `community-<workspace>` (`data.testimonials`) com as regras num módulo próprio (`community-testimonials.mjs`). Nada novo no banco.

**Tech Stack:** Node ESM (`server.mjs`), front-end em JS puro com módulos ES e templates de string (`ui/`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-comunidade-nostalgica-perfil-unico-design.md` (seção "Etapa 1").

## Global Constraints

- Nada de marca Orkut: nem nome, nem logotipo, nem o rosa "orkut" como identidade.
- Comunidades salvas antes leem como hoje: `style` `modern`, discussão em feed, estampa `none`, sorte desligada, aba Depoimentos **oculta**, blocos novos sem conteúdo não aparecem.
- Configuração nova só pelo padrão `pick` de `communityConfig` (`d[key] === undefined ? prior[key] : d[key]`).
- Valores fora da lista (`style`, `pattern`, `discussionLayout`, `category`) viram o padrão, sem erro.
- Sorte do dia: até 60 frases de até 140 caracteres; lista vazia usa as 30 prontas.
- Relacionadas: até 6 ids de comunidades da mesma subconta, nunca a própria; mostra só as ativas.
- Depoimento: até 600 caracteres, um por membro, editar volta a `pending`; não dá pontos.
- Visitante vê até 3 depoimentos aprovados, só texto e primeiro nome, sem foto.
- Todo principal e realce dos temas novos leem com o seu texto em 4,5:1.
- Arquivo novo em `ui/` entra na lista de estáticos do `server.mjs` (linha 216), senão dá 404.
- `ui/` é a fonte; `public/` é atualizado só por `node scripts/sync-public.mjs`, nunca copiado por cima de `ui/`.
- Textos novos do admin entram em `ui/locales/es.js` (chave = frase em português).
- Trabalho num branch novo a partir de `origin/main`, em worktree; o checkout principal tem trabalho de outro assunto.
- Documentação no mesmo PR (regras do `CLAUDE.md`), prints só da Agência Demo local.
- Mensagens de erro e textos ao usuário em português do Brasil; "o graao" no masculino.

## Review Focus

1. **Comunidade salva antes desta mudança, nunca reeditada:** abre igual a hoje (Moderno, feed, sem aba Depoimentos visível, sem blocos vazios). Teste nas Tarefas 2 e 6.
2. **Comunidade relacionada apagada ou desativada depois:** salvar a outra (por exemplo, só o nome) não falha, e o bloco não mostra a desativada. Teste nas Tarefas 2 e 3.
3. **Link compartilhado de uma publicação (`?comunidade=<id>#post-<id>`) numa comunidade em fórum:** abre o tópico, não a lista. Teste na Tarefa 5.
4. **Tópico antigo com resposta nova, fora das 100 publicações mais recentes:** aparece no fórum (o servidor ordena pela última atividade antes de cortar em 100). Teste na Tarefa 3.
5. **Sorte do dia perto da meia-noite:** às 23h30 de São Paulo (02h30 UTC do dia seguinte) a frase é a do dia de São Paulo. Teste na Tarefa 2.

---

### Task 0: Branch, worktree e documentos

**Files:**
- Create: worktree `.claude/worktrees/comunidade-nostalgica`, branch `feat/comunidade-nostalgica`
- Copy: o desenho e este plano para dentro do worktree

- [ ] **Step 1: Criar o worktree a partir de `origin/main`**

```powershell
git fetch origin main
git worktree add .claude/worktrees/comunidade-nostalgica -b feat/comunidade-nostalgica origin/main
New-Item -ItemType Junction -Path ".claude/worktrees/comunidade-nostalgica/node_modules" -Target "D:\meus documentos\graao.com\node_modules"
```

Ao remover o worktree no fim, apague a junção `node_modules` antes do `git worktree remove --force` e confira que o `node_modules` principal continua cheio.

- [ ] **Step 2: Copiar o desenho e o plano, trocar o status do desenho para "aprovado"**

Copie `docs/superpowers/specs/2026-12-08-comunidade-nostalgica-perfil-unico-design.md` e `docs/superpowers/plans/2026-12-08-comunidade-nostalgica-etapa1.md` do checkout principal para os mesmos caminhos no worktree. Na linha 3 do desenho, `Status: aguardando aprovação` vira `Status: aprovado`.

- [ ] **Step 3: Rodar a suíte de base**

Run: `npm test` (no worktree)
Expected: todos passam (é o `origin/main`).

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-08-comunidade-nostalgica-perfil-unico-design.md docs/superpowers/plans/2026-12-08-comunidade-nostalgica-etapa1.md
git commit -m "Desenho e plano da comunidade nostálgica (etapa 1)"
```

---

### Task 1: Token "Realce" e três temas novos

**Files:**
- Modify: `ui/community-data.js:5-80` (tokens, presets, `themeStyle`, `themeMode`, `cleanTheme`)
- Create: `test/community-personality.test.mjs`

**Interfaces:**
- Produces:
  - `themeTokens` ganha `['accent', 'Realce']` logo depois de `['tertiary', 'Destaque']` (10 tokens).
  - Todo preset ganha `accent`; nos 12 de hoje, `accent` = o próprio `primary`.
  - Presets novos, inseridos depois de `marfim` (antes dos escuros), com estes tokens exatos:
    - `ceu` "Céu": onPrimary `#ffffff`, primary `#3b6fc4`, accent `#d6336c`, background `#eef3fb`, tertiary `#dde8f7`, font `#14213d`, sidebar `#ffffff`, surface `#ffffff`, border `#d5e0f0`, error `#c81e4b`
    - `lavanda` "Lavanda": onPrimary `#ffffff`, primary `#6d5bd0`, accent `#c2410c`, background `#f4f2fc`, tertiary `#e8e4fa`, font `#1f1a3a`, sidebar `#ffffff`, surface `#ffffff`, border `#e0dbf3`, error `#c81e4b`
    - `menta` "Menta": onPrimary `#ffffff`, primary `#0f766e`, accent `#c8442f`, background `#eff8f6`, tertiary `#d9f0eb`, font `#0f2a26`, sidebar `#ffffff`, surface `#ffffff`, border `#d2e6e1`, error `#c81e4b`
    - Decisão: o desenho cita o rosa `#e0408a` para o Céu, mas ele lê 3,99:1 com texto branco; `#d6336c` mantém o rosa e lê 4,62:1.
  - `accentOf(theme) -> '#rrggbb'`: `theme.tokens.accent` válido; senão `theme.tokens.primary` válido; senão o `accent` do preset; senão o do Padrão.
  - `themeStyle(theme)` passa a emitir `--cm-accent` (por `accentOf`) e, no fim, `--cm-onAccent:<textOn(accent)>`.
  - `cleanTheme(input)`: sem `accent` na entrada, `tokens.accent` = o `primary` já limpo.
  - `themeMode(theme, mode)` no modo derivado: `accent = readable(accentOf(theme), dark ? '#ffffff' : '#000000', dark ? base.background : base.surface)`.
  - `themeFromColor(color)` (cores do app móvel): `accent` = a cor escolhida, como o `primary`.

- [ ] **Step 1: Escrever os testes que falham** (`test/community-personality.test.mjs`)

```js
test('Realce: old presets use their primary, saved themes fall back to their own primary', () => {
  for (const row of themePresets.filter(p => !['ceu', 'lavanda', 'menta'].includes(p.id))) assert.equal(row.tokens.accent, row.tokens.primary, row.id);
  assert.match(themeStyle({ preset: 'custom', tokens: { primary: '#123456' } }), /--cm-accent:#123456/);
  assert.equal(cleanTheme({ preset: 'custom', tokens: { primary: '#0e7490' } }).theme.tokens.accent, '#0e7490');
  assert.match(themeStyle({ preset: 'oceano', tokens: { ...themePresets.find(p => p.id === 'oceano').tokens, accent: undefined } }), /--cm-accent:#0e7490/);
  assert.match(themeStyle(themePresets.find(p => p.id === 'ceu')), /--cm-onAccent:#ffffff/);
  assert.equal(themeFromColor('#0e7490').tokens.accent, '#0e7490');
});

test('New presets read with their text (WCAG 4.5:1)', () => {
  for (const id of ['ceu', 'lavanda', 'menta']) {
    const t = themePresets.find(p => p.id === id).tokens;
    const onAccent = themeStyle({ preset: id, tokens: t }).match(/--cm-onAccent:(#[0-9a-f]{6})/)[1];
    for (const [a, b] of [[t.primary, t.onPrimary], [t.accent, onAccent], [t.accent, t.surface], [t.font, t.background], [t.font, t.surface]]) assert.ok(contrast(a, b) >= 4.5, `${id} ${a}/${b}`);
  }
});

test('Dark mode keeps the accent readable', () => {
  const dark = themeMode(themePresets.find(p => p.id === 'ceu'), 'dark');
  assert.ok(contrast(dark.tokens.accent, '#111111') >= 4.5);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/community-personality.test.mjs`
Expected: FAIL (`accent` indefinido, presets novos ausentes).

- [ ] **Step 3: Implementar em `ui/community-data.js`** conforme o bloco Interfaces. `accentOf` é exportado; `textOn` continua interno.

- [ ] **Step 4: Rodar os testes de tema**

Run: `node --test test/community-personality.test.mjs test/community-theme-mode.test.mjs test/community-settings.test.mjs test/mobile-home.test.mjs test/mobile-creator.test.mjs`
Expected: PASS. Se algum desses comparar listas exatas de tokens ou de presets, atualize a expectativa só para incluir `accent` e os três presets novos.

- [ ] **Step 5: Commit**

```bash
git add ui/community-data.js test/community-personality.test.mjs test/community-theme-mode.test.mjs
git commit -m "Comunidade: token Realce e temas Céu, Lavanda e Menta"
```

---

### Task 2: Dados de personalidade e configuração do grupo

**Files:**
- Modify: `ui/community-data.js` (listas novas, `luckOf`, `localDay`, `layoutOf`, aba e blocos novos)
- Modify: `community-config.mjs:16-71` (`communityConfig`)
- Modify: `ui/portal-community.js:8-9` (trocar a cópia local `communityTabs` por `communityTabKeys`; ícone da aba nova)
- Modify: `test/community-settings.test.mjs:19,35` (aba nova nas expectativas)
- Test: `test/community-personality.test.mjs`

**Interfaces:**
- Consumes: nada da Tarefa 1 além do arquivo.
- Produces (`ui/community-data.js`):
  - `communityStyles = [['modern', 'Moderno'], ['nostalgic', 'Nostálgico']]`
  - `communityPatterns = [['none', 'Nenhuma'], ['dots', 'Bolinhas'], ['checks', 'Xadrez'], ['stripes', 'Listras'], ['diamonds', 'Losangos'], ['stars', 'Estrelinhas']]`
  - `communityCategories`: `['Negócios', 'Marketing e vendas', 'Tecnologia', 'Finanças', 'Educação', 'Saúde e bem-estar', 'Esportes', 'Arte e design', 'Música', 'Culinária', 'Moda e beleza', 'Espiritualidade', 'Maternidade e família', 'Hobbies', 'Outra']`
  - `luckPhrases`: 30 frases em português, curtas, positivas, sem promessa de dinheiro, cada uma até 140 caracteres.
  - `localDay(at: number, zone: string) -> 'AAAA-MM-DD'` (o dia no fuso, por `Intl.DateTimeFormat('en-CA', { timeZone })`).
  - `luckOf({ groupId, memberId, day, phrases }) -> string`: FNV-1a de 32 bits sobre `` `${groupId}:${memberId}:${day}` ``, módulo o tamanho da lista; `phrases` vazia usa `luckPhrases`.
  - `layoutOf(group) -> 'feed' | 'forum'`: `group.discussionLayout` quando é `feed`/`forum`; senão `forum` se `group.style === 'nostalgic'`, `feed` nos outros casos.
  - `communityTabKeys` ganha `['testimonials', 'Depoimentos']` logo antes de `['about', 'Sobre']`.
  - `withTestimonialsTab(tabs) -> tabs`: `undefined` → `defaultTabs()` com `testimonials` oculta; lista sem `testimonials` → insere `{ key: 'testimonials', label: 'Depoimentos', visible: false }` antes de `about` (ou no fim, sem `about`); lista com ela → igual.
  - `widgetKeys` ganha, no fim, `['related', 'Comunidades relacionadas']` e `['testimonials', 'Depoimentos']`.
- Produces (`communityConfig` devolve, além do que já devolve):
  - `style`: `'nostalgic'` ou `'modern'`.
  - `discussionLayout`: `'feed'`, `'forum'` ou `''` (ausente: segue o estilo via `layoutOf`).
  - `pattern`: chave de `communityPatterns`, padrão `'none'`.
  - `category`: item de `communityCategories` ou `''`.
  - `luck: { enabled: boolean, phrases: string[] }`; `phrases` aceita lista ou texto com uma frase por linha; linhas vazias saem.
  - `related: string[]`.
  - Erros (mensagens exatas): mais de 60 frases → `Use até 60 frases na sorte do dia.`; frase com mais de 140 → `Cada frase da sorte do dia tem até 140 caracteres.`; mais de 6 relacionadas → `Escolha até 6 comunidades relacionadas.`; id da própria comunidade ou que não existe em `s.communities` → `Escolha comunidades relacionadas desta conta.`
  - Relacionadas vindas de `prior` (quando `d.related` é `undefined`) que não existem mais saem em silêncio, sem erro.
  - Abas: chave `testimonials` ausente entra **oculta** quando a lista de entrada não é vazia (comunidade salva antes); com a lista vazia (comunidade nova), entra visível como as outras.

- [ ] **Step 1: Atualizar as expectativas de abas em `test/community-settings.test.mjs`**

Linha 19: a lista padrão passa a ser `['discussion', 'academy', 'events', 'members', 'ranking', 'testimonials', 'about']`.
Linha 35: a lista salva ganha `['testimonials', 'Depoimentos', false]` no fim.

- [ ] **Step 2: Escrever os testes novos que falham** (`test/community-personality.test.mjs`)

```js
const save = (s, data, id) => execute(s, { type: 'save', key: 'communities', id, data });

test('Personality settings are validated and merged', () => {
  const s = blank(), id = save(s, { name: 'Clube' }), other = save(s, { name: 'Vizinha' });
  const g = () => s.communities.find(row => row.id === id);
  assert.deepEqual([g().style, g().discussionLayout, g().pattern, g().category, g().luck, g().related], ['modern', '', 'none', '', { enabled: false, phrases: [] }, []]);
  save(s, { style: 'retro', pattern: 'xadrez', discussionLayout: 'grade', category: 'Nada' }, id);
  assert.deepEqual([g().style, g().pattern, g().discussionLayout, g().category], ['modern', 'none', '', '']);
  assert.throws(() => save(s, { luck: { enabled: true, phrases: Array.from({ length: 61 }, (_, n) => `Frase ${n}`) } }, id), /até 60 frases/);
  assert.throws(() => save(s, { luck: { enabled: true, phrases: ['x'.repeat(141)] } }, id), /até 140 caracteres/);
  assert.throws(() => save(s, { related: [id] }, id), /desta conta/);
  assert.throws(() => save(s, { related: ['outra-subconta'] }, id), /desta conta/);
  assert.throws(() => save(s, { related: Array.from({ length: 7 }, () => other) }, id), /até 6/);
  save(s, { style: 'nostalgic', pattern: 'stars', category: 'Música', luck: { enabled: true, phrases: 'Bom dia\n\n Boa sorte ' }, related: [other, other] }, id);
  assert.deepEqual([g().style, g().pattern, g().category, g().luck, g().related, layoutOf(g())], ['nostalgic', 'stars', 'Música', { enabled: true, phrases: ['Bom dia', 'Boa sorte'] }, [other], 'forum']);
  save(s, { name: 'Clube 2' }, id);
  assert.equal(g().style, 'nostalgic', 'saving the name keeps the personality');
});

test('A group saved before keeps today\'s look and gets the Depoimentos tab hidden', () => {
  const s = blank(), id = save(s, { name: 'Antiga', tabs: [{ key: 'discussion' }, { key: 'about' }] });
  const g = s.communities.find(row => row.id === id);
  assert.equal(g.tabs.find(row => row.key === 'testimonials').visible, false);
  assert.equal(layoutOf(g), 'feed');
  assert.deepEqual(withTestimonialsTab(undefined).find(row => row.key === 'testimonials'), { key: 'testimonials', label: 'Depoimentos', visible: false });
  assert.deepEqual(withTestimonialsTab([{ key: 'discussion' }, { key: 'about' }]).map(row => row.key), ['discussion', 'testimonials', 'about']);
  assert.deepEqual(withTestimonialsTab([{ key: 'discussion' }]).map(row => row.key), ['discussion', 'testimonials']);
});

test('A deleted related community does not block saving', () => {
  const s = blank(), a = save(s, { name: 'A' }), b = save(s, { name: 'B' });
  save(s, { related: [b] }, a);
  execute(s, { type: 'delete', key: 'communities', id: b });
  save(s, { name: 'A2' }, a);
  assert.deepEqual(s.communities.find(row => row.id === a).related, []);
});

test('Luck of the day: stable in a day, varies between members, uses the subconta day', () => {
  const day = localDay(Date.parse('2026-12-09T02:30:00Z'), 'America/Sao_Paulo');
  assert.equal(day, '2026-12-08');
  const one = luckOf({ groupId: 'g', memberId: 'm1', day, phrases: [] });
  assert.equal(one, luckOf({ groupId: 'g', memberId: 'm1', day, phrases: [] }));
  assert.ok(luckPhrases.includes(one));
  const many = new Set(Array.from({ length: 20 }, (_, n) => luckOf({ groupId: 'g', memberId: `m${n}`, day, phrases: [] })));
  assert.ok(many.size > 1);
  assert.equal(luckOf({ groupId: 'g', memberId: 'm1', day, phrases: ['Só esta'] }), 'Só esta');
  assert.equal(luckPhrases.length, 30);
  assert.ok(luckPhrases.every(text => text.length <= 140 && !/dinheiro|R\$|lucro|rico/i.test(text)));
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `node --test test/community-personality.test.mjs test/community-settings.test.mjs`
Expected: FAIL (exports ausentes, abas sem `testimonials`).

- [ ] **Step 4: Implementar** os exports em `ui/community-data.js` e os campos em `communityConfig`, conforme Interfaces. Em `ui/portal-community.js`, a constante local `communityTabs` (linha 8) passa a ser `communityTabKeys` importado; `tabIcons` ganha `testimonials: 'star'`.

- [ ] **Step 5: Rodar a suíte da comunidade**

Run: `node --test test/community-personality.test.mjs test/community-settings.test.mjs test/communities.test.mjs test/portal-community-ui.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ui/community-data.js community-config.mjs ui/portal-community.js test/community-personality.test.mjs test/community-settings.test.mjs
git commit -m "Comunidade: estilo, estampa, categoria, sorte do dia e relacionadas na configuração"
```

---

### Task 3: O servidor envia a personalidade e ordena o fórum

**Files:**
- Modify: `community.mjs:133-243` (`postView`, `feed`, `groupHeader`, `memberView`, `preview`)
- Create: `test/community-nostalgic.test.mjs` (arnês de servidor igual ao de `test/communities.test.mjs:31-48`)

**Interfaces:**
- Consumes: `layoutOf`, `luckOf`, `localDay`, `withTestimonialsTab` (Tarefa 2).
- Produces:
  - `postView(...)` ganha `activity`: o ISO mais recente entre `post.created` e os `created` dos comentários visíveis ao leitor.
  - `feed(...)`: quando `layoutOf(group) === 'forum'`, ordena por fixadas primeiro e depois pela última atividade (comentários não retidos) **antes** do `slice(0, 100)`; no feed, a ordem de hoje.
  - `groupHeader(state, group, data)` ganha: `style` (`group.style || 'modern'`), `pattern` (`group.pattern || 'none'`), `discussionLayout: layoutOf(group)`, `category` (`group.category || ''`), `related: [{ id, name }]` só das ativas, na ordem salva, `createdAt: group.created || ''`, `createdBy: state.profile?.name || ''`. `tabs` passa a ser `withAcademyTab(withTestimonialsTab(group.tabs))` com a regra de hoje da Academia.
  - `memberView(...)` ganha `luck` (string; `''` quando `group.luck?.enabled` é falso ou o membro não tem acesso, por `hasAccess`) com `day = localDay(Date.now(), state.profile?.timezone || 'America/Sao_Paulo')`, e `moderators: string[]` (nomes dos membros ativos com `role === 'moderator'`, em ordem alfabética), ambos só quando a comunidade está aberta ao leitor.
  - `preview(...)` devolve também `style`, `pattern`, `category`.

- [ ] **Step 1: Escrever os testes que falham** (`test/community-nostalgic.test.mjs`)

Arnês: copiar de `test/communities.test.mjs:31-54` (`makeServer` com `createSqliteStore(':memory:')`, `call`, `signIn` pelo convite + `exchange`, `save` por `/api/action`, `act(group, body, cookie)`, `view(group, cookie)`, `admin(body, group)`). Numa função `setup(t)` do arquivo, para os testes desta tarefa e da próxima.

```js
test('Group view carries the personality, the ficha and the luck of the day', async t => {
  const { call, save, signIn, act, view } = await setup(t);
  const b = (await save({ name: 'B' })).body.id, c = (await save({ name: 'C' })).body.id;
  const a = (await save({ name: 'A', style: 'nostalgic', category: 'Música', luck: { enabled: true, phrases: ['Só esta'] }, related: [b, c] })).body.id;
  await call('/api/action', { type: 'save', key: 'communities', id: c, data: { active: false } });
  const ana = await signIn('ana@exemplo.com');
  await act(a, { action: 'join' }, ana);
  const { body } = await view(a, ana);
  assert.deepEqual([body.group.style, body.group.discussionLayout, body.group.category], ['nostalgic', 'forum', 'Música']);
  assert.deepEqual(body.group.related.map(row => row.name), ['B']);
  assert.ok(Date.parse(body.group.createdAt));
  assert.equal(body.group.createdBy, 'Demo Workspace');
  assert.equal(body.luck, 'Só esta');
  assert.deepEqual(body.moderators, []);
});

test('Forum order follows the last reply, before the 100 cut', async t => {
  // A em fórum, membro com acesso; 101 publicações (a primeira é a mais antiga, oldestId); depois um comentário em oldestId
  assert.equal(body.posts.length, 100);
  assert.equal(body.posts[0].id, oldestId);
  assert.ok(body.posts[0].activity > body.posts[0].created);
});

test('A modern group keeps the feed order and no luck', async t => {
  // B moderna: comentar na publicação mais antiga não muda a ordem (mais nova primeiro)
  assert.equal(body.luck, '');
  assert.equal(body.group.discussionLayout, 'feed');
});
```

Os ids de `act`/`view` seguem o formato da resposta de `communities.test.mjs` (`view` devolve `{ status, body }`; confira lá se a visão vem em `body` ou em `body.community` e ajuste as linhas acima).

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/community-nostalgic.test.mjs`
Expected: FAIL (campos ausentes).

- [ ] **Step 3: Implementar em `community.mjs`** conforme Interfaces.

- [ ] **Step 4: Rodar**

Run: `node --test test/community-nostalgic.test.mjs test/communities.test.mjs test/community-visit.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add community.mjs test/community-nostalgic.test.mjs
git commit -m "Comunidade: o portal recebe estilo, ficha, relacionadas, sorte do dia e ordem do fórum"
```

---

### Task 4: Depoimentos sobre a comunidade

**Files:**
- Create: `community-testimonials.mjs`
- Modify: `community.mjs` (`act` dentro do bloco que exige membro ativo com acesso, linhas ~316-372; `admin` ~532-600; `adminView` ~493-522; `memberView`; `preview`)
- Test: `test/community-nostalgic.test.mjs`

**Interfaces:**
- Produces (`community-testimonials.mjs`, funções puras sobre `data` do grupo):
  - `writeTestimonial(data, memberId, body, at = new Date().toISOString()) -> row`: texto vazio → `Escreva o depoimento.`; corta em 600; já existe um do membro → troca o texto, `status: 'pending'`, apaga `reviewedAt`; novo → `{ id, authorId, body, created: at, status: 'pending' }`.
  - `removeTestimonial(data, memberId) -> void`.
  - `reviewTestimonial(data, id, decision: 'approve' | 'reject', at) -> row`: não achou → erro 404 `Depoimento não encontrado.`; grava `status` (`approved`/`rejected`) e `reviewedAt`.
  - `testimonialsView(data, names, viewer, { moderator }) -> { approved: [{ id, name, photo, body, created }], mine: { body, status } | null, pending: [{ id, name, body, created }], count }`: aprovados do mais novo ao mais antigo; `pending` só para moderador; `count` = aprovados.
  - `visitorTestimonials(data, names) -> [{ name, body }]`: até 3 aprovados mais novos, `name` = primeiro nome.
- Produces (`community.mjs`):
  - Ações do membro em `act`: `testimonial` (`{ body }`), `testimonial-delete`, `testimonial-review` (`{ testimonialId, decision }`; só moderador, senão 403 `Somente moderadores aprovam depoimentos.`).
  - Ações da equipe em `admin`: `testimonial-approve`, `testimonial-reject` (`{ testimonialId }`).
  - `memberView` (comunidade aberta ao leitor) ganha `testimonials: testimonialsView(...)`; `groupHeader` ganha `testimonialCount`.
  - `adminView` de um grupo ganha `testimonials: [{ id, name, body, created, status }]`, pendentes primeiro, depois do mais novo.
  - `preview` ganha `testimonials: visitorTestimonials(...)`.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('Testimonials: one per member, editing goes back to pending, only approved show', async t => {
  const { save, signIn, act, view, admin } = await setup(t);
  const g = (await save({ name: 'Clube' })).body.id;
  const ana = await signIn('ana@exemplo.com'), bia = await signIn('bia@exemplo.com');
  for (const who of [ana, bia]) await act(g, { action: 'join' }, who);
  assert.equal((await act(g, { action: 'testimonial', body: '' }, ana)).status, 400);
  await act(g, { action: 'testimonial', body: 'Texto' }, ana);
  await act(g, { action: 'testimonial', body: 'Texto novo' }, ana);
  let staff = (await admin(undefined, g)).body;
  assert.deepEqual(staff.testimonials.map(row => [row.body, row.status]), [['Texto novo', 'pending']]);
  assert.equal((await view(g, bia)).body.testimonials.count, 0);
  await admin({ action: 'testimonial-approve', testimonialId: staff.testimonials[0].id }, g);
  assert.equal((await view(g, bia)).body.testimonials.approved[0].body, 'Texto novo');
  await act(g, { action: 'testimonial', body: 'Mudei' }, ana);
  assert.equal((await view(g, bia)).body.testimonials.count, 0, 'editing goes back to pending');
  assert.deepEqual((await view(g, ana)).body.testimonials.mine, { body: 'Mudei', status: 'pending' });
  assert.equal((await act(g, { action: 'testimonial-review', testimonialId: staff.testimonials[0].id, decision: 'approve' }, bia)).status, 403);
  // bia vira moderadora pela equipe (ação 'member' de hoje, role 'moderator'): vê pending e aprova pelo portal
  await act(g, { action: 'testimonial', body: 'x'.repeat(601) }, bia);
  // a de bia, vista pela equipe, tem 600 caracteres
});

test('Visitors see up to 3 approved testimonials, first name only', async t => {
  // 4 membros ('Ana Maria Souza', 'Bia', 'Carla', 'Dora') escrevem; a equipe aprova os 4
  // preview: GET da pré-visualização de visitante, como em test/community-visit.test.mjs
  assert.equal(preview.testimonials.length, 3);
  assert.ok(preview.testimonials.every(row => !('photo' in row) && !row.name.includes(' ')));
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/community-nostalgic.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implementar** o módulo e as ligações em `community.mjs`. Depoimento não entra em `scores()` (não dá pontos) nem dispara `activity`.

- [ ] **Step 4: Rodar**

Run: `node --test test/community-nostalgic.test.mjs test/communities.test.mjs test/workflow-community.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add community-testimonials.mjs community.mjs test/community-nostalgic.test.mjs
git commit -m "Comunidade: depoimentos dos membros, com aprovação da equipe e dos moderadores"
```

---

### Task 5: Fórum por tópicos no portal

**Files:**
- Create: `ui/portal-community-forum.js`
- Modify: `ui/portal-community-feed.js` (exportar `postCard`, `composer`, `onboardingCard`)
- Modify: `ui/portal-community.js` (`communityPage`: aba Discussão escolhe fórum ou feed)
- Modify: `ui/portal-page.js:104` (`cmUi`), `:261-295` (verbos), `:474` (link `#post-`)
- Modify: `ui/portal-community.css` (lista de tópicos)
- Modify: `server.mjs:216` (estático `portal-community-forum.js`)
- Test: `test/portal-community-ui.test.mjs`

**Interfaces:**
- Consumes: `post.activity` (Tarefa 3); `group.discussionLayout` (Tarefa 3).
- Produces:
  - `forumTopics(posts, now) -> [{ post, replies, last: { at, name } | null, fresh }]`: fixadas primeiro, depois `post.activity` (ou `created`) do mais novo ao mais antigo; `replies = post.comments.length`; `last` = último comentário (hora e `author.name`); `fresh` quando a atividade tem menos de 24 h.
  - `forumTab(view, ui, now) -> html`: primeiros passos, boas-vindas, botão "Novo tópico" (`data-cm-public="new-topic"`), o `composer` só quando `ui.composing` é verdadeiro, e a lista (`<ol class="cp-forum">`, cada linha um `<button data-cm-public="topic" data-value="<postId>">` com título, selo "novo", "N respostas" e "hora · autor" da última). O filtro de canal (`ui.channel`) continua. Vazio: os mesmos textos de hoje.
  - `topicPage(view, ui, now) -> html`: botão voltar (`data-cm-public="topic-back"`), `postCard` do tópico com todos os comentários abertos (o campo de responder fica no fim). Tópico que não existe mais → devolve `forumTab` (o portal limpa `cmUi.topic`).
  - `cmUi` ganha `topic: ''` e `composing: false`. Verbos: `topic` abre (rola para o topo), `topic-back` volta, `new-topic` liga `composing` e põe o foco no campo; trocar de aba ou de canal limpa `topic` e `composing`.
  - Link `#post-<id>` numa comunidade em fórum: ao abrir, `cmUi.topic = <id>` antes de desenhar (em vez de só rolar).

- [ ] **Step 1: Escrever os testes que falham** (`test/portal-community-ui.test.mjs`, usando `makeView`, `post`, `NOW`, `ago`)

```js
const comment = (name, at) => ({ id: `c-${name}`, body: 'Oi', created: at, author: author(name), likes: 0, liked: false, mine: false, canDelete: false, held: '', reports: 0, reported: false });

test('Forum lists topics by last activity with pinned on top and a "novo" mark', () => {
  const posts = [post('old', { created: ago(5 * 86400e3), activity: ago(600e3), comments: [comment('Bia', ago(600e3))] }),
    post('quiet', { created: ago(3 * 86400e3), activity: ago(3 * 86400e3) }), post('pin', { pinned: true, created: ago(9 * 86400e3), activity: ago(9 * 86400e3) })];
  assert.deepEqual(forumTopics(posts, NOW).map(row => row.post.id), ['pin', 'old', 'quiet']);
  const old = forumTopics(posts, NOW)[1];
  assert.deepEqual([old.replies, old.last.name, old.fresh], [1, 'Bia', true]);
  const html = communityPage(makeView({ posts, group: { discussionLayout: 'forum' } }), { ...ui, tab: 'discussion' });
  assert.match(html, /class="cp-forum"/);
  assert.doesNotMatch(html, /data-cm-public-form="post"/, 'composer stays closed until "Novo tópico"');
});

test('Topic page shows the post, every reply and the reply form; a missing topic falls back to the list', () => {
  // ui.topic = 'old' → html tem as 3 respostas e data-cm-public-form="comment" e data-cm-public="topic-back"
  // ui.topic = 'sumiu' → html tem class="cp-forum"
});

test('Feed layout is unchanged when the group uses the feed', () => {
  // discussionLayout 'feed' → sem cp-forum, com o filtro Recentes/Em alta/Minhas
});
```

`makeView` ganha a opção `group` (campos a sobrepor em `view.group`) para os testes deste e do próximo passo.

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/portal-community-ui.test.mjs`
Expected: FAIL (`forumTopics` não existe).

- [ ] **Step 3: Implementar** `ui/portal-community-forum.js`, os exports do feed, a escolha em `communityPage`, os verbos e o link em `ui/portal-page.js`, o CSS da lista, e a entrada no `server.mjs:216`.

- [ ] **Step 4: Rodar**

Run: `node --test test/portal-community-ui.test.mjs test/routes-portal.test.mjs`
Expected: PASS.

- [ ] **Step 5: Teste do arquivo servido (os testes de tela não pegam o 404)**

Em `test/community-nostalgic.test.mjs`:

```js
test('New portal files are served', async t => {
  const { base } = await setup(t);
  for (const file of ['/portal-community-forum.js']) assert.equal((await fetch(base + file)).status, 200, file);
});
```

Run: `node --test test/community-nostalgic.test.mjs`
Expected: PASS (falha se faltar a entrada no `server.mjs:216`).

- [ ] **Step 6: Commit**

```bash
git add ui/portal-community-forum.js ui/portal-community-feed.js ui/portal-community.js ui/portal-page.js ui/portal-community.css server.mjs test/portal-community-ui.test.mjs test/community-nostalgic.test.mjs
git commit -m "Portal: discussão como fórum por tópicos"
```

---

### Task 6: Visual nostálgico, ficha, sorte do dia, relacionadas e depoimentos no portal

**Files:**
- Create: `ui/portal-community-personality.js`
- Modify: `ui/portal-community.js` (`communityPage`, `aboutTab`, `membersTab`, `sideWidgets`, `visitorPage`)
- Modify: `ui/portal-community-forum.js` e `ui/portal-community-feed.js` (cartão da sorte acima do fórum e do feed)
- Modify: `ui/portal-page.js` (verbos `invite`, `testimonial-delete`, `testimonial-review`; formulário `testimonial`)
- Modify: `ui/portal-community.css` (estilo nostálgico, estampas, contadores, grade)
- Modify: `server.mjs:216` (estático `portal-community-personality.js`)
- Test: `test/portal-community-ui.test.mjs`

**Interfaces:**
- Consumes: `view.luck`, `view.moderators`, `view.testimonials`, `group.style/pattern/category/related/createdAt/createdBy/testimonialCount` (Tarefas 3 e 4); `preview.testimonials` (Tarefa 4).
- Produces (`ui/portal-community-personality.js`):
  - `luckCard(view) -> html` (`''` sem `view.luck`): ícone `star` na cor `--cm-accent`, "Sua sorte de hoje" e a frase.
  - `fichaList(view) -> html`: `<dl class="cp-cm-ficha">` com Categoria (se houver), Criada por, Moderação (se houver), Criada em (se houver `createdAt`), Tipo, Acesso.
  - `nostalgicHeader(view, joinButton) -> html`: nome, descrição, ações (entrar; "Convidar amigos" `data-cm-public="invite"`; "Membro desde <mês ano>") e a ficha.
  - `navCount(view, key) -> number | null`: `discussion` → `group.postCount`; `events` → próximos; `members` → `group.memberCount`; `testimonials` → `group.testimonialCount`; outras → `null`. Desenhado como `<span class="cp-cm-count">N</span>` dentro do botão da aba.
  - `memberGrid(members, limit) -> html`: quadrados arredondados com foto ou iniciais e o primeiro nome.
  - `relatedBlock(view) -> html | ''`: `<button data-community="<id>">` por relacionada (reaproveita a abertura de comunidade do portal), ladrilho com a inicial.
  - `testimonialsBlock(view) -> html | ''`: até 3 aprovados e "Ver tudo".
  - `testimonialsTab(view) -> html`: formulário do membro (`data-cm-public-form="testimonial"`, até 600, aviso "Seu depoimento pode aparecer para quem ainda não entrou, com o seu primeiro nome.", status do seu), aprovados, e para moderador os pendentes com aprovar e recusar (`data-cm-public="testimonial-review"` com `data-value="approve|reject"`).
  - `visitorQuotes(list) -> html`: até 3, só texto e primeiro nome.
- Mudanças em `ui/portal-community.js`:
  - Raiz `div.cp-cm` com `data-style="<style>"` e `data-pattern="<pattern>"` (também em `visitorPage`).
  - Nostálgico: faixa do topo (`.cp-cm-band`, nome e abas visíveis), `nostalgicHeader` no lugar de `hero`/`header` de título, contadores (`navCount`) em chip `--cm-accent`/`--cm-onAccent` ao lado de cada aba, grade em `membersTab` e no bloco de membros.
  - Moderno: igual a hoje, com sorte do dia e blocos novos quando ligados.
  - `aboutTab` mostra a ficha completa nos dois estilos (mais Membros e Publicações).
  - `sideWidgets` ganha `related` e `testimonials`; sem conteúdo não desenha nada.
  - Aba `testimonials` → `testimonialsTab`.
- CSS: estilo sob `.cp-cm[data-style="nostalgic"]` (caixas com cantos de 14 px, faixa de título em `--cm-tertiary`, letra do app ~13 px); estampas só com gradientes em `--cm-border`/`--cm-tertiary`, baixo contraste, no fundo da página (as caixas têm fundo `--cm-surface`); em 375 px, sem rolagem horizontal, a lateral vira faixa rolável e os blocos da direita descem.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('A group saved before renders as today', () => {
  const html = communityPage(makeView({ tabs: withTestimonialsTab(defaultTabs().filter(t => t.key !== 'testimonials')) }), ui);
  assert.match(html, /data-style="modern"/);
  assert.doesNotMatch(html, /data-value="testimonials"/);
  assert.doesNotMatch(html, /data-widget="(related|testimonials)"/);
  assert.doesNotMatch(html, /cp-cm-band|cp-cm-ficha/);
});

test('Nostalgic page: band, ficha, counters, luck, member grid, related and testimonials', () => {
  const view = makeView({ group: { style: 'nostalgic', pattern: 'dots', discussionLayout: 'forum', category: 'Música', createdAt: ago(400 * 86400e3), createdBy: 'Agência Demo',
    related: [{ id: 'g2', name: 'Tráfego Pago' }], testimonialCount: 1 } });
  view.luck = 'Quem planta, colhe.'; view.moderators = ['Bia'];
  view.testimonials = { approved: [{ id: 't1', name: 'Ana Souza', photo: '', body: 'Amo', created: ago(3600e3) }], mine: null, pending: [], count: 1 };
  const html = communityPage(view, ui);
  for (const bit of ['data-pattern="dots"', 'cp-cm-band', 'cp-cm-ficha', 'Música', 'Agência Demo', 'Bia', 'Quem planta, colhe.', 'data-community="g2"', 'data-widget="testimonials"']) assert.ok(html.includes(bit), bit);
  assert.match(html, /cp-cm-count[^>]*>3</, 'members counter');
});

test('Ficha drops the items without data', () => {
  // sem category, sem createdAt, sem moderators → sem "Categoria", "Criada em", "Moderação"
});

test('Visitor page shows up to 3 testimonials with first name and no photo', () => {
  const community = { id: 'g1', name: 'Clube', description: '', cover: '', visibility: 'public', access: 'free', trialDays: 0, theme: null, memberCount: 3, postCount: 3,
    style: 'nostalgic', pattern: 'dots', category: '', testimonials: [{ name: 'Ana', body: 'Bom' }, { name: 'Bia', body: 'Ótimo' }] };
  const html = visitorPage({ community, emailReady: true }, {});
  assert.match(html, /data-style="nostalgic"/);
  assert.match(html, /Ana/); assert.match(html, /Ótimo/);
  assert.doesNotMatch(html, /<img/);
});

test('Testimonials tab: form for the member, pending list only for moderators', () => {
  // membership role member → data-cm-public-form="testimonial" e nenhum testimonial-review
  // role moderator com pending → botões testimonial-review approve/reject
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/portal-community-ui.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implementar** o arquivo novo, as mudanças em `ui/portal-community.js`, o cartão da sorte no fórum e no feed, os verbos e o formulário em `ui/portal-page.js` (convite copia `` `${location.origin}${location.pathname}?comunidade=<id>` `` como `sharePost` faz, com "Link copiado"; formulário envia `{ action: 'testimonial', body }` por `communityAction`), o CSS e a entrada no `server.mjs:216`.

- [ ] **Step 4: Incluir o arquivo novo no teste de arquivos servidos**

Em `test/community-nostalgic.test.mjs`, a lista do teste `New portal files are served` ganha `'/portal-community-personality.js'`.

- [ ] **Step 5: Rodar**

Run: `node --test test/portal-community-ui.test.mjs test/community-visit.test.mjs test/community-nostalgic.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ui/portal-community-personality.js ui/portal-community.js ui/portal-community-forum.js ui/portal-community-feed.js ui/portal-page.js ui/portal-community.css server.mjs test/portal-community-ui.test.mjs test/community-nostalgic.test.mjs
git commit -m "Portal: visual nostálgico com ficha, sorte do dia, relacionadas e depoimentos"
```

---

### Task 7: Editor do dono

**Files:**
- Modify: `ui/community-admin.js` (`preview`, `settingsSections`, `readSettings`, `themeInput`, `moderationTab`)
- Modify: `ui/communities.js:219,268,296` (dados para o editor, ação dos depoimentos, sugestão ao trocar o estilo)
- Modify: `ui/communities.css` (cartões de estilo, amostras de estampa)
- Modify: `ui/locales/es.js` (textos novos do admin)
- Test: `test/community-admin-ui.test.mjs` (novo)

**Interfaces:**
- Consumes: `communityStyles`, `communityPatterns`, `communityCategories`, `layoutOf` (Tarefa 2); `adminView().testimonials` (Tarefa 4).
- Produces:
  - `settingsSections(group, { courses, offers, communities = [] })`: `communities` são as outras comunidades da subconta (`[{ id, name, active }]`).
  - Aparência: rádio `style` em dois cartões com miniatura; rádio `pattern` com amostras das 6 estampas; a prévia (`[data-ca-preview]`) recebe `data-style` e `data-pattern` e o token `accent` aparece com o rótulo "Realce" entre as cores.
  - Layout: rádio `discussionLayout` "Discussão como" Feed / Fórum, marcado por `layoutOf(group)`.
  - Seção nova `ca-personality` "Personalidade" (entra no `nav` depois de Aparência): `category` (`<select>` com "Sem categoria" e as 15), `luck.enabled` (caixa), `luck.phrases` (`<textarea>`, uma por linha, contador "N/60"), `related.id` (caixas das outras comunidades ativas, sem a própria; aviso "até 6").
  - `readSettings(form)` devolve também `style`, `pattern`, `discussionLayout`, `category`, `luck: { enabled, phrases: <linhas> }`, `related: <ids marcados>`.
  - `themeInput(form, target)` repinta a prévia também quando muda `style` ou `pattern`.
  - `moderationTab(c, data)` ganha a seção "Depoimentos" com os pendentes (`data-cm="mod-testimonial"`, `data-act="approve|reject"`, `data-id`); sem pendentes, uma linha "Nenhum depoimento esperando".
  - `ui/communities.js`: passa `communities` ao `settingsSections`; trata `mod-testimonial` com `send({ action: 'testimonial-' + act, testimonialId })` e o aviso "Depoimento aprovado." / "Depoimento recusado."; ao marcar `style` = `nostalgic`, marca `discussionLayout` = `forum` e liga `luck.enabled` (só nesse momento; o dono pode desfazer antes de salvar).

- [ ] **Step 1: Escrever os testes que falham** (`test/community-admin-ui.test.mjs`)

```js
test('Settings show style, pattern, discussion layout and the Personalidade section', () => {
  const html = settingsSections({ id: 'g1', name: 'Clube', style: 'nostalgic', pattern: 'stars', category: 'Música', luck: { enabled: true, phrases: ['Oi'] }, related: ['g2'] },
    { communities: [{ id: 'g1', name: 'Clube', active: true }, { id: 'g2', name: 'Vizinha', active: true }, { id: 'g3', name: 'Parada', active: false }] });
  assert.match(html, /name="style" value="nostalgic" checked/);
  assert.equal((html.match(/name="pattern"/g) || []).length, 6);
  assert.match(html, /name="discussionLayout" value="forum" checked/);
  assert.match(html, /id="ca-personality"/);
  const category = html.match(/name="category"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.equal((category.match(/<option/g) || []).length, 16);
  assert.match(category, /<option value="Música" selected>/);
  assert.match(html, /name="related.id" value="g2" checked/);
  assert.doesNotMatch(html, /name="related.id" value="(g1|g3)"/);
  assert.match(html, /Realce/);
});

test('Moderation lists pending testimonials with approve and reject', () => {
  const c = { s: { profile: { timezone: 'America/Sao_Paulo' } } };
  const html = moderationTab(c, { queue: [], testimonials: [{ id: 't1', name: 'Ana', body: 'Amo', created: '2026-12-08T12:00:00Z', status: 'pending' }] });
  assert.match(html, /data-cm="mod-testimonial" data-act="approve" data-id="t1"/);
  assert.match(html, /data-cm="mod-testimonial" data-act="reject" data-id="t1"/);
  assert.match(moderationTab(c, { queue: [], testimonials: [] }), /Nenhum depoimento esperando/);
});
```

Se importar `ui/community-admin.js` no Node exigir algo do navegador, isole só o que falta com um `globalThis` mínimo no topo do teste, como os outros testes de `ui/` fazem.

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/community-admin-ui.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implementar** conforme Interfaces; textos novos do admin em `ui/locales/es.js`.

- [ ] **Step 4: Rodar a suíte inteira**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ui/community-admin.js ui/communities.js ui/communities.css ui/locales/es.js test/community-admin-ui.test.mjs
git commit -m "Editor da comunidade: estilo, estampa, fórum, personalidade e depoimentos"
```

---

### Task 8: `public/` e conferência no navegador

**Files:**
- Modify: `public/` (gerado)

- [ ] **Step 1: Sincronizar `public/`**

Run: `node scripts/sync-public.mjs`, depois `git status` para ver que só arquivos espelhados das Tarefas 1-7 mudaram em `public/`.

- [ ] **Step 2: Suíte inteira**

Run: `npm test`
Expected: PASS.

- [ ] **Step 3: Conferir no navegador (preview `graao-demo`, Agência Demo local)**

Em desktop e em 375 px, nos modos claro e escuro:
- Comunidade existente sem mudanças: igual a antes (Moderno, feed, sem aba Depoimentos).
- Trocar para Nostálgico no editor: Fórum e Sorte do dia vêm marcados; salvar; a página mostra faixa, ficha, contadores, sorte, grade de membros e estampa.
- Cada tema novo (Céu, Lavanda, Menta) e cada estampa: texto legível, estampa só no fundo.
- Fórum: novo tópico, abrir, responder, voltar; link compartilhado abre o tópico.
- Depoimento: membro escreve, equipe aprova na Moderação, aparece na aba, no bloco e na página de visitante só com o primeiro nome.
- Relacionadas: abrir leva à outra comunidade no mesmo portal.
- Console sem erros; em 375 px, sem rolagem horizontal.

- [ ] **Step 4: Commit**

```bash
git add public
git commit -m "Atualiza public/ com a comunidade nostálgica"
```

---

### Task 9: Documentação (doc.graao.com)

**Files:**
- Create: `docs-site/src/content/docs/cursos/personalidade-da-comunidade.mdx` (pelo `_modelo.mdx`, frontmatter `modulo: memberships`)
- Modify: `docs-site/src/content/docs/comece-aqui/novidades.mdx` (linha no topo)
- Modify: `docs-site/cobertura.json` (entrada `{ "grupo": "cursos", "artigo": "personalidade-da-comunidade", ..., "status": "escrito" }`)

- [ ] **Step 1: Escrever o artigo**: para que serve, requisitos, passo a passo com um print por passo (escolher o estilo, tema e estampa; ligar o fórum; personalidade com categoria, sorte do dia e relacionadas; aprovar depoimentos), automações ligadas (nenhuma nova), perguntas frequentes ("minhas comunidades mudam sozinhas?", "depoimento dá pontos?", "quem vê o depoimento?"), veja também (`entrada-pelo-link-da-comunidade`).

- [ ] **Step 2: Prints da Agência Demo local e envio ao R2**

Run: `npm run docs:midia -- enviar <pasta dos prints> cursos personalidade-da-comunidade` e depois `npm run docs:midia -- verificar`
Expected: todos os prints enviados e verificados.

- [ ] **Step 3: Novidades, seções e build**

Linha no topo de `novidades.mdx`: `### <data do PR> · Comunidade com estilo nostálgico`, uma frase e o link do artigo.
Run: `npm run docs:secoes`, `npm run docs:build`, `npm run docs:test`
Expected: build e testes passam; o cartão do artigo aparece na seção Cursos.

- [ ] **Step 4: Commit**

```bash
git add docs-site
git commit -m "Central de ajuda: personalidade da comunidade"
```

O PR (só quando o usuário pedir) leva o artigo; abrir, enviar e mesclar ficam para depois da revisão final.
