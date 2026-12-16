// O documento das páginas da rede. `gatePage`: antes de entrar (convite, boas-vindas, avisos). `appPage`: dentro da rede.
import { esc } from '../rede-social/app/base.js';
import { renderCard } from '../rede-social/app/perfil.js';

const head = title => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#D9E6F7">
<title>${esc(title)} · graao</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/rede-social/app/manifest.webmanifest">
<link rel="preload" href="/rede-social/media/fonts/varela-round.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/rede-social/app/app.css">
<script type="module" src="/rede-social/app/app.js"></script>
</head>`;
const skip = '<a class="skip" href="#conteudo">Pular para o conteúdo</a>';
const foot = '<footer class="foot wrap"><span>© 2026 graao</span><a href="/rede-social/termos">Termos de uso</a><a href="/privacidade">Privacidade</a></footer>';

export const gatePage = ({ title, main, wide = false }) => `${head(title)}
<body>${skip}
<header class="top"><div class="wrap"><a class="brand" href="/rede-social" aria-label="graao, página de entrada">graao</a></div></header>
<main class="gate ${wide ? 'wide' : 'narrow'} wrap" id="conteudo" tabindex="-1">${main}</main>
${foot}</body></html>`;

const icon = path => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
// Os destinos da rede. As próximas fases acrescentam aqui.
const destinations = (person, game, sotaque) => [
  ['perfil', '/perfil/' + person.handle, 'Perfil', '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>'],
  ['comunidade', '/rede-social/inicio', 'Comunidade', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-4 3-6 6.500-6s5.900 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.600 3.500 5.500"/>'],
  ...(game ? [['agencia', '/agencia', 'A agência', '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M12 11v3"/>']] : []),
  ...(sotaque ? [['sotaque', '/sotaque', 'Sotaque', '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.500h8M8 12.500h5"/>']] : []),
  ['convites', '/convites', 'Convites', '<rect x="3" y="5.500" width="18" height="13" rx="2"/><path d="m4 7.500 8 6 8-6"/>'],
  ['configuracoes', '/configuracoes', 'Conta', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'],
];

/** @param {{ title: string, person: { name: string, handle: string, photo: string }, current: string, main: string, side?: string, game?: boolean }} view `side`: a coluna da esquerda quando a página é de outra pessoa; `game`: o jogo está ligado */
export function appPage({ title, person, current, main, side, game = false, sotaque = false }) {
  const links = destinations(person, game, sotaque);
  // A barra de baixo do celular cabe 5 destinos: com o jogo ligado, o Sotaque fica só no menu de cima.
  const bottom = links.length > 5 ? links.filter(([id]) => id !== 'sotaque') : links;
  const at = id => id === current ? ' aria-current="page"' : '';
  return `${head(title)}
<body class="in">${skip}
<header class="top"><div class="wrap"><a class="brand" href="/perfil/${esc(person.handle)}" aria-label="graao, meu perfil">graao</a>
<nav class="tabs" aria-label="Principal">${links.map(([id, href, label]) => `<a class="tab" href="${esc(href)}"${at(id)}>${label}</a>`).join('')}</nav>
<form class="push" action="/rede-social/auth/sair" method="post"><button class="tab">Sair</button></form></div></header>
<div class="wrap body"><aside class="left">${side ?? renderCard(person)}</aside><main id="conteudo" tabindex="-1">${main}</main></div>
${foot}
<nav class="bottom" aria-label="Principal, no celular">${bottom.map(([id, href, label, path]) => `<a href="${esc(href)}"${at(id)}>${icon(path)}${label}</a>`).join('')}</nav>
</body></html>`;
}
