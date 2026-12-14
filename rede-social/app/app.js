// Entrada dos scripts da rede: liga cada tela que estiver na página.
import { mountGame } from './agencia.js';
import { mountWelcome } from './boas-vindas.js';
import { mountDelete } from './conta.js';
import { mountInvites } from './convites.js';
import { mountPhoto, mountProfileForm, mountTabs } from './perfil.js';

const screens = {
  '[data-welcome]': mountWelcome, '[data-invites]': mountInvites,
  '[data-tabs]': mountTabs, '[data-profile-form]': mountProfileForm, '[data-photo]': mountPhoto,
  '[data-game]': mountGame, '[data-delete]': mountDelete,
};
for (const [selector, mount] of Object.entries(screens)) document.querySelectorAll(selector).forEach(mount);
