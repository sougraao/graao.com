// Campo "Identificador" (spec 5.0): o @ com que a pessoa ou o cliente é mencionado.
// Enquanto ninguém mexe nele, acompanha o nome digitado; ao sair do campo, vira o formato válido.
import { normalizeHandle, suggestHandle } from './mention-format.js';
import { tr } from './i18n.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function handleFieldHtml({ value = '', from = '', person = false, id = 'ag-handle' } = {}) {
  const hint = `${id}-hint`;
  return `<label for="${esc(id)}">${esc(tr('Identificador'))}<span class="handle-field"><span class="handle-at" aria-hidden="true">@</span><input id="${esc(id)}" name="handle" value="${esc(value)}" maxlength="30" autocomplete="off" spellcheck="false" autocapitalize="off" aria-describedby="${esc(hint)}" data-handle-from="${esc(from)}"${person ? ' data-handle-person' : ''}${value ? ' data-touched' : ''}></span><small id="${esc(hint)}" class="dim">${esc(tr('Usado para mencionar com @. Letras minúsculas, números e hífen.'))}</small></label>`;
}

export function installHandlePrefill(root) {
  for (const input of root?.querySelectorAll?.('input[name="handle"][data-handle-from]') || []) {
    if (input.dataset.handleReady) continue;
    input.dataset.handleReady = '1';
    const form = input.form || root;
    const sources = input.dataset.handleFrom.split(/\s+/).filter(Boolean).map(name => form.querySelector(`[name="${name}"]`)).filter(Boolean);
    const follow = () => {
      if (input.hasAttribute('data-touched')) return;
      const name = sources.map(el => el.value).join(' ').trim();
      input.value = name ? suggestHandle(name, new Set(), { person: input.hasAttribute('data-handle-person') }) : '';
    };
    for (const el of sources) el.addEventListener('input', follow);
    input.addEventListener('input', () => input.setAttribute('data-touched', ''));
    input.addEventListener('blur', () => { if (input.value) input.value = normalizeHandle(input.value); });
    follow();
  }
}
