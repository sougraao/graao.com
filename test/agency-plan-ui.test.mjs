// Telas do plano da agência (ui/agency-plan.js e o portão de ui/verify.js): render puro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billingPage, choosePlanView, fitText, pickPlan, planBanner, planChoices, planLock, planLockCard, planWaitView, trialCounter } from '../ui/agency-plan.js';
import { topbar } from '../ui/topbar.js';
import { desktopPage } from '../ui/agency-desktop.js';
import { planNeeds } from '../ui/agency-data.js';
import { gateView } from '../ui/verify.js';

const NOW = new Date('2026-12-01T15:00:00Z');
const fitAll = { Starter: [], Growth: [], 'Agency Pro': [] };
const view = extra => ({ status: 'PlanRequired', everPaid: false, blockedReason: '', fit: fitAll, pending: null, payments: [], subscription: null,
  plan: '', effectivePlan: null, trialEndsAt: '', nextChargeAt: '', cancelAt: '', daysLeft: null, courtesy: null, ...extra });

test('PLAN_REQUIRED: os três preços, o Growth marcado, a primeira cobrança em 15 dias e o Cadastrar cartão', () => {
  const html = choosePlanView(view(), {}, NOW);
  for (const price of ['R$ 97', 'R$ 297', 'R$ 497']) assert.match(html, new RegExp(price.replace('$', '\\$')));
  assert.match(html, /value="Growth" checked/);
  assert.match(html, /15 dias grátis\. Hoje você paga R\$ 0\./);
  assert.match(html, /Primeira cobrança de <b>R\$ 297<\/b> em <b>16\/12<\/b>/);
  assert.match(html, /data-vf-plan-go[^>]*>Cadastrar cartão</);
  assert.match(html, /até 15 subcontas/);
  assert.match(html, /modo SaaS/, 'o Agency Pro mostra o modo SaaS');
  assert.match(choosePlanView(view(), { plan: 'Starter' }, NOW), /Primeira cobrança de <b>R\$ 97<\/b>/, 'a frase muda com o plano marcado');
});

test('Bloqueada: título, motivo e "Pagar R$ 297 agora", sem teste', () => {
  const html = choosePlanView(view({ status: 'Blocked', blockedReason: 'trial_ended', everPaid: false }), {}, NOW);
  assert.match(html, /Sua agência está bloqueada/);
  assert.match(html, /O teste grátis acabou\./);
  assert.match(html, /Pagar R\$ 297 agora/);
  assert.doesNotMatch(html, /Cadastrar cartão|15 dias grátis/);
  assert.match(html, /O pagamento é feito no cartão, pelo Asaas/);
});

test('Plano que não cabe fica desabilitado, com a frase; a escolha cai no próximo que cabe', () => {
  const fit = { Starter: ['subaccounts:2', 'saas'], Growth: ['saas'], 'Agency Pro': [] };
  const html = planChoices({ fit }, 'Agency Pro');
  assert.match(html, /value="Starter"\s+disabled/);
  assert.match(html, /Não cabe: a agência tem 2 subcontas ativas a mais e o modo SaaS ligado\./);
  assert.equal(fitText(['subaccounts:1']), 'Não cabe: a agência tem 1 subconta ativa a mais. Pause ou desligue antes de escolher este plano.');
  assert.equal(pickPlan({ fit }, 'starter'), 'Agency Pro');
  assert.equal(pickPlan({ fit: fitAll }, 'unlimited'), 'Growth', 'o unlimited antigo do site vale como Growth');
  assert.equal(pickPlan({ fit: fitAll }, 'agency-pro'), 'Agency Pro');
  assert.equal(pickPlan({ fit: fitAll, pending: { plan: 'Starter' } }), 'Starter', 'sem pedido, vale o link pendente');
});

test('O portão usa a escolha do plano em PLAN_REQUIRED e cai no aviso quando não há cobrança para mostrar', () => {
  const plan = { step: 'choose', view: view(), plan: 'Growth' };
  assert.match(gateView({ code: 'PLAN_REQUIRED', error: 'x' }, { step: 'form' }, null, plan), /Escolha seu plano[\s\S]*Sair/);
  assert.match(gateView({ code: 'AGENCY_BLOCKED', error: 'A agência está bloqueada. Fale com o responsável.' }, { step: 'form' }, null, null), /Fale com o responsável/);
  assert.match(gateView({ code: 'PLAN_REQUIRED', error: 'x' }, { step: 'form' }, null, { step: 'loading' }), /Carregando os planos/);
  assert.match(gateView({ code: 'PHONE_REQUIRED' }, { step: 'form' }, null), /Depois da confirmação você escolhe o plano e ganha 15 dias grátis\./);
});

test('Espera: confirmando e, depois de 2 min, a frase do desenho com o Cadastrar de novo', () => {
  assert.match(planWaitView(view()), /Confirmando seu cartão…/);
  assert.doesNotMatch(planWaitView(view()), /Cadastrar de novo/);
  const late = planWaitView(view(), { late: true });
  assert.match(late, /Ainda não recebemos a confirmação do Asaas\. Se você cadastrou o cartão, ela chega em alguns minutos e esta tela abre sozinha\./);
  assert.match(late, /data-vf-plan-again[^>]*>Cadastrar de novo/);
  assert.match(planWaitView(view({ status: 'Blocked' })), /Confirmando seu pagamento…/);
});

test('Plano e cobrança: teste com cartão, atraso, cancelamento agendado e cortesia', () => {
  const trial = billingPage(view({ status: 'Trial', plan: 'Growth', effectivePlan: 'Growth', trialEndsAt: '2026-12-16T15:00:00Z', daysLeft: 15,
    subscription: { status: 'Trial' }, payments: [{ at: '2026-11-02T15:00:00Z', amount: 297, refunded: false, receiptUrl: 'https://asaas.test/r/1' }] }));
  assert.match(trial, /Em teste/);
  assert.match(trial, /No dia <b>16\/12<\/b> cobramos R\$ 297 no cartão/);
  assert.match(trial, /data-ag="plan-choose"/);
  assert.match(trial, /data-ag="plan-cancel"/);
  assert.match(trial, /href="https:\/\/asaas\.test\/r\/1"[^>]*>Ver recibo/);

  const late = billingPage(view({ status: 'PastDue', plan: 'Starter', subscription: { status: 'Active' }, nextChargeAt: '2026-12-05T15:00:00Z', payUrl: 'https://www.asaas.com/i/pay_2', blockAt: '2026-12-29T15:00:00Z' }));
  assert.match(late, /Pagamento atrasado/);
  assert.match(late, /O último pagamento não entrou\. <a href="https:\/\/www\.asaas\.com\/i\/pay_2"[^>]*>Pague a fatura com outro cartão ou por Pix<\/a> até <b>29\/12<\/b>/);
  assert.match(billingPage(view({ status: 'PastDue', plan: 'Starter', subscription: { status: 'Active' } })), /Pague a fatura que o Asaas mandou por e-mail; depois disso/);

  const ending = billingPage(view({ status: 'Active', plan: 'Agency Pro', subscription: { status: 'Active' }, cancelAt: '2026-12-20T13:00:00Z' }));
  assert.match(ending, /A assinatura termina em <b>20\/12<\/b>/);
  assert.match(ending, /data-ag="plan-keep"[^>]*>Manter assinatura/);
  assert.doesNotMatch(ending, /plan-cancel|plan-choose/);

  const courtesy = billingPage(view({ status: 'Courtesy', plan: 'Agency Pro', courtesy: { plan: 'Agency Pro', reason: 'parceiro' } }));
  assert.match(courtesy, /Cortesia do graao/);
  assert.match(courtesy, /Motivo: parceiro\./);
  assert.doesNotMatch(courtesy, /data-ag="plan-/);
});

test('Plano e cobrança: Mudar de plano marca o atual e desabilita o que não cabe; teste antigo pede o cartão', () => {
  const fit = { Starter: ['subaccounts:2'], Growth: [], 'Agency Pro': [] };
  const html = billingPage(view({ status: 'Active', plan: 'Growth', subscription: { status: 'Active' }, fit }), { choosing: true });
  assert.match(html, /data-ag-form="plan-change"/);
  assert.match(html, /value="Growth"\s+disabled[\s\S]*plano atual/);
  assert.match(html, /value="Starter"\s+disabled[\s\S]*2 subcontas ativas a mais/);

  const legacy = billingPage(view({ status: 'Trial', plan: 'Starter', effectivePlan: 'Agency Pro', trialEndsAt: '2026-12-08T15:00:00Z', daysLeft: 7,
    pending: { plan: 'Growth', url: 'https://asaas.test/pay/1', trial: true }, subscription: { status: 'Pending' } }));
  assert.match(legacy, /data-ag-form="plan-subscribe"/);
  assert.match(legacy, /recursos do Agency Pro/);
  assert.match(legacy, /href="https:\/\/asaas\.test\/pay\/1">Continuar o cadastro/);
  assert.match(legacy, /value="Growth" checked/);
});

test('Faixas: teste com 3 dias ou menos, atraso em vermelho, cancelamento agendado; nada fora disso', () => {
  assert.match(planBanner({ status: 'Trial', daysLeft: 3, plan: 'Growth', trialEndsAt: '2026-12-04T15:00:00Z', subscription: { status: 'Trial' } }), /Seu teste acaba em 3 dias[\s\S]*No dia 04\/12 cobramos R\$ 297 no cartão/);
  assert.match(planBanner({ status: 'Trial', daysLeft: 1, plan: 'Starter', trialEndsAt: '2026-12-02T15:00:00Z', subscription: null }), /Seu teste acaba amanhã[\s\S]*Escolha o plano[\s\S]*Escolher plano/);
  assert.match(planBanner({ status: 'PastDue', plan: 'Growth' }), /ag-banner is-late[\s\S]*Pagamento do plano em aberto/);
  assert.match(planBanner({ status: 'PastDue', plan: 'Growth', payUrl: 'https://www.asaas.com/i/x' }), /href="https:\/\/www\.asaas\.com\/i\/x"[^>]*>Pagar agora/);
  assert.match(planBanner({ status: 'Active', cancelAt: '2026-12-20T13:00:00Z' }), /O graao funciona até 20\/12/);
  assert.equal(planBanner({ status: 'Trial', daysLeft: 9, plan: 'Growth', subscription: { status: 'Trial' } }), '');
  assert.equal(planBanner({ status: 'Active' }), '');
  assert.equal(planBanner({ status: 'Exempt' }), '');
});

// ---- Selos de plano nos recursos travados (Task 11) ------------------------------------------
test('planNeeds: o menor plano que libera, vazio quando já libera, Enterprise acima do Agency Pro', () => {
  assert.equal(planNeeds('Starter', 'subaccount', { subaccounts: 2 }), '');
  assert.equal(planNeeds('Starter', 'subaccount', { subaccounts: 3 }), 'Growth');
  assert.equal(planNeeds('Growth', 'subaccount', { subaccounts: 15 }), 'Agency Pro');
  assert.equal(planNeeds('Agency Pro', 'subaccount', { subaccounts: 50 }), 'Enterprise');
  assert.equal(planNeeds('Starter', 'user', { users: 10 }), 'Growth');
  assert.equal(planNeeds('Starter', 'desktop'), 'Growth');
  assert.equal(planNeeds('Growth', 'mobile'), '');
  assert.equal(planNeeds('Growth', 'saas'), 'Agency Pro');
  assert.equal(planNeeds('Agency Pro', 'saas'), '');
  assert.equal(planNeeds(null, 'saas'), '', 'a raiz não trava');
  assert.equal(planNeeds('', 'rebilling'), 'Growth', 'plano vazio vale Starter');
  assert.equal(planNeeds('Starter', ''), '');
});

test('planLock: selo com o plano e Mudar de plano; acima do Agency Pro, sob medida', () => {
  assert.equal(planLock(''), '');
  const growth = planLock('Growth');
  assert.match(growth, /class="badge[^"]*"[^>]*>Growth</);
  assert.match(growth, /href="#agency\/settings\/billing"[^>]*>Mudar de plano</);
  const custom = planLock('Enterprise');
  assert.match(custom, />Sob medida</);
  assert.match(custom, /href="https:\/\/graao\.com\/#planos"[^>]*>Fale com a gente</);
  assert.doesNotMatch(custom, /Mudar de plano/);
});

test('planLockCard: a página do recurso diz o que é, o plano que libera e o botão', () => {
  const desktop = planLockCard('desktop', 'Growth');
  assert.match(desktop, /O app desktop com a sua marca está no plano Growth/);
  assert.match(desktop, /Mudar de plano/);
  assert.match(planLockCard('mobile', 'Growth'), /O app de celular com a sua marca está no plano Growth/);
  assert.match(planLockCard('rebilling', 'Growth'), /O repasse de consumo com margem está no plano Growth/);
  assert.equal(planLockCard('desktop', ''), '');
});

test('A tela da agência troca os botões de criar e ligar pelo selo quando o plano não libera', () => {
  const agency = readFileSync(new URL('../ui/agency.js', import.meta.url), 'utf8');
  assert.equal((agency.match(/locked\('subaccount', primary\('Criar subconta', 'new-account'\)\)/g) || []).length, 2, 'painel e lista de subcontas');
  assert.match(agency, /locked\('user', primary\('Adicionar usuário'/);
  assert.match(agency, /locked\('saas', btn\('Ativar o modo SaaS'/);
  assert.ok(agency.includes("planLockCard('rebilling', needsPlan('rebilling'))"), 'revenda com margem');
  assert.ok(agency.includes('const card = planLockCard(feature, needsPlan(feature))'), 'páginas dos apps');
  for (const [feature, app] of [['desktop', 'desktopApp'], ['mobile', 'mobileApp']]) assert.ok(agency.includes(`appLocked(D().${app}, '${feature}', `), feature);
  // App ainda publicado num plano sem apps: a página fica aberta para despublicar.
  assert.ok(agency.includes("app?.status === 'published' ? '' : lockedPage(...args)"), 'app publicado não é trocado pelo selo');
  // A trava só aparece quando o servidor aplica os limites (linha de confirmação ligada).
  assert.match(agency, /A\.data\.features\?\.planLimits/);
});

test('Não cabe por app publicado manda despublicar; com outras causas, pausar, desligar ou despublicar', () => {
  assert.equal(fitText(['desktop', 'mobile']), 'Não cabe: a agência tem o app desktop publicado e o app de celular publicado. Despublique os apps antes de escolher este plano.');
  assert.equal(fitText(['mobile']), 'Não cabe: a agência tem o app de celular publicado. Despublique o app antes de escolher este plano.');
  assert.equal(fitText(['subaccounts:2', 'desktop']), 'Não cabe: a agência tem 2 subcontas ativas a mais e o app desktop publicado. Pause, desligue ou despublique antes de escolher este plano.');
});

test('App desktop: Despublicar no app no ar; fora do ar, a data e Publicar de novo; rascunho novo como antes', () => {
  const base = { appName: 'Norte', title: 'T', subtitle: 'S', icon: '/x.png' };
  const page = desktopApp => desktopPage({ company: { domain: '' }, desktopApp }, 'https://www.graao.com', 'agency-x');
  const live = page({ ...base, status: 'published', version: 2, publishedAt: '2026-12-01T12:00:00.000Z' });
  assert.match(live, /data-ag="desktop-unpublish"/);
  const off = page({ ...base, status: 'draft', version: 2, publishedAt: '2026-12-01T12:00:00.000Z', unpublishedAt: '2026-12-09T12:00:00.000Z' });
  assert.match(off, /Fora do ar<\/span> Despublicado em /);
  assert.match(off, /Publicar de novo/);
  assert.doesNotMatch(off, /desktop-unpublish/);
  const fresh = page({ ...base, status: 'draft', version: 0 });
  assert.match(fresh, /Rascunho<\/span>/);
  assert.match(fresh, /Publicar o app/);
});

test('O contador do teste fica no topo durante todo o teste e leva a Plano e cobrança', () => {
  const trial = days => ({ status: 'Trial', daysLeft: days, trialEndsAt: '2026-12-18T13:36:00.000Z' });
  const eight = trialCounter(trial(8));
  assert.match(eight, /href="#agency\/settings\/billing"/);
  assert.match(eight, /<span>Teste · 8 dias<\/span>/);
  assert.match(eight, /data-tip="Seu teste grátis vai até 18\/12"/);
  assert.doesNotMatch(eight, /is-ending/, 'longe do fim, discreto');
  assert.match(trialCounter(trial(3)), /class="top-trial is-ending"/, 'nos 3 últimos dias, em destaque');
  assert.match(trialCounter(trial(1)), /Teste · 1 dia</);
  assert.match(trialCounter(trial(0)), /Teste · acaba hoje</);
  for (const billing of [null, { status: 'Active', daysLeft: null }, { status: 'Exempt', daysLeft: null }, { status: 'Courtesy', daysLeft: 5 }, { status: 'Trial', daysLeft: null }]) {
    assert.equal(trialCounter(billing), '', String(billing?.status));
  }
  // A barra do topo mostra o que vier em `lead` antes das ferramentas; o painel da agência só manda o contador a quem vê as configurações.
  const bar = topbar({ crumbs: [{ label: 'Agência' }], lead: eight, tools: [] });
  assert.ok(bar.indexOf('top-trial') < bar.indexOf('tool-group'));
  const agency = readFileSync(new URL('../ui/agency.js', import.meta.url), 'utf8');
  assert.ok(agency.includes("lead: A.data.access?.settings ? trialCounter(A.data.billing) : ''"));
});
