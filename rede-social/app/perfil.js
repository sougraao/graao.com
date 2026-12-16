// O perfil: a leitura, com as abas, e o formulário de edição do dono.
import { dateText, esc, face, send, showError } from './base.js';

const relations = { solteiro: 'solteiro(a)', namorando: 'namorando', casado: 'casado(a)', outro: 'outro' };
const audiences = { network: 'Toda a rede', me: 'Só eu' };

const sheet = rows => {
  const filled = rows.filter(([, value]) => value);
  return filled.length ? `<dl class="sheet">${filled.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : '';
};

function invitedBy({ founder, invitedBy: host }) {
  if (founder || !host) return 'Desde a fundação do graao';
  if (!host.name) return 'Entrou a convite de uma conta apagada';
  return `Entrou a convite de ${host.handle ? `<a href="/perfil/${esc(host.handle)}">${esc(host.name)}</a>` : esc(host.name)}`;
}

/** "Sotaque · Inglês · nível B1 (estimado) · 23 dias seguidos · 14 h de conversa". Nível sempre estimado. */
export function sotaqueLine(summary) {
  if (!summary?.cefr) return '';
  const streak = Number(summary.streak) || 0, hours = Math.round(Number(summary.hours) || 0);
  return `Sotaque · Inglês · nível ${summary.cefr} (estimado) · ${streak} ${streak === 1 ? 'dia seguido' : 'dias seguidos'} · ${hours ? `${hours} h` : 'menos de 1 h'} de conversa`;
}

/** `sotaque`: o resumo de go_sotaque_profile (ou null). `sotaqueLink`: o módulo está ligado e o dono ganha o atalho. */
export function renderProfile(profile, sotaque = null, { sotaqueLink = false } = {}) {
  const { mine, name, headline, city, since, birthday, about: { social = {}, profissional = {}, pessoal = {} } } = profile;
  const tabs = [
    ['social', 'Social', sheet([['quem sou', social.sobre], ['relacionamento', relations[social.relacionamento]], ['aniversário', birthday],
      ['cidade', city], ['interesses', social.interesses?.join(', ')], ['na rede desde', dateText(since)]])],
    ['profissional', 'Profissional', sheet([['o que faz', profissional.ocupacao], ['onde trabalha', profissional.empresa], ['formação', profissional.formacao],
      ['idiomas', sotaqueLine(sotaque)]])],
    ['pessoal', 'Pessoal', sheet([['gosta de', pessoal.gosto], ['não gosta de', pessoal.nao_gosto]])],
  ].filter(([, , content]) => content);
  const empty = mine && !headline && !social.sobre && !profissional.ocupacao;
  return `<section class="box"><div class="who profile-head">${face(profile)}<div><h1>${esc(name)}</h1>${headline ? `<p class="soft">${esc(headline)}</p>` : ''}</div></div>
<p class="quote" style="margin-top:12px">${invitedBy(profile)}</p>
${empty ? '<div class="empty"><h2>Conte quem você é</h2><p>Uma foto, uma frase e o que você faz já ajudam a galera a reconhecer você.</p></div>' : ''}
${mine ? `<p class="buttons"><a class="button${empty ? ' main' : ''}" href="/perfil/${esc(profile.handle)}?editar=1">Editar perfil</a>${sotaqueLink ? '<a class="button" href="/sotaque">Sotaque</a>' : ''}</p>` : ''}</section>
<section class="box" data-tabs>${tabs.map(([id, label, content]) => `<section id="aba-${id}" data-tab="${label}"><h2>${label}</h2>${content}</section>`).join('')}</section>`;
}

/** A coluna da esquerda do perfil. */
export const renderCard = profile => `<section class="box me">${face(profile)}<p><strong>${esc(profile.name)}</strong><span class="soft small">@${esc(profile.handle)}</span></p></section>`;

const input = (name, label, value, limit, hint = '') => `<div class="field"><label for="${name}">${label}</label>
<input id="${name}" name="${name}" maxlength="${limit}" value="${esc(value)}"${hint ? ` aria-describedby="dica-${name}"` : ''}>${hint ? `<small class="hint" id="dica-${name}">${hint}</small>` : ''}</div>`;
const area = (name, label, value, limit) => `<div class="field"><label for="${name}">${label}</label><textarea id="${name}" name="${name}" maxlength="${limit}">${esc(value)}</textarea></div>`;
const choice = (name, label, options, value) => `<div class="field"><label for="${name}">${label}</label><select id="${name}" name="${name}">${Object.entries(options)
  .map(([id, text]) => `<option value="${id}"${id === value ? ' selected' : ''}>${text}</option>`).join('')}</select></div>`;

export function renderProfileForm(profile, { photoUpload }) {
  const { name, headline, city, handle, photo, privacy = {}, about: { social = {}, profissional = {}, pessoal = {} } } = profile;
  return `<section class="box"><h1>Editar perfil</h1>
${photoUpload ? `<div class="who" data-photo style="margin-top:14px"><span data-face>${face(profile)}</span><div><div class="buttons" style="margin:0">
<button type="button" class="button" data-pick>Trocar foto</button><button type="button" class="button" data-clear${photo ? '' : ' hidden'}>Tirar foto</button></div>
<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Escolher foto" hidden><span class="error" role="alert"></span></div></div>` : ''}
<form class="form" data-profile-form style="margin-top:16px"><span class="error" data-error-for="" role="alert"></span>
<div class="field"><label for="name">Seu nome</label><input id="name" name="name" autocomplete="name" maxlength="80" required value="${esc(name)}" aria-describedby="erro-name"><span class="error" id="erro-name" data-error-for="name" role="alert"></span></div>
${input('headline', 'Sua frase', headline, 120, 'Aparece embaixo do seu nome.')}
${input('city', 'Cidade', city, 60)}
<fieldset><legend>Social</legend><p class="hint">Toda a rede vê.</p>
${area('sobre', 'Quem sou', social.sobre, 2000)}
${choice('relacionamento', 'Relacionamento', { '': 'Prefiro não dizer', ...relations }, social.relacionamento || '')}
${input('interesses', 'Interesses', social.interesses?.join(', '), 320, 'Até 10, separados por vírgula.')}
${choice('birthday', 'Quem vê o dia do seu aniversário', audiences, privacy.birthday || 'me')}</fieldset>
<fieldset><legend>Profissional</legend>
${input('ocupacao', 'O que você faz', profissional.ocupacao, 60)}${input('empresa', 'Onde trabalha', profissional.empresa, 80)}${input('formacao', 'Formação', profissional.formacao, 120)}
${choice('privacidade-profissional', 'Quem vê esta aba', audiences, privacy.profissional || 'network')}</fieldset>
<fieldset><legend>Pessoal</legend>
${area('gosto', 'Gosto de', pessoal.gosto, 500)}${area('nao_gosto', 'Não gosto de', pessoal.nao_gosto, 500)}
${choice('privacidade-pessoal', 'Quem vê esta aba', audiences, privacy.pessoal || 'me')}</fieldset>
<div class="buttons"><button class="button main">Salvar perfil</button><a class="button" href="/perfil/${esc(handle)}">Cancelar</a></div></form></section>`;
}

/** O que o formulário envia. @param {Record<string, string>} form */
export const profileInput = form => ({
  name: form.name, headline: form.headline, city: form.city,
  about: {
    social: { sobre: form.sobre, relacionamento: form.relacionamento, interesses: form.interesses.split(',') },
    profissional: { ocupacao: form.ocupacao, empresa: form.empresa, formacao: form.formacao },
    pessoal: { gosto: form.gosto, nao_gosto: form.nao_gosto },
  },
  privacy: { profissional: form['privacidade-profissional'], pessoal: form['privacidade-pessoal'], birthday: form.birthday },
});

export function mountProfileForm(form) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button.main');
    showError(form, '');
    button.disabled = true;
    try { location.assign((await send('/api/rede/perfil', profileInput(Object.fromEntries(new FormData(form))))).url); }
    catch (error) { showError(form, error.message, error.code === 'name' ? 'name' : ''); button.disabled = false; }
  });
}

/** O quadrado do centro em 400 × 400, em JPEG. */
async function cropPhoto(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Escolha uma imagem JPEG, PNG ou WebP.'); });
  const side = Math.min(bitmap.width, bitmap.height), canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 400 });
  canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 400, 400);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

export function mountPhoto(box) {
  const file = box.querySelector('input'), clear = box.querySelector('[data-clear]'), problem = box.querySelector('.error');
  const name = document.querySelector('[data-profile-form]').elements.name;
  const save = async read => {
    problem.textContent = '';
    box.setAttribute('aria-busy', 'true');
    try {
      const { photo } = await send('/api/rede/foto', { data: await read() });
      const picture = face({ name: name.value, photo: photo.replace('/rede-social/foto/', 'rede/fotos/') });
      box.querySelector('[data-face]').innerHTML = picture;
      document.querySelector('.left .face').outerHTML = picture;
      clear.hidden = !photo;
    } catch (error) { problem.textContent = error.message; }
    box.removeAttribute('aria-busy');
  };
  box.querySelector('[data-pick]').addEventListener('click', () => file.click());
  clear.addEventListener('click', () => save(() => ''));
  file.addEventListener('change', () => { if (file.files[0]) save(() => cropPhoto(file.files[0])); });
}

/** As seções viram abas: uma visível por vez, com as setas do teclado. Sem script, aparecem uma embaixo da outra. */
export function mountTabs(box) {
  const panels = [...box.querySelectorAll('[data-tab]')];
  if (panels.length < 2) return;
  const list = document.createElement('div');
  list.className = 'guides';
  list.setAttribute('role', 'tablist');
  const open = (at, focus) => panels.forEach((panel, index) => {
    const tab = list.children[index], current = index === at;
    tab.setAttribute('aria-selected', String(current));
    tab.tabIndex = current ? 0 : -1;
    panel.hidden = !current;
    if (current && focus) tab.focus();
  });
  panels.forEach((panel, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = `guia-${panel.id}`;
    tab.textContent = panel.dataset.tab;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    tab.addEventListener('click', () => open(index));
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.querySelector('h2').hidden = true;
    list.append(tab);
  });
  list.addEventListener('keydown', event => {
    const at = [...list.children].indexOf(document.activeElement), step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step) { event.preventDefault(); open((at + step + panels.length) % panels.length, true); }
  });
  box.prepend(list);
  open(0);
}
