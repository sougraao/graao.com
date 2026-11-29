import test from 'node:test';
import assert from 'node:assert/strict';
import { areaChart, smoothPath, sparkline } from '../ui/fluid-chart.js';

const numbers = d => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);

test('a curva suave não passa acima nem abaixo dos valores num platô (spline monótona)', () => {
  const d = smoothPath([{ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 20, y: 0 }]);
  const ys = numbers(d).filter((_, i) => i % 2 === 1);
  assert.ok(ys.length > 2);
  for (const y of ys) assert.ok(y >= 0 && y <= 10, `y=${y} saiu da faixa 0–10 em ${d}`);
});

test('a curva com um ponto só vira um M sem NaN', () => {
  const d = smoothPath([{ x: 5, y: 7 }]);
  assert.match(d, /^M ?5[ ,]7/);
  assert.doesNotMatch(d, /NaN/);
});

test('areaChart desenha área, linha, um ponto por valor, o ponto atual e três rótulos', () => {
  const labels = ['06/26', '07/26', '08/26', '09/26', '10/26', '11/26'];
  const svg = areaChart({ values: [1, 1, 1, 1, 1, 5], labels, titles: labels.map((l, i) => `${l}: ${i}`), label: 'Crescimento' });
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="Crescimento"/);
  assert.equal(svg.match(/<title>/g)?.length, 6);
  assert.equal(svg.match(/class="fc-now"/g)?.length, 1);
  assert.match(svg, /class="fc-area"/);
  assert.match(svg, /class="fc-line"[^>]*pathLength="1"/);
  assert.match(svg, />06\/26</);
  assert.match(svg, />08\/26</);
  assert.match(svg, />11\/26</);
  assert.doesNotMatch(svg, /NaN/);
});

test('areaChart com um valor só não quebra', () => {
  const svg = areaChart({ values: [3], labels: ['11/26'], titles: ['11/26: 3'], label: 'Um mês' });
  assert.doesNotMatch(svg, /NaN|undefined/);
  assert.equal(svg.match(/class="fc-now"/g)?.length, 1);
});

test('areaChart sem nenhum valor acima de zero devolve vazio para quem chama mostrar a mensagem', () => {
  assert.equal(areaChart({ values: [0, 0, 0], labels: ['a', 'b', 'c'], titles: ['a', 'b', 'c'], label: 'x' }), '');
});

test('areaChart escapa o texto do rótulo e dos títulos', () => {
  const svg = areaChart({ values: [1, 2], labels: ['<a>', 'b'], titles: ['<b>1', '2'], label: 'A & <B>' });
  assert.doesNotMatch(svg, /<a>|<b>1|<B>/);
  assert.match(svg, /A &amp; &lt;B&gt;/);
});

test('cada gráfico tem um id de degradê próprio, para dois na mesma página não se misturarem', () => {
  const a = areaChart({ values: [1, 2], labels: ['a', 'b'], titles: ['a', 'b'], label: 'a' });
  const b = areaChart({ values: [1, 2], labels: ['a', 'b'], titles: ['a', 'b'], label: 'b' });
  assert.notEqual(a.match(/id="([^"]+)"/)[1], b.match(/id="([^"]+)"/)[1]);
});

test('sparkline é só área e linha, sem rótulos nem pontos', () => {
  const svg = sparkline({ values: [1, 2, 4, 3, 5], label: 'Subcontas por mês' });
  assert.match(svg, /class="fc-spark"/);
  assert.match(svg, /class="fc-line"/);
  assert.doesNotMatch(svg, /<text|fc-dot|fc-axis/);
  assert.match(svg, /aria-label="Subcontas por mês"/);
});

test('sparkline estica na largura do cartão no celular sem deformar a linha', () => {
  const svg = sparkline({ values: [1, 2, 4], label: 'x' });
  assert.match(svg, /<svg class="fc-spark"[^>]*preserveAspectRatio="none"/);
  assert.match(svg, /class="fc-line"[^>]*vector-effect="non-scaling-stroke"/);
});

test('na impressão (relatório em PDF) a curva aparece pronta, mesmo a que nunca entrou na tela', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../ui/graao.css', import.meta.url), 'utf8');
  const print = [...css.matchAll(/@media print\{([^@]*?\})\}/g)].map(m => m[1]).find(b => b.includes('.fc-wait'));
  assert.ok(print, 'falta um @media print para as curvas');
  assert.match(print, /\.fc-wait \.fc-line[^{]*\{[^}]*stroke-dashoffset:0/);
  assert.match(print, /\.fc-wait \.fc-area[^{]*\{[^}]*opacity:1/);
  assert.match(print, /animation:none/);
});
