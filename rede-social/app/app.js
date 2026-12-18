// Entrada dos scripts da rede: liga cada tela que estiver na página.
import { mountGame } from './agencia.js';
import { mountWelcome } from './boas-vindas.js';
import { mountDelete } from './conta.js';
import { mountInvites } from './convites.js';
import { mountPhoto, mountProfileForm, mountTabs } from './perfil.js';
import { mountSotaqueLink, mountSotaquePrefs, mountSotaqueUnlink } from './sotaque.js';

const screens = {
  '[data-welcome]': mountWelcome, '[data-invites]': mountInvites,
  '[data-tabs]': mountTabs, '[data-profile-form]': mountProfileForm, '[data-photo]': mountPhoto,
  '[data-game]': mountGame, '[data-delete]': mountDelete,
  '[data-sotaque-link]': mountSotaqueLink, '[data-sotaque-unlink]': mountSotaqueUnlink, '[data-sotaque-prefs]': mountSotaquePrefs,
};
for (const [selector, mount] of Object.entries(screens)) document.querySelectorAll(selector).forEach(mount);
