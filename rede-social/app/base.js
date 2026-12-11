// Peças das telas da rede. Os módulos de tela devolvem HTML em texto: o servidor usa para abrir a página pronta, o
// navegador para refazer um pedaço dela. Todo texto de pessoa passa por esc().
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => entities[char]);

export const photoUrl = path => /^rede\/fotos\/[\w-]{22}\.jpg$/.test(path || '') ? '/rede-social/foto/' + path.slice('rede/fotos/'.length) : '';

/** O rosto da pessoa: a foto ou as iniciais. É enfeite ao lado do nome, por isso sem texto alternativo. */
export function face({ name = '', photo = '' } = {}) {
  const url = photoUrl(photo);
  if (url) return `<img class="face" src="${esc(url)}" alt="" width="160" height="160">`;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = (parts.length > 1 ? [parts[0], parts.at(-1)] : parts).map(part => [...part][0].toUpperCase()).join('');
  return `<span class="face" aria-hidden="true">${esc(initials || '?')}</span>`;
}

export const dateText = value => value ? new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date(/^\d{4}-\d\d-\d\d$/.test(value) ? value + 'T12:00:00-03:00' : value)) : '';

/** Pedido à API da rede. Erro vira Error com a mensagem do servidor e o código. */
export async function send(path, body) {
  let response, result;
  try {
    response = await fetch(path, body === undefined ? { headers: { Accept: 'application/json' } }
      : { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
    result = await response.json();
  } catch { throw new Error('Não foi possível falar com o graao. Confira a internet e tente de novo.'); }
  if (!response.ok) throw Object.assign(new Error(result.error || 'Não foi possível concluir. Tente de novo.'), { code: result.code || '' });
  return result;
}

let toastTimer;
export function toast(message) {
  let box = document.querySelector('.toast');
  if (!box) { box = Object.assign(document.createElement('div'), { className: 'toast', role: 'status' }); document.body.append(box); }
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 4000);
}

/** Mostra o erro junto do campo (ou no alto do formulário) e leva o foco até ele. */
export function showError(form, message, name = '') {
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
  for (const slot of form.querySelectorAll('[data-error-for]')) slot.textContent = '';
  if (!message) return;
  const slot = form.querySelector(`[data-error-for="${name}"]`) || form.querySelector('[data-error-for=""]');
  slot.textContent = message;
  const field = name && form.elements[name];
  if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
}
