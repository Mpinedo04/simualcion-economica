import { SYSTEMS } from '../systems/catalog.js';
import { scoreMetrics } from '../core/simulator.js';

export const CHART_METRICS = {
  wellbeing: { label: 'Nivel de vida (bienestar 0–100)', unit: '0–100', min: 0, max: 100 },
  realGdp: { label: 'Riqueza producida por persona (PIB real)', unit: 'créditos/año', fixed: false },
  unemployment: { label: 'Desempleo (% población activa)', unit: '%', min: 0 },
  rentBurden: { label: 'Coste de alquiler sobre el salario (%)', unit: '%', min: 0 },
  giniIncome: { label: 'Desigualdad de ingresos (Gini 0–1)', unit: '0–1', min: 0, max: 1 },
  socialCohesion: { label: 'Cohesión y paz social (0–100)', unit: '0–100', min: 0, max: 100 },
  automationRate: { label: 'Automatización adoptada (%)', unit: '%', min: 0, max: 100 },
  inflation: { label: 'Subida de precios (inflación %)', unit: '%', fixed: false },
  debtRatio: { label: 'Deuda pública (% del PIB)', unit: '%', min: 0 },
  resources: { label: 'Recursos naturales restantes (%)', unit: '% inicial', min: 0, max: 110 },
  emissions: { label: 'Emisiones contaminantes por persona', unit: 'índice', min: 0 },
  legitimacy: { label: 'Confianza en el sistema (0–100)', unit: '0–100', min: 0, max: 100 },
  population: { label: 'Población total viva', unit: 'hogares', fixed: false },
  medianAge: { label: 'Edad mediana de la sociedad', unit: 'años', fixed: false },
  companiesActive: { label: 'Empresas activas', unit: 'empresas', min: 0 },
  baseRate: { label: 'Tipos de interés (%)', unit: '%', min: 0 },
  bankNplRatio: { label: 'Morosidad bancaria (%)', unit: '%', min: 0 },
  tradeBalanceRatio: { label: 'Balanza comercial (% PIB)', unit: '%', fixed: false },
  fxRate: { label: 'Tipo de cambio de la divisa', unit: 'índice', fixed: false },
  score: { label: 'Puntuación según tus prioridades', unit: '0–100', min: 0, max: 100 }
};

export function weightedScore(row, priorities) {
  return scoreMetrics(row, priorities || {}).score;
}

function yValue(row, metric, priorities) {
  return metric === 'score' ? weightedScore(row, priorities || {}) : Number(row[metric]) || 0;
}

export function drawLineChart(canvas, seriesList, metric, priorities = {}) {
  if (!canvas || !seriesList || !seriesList.length) return;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 20 || bounds.height < 30) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);

  const width = bounds.width;
  const height = bounds.height;
  const margin = { left: 52, right: 18, top: 14, bottom: 30 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const def = CHART_METRICS[metric] || CHART_METRICS.wellbeing;
  const valid = seriesList.filter(s => s.history && s.history.length);
  if (!valid.length) return;

  const values = valid.flatMap(s => s.history.map(row => yValue(row, metric, priorities))).filter(Number.isFinite);
  if (!values.length) return;

  let low = def.min !== undefined ? Math.min(def.min, ...values) : Math.min(...values);
  let high = def.max !== undefined ? Math.max(def.max, ...values) : Math.max(...values);
  if (low === high) { low -= 1; high += 1; }
  if (def.min === undefined) {
    const spread = Math.max(0.5, (high - low) * 0.14);
    low -= spread;
    high += spread;
  } else if (def.max === undefined) {
    high += Math.max(1, (high - low) * 0.14);
  }

  const maxLen = Math.max(...valid.map(s => s.history.length));
  const y = v => margin.top + plotH - ((v - low) / (high - low)) * plotH;
  const x = idx => margin.left + (maxLen <= 1 ? plotW / 2 : (idx / (maxLen - 1)) * plotW);

  ctx.clearRect(0, 0, width, height);
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';

  for (let tick = 0; tick <= 4; tick += 1) {
    const val = low + (high - low) * (tick / 4);
    const pos = y(val);
    ctx.beginPath();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.moveTo(margin.left, pos);
    ctx.lineTo(width - margin.right, pos);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#7e8ea8';
    const label = Math.abs(val) >= 1000
      ? (val / 1000).toFixed(1) + 'k'
      : val.toFixed(metric.includes('gini') || metric === 'fxRate' ? 2 : 0);
    ctx.fillText(label, 6, pos);
  }

  const refHist = valid[0].history;
  const xTicks = Math.min(6, maxLen);
  ctx.textAlign = 'center';
  for (let t = 0; t < xTicks; t += 1) {
    const idx = Math.round(t * (maxLen - 1) / Math.max(1, xTicks - 1));
    const row = refHist[idx];
    const lbl = row ? (row.label || ('T' + (idx + 1))) : String(idx + 1);
    ctx.fillStyle = '#7e8ea8';
    ctx.fillText(lbl, x(idx), height - 10);
  }
  ctx.textAlign = 'left';

  for (const series of valid) {
    const meta = SYSTEMS.find(s => s.id === series.systemId);
    if (!meta) continue;
    ctx.beginPath();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = meta.color;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    series.history.forEach((row, idx) => {
      const px = x(idx);
      const py = y(yValue(row, metric, priorities));
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    const last = series.history[series.history.length - 1];
    ctx.beginPath();
    ctx.fillStyle = meta.color;
    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 8;
    ctx.arc(x(series.history.length - 1), y(yValue(last, metric, priorities)), 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

export function drawSparkline(canvas, history, metric, color) {
  if (!canvas || !history || history.length < 2) return;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 20 || bounds.height < 14) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);

  const w = bounds.width;
  const h = bounds.height;
  const slice = history.slice(-60);
  const vals = slice.map(r => Number(r[metric]) || 0);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }

  ctx.clearRect(0, 0, w, h);
  ctx.beginPath();
  vals.forEach((v, i) => {
    const px = (i / (vals.length - 1)) * (w - 6) + 3;
    const py = h - 5 - ((v - lo) / (hi - lo)) * (h - 10);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = color || '#34d399';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.lineTo(w - 3, h);
  ctx.lineTo(3, h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, (color || '#34d399') + '42');
  grad.addColorStop(1, (color || '#34d399') + '00');
  ctx.fillStyle = grad;
  ctx.fill();
}

export function drawAgePyramid(canvas, buckets, accentColor = '#34d399') {
  if (!canvas || !buckets || !buckets.length) return;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 40 || bounds.height < 40) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);

  const w = bounds.width;
  const h = bounds.height;
  const labels = ['0–9', '10–19', '20–29', '30–39', '40–49', '50–59', '60–69', '70–79', '80+'];
  const maxVal = Math.max(1, ...buckets);
  const rowH = (h - 14) / buckets.length;

  ctx.clearRect(0, 0, w, h);
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < buckets.length; i += 1) {
    const bIdx = buckets.length - 1 - i;
    const y = 7 + i * rowH;
    const val = buckets[bIdx];
    const barW = (val / maxVal) * (w - 94);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(labels[bIdx], 4, y + rowH * 0.5);

    ctx.fillStyle = bIdx >= 6 ? '#fb7185' : bIdx <= 1 ? '#38bdf8' : accentColor;
    ctx.beginPath();
    ctx.roundRect(50, y + 3, Math.max(4, barW), Math.max(6, rowH - 6), 4);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(String(val), 58 + barW, y + rowH * 0.5);
  }
}

export function renderLegend(systems) {
  return (systems || []).map(system => {
    const meta = SYSTEMS.find(item => item.id === system.systemId);
    if (!meta) return '';
    return '<span class="legend-item"><i class="legend-dot" style="background:' + meta.color + '"></i>' + meta.name + '</span>';
  }).join('');
}
