// Roteiro de prints do artigo automacoes/comentario-vira-direct. Cada captura parte da Agência Demo recém-semeada.
// A demo não tem Instagram conectado: os prints mostram a configuração do fluxo, não um comentário de verdade.
const opcao = (page, texto) => page.locator('.wf-picker-option').filter({ hasText: new RegExp(`^\\s*${texto}\\s*$`) }).first();
const fecharPainel = page => page.locator('.wf-inspector').getByRole('button', { name: 'Fechar configuração' }).click();
const adicionarAcao = async (page, busca, nome) => {
  await fecharPainel(page);
  await page.locator('main button.wf-dock-add').click();
  await page.locator('.wf-picker input').first().fill(busca);
  await opcao(page, nome).click();
};

export default {
  grupo: 'automacoes',
  artigo: 'comentario-vira-direct',
  subconta: 'Academia Pulso Forte',
  rota: '#automation',
  passos: [
    { nome: 'gatilho', acao: async page => {
      await page.locator('main').getByText('Criar fluxo de trabalho').click();
      await page.getByText('Iniciar do zero').click();
      await page.locator('main input[name="name"]').fill('Comente TREINO e receba o link');
      await page.locator('main').getByText('Adicionar gatilho').first().click();
      await page.locator('.wf-picker input').first().fill('Comentário em post');
      await opcao(page, 'Comentário em post social \\(ManyChat\\)').click();
      await page.locator('.wf-inspector').getByLabel('Palavras-chave', { exact: false }).fill('TREINO');
    }, destacar: '.wf-inspector' },
    { nome: 'direct', acao: async page => {
      await adicionarAcao(page, 'Direct', 'Enviar Direct no Instagram');
      await page.locator('.wf-inspector').getByLabel('Mensagem privada')
        .fill('Oi, {{contact.first_name}}! Aqui está o treino de 20 minutos: https://exemplo.com/treino');
    }, destacar: '.wf-inspector' },
    { nome: 'resposta-publica', acao: async page => {
      await adicionarAcao(page, 'comentário público', 'Responder comentário público');
      const painel = page.locator('.wf-inspector');
      await painel.getByLabel('Resposta pública no post').fill('Enviamos no seu Direct!');
      await painel.getByLabel('Outras versões', { exact: false }).fill('Confere o seu Direct 😉\nO link já está no seu Direct!');
      await painel.getByLabel('Curtir o comentário').selectOption('yes');
    }, destacar: '.wf-inspector label:has-text("Curtir o comentário")' },
  ],
};
