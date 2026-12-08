// Roteiro de prints do artigo ia/agente-na-automacao. Cada captura parte da Agência Demo recém-semeada.
// Antes dos prints, o modelo Atendimento ao cliente vira um agente publicado, para o nó Agente de IA ter o que escolher.
const opcao = (page, texto) => page.locator('.wf-picker-option').filter({ hasText: new RegExp(`^\\s*${texto}\\s*$`) }).first();
const fecharPainel = page => page.locator('.wf-inspector').getByRole('button', { name: 'Fechar configuração' }).click();

export default {
  grupo: 'ia',
  artigo: 'agente-na-automacao',
  subconta: 'Clínica Sorriso Leve',
  rota: '#ai-agents',
  passos: [
    { nome: 'escolher-agente-de-ia', acao: async page => {
      await page.locator('main button:has-text("Atendimento ao cliente")').first().click();
      await page.locator('[data-agent-action="publish"]').click();
      await page.getByText('Publicado · versão 1').first().waitFor();
      await page.evaluate(() => { location.hash = '#automation'; });
      await page.locator('main').getByText('Criar fluxo de trabalho').click();
      await page.getByText('Iniciar do zero').click();
      await page.locator('main input[name="name"]').fill('Agente atende no WhatsApp');
      await page.locator('main').getByText('Adicionar gatilho').first().click();
      await page.locator('.wf-picker input').first().fill('Cliente respondeu');
      await opcao(page, 'Cliente respondeu').click();
      await page.locator('.wf-inspector').getByLabel('Canal').selectOption('WhatsApp');
      await fecharPainel(page);
      await page.locator('main button.wf-dock-add').click();
      await page.locator('.wf-picker input').first().fill('Agente de IA');
    }, destacar: '.wf-picker-option:has(:text-is("Agente de IA"))' },
    { nome: 'configurar-agente', acao: async page => {
      await opcao(page, 'Agente de IA').click();
      const painel = page.locator('.wf-inspector');
      await painel.getByLabel('Agente (publicado)').selectOption({ label: 'Atendimento ao cliente' });
      await painel.getByLabel('O que o agente faz').selectOption('conversation');
      await painel.getByLabel('Canal').selectOption('WhatsApp');
    }, destacar: '.wf-inspector' },
    { nome: 'saidas', acao: fecharPainel, espera: 800 },
  ],
};
