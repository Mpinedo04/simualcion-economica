import { SYSTEMS } from '../systems/catalog.js';

export const CHART_METRICS = {
  realGdp: { label: 'PIB real por persona', unit: 'créditos base', fixed: false },
  wellbeing: { label: 'Cobertura de necesidades', unit: 'índice 0–100', min: 0, max: 100 },
  score: { label: 'Índice con tus prioridades', unit: 'índice 0–100', min: 0, max: 100 },
  giniIncome: { label: 'Gini de ingresos', unit: 'coeficiente 0–1', min: 0, max: 1 },
  giniWealth: { label: 'Gini de patrimonio', unit: 'coeficiente 0–1', min: 0, max: 1 },
  employment: { label: 'Empleo', unit: '% población activa', min: 0, max: 100 },
  hoursPerWorker: { label: 'Horas por persona empleada', unit: 'horas/año', fixed: false },
  inflation: { label: 'Inflación anual', unit: '%', fixed: false },
  emissions: { label: 'Emisiones por persona', unit: 'índice', fixed: false },
  resources: { label: 'Reservas remanentes', unit: '% del stock inicial', min: 0 },
  productivity: { label: 'Productividad por hora', unit: 'créditos base/hora', fixed: false },
  innovation: { label: 'Innovación del modelo', unit: 'índice 0–100', min: 0, max: 100 },
  resilience: { label: 'Resiliencia', unit: 'índice 0–100', min: 0, max: 100 },
  freedom: { label: 'Autonomía económica', unit: 'índice 0–100', min: 0, max: 100 },
  debtRatio: { label: 'Pasivos públicos / PIB nominal', unit: '%', fixed: false },
  wages: { label: 'Masa salarial por persona', unit: 'créditos/año', fixed: false },
  privateCapital: { label: 'Renta privada del capital', unit: 'créditos/persona', fixed: false },
  publicDividend: { label: 'Dividendo del fondo público', unit: 'créditos/persona', fixed: false },
  retainedInvestment: { label: 'Beneficio reinvertido', unit: 'créditos/persona', fixed: false }
};

export function weightedScore(row, priorities) {
  const dimensions = {
    production: Math.max(0, Math.min(100, (Number(row.realGdp) || 0) / 14 * 100)),
    wellbeing: Number(row.wellbeing) || 0,
    equality: Math.max(0, Math.min(100, 100 - (Number(row.giniIncome) || 0) * 62 - (Number(row.giniWealth) || 0) * 38)),
    freedom: Number(row.freedom) || 0,
    resilience: Number(row.resilience) || 0,
    sustainability: Math.max(0, Math.min(100, 100 - (Number(row.emissions) || 0) * 9 - Math.max(0, 55 - (Number(row.resources) || 0)) * 0.45)),
    time: Math.max(0, Math.min(100, 100 - (Number(row.hoursPerWorker) || 0) / 19)),
    innovation: Number(row.innovation) || 0
  };
  let total = 0;
  let weights = 0;
  for (const [key, value] of Object.entries(dimensions)) {
    const weight = Math.max(0, Number(priorities[key] ?? 1));
    total += value * weight;
    weights += weight;
  }
  return weights ? total / weights : 0;
}

function yValue(row, metric, priorities) {
  return metric === 'score' ? weightedScore(row, priorities || {}) : Number(row[metric]) || 0;
}

export function drawLineChart(canvas, result, metric, priorities = {}) {
  if (!canvas || !result || !result.systems || !result.systems.length) return;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 20 || bounds.height < 30) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  const context = canvas.getContext('2d');
  context.scale(ratio, ratio);
  const width = bounds.width;
  const height = bounds.height;
  const margin = { left: 43, right: 12, top: 13, bottom: 27 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const definition = CHART_METRICS[metric] || CHART_METRICS.realGdp;
  const systems = result.systems.filter(system => system.history && system.history.length);
  if (!systems.length) return;
  const values = systems.flatMap(system => system.history.map(row => yValue(row, metric, priorities))).filter(Number.isFinite);
  let low = definition.min !== undefined ? definition.min : Math.min(...values);
  let high = definition.max !== undefined ? definition.max : Math.max(...values);
  if (low === high) { low -= 1; high += 1; }
  if (definition.min === undefined) {
    const spread = Math.max(1, (high - low) * 0.14);
    low = Math.max(0, low - spread);
    high += spread;
  }
  const y = value => margin.top + plotHeight - ((value - low) / (high - low)) * plotHeight;
  const x = index => margin.left + (systems[0].history.length <= 1 ? plotWidth / 2 : index / (systems[0].history.length - 1) * plotWidth);
  context.clearRect(0, 0, width, height);
  context.font = '9px "DM Mono", Consolas, monospace';
  context.textBaseline = 'middle';
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = low + (high - low) * tick / 4;
    const position = y(value);
    context.beginPath();
    context.strokeStyle = '#293536';
    context.lineWidth = 1;
    context.moveTo(margin.left, position);
    context.lineTo(width - margin.right, position);
    context.stroke();
    context.fillStyle = '#75827f';
    const label = Math.abs(value) >= 1000 ? (value / 1000).toFixed(1) + 'k' : value.toFixed(metric.includes('gini') ? 2 : 0);
    context.fillText(label, 3, position);
  }
  const periods = systems[0].history.length;
  const count = Math.min(6, periods);
  for (let tick = 0; tick < count; tick += 1) {
    const index = Math.round(tick * (periods - 1) / Math.max(1, count - 1));
    context.fillStyle = '#697773';
    context.textAlign = 'center';
    context.fillText(String(index + 1), x(index), height - 9);
  }
  context.textAlign = 'left';
  for (const system of systems) {
    const meta = SYSTEMS.find(item => item.id === system.systemId);
    if (!meta) continue;
    context.beginPath();
    context.lineWidth = 2;
    context.strokeStyle = meta.color;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    system.history.forEach((row, index) => {
      const pointX = x(index);
      const pointY = y(yValue(row, metric, priorities));
      if (index === 0) context.moveTo(pointX, pointY);
      else context.lineTo(pointX, pointY);
    });
    context.stroke();
    const last = system.history[system.history.length - 1];
    context.beginPath();
    context.fillStyle = meta.color;
    context.arc(x(periods - 1), y(yValue(last, metric, priorities)), 2.8, 0, Math.PI * 2);
    context.fill();
  }
}

export function renderLegend(systems) {
  return (systems || []).map(system => {
    const meta = SYSTEMS.find(item => item.id === system.systemId);
    if (!meta) return '';
    return '<span class="legend-item"><i class="legend-dot" style="background:' + meta.color + '"></i>' + meta.name + '</span>';
  }).join('');
}
