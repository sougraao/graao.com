// Marketing → Marca, na marca padrão: a seção Conteúdo automático. Quem é a empresa, o público e as palavras são da
// voz da marca (logo acima, no editor); aqui fica o resto do que a IA do conteúdo segue: a entrevista, o perfil, os
// materiais do "Comenta PALAVRA", as lições, o estilo das artes e as fotos da capa. Pesquisa, posts por dia, formatos e
// a imagem paga são de cada automação, em Automações. Nada é postado daqui.
import { icon } from './icons.js';
import { fmt, h } from './screens.js';
import { ask } from './ask.js';
import { defaultBoard } from './brand-data.js';
import { syncBrandVoice } from './brand.js';
import { artExtras, contentLimits as max, interviewLeft, interviewQuestions, interviewValue, personModes, voiceFields } from './content-data.js';

const studioOf = c => {
  const studio = c.s.contentStudio || {};
  return { profile: studio.profile || {}, art: studio.art || {} };
};
const voiceOf = c => defaultBoard(c.s.brandBoards)?.voice || {};
const lines = value => (Array.isArray(value) ? value : []).join('\n');
const listOf = value => String(value || '').split('\n').map(item => item.trim()).filter(Boolean);
const freebiesText = profile => (profile.freebies || []).map(item => `${item.word}: ${item.material}`).join('\n');
const freebiesOf = text => listOf(text).map(item => { const at = item.indexOf(':'); return at > 0 ? { word: item.slice(0, at).trim(), material: item.slice(at + 1).trim() } : null; }).filter(Boolean);

// A fileira das fotos da capa (ou das referências do teste de estilo): mandar ou tirar uma foto troca só ela, sem
// apagar o que está digitado.
function photoRow(c, kind = 'photos') {
  const rows = studioOf(c).art[kind] || [], limit = kind === 'references' ? max.references : max.photos;
  const alt = kind === 'references' ? 'Arte de referência da marca' : 'Foto para a capa';
  return `<div class="ct-photo-row" data-kind="${kind}">${rows.map(photo => `<figure class="ct-photo${kind === 'references' ? ' ct-ref' : ''}"><img src="/m/${encodeURIComponent(c.workspace || '')}/${encodeURIComponent(photo)}" alt="${alt}"><button type="button" class="icon-btn" data-cb="photo-remove" data-id="${h(photo)}" aria-label="Tirar">${icon('close', 12)}</button></figure>`).join('')}
    ${rows.length < limit ? `<label class="ct-photo-add">${icon('upload', 16)}<span>${kind === 'references' ? 'Mandar referência' : 'Mandar foto'}</span><input type="file" accept="image/jpeg,image/png,image/webp" data-cb-photo="${kind}" hidden></label>` : ''}</div>`;
}

// Teste de estilo (verificação 0 do kit): a capa e dois slides no estilo salvo, ao lado das referências, na Prancheta.
function styleTestBlock(c) {
  const test = studioOf(c).art.styleTest || {};
  const file = test.fileId && (c.s.pranchetaFiles || []).some(row => row.id === test.fileId) ? test.fileId : '';
  const when = at => h(fmt(at, c.s.profile?.timezone));
  const status = test.confirmed && file ? `${icon('check', 13)} Estilo confirmado em ${when(test.confirmed)}.` : file ? `Teste montado em ${when(test.at)}. Abra, compare com as referências e confirme.` : 'Ainda não testado.';
  return `<div class="ct-style-test"><span class="ct-photos-label">Teste de estilo<small class="dim">Mande até ${max.references} artes que a marca já postou e de que gosta. O graao monta uma capa e dois slides no estilo salvo, ao lado delas, na Prancheta. Sem IA e sem custo. Salve antes de montar.</small></span>
    ${photoRow(c, 'references')}
    <p class="ct-style-status${test.confirmed && file ? ' ok' : ''}">${status}</p>
    <div class="ct-style-actions"><button type="button" class="secondary" data-cb="style-test">${icon('palette', 14)} ${file ? 'Montar de novo' : 'Montar o teste'}</button>${file ? `<a class="secondary" href="#prancheta/editor/${encodeURIComponent(file)}">${icon('external', 14)} Abrir na Prancheta</a>${test.confirmed ? '' : `<button type="button" class="primary" data-cb="style-confirm">${icon('check', 14)} Está no estilo da marca</button>`}` : ''}</div></div>`;
}

function lessonsBlock(profile) {
  const lessons = profile.lessons || [];
  const from = item => item.demand ? ` <small class="dim">· ${h(item.demand)}</small>` : item.card ? ` <small class="dim">· card #${h(item.card)}</small>` : '';
  return `<section class="surface padded ct-lessons"><h2>Lições</h2><p class="dim">Regras que a IA segue nas próximas pesquisas e textos. Nascem dos pedidos de ajuste nas demandas ou do chat.</p>
    ${lessons.length ? `<ul>${[...lessons].reverse().map(item => `<li><span>${h(item.rule)}${item.said ? ` <small class="dim">· "${h(item.said)}"</small>` : ''}${from(item)}</span><button type="button" class="icon-btn" data-cb="lesson-remove" data-id="${h(item.id)}" aria-label="Tirar a lição" title="Tirar">${icon('close', 14)}</button></li>`).join('')}</ul>` : ''}
    <form class="ct-lesson-form" data-cb-form="lesson"><input name="rule" maxlength="300" required placeholder="Ex.: nunca citar número sem fonte" aria-label="Nova lição"><button class="secondary">${icon('plus', 14)} Guardar lição</button></form>
  </section>`;
}

/**
 * A seção Conteúdo automático no editor da marca. Só a marca padrão guarda o conteúdo; nas outras, uma linha diz qual é
 * a padrão.
 */
export function contentBrandSection(c, board) {
  if (!board?.isDefault) return `<p class="dim">O conteúdo automático usa a marca padrão, ${h(defaultBoard(c.s.brandBoards)?.name || 'ainda não escolhida')}.</p>`;
  const { profile, art } = studioOf(c);
  const left = interviewLeft(profile, voiceOf(c)).length, total = interviewQuestions.length;
  // A entrevista abre na primeira pergunta sem resposta; o contador ao lado diz quanto falta.
  const label = left ? 'Fazer a entrevista' : 'Refazer a entrevista';
  const area = (name, title, value, hint = '', rows = 2) => `<label>${title}${hint ? `<small class="dim">${hint}</small>` : ''}<textarea name="${name}" rows="${rows}">${h(value || '')}</textarea></label>`;
  const input = (name, title, value, more = '') => `<label>${title}<input name="${name}" value="${h(value ?? '')}" ${more}></label>`;
  return `<div class="cb-content">
  <form class="br-form cb-form" data-cb-form="settings">
    <section class="surface padded"><div class="br-section-head"><h2>Conteúdo automático</h2><button type="button" class="secondary" data-cb="interview">${icon('chat', 14)} ${label}</button></div>
      <p class="dim">Além da voz acima, a IA que pesquisa e escreve os posts da Produção segue o que está aqui. ${total - left} de ${total} respondidas.</p>
      ${area('aim', 'Objetivo do perfil', profile.aim, 'O que você quer que aconteça quando alguém segue. Ex.: que marque uma avaliação pelo WhatsApp.')}
      ${area('offer', 'O que vende', profile.offer)}
      <div class="rp-two-fields">${input('handle', '@ do perfil', profile.handle, 'maxlength="60" placeholder="@suamarca"')}${input('vocative', 'Como chama o público', profile.vocative, 'maxlength="60" placeholder="pessoal"')}</div>
      <div class="rp-two-fields"><label>Fala em<select name="person"><option value=""${!profile.person ? ' selected' : ''}>Não definido</option><option value="eu"${profile.person === 'eu' ? ' selected' : ''}>Eu</option><option value="nos"${profile.person === 'nos' ? ' selected' : ''}>Nós</option></select></label>
        ${input('tone', 'Tom', profile.tone, 'maxlength="300" placeholder="direto, próximo, sem gíria"')}</div>
      ${input('cta', 'Chamada final padrão', profile.cta, 'maxlength="300"')}
      ${area('admired', 'Perfis que você admira', lines(profile.admired), 'Um por linha, com o que você gosta em cada um.', 3)}
      ${area('bestPost', 'O post que mais deu certo', profile.bestPost, 'O link ou a descrição, e por que você acha que funcionou.')}
      ${area('forbidden', 'O que a marca nunca diz', profile.forbidden, 'Assuntos e palavras proibidas.')}
      ${area('hooks', 'Ganchos que já funcionaram', profile.hooks)}
      ${area('notes', 'Outras observações', profile.notes)}
    </section>
    <section class="surface padded"><h2>Materiais do "Comenta PALAVRA"</h2>
      ${area('freebies', 'Um por linha', freebiesText(profile), 'Como "ROTEIRO: guia em PDF com 10 roteiros". Sem material aqui, a IA não pede comentário com palavra.', 3)}
    </section>
    <section class="surface padded"><h2>Estilo das artes</h2><p class="dim">O carrossel sai nas cores e fontes desta marca, editável na Prancheta. Descreva o estilo para as imagens seguirem o mesmo visual.</p>
      ${area('artStyle', 'Estilo visual em uma frase', art.style, 'Ex.: foto editorial em luz natural, tons quentes, muito respiro.')}
      ${area('artCover', 'Como é a capa de referência', art.cover, 'Enquadramento, luz, onde fica o título.')}
      ${area('artNever', 'O que nunca aparece na arte', lines(art.never), 'Um por linha. Ex.: banco de imagem com gente sorrindo para a câmera.', 3)}
      <fieldset class="ct-checks ct-extras"><legend>Enfeites permitidos</legend><small class="dim">Só marque o que aparece nas referências da marca. Sem nada marcado, a arte fica só com foto, título e texto.</small>${artExtras.map(([id, name]) => `<label><input type="checkbox" name="extras" value="${id}"${(art.extras || []).includes(id) ? ' checked' : ''}> ${h(name)}</label>`).join('')}</fieldset>
      <div class="rp-two-fields"><label>Capa com a sua foto<select name="artPerson">${personModes.map(([id, name]) => `<option value="${id}"${(art.person || 'no') === id ? ' selected' : ''}>${h(name)}</option>`).join('')}</select><small class="dim">A capa usa uma foto real sua, sem edição por IA e sem custo.</small></label>
        <div class="ct-photos"><span class="ct-photos-label">Suas fotos (até ${max.photos})<small class="dim">Nítidas: de frente, três quartos, sorrindo, meio corpo e a pose que você mais usa.</small></span>${photoRow(c)}</div></div>
      ${styleTestBlock(c)}
    </section>
    <div class="rp-save"><span class="form-status" role="status"></span><button class="primary">Salvar conteúdo</button></div>
  </form>
  ${lessonsBlock(profile)}</div>`;
}

// ---- A entrevista (receita 03 do kit) -----------------------------------------------------------

function interviewForm(c, index) {
  const { profile } = studioOf(c);
  const item = interviewQuestions[index];
  const value = interviewValue(profile, voiceOf(c), item.field);
  const field = item.kind === 'line' ? `<input name="answer" maxlength="60" value="${h(value || '')}" placeholder="${h(item.example)}">`
    : item.kind === 'person' ? `<div class="field-grid"><label>Fala em<select name="person"><option value="eu"${profile.person !== 'nos' ? ' selected' : ''}>Eu</option><option value="nos"${profile.person === 'nos' ? ' selected' : ''}>Nós</option></select></label><label>Como chama quem segue<input name="vocative" maxlength="60" value="${h(profile.vocative || '')}" placeholder="pessoal"></label></div>`
    : item.field === 'freebies' ? `<textarea name="answer" rows="3" placeholder="${h(item.example)}">${h(freebiesText(profile))}</textarea>`
    : `<textarea name="answer" rows="${item.kind === 'list' ? 4 : 3}" placeholder="${h(item.example)}">${h(Array.isArray(value) ? value.join('\n') : value || '')}</textarea>`;
  return `<form class="settings-form ct-interview" data-cb-form="interview" data-index="${index}">
    <p class="dim">Pergunta ${index + 1} de ${interviewQuestions.length} · responda do seu jeito, como se fosse um áudio para um amigo.</p>
    <progress max="${interviewQuestions.length}" value="${index}"></progress>
    <label class="ct-question"><b>${h(item.question)}</b><small class="dim">Exemplo: ${h(item.example.replace(/\n/g, ', '))}</small>${item.kind === 'person' ? '' : field}</label>
    ${item.kind === 'person' ? field : ''}
    <div class="tx-actions">${index ? `<button type="button" class="secondary" data-cb="interview-go" data-index="${index - 1}">Voltar</button>` : ''}<span class="ct-spacer"></span><button type="button" class="secondary" data-cb="interview-skip" data-index="${index}">Pular</button><button class="primary">${index === interviewQuestions.length - 1 ? 'Salvar e ver o resumo' : 'Salvar e seguir'}</button></div>
    <p class="form-status" role="alert"></p></form>`;
}

function interviewSummary(c) {
  const { profile } = studioOf(c), voice = voiceOf(c);
  const row = (label, value) => `<li><span class="dim">${label}:</span> ${h(Array.isArray(value) ? value.join(', ') : value || 'não respondeu')}</li>`;
  return `<div class="ct-interview-summary"><ul>${row('Perfil', profile.handle)}${row('Sobre', voice.summary)}${row('Público', voice.audience)}${row('Objetivo', profile.aim)}${row('Oferta', profile.offer)}${row('Tom', profile.tone)}</ul>
    <p>Está certo? Para mudar qualquer resposta, edite aqui na marca ou refaça a entrevista.</p>
    <div class="tx-actions"><button type="button" class="secondary" data-cb="interview-go" data-index="0">Refazer</button><button type="button" class="primary" data-cb="interview-done">Está certo</button></div></div>`;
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

export function installContentBrand({ c, mutate, flash, dialog, close, render }) {
  const here = () => c.view === 'marketing' && c.tab === 'brand';
  const refreshPhotos = () => {
    for (const row of document.querySelectorAll('.cb-content .ct-photo-row')) row.outerHTML = photoRow(c, row.dataset.kind);
    const test = document.querySelector('.cb-content .ct-style-test');
    if (test) test.outerHTML = styleTestBlock(c);
  };
  // A entrevista gravou na voz da marca: o editor aberto passa a mostrar a voz nova (o resto do rascunho fica).
  const showVoice = () => { syncBrandVoice(defaultBoard(c.s.brandBoards)); };

  document.addEventListener('change', async event => {
    if (!here() || !event.target.matches?.('[data-cb-photo]')) return;
    const file = event.target.files?.[0];
    const reference = event.target.dataset.cbPhoto === 'references';
    event.target.value = '';
    if (!file) return;
    try {
      const data = await photoData(file);
      await mutate({ type: 'content-photo', data: { name: file.name.replace(/\.[^.]+$/, '') + '.webp', data, ...(reference ? { kind: 'reference' } : {}) } });
      refreshPhotos(); flash(reference ? 'Referência guardada para o teste de estilo.' : 'Foto guardada para as capas.');
    } catch (error) { flash(error.message, true); }
  });

  document.addEventListener('click', async event => {
    const el = event.target.closest('[data-cb]');
    if (!el || !here()) return;
    const act = el.dataset.cb, id = el.dataset.id;
    try {
      if (act === 'interview') {
        const left = interviewLeft(studioOf(c).profile, voiceOf(c));
        const first = left.length && left.length < interviewQuestions.length ? interviewQuestions.indexOf(left[0]) : 0;
        dialog('Entrevista do perfil', interviewForm(c, first));
      }
      if (act === 'interview-go') { close(); dialog('Entrevista do perfil', interviewForm(c, Number(el.dataset.index) || 0)); }
      if (act === 'interview-skip') {
        const index = Number(el.dataset.index) || 0;
        const skipped = [...new Set([...(studioOf(c).profile.interview?.skipped || []), interviewQuestions[index].field])];
        await mutate({ type: 'content-settings', data: { profile: { interview: { skipped, done: index === interviewQuestions.length - 1 } } } });
        close();
        dialog('Entrevista do perfil', index + 1 < interviewQuestions.length ? interviewForm(c, index + 1) : interviewSummary(c));
      }
      if (act === 'interview-done') { close(); render(); flash('Perfil de conteúdo pronto.'); }
      if (act === 'style-test') { await mutate({ type: 'content-style-test' }); refreshPhotos(); flash('Teste de estilo montado. Abra na Prancheta para comparar.'); }
      if (act === 'style-confirm') { await mutate({ type: 'content-style-confirm' }); refreshPhotos(); flash('Estilo confirmado.'); }
      if (act === 'photo-remove') {
        if (!await ask('Tirar esta imagem?', { text: 'Ela sai do conteúdo automático e de Arquivos.', ok: 'Tirar' })) return;
        await mutate({ type: 'content-photo-remove', id }); refreshPhotos(); flash('Foto tirada.');
      }
      if (act === 'lesson-remove') { await mutate({ type: 'content-lesson-remove', id }); render(); flash('Lição tirada.'); }
    } catch (error) { flash(error.message, true); }
  });

  document.addEventListener('submit', async event => {
    const form = event.target.closest('[data-cb-form]');
    if (!form || !here()) return;
    event.preventDefault();
    const f = new FormData(form), status = form.querySelector('.form-status');
    const button = form.querySelector('button:not([type=button])');
    if (button) button.disabled = true;
    try {
      const kind = form.dataset.cbForm;
      if (kind === 'settings') {
        await mutate({ type: 'content-settings', data: {
          profile: { offer: f.get('offer'), handle: f.get('handle'), vocative: f.get('vocative'), tone: f.get('tone'), cta: f.get('cta'), forbidden: f.get('forbidden'), hooks: f.get('hooks'),
            notes: f.get('notes'), freebies: freebiesOf(f.get('freebies')), aim: f.get('aim'), person: f.get('person'), admired: listOf(f.get('admired')), bestPost: f.get('bestPost') },
          art: { person: f.get('artPerson'), style: f.get('artStyle'), cover: f.get('artCover'), never: listOf(f.get('artNever')), extras: f.getAll('extras') } } });
        render(); flash('Conteúdo automático salvo.');
      }
      if (kind === 'lesson') { await mutate({ type: 'content-lesson', data: { rule: f.get('rule') } }); render(); flash('Lição guardada.'); }
      if (kind === 'interview') {
        const index = Number(form.dataset.index) || 0;
        const item = interviewQuestions[index];
        const answer = String(f.get('answer') ?? '').trim();
        const data = item.kind === 'person' ? { person: f.get('person'), vocative: f.get('vocative') }
          : item.field === 'freebies' ? { freebies: freebiesOf(answer) }
          : { [item.field]: item.kind === 'list' ? listOf(answer) : answer };
        if (item.field === 'freebies' && answer && !data.freebies.length) throw new Error('Escreva cada material como PALAVRA: o que a pessoa recebe.');
        const skipped = (studioOf(c).profile.interview?.skipped || []).filter(field => field !== item.field);
        const last = index === interviewQuestions.length - 1;
        await mutate({ type: 'content-settings', data: { profile: { ...data, interview: { skipped, done: last } } } });
        if (voiceFields[item.field]) showVoice();
        close(); render();
        dialog('Entrevista do perfil', last ? interviewSummary(c) : interviewForm(c, index + 1));
      }
    } catch (error) {
      if (status) status.textContent = error.message; else flash(error.message, true);
      if (button) button.disabled = false;
    }
  });
}
