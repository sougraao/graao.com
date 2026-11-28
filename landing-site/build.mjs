// Compila a nova landing page (landing-site/, React + Tailwind + Motion)
// nos pacotes estáticos servidos pelo graao:
// - ui/home.js e public/home.js
// - ui/home.css e public/home.css
// - ui/index.html e public/index.html
// - ui/robots.txt e public/robots.txt
// - ui/sitemap.xml e public/sitemap.xml
// Uso: npm run build:landing (ou node build.mjs dentro de landing-site/)
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

console.log('Building landing-site with Vite...');
await build({
  root: here,
  configFile: resolve(here, 'vite.config.ts'),
});

const dist = resolve(here, 'dist');
const targets = ['ui', 'public'];

// Os arquivos da landing mantêm nomes públicos estáveis para o servidor, mas a página usa
// um fingerprint de conteúdo na query string. Assim, uma nova publicação nunca executa um
// `home.js` antigo que tenha ficado no cache do navegador.
const fingerprint = file => createHash('sha256').update(readFileSync(resolve(dist, file))).digest('hex').slice(0, 12);
const homeJsVersion = fingerprint('home.js');
const homeCssVersion = fingerprint('home.css');
const distIndex = resolve(dist, 'index.html');
const renderedIndex = readFileSync(distIndex, 'utf8')
  .replace('/home.js', `/home.js?v=${homeJsVersion}`)
  .replace('/home.css', `/home.css?v=${homeCssVersion}`);
writeFileSync(distIndex, renderedIndex);

const filesToCopy = [
  { src: 'home.js', dest: 'home.js' },
  { src: 'home.css', dest: 'home.css' },
  { src: 'index.html', dest: 'index.html' },
  { src: 'robots.txt', dest: 'robots.txt' },
  { src: 'sitemap.xml', dest: 'sitemap.xml' },
];

for (const target of targets) {
  const targetDir = resolve(root, target);
  for (const { src, dest } of filesToCopy) {
    const srcPath = resolve(dist, src);
    if (existsSync(srcPath)) {
      copyFileSync(srcPath, resolve(targetDir, dest));
    }
  }

  const distAssets = resolve(dist, 'assets');
  if (existsSync(distAssets)) {
    const targetAssets = resolve(targetDir, 'assets');
    if (!existsSync(targetAssets)) mkdirSync(targetAssets, { recursive: true });
    for (const file of readdirSync(distAssets, { recursive: true })) {
      const srcFile = resolve(distAssets, file);
      const destFile = resolve(targetAssets, file);
      if (statSync(srcFile).isFile()) {
        const destFolder = dirname(destFile);
        if (!existsSync(destFolder)) mkdirSync(destFolder, { recursive: true });
        copyFileSync(srcFile, destFile);
      }
    }
  }
}

console.log('✓ Landing page construída e copiada para ui/ e public/.');
