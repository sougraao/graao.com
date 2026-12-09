// Marketing → Conteúdo automático: o quadro dos posts (ideias, texto para aprovar, arte, pronto, postado), a pesquisa
// do dia com a nota de calor, o perfil e as fontes, e as três automações (pesquisa, copy e arte). Nada é postado
// daqui: a pessoa aprova o texto, confere a arte na Prancheta e leva o post ao Planejador social.
import { icon } from './icons.js';
import { badge, fmt, h, pageShell } from './screens.js';
import { ask } from './ask.js';
import { defaultBoard } from './brand-data.js';
import { artExtras, artImageModes, artQualities, boardColumns, columnName, contentFlows, contentFormats, contentGoals, contentLimits as max, contentSteps, engagement, formatName, interviewLeft, interviewQuestions, personModes, slidesWithImages, weeklyReview } from './content-data.js';

const ui = { section: 'board', radar: '' };
const sections = [['board', 'Quadro', 'list'], ['research', 'Pesquisa do dia', 'search'], ['review', 'Revisão da semana', 'chart'], ['profile', 'Perfil e fontes', 'sliders']];
const goalName = id => contentGoals.find(([key]) => key === id)?.[1] || id;
const stepName = id => contentSteps.find(([key]) => key === id)?.[1] || id;
const studioOf = c => {
  const studio = c.s.contentStudio || {};
  return { profile: studio.profile || {}, sources: studio.sources || {}, art: studio.art || {}, runs: studio.runs || {}, reviews: studio.reviews || [] };
};
const cardsOf = c => c.s.contentCards || [];
const canAutomate = c => !c.access?.modules || c.access.modules.includes('automation');
const lines = value => (Array.isArray(value) ? value : []).join('\n');
const heatTone = heat => (heat >= 80 ? 'red' : heat >= 60 ? 'pink' : 'blue');
const hasText = card => Boolean(card.caption || card.slides?.some(slide => slide.title || slide.text));

/** Sem quem é a marca e o público, a IA inventaria: o servidor recusa e a tela avisa antes. */
function profileReady(c) {
  const { profile } = studioOf(c);
  const voice = defaultBoard(c.s.brandBoards)?.voice || {};
  return Boolean((profile.about || voice.summary) && (profile.audience || voice.audience));
}

function flowState(c, key) {
  const row = (c.s.workflows || []).find(item => item.contentFlow === key);
  if (!row) return { row: null, text: 'não criada' };
  if (key !== 'research') return { row, text: row.active ? 'ligada' : 'desligada' };
  const config = row.triggers?.[0]?.config || {};
  const days = config.frequency === 'weekdays' ? 'de segunda a sexta' : config.frequency === 'weekly' ? 'uma vez por semana' : 'todo dia';
  return { row, text: row.active ? `ligada · ${h(config.time || '07:00')} ${days}` : 'desligada' };
}

function runLine(c, step) {
  const run = studioOf(c).runs[step];
  if (!run) return '<small class="dim">Ainda não rodou.</small>';
  const at = run.at ? fmt(run.at, c.s.profile.timezone, true) : '';
  if (run.status === 'running') return `<small class="ct-run is-running">${icon('refresh', 13)} Rodando… pode levar alguns minutos.</small>`;
  if (run.status === 'error') return `<small class="ct-run is-error">${icon('alert', 13)} ${h(run.message || 'Não deu certo.')} · ${h(at)}</small>`;
  return `<small class="ct-run is-ok">${icon('check', 13)} ${h(run.message || 'Feito')} · ${h(at)}</small>`;
}

function statusStrip(c) {
  const steps = [['research', 'search'], ['write', 'edit'], ['art', 'palette']];
  const anyFlow = contentFlows.some(flow => flowState(c, flow.key).row);
  const button = canAutomate(c)
    ? `<button type="button" class="secondary" data-ct="automation">${icon('flow', 15)} ${anyFlow ? 'Mudar automação' : 'Ligar automação'}</button>`
    : '<small class="dim">Para ligar as automações, peça à agência a permissão de Automações.</small>';
  return `<section class="surface ct-status" aria-label="Etapas do conteúdo automático">
    ${steps.map(([step, glyph], index) => {
      const flow = contentFlows[index];
      const state = flowState(c, flow.key);
      return `<div class="ct-step"><header>${icon(glyph, 16)}<b>${h(stepName(step))}</b>${state.row ? badge(state.row.active ? 'Automação ligada' : 'Automação desligada', state.row.active ? 'green' : '') : ''}</header>
        <p class="dim">${h(flow.summary)}</p><small class="dim">Automação: ${state.text}</small>${runLine(c, step)}</div>`;
    }).join('')}
    <footer class="ct-status-foot">${button}<small class="dim">Pesquisa, copy e arte usam a OpenAI de quem pediu ou ligou a automação, e contam no limite de IA da subconta.</small></footer>
  </section>`;
}

function cardTile(card) {
  const pending = (card.adjustments || []).some(item => !item.done);
  return `<button type="button" class="ct-card" data-ct="open" data-id="${h(card.id)}" aria-label="Abrir o card ${card.number}">
    <span class="ct-card-top"><b>#${card.number}</b>${card.priority ? `<span class="ct-star" title="Prioridade">${icon('star', 13)}</span>` : ''}${card.heat !== null && card.heat !== undefined ? badge(`calor ${card.heat}`, heatTone(card.heat)) : ''}</span>
    <span class="ct-card-title">${h(card.title || 'Sem título')}</span>
    <span class="ct-card-meta">${badge(formatName(card.format))}${card.word ? badge(`Comenta ${card.word}`, 'blue') : ''}${pending ? badge('ajuste pedido', 'pink') : ''}${card.checks?.length ? `<span class="ct-warn" title="${h(card.checks.join(', '))}">${icon('alert', 13)} voz</span>` : ''}${card.pranchetaId ? `<span class="ct-art" title="Arte na Prancheta">${icon('palette', 13)}</span>` : ''}</span>
  </button>`;
}

function board(c) {
  const cards = cardsOf(c);
  const archived = cards.filter(card => card.column === 'archived').length;
  // Prioridade primeiro, depois a pauta mais quente, depois a mais antiga.
  const heatOf = card => (card.heat === null || card.heat === undefined ? -1 : card.heat);
  const order = (a, b) => (b.priority === true) - (a.priority === true) || heatOf(b) - heatOf(a) || (a.number || 0) - (b.number || 0);
  return `<div class="ct-board">${boardColumns.map(([id, name]) => {
    let rows = cards.filter(card => card.column === id).sort(order);
    const total = rows.length;
    if (id === 'posted') rows = rows.sort((a, b) => String(b.postedAt).localeCompare(String(a.postedAt))).slice(0, 12);
    return `<section class="ct-col" aria-label="${h(name)}"><header><b>${h(name)}</b><span class="ct-count">${total}</span></header>
      ${id === 'ideas' ? `<button type="button" class="ct-add" data-ct="idea">${icon('plus', 14)} Nova ideia</button>` : ''}
      ${rows.length ? rows.map(cardTile).join('') : `<p class="ct-col-empty">${{ ideas: 'Ideias da equipe e as pautas mais quentes da pesquisa aparecem aqui.', review: 'A copy do dia deixa os textos aqui para você aprovar.', approved: 'Aprovou o texto? A arte é montada na Prancheta.', ready: 'Arte pronta: confira na Prancheta e leve ao Planejador social.', posted: 'Marque como postado com o link do post.' }[id]}</p>`}
      ${id === 'posted' && total > rows.length ? `<small class="dim">Mostrando os 12 mais recentes de ${total}.</small>` : ''}
    </section>`;
  }).join('')}</div>
  ${archived ? `<p class="ct-archive-link"><button type="button" class="text-link" data-ct="archive">${icon('box', 14)} Arquivo (${archived})</button></p>` : ''}`;
}

// Como no kit: a pesquisa diz se rodou atrasada, quantas fontes leu e quais falharam.
// A conferência da arte (como a do kit): erro segura o card em Aprovado; aviso é para olhar.
function artCheckView(card) {
  const check = card.artCheck;
  if (!card.pranchetaId || !check) return '';
  const list = rows => `<ul>${rows.map(row => `<li>${h(row.text)}</li>`).join('')}</ul>`;
  if (check.errors?.length) return `<div class="ct-care ct-art-check">${icon('alert', 14)}<div><b>A conferência da arte achou ${check.errors.length} erro(s)</b>${list(check.errors)}<small>Corrija na Prancheta e clique em <b>Conferir de novo</b>. Sem erro, o card vai para Pronto para postar.</small></div></div>`;
  return `<div class="ct-art-ok">${icon('check', 14)}<div><b>Arte conferida, sem erro</b>${check.warnings?.length ? `<small class="dim">Para olhar:</small>${list(check.warnings)}` : ''}</div></div>`;
}

function radarWarnings(radar) {
  const read = radar.sourcesTotal ? `Fontes lidas: ${radar.sourcesRead ?? 0} de ${radar.sourcesTotal}.` : '';
  const late = radar.late ? `Rodou atrasada, às ${h(radar.late)}.` : '';
  const failed = radar.failed || [];
  if (!late && !failed.length) return read ? `<p class="dim ct-radar-read">${read}</p>` : '';
  return `<div class="ct-care ct-radar-warn">${icon('alert', 14)}<div>${[late, read, failed.length ? `${failed.length} fonte(s) falharam:` : ''].filter(Boolean).join(' ')}
    ${failed.length ? `<ul>${failed.map(item => `<li><b>${h(item.source)}</b> · ${h(item.reason)}</li>`).join('')}</ul>` : ''}</div></div>`;
}

function research(c) {
  const radars = [...(c.s.contentRadars || [])].reverse();
  if (!radars.length) return `<div class="surface empty">${icon('search', 26)}<strong>Ainda não houve pesquisa</strong><p>A pesquisa do dia busca na web o que o público da marca está falando, dá uma nota de calor de 0 a 100 para cada assunto e guarda o link e a data de cada fonte.</p><button type="button" class="primary" data-ct="run" data-step="research">${icon('search', 15)} Pesquisar agora</button></div>`;
  const radar = radars.find(row => row.id === ui.radar) || radars[0];
  const taken = new Set(cardsOf(c).map(card => card.radarId && card.topic ? `${card.radarId}|${card.topic}` : '').filter(Boolean));
  return `<div class="ct-radar-head"><label>Dia<select data-ct-set="radar">${radars.slice(0, 30).map(row => `<option value="${h(row.id)}"${row.id === radar.id ? ' selected' : ''}>${h(row.date.split('-').reverse().join('/'))} · ${row.topics.length} assuntos</option>`).join('')}</select></label>
      ${radar.notes ? `<p class="dim">${h(radar.notes)}</p>` : ''}</div>
    ${radarWarnings(radar)}
    <ol class="ct-topics">${radar.topics.map(topic => `<li class="surface ct-topic">
      <header>${badge(`calor ${topic.heat}`, heatTone(topic.heat))}<b>${h(topic.title)}</b>${badge(formatName(topic.format))}</header>
      ${topic.what ? `<p>${h(topic.what)}</p>` : ''}
      ${topic.angle ? `<p><span class="dim">Ângulo:</span> ${h(topic.angle)}</p>` : ''}${topic.hook ? `<p><span class="dim">Gancho:</span> ${h(topic.hook)}</p>` : ''}
      ${topic.care ? `<p class="ct-care">${icon('alert', 13)} ${h(topic.care)}</p>` : ''}
      <ul class="ct-sources">${topic.sources.map(source => `<li><a href="${h(source.url)}" target="_blank" rel="noopener noreferrer">${h(source.title || source.url)}</a>${source.date ? ` <small class="dim">${h(source.date)}</small>` : ''}</li>`).join('')}</ul>
      <footer>${taken.has(`${radar.id}|${topic.title}`) ? '<small class="dim">Já virou card.</small>' : `<button type="button" class="secondary" data-ct="topic-idea" data-radar="${h(radar.id)}" data-index="${radar.topics.indexOf(topic)}">${icon('plus', 14)} Virar ideia</button>`}</footer>
    </li>`).join('')}</ol>
    ${radar.skipped?.length ? `<details class="ct-skipped"><summary>Assuntos deixados de fora (${radar.skipped.length})</summary><ul>${radar.skipped.map(item => `<li><b>${h(item.title)}</b> · ${h(item.reason)}</li>`).join('')}</ul></details>` : ''}`;
}

/** Quantas imagens pagas a arte de um card gera agora, pela escolha do perfil. */
const paidImages = (card, mode) => slidesWithImages(card, mode || 'none').length;

// A fileira das fotos da capa (ou das referências do teste de estilo): mandar ou tirar uma foto troca só ela, sem
// apagar o que está digitado no perfil.
const photoRow = (c, kind = 'photos') => {
  const { art } = studioOf(c);
  const rows = art[kind] || [], limit = kind === 'references' ? max.references : max.photos;
  const alt = kind === 'references' ? 'Arte de referência da marca' : 'Foto para a capa';
  return `<div class="ct-photo-row" data-kind="${kind}">${rows.map(photo => `<figure class="ct-photo${kind === 'references' ? ' ct-ref' : ''}"><img src="/m/${encodeURIComponent(c.workspace || '')}/${encodeURIComponent(photo)}" alt="${alt}"><button type="button" class="icon-btn" data-ct="photo-remove" data-id="${h(photo)}" aria-label="Tirar">${icon('close', 12)}</button></figure>`).join('')}
    ${rows.length < limit ? `<label class="ct-photo-add">${icon('upload', 16)}<span>${kind === 'references' ? 'Mandar referência' : 'Mandar foto'}</span><input type="file" accept="image/jpeg,image/png,image/webp" data-ct-photo="${kind}" hidden></label>` : ''}</div>`;
};
const refreshPhotos = c => {
  for (const row of document.querySelectorAll('.ct-photo-row')) row.outerHTML = photoRow(c, row.dataset.kind);
  const test = document.querySelector('.ct-style-test');
  if (test) test.outerHTML = styleTestBlock(c);
};

// Teste de estilo (verificação 0 do kit): a capa e dois slides no estilo salvo, ao lado das referências, na Prancheta.
function styleTestBlock(c) {
  const { art } = studioOf(c);
  const test = art.styleTest || {};
  const file = test.fileId && (c.s.pranchetaFiles || []).some(row => row.id === test.fileId) ? test.fileId : '';
  const when = at => h(fmt(at, c.s.profile.timezone));
  const status = test.confirmed && file ? `${icon('check', 13)} Estilo confirmado em ${when(test.confirmed)}.` : file ? `Teste montado em ${when(test.at)}. Abra, compare com as referências e confirme.` : 'Ainda não testado.';
  return `<div class="ct-style-test"><span class="ct-photos-label">Teste de estilo<small class="dim">Mande até ${max.references} artes que a marca já postou e de que gosta. O graao monta uma capa e dois slides no estilo salvo, ao lado delas, na Prancheta. Sem IA e sem custo. Salve o perfil antes de montar.</small></span>
    ${photoRow(c, 'references')}
    <p class="ct-style-status${test.confirmed && file ? ' ok' : ''}">${status}</p>
    <div class="ct-style-actions"><button type="button" class="secondary" data-ct="style-test">${icon('palette', 14)} ${file ? 'Montar de novo' : 'Montar o teste'}</button>${file ? `<a class="secondary" href="#prancheta/editor/${encodeURIComponent(file)}">${icon('external', 14)} Abrir na Prancheta</a>${test.confirmed ? '' : `<button type="button" class="primary" data-ct="style-confirm">${icon('check', 14)} Está no estilo da marca</button>`}` : ''}</div></div>`;
}

function profileForm(c) {
  const { profile, sources, art } = studioOf(c);
  const voice = defaultBoard(c.s.brandBoards)?.voice || {};
  const area = (name, label, value, hint = '', rows = 3) => `<label>${label}${hint ? `<small class="dim">${hint}</small>` : ''}<textarea name="${name}" rows="${rows}">${h(value || '')}</textarea></label>`;
  const input = (name, label, value, more = '') => `<label>${label}<input name="${name}" value="${h(value ?? '')}" ${more}></label>`;
  const formats = profile.formats || contentFormats.map(([id]) => id);
  const lessons = profile.lessons || [];
  return `<form class="surface settings-form set-form ct-profile" data-ct-form="settings">
    <section class="set-section"><header class="set-head"><h2>A marca</h2><p class="dim">O que a IA precisa saber para escrever do jeito da marca. ${voice.summary ? 'O que ficar vazio vem da voz da marca padrão (Marketing → Marca).' : ''}</p>
      <button type="button" class="secondary ct-interview-btn" data-ct="interview">${icon('chat', 14)} ${interviewLeft(profile).length === interviewQuestions.length ? 'Fazer a entrevista' : interviewLeft(profile).length ? `Continuar a entrevista (faltam ${interviewLeft(profile).length})` : 'Refazer a entrevista'}</button></header><div class="set-body">
      ${area('about', 'Quem é a marca', profile.about, voice.summary ? `Vazio: "${h(voice.summary.slice(0, 80))}…"` : 'Obrigatório para rodar.')}
      ${area('audience', 'Para quem fala', profile.audience, voice.audience ? 'Vazio: vem da voz da marca.' : 'Obrigatório para rodar.', 2)}
      ${area('offer', 'O que vende', profile.offer, '', 2)}
      ${area('aim', 'Objetivo do perfil', profile.aim, 'O que você quer que aconteça quando alguém segue. Ex.: que marque uma avaliação pelo WhatsApp.', 2)}
      <div class="field-grid">${input('handle', '@ do perfil', profile.handle, 'maxlength="60" placeholder="@suamarca"')}${input('vocative', 'Como chama o público', profile.vocative, 'maxlength="60" placeholder="pessoal"')}</div>
      <div class="field-grid">${input('tone', 'Tom', profile.tone, 'maxlength="300" placeholder="direto, próximo, sem gíria"')}${input('cta', 'Chamada final padrão', profile.cta, 'maxlength="300"')}</div>
      <div class="field-grid"><label>Fala em<select name="person"><option value=""${!profile.person ? ' selected' : ''}>Não definido</option><option value="eu"${profile.person === 'eu' ? ' selected' : ''}>Eu</option><option value="nos"${profile.person === 'nos' ? ' selected' : ''}>Nós</option></select></label>
        ${area('admired', 'Perfis que você admira', lines(profile.admired), 'Um por linha, com o que você gosta em cada um.', 2)}</div>
      <div class="field-grid">${area('use', 'Palavras que a marca usa', lines(profile.use), 'Uma por linha.', 3)}${area('avoid', 'Palavras que a marca evita', lines(profile.avoid), 'Uma por linha. A conferência de voz aponta.', 3)}</div>
      ${area('forbidden', 'O que a marca nunca diz', profile.forbidden, '', 2)}
      ${area('hooks', 'Ganchos que já funcionaram', profile.hooks, '', 2)}
      ${area('bestPost', 'O post que mais deu certo', profile.bestPost, 'O link ou a descrição, e por que você acha que funcionou.', 2)}
      ${area('notes', 'Outras observações', profile.notes, '', 2)}
    </div></section>
    <section class="set-section"><header class="set-head"><h2>Posts do dia</h2><p class="dim">A copy do dia escreve até a meta, primeiro as ideias priorizadas.</p></header><div class="set-body">
      <div class="field-grid">${input('postsPerDay', 'Posts por dia', profile.postsPerDay || 2, `type="number" min="1" max="${max.postsPerDay}"`)}
        <fieldset class="ct-checks"><legend>Formatos</legend>${contentFormats.map(([id, name]) => `<label><input type="checkbox" name="formats" value="${id}"${formats.includes(id) ? ' checked' : ''}> ${h(name)}</label>`).join('')}</fieldset></div>
      ${area('freebies', 'Materiais do "Comenta PALAVRA"', (profile.freebies || []).map(item => `${item.word}: ${item.material}`).join('\n'), 'Um por linha, como "ROTEIRO: guia em PDF com 10 roteiros". Sem material aqui, a IA não pede comentário com palavra.', 3)}
    </div></section>
    <section class="set-section"><header class="set-head"><h2>Fontes da pesquisa</h2><p class="dim">Onde a pesquisa do dia procura. Cada assunto volta com link e data da fonte.</p></header><div class="set-body">
      ${area('terms', 'Termos de busca', lines(sources.terms), 'Um por linha, até 10.', 3)}
      <div class="field-grid">${area('sites', 'Sites', lines(sources.sites), 'Um por linha.', 3)}${area('youtube', 'Canais do YouTube', lines(sources.youtube), 'Um por linha.', 3)}</div>
      <div class="field-grid">${area('reddit', 'Comunidades do Reddit', lines(sources.reddit), 'Uma por linha.', 2)}${area('instagram', 'Perfis do Instagram', lines(sources.instagram), 'Um por linha.', 2)}</div>
      ${area('sourceAvoid', 'O que não pesquisar', sources.avoid, '', 2)}
    </div></section>
    <section class="set-section"><header class="set-head"><h2>Arte</h2><p class="dim">O carrossel sai nas cores e fontes da marca padrão, editável na Prancheta. Descreva o estilo da marca para as imagens seguirem o mesmo visual.</p></header><div class="set-body">
      ${area('artStyle', 'Estilo visual em uma frase', art.style, 'Ex.: foto editorial em luz natural, tons quentes, muito respiro.', 2)}
      ${area('artCover', 'Como é a capa de referência', art.cover, 'Descreva a capa que melhor representa a marca: enquadramento, luz, onde fica o título.', 2)}
      ${area('artNever', 'O que nunca aparece na arte', lines(art.never), 'Um por linha. Ex.: banco de imagem com gente sorrindo para a câmera.', 3)}
      <fieldset class="ct-checks ct-extras"><legend>Enfeites permitidos</legend><small class="dim">Só marque o que aparece nas referências da marca. Sem nada marcado, a arte fica só com foto, título e texto.</small>${artExtras.map(([id, name]) => `<label><input type="checkbox" name="extras" value="${id}"${(art.extras || []).includes(id) ? ' checked' : ''}> ${h(name)}</label>`).join('')}</fieldset>
      <div class="field-grid"><label>Imagens com IA<select name="images">${artImageModes.map(([id, name]) => `<option value="${id}"${(art.images || 'none') === id ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label>
        <label>Qualidade das imagens<select name="quality">${artQualities.map(([id, name]) => `<option value="${id}"${(art.quality || 'medium') === id ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label></div>
      <div class="field-grid"><label>Você aparece nas capas?<select name="artPerson">${personModes.map(([id, name]) => `<option value="${id}"${(art.person || 'no') === id ? ' selected' : ''}>${h(name)}</option>`).join('')}</select><small class="dim">Com "sim", a capa usa uma foto real sua, sem edição por IA e sem custo.</small></label>
        <div class="ct-photos"><span class="ct-photos-label">Suas fotos (até ${max.photos})<small class="dim">Nítidas: de frente, três quartos, sorrindo, meio corpo e a pose que você mais usa.</small></span>
          ${photoRow(c)}</div></div>
      ${styleTestBlock(c)}
      <label class="switch-row"><span><b>As automações podem gerar imagens pagas</b><br><small class="dim">Cada imagem é cobrada na OpenAI de quem salvou a automação. Desligado, a automação monta a arte sem imagem e você gera depois em "Montar arte agora".</small></span><input type="checkbox" name="paidAuto"${art.paidAuto ? ' checked' : ''}></label>
    </div></section>
    <footer class="set-foot"><p class="form-status" role="alert"></p><button class="primary">Salvar perfil</button></footer>
  </form>
  <section class="surface padded ct-lessons"><h2>Lições</h2><p class="dim">Regras que a IA segue nas próximas pesquisas e textos. Nascem dos seus pedidos de ajuste ou do chat.</p>
    ${lessons.length ? `<ul>${[...lessons].reverse().map(item => `<li><span>${h(item.rule)}${item.said ? ` <small class="dim">· "${h(item.said)}"</small>` : ''}</span><button type="button" class="icon-btn" data-ct="lesson-remove" data-id="${h(item.id)}" aria-label="Tirar a lição">${icon('close', 14)}</button></li>`).join('')}</ul>` : ''}
    <form class="ct-lesson-form" data-ct-form="lesson"><input name="rule" maxlength="300" required placeholder="Ex.: nunca citar número sem fonte" aria-label="Nova lição"><button class="secondary">${icon('plus', 14)} Guardar lição</button></form>
  </section>`;
}

// ---- Revisão da semana (receita 10 do kit) ------------------------------------------------------

const cardLink = row => `<button type="button" class="text-link" data-ct="open" data-id="${h(row.id)}">#${row.number} ${h(row.title || 'Sem título')}</button>`;

function reviewView(c) {
  const { profile, reviews } = studioOf(c);
  const cards = cardsOf(c);
  const week = weeklyReview({ cards, radars: c.s.contentRadars || [], lessons: profile.lessons || [] });
  const byNumber = number => cards.find(card => card.number === number) || { id: '', number, title: '' };
  const linkOf = row => cardLink({ ...byNumber(row.number), ...row, id: byNumber(row.number).id });
  const list = (rows, empty, extra = () => '') => rows.length ? `<ul class="ct-review-list">${rows.map(row => `<li>${linkOf(row)}${extra(row)}</li>`).join('')}</ul>` : `<p class="dim">${empty}</p>`;
  const lessons = profile.lessons || [];
  const past = [...reviews].reverse().slice(0, 5);
  return `<div class="ct-review">
    <section class="surface padded"><h2>O que foi postado nos últimos 7 dias</h2>
      <p class="dim">Engajamento = curtidas + 3 × comentários (comentário vale mais). A referência é a mediana de todos os posts com números anotados.</p>
      <div class="ct-review-stats"><div><b>${week.posted}</b><small>posts publicados</small></div><div><b>${week.average ?? '–'}</b><small>engajamento médio</small></div><div><b>${week.reference ?? '–'}</b><small>referência do perfil</small></div></div>
      ${week.best ? `<p><span class="dim">Melhor:</span> ${linkOf(week.best)} · ${week.best.engagement}</p>` : ''}
      ${week.worst ? `<p><span class="dim">Pior:</span> ${linkOf(week.worst)} · ${week.worst.engagement}</p>` : ''}
      ${week.best ? '<p class="dim">Pense no motivo provável: gancho, formato, assunto ou horário. Os ganchos que mais engajam já orientam a copy do dia.</p>' : ''}
      ${week.missingResults.length ? `<div class="ct-care">${icon('alert', 14)} Anote os números de: ${week.missingResults.map(linkOf).join(', ')}</div>` : ''}
    </section>
    <section class="surface padded"><h2>O quadro</h2>
      <h3>Esperando aprovação há mais de 3 dias</h3>${list(week.waitingApproval, 'Nenhum. Tudo em dia.', row => ` <small class="dim">${row.days} dias</small>`)}
      <h3>Prontos para postar há mais de 3 dias</h3>${list(week.waitingPost, 'Nenhum.', row => ` <small class="dim">${row.days} dias</small>`)}
      <h3>Ideias com mais de 30 dias</h3>${list(week.oldIdeas, 'Nenhuma.', row => ` <small class="dim">${row.days} dias</small>`)}
    </section>
    <section class="surface padded"><h2>A pesquisa</h2>
      <p>Na semana: ${week.research.days} dia(s) de pesquisa, ${week.research.topics} assunto(s) e ${week.research.becamePosts} card(s) saídos dela. Fonte que não trouxe nada em duas semanas pode sair; termo novo que apareceu muito pode entrar, em <button type="button" class="text-link" data-ct="section" data-id="profile">Perfil e fontes</button>.</p>
    </section>
    <section class="surface padded"><h2>As lições (${lessons.length})</h2>
      <p class="dim">Lições repetidas ou que se contradizem confundem a IA. Tire a que não vale mais.</p>
      ${lessons.length ? `<ul class="ct-review-lessons">${[...lessons].reverse().map(item => `<li><span>${h(item.rule)}${item.card ? ` <small class="dim">· card #${item.card}</small>` : ''}</span><button type="button" class="icon-btn" data-ct="lesson-remove" data-id="${h(item.id)}" aria-label="Tirar a lição">${icon('close', 14)}</button></li>`).join('')}</ul>` : '<p class="dim">Nenhuma lição ainda.</p>'}
    </section>
    <form class="surface padded settings-form" data-ct-form="review"><h2>Para a semana que vem</h2>
      <label>Decisões<small class="dim">De 1 a 3, uma por linha. Ex.: mais carrossel de erro comum; testar postar às 19h.</small><textarea name="decisions" rows="3" required></textarea></label>
      <label>Notas<textarea name="notes" rows="2" maxlength="2000"></textarea></label>
      <div class="tx-actions"><button class="primary">Gravar a revisão</button></div><p class="form-status" role="alert"></p>
    </form>
    ${past.length ? `<section class="surface padded"><h2>Revisões anteriores</h2><ul class="ct-review-past">${past.map(row => `<li><b>${h(fmt(row.at, c.s.profile.timezone))}</b>${row.summary ? ` <small class="dim">· ${row.summary.posted ?? 0} post(s), engajamento médio ${row.summary.average ?? '–'}</small>` : ''}<ul>${(row.decisions || []).map(item => `<li>${h(item)}</li>`).join('')}</ul>${row.notes ? `<p class="dim">${h(row.notes)}</p>` : ''}</li>`).join('')}</ul></section>` : ''}
  </div>`;
}

// ---- A entrevista (receita 03 do kit) -----------------------------------------------------------

function interviewForm(c, index) {
  const { profile } = studioOf(c);
  const item = interviewQuestions[index];
  const value = profile[item.field];
  const field = item.kind === 'line' ? `<input name="answer" maxlength="60" value="${h(value || '')}" placeholder="${h(item.example)}">`
    : item.kind === 'person' ? `<div class="field-grid"><label>Fala em<select name="person"><option value="eu"${profile.person !== 'nos' ? ' selected' : ''}>Eu</option><option value="nos"${profile.person === 'nos' ? ' selected' : ''}>Nós</option></select></label><label>Como chama quem segue<input name="vocative" maxlength="60" value="${h(profile.vocative || '')}" placeholder="pessoal"></label></div>`
    : item.field === 'freebies' ? `<textarea name="answer" rows="3" placeholder="${h(item.example)}">${h((profile.freebies || []).map(row => `${row.word}: ${row.material}`).join('\n'))}</textarea>`
    : `<textarea name="answer" rows="${item.kind === 'list' ? 4 : 3}" placeholder="${h(item.example)}">${h(Array.isArray(value) ? value.join('\n') : value || '')}</textarea>`;
  return `<form class="settings-form ct-interview" data-ct-form="interview" data-index="${index}">
    <p class="dim">Pergunta ${index + 1} de ${interviewQuestions.length} · responda do seu jeito, como se fosse um áudio para um amigo.</p>
    <progress max="${interviewQuestions.length}" value="${index}"></progress>
    <label class="ct-question"><b>${h(item.question)}</b><small class="dim">Exemplo: ${h(item.example.replace(/\n/g, ', '))}</small>${item.kind === 'person' ? '' : field}</label>
    ${item.kind === 'person' ? field : ''}
    <div class="tx-actions">${index ? `<button type="button" class="secondary" data-ct="interview-go" data-index="${index - 1}">Voltar</button>` : ''}<span class="ct-spacer"></span><button type="button" class="secondary" data-ct="interview-skip" data-index="${index}">Pular</button><button class="primary">${index === interviewQuestions.length - 1 ? 'Salvar e ver o resumo' : 'Salvar e seguir'}</button></div>
    <p class="form-status" role="alert"></p></form>`;
}

function interviewSummary(c) {
  const { profile } = studioOf(c);
  const row = (label, value) => `<li><span class="dim">${label}:</span> ${h(Array.isArray(value) ? value.join(', ') : value || 'não respondeu')}</li>`;
  return `<div class="ct-interview-summary"><ul>${row('Perfil', profile.handle)}${row('Sobre', profile.about)}${row('Público', profile.audience)}${row('Objetivo', profile.aim)}${row('Oferta', profile.offer)}${row('Tom', profile.tone)}</ul>
    <p>Está certo? Para mudar qualquer resposta, edite em <b>Perfil e fontes</b> ou refaça a entrevista.</p>
    <div class="tx-actions"><button type="button" class="secondary" data-ct="interview-go" data-index="0">Refazer</button><button type="button" class="primary" data-ct="interview-done">Está certo</button></div></div>`;
}

export function contentStudioScreen(c, ctx) {
  const ready = profileReady(c);
  const cta = `<button type="button" class="secondary" data-ct="run" data-step="research"${ready ? '' : ' disabled'}>${icon('search', 15)} Pesquisar agora</button>
    <button type="button" class="primary" data-ct="run" data-step="write"${ready ? '' : ' disabled'}>${icon('edit', 15)} Escrever agora</button>`;
  const body = ui.section === 'research' ? research(c) : ui.section === 'profile' ? profileForm(c) : ui.section === 'review' ? reviewView(c) : board(c);
  return pageShell({ title: 'Marketing', desc: 'Conteúdo automático: a pesquisa do dia, o texto para você aprovar e a arte na Prancheta. Nada é postado sem você.', className: 'ct-page', cta,
    tabs: { key: 'marketing', items: ctx.marketingTabs, current: 'content', label: 'Seções de marketing' },
    content: `${statusStrip(c)}
      ${ready ? '' : `<div class="surface ct-callout">${icon('alert', 18)}<div><b>Preencha o perfil de conteúdo</b><p class="dim">Sem saber quem é a marca e para quem ela fala, a IA não pesquisa nem escreve. A entrevista tem 13 perguntas curtas, uma de cada vez, e grava cada resposta.</p></div><button type="button" class="secondary" data-ct="section" data-id="profile">Preencher perfil</button><button type="button" class="primary" data-ct="interview">${icon('chat', 14)} Fazer a entrevista</button></div>`}
      <div class="ct-seg" role="tablist" aria-label="Partes do conteúdo automático">${sections.map(([id, name, glyph]) => `<button type="button" role="tab" aria-selected="${ui.section === id}" class="${ui.section === id ? 'on' : ''}" data-ct="section" data-id="${id}">${icon(glyph, 14)} ${name}</button>`).join('')}</div>
      ${body}` });
}

// ---- A ficha do card -----------------------------------------------------------------------

function history(c, card) {
  const rows = (card.history || []).slice(-8).reverse();
  return rows.length ? `<details class="ct-history"><summary>O que mudou (${card.history.length})</summary><ul>${rows.map(row => `<li><small class="dim">${h(fmt(row.at, c.s.profile.timezone, true))}</small> ${h(row.text)}</li>`).join('')}</ul></details>` : '';
}

function cardView(c, card) {
  const post = card.socialPostId ? (c.s.socialPosts || []).find(row => row.id === card.socialPostId) : null;
  const { art } = studioOf(c);
  const photoCover = art.person && art.person !== 'no' && (art.photos || []).length && ['ideas', 'review', 'approved', 'ready'].includes(card.column);
  const usesPhoto = card.personCover ?? art.person === 'yes';
  const personButton = photoCover ? `<button type="button" class="secondary" data-ct="person-cover" data-id="${h(card.id)}" aria-pressed="${usesPhoto}">${icon('users', 14)} ${usesPhoto ? 'Capa com a sua foto' : 'Capa sem a sua foto'}</button>` : '';
  const score = engagement(card);
  const r = card.results || {};
  const resultsLine = card.column === 'posted' && card.results ? `<p class="ct-results">${[r.likes !== null && `${r.likes} curtidas`, r.comments !== null && `${r.comments} comentários`, r.saves !== null && r.saves !== undefined && `${r.saves} salvamentos`, r.shares !== null && r.shares !== undefined && `${r.shares} compartilhamentos`, r.views !== null && r.views !== undefined && `${r.views} visualizações`].filter(Boolean).join(' · ')}${score !== null ? ` · <b>engajamento ${score}</b>` : ''}</p>` : '';
  const pending = (card.adjustments || []).filter(item => !item.done);
  const actions = {
    ideas: `<button type="button" class="secondary" data-ct="priority" data-id="${h(card.id)}">${icon('star', 14)} ${card.priority ? 'Tirar prioridade' : 'Priorizar'}</button><button type="button" class="secondary" data-ct="edit" data-id="${h(card.id)}">${icon('edit', 14)} Escrever o texto</button>${hasText(card) ? `<button type="button" class="primary" data-ct="move" data-to="review" data-id="${h(card.id)}">Mandar para aprovar</button>` : ''}`,
    review: `<button type="button" class="secondary" data-ct="adjust" data-id="${h(card.id)}">${icon('chat', 14)} Pedir ajuste</button><button type="button" class="secondary" data-ct="edit" data-id="${h(card.id)}">${icon('edit', 14)} Editar</button><button type="button" class="primary" data-ct="move" data-to="approved" data-id="${h(card.id)}">${icon('check', 14)} Aprovar texto</button>`,
    approved: `<button type="button" class="secondary" data-ct="move" data-to="review" data-id="${h(card.id)}">Voltar para aprovação</button>${card.pranchetaId ? `<a class="secondary" href="#prancheta/editor/${encodeURIComponent(card.pranchetaId)}" data-ct="prancheta" data-id="${h(card.id)}">${icon('palette', 14)} Abrir na Prancheta</a><button type="button" class="primary" data-ct="check" data-id="${h(card.id)}">${icon('check', 14)} Conferir de novo</button>` : `<button type="button" class="primary" data-ct="art" data-id="${h(card.id)}">${icon('palette', 14)} Montar arte agora</button>`}`,
    ready: `${card.pranchetaId ? `<a class="secondary" href="#prancheta/editor/${encodeURIComponent(card.pranchetaId)}" data-ct="prancheta" data-id="${h(card.id)}">${icon('palette', 14)} Abrir na Prancheta</a>` : ''}<button type="button" class="secondary" data-ct="art" data-id="${h(card.id)}">${icon('refresh', 14)} Refazer arte</button>
      ${post ? `<a class="secondary" href="#marketing/social" data-ct="social-open" data-id="${h(post.id)}">${icon('send', 14)} Abrir no Planejador</a>` : `<button type="button" class="secondary" data-ct="social" data-id="${h(card.id)}">${icon('send', 14)} Criar rascunho no Planejador</button>`}
      <button type="button" class="primary" data-ct="posted" data-id="${h(card.id)}">${icon('check', 14)} Marcar como postado</button>`,
    posted: `${card.link ? `<a class="secondary" href="${h(card.link)}" target="_blank" rel="noopener noreferrer">${icon('external', 14)} Ver o post</a>` : ''}<button type="button" class="secondary" data-ct="posted" data-id="${h(card.id)}">${icon('link', 14)} ${card.link ? 'Trocar o link' : 'Pôr o link'}</button><button type="button" class="primary" data-ct="results" data-id="${h(card.id)}">${icon('chart', 14)} ${card.results ? 'Mudar os números' : 'Anotar os números'}</button>`,
    archived: `<button type="button" class="primary" data-ct="move" data-to="restore" data-id="${h(card.id)}">${icon('undo', 14)} Trazer de volta</button>`
  }[card.column] || '';
  const discard = ['posted', 'archived'].includes(card.column) ? '' : `<button type="button" class="danger plain" data-ct="discard" data-id="${h(card.id)}">${icon('box', 14)} Descartar</button>`;
  return `<div class="ct-detail">
    <p class="ct-detail-meta">${badge(columnName(card.column), card.column === 'review' ? 'pink' : card.column === 'ready' ? 'green' : '')}${badge(formatName(card.format))}${badge(goalName(card.goal))}${card.heat !== null && card.heat !== undefined ? badge(`calor ${card.heat}`, heatTone(card.heat)) : ''}${card.postAt ? badge(`postar ${card.postAt.split('-').reverse().slice(0, 2).join('/')}`, 'blue') : ''}${card.priority ? badge('Prioridade', 'pink') : ''}</p>
    ${card.checks?.length ? `<p class="ct-care">${icon('alert', 14)} Conferir a voz: ${h(card.checks.join(', '))}</p>` : ''}
    ${artCheckView(card)}
    ${pending.length ? `<div class="ct-pending"><b>Ajuste pedido</b>${pending.map(item => `<p>"${h(item.note)}"${item.by ? ` <small class="dim">· ${h(item.by)}</small>` : ''}</p>`).join('')}<small class="dim">A IA está reescrevendo.</small></div>` : ''}
    ${card.hook ? `<p class="ct-hook">${h(card.hook)}</p>` : ''}
    ${card.thesis && !hasText(card) ? `<p>${h(card.thesis)}</p>` : ''}
    ${card.slides?.length ? `<ol class="ct-slides">${card.slides.map(slide => `<li>${slide.title ? `<b>${h(slide.title)}</b>` : ''}${slide.text ? `<p>${h(slide.text)}</p>` : ''}</li>`).join('')}</ol>` : ''}
    ${card.caption ? `<div class="ct-caption"><span class="dim">Legenda</span><p>${h(card.caption)}</p></div>` : ''}
    ${card.word ? `<p><span class="dim">Comenta</span> <b>${h(card.word)}</b> → ${h(card.material)}</p>` : ''}
    ${card.sources?.length ? `<div><span class="dim">Fontes</span><ul class="ct-sources">${card.sources.map(source => `<li><a href="${h(source.url)}" target="_blank" rel="noopener noreferrer">${h(source.title || source.url)}</a>${source.date ? ` <small class="dim">${h(source.date)}</small>` : ''}</li>`).join('')}</ul></div>` : ''}
    ${resultsLine}
    ${card.origin ? `<p><small class="dim">Origem: ${h(card.origin)}${card.late ? ` · escrito atrasado, às ${h(card.late)}` : ''}</small></p>` : ''}
    ${history(c, card)}
    <div class="tx-actions ct-actions">${discard}<span class="ct-spacer"></span>${personButton}${actions}</div>
  </div>`;
}

function editForm(card) {
  const slides = (card.slides?.length ? card.slides : [{ title: '', text: '' }]).map(slide => [slide.title, slide.text].filter(Boolean).join('\n')).join('\n\n---\n\n');
  return `<form class="settings-form ct-edit" data-ct-form="edit" data-id="${h(card.id)}">
    <label>Título<input name="title" maxlength="${max.title}" required value="${h(card.title)}"></label>
    <div class="field-grid"><label>Formato<select name="format">${contentFormats.map(([id, name]) => `<option value="${id}"${card.format === id ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label>
      <label>Objetivo<select name="goal">${contentGoals.map(([id, name]) => `<option value="${id}"${card.goal === id ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label>
      <label>Dia para postar<input type="date" name="postAt" value="${h(card.postAt || '')}"></label></div>
    <label>Gancho<input name="hook" maxlength="${max.hook}" value="${h(card.hook)}"></label>
    <label>Slides<small class="dim">Separe os slides com uma linha só com ---. A primeira linha de cada slide é o título.</small><textarea name="slides" rows="12">${h(slides)}</textarea></label>
    <label>Legenda<textarea name="caption" rows="5" maxlength="${max.caption}">${h(card.caption)}</textarea></label>
    <label>Palavra do "Comenta"<input name="word" maxlength="30" value="${h(card.word)}" placeholder="Vazio: sem Comenta"></label>
    <div class="tx-actions"><button type="button" class="secondary" data-act="close">Cancelar</button><button class="primary">Salvar texto</button></div><p class="form-status" role="alert"></p></form>`;
}

const resultsFields = card => {
  const r = card.results || {};
  const n = (name, label) => `<label>${label}<input type="number" min="0" name="${name}" value="${r[name] ?? ''}"></label>`;
  return `<div class="field-grid">${n('likes', 'Curtidas')}${n('comments', 'Comentários')}</div><div class="field-grid">${n('saves', 'Salvamentos')}${n('shares', 'Compartilhamentos')}${n('views', 'Visualizações')}</div>
    <small class="dim">Curtidas e comentários bastam. Salvamentos e compartilhamentos aparecem só para quem é dono da conta, no app do Instagram.</small>`;
};
const resultsData = f => Object.fromEntries(['likes', 'comments', 'saves', 'shares', 'views'].map(key => [key, f.get(key) === '' || f.get(key) === null ? null : Number(f.get(key))]));

const simpleForm = (name, id, field, button) => `<form class="settings-form" data-ct-form="${name}" data-id="${h(id)}">${field}
  <div class="tx-actions"><button type="button" class="secondary" data-act="close">Cancelar</button><button class="primary">${button}</button></div><p class="form-status" role="alert"></p></form>`;

function automationForm(c) {
  const row = (c.s.workflows || []).find(item => item.contentFlow === 'research');
  const config = row?.triggers?.[0]?.config || {};
  const writeTime = (c.s.workflows || []).find(item => item.contentFlow === 'write')?.triggers?.find(item => item.type === 'daily_schedule')?.config?.time || '';
  return `<form class="settings-form" data-ct-form="automation">
    <p class="dim">Cria (ou atualiza) três automações em Automações: a pesquisa do dia no horário abaixo, a copy depois dela e a arte quando você aprova um card. Elas usam a sua OpenAI.</p>
    <div class="field-grid"><label>Horário da pesquisa<input type="time" name="time" required value="${h(config.time || '07:00')}"></label>
      <label>Dias<select name="days"><option value="daily"${config.frequency !== 'weekdays' ? ' selected' : ''}>Todo dia</option><option value="weekdays"${config.frequency === 'weekdays' ? ' selected' : ''}>De segunda a sexta</option></select></label></div>
    <div class="field-grid ct-write-time"><label>Copy do dia<select name="writeMode"><option value="after"${writeTime ? '' : ' selected'}>Logo depois da pesquisa</option><option value="fixed"${writeTime ? ' selected' : ''}>Num horário fixo</option></select></label>
      <label class="ct-write-at">Horário da copy<input type="time" name="writeTime" value="${h(writeTime || '09:30')}"></label></div>
    <p class="dim ct-kit-times"><button type="button" class="text-link" data-ct="kit-times">Usar os horários do kit</button>: pesquisa às 9h e copy às 9h30. A arte continua saindo quando você aprova o texto.</p>
    <label class="switch-row"><span><b>Automações ligadas</b><br><small class="dim">Desligadas, nada roda sozinho; os botões "agora" continuam valendo.</small></span><input type="checkbox" name="active"${!row || row.active ? ' checked' : ''}></label>
    <label class="switch-row"><span><b>Lembrar da revisão da semana</b><br><small class="dim">Todo domingo às 18h, um aviso no chat interno para anotar os números e gravar as decisões. Não usa IA.</small></span><input type="checkbox" name="review"${(c.s.workflows || []).some(item => item.contentFlow === 'review' && item.active) ? ' checked' : ''}></label>
    <div class="tx-actions"><button type="button" class="secondary" data-act="close">Cancelar</button><button class="primary">${row ? 'Salvar automação' : 'Ligar automação'}</button></div><p class="form-status" role="alert"></p></form>`;
}

/** A foto reduzida no navegador (lado maior de até 1350 px, WebP) para caber no limite de 700 KB de Arquivos. */
async function photoData(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Mande uma foto em JPG, PNG ou WebP.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1350 / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.75, 0.6]) {
    const data = canvas.toDataURL('image/webp', quality);
    if (data.length <= 950_000) return data;
  }
  throw new Error('A foto ficou grande demais. Mande uma foto menor.');
}

const listOf = value => String(value || '').split('\n').map(item => item.trim()).filter(Boolean);

export function installContentStudio({ c, mutate, flash, dialog, close, render, load }) {
  const here = () => c.view === 'marketing' && c.tab === 'content';
  const cardOf = id => cardsOf(c).find(card => card.id === id);
  const open = id => { const card = cardOf(id); if (card) dialog(`#${card.number} · ${card.title || 'Sem título'}`, cardView(c, card)); };
  const reopen = id => { close(); render(); open(id); };

  document.addEventListener('change', async event => {
    if (!here()) return;
    // "Para sempre": a regra começa com o que a pessoa pediu, para ela conferir e ajustar.
    if (event.target.matches?.('.ct-scope input[value="forever"]')) {
      const form = event.target.closest('form');
      const rule = form?.querySelector('input[name="rule"]');
      if (rule && !rule.value.trim()) rule.value = form.querySelector('textarea[name="note"]')?.value.trim() || '';
      rule?.focus();
      return;
    }
    if (event.target.matches?.('[data-ct-photo]')) {
      const file = event.target.files?.[0];
      const reference = event.target.dataset.ctPhoto === 'references';
      event.target.value = '';
      if (!file) return;
      try {
        const data = await photoData(file);
        await mutate({ type: 'content-photo', data: { name: file.name.replace(/\.[^.]+$/, '') + '.webp', data, ...(reference ? { kind: 'reference' } : {}) } });
        refreshPhotos(c); flash(reference ? 'Referência guardada para o teste de estilo.' : 'Foto guardada para as capas.');
      } catch (error) { flash(error.message, true); }
      return;
    }
    const el = event.target.closest('[data-ct-set]');
    if (!el) return;
    ui[el.dataset.ctSet] = el.value;
    render();
  });

  document.addEventListener('click', async event => {
    const el = event.target.closest('[data-ct]');
    if (!el || !here()) return;
    const act = el.dataset.ct, id = el.dataset.id;
    try {
      if (act === 'section') { ui.section = id; close(); render(); return; }
      if (act === 'open') { open(id); return; }
      if (act === 'idea') {
        dialog('Nova ideia', `<form class="settings-form" data-ct-form="idea"><label>A ideia<input name="title" required maxlength="${max.title}" placeholder="Ex.: por que o café coado voltou"></label>
          <label>O que o post precisa dizer<textarea name="notes" rows="3" maxlength="${max.thesis}"></textarea></label>
          <div class="field-grid"><label>Formato<select name="format">${contentFormats.map(([key, name]) => `<option value="${key}">${h(name)}</option>`).join('')}</select></label>
          <label class="switch-row"><span><b>Prioridade</b><br><small class="dim">A copy do dia escreve esta antes.</small></span><input type="checkbox" name="priority"></label></div>
          <div class="tx-actions"><button type="button" class="secondary" data-act="close">Cancelar</button><button class="primary">Anotar ideia</button></div><p class="form-status" role="alert"></p></form>`);
        return;
      }
      if (act === 'archive') {
        const rows = cardsOf(c).filter(card => card.column === 'archived').sort((a, b) => (b.number || 0) - (a.number || 0));
        dialog('Arquivo', `<ul class="ct-archived">${rows.map(card => `<li><button type="button" class="text-link" data-ct="open" data-id="${h(card.id)}">#${card.number} ${h(card.title || 'Sem título')}</button><small class="dim">${h((card.history || []).at(-1)?.text || '')}</small></li>`).join('')}</ul>`);
        return;
      }
      if (act === 'automation') { dialog('Automação do conteúdo', automationForm(c)); return; }
      if (act === 'run') {
        el.disabled = true;
        await mutate({ type: 'content-run', data: { step: el.dataset.step } });
        render();
        flash(el.dataset.step === 'research' ? 'Pesquisa na fila. O resultado aparece em alguns minutos.' : 'Copy na fila. Os textos aparecem em Texto para aprovar.');
        return;
      }
      if (act === 'topic-idea') {
        const radar = (c.s.contentRadars || []).find(row => row.id === el.dataset.radar);
        const topic = radar?.topics[Number(el.dataset.index)];
        if (!topic) return;
        await mutate({ type: 'content-idea', data: { title: topic.title, hook: topic.hook, notes: topic.angle || topic.what, format: topic.format } });
        render(); flash('Virou ideia no quadro.');
        return;
      }
      if (act === 'interview') {
        const left = interviewLeft(studioOf(c).profile);
        const first = left.length && left.length < interviewQuestions.length ? interviewQuestions.indexOf(left[0]) : 0;
        dialog('Entrevista do perfil', interviewForm(c, first));
        return;
      }
      if (act === 'interview-go') { close(); dialog('Entrevista do perfil', interviewForm(c, Number(el.dataset.index) || 0)); return; }
      if (act === 'interview-skip') {
        const index = Number(el.dataset.index) || 0;
        const { profile } = studioOf(c);
        const skipped = [...new Set([...(profile.interview?.skipped || []), interviewQuestions[index].field])];
        await mutate({ type: 'content-settings', data: { profile: { interview: { skipped, done: index === interviewQuestions.length - 1 } } } });
        close();
        dialog('Entrevista do perfil', index + 1 < interviewQuestions.length ? interviewForm(c, index + 1) : interviewSummary(c));
        return;
      }
      if (act === 'interview-done') { close(); ui.section = 'profile'; render(); flash('Perfil de conteúdo pronto.'); return; }
      if (act === 'kit-times') {
        const form = el.closest('form');
        form.elements.time.value = '09:00'; form.elements.writeMode.value = 'fixed'; form.elements.writeTime.value = '09:30';
        return;
      }
      if (act === 'style-test') {
        await mutate({ type: 'content-style-test' }); refreshPhotos(c); flash('Teste de estilo montado. Abra na Prancheta para comparar.');
        return;
      }
      if (act === 'style-confirm') { await mutate({ type: 'content-style-confirm' }); refreshPhotos(c); flash('Estilo confirmado.'); return; }
      if (act === 'photo-remove') {
        if (!await ask('Tirar esta imagem?', { text: 'Ela sai do conteúdo automático e de Arquivos.', ok: 'Tirar' })) return;
        await mutate({ type: 'content-photo-remove', id }); refreshPhotos(c); flash('Foto tirada.');
        return;
      }
      // O editor abre por cima do app: o card fechado não fica na frente dele.
      if (act === 'prancheta') { close(); return; }
      if (act === 'lesson-remove') { await mutate({ type: 'content-lesson-remove', id }); render(); flash('Lição tirada.'); return; }
      const card = cardOf(id);
      if (!card && act !== 'social-open') return;
      if (act === 'priority') { await mutate({ type: 'content-priority', id, data: { priority: !card.priority } }); reopen(id); return; }
      if (act === 'edit') { dialog(`Texto do card #${card.number}`, editForm(card)); return; }
      if (act === 'move') {
        await mutate({ type: 'content-move', id, data: { to: el.dataset.to } });
        const flows = c.s.workflows || [];
        reopen(id);
        if (el.dataset.to === 'approved') flash(flows.some(row => row.contentFlow === 'art' && row.active) ? 'Aprovado. A arte está sendo montada na Prancheta.' : 'Aprovado. Use "Montar arte agora" ou ligue a automação.');
        return;
      }
      if (act === 'adjust') {
        // Como no kit: a correção vale só para este post ou para sempre? Para sempre, vira lição com a regra confirmada.
        dialog(`Pedir ajuste no card #${card.number}`, simpleForm('adjust', id, `<label>O que mudar<textarea name="note" rows="4" required maxlength="${max.note}" placeholder="Ex.: mais curto, sem número no gancho"></textarea></label>
          <fieldset class="ct-checks ct-scope"><legend>Vale para</legend><label><input type="radio" name="scope" value="post" checked> Só este post</label><label><input type="radio" name="scope" value="forever"> Para sempre (vira lição)</label></fieldset>
          <label class="ct-rule">A regra que a IA vai seguir<small class="dim">Uma linha, no imperativo: "Nunca...", "Sempre..." ou "Troque X por Y". Confira antes de gravar.</small><input name="rule" maxlength="300"></label>`, 'Pedir ajuste'));
        return;
      }
      if (act === 'results') { dialog(`Números do card #${card.number}`, simpleForm('results', id, resultsFields(card), 'Salvar números')); return; }
      if (act === 'check') {
        const result = await mutate({ type: 'content-check', id }) || {};
        reopen(id);
        flash(result.errors ? `A arte ainda tem ${result.errors} erro(s). Corrija na Prancheta.` : 'Arte conferida, sem erro. O card foi para Pronto para postar.');
        return;
      }
      if (act === 'person-cover') {
        const usesPhoto = card.personCover ?? studioOf(c).art.person === 'yes';
        await mutate({ type: 'content-card', id, data: { personCover: !usesPhoto } });
        reopen(id); flash(!usesPhoto ? 'A capa vai usar a sua foto.' : 'A capa vai sem a sua foto.');
        return;
      }
      if (act === 'discard') { dialog(`Descartar o card #${card.number}`, simpleForm('discard', id, '<label>Por que descartar<input name="note" required maxlength="300" placeholder="Ex.: assunto repetido"></label><p class="dim">O card vai para o Arquivo e pode voltar depois.</p>', 'Descartar')); return; }
      if (act === 'posted') { dialog(`Postado: card #${card.number}`, simpleForm('posted', id, `<label>Link do post<input name="link" type="url" value="${h(card.link || '')}" placeholder="https://www.instagram.com/p/..."></label>${card.column === 'posted' ? '' : `<details class="ct-results-later"><summary>Já tem os números?</summary>${resultsFields(card)}</details>`}`, 'Salvar')); return; }
      if (act === 'art') {
        if (card.pranchetaId && !await ask('Montar a arte de novo?', { text: 'A arte nova vira outro arquivo na Prancheta; a atual continua lá.', ok: 'Montar de novo' })) return;
        const paid = paidImages(card, studioOf(c).art.images);
        if (paid && !await ask(`Gerar ${paid} imagem${paid === 1 ? '' : 'ns'} com IA?`, { text: `Cada imagem é cobrada na sua OpenAI. Para montar sem imagem, mude "Imagens com IA" para "Nenhuma" no perfil de conteúdo.`, ok: 'Gerar e montar' })) return;
        await mutate({ type: 'content-run', id, data: { step: 'art', cardId: id } });
        reopen(id); flash('Arte na fila. Ela aparece na Prancheta em alguns minutos.');
        return;
      }
      if (act === 'social') {
        el.disabled = true;
        const postId = await mutate({ type: 'social-post', data: { summary: card.caption || card.title, accountIds: [], mode: 'draft', type: card.format === 'reels' ? 'reel' : 'post', media: [] } });
        await mutate({ type: 'content-card', id, data: { socialPostId: postId } });
        reopen(id); flash('Rascunho criado no Planejador social. Exporte os slides da Prancheta e anexe no post.');
        return;
      }
      if (act === 'social-open') {
        event.preventDefault();
        close();
        window.addEventListener('hashchange', () => setTimeout(() => {
          const opener = document.createElement('button');
          opener.hidden = true; opener.dataset.spOpen = id; document.body.append(opener); opener.click(); opener.remove();
        }), { once: true });
        location.hash = '#marketing/social';
      }
    } catch (error) { el.disabled = false; flash(error.message, true); }
  });

  document.addEventListener('submit', async event => {
    const form = event.target.closest('[data-ct-form]');
    if (!form || !here()) return;
    event.preventDefault();
    const f = new FormData(form), status = form.querySelector('.form-status'), id = form.dataset.id;
    const button = form.querySelector('button:not([type=button])');
    if (button) button.disabled = true;
    try {
      const kind = form.dataset.ctForm;
      if (kind === 'settings') {
        const freebies = listOf(f.get('freebies')).map(item => { const at = item.indexOf(':'); return at > 0 ? { word: item.slice(0, at).trim(), material: item.slice(at + 1).trim() } : null; }).filter(Boolean);
        await mutate({ type: 'content-settings', data: {
          profile: { about: f.get('about'), audience: f.get('audience'), offer: f.get('offer'), handle: f.get('handle'), vocative: f.get('vocative'), tone: f.get('tone'), cta: f.get('cta'),
            use: listOf(f.get('use')), avoid: listOf(f.get('avoid')), forbidden: f.get('forbidden'), hooks: f.get('hooks'), notes: f.get('notes'), postsPerDay: Number(f.get('postsPerDay')), formats: f.getAll('formats'), freebies,
            aim: f.get('aim'), person: f.get('person'), admired: listOf(f.get('admired')), bestPost: f.get('bestPost') },
          sources: { terms: listOf(f.get('terms')), sites: listOf(f.get('sites')), youtube: listOf(f.get('youtube')), reddit: listOf(f.get('reddit')), instagram: listOf(f.get('instagram')), avoid: f.get('sourceAvoid') },
          art: { images: f.get('images'), quality: f.get('quality'), paidAuto: f.has('paidAuto'), person: f.get('artPerson'), style: f.get('artStyle'), cover: f.get('artCover'), never: listOf(f.get('artNever')), extras: f.getAll('extras') } } });
        render(); flash('Perfil de conteúdo salvo.');
      }
      if (kind === 'lesson') { await mutate({ type: 'content-lesson', data: { rule: f.get('rule') } }); render(); flash('Lição guardada.'); }
      if (kind === 'idea') { await mutate({ type: 'content-idea', data: { title: f.get('title'), notes: f.get('notes'), format: f.get('format'), priority: f.has('priority') } }); close(); render(); flash('Ideia anotada.'); }
      if (kind === 'automation') {
        await mutate({ type: 'content-setup', data: { time: f.get('time'), weekdays: f.get('days') === 'weekdays', active: f.has('active'), review: f.has('review'), writeTime: f.get('writeMode') === 'fixed' ? f.get('writeTime') : '' } });
        close(); render(); flash(f.has('active') ? 'Automação ligada. Os três fluxos estão em Automações.' : 'Automação salva, desligada.');
      }
      if (kind === 'edit') {
        const slides = String(f.get('slides') || '').split(/\n\s*---\s*\n/).map(block => block.trim()).filter(Boolean).map((block, index) => {
          const [title, ...rest] = block.split('\n');
          return { title: title.trim(), text: rest.join('\n').trim(), art: cardOf(id)?.slides?.[index]?.art || '' };
        });
        await mutate({ type: 'content-card', id, data: { title: f.get('title'), format: f.get('format'), goal: f.get('goal'), postAt: f.get('postAt'), hook: f.get('hook'), slides, caption: f.get('caption'), word: f.get('word') } });
        reopen(id); flash('Texto salvo.');
      }
      if (kind === 'adjust') {
        const forever = f.get('scope') === 'forever';
        const rule = String(f.get('rule') || '').trim();
        if (forever && !rule) throw new Error('Escreva a regra da lição, em uma linha.');
        await mutate({ type: 'content-adjust', id, data: { note: f.get('note') } });
        if (forever) await mutate({ type: 'content-lesson', data: { rule, said: f.get('note'), card: cardOf(id)?.number } });
        reopen(id); flash(forever ? 'Ajuste pedido e lição guardada. A IA reescreve em alguns minutos.' : 'Ajuste pedido. A IA reescreve em alguns minutos.');
      }
      if (kind === 'results') { await mutate({ type: 'content-results', id, data: resultsData(f) }); reopen(id); flash('Números anotados.'); }
      if (kind === 'review') { await mutate({ type: 'content-review', data: { decisions: listOf(f.get('decisions')), notes: f.get('notes') } }); render(); flash('Revisão da semana gravada.'); }
      if (kind === 'interview') {
        const index = Number(form.dataset.index) || 0;
        const item = interviewQuestions[index];
        const { profile } = studioOf(c);
        const answer = String(f.get('answer') ?? '').trim();
        const data = item.kind === 'person' ? { person: f.get('person'), vocative: f.get('vocative') }
          : item.field === 'freebies' ? { freebies: listOf(answer).map(row => { const at = row.indexOf(':'); return at > 0 ? { word: row.slice(0, at).trim(), material: row.slice(at + 1).trim() } : null; }).filter(Boolean) }
          : { [item.field]: item.kind === 'list' ? listOf(answer) : answer };
        if (item.field === 'freebies' && answer && !data.freebies.length) throw new Error('Escreva cada material como PALAVRA: o que a pessoa recebe.');
        const skipped = (profile.interview?.skipped || []).filter(field => field !== item.field);
        const last = index === interviewQuestions.length - 1;
        await mutate({ type: 'content-settings', data: { profile: { ...data, interview: { skipped, done: last } } } });
        close();
        dialog('Entrevista do perfil', last ? interviewSummary(c) : interviewForm(c, index + 1));
      }
      if (kind === 'discard') { await mutate({ type: 'content-move', id, data: { to: 'archived', note: f.get('note') } }); close(); render(); flash('Card no Arquivo.'); }
      if (kind === 'posted') {
        await mutate({ type: 'content-move', id, data: { to: 'posted', link: f.get('link') } });
        const numbers = resultsData(f);
        if (numbers.likes !== null || numbers.comments !== null) await mutate({ type: 'content-results', id, data: numbers });
        reopen(id); flash('Marcado como postado.');
      }
    } catch (error) {
      if (status) status.textContent = error.message; else flash(error.message, true);
      if (button) button.disabled = false;
    }
  });

  // Enquanto uma etapa roda no servidor, a tela confere de tempos em tempos e mostra o resultado quando chega.
  setInterval(async () => {
    if (!here() || document.hidden || document.querySelector('#dialog[open]') || document.querySelector('form :focus')) return;
    const runs = studioOf(c).runs;
    if (!Object.values(runs).some(run => run?.status === 'running')) return;
    try { await load(); if (here()) render(); } catch { /* A tela continua com o que tinha. */ }
  }, 8000);
}
