// Roteiro de prints do artigo agencia/grupos-de-marcas. Cada captura parte da Agência Demo recém-semeada.
const GRUPO = 'Rede Bem-Estar';
const MARCAS = ['Clínica Sorriso Leve', 'Academia Pulso Forte'];
let link = '';

export default {
  grupo: 'agencia',
  artigo: 'grupos-de-marcas',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/brand-groups',
  passos: [
    { nome: 'grupos-de-marcas', destacar: 'main >> role=button[name="Novo grupo"]' },
    { nome: 'novo-grupo', acao: async page => {
      await page.locator('main').getByRole('button', { name: 'Novo grupo' }).click();
      const d = page.locator('dialog[open]');
      await d.locator('input[name="name"]').fill(GRUPO);
      for (const marca of MARCAS) await d.getByLabel(marca).check();
    }, destacar: 'dialog[open]' },
    // Criar o grupo já abre o relatório consolidado dele.
    { nome: 'relatorio', acao: async page => {
      await page.locator('dialog[open]').getByRole('button', { name: 'Criar grupo' }).click();
      await page.locator('main .bg-report .bg-cards').first().waitFor();
    }, destacar: 'main .bg-toolbar' },
    { nome: 'comparativo', acao: page => page.locator('main .bg-table').evaluate(no => no.scrollIntoView({ block: 'center' })),
      destacar: 'main .bg-table-wrap' },
    { nome: 'compartilhar', acao: async page => {
      await page.locator('main .bg-toolbar').getByRole('button', { name: 'Compartilhar' }).click();
      await page.locator('dialog[open]').getByRole('button', { name: 'Gerar link' }).click();
      await page.locator('dialog[open] input[name="shareUrl"]').waitFor();
    }, destacar: 'dialog[open] input[name="shareUrl"]' },
    { nome: 'grupo-na-lista', acao: async page => {
      link = await page.locator('dialog[open] input[name="shareUrl"]').inputValue();
      await page.locator('dialog[open]').getByRole('button', { name: 'Fechar' }).first().click().catch(() => page.keyboard.press('Escape'));
      await page.locator('dialog[open]').waitFor({ state: 'hidden' });
      await page.locator('main .bg-toolbar').getByRole('button', { name: 'Voltar aos grupos' }).click();
      await page.locator('main .bg-group').filter({ hasText: GRUPO }).waitFor();
      await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('#screen')?.scrollTo(0, 0); });
    }, destacar: 'main .bg-group' },
    { nome: 'pagina-do-cliente', acao: page => page.goto(link, { waitUntil: 'load' }), espera: 1000 },
  ],
};
