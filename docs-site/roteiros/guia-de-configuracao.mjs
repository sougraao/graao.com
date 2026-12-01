// Roteiro de prints do artigo comece-aqui/guia-de-configuracao. Cada captura parte da Agência Demo recém-semeada.
// O menu da subconta começa recolhido; o primeiro passo o expande para o Launchpad aparecer com o nome no menu.
const voltar = (page, rota) => page.evaluate(destino => { location.hash = destino; }, rota);

export default {
  grupo: 'comece-aqui',
  artigo: 'guia-de-configuracao',
  subconta: 'Clínica Sorriso Leve',
  rota: '#launchpad',
  passos: [
    { nome: 'guia-de-configuracao', acao: page => page.locator('[data-act="nav"]').evaluate(botao => botao.click()),
      destacar: 'main >> role=button[name="Desativar guia"]' },
    { nome: 'confirmar', acao: page => page.locator('main').getByRole('button', { name: 'Desativar guia' }).click(),
      destacar: 'dialog[open]' },
    { nome: 'painel-sem-guia', acao: async page => {
      await page.locator('dialog[open]').getByRole('button', { name: 'Desativar guia' }).click();
      await page.waitForURL(/#dashboard$/);
    }, destacar: '.side-group', espera: 2500 },
    { nome: 'reativar', acao: async page => {
      await voltar(page, '#settings/business');
      await page.locator('.lp-setting').scrollIntoViewIfNeeded();
    }, destacar: '.lp-setting', espera: 1000 },
  ],
};
