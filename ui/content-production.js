// Produção → Post para redes, o que o conteúdo automático põe na tela (spec 2026-12-08, 4.1 e 4.2): a faixa da
// pesquisa do dia na coluna de entrada, o painel das pautas ("Virar demanda", "Pesquisar agora", "Escrever agora"), a
// seção "Texto do post" no painel da demanda (editar, pedir ajuste, aprovar, arte, números) e o selo no cartão. As
// funções *Html e o selo são puros (testados sem DOM). Nada é postado daqui: aprovar é da pessoa.
import { icon } from './icons.js';
import { fmt, h } from './screens.js';
import { ask } from './ask.js';
import { defaultBoard } from './brand-data.js';
import { contentConfig, contentFormats, contentGoals, contentLimits as max, contentStepsOf, engagement, formatName, slidesWithImages, topicKey } from './content-data.js';
import { stepOf } from './production-data.js';
import { zonedParts } from './social-data.js';

const DAY = 864e5;
const pad = n => String(n).padStart(2, '0');
const badge = (text, tone = '') => `<span class="badge ${tone}">${h(text)}</span>`;
const heatTone = heat => (heat >= 80 ? 'red' : heat >= 60 ? 'pink' : 'blue');
const goalName = id => contentGoals.find(([key]) => key === id)?.[1] || id;
const zoneOf = c => c.s?.profile?.timezone || 'America/Sao_Paulo';
const dayOf = (iso, zone) => { const p = zonedParts(iso, zone); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
const sourcesHtml = sources => sources?.length ? `<ul class="ct-sources">${sources.map(source => `<li><a href="${h(source.url)}" target="_blank" rel="noopener noreferrer">${h(source.title || source.url)}</a>${source.date ? ` <small class="dim">${h(source.date)}</small>` : ''}</li>`).join('')}</ul>` : '';

/** As etapas que o conteúdo usa num fluxo de post (entrada, texto, arte e depois), pelas opções das automações. */
function contentSteps(c, flow, content = {}) {
  // As etapas escolhidas nas automações são do fluxo delas: numa demanda de outro fluxo de post, valem as deste fluxo.
  const automation = { ...contentConfig(c.s, 'research'), ...contentConfig(c.s, 'write'), ...contentConfig(c.s, 'art') };
  const own = flow ? Object.fromEntries(Object.entries(automation).filter(([key, id]) => !/^(entry|text|art|after)Step$/.test(key) || (flow.steps || []).some(step => step.id === id))) : automation;
  const config = { ...own, ...(flow ? { flowId: flow.id } : {}),
    ...(content.textStep ? { textStep: content.textStep } : {}), ...(content.artStep ? { artStep: content.artStep } : {}) };
  const ids = contentStepsOf(c.s.productionFlows || [], config);
  return ids.problem || (flow && ids.flowId !== flow.id) ? null : ids;
}
/** O fluxo de post em que a pesquisa abre as demandas (o das automações, senão o de fábrica). */
const contentFlowIds = c => {
  const ids = contentStepsOf(c.s.productionFlows || [], { ...contentConfig(c.s, 'research'), ...contentConfig(c.s, 'write'), ...contentConfig(c.s, 'art') });
  return ids.problem ? null : ids;
};
const usesContent = c => (c.s.workflows || []).some(row => row.contentFlow === 'research') || (c.s.contentRadars || []).length > 0;
const recentRadar = (c, nowMs = Date.now()) => {
  const radar = (c.s.contentRadars || []).at(-1);
  return radar && nowMs - Date.parse(radar.created || radar.date || 0) <= 1.5 * DAY ? radar : null;
};
const hasText = (content, post) => Boolean(post?.summary?.trim() || (content?.slides || []).some(slide => slide?.title || slide?.text));
const isPublished = (demand, flow, post) => stepOf(flow, demand.stepId)?.marker === 'published' || post?.status === 'published';
const profileReady = c => { const voice = defaultBoard(c.s.brandBoards)?.voice || {}; return Boolean(voice.summary && voice.audience); };

/** O selo "Conteúdo" e o calor da pauta, no cartão do quadro. */
export function contentBadge(demand) {
  if (!demand?.content) return '';
  const heat = demand.content.heat;
  return `${badge('Conteúdo', 'blue')}${heat !== null && heat !== undefined ? `<span class="badge ${heatTone(heat)}" title="Calor da pauta">${h(heat)}</span>` : ''}`;
}

/**
 * A faixa da pesquisa do dia no topo da coluna de entrada do fluxo de conteúdo. Com pesquisa de até 1,5 dia: quantas
 * pautas e a mais quente. Sem ela, quando a subconta usa o conteúdo, só o caminho para pesquisar agora.
 */
export function researchStrip(c, flow, step, nowMs = Date.now()) {
  if (flow?.kind !== 'post' || !step) return '';
  const ids = contentFlowIds(c);
  if (!ids || ids.flowId !== flow.id || ids.entry !== step.id) return '';
  const radar = recentRadar(c, nowMs);
  if (!radar) return usesContent(c) ? `<div class="cp-strip is-empty">${icon('search', 14)}<span>Pesquisa do dia · nenhuma nas últimas 36 horas</span><button type="button" class="text-link" data-cp="research">Abrir</button></div>` : '';
  const hottest = [...radar.topics].sort((a, b) => (b.heat || 0) - (a.heat || 0))[0];
  const label = radar.date === dayOf(new Date(nowMs).toISOString(), zoneOf(c)) ? 'Pesquisa de hoje' : `Pesquisa de ${radar.date.split('-').reverse().slice(0, 2).join('/')}`;
  return `<div class="cp-strip">${icon('search', 14)}<span><b>${label}</b> · ${radar.topics.length} pautas${hottest ? ` · a mais quente: ${h(hottest.title)} (${h(hottest.heat)})` : ''}</span>
    ${radar.late || radar.failed?.length ? `<span class="badge amber" title="A pesquisa teve aviso">aviso</span>` : ''}<button type="button" class="text-link" data-cp="research">Ver</button></div>`;
}

function radarWarnings(radar) {
  const read = radar.sourcesTotal ? `Fontes lidas: ${radar.sourcesRead ?? 0} de ${radar.sourcesTotal}.` : '';
  const late = radar.late ? `Rodou atrasada, às ${h(radar.late)}.` : '';
  const failed = radar.failed || [];
  if (!late && !failed.length) return read ? `<p class="dim ct-radar-read">${read}</p>` : '';
  return `<div class="ct-care ct-radar-warn">${icon('alert', 14)}<div>${[late, read, failed.length ? `${failed.length} fonte(s) falharam:` : ''].filter(Boolean).join(' ')}
    ${failed.length ? `<ul>${failed.map(item => `<li><b>${h(item.source)}</b> · ${h(item.reason)}</li>`).join('')}</ul>` : ''}</div></div>`;
}

/** A demanda que já saiu desta pauta (aberta ou dos últimos 14 dias), como o servidor confere no "Virar demanda". */
function demandOfTopic(c, title, nowMs) {
  const wanted = topicKey(title);
  return (c.s.demands || []).find(row => row.content && (!row.closedAt || Date.parse(row.created || 0) >= nowMs - 14 * DAY)
    && [row.content.topic, row.title].some(value => value && topicKey(value) === wanted));
}

/** O painel da pesquisa: as pautas com calor, fontes, ângulo e cuidados, e os botões de rodar agora. */
export function researchPanelHtml(c, radar, nowMs = Date.now()) {
  const radars = [...(c.s.contentRadars || [])].reverse().slice(0, 30);
  const ready = profileReady(c);
  const runs = `<div class="tx-actions cp-run">${ready ? '' : '<small class="dim">Antes de rodar, preencha quem é a empresa e o público em <a href="#marketing/brand">Marketing → Marca</a>.</small>'}<span class="ct-spacer"></span>
    <button type="button" class="secondary" data-cp="run" data-step="research"${ready ? '' : ' disabled'}>${icon('search', 15)} Pesquisar agora</button>
    <button type="button" class="primary" data-cp="run" data-step="write"${ready ? '' : ' disabled'}>${icon('edit', 15)} Escrever agora</button></div>`;
  if (!radar) return `<div class="cp-research"><div class="surface empty">${icon('search', 26)}<strong>Ainda não houve pesquisa</strong><p>A pesquisa busca o que o público da marca está falando, dá uma nota de calor de 0 a 100 para cada pauta e guarda o link e a data de cada fonte. As mais quentes viram demandas aqui.</p></div>${runs}</div>`;
  return `<div class="cp-research"><div class="ct-radar-head"><label>Dia<select data-cp-radar>${radars.map(row => `<option value="${h(row.id)}"${row.id === radar.id ? ' selected' : ''}>${h(row.date.split('-').reverse().join('/'))} · ${row.topics.length} pautas</option>`).join('')}</select></label>
      ${radar.notes ? `<p class="dim">${h(radar.notes)}</p>` : ''}</div>
    ${radarWarnings(radar)}
    <ol class="ct-topics">${radar.topics.map((topic, index) => {
      const taken = demandOfTopic(c, topic.title, nowMs);
      return `<li class="surface ct-topic">
      <header>${badge(`calor ${topic.heat}`, heatTone(topic.heat))}<b>${h(topic.title)}</b>${badge(formatName(topic.format))}</header>
      ${topic.what ? `<p>${h(topic.what)}</p>` : ''}
      ${topic.angle ? `<p><span class="dim">Ângulo:</span> ${h(topic.angle)}</p>` : ''}${topic.hook ? `<p><span class="dim">Gancho:</span> ${h(topic.hook)}</p>` : ''}
      ${topic.care && topic.care !== 'nenhum' ? `<p class="ct-care">${icon('alert', 13)} ${h(topic.care)}</p>` : ''}
      ${sourcesHtml(topic.sources)}
      <footer>${taken ? `<small class="dim">Já virou demanda: <a href="#production/${encodeURIComponent(taken.id)}" data-cp="open-demand">${h(taken.code)}</a></small>`
        : `<button type="button" class="secondary" data-cp="adopt" data-radar="${h(radar.id)}" data-index="${index}">${icon('plus', 14)} Virar demanda</button>`}</footer>
    </li>`;
    }).join('')}</ol>
    ${radar.skipped?.length ? `<details class="ct-skipped"><summary>Pautas deixadas de fora (${radar.skipped.length})</summary><ul>${radar.skipped.map(item => `<li><b>${h(item.title)}</b> · ${h(item.reason)}</li>`).join('')}</ul></details>` : ''}
    ${runs}</div>`;
}

function artCheckHtml(content) {
  const check = content.artCheck;
  if (!content.pranchetaId || !check) return '';
  const list = rows => `<ul>${rows.map(row => `<li>${h(row.text)}</li>`).join('')}</ul>`;
  if (check.errors?.length) return `<div class="ct-care ct-art-check">${icon('alert', 14)}<div><b>A conferência da arte achou ${check.errors.length} erro(s)</b>${list(check.errors)}<small>Corrija na Prancheta e clique em <b>Conferir de novo</b>. Sem erro, a demanda segue para a etapa seguinte.</small></div></div>`;
  return `<div class="ct-art-ok">${icon('check', 14)}<div><b>Arte conferida, sem erro</b>${check.warnings?.length ? `<small class="dim">Para olhar:</small>${list(check.warnings)}` : ''}</div></div>`;
}

function resultsLine(content) {
  const r = content.results;
  if (!r) return '';
  const score = engagement(content);
  const parts = [[r.likes, 'curtidas'], [r.comments, 'comentários'], [r.saves, 'salvamentos'], [r.shares, 'compartilhamentos'], [r.views, 'visualizações']]
    .filter(([value]) => value !== null && value !== undefined).map(([value, label]) => `${h(value)} ${label}`);
  return `<p class="ct-results">${parts.join(' · ')}${score !== null ? ` · <b>engajamento ${h(score)}</b>` : ''}</p>`;
}

/**
 * "Texto do post" no painel de uma demanda de post. Sem `content`, só na etapa de entrada: o botão "Escrever com IA".
 * Post publicado não muda mais: só os números.
 */
export function contentSectionHtml(c, demand, flow, post) {
  if (flow?.kind !== 'post') return '';
  const content = demand.content;
  const ids = contentSteps(c, flow, content || {});
  const id = h(demand.id);
  if (!content) {
    if (!ids || demand.stepId !== ids.entry) return '';
    return `<section class="pd-section cp-section"><div class="pd-section-head"><h3>Conteúdo automático</h3></div>
      <p class="dim">A IA escreve o texto desta demanda na próxima copy (ou em "Escrever agora"), com a voz da marca padrão.</p>
      <div><button type="button" class="secondary" data-cp="ai" data-id="${id}" aria-pressed="false">${icon('spark', 14)} Escrever com IA</button></div></section>`;
  }
  const steps = flow.steps || [], at = stepId => steps.findIndex(step => step.id === stepId);
  const written = hasText(content, post), published = isPublished(demand, flow, post);
  const textStep = ids?.text, artIndex = ids ? at(ids.art) : -1;
  const next = textStep ? steps[at(textStep) + 1] : null;
  const pending = (content.adjustments || []).filter(item => !item.done);
  const art = c.s.contentStudio?.art || {};
  const photoCover = !published && art.person && art.person !== 'no' && (art.photos || []).length > 0;
  const usesPhoto = content.personCover ?? art.person === 'yes';
  const buttons = [];
  if (!published) {
    if (!written && ids && demand.stepId === ids.entry) buttons.push(`<button type="button" class="secondary" data-cp="ai" data-id="${id}" aria-pressed="${content.ai !== false}">${icon('spark', 14)} ${content.ai !== false ? 'A IA vai escrever' : 'Escrever com IA'}</button>`);
    buttons.push(`<button type="button" class="secondary" data-cp="edit" data-id="${id}">${icon('edit', 14)} ${written ? 'Editar' : 'Escrever o texto'}</button>`);
    if (written) buttons.push(`<button type="button" class="secondary" data-cp="adjust" data-id="${id}">${icon('chat', 14)} Pedir ajuste</button>`);
    if (photoCover) buttons.push(`<button type="button" class="secondary" data-cp="person-cover" data-id="${id}" aria-pressed="${usesPhoto}">${icon('users', 14)} ${usesPhoto ? 'Capa com a sua foto' : 'Capa sem a sua foto'}</button>`);
    if (content.pranchetaId) {
      buttons.push(`<a class="secondary" href="#prancheta/editor/${encodeURIComponent(content.pranchetaId)}">${icon('palette', 14)} Abrir arte</a>`);
      if (content.artCheck) buttons.push(`<button type="button" class="secondary" data-cp="check" data-id="${id}">${icon('check', 14)} Conferir de novo</button>`);
    }
    if (written && artIndex >= 0 && at(demand.stepId) >= artIndex) buttons.push(`<button type="button" class="${content.pranchetaId ? 'secondary' : 'primary'}" data-cp="art" data-id="${id}">${icon(content.pranchetaId ? 'refresh' : 'palette', 14)} ${content.pranchetaId ? 'Montar arte de novo' : 'Montar arte agora'}</button>`);
    if (written && textStep && demand.stepId === textStep && next) buttons.push(`<button type="button" class="primary" data-cp="approve" data-id="${id}" data-from="${h(textStep)}" data-to="${h(next.id)}">${icon('check', 14)} Aprovar texto</button>`);
  } else {
    if (content.pranchetaId) buttons.push(`<a class="secondary" href="#prancheta/editor/${encodeURIComponent(content.pranchetaId)}">${icon('palette', 14)} Abrir arte</a>`);
    buttons.push(`<button type="button" class="primary" data-cp="results" data-id="${id}">${icon('chart', 14)} ${content.results ? 'Mudar os números' : 'Anotar os números'}</button>`);
  }
  const origin = content.origin === 'pesquisa' ? 'da pesquisa do dia' : 'ideia da equipe';
  return `<section class="pd-section cp-section"><div class="pd-section-head"><h3>Texto do post</h3><p class="ct-detail-meta">${badge(formatName(content.format))}${badge(goalName(content.goal))}${content.heat !== null && content.heat !== undefined ? badge(`calor ${content.heat}`, heatTone(content.heat)) : ''}</p></div>
    ${content.checks?.length ? `<p class="ct-care">${icon('alert', 14)} Conferir a voz: ${h(content.checks.join(', '))}</p>` : ''}
    ${artCheckHtml(content)}
    ${pending.length ? `<div class="ct-pending"><b>Ajuste pedido</b>${pending.map(item => `<p>"${h(item.note)}"${item.by ? ` <small class="dim">· ${h(item.by)}</small>` : ''}</p>`).join('')}<small class="dim">A IA está reescrevendo.</small></div>` : ''}
    ${content.hook ? `<p class="ct-hook">${h(content.hook)}</p>` : ''}
    ${content.hooks?.length ? `<p class="dim">Outros ganchos: ${content.hooks.map(h).join(' · ')}</p>` : ''}
    ${!written ? `<p class="dim">${content.thesis ? h(content.thesis) : 'Ainda sem texto.'}</p>` : ''}
    ${content.slides?.length ? `<ol class="ct-slides">${content.slides.map(slide => `<li>${slide.title ? `<b>${h(slide.title)}</b>` : ''}${slide.text ? `<p>${h(slide.text)}</p>` : ''}</li>`).join('')}</ol>` : ''}
    ${content.word ? `<p><span class="dim">Comenta</span> <b>${h(content.word)}</b> → ${h(content.material)}</p>` : ''}
    ${content.sources?.length ? `<div><span class="dim">Fontes</span>${sourcesHtml(content.sources)}</div>` : ''}
    ${resultsLine(content)}
    <p><small class="dim">Origem: ${origin}${content.late ? ` · escrito atrasado, às ${h(content.late)}` : ''}${content.writtenAt ? ` · escrito em ${h(fmt(content.writtenAt, zoneOf(c), true))}` : ''}</small></p>
    <div class="ct-actions">${buttons.join('')}</div>
  </section>`;
}

// ---- Formulários --------------------------------------------------------------------------------

function editForm(c, demand, post) {
  const content = demand.content || {};
  const canCaption = !c.access?.modules || c.access.modules.includes('marketing');
  const slides = (content.slides?.length ? content.slides : [{ title: '', text: '' }]).map(slide => [slide.title, slide.text].filter(Boolean).join('\n')).join('\n\n---\n\n');
  return `<form class="settings-form ct-edit" data-cp-form="edit" data-id="${h(demand.id)}">
    <label>Título da arte<input name="title" maxlength="${max.title}" required value="${h(content.title || demand.title)}"></label>
    <div class="field-grid"><label>Formato<select name="format">${contentFormats.map(([key, name]) => `<option value="${key}"${content.format === key ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label>
      <label>Objetivo<select name="goal">${contentGoals.map(([key, name]) => `<option value="${key}"${content.goal === key ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label></div>
    <label>Gancho<input name="hook" maxlength="${max.hook}" value="${h(content.hook || '')}"></label>
    <label>Slides<small class="dim">Separe os slides com uma linha só com ---. A primeira linha de cada slide é o título.</small><textarea name="slides" rows="12">${h(slides)}</textarea></label>
    ${canCaption ? `<label>Legenda<small class="dim">Vai para o post desta demanda no Planejador social.</small><textarea name="caption" rows="5" maxlength="${max.caption}">${h(post?.summary || '')}</textarea></label>` : ''}
    <label>Palavra do "Comenta"<input name="word" maxlength="30" value="${h(content.word || '')}" placeholder="Vazio: sem Comenta"><small class="dim">Só vale palavra com material em Marketing → Marca.</small></label>
    <div class="tx-actions"><button type="button" class="secondary" data-act="close">Cancelar</button><button class="primary">Salvar texto</button></div><p class="form-status" role="alert"></p></form>`;
}

const adjustForm = demand => `<form class="settings-form" data-cp-form="adjust" data-id="${h(demand.id)}">
  <label>O que mudar<textarea name="note" rows="4" required maxlength="${max.note}" placeholder="Ex.: mais curto, sem número no gancho"></textarea></label>
  <fieldset class="ct-checks ct-scope"><legend>Vale só para este post ou para sempre?</legend><label><input type="radio" name="scope" value="post" checked> Só este post</label><label><input type="radio" name="scope" value="forever"> Para sempre (vira lição)</label></fieldset>
  <label class="ct-rule">A regra que a IA vai seguir<small class="dim">Uma linha, no imperativo: "Nunca...", "Sempre..." ou "Troque X por Y". Confira antes de gravar.</small><input name="rule" maxlength="300"></label>
  <div class="tx-actions"><button type="button" class="secondary" data-act="close">Cancelar</button><button class="primary">Pedir ajuste</button></div><p class="form-status" role="alert"></p></form>`;

const resultsForm = demand => {
  const r = demand.content?.results || {};
  const n = (name, label) => `<label>${label}<input type="number" min="0" name="${name}" value="${r[name] ?? ''}"></label>`;
  return `<form class="settings-form" data-cp-form="results" data-id="${h(demand.id)}">
    <div class="field-grid">${n('likes', 'Curtidas')}${n('comments', 'Comentários')}</div><div class="field-grid">${n('saves', 'Salvamentos')}${n('shares', 'Compartilhamentos')}${n('views', 'Visualizações')}</div>
    <small class="dim">Curtidas e comentários bastam. Salvamentos e compartilhamentos aparecem só para quem é dono da conta, no app do Instagram.</small>
    <div class="tx-actions"><button type="button" class="secondary" data-act="close">Cancelar</button><button class="primary">Salvar números</button></div><p class="form-status" role="alert"></p></form>`;
};
const resultsData = f => Object.fromEntries(['likes', 'comments', 'saves', 'shares', 'views'].map(key => [key, f.get(key) === '' || f.get(key) === null ? null : Number(f.get(key))]));

export function installContentProduction({ c, mutate, flash, dialog, close, render }) {
  const here = () => c.view === 'production';
  const demandOf = id => (c.s.demands || []).find(row => row.id === id);
  const postOf = demand => (c.s.socialPosts || []).find(row => row.id === demand?.postId);
  let radarId = '';
  const openResearch = () => {
    const radars = c.s.contentRadars || [];
    dialog('Pesquisa do dia', researchPanelHtml(c, radars.find(row => row.id === radarId) || radars.at(-1) || null));
  };

  document.addEventListener('change', event => {
    if (!here()) return;
    if (event.target.matches?.('[data-cp-radar]')) { radarId = event.target.value; close(); openResearch(); return; }
    // "Para sempre": a regra começa com o que a pessoa pediu, para ela conferir e ajustar.
    if (event.target.matches?.('[data-cp-form="adjust"] input[value="forever"]')) {
      const form = event.target.closest('form'), rule = form.querySelector('input[name="rule"]');
      if (rule && !rule.value.trim()) rule.value = form.querySelector('textarea[name="note"]')?.value.trim() || '';
      rule?.focus();
    }
  });

  document.addEventListener('click', async event => {
    const el = event.target.closest('[data-cp]');
    if (!el || !here()) return;
    const act = el.dataset.cp, id = el.dataset.id, demand = demandOf(id);
    try {
      if (act === 'research') { radarId = ''; openResearch(); return; }
      if (act === 'open-demand') { close(); return; }
      if (act === 'run') {
        el.disabled = true;
        await mutate({ type: 'content-run', data: { step: el.dataset.step } });
        close(); render();
        flash(el.dataset.step === 'research' ? 'Pesquisa na fila. As pautas mais quentes viram demandas em alguns minutos.' : 'Copy na fila. Os textos aparecem nas demandas em alguns minutos.');
        return;
      }
      if (act === 'adopt') {
        el.disabled = true;
        const made = await mutate({ type: 'content-adopt', data: { radarId: el.dataset.radar, index: Number(el.dataset.index) } });
        render(); close(); openResearch();
        flash(`Virou demanda${demandOf(made)?.code ? ` (${demandOf(made).code})` : ''}.`);
        return;
      }
      if (!demand) return;
      if (act === 'ai') {
        const on = el.getAttribute('aria-pressed') !== 'true';
        await mutate({ type: 'content-ai', id, data: { ai: on } }); render();
        flash(on ? 'A IA escreve esta demanda na próxima copy.' : 'A IA não escreve mais esta demanda.');
      }
      if (act === 'edit') dialog(`Texto do post · ${demand.code}`, editForm(c, demand, postOf(demand)));
      if (act === 'adjust') dialog(`Pedir ajuste · ${demand.code}`, adjustForm(demand));
      if (act === 'results') dialog(`Números · ${demand.code}`, resultsForm(demand));
      if (act === 'approve') {
        el.disabled = true;
        await mutate({ type: 'demand-move', id, data: { from: el.dataset.from, to: el.dataset.to } }); render();
        flash('Texto aprovado.');
      }
      if (act === 'person-cover') {
        const art = c.s.contentStudio?.art || {};
        const usesPhoto = demand.content.personCover ?? art.person === 'yes';
        await mutate({ type: 'content-post', id, data: { personCover: !usesPhoto } }); render();
        flash(!usesPhoto ? 'A capa vai usar a sua foto.' : 'A capa vai sem a sua foto.');
      }
      if (act === 'check') {
        const result = await mutate({ type: 'content-check', id }) || {};
        render();
        flash(result.errors ? `A arte ainda tem ${result.errors} erro(s). Corrija na Prancheta.` : 'Arte conferida, sem erro.');
      }
      if (act === 'art') {
        if (demand.content.pranchetaId && !await ask('Montar a arte de novo?', { text: 'A arte nova vira outro arquivo na Prancheta; a atual continua lá.', ok: 'Montar de novo' })) return;
        const images = contentConfig(c.s, 'art').images || 'none';
        const paid = slidesWithImages(demand.content, images).length;
        if (paid && !await ask(`Gerar ${paid} imagem${paid === 1 ? '' : 'ns'} com IA?`, { text: 'Cada imagem é cobrada na sua OpenAI. Para montar sem imagem, mude "Imagens com IA" na automação Conteúdo · Arte, em Automações.', ok: 'Gerar e montar' })) return;
        el.disabled = true;
        await mutate({ type: 'content-run', id, data: { step: 'art', demandId: id } }); render();
        flash('Arte na fila. Ela aparece na Prancheta em alguns minutos.');
      }
    } catch (error) { el.disabled = false; flash(error.message, true); }
  });

  document.addEventListener('submit', async event => {
    const form = event.target.closest('[data-cp-form]');
    if (!form || !here()) return;
    event.preventDefault();
    const f = new FormData(form), status = form.querySelector('.form-status'), id = form.dataset.id;
    const button = form.querySelector('button:not([type=button])');
    if (button) button.disabled = true;
    try {
      const kind = form.dataset.cpForm, demand = demandOf(id);
      if (kind === 'edit') {
        const slides = String(f.get('slides') || '').split(/\n\s*---\s*\n/).map(block => block.trim()).filter(Boolean).map((block, index) => {
          const [title, ...rest] = block.split('\n');
          return { title: title.trim(), text: rest.join('\n').trim(), art: demand?.content?.slides?.[index]?.art || '' };
        });
        await mutate({ type: 'content-post', id, data: { title: f.get('title'), format: f.get('format'), goal: f.get('goal'), hook: f.get('hook'), slides, word: f.get('word'),
          ...(f.has('caption') ? { caption: f.get('caption') } : {}) } });
        close(); render(); flash('Texto salvo.');
      }
      if (kind === 'adjust') {
        const forever = f.get('scope') === 'forever', rule = String(f.get('rule') || '').trim();
        if (forever && !rule) throw new Error('Escreva a regra da lição, em uma linha.');
        await mutate({ type: 'content-adjust', id, data: { note: f.get('note') } });
        if (forever) await mutate({ type: 'content-lesson', data: { rule, said: f.get('note'), demand: demand?.code } });
        close(); render();
        flash(forever ? 'Ajuste pedido e lição guardada. A IA reescreve em alguns minutos.' : 'Ajuste pedido. A IA reescreve em alguns minutos.');
      }
      if (kind === 'results') { await mutate({ type: 'content-results', id, data: resultsData(f) }); close(); render(); flash('Números anotados.'); }
    } catch (error) {
      if (status) status.textContent = error.message; else flash(error.message, true);
      if (button) button.disabled = false;
    }
  });
}
