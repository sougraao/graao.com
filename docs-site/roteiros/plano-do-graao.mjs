// Roteiro de prints do artigo agencia/plano-do-graao. A Agência Demo é a agência do graao (não paga plano), então
// as telas de plano aparecem com respostas simuladas: o portão é montado com o código de ui/verify.js e uma API de
// mentira, e Plano e cobrança lê uma cobrança de exemplo pelo page.route. Nada vai ao AbacatePay.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ICONE = fileURLToPath(new URL('./arquivos/logo-agencia-demo.png', import.meta.url));

const DAY = 86400000;
const tudoCabe = { Starter: [], Growth: [], 'Agency Pro': [] };
const base = { everPaid: false, blockedReason: '', fit: tudoCabe, pending: null, payments: [], subscription: null, plan: '', effectivePlan: null,
  trialEndsAt: '', nextChargeAt: '', cancelAt: '', daysLeft: null, courtesy: null, phone: '•••• 5678' };

// Monta o portão por cima da Agência Demo. `passo` diz a tela: escolha, espera ou bloqueio.
const portao = (page, { codigo, cobranca, voltando = false }) => page.evaluate(async ({ codigo, cobranca, voltando }) => {
  window.__portao?.close();
  history.replaceState(null, '', location.pathname + (voltando ? '?assinatura=ok' : '') + location.hash);
  const { mountGate } = await import('/verify.js');
  const api = async path => path === '/api/billing/agency' ? cobranca : { url: '#' };
  window.__portao = mountGate(document.body, { code: codigo, error: '', api, onDone: () => {}, go: () => {} });
  await new Promise(ok => setTimeout(ok, 300));
}, { codigo, cobranca, voltando });

const emTeste = () => {
  const fim = new Date(Date.now() + 12 * DAY).toISOString();
  return { ...base, status: 'Trial', plan: 'Growth', effectivePlan: 'Growth', trialEndsAt: fim, nextChargeAt: fim, daysLeft: 12,
    subscription: { status: 'Trial', planId: '', nextChargeAt: fim, cancelAt: '' }, fit: { Starter: ['subaccounts:2'], Growth: [], 'Agency Pro': [] } };
};

export default {
  grupo: 'agencia',
  artigo: 'plano-do-graao',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/dashboard',
  passos: [
    { nome: 'escolha-o-plano', acao: page => portao(page, { codigo: 'PLAN_REQUIRED', cobranca: { ...base, status: 'PlanRequired' } }),
      destacar: '.vf-gate .pl-choices' },
    { nome: 'cadastrar-cartao', destacar: '.vf-gate [data-vf-plan-go]' },
    { nome: 'confirmando', acao: page => portao(page, { codigo: 'PLAN_REQUIRED', voltando: true,
      cobranca: { ...base, status: 'PlanRequired', plan: 'Growth', pending: { plan: 'Growth', url: '#', trial: true }, subscription: { status: 'Pending' } } }),
      destacar: '.vf-gate .vf-card' },
    { nome: 'plano-e-cobranca', acao: async page => {
      await page.evaluate(() => { window.__portao?.close(); history.replaceState(null, '', location.pathname + location.hash); });
      const cobranca = emTeste();
      await page.route('**/api/billing/agency', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(cobranca) }));
      await page.evaluate(() => { location.hash = '#agency/settings/billing'; });
      await page.locator('main .pl-status').waitFor();
    }, destacar: 'main .pl-page' },
    { nome: 'mudar-de-plano', acao: async page => {
      await page.locator('main [data-ag="plan-choose"]').click();
      await page.locator('main form[data-ag-form="plan-change"]').waitFor();
      await page.locator('main form[data-ag-form="plan-change"] input[value="Agency Pro"]').check({ force: true });
      await page.locator('main form[data-ag-form="plan-change"]').scrollIntoViewIfNeeded();
    }, destacar: 'main form[data-ag-form="plan-change"]' },
    { nome: 'cancelar', acao: async page => {
      await page.locator('main [data-ag="plan-choose-close"]').click();
      await page.locator('main [data-ag="plan-cancel"]').click();
      await page.locator('dialog[open]').waitFor();
    }, destacar: 'dialog[open]' },
    { nome: 'agencia-bloqueada', acao: async page => {
      await page.keyboard.press('Escape');
      await page.evaluate(() => { location.hash = '#agency/dashboard'; });
      await portao(page, { codigo: 'AGENCY_BLOCKED', cobranca: { ...base, status: 'Blocked', blockedReason: 'payment_failed', everPaid: true, plan: 'Growth' } });
    }, destacar: '.vf-gate .vf-card' },
    // Limites do plano: a Agência Demo passa a responder como uma agência no Starter, com os limites ligados.
    { nome: 'limite-de-subcontas', acao: async page => {
      await page.evaluate(() => window.__portao?.close());
      await page.route('**/api/agency', async route => {
        const resposta = await route.fetch();
        const dados = await resposta.json();
        dados.features = { ...dados.features, planLimits: true };
        dados.billing = { ...dados.billing, status: 'Active', plan: 'Starter', effectivePlan: 'Starter' };
        await route.fulfill({ response: resposta, json: dados });
      });
      await page.evaluate(() => { location.hash = '#agency/accounts'; });
      await page.reload();
      await page.locator('main .page-head .ag-plan-lock').waitFor();
    }, destacar: 'main .page-head .ag-plan-lock' },
    { nome: 'app-desktop-no-growth', acao: async page => {
      await page.evaluate(() => { location.hash = '#agency/desktop-app'; });
      await page.locator('main .ag-plan-card').waitFor();
    }, destacar: 'main .ag-plan-card' },
    { nome: 'modo-saas-no-agency-pro', acao: async page => {
      await page.evaluate(() => { location.hash = '#agency/saas'; });
      await page.locator('main .ag-hero .ag-plan-lock').waitFor();
    }, destacar: 'main .ag-hero .ag-plan-lock' },
    // Descer para o Starter com o app desktop ainda publicado: a página fica aberta para despublicar.
    { nome: 'despublicar-app', acao: async page => {
      const icone = `data:image/png;base64,${readFileSync(ICONE).toString('base64')}`;
      await page.unroute('**/api/agency');
      await page.route('**/api/agency', async route => {
        const resposta = await route.fetch();
        const dados = await resposta.json();
        dados.features = { ...dados.features, planLimits: true };
        dados.billing = { ...dados.billing, status: 'Active', plan: 'Starter', effectivePlan: 'Starter' };
        dados.agency.desktopApp = { ...dados.agency.desktopApp, appName: 'Agência Demo', icon: icone, status: 'published', version: 3, publishedAt: '2026-12-01T13:00:00.000Z' };
        await route.fulfill({ response: resposta, json: dados });
      });
      await page.evaluate(() => { location.hash = '#agency/desktop-app'; });
      await page.reload();
      await page.locator('main [data-ag="desktop-unpublish"]').waitFor();
      // O endereço local muda de porta a cada captura: o print mostra um endereço de exemplo.
      await page.locator('main .dk-status input[readonly]').evaluate(campo => { campo.value = 'https://app.exemplo.test/desktop/agencia/'; });
      await page.locator('main .dk-status').scrollIntoViewIfNeeded();
    }, destacar: 'main [data-ag="desktop-unpublish"]' },
    // Agência em teste, faltando 8 dias: o contador no topo, ao lado do sino.
    { nome: 'contador-de-teste', acao: async page => {
      await page.unroute('**/api/agency');
      await page.route('**/api/agency', async route => {
        const resposta = await route.fetch();
        const dados = await resposta.json();
        dados.billing = { ...dados.billing, status: 'Trial', plan: 'Growth', daysLeft: 8, trialEndsAt: '2026-12-18T13:36:00.000Z' };
        await route.fulfill({ response: resposta, json: dados });
      });
      await page.evaluate(() => { location.hash = '#agency/dashboard'; });
      await page.reload();
      await page.locator('.topbar .top-trial').waitFor();
      await page.locator('.topbar .top-trial').hover();
      await page.waitForTimeout(600);
    }, destacar: '.topbar .top-trial' }
  ]
};
