// A agência, o jogo da rede. O jogo mora em outro endereço e abre num iframe: aqui fica só a moldura.
import { esc } from './base.js';

/** @param {string} address o endereço do jogo */
export const renderGame = address => `<h1 class="sr">A agência</h1>
<p class="box" data-game-notice role="status" hidden>O jogo não abriu. Confira a internet e recarregue a página.</p>
<iframe class="game" data-game src="${esc(address)}" title="A agência, o jogo da rede" sandbox="allow-scripts allow-same-origin"></iframe>`;

const number = value => Number.isFinite(value) ? value : 0;

/** O que o jogo pede à página: a altura dele, ou rolar até um pedaço dele. `from` e `to`: a parte visível da tela. */
export function gameRequest(data, { top, from, to }) {
  if (data?.de !== 'a-agencia') return {};
  if (data.tipo === 'altura') return { height: Math.min(Math.max(number(data.altura), 200), 6000) };
  if (data.tipo !== 'mostrar') return {};
  const start = top + number(data.topo) - from, end = top + number(data.base) - to;
  const scroll = start < 0 ? start : end > 0 ? Math.min(end, start) : 0;
  return scroll ? { scroll } : {};
}

export function mountGame(frame) {
  const { origin } = new URL(frame.src), notice = document.querySelector('[data-game-notice]');
  const late = setTimeout(() => { notice.hidden = false; }, 10000);
  addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    clearTimeout(late);
    notice.hidden = true;
    // A parte visível vai do topo fixo até o menu de baixo, que só existe no celular.
    const { height, scroll } = gameRequest(event.data, { top: frame.getBoundingClientRect().top, from: 76, to: innerHeight - document.querySelector('.bottom').offsetHeight });
    if (height) frame.style.height = height + 'px';
    if (scroll) scrollBy({ top: scroll, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  // O jogo pode ter carregado antes deste script: pede a altura de novo.
  const ask = () => frame.contentWindow.postMessage({ para: 'a-agencia', tipo: 'altura' }, '*');
  frame.addEventListener('load', ask);
  ask();
}
