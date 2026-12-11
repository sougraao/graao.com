// App mobile white-label (6.6, D2: included in the agency plan). Graao is a web platform, so the mobile app is a
// branded installable app (PWA): Android and iOS add it to the home screen with the agency's name, icon and colors.
// It opens the platform in "app mode": a bottom tab bar with the modules the agency chose (and its own URL modules)
// and push notifications (Web Push). It is installed from the browser, by its link: there is no store version.
import { mobileModules } from './ui/agency-data.js';
import { cleanTheme, defaultTheme, themeFromColor } from './ui/community-data.js';
import { androidSteps, appStyle, entryView, installSteps, iosSteps, mobileIcons, mobileLabels, mobileRoutes } from './ui/mobile-app-view.js';
import { isAssetUrl } from './asset-store.mjs';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit = 240) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const picture = (value, label, limit) => {
  if (!value) return '';
  // Imagem já guardada fora do documento (asset-store.mjs): o formulário reenvia o endereço.
  if (isAssetUrl(value) && value.endsWith('.png')) return value;
  if (typeof value !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value)) fail(`${label}: use uma imagem PNG.`);
  if (value.length > limit) fail(`${label}: imagem grande demais (até ${Math.round(limit * 0.75 / 1024)} KB).`);
  return value;
};
const photo = (value, label, limit) => {
  if (!value) return '';
  if (isAssetUrl(value)) return value;
  if (typeof value !== 'string' || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)) fail(`${label}: use uma imagem PNG, JPEG ou WebP.`);
  if (value.length > limit) fail(`${label}: imagem grande demais (até ${Math.round(limit * 0.75 / 1024)} KB).`);
  return value;
};
const colorOf = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value.toLowerCase() : fail('Escolha uma cor válida.');
const webUrl = value => {
  const v = str(value, 2000);
  if (!v) return '';
  let url = null;
  try { url = new URL(v); } catch { fail('Use um endereço http ou https nos links próprios.'); }
  return ['http:', 'https:'].includes(url.protocol) ? url.href : fail('Use um endereço http ou https nos links próprios.');
};

export { mobileIcons, mobileLabels, mobileRoutes };

/** A new agency's app: in Portuguese, with the community's default theme and the day-to-day modules first. */
export const mobileDefaults = () => ({ appName: 'Minha Agência', primary: defaultTheme().tokens.primary, accent: '#12b76a', loginTitle: 'Bem-vindo de volta', hidden: [],
  order: ['conversations', 'contacts', 'calendars', 'opportunities', 'payments', 'reputation', 'dashboard'], custom: [], theme: defaultTheme(), home: true, cover: '' });

export const mobileReleaseDefaults = () => ({ icon: '', icon192: '', icon512: '', status: 'draft', version: 0, publishedAt: '', unpublishedAt: '' });

/** Fills the fields older agencies do not have (they only had name, colors, login title and modules). */
export function mobileOf(state) {
  // An app saved before the themes keeps its color: without a theme, one is derived from it (mobileTheme).
  state.mobileApp = { ...mobileDefaults(), ...(state.mobileApp ? { theme: null } : {}), ...mobileReleaseDefaults(), ...(state.mobileApp || {}) };
  // Só o rascunho que nunca foi ao ar (sem versão) muda de padrão; o que já foi publicado e saiu do ar fica como estava.
  const app = state.mobileApp, fresh = app.status !== 'published' && !app.version;
  // Os dados das lojas (Google Play e App Store) saíram: o app só se instala pelo navegador.
  delete app.store;
  // The old defaults were in English; a draft nobody renamed starts in Portuguese.
  if (fresh && app.appName === 'My Agency') app.appName = 'Minha Agência';
  if (fresh && app.loginTitle === 'Welcome back') app.loginTitle = 'Bem-vindo de volta';
  // Um rascunho ainda no tema Padrão antigo (rosa #b71889) passa para o Padrão novo, laranja.
  // O mesmo vale para o Padrão laranja sobre creme (#faf7f3), que virou cinza neutro.
  const padraoAntigo = app.theme?.tokens?.primary === '#b71889' || app.theme?.tokens?.background === '#faf7f3';
  if (fresh && app.theme?.preset === 'default' && padraoAntigo) {
    app.theme = defaultTheme(); app.primary = app.theme.tokens.primary;
  }
  return app;
}

/** The app's theme: the one the agency picked, or one made from the color it already had. */
export const mobileTheme = app => app.theme || themeFromColor(app.primary);

/** 'mobile-app': name, entry screen, theme, modules and the agency's own links. What is left out stays as it was. */
export function saveMobileLook(state, d) {
  const app = mobileOf(state);
  const has = key => d[key] !== undefined;
  const known = list => (Array.isArray(list) ? list : []).filter(key => mobileModules.some(row => row[0] === key));
  const appName = str(d.appName ?? app.appName, 40) || fail('Dê um nome ao app.');
  let theme = app.theme, primary = colorOf(d.primary ?? app.primary);
  if (d.theme) {
    const clean = cleanTheme(d.theme);
    if (clean.error) fail(clean.error);
    theme = clean.theme; primary = theme.tokens.primary;
  } else if (theme && primary !== theme.tokens.primary) theme = null;
  const custom = has('custom') ? (Array.isArray(d.custom) ? d.custom : []).slice(0, 5).map(item => ({ label: str(item?.label, 40) || fail('Dê um nome a cada link próprio.'), url: webUrl(item?.url) || fail('Informe o endereço de cada link próprio.') })) : app.custom;
  Object.assign(app, { appName, primary, theme, custom, accent: colorOf(d.accent ?? app.accent), loginTitle: has('loginTitle') ? str(d.loginTitle, 60) : app.loginTitle,
    home: has('home') ? Boolean(d.home) : app.home, hidden: has('hidden') ? known(d.hidden) : app.hidden, order: [...new Set([...(has('order') ? known(d.order) : app.order), ...app.order, ...mobileModules.map(row => row[0])])],
    cover: has('cover') ? d.cover === 'remove' ? '' : photo(d.cover, 'Capa', 700000) : app.cover });
  return app;
}

/** 'mobile-app-icon': the app's icon in its three sizes ('remove' takes it off). */
export function saveMobileIcon(state, d) {
  const app = mobileOf(state);
  const keep = (key, label, limit) => d[key] === undefined ? app[key] : d[key] === 'remove' ? '' : picture(d[key], label, limit);
  Object.assign(app, { icon: keep('icon', 'Ícone', 700000), icon512: keep('icon512', 'Ícone 512', 400000), icon192: keep('icon192', 'Ícone 192', 120000) });
  return app;
}

/** 'mobile-app-publish': the app goes live (needs the icon); every publish raises the version. */
export function publishMobile(state) {
  const app = mobileOf(state);
  if (!app.icon) fail('Envie o ícone do app (1024 × 1024) antes de publicar.');
  Object.assign(app, { status: 'published', version: (app.version || 0) + 1, publishedAt: new Date().toISOString(), unpublishedAt: '' });
  return app;
}

/**
 * 'mobile-app-unpublish': tira o app do ar. O link de instalação e o modo app deixam de abrir; o que foi configurado
 * fica, e a próxima publicação sobe a versão. Nunca é travado pelo plano (desligar sempre pode).
 */
export function unpublishMobile(state) {
  const app = mobileOf(state);
  if (app.status !== 'published') fail('O app de celular não está publicado.', 409);
  Object.assign(app, { status: 'draft', unpublishedAt: new Date().toISOString() });
  return app;
}

/** What the platform needs to draw the app mode (public once published). */
export function mobileConfig(app, id) {
  const visible = app.order.filter(key => mobileRoutes[key] && !app.hidden.includes(key));
  return { id, name: app.appName, primary: app.primary, accent: app.accent, theme: mobileTheme(app), home: app.home !== false, version: app.version, icon: app.icon192 || app.icon ? `/mobile/${id}/icon-192.png?v=${app.version}` : '',
    modules: visible.map(key => ({ key, label: mobileLabels[key] || mobileModules.find(row => row[0] === key)?.[1] || key, route: mobileRoutes[key], icon: mobileIcons[key] })),
    custom: (app.custom || []).map(item => ({ label: item.label, url: item.url })) };
}

export function mobileManifest(app, id) {
  const icon = (size, key) => app[key] ? [{ src: `/mobile/${id}/icon-${size}.png?v=${app.version}`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any maskable' }] : [];
  return { id: `/mobile/${id}/`, name: app.appName, short_name: app.appName.slice(0, 12), description: app.loginTitle || app.appName, start_url: `/mobile/${id}/?source=app`, scope: '/',
    display: 'standalone', orientation: 'portrait', background_color: mobileTheme(app).tokens.background, theme_color: app.primary, lang: 'pt-BR',
    icons: [...icon(192, 'icon192'), ...icon(512, 'icon512'), ...icon(1024, 'icon')] };
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const mobileCsp = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/** The install and sign-in screen; opened from the home screen it goes straight into the app mode, on its first tab. */
export function mobileLaunchPage(app, id) {
  const target = `/app?shell=mobile&agency=${encodeURIComponent(id)}${app.home === false ? '' : '#home'}`;
  const theme = mobileTheme(app), base = `/mobile/${esc(id)}`, installed = app.icon192 || app.icon;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(app.appName)}</title><meta name="theme-color" content="${esc(app.primary)}"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${esc(app.appName.slice(0, 12))}">
<link rel="manifest" href="${base}/manifest.webmanifest">${installed ? `<link rel="icon" href="${base}/icon-192.png?v=${app.version}"><link rel="apple-touch-icon" href="${base}/icon-512.png?v=${app.version}">` : ''}
<style>@font-face{font-family:"Plus Jakarta Sans";src:url(/fonts/plus-jakarta-sans.woff2) format("woff2");font-weight:200 800;font-display:swap}</style><link rel="stylesheet" href="/mobile-app.css"></head>
<body class="ma-root" style="${esc(appStyle(theme))}">${entryView({ name: app.appName, phrase: app.loginTitle, icon: app.icon ? `/mobile/${id}/icon-512.png?v=${app.version}` : '', cover: app.cover ? `/mobile/${id}/cover?v=${coverStamp(app.cover)}` : '', target,
    installHtml: '<button type="button" class="ma-pill ma-pill-soft" id="install" hidden>Instalar o app</button>',
    stepsHtml: installSteps('ios', 'Instale no iPhone', iosSteps, true) + installSteps('android', 'Instale no Android', androidSteps) })}<script>
if('serviceWorker' in navigator)navigator.serviceWorker.register('/mobile/${esc(id)}/sw.js',{scope:'/mobile/${esc(id)}/'}).catch(function(){});
var standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;if(standalone)location.replace(${JSON.stringify(target)});
var ios=/iphone|ipad|ipod/i.test(navigator.userAgent);document.getElementById('ios').hidden=!ios;document.getElementById('android').hidden=ios;
var ask,button=document.getElementById('install');addEventListener('beforeinstallprompt',function(e){e.preventDefault();ask=e;button.hidden=false;});
button.onclick=function(){if(ask){ask.prompt();ask=null;button.hidden=true;}};
</script></body></html>`;
}
// A changed cover gets a new address, so phones don't keep the old picture.
const coverStamp = value => isAssetUrl(value) ? value.slice(7, 19) : String(value.length);

/** The service worker: installability, and the push notifications (opened on tap at their link). */
export function mobileWorker(id) {
  return `self.addEventListener('install',function(){self.skipWaiting();});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim());});
self.addEventListener('fetch',function(){});
self.addEventListener('push',function(e){var d={};try{d=e.data?e.data.json():{};}catch(x){d={body:e.data&&e.data.text()};}
e.waitUntil(self.registration.showNotification(d.title||'Nova notificação',{body:d.body||'',icon:'/mobile/${id}/icon-192.png',badge:'/mobile/${id}/icon-192.png',tag:d.tag||undefined,data:{url:d.url||'/app'}}));});
self.addEventListener('notificationclick',function(e){e.notification.close();var url=(e.notification.data&&e.notification.data.url)||'/app';
e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(list){for(var i=0;i<list.length;i++){if('focus' in list[i]){list[i].navigate(url);return list[i].focus();}}return self.clients.openWindow(url);}));});`;
}
