// Painel da agência: crescimento e custo de IA em curva, e o KPI de destaque com sparkline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiCostChart, growthChart, heroMetric } from '../ui/agency-charts.js';

const growth = [['2026-06', 1], ['2026-07', 1], ['2026-08', 1], ['2026-09', 1], ['2026-10', 1], ['2026-11', 5]].map(([month, total]) => ({ month, total }));

test('o crescimento de subcontas vira curva com mês/ano no eixo e o total em cada ponto', () => {
  const html = growthChart(growth);
  assert.match(html, /class="fc-chart" data-fc-key="ag-growth"/);
  assert.match(html, />06\/26</);
  assert.match(html, />11\/26</);
  assert.match(html, /<title>11\/26: 5 subcontas<\/title>/);
  assert.doesNotMatch(html, /ag-colbar/);
});

test('sem nenhuma subconta, o crescimento mostra um aviso em vez de uma curva no chão', () => {
  const html = growthChart(growth.map(g => ({ ...g, total: 0 })));
  assert.doesNotMatch(html, /fc-svg/);
  assert.match(html, /Nenhuma subconta ainda/);
});

test('o custo por dia vira curva com o valor e as chamadas no título de cada dia', () => {
  const days = [['2026-11-27', { cost: 0.5, calls: 3 }], ['2026-11-28', { cost: 0, calls: 0 }], ['2026-11-29', { cost: 1.25, calls: 9 }]];
  const html = aiCostChart(days, { money: v => `US$ ${v.toFixed(2)}`, tr: s => s });
  assert.match(html, /data-fc-key="ag-ai-cost"/);
  assert.match(html, /<title>29\/11\/2026: US\$ 1\.25 · 9 chamadas<\/title>/);
  assert.match(html, />27\/11</);
});

test('o KPI de destaque leva a classe de destaque e o sparkline da série', () => {
  const html = heroMetric({ label: 'Subcontas ativas', value: '5 <small>/ 5</small>', note: '0 pausada(s)', series: growth.map(g => g.total) });
  assert.match(html, /class="surface metric metric-hero"/);
  assert.match(html, /class="fc-spark"/);
  assert.match(html, /<b>5 <small>\/ 5<\/small><\/b>/);
  assert.match(html, /<small class="dim">0 pausada\(s\)<\/small>/);
});

test('o painel da agência usa os gráficos novos no lugar das barras', () => {
  const agency = readFileSync(new URL('../ui/agency.js', import.meta.url), 'utf8');
  assert.match(agency, /growthChart\(growth\)/);
  assert.match(agency, /aiCostChart\(days/);
  assert.match(agency, /heroMetric\(\{ label: tr\('Subcontas ativas'\)/);
  assert.doesNotMatch(agency, /querySelectorAll\('\[data-h\]'\)/, 'as barras saíram; o laço também esticava os botões de tamanho da Prancheta');
});
