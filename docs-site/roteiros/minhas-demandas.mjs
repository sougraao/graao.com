// Roteiro de prints do artigo agencia/minhas-demandas. Cria demandas em três subcontas da demo, com prazos que
// caem em grupos diferentes (uma atrasada, umas nesta semana, uma depois). Os títulos são inventados.
import { criarEquipe } from './producao.mjs';

const DIA = 864e5;

/** Demandas de exemplo do dono da agência, uma por cliente, pela API da subconta. */
export async function criarDemandas(base) {
  const { workspaces } = await (await fetch(`${base}/api/workspaces`)).json();
  const id = nome => workspaces.find(w => w.name === nome)?.id;
  const agora = Date.now();
  // Prazo da demanda (data de publicação). O prazo de cada etapa vem dele, contando os dias das etapas seguintes.
  const demandas = [
    ['Clínica Sorriso Leve', 'Carrossel: 5 mitos do clareamento', 'flow-post', 2],
    ['Imobiliária Horizonte', 'Reels: tour pelo apartamento decorado', 'flow-post', 12],
    ['Academia Pulso Forte', 'Logo da campanha de verão', 'flow-general', 9],
    ['Academia Pulso Forte', 'Post: aula experimental grátis', 'flow-post', 25],
  ];
  for (const [cliente, title, flowId, dias] of demandas) {
    const workspace = id(cliente);
    if (!workspace) throw new Error(`A subconta "${cliente}" não existe na demo.`);
    await fetch(`${base}/api/production/setup?workspace=${workspace}`);
    const due = new Date(agora + dias * DIA);
    due.setUTCHours(13, 0, 0, 0);
    const r = await fetch(`${base}/api/action?workspace=${workspace}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'demand-save', data: { title, flowId, due: due.toISOString(), briefing: '' } }) });
    if (!r.ok) throw new Error(`Não foi possível criar "${title}" (${r.status}).`);
  }
}

export default {
  grupo: 'agencia',
  artigo: 'minhas-demandas',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/dashboard',
  passos: [
    { nome: 'na-minha-vez', acao: async page => {
      await criarEquipe(new URL(page.url()).origin);
      await criarDemandas(new URL(page.url()).origin);
      await page.waitForTimeout(1500);
      await page.evaluate(() => { location.hash = '#agency/my-demands'; });
      await page.locator('[data-md-row]').first().waitFor();
    }, destacar: '.md-tabs', espera: 800 },
    { nome: 'contadores', acao: async page => {
      await page.locator('[data-md-bucket="late"]').click();
      await page.waitForTimeout(800);
    }, destacar: '.md-counts' },
    { nome: 'avisos', acao: async page => {
      await page.locator('[data-md-bucket=""]').click();
      await page.waitForTimeout(800);
    }, destacar: '[data-md-push]' },
    { nome: 'acessa-a-producao', acao: async page => {
      await page.evaluate(() => { location.hash = '#agency/settings/users'; });
      await page.locator('[data-ag="new-record"][data-key="users"]').click();
      const d = page.locator('dialog[open]');
      await d.locator('[name="first"]').fill('Rafa');
      await d.locator('[name="last"]').fill('Freela');
      await d.locator('[name="email"]').fill('rafa@freela.exemplo.test');
      await d.locator('[name="role"]').selectOption('Account User');
      await d.locator('input[name="accounts"]').first().check({ force: true });
      await d.locator('input[name="production"]').check({ force: true });
      await d.locator('input[name="production"]').scrollIntoViewIfNeeded();
    }, destacar: 'dialog[open] label:has(input[name="production"])' },
  ],
};
