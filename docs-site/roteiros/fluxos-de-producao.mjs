// Roteiro de prints do artigo agencia/fluxos-de-producao. Cria um fluxo "Vídeo curto" a partir do modelo
// Demanda avulsa, mostra o que fica travado num fluxo em uso e, com uma demanda no "Vídeo curto", a segunda pergunta
// antes de excluir: quantas demandas saem junto e de quais subcontas.
export default {
  grupo: 'agencia',
  artigo: 'fluxos-de-producao',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/production-flows',
  passos: [
    { nome: 'lista-de-fluxos', acao: async page => { await page.locator('[data-fl-flow]').first().waitFor(); }, destacar: '.fl-tools' },
    { nome: 'novo-fluxo', acao: async page => {
      await page.locator('[data-fl-model]').selectOption('general');
      await page.locator('[data-fl-act="new"]').click();
      await page.locator('[data-fl-editor] [name="name"]').fill('Vídeo curto');
    }, destacar: '.fl-head' },
    { nome: 'etapas', acao: async page => {
      const form = page.locator('[data-fl-editor]');
      await form.locator('[name="name-0"]').fill('Roteiro');
      await form.locator('[name="name-1"]').fill('Gravação');
      await form.locator('[name="days-1"]').fill('2');
      await form.locator('[name="name-2"]').fill('Edição');
      await form.locator('[name="days-2"]').fill('2');
      await page.locator('.fl-steps').scrollIntoViewIfNeeded();
    }, destacar: '.fl-steps' },
    { nome: 'fluxo-em-uso', acao: async page => {
      await page.locator('[data-fl-act="save"]').click();
      await page.locator('[data-fl-act="edit"][data-id="flow-post"]').click();
      await page.locator('.fl-step.is-locked').first().scrollIntoViewIfNeeded();
    }, destacar: '.fl-step.is-locked' },
    { nome: 'refazer-indice', acao: async page => {
      await page.locator('.fl-bar [data-fl-act="cancel"]').click();
      await page.locator('[data-fl-act="rebuild"]').click();
      await page.locator('form.ask-form').waitFor();
    }, destacar: 'form.ask-form' },
    { nome: 'excluir-fluxo', acao: async page => {
      await page.locator('form.ask-form .ask-cancel').click();
      await page.locator('dialog.ask').waitFor({ state: 'detached' });
      // Uma demanda da subconta no "Vídeo curto": excluir o fluxo leva ela junto, e o graao pergunta de novo.
      await page.evaluate(async () => {
        const workspace = new URL(location.href).searchParams.get('workspace');
        const { agency } = await (await fetch('/api/agency')).json();
        const flowId = agency.productionFlows.find(flow => flow.name === 'Vídeo curto').id;
        const sent = await fetch(`/api/action?workspace=${workspace}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'demand-save', data: { title: 'Vídeo do consultório para o Reels', flowId, due: '2026-12-18T15:00:00-03:00' } }) });
        if (!sent.ok) throw new Error(`demanda de exemplo: ${sent.status}`);
        return true;
      });
      await page.locator('.fl-card', { hasText: 'Vídeo curto' }).locator('[data-fl-act="delete"]').click();
      await page.locator('form.ask-form .ask-ok').click();
      await page.locator('form.ask-form', { hasText: 'Excluir também' }).waitFor();
    }, destacar: 'form.ask-form' },
  ],
};
