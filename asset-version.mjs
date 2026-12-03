// A versão nos endereços dos módulos e estilos do app (ui/app.html).
// O Cloudflare na frente do graao guarda .js e .css no navegador por 4 horas (Browser Cache TTL), por cima do
// max-age=0 da Vercel e até do no-cache. Depois de um deploy, o navegador juntava módulos novos com antigos: o app.js
// novo abria o Pergunte ao <subconta> com o graao-chat.js antigo, que mostrava o chat da agência (3/12/2026).
// O HTML do app sai sem cache e leva o commit em cada endereço; o mapa de módulos (importmap) põe a mesma versão nos
// imports de dentro dos módulos (import('./graao-chat.js')), que o src do HTML não alcança. Um deploy novo, um
// endereço novo: o navegador pede tudo de novo, e dentro de um mesmo deploy o cache continua valendo.

const COMMIT = /^[0-9a-f]{7,40}$/i;

/**
 * `html`: a página do app; `build`: o commit publicado (buildId()); `files`: os estáticos servidos (staticFiles).
 * Sem commit (máquina local, "local"), devolve o HTML como veio.
 */
export function versionAssets(html, build, files) {
  if (!COMMIT.test(String(build || ''))) return html;
  const v = `?v=${build}`;
  const modules = [...files].filter(([, type]) => String(type).startsWith('text/javascript')).map(([path]) => path);
  // Um "<" no JSON fecharia o <script>: os caminhos são do servidor, mas o escape custa nada.
  const map = JSON.stringify({ imports: Object.fromEntries(modules.map(path => [path, path + v])) }).replaceAll('<', '\\u003c');
  const first = html.indexOf('<script type="module"');
  const withMap = first < 0 ? html : `${html.slice(0, first)}<script type="importmap">${map}</script>\n    ${html.slice(first)}`;
  return withMap
    .replace(/(<script type="module" src=")(\/[\w./-]+\.js)(")/g, `$1$2${v}$3`)
    .replace(/(<link rel="stylesheet" href=")(\/[\w./-]+\.css)(")/g, `$1$2${v}$3`);
}
