// Roteiro de prints do artigo ia/pergunte-a-subconta. Cada captura parte da Agência Demo recém-semeada.
// O cartão de ações precisa da IA ao vivo, que usa a chave da OpenAI do dono da agência. Por isso a demo deste roteiro
// roda com uma sessão fixa de dono (conectar uma chave pede sessão) e uma OpenAI simulada: a chave é falsa e nenhuma
// chamada sai da máquina. A resposta de resumo é tirada antes de conectar a chave, com o Assistente local.
const naSubconta = (page, rota) => page.goto(page.url().replace(/#.*$/, rota), { waitUntil: 'networkidle' });

const DONO = { id: 'dono-da-agencia-demo', email: 'dono@agenciademo.exemplo.test', name: 'Dono da Agência Demo' };
const PEDIDO = 'Crie a demanda Post de Natal para o dia 20, comente nela que é para usar a foto da equipe e cadastre a Maria Lima como paciente.';

const sse = eventos => new Response(eventos.map(e => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join(''),
  { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const chamar = chamadas => sse([{ choices: [{ delta: { tool_calls: chamadas.map(([name, args], index) =>
  ({ index, id: `chamada_${index}`, type: 'function', function: { name, arguments: JSON.stringify(args) } })) }, finish_reason: 'tool_calls' }] }, '[DONE]']);
const dizer = texto => sse([{ choices: [{ delta: { content: texto }, finish_reason: 'stop' }] }, '[DONE]']);

// A OpenAI de mentira: o título da conversa e, para o pedido do roteiro, as três ações propostas de uma vez.
async function openAIRequest(url, init = {}) {
  if (url.includes('/models')) return Response.json({ id: 'gpt-5.4-mini', data: [{ id: 'gpt-5.4-mini' }] });
  const corpo = JSON.parse(init.body);
  if (!corpo.stream) return Response.json({ choices: [{ message: { content: 'Post de Natal e Maria Lima' } }], usage: { prompt_tokens: 40, completion_tokens: 6 } });
  if (corpo.messages.at(-1)?.role !== 'user') return dizer('Pronto.');
  return chamar([
    ['criar_demanda', { titulo: 'Post de Natal', prazo: '2026-12-20' }],
    ['comentar_demanda', { demanda: '$1', texto: 'Usar a foto da equipe' }],
    ['create_contact', { name: 'Maria Lima', email: 'maria.lima@exemplo.test', tags: ['Paciente'] }]
  ]);
}

export default {
  grupo: 'ia',
  artigo: 'pergunte-a-subconta',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/settings/users',
  servidor: {
    allowLocalAccess: false,
    auth: { user: async () => DONO, session: async () => DONO, hasSession: () => true },
    agencyOwnerId: DONO.id,
    openAIRequest,
    openAISecret: 'chave-de-selo-so-da-demo-de-prints-32',
    agentModel: 'gpt-5.4-mini'
  },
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
    { nome: 'liberar-acoes', acao: async page => {
      const d = page.locator('dialog[open]');
      await d.locator('input[name="askAct"]').check({ force: true });
      await d.locator('input[name="askAct"]').scrollIntoViewIfNeeded();
    }, destacar: 'dialog[open] label:has(input[name="askAct"])' },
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
    { nome: 'proposta', acao: async page => {
      // A chave falsa do dono liga a IA ao vivo (simulada); um chat novo recebe o pedido.
      const conectou = await page.evaluate(async () => (await fetch('/api/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'connect', apiKey: 'sk-chave-falsa-da-demo-de-prints' }) })).status);
      if (conectou !== 200) throw new Error(`A chave falsa não conectou (${conectou}).`);
      await naSubconta(page, '#ask');
      await page.reload({ waitUntil: 'networkidle' });
      const modo = await page.evaluate(async () => (await (await fetch(`/api/account-ask/state${location.search}`)).json()).config?.mode);
      if (modo !== 'live') throw new Error(`O chat da subconta não ficou ao vivo (${modo}).`);
      await page.locator('[data-sc="prompt"]').fill(PEDIDO);
      await page.locator('[data-sc="send-btn"]').click();
      await page.locator('.sc-proposal.is-pending').waitFor();
    }, espera: 800, destacar: '.sc-proposal' },
    { nome: 'confirmado', acao: async page => {
      await page.locator('[data-sc-action="proposal-confirm"]').click();
      await page.locator('.sc-proposal.is-done').waitFor();
    }, espera: 800, destacar: '.sc-proposal' },
  ],
};
