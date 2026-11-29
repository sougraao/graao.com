// Painel da subconta: o gráfico de tendência é uma curva de área, com o total do período e um título por ponto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { trendChart } from '../ui/dashboard.js';
import { metricByKind } from '../ui/dashboard-metrics.js';

const contacts = metricByKind['m-contacts-trend'];

test('a tendência vira curva com o total do período e um título em cada ponto', () => {
  const html = trendChart(contacts, { unit: 'day', buckets: [{ name: '01/11', value: 2 }, { name: '02/11', value: 0 }, { name: '03/11', value: 5 }] });
  assert.match(html, /class="fc-chart" data-fc-key="dash:m-contacts-trend"/);
  assert.match(html, /<b>7<\/b><small>no período · por dia<\/small>/);
  assert.equal(html.match(/<title>/g)?.length, 3);
  assert.match(html, /<title>03\/11: 5<\/title>/);
  assert.doesNotMatch(html, /<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" rx="2"/, 'as barras saíram');
});

test('sem nenhum dado no período, a tendência mostra a mensagem de vazio', () => {
  const html = trendChart(contacts, { unit: 'week', buckets: [{ name: 'a', value: 0 }, { name: 'b', value: 0 }] });
  assert.match(html, /Nenhum dado no período/);
  assert.doesNotMatch(html, /fc-chart/);
});
