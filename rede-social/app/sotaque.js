// A página /sotaque do dono: WhatsApp ligado ou não, nível estimado, dias seguidos, uso de hoje, preferências e as
// últimas conversas. O nível é sempre "estimado"; nada de certificado, percentil ou comparação com outras pessoas.
import { esc, send, showError, toast } from './base.js';

const PILLARS = [['grammar', 'Gramática'], ['vocabulary', 'Vocabulário'], ['comprehension', 'Compreensão'], ['naturalness', 'Naturalidade'], ['pronunciation', 'Pronúncia']];
const minutes = seconds => Math.round((Number(seconds) || 0) / 60);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const timeText = value => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(value));

/** O radar dos pilares em SVG. A pronúncia ainda não tem nota: o eixo aparece tracejado, com o aviso. */
export function radar(pillars = {}) {
  const size = 240, center = size / 2, radius = 80;
  const point = (index, value) => {
    const angle = -Math.PI / 2 + index * 2 * Math.PI / PILLARS.length;
    return [center + Math.cos(angle) * radius * value, center + Math.sin(angle) * radius * value].map(number => number.toFixed(1)).join(',');
  };
  const ring = level => PILLARS.map((_, index) => point(index, level)).join(' ');
  const scored = PILLARS.map(([key], index) => point(index, Math.max(0, Math.min(100, Number(pillars[key]) || 0)) / 100));
  // Cada rótulo fica do lado de fora do eixo: os da esquerda terminam nele, os da direita começam nele e o de cima
  // sobe uma linha. Assim nenhum texto fica embaixo da linha tracejada da pronúncia nem do desenho.
  const labels = PILLARS.map(([key, label], index) => {
    const [x, y] = point(index, 1.1).split(',').map(Number);
    const side = x < center - 5 ? 'end' : x > center + 5 ? 'start' : 'middle', top = side === 'middle' ? y - 14 : y;
    const note = key === 'pronunciation' ? 'ainda sem nota' : `${Math.round(Number(pillars[key]) || 0)}`;
    return `<text x="${x}" y="${top}" text-anchor="${side}">${label}<tspan x="${x}" dy="14" class="soft">${note}</tspan></text>`;
  }).join('');
  const values = PILLARS.filter(([key]) => key !== 'pronunciation').map(([key, label]) => `${label} ${Math.round(Number(pillars[key]) || 0)}`).join(', ');
  return `<svg class="radar" viewBox="-75 0 ${size + 150} ${size + 10}" role="img" aria-label="Pilares: ${esc(values)}. Pronúncia ainda sem nota.">
${[0.25, 0.5, 0.75, 1].map(level => `<polygon points="${ring(level)}" class="grid"/>`).join('')}
<line x1="${center}" y1="${center}" x2="${point(4, 1).split(',')[0]}" y2="${point(4, 1).split(',')[1]}" class="pending"/>
<polygon points="${scored.slice(0, 4).join(' ')} ${center},${center}" class="area"/>${labels}</svg>`;
}

function linkBox(view) {
  return `<section class="box" data-sotaque-link><h2>Ligar o seu WhatsApp</h2>
<p>O Sotaque é um tutor de inglês feito com inteligência artificial. Você conversa com ele por áudio ou texto no WhatsApp, e ele responde, corrige e acompanha o seu nível.</p>
<form class="form" style="margin-top:12px"><span class="error" data-error-for="" role="alert"></span>
<label class="check"><input type="checkbox" name="consent" required> <span>Entendo que o tutor é uma IA, que meus áudios e mensagens são processados pela OpenAI para gerar as respostas, e que o graao guarda meus áudios por 90 dias e as conversas por 12 meses. <a href="/privacidade#sotaque">Saiba mais</a>.</span></label>
<div class="buttons"><button class="button main">Ligar meu WhatsApp</button></div></form>
<div class="code-box" data-code hidden><p>Mande este código para o Sotaque no WhatsApp:</p><p class="code" data-code-text></p>
<p class="soft small" data-code-until></p>
<p class="buttons">${view.number ? '<a class="button main" data-open target="_blank" rel="noopener">Abrir o WhatsApp</a>' : ''}<a class="button" href="/sotaque">Já mandei, atualizar</a></p></div></section>`;
}

function levelBox(dashboard, limits) {
  const level = dashboard.level || {}, usage = dashboard.usage_today || {};
  const cefr = level.cefr ? `<p class="big">Nível ${esc(level.cefr)} <span class="soft">(estimado)</span></p>` : '<p class="big">Ainda aprendendo o seu nível</p>';
  return `<section class="box"><h2>Seu inglês</h2>${cefr}
<p class="soft small">O nível é uma estimativa feita pela IA a partir das suas conversas e vai se ajustando conforme você pratica.</p>
${level.cefr ? radar(level.pillars) : ''}
<dl class="sheet"><div><dt>dias seguidos</dt><dd>${plural(Number(dashboard.streak) || 0, 'dia', 'dias')}</dd></div>
<div><dt>nesta semana</dt><dd>${minutes(dashboard.week_seconds)} min de conversa</dd></div>
<div><dt>uso de hoje</dt><dd>${usage.audios || 0} de ${limits.audiosPerDay} áudios · ${minutes(usage.seconds)} de ${minutes(limits.secondsPerDay)} min · ${usage.texts || 0} de ${limits.textsPerDay} mensagens</dd></div></dl></section>`;
}

function preferencesBox(settings, tutors) {
  const option = (value, label, current) => `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`;
  const check = (name, label, on) => `<label class="check"><input type="checkbox" name="${name}"${on ? ' checked' : ''}> <span>${label}</span></label>`;
  return `<section class="box"><h2>Preferências</h2>
<form class="form" data-sotaque-prefs style="margin-top:12px"><span class="error" data-error-for="" role="alert"></span>
<div class="field"><label for="tutor">Tutor</label><select id="tutor" name="tutor">${option('', 'Escolha automática', settings.tutor || '')}${tutors.map(tutor => option(tutor.id, `${tutor.name} (sotaque ${tutor.accent})`, settings.tutor)).join('')}</select></div>
<div class="field"><label for="topic">Tema das conversas</label><input id="topic" name="topic" maxlength="80" value="${esc(settings.topic || '')}" placeholder="Conversa livre"></div>
<fieldset><legend>Respostas do tutor</legend>
<label class="check"><input type="radio" name="format" value="audio"${settings.format !== 'text' ? ' checked' : ''}> <span>Por áudio, com o texto junto</span></label>
<label class="check"><input type="radio" name="format" value="text"${settings.format === 'text' ? ' checked' : ''}> <span>Só por texto</span></label></fieldset>
${check('fluency', 'Modo fluência: o tutor não corrige no meio da conversa (mande "corrige" quando quiser)', settings.fluency)}
<div class="field"><label for="reminder_at">Lembrete diário</label><input id="reminder_at" name="reminder_at" type="time" value="${esc(settings.reminder_at || '')}" aria-describedby="dica-lembrete">
<small class="hint" id="dica-lembrete">Deixe em branco para não receber. Ele só sai se você ainda não praticou no dia.</small></div>
${check('paused', 'Pausar os lembretes', settings.paused)}
${check('show_on_profile', 'Mostrar o resumo do Sotaque no meu perfil, na aba Profissional', settings.show_on_profile !== false)}
<div class="buttons"><button class="button main">Salvar preferências</button></div></form></section>`;
}

function historyBox(recent) {
  if (!recent?.length) return '<section class="box"><h2>Últimas conversas</h2><p class="soft">Suas conversas com o tutor aparecem aqui.</p></section>';
  // O banco manda da mais nova para a mais antiga; a tela lê como conversa, de cima para baixo.
  const items = [...recent].reverse().map(message => {
    const fix = message.correction;
    return `<li class="${message.role === 'tutor' ? 'tutor' : 'aluno'}"><span class="soft small">${message.role === 'tutor' ? 'Tutor' : 'Você'} · ${esc(timeText(message.created_at))}</span>
<p>${esc(message.text)}</p>${fix?.said ? `<p class="fix">✗ ${esc(fix.said)} → ✓ ${esc(fix.better)} · ${esc(fix.rule_pt)}</p>` : ''}
${message.has_audio ? `<p><a href="/api/rede/sotaque/audio/${esc(message.id)}" target="_blank" rel="noopener">Ouvir o áudio</a></p>` : ''}</li>`;
  }).join('');
  return `<section class="box"><h2>Últimas conversas</h2><ul class="talk">${items}</ul></section>`;
}

/**
 * @param {{ dashboard: object|null, tutors: {id: string, name: string, accent: string}[], limits: object, number: boolean }} view
 */
export function renderSotaque(view) {
  const { dashboard } = view;
  const linked = dashboard?.status === 'linked';
  const head = `<section class="box"><h1>Sotaque</h1><p>Pratique inglês conversando no WhatsApp com um tutor de IA, no seu ritmo.</p>
${linked ? `<p class="status ok">WhatsApp ligado (final ${esc(dashboard.phone_last4)})</p>
<p class="buttons"><button type="button" class="button" data-sotaque-unlink>Desligar o WhatsApp</button></p>` : ''}</section>`;
  return head + (linked ? '' : linkBox(view))
    + (dashboard ? levelBox(dashboard, view.limits) + preferencesBox(dashboard.settings || {}, view.tutors) + historyBox(dashboard.recent) : '');
}

export function mountSotaqueLink(box) {
  const form = box.querySelector('form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    showError(form, '');
    button.disabled = true;
    try {
      const { code, expiresAt, whatsappUrl } = await send('/api/rede/sotaque/ligar', { consent: form.elements.consent.checked });
      const shown = box.querySelector('[data-code]');
      shown.querySelector('[data-code-text]').textContent = code;
      shown.querySelector('[data-code-until]').textContent = `Vale uma vez, até as ${timeText(expiresAt)}.`;
      const open = shown.querySelector('[data-open]');
      if (open && whatsappUrl) open.href = whatsappUrl;
      shown.hidden = false;
      form.hidden = true;
      (open || shown).focus?.();
    } catch (error) { showError(form, error.message); button.disabled = false; }
  });
}

export function mountSotaqueUnlink(button) {
  button.addEventListener('click', async () => {
    if (!confirm('Desligar o seu WhatsApp do Sotaque? Os lembretes param. Seu nível e seu histórico continuam aqui.')) return;
    button.disabled = true;
    try { await send('/api/rede/sotaque/desligar', {}); location.reload(); }
    catch (error) { toast(error.message); button.disabled = false; }
  });
}

/** O que o formulário de preferências envia. */
export const preferencesInput = form => ({
  tutor: form.elements.tutor.value, topic: form.elements.topic.value, format: form.elements.format.value,
  fluency: form.elements.fluency.checked, reminder_at: form.elements.reminder_at.value || null,
  paused: form.elements.paused.checked, show_on_profile: form.elements.show_on_profile.checked,
});

export function mountSotaquePrefs(form) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button.main');
    showError(form, '');
    button.disabled = true;
    try { await send('/api/rede/sotaque/preferencias', preferencesInput(form)); toast('Preferências salvas.'); }
    catch (error) { showError(form, error.message); }
    button.disabled = false;
  });
}
