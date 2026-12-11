// Entrada dos scripts da rede: liga cada tela que estiver na página.
import { mountWelcome } from './boas-vindas.js';

const screens = { '[data-welcome]': mountWelcome };
for (const [selector, mount] of Object.entries(screens)) document.querySelectorAll(selector).forEach(mount);
