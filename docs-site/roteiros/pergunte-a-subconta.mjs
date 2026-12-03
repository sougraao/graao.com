// Roteiro de prints do artigo ia/pergunte-a-subconta. Cada captura parte da Agência Demo recém-semeada.
const naSubconta = (page, rota) => page.goto(page.url().replace(/#.*$/, rota), { waitUntil: 'networkidle' });

export default {
  grupo: 'ia',
  artigo: 'pergunte-a-subconta',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/settings/users',
  passos: [
    { nome: 'liberar-o-chat', acao: async page => {
      await page.locator('[data-ag="new-record"][data-key="users"]').click();
      const d = page.locator('dialog[open]');
      await d.locator('[name="first"]').fill('Marina');
      await d.locator('[name="last"]').fill('Lopes');
      await d.locator('[name="email"]').fill('marina.lopes@agenciademo.exemplo.test');
      await d.locator('[name="role"]').selectOption('Account User');
      await d.getByLabel('Clínica Sorriso Leve').check();
      await d.locator('input[name="askAi"]').check({ force: true });
      await d.locator('input[name="askAi"]').scrollIntoViewIfNeeded();
    }, destacar: 'dialog[open] label:has(input[name="askAi"])' },
    { nome: 'menu-da-subconta', acao: async page => {
      await page.locator('dialog[open]').getByRole('button', { name: 'Criar' }).click();
      await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {});
      await naSubconta(page, '#ask');
      await page.locator('[data-sc="suggestions"] button').first().waitFor();
      // No menu recolhido da subconta o nome do item aparece na dica ao passar o mouse.
      await page.locator('a[href="#ask"]').first().hover();
    }, espera: 800, destacar: 'a[href="#ask"]' },
    { nome: 'resposta', acao: async page => {
      await page.locator('[data-sc="prompt"]').fill('Faça um resumo desta subconta.');
      await page.locator('[data-sc="send-btn"]').click();
      await page.locator('.sc-turn.assistant .sc-markdown').last().waitFor();
      await page.waitForFunction(() => !document.querySelector('.sc-markdown.streaming'));
    }, espera: 1500, destacar: '.sc-turn.assistant' },
  ],
};
