// Roteiro de prints do artigo automacoes/acoes. Cada captura parte da Agência Demo recém-semeada.
// O exemplo é a ação Mostrar alerta na live: antes dos prints, uma live é criada na subconta para a ação ter onde mostrar.
const opcao = (page, texto) => page.locator('.wf-picker-option').filter({ hasText: new RegExp(`^\\s*${texto}\\s*$`) }).first();
const LIVE = 'Aula ao vivo: treino de 20 minutos';
const fecharPainel = page => page.locator('.wf-inspector').getByRole('button', { name: 'Fechar configuração' }).click();

export default {
  grupo: 'automacoes',
  artigo: 'acoes',
  subconta: 'Academia Pulso Forte',
  rota: '#automation',
  passos: [
    { nome: 'adicionar-acao', acao: async page => {
      await page.evaluate(async titulo => {
        const resposta = await fetch(`/api/action${location.search}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'save', key: 'liveSessions', data: { title: titulo, youtubeUrl: 'aulaPulso01', status: 'live', active: true } }) });
        if (!resposta.ok) throw new Error(`A live da demo não foi criada (${resposta.status}).`);
      }, LIVE);
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('main').getByText('Criar fluxo de trabalho').click();
      await page.getByText('Iniciar do zero').click();
      await page.locator('main input[name="name"]').fill('Avisar na live quando entra um aluno');
      await page.locator('main').getByText('Adicionar gatilho').first().click();
      await page.locator('.wf-picker input').first().fill('Tag do contato');
      await opcao(page, 'Tag do contato').click();
      await page.locator('.wf-inspector').getByLabel('Tag', { exact: true }).fill('Aluno');
      await fecharPainel(page);
    }, destacar: 'main button.wf-dock-add' },
    { nome: 'lista-de-acoes', acao: async page => {
      await page.locator('main button.wf-dock-add').click();
      await page.locator('.wf-picker input').first().waitFor();
    }, destacar: '.wf-picker-category' },
    { nome: 'buscar-acao', acao: page => page.locator('.wf-picker input').first().fill('alerta'),
      destacar: '.wf-picker-option:has-text("Mostrar alerta na live")' },
    { nome: 'configurar-acao', acao: async page => {
      await opcao(page, 'Mostrar alerta na live').click();
      const painel = page.locator('.wf-inspector');
      await painel.getByLabel('Live').selectOption({ label: LIVE });
      await painel.getByLabel('Título do alerta').fill('Novo aluno');
      await painel.getByLabel('Mensagem').fill('{{contact.first_name}} acabou de virar aluno da Pulso Forte!');
    }, destacar: '.wf-inspector' },
    { nome: 'publicar', acao: fecharPainel, espera: 800, destacar: 'role=button[name="Publicar"]' },
  ],
};
