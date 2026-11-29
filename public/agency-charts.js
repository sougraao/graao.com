// Gráficos do painel da agência em curva suave: crescimento de subcontas, custo de IA por dia e o KPI de destaque.
// Módulo puro (sem DOM) para o markup ser testado no Node; agency.js só monta o resultado na página.
import { areaChart, sparkline } from './fluid-chart.js';

const h = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const monthLabel = month => `${month.slice(5)}/${month.slice(2, 4)}`;

/** @param {{month:string,total:number}[]} growth */
export function growthChart(growth) {
  const labels = growth.map(g => monthLabel(g.month));
  const chart = areaChart({
    values: growth.map(g => g.total),
    labels,
    titles: growth.map((g, i) => `${labels[i]}: ${g.total} ${g.total === 1 ? 'subconta' : 'subcontas'}`),
    label: 'Crescimento de subcontas'
  });
  return chart ? `<div class="fc-chart" data-fc-key="ag-growth">${chart}</div>` : '<p class="dim fc-empty">Nenhuma subconta ainda</p>';
}

/**
 * @param {[string,{cost:number,calls:number}][]} days
 * @param {{money:(v:number)=>string, tr:(s:string)=>string}} fmt
 */
export function aiCostChart(days, { money, tr }) {
  const chart = areaChart({
    values: days.map(([, x]) => x.cost),
    labels: days.map(([date]) => `${date.slice(8, 10)}/${date.slice(5, 7)}`),
    titles: days.map(([date, x]) => `${date.split('-').reverse().join('/')}: ${money(x.cost)} · ${x.calls} ${tr('chamadas')}`),
    label: tr('Custo por dia')
  });
  return chart ? `<div class="fc-chart" data-fc-key="ag-ai-cost">${chart}</div>` : `<p class="dim fc-empty">${h(tr('Nenhum uso de IA no período'))}</p>`;
}

/**
 * KPI de destaque: o mesmo cartão de métrica, com brilho da marca e o sparkline da série.
 * `value` já vem pronto em HTML (como nos outros KPIs); `label` e `note` são escapados.
 * @param {{label:string, value:string, note?:string, series:number[]}} o
 */
export function heroMetric({ label, value, note = '', series }) {
  return `<div class="surface metric metric-hero"><span>${h(label)}</span><b>${value}</b>${note ? `<small class="dim">${h(note)}</small>` : ''}${sparkline({ values: series, label: `${label} por mês` })}</div>`;
}
