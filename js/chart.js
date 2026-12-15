// Small single-series SVG line chart. Tap a point to read it out below the chart.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function niceTicks(min, max, n = 3) {
  if (min === max) { const d = Math.abs(min) * 0.1 || 1; min -= d; max += d; }
  const raw = (max - min) / n; const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const t = []; for (let v = lo; v <= hi + step / 2; v += step) t.push(+v.toFixed(6));
  return t;
}

/** points: [{x: label, y: number, caption: string}]; fmt formats y values. */
export function lineChart(id, points, fmt = (v) => v) {
  if (!points.length) return '<p class="muted">No data yet.</p>';
  const W = 340, H = 176, L = 44, R = 16, T = 14, B = 36;
  const ys = points.map((p) => p.y);
  const ticks = niceTicks(Math.min(...ys), Math.max(...ys));
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const sx = (i) => (points.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (points.length - 1));
  const sy = (v) => T + (H - T - B) * (1 - (v - y0) / (y1 - y0 || 1));
  const grid = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${sy(t)}" y2="${sy(t)}" class="grid"/><text x="${L - 6}" y="${sy(t) + 4}" class="axis" text-anchor="end">${esc(fmt(t))}</text>`).join('');
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const every = Math.ceil(points.length / 5);
  const xl = points.map((p, i) => ((i % every && i !== points.length - 1) ? '' : `<text x="${sx(i)}" y="${H - 8}" class="axis" text-anchor="middle">${esc(p.x)}</text>`)).join('');
  const dots = points.map((p, i) => `<g class="pt" data-act="chartpt" data-chart="${id}" data-cap="${esc(p.caption)}">
      <circle cx="${sx(i)}" cy="${sy(p.y)}" r="16" class="hit"/><circle cx="${sx(i)}" cy="${sy(p.y)}" r="5" class="dot"/></g>`).join('');
  const last = points[points.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Line chart">${grid}${xl}
    <path d="${path}" class="line"/>${dots}</svg>
    <div class="chartcap" id="cap-${id}">Latest: ${esc(last.caption)}</div>`;
}
