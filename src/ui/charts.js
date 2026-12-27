import { SYSTEMS } from '../systems/catalog.js';
import { scoreMetrics } from '../core/simulator.js';

export const CHART_METRICS = {
  realGdp: { label: 'PIB real anualizado / persona', unit: 'créditos base', fixed: false },
  wellbeing: { label: 'Bienestar vital', unit: 'índice 0–100', min: 0, max: 100 },
  score: { label: 'Índice según tus prioridades', unit: 'índice 0–100', min: 0, max: 100 },
  unemployment: { label: 'Desempleo', unit: '% población activa', min: 0 },
  automationRate: { label: 'Automatización emergente', unit: '% tareas', min: 0, max: 100 },
  rentBurden: { label: 'Esfuerzo de vivienda (alquiler/salario)', unit: '%', min: 0 },
  giniIncome: { label: 'Gini de ingresos', unit: '0–1', min: 0, max: 1 },
  giniWealth: { label: 'Gini de patrimonio', unit: '0–1', min: 0, max: 1 },
  inflation: { label: 'Inflación anualizada', unit: '%', fixed: false },
  baseRate: { label: 'Tipo de interés base', unit: '%', min: 0 },
  bankNplRatio: { label: 'Morosidad bancaria', unit: '% activos', min: 0 },
  debtRatio: { label: 'Deuda pública / PIB anual', unit: '%', min: 0 },
  tradeBalanceRatio: { label: 'Balanza comercial / PIB', unit: '%', fixed: false },
  fxRate: { label: 'Tipo de cambio (divisa)', unit: 'índice', fixed: false },
  socialCohesion: { label: 'Cohesión social', unit: '0–100', min: 0, max: 100 },
  legitimacy: { label: 'Legitimidad institucional', unit: '0–100', min: 0, max: 100 },
  strikeRate: { label: 'Conflictividad / huelgas', unit: '%', min: 0 },
  resources: { label: 'Reservas físicas remanentes', unit: '% stock inicial', min: 0, max: 110 },
  emissions: { label: 'Emisiones anuales / persona', unit: 'índice', min: 0 },
  population: { label: 'Población viva (hogares)', unit: 'hogares', fixed: false },
  medianAge: { label: 'Edad mediana', unit: 'años', fixed: false },
  companiesActive: { label: 'Empresas activas', unit: 'empresas', min: 0 },
  innovation: { label: 'Innovación y tecnología', unit: '0–100', min: 0, max: 100 }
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
  const margin = { left: 48, right: 16, top: 14, bottom: 28 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const def = CHART_METRICS[metric] || CHART_METRICS.realGdp;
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
  ctx.font = '10px "DM Mono", Consolas, monospace';
  ctx.textBaseline = 'middle';

  for (let tick = 0; tick <= 4; tick += 1) {
    const val = low + (high - low) * (tick / 4);
    const pos = y(val);
    ctx.beginPath();
    ctx.strokeStyle = '#243133';
    ctx.lineWidth = 1;
    ctx.moveTo(margin.left, pos);
    ctx.lineTo(width - margin.right, pos);
    ctx.stroke();
    ctx.fillStyle = '#7e8f8b';
    const label = Math.abs(val) >= 1000
      ? (val / 1000).toFixed(1) + 'k'
      : val.toFixed(metric.includes('gini') || metric === 'fxRate' ? 2 : 0);
    ctx.fillText(label, 4, pos);
  }

  const refHist = valid[0].history;
  const xTicks = Math.min(6, maxLen);
  ctx.textAlign = 'center';
  for (let t = 0; t < xTicks; t += 1) {
    const idx = Math.round(t * (maxLen - 1) / Math.max(1, xTicks - 1));
    const row = refHist[idx];
    const lbl = row ? (row.label || ('T' + (idx + 1))) : String(idx + 1);
    ctx.fillStyle = '#71827e';
    ctx.fillText(lbl, x(idx), height - 10);
  }
  ctx.textAlign = 'left';

  for (const series of valid) {
    const meta = SYSTEMS.find(s => s.id === series.systemId);
    if (!meta) continue;
    ctx.beginPath();
    ctx.lineWidth = 2.1;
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
    ctx.arc(x(series.history.length - 1), y(yValue(last, metric, priorities)), 3, 0, Math.PI * 2);
    ctx.fill();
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
    const px = (i / (vals.length - 1)) * (w - 4) + 2;
    const py = h - 3 - ((v - lo) / (hi - lo)) * (h - 6);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = color || '#6fc8b4';
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Soft gradient fill under sparkline
  ctx.lineTo(w - 2, h);
  ctx.lineTo(2, h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, (color || '#6fc8b4') + '38');
  grad.addColorStop(1, (color || '#6fc8b4') + '00');
  ctx.fillStyle = grad;
  ctx.fill();
}

export function drawAgePyramid(canvas, buckets, accentColor = '#6fc8b4') {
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
  const rowH = (h - 16) / buckets.length;

  ctx.clearRect(0, 0, w, h);
  ctx.font = '10px "DM Mono", Consolas, monospace';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < buckets.length; i += 1) {
    // Draw oldest at top
    const bIdx = buckets.length - 1 - i;
    const y = 8 + i * rowH;
    const val = buckets[bIdx];
    const barW = (val / maxVal) * (w - 84);
    ctx.fillStyle = '#7e8f8b';
    ctx.fillText(labels[bIdx], 4, y + rowH * 0.5);

    ctx.fillStyle = bIdx >= 6 ? '#d88475' : bIdx <= 1 ? '#83b5de' : accentColor;
    ctx.fillRect(46, y + 2, Math.max(2, barW), Math.max(4, rowH - 5));

    ctx.fillStyle = '#c8d6d2';
    ctx.fillText(String(val), 52 + barW, y + rowH * 0.5);
  }
}

export function renderLegend(systems) {
  return (systems || []).map(system => {
    const meta = SYSTEMS.find(item => item.id === system.systemId);
    if (!meta) return '';
    return '<span class="legend-item"><i class="legend-dot" style="background:' + meta.color + '"></i>' + meta.name + '</span>';
  }).join('');
}
