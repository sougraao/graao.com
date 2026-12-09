// Roteiro de prints do artigo agencia/white-label. Cada captura parte da Agência Demo recém-semeada.
import { fileURLToPath } from 'node:url';

const LOGO = fileURLToPath(new URL('./arquivos/logo-agencia-demo.png', import.meta.url));
const form = page => page.locator('main form').filter({ has: page.locator('input[name="primary"]') });

export default {
  grupo: 'agencia',
  artigo: 'white-label',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/settings/company',
  passos: [
    { nome: 'dados-da-empresa', destacar: 'main input[name="name"]' },
    { nome: 'logotipo', acao: async page => {
      const campo = form(page).locator('input[name="logoFile"]');
      await campo.setInputFiles(LOGO);
      await campo.evaluate(no => no.scrollIntoView({ block: 'center' }));
    },
      destacar: 'main input[name="logoFile"]' },
    { nome: 'marca-no-menu', acao: page => page.locator('main .ag-logo-display').evaluate(no => no.scrollIntoView({ block: 'center' })),
      destacar: 'main .ag-logo-display' },
    { nome: 'cores-da-marca', acao: async page => {
      const f = form(page);
      await f.locator('input[name="primary"]').fill('#0f766e');
      await f.locator('input[name="primary"]').dispatchEvent('input');
      await f.locator('input[name="primary"]').evaluate(no => no.scrollIntoView({ block: 'center' }));
    }, destacar: 'main input[name="primary"]' },
    { nome: 'marca-aplicada', acao: async page => {
      await form(page).getByRole('button', { name: 'Salvar dados da empresa' }).click();
      await page.waitForTimeout(1500);
      await page.locator('main .ag-company-logo').evaluate(no => no.scrollIntoView({ block: 'center' }));
    }, destacar: 'main .ag-company-logo' },
    { nome: 'logo-na-subconta', acao: async page => {
      await page.goto(page.url().replace(/#.*$/, '#contacts'), { waitUntil: 'networkidle' });
      // O menu aberto mostra o isotipo ao lado do nome, como a escolha padrão.
      if (!await page.locator('.shell.wide').count()) await page.locator('[data-act="nav"]').first().dispatchEvent('click');
    }, destacar: '.g-side .logo' },
    // A subconta já abriu uma vez neste navegador, então a próxima abertura carrega com a marca da agência.
    // O app.js não carrega para a tela de carregamento ficar parada no print.
    { nome: 'carregamento', acao: async page => {
      await page.route('**/app.js*', route => route.abort());
      await page.reload({ waitUntil: 'commit' });
      await page.locator('.boot-marca .boot-logo').waitFor();
    }, espera: 1200 },
  ],
};
