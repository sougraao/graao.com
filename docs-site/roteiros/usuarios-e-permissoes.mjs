// Roteiro de prints do artigo configuracoes/usuarios-e-permissoes. Cada captura parte da Agência Demo recém-semeada.
export default {
  grupo: 'configuracoes',
  artigo: 'usuarios-e-permissoes',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/settings/users',
  passos: [
    { nome: 'equipe', destacar: 'main >> role=button[name="Adicionar usuário"]' },
    { nome: 'dados-e-funcao', acao: async page => {
      await page.locator('main').getByRole('button', { name: 'Adicionar usuário' }).click();
      const d = page.locator('dialog[open]');
      await d.locator('input[name="first"]').fill('Marina');
      await d.locator('input[name="last"]').fill('Lopes');
      await d.locator('input[name="email"]').fill('marina.lopes@agenciademo.exemplo.test');
      await d.locator('select[name="role"]').selectOption('Account User');
    }, destacar: 'dialog[open] select[name="role"] + button, dialog[open] select[name="role"]' },
    { nome: 'acesso-e-modulos', acao: async page => {
      const d = page.locator('dialog[open]');
      await d.getByLabel('Clínica Sorriso Leve').check();
      for (const modulo of ['Conversas com clientes', 'Chat interno', 'Contatos', 'Calendários']) await d.getByLabel(modulo, { exact: true }).check();
      await d.locator('select[name="permissionMode"]').selectOption('restricted');
      await d.getByLabel('Conversas com clientes', { exact: true }).scrollIntoViewIfNeeded();
    }, destacar: 'dialog[open]' },
    { nome: 'usuario-criado', acao: async page => {
      await page.locator('dialog[open]').getByRole('button', { name: 'Criar' }).click();
      await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {});
    }, espera: 1200, destacar: 'main >> text=Marina Lopes' },
    { nome: 'so-lives', acao: async page => {
      await page.locator('main').getByRole('button', { name: 'Adicionar usuário' }).click();
      const d = page.locator('dialog[open]');
      await d.locator('input[name="first"]').fill('Rafael');
      await d.locator('input[name="last"]').fill('Costa');
      await d.locator('input[name="email"]').fill('rafael.costa@agenciademo.exemplo.test');
      await d.locator('select[name="role"]').selectOption('Account User');
      await d.getByLabel('Academia Pulso Forte').check();
      await d.getByLabel('Lives', { exact: true }).check();
      await d.locator('select[name="permissionMode"]').selectOption('restricted');
      // Lives marcado e Sites e Funis desmarcado aparecem juntos no print.
      await d.getByLabel('Lives', { exact: true }).evaluate(no => no.scrollIntoView({ block: 'center' }));
    }, destacar: 'dialog[open] label:has-text("Lives")' },
    { nome: 'so-lives-na-subconta', acao: async page => {
      await page.locator('dialog[open]').getByRole('button', { name: 'Criar' }).click();
      await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {});
      await page.locator('main tr', { hasText: 'Rafael Costa' }).getByRole('button', { name: 'Agir como' }).click();
      await page.waitForLoadState('networkidle');
      // Com as permissões do Rafael, a Academia Pulso Forte abre em Sites só com a aba Lives.
      const id = await page.evaluate(async () => (await (await fetch('/api/workspaces')).json()).workspaces.find(w => w.name === 'Academia Pulso Forte').id);
      await page.goto(page.url().replace(/workspace=[^&#]+/, `workspace=${id}`).replace(/#.*$/, '#sites'), { waitUntil: 'networkidle' });
      await page.locator('[data-lv-new]').first().waitFor();
    }, espera: 1200, destacar: 'main [role="tablist"], main .utabs, main nav' },
    { nome: 'so-chat-interno-na-subconta', acao: async page => {
      // De volta como dono da agência: uma mensagem da equipe na Clínica e a designer Diana só com o Chat interno.
      await page.evaluate(() => localStorage.removeItem('go.user'));
      const origem = new URL(page.url()).origin;
      const clinica = await page.evaluate(async () => (await (await fetch('/api/workspaces')).json()).workspaces.find(w => w.name === 'Clínica Sorriso Leve').id);
      await page.evaluate(async id => {
        const json = { 'Content-Type': 'application/json' };
        await fetch(`/api/action?workspace=${id}`, { method: 'POST', headers: json, body: JSON.stringify({ type: 'team-message', data: { body: 'Bom dia, equipe! O post do clareamento sai hoje às 15h. Diana, a arte fica pronta até o meio-dia?' } }) });
        await fetch('/api/agency/action', { method: 'POST', headers: json, body: JSON.stringify({ type: 'save', key: 'users', data: {
          first: 'Diana', last: 'Prado', email: 'diana.prado@agenciademo.exemplo.test', role: 'Account User',
          accounts: [id], permissions: ['team-chat'], permissionMode: 'restricted' } }) });
      }, clinica);
      await page.goto(`${origem}/app?workspace=${clinica}#agency/settings/users`, { waitUntil: 'networkidle' });
      await page.locator('main tr', { hasText: 'Diana Prado' }).getByRole('button', { name: 'Agir como' }).click();
      await page.waitForLoadState('networkidle');
      // Com as permissões da Diana, Conversas vira Chat interno: a página abre direto no chat, sem as abas do atendimento.
      await page.goto(`${origem}/app?workspace=${clinica}#conversations`, { waitUntil: 'networkidle' });
      await page.locator('[data-form="team-message"]').waitFor();
    }, espera: 1200, destacar: 'main h1, .g-side a[href="#conversations"]' },
  ],
};
