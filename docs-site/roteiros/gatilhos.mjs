// Roteiro de prints do artigo automacoes/gatilhos. Cada captura parte da Agência Demo recém-semeada.
// O exemplo é o gatilho SuperChat recebido na live: antes dos prints, uma live é criada na subconta para o filtro de live.
const opcao = (page, texto) => page.locator('.wf-picker-option').filter({ hasText: new RegExp(`^\\s*${texto}\\s*$`) }).first();
const LIVE = 'Aula ao vivo: treino de 20 minutos';

export default {
  grupo: 'automacoes',
  artigo: 'gatilhos',
  subconta: 'Academia Pulso Forte',
  rota: '#automation',
  passos: [
    { nome: 'adicionar-gatilho', acao: async page => {
      await page.evaluate(async titulo => {
        const resposta = await fetch(`/api/action${location.search}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'save', key: 'liveSessions', data: { title: titulo, youtubeUrl: 'aulaPulso01', status: 'draft', active: true } }) });
        if (!resposta.ok) throw new Error(`A live da demo não foi criada (${resposta.status}).`);
      }, LIVE);
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('main').getByText('Criar fluxo de trabalho').click();
      await page.getByText('Iniciar do zero').click();
      await page.locator('main input[name="name"]').fill('Agradecer SuperChat da live');
    }, destacar: 'main >> text=Adicionar gatilho' },
    { nome: 'lista-de-gatilhos', acao: async page => {
      await page.locator('main').getByText('Adicionar gatilho').first().click();
      await page.locator('.wf-picker input').first().waitFor();
    }, destacar: '.wf-picker-category' },
    { nome: 'buscar-gatilho', acao: page => page.locator('.wf-picker input').first().fill('live'),
      destacar: '.wf-picker-option:has-text("SuperChat recebido na live")' },
    { nome: 'configurar-gatilho', acao: async page => {
      await opcao(page, 'SuperChat recebido na live').click();
      const painel = page.locator('.wf-inspector');
      await painel.getByLabel('Live').selectOption({ label: LIVE });
      await painel.getByLabel('Valor mínimo (R$)').fill('20');
    }, destacar: '.wf-inspector' },
  ],
};
