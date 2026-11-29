// Gráficos em curva suave do graao: área com degradê, linha que se desenha ao entrar e o ponto do período atual.
// Gera só o markup (SVG + rótulos em HTML); a animação fica em graao.js e o estilo em graao.css (.fc-*).
// A cor vem de currentColor, que o CSS liga a --g-brand, para cada agência ver a própria marca.

const h = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const r = n => Math.round(n * 10) / 10;
let seq = 0;

/**
 * Comando `d` de uma spline monótona (Fritsch–Carlson) em cúbicas de Bézier:
 * a curva passa por todos os pontos e nunca sobe acima nem desce abaixo dos vizinhos.
 * @param {{x:number,y:number}[]} points
 * @returns {string}
 */
export function smoothPath(points) {
  const n = points.length;
  if (!n) return '';
  if (n === 1) return `M${r(points[0].x)},${r(points[0].y)}`;
  const dx = [], slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    slope[i] = dx[i] ? (points[i + 1].y - points[i].y) / dx[i] : 0;
  }
  const m = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    if (!slope[i]) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / slope[i], b = m[i + 1] / slope[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * slope[i]; m[i + 1] = t * b * slope[i]; }
  }
  let d = `M${r(points[0].x)},${r(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p = points[i], q = points[i + 1], t = dx[i] / 3;
    d += ` C${r(p.x + t)},${r(p.y + m[i] * t)} ${r(q.x - t)},${r(q.y - m[i + 1] * t)} ${r(q.x)},${r(q.y)}`;
  }
  return d;
}

function layout(values, width, height, inset) {
  const max = Math.max(0, ...values);
  const span = width - inset * 2;
  const pts = values.map((v, i) => ({
    x: values.length === 1 ? width / 2 : inset + (i * span) / (values.length - 1),
    y: height - 2 - (Math.max(0, v) / max) * (height - 2) * 0.88
  }));
  return { max, pts };
}

function shapes(pts, height, id, lineAttrs = '') {
  const line = smoothPath(pts);
  const first = pts[0], lastPt = pts[pts.length - 1];
  const area = pts.length === 1 ? '' : `${line} L${r(lastPt.x)},${height} L${r(first.x)},${height} Z`;
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>`
    + (area ? `<path class="fc-area" d="${area}" fill="url(#${id})"/>` : '')
    + `<path class="fc-line" d="${line}" pathLength="1"${lineAttrs}/>`;
}

/**
 * Gráfico de área com curva suave, um ponto por valor (com título para leitura) e o ponto atual pulsando.
 * Devolve '' quando nenhum valor passa de zero, para quem chama mostrar a mensagem de vazio.
 * @param {{values:number[], labels:string[], titles:string[], label:string, width?:number, height?:number}} o
 * @returns {string}
 */
export function areaChart({ values, labels, titles, label, width = 600, height = 180 }) {
  const { max, pts } = layout(values, width, height, 8);
  if (!(max > 0)) return '';
  const id = `fc-grad-${++seq}`;
  const step = pts.length > 1 ? pts[1].x - pts[0].x : width;
  const points = pts.map((p, i) => `<g class="fc-pt"><rect class="fc-hit" x="${r(p.x - step / 2)}" y="0" width="${r(step)}" height="${height}"/><circle class="fc-dot" cx="${r(p.x)}" cy="${r(p.y)}" r="4"/><title>${h(titles[i])}</title></g>`).join('');
  const now = pts[pts.length - 1];
  const ticks = [...new Set([0, Math.floor((labels.length - 1) / 2), labels.length - 1])].filter(i => i >= 0);
  return `<svg class="fc-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${h(label)}">${shapes(pts, height, id)}`
    + `<circle class="fc-halo" cx="${r(now.x)}" cy="${r(now.y)}" r="5"/><circle class="fc-now" cx="${r(now.x)}" cy="${r(now.y)}" r="5"/>${points}</svg>`
    + `<div class="fc-axis" aria-hidden="true">${ticks.map(i => `<span>${h(labels[i])}</span>`).join('')}</div>`;
}

/**
 * Sparkline de KPI: só área e linha, 120×36, sem rótulos nem pontos. Estica na largura do cartão sem engrossar a linha.
 * @param {{values:number[], label:string}} o
 * @returns {string}
 */
export function sparkline({ values, label }) {
  const width = 120, height = 36;
  const { max, pts } = layout(values, width, height, 2);
  if (!(max > 0)) return '';
  return `<svg class="fc-spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${h(label)}">${shapes(pts, height, `fc-grad-${++seq}`, ' vector-effect="non-scaling-stroke"')}</svg>`;
}
