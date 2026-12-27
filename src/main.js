import { SYSTEMS, SECTORS, RESOURCES } from './systems/catalog.js';
import { runExperiment, resultToCsv, resultToReport, ENGINE_VERSION } from './core/experiment.js';
import { CHART_METRICS, drawLineChart, renderLegend, weightedScore } from './ui/charts.js';

const KEY = 'economic-systems-lab';
const PAGES = {
  overview: 'VISIÓN GENERAL', simulation: 'SIMULACIÓN', comparison: 'COMPARADOR', systems: 'SISTEMAS',
  resources: 'RECURSOS Y SECTORES', automation: 'AUTOMATIZACIÓN', inequality: 'DISTRIBUCIÓN',
  planner: 'PLANIFICACIÓN IA', experiments: 'EXPERIMENTOS', model: 'MODELO Y MÉTODOS'
};
const DEFAULT_CONFIG = {
  years: 50, population: 1000, firms: 20, runs: 10, seed: 20261104, automation: 0.25,
  crisis: { type: 'none', year: 24, severity: 0.65 },
  plannerMode: 'imperfect',
  plannerWeights: { needs: 0.55, cost: 0.20, emissions: 0.15, reliability: 0.10 },
  overrides: {},
  priorities: { production: 1, wellbeing: 1.35, equality: 1.3, freedom: 0.85, resilience: 1.1, sustainability: 1.25, time: 1, innovation: 0.9 }
};
const DEFAULT_SELECTED = SYSTEMS.map(system => system.id);
const SCENARIOS = [
  { id: 'baseline', code: '00', title: 'Escenario base', subtitle: 'Sin crisis externa · automatización al 25%', automation: 0.25, type: 'none', severity: 0.5 },
  { id: 'auto-energy', code: '01', title: 'Automatización y energía', subtitle: 'Automatización al 75% · shock energético', automation: 0.75, type: 'energy', severity: 0.65 },
  { id: 'climate', code: '02', title: 'Estrés climático', subtitle: 'Presión sobre agua y productividad agrícola', automation: 0.35, type: 'climate', severity: 0.65 },
  { id: 'finance', code: '03', title: 'Crisis financiera', subtitle: 'Caída temporal de demanda e inversión', automation: 0.25, type: 'financial', severity: 0.6 },
  { id: 'technology', code: '04', title: 'Innovación disruptiva', subtitle: 'Salto tecnológico en industria y digital', automation: 0.50, type: 'technology', severity: 0.75 },
  { id: 'institution', code: '05', title: 'Fallo de información', subtitle: 'Interrupción de coordinación e informes', automation: 0.25, type: 'institutional', severity: 0.6 }
];
const PRIORITIES = [
  ['production', 'Producción'], ['wellbeing', 'Bienestar'], ['equality', 'Igualdad'], ['freedom', 'Libertad económica'],
  ['resilience', 'Resiliencia'], ['sustainability', 'Sostenibilidad'], ['time', 'Tiempo libre'], ['innovation', 'Innovación']
];
const POLICY_FIELDS = [
  ['tax', 'Impuesto efectivo'], ['guarantee', 'Cobertura esencial'], ['reinvest', 'Reinversión de beneficios'], ['publicOwnership', 'Propiedad pública']
];
const CRISIS_NAMES = { none: 'Sin crisis', energy: 'Energética', financial: 'Financiera', climate: 'Climática', technology: 'Innovación disruptiva', institutional: 'Institucional' };

function readSaved() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
const stored = readSaved();
const state = {
  page: 'overview',
  chartMetric: { overview: 'realGdp', comparison: 'score', automation: 'wages', inequality: 'giniIncome', resources: 'resources' },
  config: mergeConfig(stored.config),
  selected: Array.isArray(stored.selected) && stored.selected.length ? stored.selected : DEFAULT_SELECTED.slice(),
  lastResult: stored.lastResult || null,
  history: Array.isArray(stored.history) ? stored.history : [],
  scenarios: Array.isArray(stored.scenarios) ? stored.scenarios : [],
  running: false,
  progress: { completed: 0, total: 0, system: '', run: 0 },
  controller: null,
  activeScenario: 'baseline'
};

function mergeConfig(config) {
  const source = config || {};
  return {
    ...DEFAULT_CONFIG,
    ...source,
    crisis: { ...DEFAULT_CONFIG.crisis, ...(source.crisis || {}) },
    plannerWeights: { ...DEFAULT_CONFIG.plannerWeights, ...(source.plannerWeights || {}) },
    priorities: { ...DEFAULT_CONFIG.priorities, ...(source.priorities || {}) },
    overrides: source.overrides || {}
  };
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      config: state.config, selected: state.selected, lastResult: state.lastResult,
      history: state.history.slice(0, 8), scenarios: state.scenarios.slice(0, 12)
    }));
  } catch (error) {
    toast('El navegador no pudo guardar el historial local.', true);
  }
}

function systemFor(id) { return SYSTEMS.find(system => system.id === id); }
function systemName(id) { return (systemFor(id) || {}).name || id; }
function color(id) { return (systemFor(id) || {}).color || '#c3e98c'; }
function htmlEscape(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function number(value, digits = 1) { return Number.isFinite(Number(value)) ? Number(value).toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—'; }
function integer(value) { return Number.isFinite(Number(value)) ? Math.round(Number(value)).toLocaleString('es-ES') : '—'; }
function resultSystem(id) { return state.lastResult && state.lastResult.systems.find(item => item.systemId === id); }
function systemMean(system, key) { return system && system.metrics && system.metrics[key] ? system.metrics[key].mean : NaN; }
function latestRow(system) { return system && system.history && system.history.length ? system.history[system.history.length - 1] : null; }
function selectedResults() { return state.lastResult ? state.lastResult.systems.filter(system => state.selected.includes(system.systemId)) : []; }
function averageAcross(key) {
  const values = selectedResults().map(system => systemMean(system, key)).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : NaN;
}
function weightedForSystem(system) {
  if (!system || !system.metrics) return NaN;
  const values = {};
  for (const key of Object.keys(system.metrics)) values[key] = system.metrics[key].mean;
  return weightedScore(values, state.config.priorities);
}
function rankings() {
  return selectedResults().map(system => ({ system, score: weightedForSystem(system) })).sort((a, b) => b.score - a.score);
}
function metricValue(system, key) {
  if (key === 'score') return weightedForSystem(system);
  return systemMean(system, key);
}
function localDate(value) {
  try { return new Date(value).toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return '—'; }
}
function toast(message, error = false) {
  const region = document.getElementById('toast-region');
  const item = document.createElement('div');
  item.className = 'toast' + (error ? ' error' : '');
  item.textContent = message;
  region.append(item);
  window.setTimeout(() => item.remove(), 4500);
}
function title(text) { return '<div class="page-head"><div><p class="eyebrow">ECONOMIC SYSTEMS LAB <span class="muted-divider">/</span> ' + text.kicker + '</p><h1>' + text.title + '</h1><p class="lede">' + text.lede + '</p></div>' + (text.action || '') + '</div>'; }
function cardTitle(heading, detail, action = '') {
  return '<div class="card-header"><div><h2>' + heading + '</h2><p>' + detail + '</p></div>' + action + '</div>';
}
function notice(text, type = 'info', symbol = 'i') { return '<div class="notice ' + type + '"><span class="notice-symbol">' + symbol + '</span><div>' + text + '</div></div>'; }
function formatChart(metric) { return CHART_METRICS[metric] || CHART_METRICS.realGdp; }
function chartOptions(selected) {
  return Object.entries(CHART_METRICS).map(([key, item]) => '<option value="' + key + '" ' + (selected === key ? 'selected' : '') + '>' + item.label + '</option>').join('');
}
function chartMarkup(panel, metric, heading, subtitle) {
  if (!state.lastResult) {
    return '<div class="card section-card">' + cardTitle(heading, subtitle) + '<div class="empty-chart"><div class="empty-chart-inner"><div class="empty-chart-icon">⌁</div><strong>Esperando la primera simulación</strong><p>Al ejecutar el motor, este gráfico utilizará las trayectorias calculadas para cada sistema.</p></div></div></div>';
  }
  return '<div class="card section-card">' +
    cardTitle(heading, subtitle, '<select class="chart-select" data-chart-picker="' + panel + '">' + chartOptions(metric) + '</select>') +
    '<div class="chart-legend">' + renderLegend(selectedResults()) + '</div>' +
    '<div class="chart-wrap"><canvas data-chart="' + panel + '" data-metric="' + metric + '" aria-label="' + heading + ' por periodo"></canvas></div>' +
    '</div>';
}
function kpi(label, value, meta, accent) {
  return '<div class="card kpi-card"><span class="kpi-label">' + label + '</span><strong class="kpi-value ' + (accent ? 'kpi-accent' : '') + '">' + value + '</strong><span class="kpi-meta">' + meta + '</span></div>';
}
function systemDot(id) { return '<i class="system-swatch" style="background:' + color(id) + ';color:' + color(id) + '"></i>'; }
function nameCell(id) { return '<span class="system-name-cell">' + systemDot(id) + htmlEscape(systemName(id)) + '</span>'; }
function emptyResults() {
  return '<div class="empty-state"><strong>Aún no hay resultados</strong><p>Ejecuta uno o varios sistemas con las mismas condiciones iniciales para llenar esta tabla.</p><button class="button button-primary button-small" data-action="run">▷ Ejecutar comparación</button></div>';
}

function renderResultTable() {
  if (!state.lastResult || !state.lastResult.systems.length) return emptyResults();
  const rows = selectedResults();
  if (!rows.length) return '<div class="empty-state"><strong>No hay sistemas seleccionados</strong><p>Activa al menos un sistema en la sección Sistemas.</p></div>';
  return '<div class="data-table-wrap"><table><thead><tr><th>Sistema</th><th class="numeric">PIB real</th><th class="numeric">Bienestar</th><th class="numeric">Gini ingresos</th><th class="numeric">Empleo</th><th class="numeric">Reservas (% inicial)</th><th class="numeric">Pasivos públicos/PIB nominal</th><th class="numeric">Atrasos/persona (créditos)</th><th class="numeric">Deuda empresas/persona (créditos)</th><th class="numeric">Índice elegido</th></tr></thead><tbody>' +
    rows.map(system => '<tr><td>' + nameCell(system.systemId) + '</td><td class="numeric">' + number(systemMean(system, 'realGdp'), 1) + '</td><td class="numeric">' + number(systemMean(system, 'wellbeing'), 1) + '</td><td class="numeric">' + number(systemMean(system, 'giniIncome'), 3) + '</td><td class="numeric">' + number(systemMean(system, 'employment'), 1) + '%</td><td class="numeric">' + number(systemMean(system, 'resources'), 1) + '%</td><td class="numeric">' + number(systemMean(system, 'debtRatio'), 1) + '%</td><td class="numeric">' + number(systemMean(system, 'publicArrears') / Math.max(1, state.lastResult.config.population), 1) + '</td><td class="numeric">' + number(systemMean(system, 'companyDebt') / Math.max(1, state.lastResult.config.population), 1) + '</td><td class="numeric">' + number(weightedForSystem(system), 1) + '</td></tr>').join('') +
    '</tbody></table></div>';
}

function miniConfig() {
  return '<div class="mini-config"><div class="mini-cell"><small>Horizonte</small><strong>' + state.config.years + ' años</strong></div>' +
    '<div class="mini-cell"><small>Población · empresas</small><strong>' + integer(state.config.population) + ' · ' + state.config.firms + '</strong></div>' +
    '<div class="mini-cell"><small>Automatización</small><strong>' + Math.round(state.config.automation * 100) + '%</strong></div>' +
    '<div class="mini-cell"><small>Réplicas · semilla</small><strong>' + state.config.runs + ' · ' + state.config.seed + '</strong></div></div>';
}
function scenarioQuick(id, text, tag) {
  return '<button class="quick-option" data-scenario="' + id + '"><span>' + text + '</span><span>' + tag + ' ↗</span></button>';
}

function renderOverview() {
  const resultMeta = state.lastResult ? state.lastResult.config.runs + ' réplicas · ' + state.lastResult.config.years + ' años' : 'sin resultados aún';
  const metrics = state.lastResult ? [
    kpi('PIB real · media entre sistemas', number(averageAcross('realGdp'), 1), 'créditos base / persona · ' + resultMeta),
    kpi('Bienestar esencial', number(averageAcross('wellbeing'), 1), 'índice 0–100 · media entre sistemas', true),
    kpi('Desigualdad de ingresos', number(averageAcross('giniIncome'), 3), 'Gini · media entre sistemas'),
    kpi('Reservas físicas remanentes', number(averageAcross('resources'), 1) + '%', 'promedio · porcentaje del stock inicial')
  ].join('') : [
    kpi('PIB real · media entre sistemas', '—', 'se calcula al ejecutar el motor'),
    kpi('Bienestar esencial', '—', 'índice 0–100 · datos pendientes', true),
    kpi('Desigualdad de ingresos', '—', 'Gini · datos pendientes'),
    kpi('Reservas físicas remanentes', '—', 'porcentaje del stock inicial · se calcula al ejecutar')
  ].join('');
  return title({
    kicker: 'OBSERVATORIO ECONÓMICO',
    title: 'Una economía. Seis formas de coordinarla.',
    lede: 'Explora cómo cambian la producción, la distribución y la resiliencia cuando varían las reglas de propiedad, mercado y planificación.',
    action: '<div class="head-actions"><button class="button button-ghost" data-page="systems">Configurar modelos</button><button class="button button-primary" data-action="run">▷ Ejecutar experimento</button></div>'
  }) +
  '<div class="notice info" style="margin-bottom:14px"><span class="notice-symbol">◎</span><div><strong>Prueba comparable.</strong> Los modelos comparten población, empresas, recursos, tecnología inicial, semillas y perturbaciones externas. Los valores actuales son supuestos experimentales sin calibración nacional.</div></div>' +
  '<div class="kpi-grid">' + metrics + '</div>' +
  '<div class="split"><div>' + chartMarkup('overview', state.chartMetric.overview, 'Trayectoria económica', 'Cada línea refleja la media de las réplicas ejecutadas.') + '</div>' +
  '<div class="card quick-panel"><div class="quick-panel-title"><h2>Diseño del experimento</h2><span class="tiny-label">CONFIGURACIÓN ACTUAL</span></div>' + miniConfig() +
  '<div class="quick-options">' + scenarioQuick('auto-energy', 'Automatización y crisis energética', '75%') + scenarioQuick('climate', 'Estrés climático', 'escenario') + scenarioQuick('technology', 'Innovación disruptiva', 'escenario') + '</div>' +
  '<div style="margin-top:12px"><button class="button button-ghost button-small" data-page="simulation">Ajustar condiciones →</button></div></div></div>' +
  '<div class="card section-card" style="margin-top:14px">' + cardTitle('Resultados del horizonte', state.lastResult ? 'Media de ' + state.lastResult.config.runs + ' ejecución(es) · año ' + state.lastResult.config.years : 'Los valores aparecen tras ejecutar el motor', '<span class="status-tag">' + (state.lastResult ? 'RESULTADOS' : 'EN ESPERA') + '</span>') + renderResultTable() + '</div>' +
  '<div style="margin-top:14px">' + notice('El índice compuesto depende de las prioridades sociales que elijas. La tabla conserva las métricas individuales para que una puntuación no esconda resultados desfavorables.', 'warning', '◇') + '</div>' +
  renderHistorySummary();
}

function renderHistorySummary() {
  if (!state.history.length) return '';
  return '<div class="card section-card" style="margin-top:14px">' + cardTitle('Ejecuciones guardadas', 'Resultados recientes almacenados en este navegador', '<button class="button button-ghost button-small" data-page="experiments">Ver historial →</button>') +
    '<div class="history-list" style="padding:0 16px 15px">' + state.history.slice(0, 3).map((item, index) =>
      '<div class="history-item"><span class="history-icon">◷</span><div><strong>' + htmlEscape(item.label || 'Experimento ' + (state.history.length - index)) + '</strong><small>' + localDate(item.createdAt) + ' · ' + item.config.years + ' años · ' + item.config.runs + ' réplicas · motor ' + (item.version ? 'v' + htmlEscape(item.version) : 'versión anterior') + '</small></div><span class="history-stat">' + htmlEscape(item.crisisName || 'Sin crisis') + '</span></div>'
    ).join('') + '</div></div>';
}

function rangeControl(label, key, value, min, max, step, display, hint) {
  return '<div class="field"><label for="range-' + key.replaceAll('.', '-') + '">' + label + '</label><div class="range-line"><input id="range-' + key.replaceAll('.', '-') + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" data-config="' + key + '" data-scale="' + (display === 'percent' ? 'percent' : '') + '"><output data-range-value="' + key + '">' + (display === 'percent' ? Math.round(value * 100) + '%' : value) + '</output></div>' + (hint ? '<span class="field-hint">' + hint + '</span>' : '') + '</div>';
}
function progressMarkup() {
  if (!state.running) return '';
  const ratio = state.progress.total ? state.progress.completed / state.progress.total * 100 : 0;
  return '<div class="simulation-progress" id="simulation-progress"><div class="progress-row"><strong>Simulación en curso</strong><span id="progress-numbers">' + state.progress.completed + ' / ' + state.progress.total + '</span></div><p id="progress-status">Ejecutando ' + htmlEscape(state.progress.system) + ' · réplica ' + state.progress.run + '</p><div class="progress-track"><div class="progress-fill" id="progress-fill" style="width:' + ratio + '%"></div></div><button class="button button-danger button-small" style="margin-top:10px" data-action="cancel">Cancelar ejecución</button></div>';
}

function scenarioCards() {
  return SCENARIOS.map(scenario =>
    '<button class="scenario-card ' + (state.activeScenario === scenario.id ? 'selected' : '') + '" data-scenario="' + scenario.id + '"><span class="scenario-index">EXPERIMENTO ' + scenario.code + '</span><strong>' + scenario.title + '</strong><small>' + scenario.subtitle + '</small></button>'
  ).join('');
}

function renderSimulation() {
  return title({
    kicker: 'LABORATORIO / EJECUCIÓN',
    title: 'Configura una comparación reproducible.',
    lede: 'El motor ejecuta los sistemas seleccionados con estados iniciales y perturbaciones pareados por semilla.',
    action: '<button class="button button-primary" data-action="run" ' + (state.running ? 'disabled' : '') + '>▷ Ejecutar ' + state.selected.length + ' modelos</button>'
  }) +
  '<div class="split"><div class="control-stack">' +
  '<div class="card card-pad"><div class="form-section-title"><h2>1 · Mundo compartido</h2><span class="tiny-label">UNIDADES EXPERIMENTALES</span></div>' +
  '<div class="form-grid">' +
  '<div class="field"><label for="years">Horizonte simulado</label><input id="years" type="number" min="1" max="100" value="' + state.config.years + '" data-config="years"><span class="field-hint">1–100 periodos anuales</span></div>' +
  '<div class="field"><label for="population">Población</label><input id="population" type="number" min="100" max="100000" step="100" value="' + state.config.population + '" data-config="population"><span class="field-hint">Cada ciudadano se simula como hogar agente</span></div>' +
  '<div class="field"><label for="firms">Empresas</label><input id="firms" type="number" min="10" max="1000" value="' + state.config.firms + '" data-config="firms"><span class="field-hint">Distribuidas entre 10 sectores</span></div>' +
  '<div class="field"><label for="runs">Réplicas Monte Carlo</label><select id="runs" data-config="runs"><option value="1">1 · prueba rápida</option><option value="10">10 · exploración</option><option value="50">50 · comparación</option><option value="100">100 · análisis robusto</option><option value="500">500 · uso intensivo</option></select><span class="field-hint">Se informan media, mediana, dispersión y percentiles 5–95.</span></div>' +
  '<div class="field"><label for="seed">Semilla aleatoria</label><input id="seed" type="number" value="' + state.config.seed + '" data-config="seed"><span class="field-hint">Repetirla reproduce las perturbaciones.</span></div>' +
  '<div class="field"><label for="plannerMode">Información del planificador IA</label><select id="plannerMode" data-config="plannerMode"><option value="imperfect" ' + (state.config.plannerMode === 'imperfect' ? 'selected' : '') + '>Imperfecta · retrasos y error</option><option value="perfect" ' + (state.config.plannerMode === 'perfect' ? 'selected' : '') + '>Actual perfecta · sin conocer el futuro</option></select><span class="field-hint">Se aplica al sistema de planificación central.</span></div>' +
  '</div><div style="margin-top:15px">' + rangeControl('Automatización del trabajo', 'automation', state.config.automation, 0, 0.95, 0.05, 'percent', 'Reduce las horas humanas por unidad y aumenta la capacidad productiva en el modelo.') + '</div></div>' +
  '<div class="card card-pad"><div class="form-section-title"><h2>2 · Sistemas incluidos</h2><span class="tiny-label">' + state.selected.length + ' / 6 ACTIVOS</span></div><div class="form-grid">' +
  SYSTEMS.map(system => '<label class="switch-row" style="padding:9px 0"><input type="checkbox" data-system-select="' + system.id + '" ' + (state.selected.includes(system.id) ? 'checked' : '') + '><span><strong>' + system.name + '</strong><small>' + system.short + '</small></span></label>').join('') +
  '</div></div></div>' +
  '<div class="control-stack"><div class="card card-pad"><div class="form-section-title"><h2>3 · Crisis y perturbaciones</h2><span class="tiny-label">MISMA TRAYECTORIA EXÓGENA</span></div>' +
  '<div class="field"><label for="crisisType">Evento de estrés</label><select id="crisisType" data-config="crisis.type">' +
  Object.entries(CRISIS_NAMES).map(([key, name]) => '<option value="' + key + '" ' + (state.config.crisis.type === key ? 'selected' : '') + '>' + name + '</option>').join('') + '</select></div>' +
  '<div class="form-grid" style="margin-top:11px"><div class="field"><label for="crisisYear">Año de inicio</label><input id="crisisYear" type="number" min="1" max="100" value="' + (state.config.crisis.year + 1) + '" data-config="crisis.year"><span class="field-hint">La duración depende del tipo de evento.</span></div>' +
  '<div class="field"><label for="severity">Intensidad</label><div class="range-line"><input id="severity" type="range" min="0" max="100" step="5" value="' + Math.round(state.config.crisis.severity * 100) + '" data-config="crisis.severity" data-scale="percent"><output data-range-value="crisis.severity">' + Math.round(state.config.crisis.severity * 100) + '%</output></div><span class="field-hint">Escala de perturbación configurable.</span></div></div>' +
  '<div style="margin-top:14px"><div class="form-section-title"><h2>Escenarios preconfigurados</h2></div><div class="scenario-grid">' + scenarioCards() + '</div></div>' +
  progressMarkup() + '<div style="margin-top:14px"><button class="button button-ghost button-small" data-action="save-scenario">Guardar esta configuración</button></div></div>' +
  '<div class="card card-pad"><div class="form-section-title"><h2>Salidas de la ejecución</h2><span class="tiny-label">DESCARGABLES</span></div>' +
  '<div class="quick-options">' +
  '<button class="quick-option" data-action="export-csv"><span>Trayectorias medias por periodo</span><span>CSV ↓</span></button>' +
  '<button class="quick-option" data-action="export-json"><span>Configuración y resultados resumidos</span><span>JSON ↓</span></button>' +
  '<button class="quick-option" data-action="export-report"><span>Informe interpretativo con límites</span><span>TXT ↓</span></button></div></div></div></div>';
}

function policyValue(system, key) {
  const custom = state.config.overrides[system.id] || {};
  return Number(custom[key] ?? system.parameters[key] ?? 0);
}
function policySlider(system, key, label) {
  const value = policyValue(system, key);
  const locked = system.id === 'ai-planning' && key === 'infoQuality' && state.config.plannerMode === 'perfect';
  return '<div class="system-param"><div class="system-param-top"><label>' + label + '</label><output data-policy-value="' + system.id + ':' + key + '">' + Math.round(value * 100) + '%</output></div><input type="range" min="0" max="100" step="1" value="' + Math.round(value * 100) + '" data-policy="' + system.id + ':' + key + '" ' + (locked ? 'disabled' : '') + '></div>';
}
function renderSystems() {
  const cards = SYSTEMS.map(system => {
    const enabled = state.selected.includes(system.id);
    const parameters = POLICY_FIELDS.map(([key, label]) => policySlider(system, key, label)).join('');
    const infoSlider = system.id === 'ai-planning' ? policySlider(system, 'infoQuality', 'Calidad de información (modo imperfecto)') : '';
    return '<article class="system-card ' + (enabled ? '' : 'disabled') + '" style="--model-color:' + system.color + '"><div class="system-card-head"><span class="system-icon">' + system.icon + '</span><div><h3>' + system.name + '</h3><small>REGLAS INSTITUCIONALES · ' + system.short + '</small></div><input class="system-toggle" type="checkbox" aria-label="Incluir ' + system.name + ' en la simulación" data-system-select="' + system.id + '" ' + (enabled ? 'checked' : '') + '></div>' +
      '<p>' + system.premise + '</p>' + parameters + infoSlider +
      '<div class="system-flags"><span>Mercado ' + Math.round(system.parameters.marketStrength * 100) + '%</span><span>Coordinación ' + Math.round(system.parameters.coordination * 100) + '%</span><span>Autonomía ' + Math.round(system.parameters.autonomy * 100) + '%</span></div></article>';
  }).join('');
  return title({
    kicker: 'ECONOMÍA / INSTITUCIONES',
    title: 'Seis reglas. Un mismo mundo.',
    lede: 'Cada sistema opera sobre hogares, empresas, sectores y recursos compartidos. Ajusta los parámetros para explorar configuraciones, no para confirmar una clasificación previa.',
    action: '<span class="status-tag">' + state.selected.length + ' SISTEMAS ACTIVOS</span>'
  }) +
  notice('<strong>Parámetros explícitos.</strong> Los valores iniciales son supuestos experimentales cualitativos. Los deslizadores cambian reglas fiscales, cobertura, propiedad y reinversión; el motor vuelve a calcularse en la siguiente ejecución.', 'info', '◇') +
  '<div class="system-grid" style="margin-top:14px">' + cards + '</div>' +
  '<div class="card card-pad" style="margin-top:14px"><div class="form-section-title"><h2>Arquitectura compartida</h2><span class="tiny-label">COMPARACIÓN POR REGLAS</span></div><div class="dimension-grid">' +
  [['Entorno','Población, empresas y recursos'],['Coordinación','Mercado, plan o negociación'],['Distribución','Salarios, impuestos y dividendos'],['Resultados','Métricas comunes y semillas pareadas']].map(pair => '<div class="dimension-chip"><span>' + pair[0] + '</span><strong style="font:10px var(--font)">' + pair[1] + '</strong></div>').join('') +
  '</div></div>';
}

function renderComparison() {
  const ordered = rankings();
  const width = item => Math.max(1, Math.min(100, item.score));
  const bars = ordered.length ? ordered.map((item, index) =>
    '<div class="bar-row"><div class="bar-label"><span class="rank-badge">' + (index + 1) + '</span>' + htmlEscape(systemName(item.system.systemId)) + '</div><div class="bar-track"><div class="bar-fill" style="width:' + width(item) + '%;--bar-color:' + color(item.system.systemId) + '"></div></div><div class="bar-value">' + number(item.score, 1) + '</div></div>'
  ).join('') : '<div class="empty-state"><strong>Sin sistemas ejecutados</strong><p>Los resultados se comparan al ejecutar un experimento.</p></div>';
  const weights = PRIORITIES.map(([key, label]) => {
    const value = Number(state.config.priorities[key] ?? 1);
    return '<div class="policy-control"><label for="weight-' + key + '">' + label + ' <output data-priority-value="' + key + '">' + number(value, 1) + '</output></label><input id="weight-' + key + '" type="range" min="0" max="3" step="0.1" value="' + value + '" data-priority="' + key + '"></div>';
  }).join('');
  return title({
    kicker: 'RESULTADOS / COMPARACIÓN',
    title: 'Las prioridades cambian la lectura.',
    lede: 'Compara trayectorias, intervalos entre semillas y dimensiones individuales. La clasificación solo resume los pesos que elijas.',
    action: '<button class="button button-ghost" data-action="export-csv">Exportar CSV ↓</button>'
  }) +
  '<div class="split"><div>' + chartMarkup('comparison', state.chartMetric.comparison, 'Índice con tus prioridades', 'Reponderado sobre las métricas medias del horizonte.') + '</div>' +
  '<div class="card section-card">' + cardTitle('Clasificación ponderada', 'Estimación media · no es un ranking universal', '<span class="tiny-label">0–100</span>') + '<div class="comparison-bars">' + bars + '</div></div></div>' +
  '<div class="card card-pad" style="margin-top:14px"><div class="form-section-title"><h2>Prioridades sociales</h2><span class="tiny-label">PESOS CONFIGURABLES</span></div><div class="policy-grid">' + weights + '</div>' +
  '<p class="field-hint" style="margin:12px 0 0">El índice transforma varias métricas en escala 0–100 y calcula una media ponderada. Cambiar los pesos modifica la clasificación mostrada sin volver a ejecutar la economía.</p></div>' +
  '<div class="card section-card" style="margin-top:14px">' + cardTitle('Panel de resultados', state.lastResult ? 'Valores finales medios y banda p05–p95 entre semillas.' : 'Los valores aparecerán al ejecutar el motor.') + renderComparisonTable() + '</div>' +
  '<div class="dimension-grid" style="margin-top:14px">' + renderDimensionCards() + '</div>';
}

function renderComparisonTable() {
  if (!state.lastResult) return emptyResults();
  return '<div class="data-table-wrap"><table><thead><tr><th>Sistema</th><th class="numeric">PIB real/persona</th><th class="numeric">Empleo</th><th class="numeric">Horas/año</th><th class="numeric">Gini ingresos</th><th class="numeric">Bienestar</th><th class="numeric">Inflación</th><th class="numeric">Emisiones</th><th class="numeric">Índice elegido</th></tr></thead><tbody>' +
    selectedResults().map(system => {
      const interval = system.metrics.realGdp;
      const band = interval ? '<small style="display:block;color:#65736f;font:8px var(--mono)">p05–p95 ' + number(interval.p05, 0) + '–' + number(interval.p95, 0) + '</small>' : '';
      return '<tr><td>' + nameCell(system.systemId) + '</td><td class="numeric">' + number(systemMean(system, 'realGdp'), 1) + band + '</td><td class="numeric">' + number(systemMean(system, 'employment'), 1) + '%</td><td class="numeric">' + integer(systemMean(system, 'hoursPerWorker')) + '</td><td class="numeric">' + number(systemMean(system, 'giniIncome'), 3) + '</td><td class="numeric">' + number(systemMean(system, 'wellbeing'), 1) + '</td><td class="numeric">' + number(systemMean(system, 'inflation'), 2) + '%</td><td class="numeric">' + number(systemMean(system, 'emissions'), 2) + '</td><td class="numeric">' + number(weightedForSystem(system), 1) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

function renderDimensionCards() {
  if (!state.lastResult) return ['Producción','Bienestar','Igualdad','Libertad','Resiliencia','Sostenibilidad','Tiempo','Innovación'].map(label => '<div class="dimension-chip"><span>' + label + '</span><strong>—</strong></div>').join('');
  const first = selectedResults()[0];
  if (!first) return '';
  const row = Object.fromEntries(Object.entries(first.metrics).map(([key, value]) => [key, value.mean]));
  const dimensions = [
    ['Producción', Math.max(0, Math.min(100, row.realGdp / 14 * 100))],
    ['Bienestar', row.wellbeing],
    ['Igualdad', Math.max(0, 100 - row.giniIncome * 62 - row.giniWealth * 38)],
    ['Libertad', row.freedom], ['Resiliencia', row.resilience],
    ['Sostenibilidad', Math.max(0, 100 - row.emissions * 9)], ['Tiempo', Math.max(0, 100 - row.hoursPerWorker / 19)],
    ['Innovación', row.innovation]
  ];
  return dimensions.map(item => '<div class="dimension-chip"><span>' + item[0] + '</span><strong>' + number(item[1], 1) + '</strong></div>').join('');
}

function renderResources() {
  const first = selectedResults()[0];
  const end = first ? latestRow(first) : null;
  const resourceData = end && end.resourceBalances ? end.resourceBalances : {};
  const sectorData = end && end.sectorResults ? end.sectorResults : [];
  const rows = RESOURCES.map(resource => {
    const detail = resourceData[resource.id];
    let ratio = detail ? detail.remaining : null;
    let amount = detail ? number(detail.annualUsePerPerson, 2) + '/persona' : '—';
    if (resource.id === 'electricity' && end) { ratio = null; amount = number(end.energySupply, 1) + ' unidades/p'; }
    if (resource.id === 'food' && sectorData[0]) { ratio = null; amount = number(sectorData[0].outputPerPerson, 1) + ' unidades/p'; }
    if (resource.id === 'labor' && end) { ratio = null; amount = integer(end.hours) + ' h/persona'; }
    const remaining = ratio === null ? 'Flujo anual' : number(ratio, 1) + '% inicial';
    const bar = ratio === null ? '<span class="resource-type">' + (end ? 'dato anual' : 'sin ejecutar') + '</span>' :
      '<div class="progress-track"><div class="progress-fill" style="width:' + Math.max(0, Math.min(100, ratio)) + '%;background:' + (ratio < 25 ? 'var(--rose)' : ratio < 50 ? 'var(--yellow)' : 'var(--mint)') + '"></div></div>';
    return '<div class="resource-row"><span class="resource-name">' + resource.name + '</span><span class="resource-type">' + resource.type + '</span>' + bar + '<span class="resource-value">' + remaining + '</span><span class="resource-value" style="grid-column:2/-1;text-align:left">Uso: ' + amount + '</span></div>';
  }).join('');
  const tiles = sectorData.length ? sectorData.map((sector, index) =>
    '<div class="sector-tile"><i class="sector-color" style="background:' + SECTORS[index].color + '"></i><strong>' + htmlEscape(sector.name) + '</strong><small>' + number(sector.outputPerPerson, 1) + ' u/persona · ' + number(sector.coverage, 0) + '% cobertura</small></div>'
  ).join('') : SECTORS.map(sector => '<div class="sector-tile"><i class="sector-color" style="background:' + sector.color + '"></i><strong>' + sector.name + '</strong><small>Esperando simulación</small></div>').join('');
  return title({ kicker: 'ECONOMÍA / MATERIALES', title: 'Los límites físicos cuentan.', lede: 'Consulta existencias, extracción, consumo energético y cobertura sectorial. Los stocks disminuyen con el uso y se regeneran según supuestos explícitos.' }) +
    notice('Vista del primer sistema activo: <strong>' + (first ? htmlEscape(systemName(first.systemId)) : 'sin sistema ejecutado') + '</strong>. Los recursos renovables y finitos se expresan como fracción del stock inicial; electricidad, alimentos y trabajo se muestran como flujos.', 'info', '◌') +
    '<div class="split" style="margin-top:14px"><div class="card section-card">' + cardTitle('Estado de los recursos', 'Año final · media de las réplicas del sistema seleccionado') + '<div class="resource-list">' + rows + '</div></div>' +
    chartMarkup('resources', state.chartMetric.resources, 'Existencias finitas', 'Fracción media del stock inicial que permanece.') + '</div>' +
    '<div class="card section-card" style="margin-top:14px">' + cardTitle('Producción y cobertura por sector', 'Volumen anual servido por persona · valores simulados') + '<div class="sector-grid">' + tiles + '</div></div>' +
    '<div class="card card-pad" style="margin-top:14px">' + notice('El balance material compara extracción, regeneración, reciclaje simplificado y producción. El modelo aún no contiene comercio exterior ni una matriz nacional input-output calibrada.', 'warning', '◇') + '</div>';
}

function renderAutomation() {
  const first = selectedResults()[0];
  const end = first ? latestRow(first) : null;
  const flows = first && end ? [
    ['Salarios', 'wages', '#7ad0b8'], ['Capital privado', 'privateCapital', '#f3a05b'],
    ['Cooperativo', 'cooperativeDividend', '#77b8e8'], ['Fondo público', 'publicDividend', '#ae9be1'],
    ['Beneficio reinvertido', 'retainedInvestment', '#c3e98c']
  ] : [];
  const flowValues = flows.map(item => Math.max(0, Number(end[item[1]]) || 0));
  const flowTotal = flowValues.reduce((sum, value) => sum + value, 0);
  const flowBar = flows.length ? '<div class="flow-bar">' + flows.map((item, index) => '<span style="width:' + (flowTotal ? flowValues[index] / flowTotal * 100 : 0) + '%;background:' + item[2] + '" title="' + item[0] + '"></span>').join('') + '</div><div class="flow-legend">' + flows.map((item, index) => '<span><i style="background:' + item[2] + '"></i>' + item[0] + ' · ' + number(flowValues[index], 1) + '</span>').join('') + '</div>' : '<div class="empty-state"><strong>Flujos pendientes</strong><p>Ejecuta una simulación para observar salarios, dividendos y reinversión.</p></div>';
  return title({ kicker: 'TRABAJO / TECNOLOGÍA', title: '¿Quién recibe el excedente automatizado?', lede: 'Estudia cómo cambia la demanda de trabajo, el tiempo disponible y los flujos de ingresos según la automatización y la propiedad.' }) +
    '<div class="split"><div class="card card-pad"><div class="form-section-title"><h2>Parámetro experimental</h2><span class="tiny-label">EFECTO EN LA SIGUIENTE EJECUCIÓN</span></div>' +
    rangeControl('Proporción de tareas automatizadas', 'automation', state.config.automation, 0, 0.95, 0.05, 'percent', 'La automatización reduce horas humanas requeridas por unidad un 84% del valor elegido y aumenta la capacidad productiva bajo un supuesto lineal.') +
    '<div class="mini-config" style="margin-top:16px"><div class="mini-cell"><small>Población activa</small><strong>66% · supuesto</strong></div><div class="mini-cell"><small>Jornada de referencia</small><strong>1.600 h/año</strong></div></div></div>' +
    '<div class="card section-card">' + cardTitle('Resultados con automatización actual', first ? systemName(first.systemId) + ' · periodo final' : 'Aún no hay ejecución') +
    (end ? '<div class="metric-card-row" style="padding:0 16px 15px"><div class="metric-card"><small>Empleo</small><strong>' + number(end.employment, 1) + '%</strong><span>de población activa</span></div><div class="metric-card"><small>Horas medias</small><strong>' + integer(end.hoursPerWorker) + '</strong><span>por persona empleada/año</span></div><div class="metric-card"><small>Productividad</small><strong>' + number(end.productivity, 2) + '</strong><span>créditos base/hora</span></div></div>' : '<div class="empty-state"><strong>Sin valores simulados</strong><p>Configura el porcentaje de automatización y ejecuta.</p></div>') + '</div></div>' +
    '<div class="split" style="margin-top:14px">' + chartMarkup('automation', state.chartMetric.automation, 'Flujos por persona', 'Trayectoria media · unidades monetarias experimentales') +
    '<div class="card section-card">' + cardTitle('Distribución de ingresos y beneficios', 'Sistema activo: ' + (first ? systemName(first.systemId) : '—')) +
    '<div style="padding:8px 18px 20px"><p class="field-hint" style="margin-bottom:13px">Flujos observados con la configuración actual. No son una atribución causal de cada unidad de productividad a la automatización.</p>' + flowBar + '</div></div></div>' +
    '<div style="margin-top:14px">' + notice('Para aislar el efecto de la automatización, conserva semilla, crisis y parámetros institucionales, y compara ejecuciones con diferentes porcentajes. Los beneficios de consumidores se estudian a través de precios; esta versión aún no calcula un contrafactual causal automático.', 'warning', '◇') + '</div>';
}

function renderInequality() {
  const data = state.lastResult ? selectedResults().map(system => {
    const values = Object.fromEntries(Object.entries(system.metrics).map(([key, item]) => [key, item.mean]));
    return '<tr><td>' + nameCell(system.systemId) + '</td><td class="numeric">' + number(values.giniIncome, 3) + '</td><td class="numeric">' + number(values.giniWealth, 3) + '</td><td class="numeric">' + number(values.wageShare, 1) + '%</td><td class="numeric">' + number(values.privateCapital, 1) + '</td><td class="numeric">' + number(values.publicDividend, 1) + '</td><td class="numeric">' + number(values.wellbeing, 1) + '</td></tr>';
  }).join('') : '';
  return title({ kicker: 'DISTRIBUCIÓN / HOGARES', title: 'La media no cuenta toda la historia.', lede: 'Mide desigualdad de ingresos y patrimonio, acceso a servicios y canales de reparto bajo las mismas condiciones iniciales.' }) +
    '<div class="split">' + chartMarkup('inequality', state.chartMetric.inequality, 'Desigualdad entre hogares', 'Gini calculado con una muestra sistemática de hasta 120 hogares por periodo.') +
    '<div class="card card-pad"><div class="form-section-title"><h2>Agentes y rentas</h2><span class="tiny-label">HOGARES SIMULADOS</span></div>' +
    '<div class="mini-config"><div class="mini-cell"><small>Hogares por defecto</small><strong>' + integer(state.config.population) + '</strong></div><div class="mini-cell"><small>Fuente de renta</small><strong>Salarios + dividendos</strong></div><div class="mini-cell"><small>Impuestos</small><strong>Progresividad editable</strong></div><div class="mini-cell"><small>Patrimonio</small><strong>Ahorro + retornos</strong></div></div>' +
    '<p class="field-hint" style="margin:12px 0 0">El Gini de patrimonio no incluye vivienda, deuda privada, servicios en especie ni activos intangibles.</p></div></div>' +
    '<div class="card section-card" style="margin-top:14px">' + cardTitle('Comparación distributiva', 'Valores finales medios por semilla · rentas expresadas por persona/año') +
    (state.lastResult ? '<div class="data-table-wrap"><table><thead><tr><th>Sistema</th><th class="numeric">Gini ingresos</th><th class="numeric">Gini patrimonio</th><th class="numeric">Salarios / flujo</th><th class="numeric">Capital privado / persona</th><th class="numeric">Dividendo público / persona</th><th class="numeric">Bienestar</th></tr></thead><tbody>' + data + '</tbody></table></div>' : emptyResults()) + '</div>';
}

function renderPlanner() {
  const planner = resultSystem('ai-planning');
  const last = latestRow(planner);
  const metrics = last ? [
    ['Cobertura esencial', number(last.essentialAccess, 1) + '%'],
    ['Recursos remanentes', number(last.resources, 1) + '%'],
    ['Variación de precios', number(last.inflation, 2) + '%'],
    ['Información activa', state.config.plannerMode === 'perfect' ? 'actual perfecta' : number(policyValue(systemFor('ai-planning'), 'infoQuality') * 100, 0) + '%']
  ].map(item => '<div class="metric-card"><small>' + item[0] + '</small><strong>' + item[1] + '</strong></div>').join('') :
    '<div class="empty-state"><strong>Planificador sin ejecución</strong><p>Ejecuta el sistema C para ver resultados bajo esta configuración.</p></div>';
  const weights = [
    ['needs', 'Necesidades esenciales'], ['cost', 'Coste y eficiencia'], ['emissions', 'Emisiones'], ['reliability', 'Continuidad de suministros']
  ].map(([key, label]) => '<div class="policy-control"><label for="planner-' + key + '">' + label + ' <output data-planner-value="' + key + '">' + number(state.config.plannerWeights[key], 2) + '</output></label><input id="planner-' + key + '" type="range" min="0" max="1" step="0.05" value="' + state.config.plannerWeights[key] + '" data-planner-weight="' + key + '"></div>').join('');
  return title({ kicker: 'COORDINACIÓN / PLANIFICACIÓN', title: 'Planificar también tiene supuestos.', lede: 'Contrasta precisión de la información y prioridades del planificador sin asumir conocimiento perfecto del futuro ni optimalidad automática.' }) +
    '<div class="split"><div class="card card-pad"><div class="form-section-title"><h2>Información disponible</h2><span class="tiny-label">SISTEMA C</span></div>' +
    '<div class="field"><label for="planner-mode-page">Escenario informativo</label><select id="planner-mode-page" data-config="plannerMode"><option value="imperfect" ' + (state.config.plannerMode === 'imperfect' ? 'selected' : '') + '>Imperfecta · retrasos y error</option><option value="perfect" ' + (state.config.plannerMode === 'perfect' ? 'selected' : '') + '>Actual perfecta · sin conocer el futuro</option></select></div>' +
    '<div style="margin-top:13px">' + policySlider(systemFor('ai-planning'), 'infoQuality', 'Calidad de informes y transmisión') + '</div>' +
    '<p class="field-hint" style="margin:13px 0 0">El modo “actual perfecta” elimina el error de medición presente. La economía sigue sujeta a perturbaciones futuras no conocidas.</p></div>' +
    '<div class="card section-card">' + cardTitle('Estado del sistema planificado', 'Resultados del último horizonte') + '<div class="metric-card-row" style="padding:4px 15px 15px">' + metrics + '</div></div></div>' +
    '<div class="card card-pad" style="margin-top:14px"><div class="form-section-title"><h2>Prioridades de asignación</h2><span class="tiny-label">HEURÍSTICA V0.1</span></div><div class="policy-grid">' + weights + '</div>' +
    '<p class="field-hint" style="margin:12px 0 0">Los pesos alteran ligeramente las previsiones sectoriales del planificador. No son un solver lineal: la versión actual usa reglas de previsión y no resuelve un óptimo matemático global.</p></div>' +
    '<div class="split" style="margin-top:14px">' + chartMarkup('planner', 'realGdp', 'Producción real', 'La línea del sistema central se compara con las demás economías.') +
    '<div class="card card-pad"><div class="form-section-title"><h2>Qué observa el motor</h2></div><div class="accordion"><details open><summary>Inventarios y capacidades</summary><p>Disponibilidad productiva, existencias y solicitudes por sector alimentan la previsión. El modo imperfecto reduce la calidad de los informes.</p></details><details class="accordion"><summary>Limitaciones técnicas</summary><p>No se invoca un modelo generativo ni una optimización LP/MILP. La coordinación central es una regla explícita, pequeña y reproducible que sirve de base para una ampliación posterior.</p></details></div></div></div>';
}

function renderExperiments() {
  const saved = state.scenarios.length ? '<div class="history-list">' + state.scenarios.map((scenario, index) =>
    '<div class="history-item"><span class="history-icon">⌘</span><div><strong>' + htmlEscape(scenario.name) + '</strong><small>' + localDate(scenario.savedAt) + ' · ' + scenario.config.years + ' años · ' + scenario.config.runs + ' réplicas</small></div><div style="display:flex;gap:7px"><button class="button button-ghost button-small" data-action="load-scenario" data-scenario-index="' + index + '">Cargar</button><button class="icon-button" data-action="delete-scenario" data-scenario-index="' + index + '" aria-label="Eliminar">×</button></div></div>'
  ).join('') + '</div>' : '<div class="empty-state"><strong>No hay configuraciones guardadas</strong><p>Guarda una combinación de sistemas, parámetros y crisis desde la pantalla de simulación.</p><button class="button button-ghost button-small" data-page="simulation">Ir a simulación</button></div>';
  const runs = state.history.length ? '<div class="history-list">' + state.history.map(item =>
    '<div class="history-item"><span class="history-icon">◷</span><div><strong>' + htmlEscape(item.label || 'Comparación económica') + '</strong><small>' + localDate(item.createdAt) + ' · ' + item.config.population + ' hogares · ' + item.config.runs + ' réplicas · semilla ' + item.config.seed + ' · motor ' + (item.version ? 'v' + htmlEscape(item.version) : 'versión anterior') + '</small></div><span class="history-stat">' + htmlEscape(item.crisisName || 'Sin crisis') + '</span></div>'
  ).join('') + '</div>' : '<div class="empty-state"><strong>Las ejecuciones aparecerán aquí</strong><p>Los resultados se guardan en el almacenamiento local de este navegador.</p></div>';
  return title({ kicker: 'INVESTIGACIÓN / EXPERIMENTOS', title: 'Guarda, repite y exporta.', lede: 'Cambia una condición cada vez, conserva la semilla y compara hipótesis. Los presets son escenarios editables, no conclusiones precargadas.' }) +
    '<div class="scenario-grid">' + scenarioCards() + '</div>' +
    '<div class="split" style="margin-top:14px"><div class="card card-pad"><div class="form-section-title"><h2>Configuraciones guardadas</h2><button class="button button-ghost button-small" data-action="save-scenario">Guardar actual</button></div>' + saved + '</div>' +
    '<div class="card card-pad"><div class="form-section-title"><h2>Historial de resultados</h2><span class="tiny-label">LOCAL</span></div>' + runs +
    '<div class="quick-options" style="margin-top:12px"><button class="quick-option" data-action="export-json"><span>Exportar última ejecución</span><span>JSON ↓</span></button><button class="quick-option" data-action="export-report"><span>Exportar informe</span><span>TXT ↓</span></button></div></div></div>' +
    '<div style="margin-top:14px">' + notice('Los resultados guardados incluyen configuración, versión del motor, semillas, trayectorias medias e intervalos entre réplicas. No se transmiten a un servidor.', 'info', '◎') + '</div>';
}

const PARAMETERS = [
  ['automation', 'Automatización', '% de tareas', '0–95%', 'Supuesto de sustitución de horas y aumento de capacidad.', 'Alta'],
  ['tax', 'Impuesto efectivo', 'fracción de ingreso', '0–55%', 'Regla fiscal institucional por sistema.', 'Alta'],
  ['guarantee', 'Cobertura esencial', 'fracción objetivo', '0–100%', 'Objetivo de provisión sujeto al presupuesto fiscal.', 'Muy alta'],
  ['reinvest', 'Reinversión', 'fracción de beneficio', '0–100%', 'Porción de beneficios disponible para inversión.', 'Alta'],
  ['publicOwnership', 'Propiedad pública', 'fracción de activos', '0–100%', 'Supuesto de propiedad colectiva por sistema.', 'Alta'],
  ['coordination', 'Coordinación', 'índice', '0–100%', 'Modula capacidad de coordinar respuestas.', 'Muy alta'],
  ['infoQuality', 'Calidad informativa', 'índice', '0–100%', 'Precisión de observación y transmisión del sistema.', 'Muy alta'],
  ['transfer', 'Transferencias', 'fracción del PIB previsto', '0–25%', 'Objetivo de transferencias monetarias sujeto a ingresos y deuda.', 'Muy alta'],
  ['cleanInvestment', 'Inversión limpia', 'índice de asignación', '0–100%', 'Acelera el supuesto de transición a energía limpia.', 'Alta'],
  ['competition', 'Competencia', 'índice', '0–100%', 'Modula entrada, autonomía y capacidad de adaptación.', 'Muy alta']
];
function renderModel() {
  const parameters = PARAMETERS.map(item => '<tr><td>' + item[1] + '</td><td>' + item[2] + '</td><td>' + item[3] + '</td><td>' + item[4] + '</td><td>' + item[5] + '</td></tr>').join('');
  const sectors = SECTORS.map(sector => '<tr><td>' + sector.name + '</td><td>' + sector.base + ' unidades por persona/año</td><td>' + (sector.essential ? 'Sí' : 'No') + '</td><td>' + sector.labor + ' h/unidad antes de automatizar</td></tr>').join('');
  return title({ kicker: 'MÉTODOS / TRANSPARENCIA', title: 'Abre las fórmulas y los supuestos.', lede: 'La versión 0.1 es un modelo económico computacional didáctico y experimental. Distingue reglas programadas, evidencia bibliográfica y resultados generados por el simulador.' }) +
    notice('<strong>Estado de validación:</strong> no hay calibración con OCDE, Eurostat, Penn World Table ni cuentas nacionales. Los parámetros iniciales y las unidades son ficticios; las pruebas locales verifican reproducibilidad y coherencia básica, no validez empírica.', 'warning', '◇') +
    '<div class="card card-pad" style="margin-top:14px"><div class="form-section-title"><h2>Reglas principales</h2><span class="tiny-label">DOCUMENTACIÓN DEL MOTOR</span></div>' +
    '<details class="accordion" open><summary>Producción y recursos</summary><p>Cada sector tiene capacidad finita, productividad e insumos físicos por unidad. La producción queda limitada por capacidad empresarial, horas humanas, electricidad interna y disponibilidad de agua, metales, combustible, silicio y suelo. Cuando falta un insumo, se reduce la producción antes de registrar su uso.</p><div class="formula">stock inicial + regeneración = uso productivo y doméstico + stock final + excedente</div><p>El agua doméstica tiene prioridad frente al uso productivo. JSON y CSV incluyen apertura, regeneración, uso, cierre y error por recurso y año.</p></details>' +
    '<details class="accordion"><summary>Precios, demanda y producción vendida</summary><p>Los hogares distribuyen su presupuesto entre sectores usando una cesta inicial. Precios ajustan parcialmente según la brecha entre demanda prevista y oferta. Consumo y ventas no pueden superar la oferta disponible.</p><div class="formula">p(t+1) = clamp[p(t) · (1 + ajuste · (demanda − oferta) / max(demanda, oferta))]</div><p>La velocidad de ajuste depende de la fuerza de mercado; los sistemas planificados conservan señales de escasez con menor ajuste de precio.</p></details>' +
    '<details class="accordion"><summary>Trabajo e ingresos</summary><p>El trabajo requerido por unidad se reduce por automatización. La población activa es 66% y la jornada de referencia 1.600 horas anuales. Salarios, dividendos cooperativos, rendimientos privados, transferencias e impuestos actualizan ingresos y patrimonio de los hogares.</p><div class="formula">horas requeridas = Σ producción sectorial × horas base × (1 − 0,84 × automatización)</div><p>El impuesto usa una tasa explícita y una progresividad proporcional al ingreso relativo. No hay migración, desempleo estructural endógeno avanzado ni crédito privado.</p></details>' +
    '<details class="accordion"><summary>Presupuesto público</summary><p>Transferencias, compras esenciales, inversión verde e intereses se comparan con ingresos, tesorería y espacio de deuda. Si el límite de deuda se alcanza, el exceso aparece como atrasos. Los pasivos netos incluyen deuda y atrasos menos tesorería.</p><div class="formula">variación de pasivos públicos netos = gasto público − ingresos públicos</div></details>' +
    '<details class="accordion"><summary>Balances monetarios auditables</summary><p>Los hogares cierran ingresos, impuestos, compras y riqueza. Las empresas cierran ventas, salarios, insumos, mantenimiento, inversión, impuestos, dividendos y subvenciones verdes; una posición neta negativa queda registrada como deuda empresarial. El gasto de recursos y mantenimiento se acumula en una cuenta de proveedores simplificada.</p><div class="formula">riqueza final = riqueza inicial + ingresos − impuestos − consumo</div><p>La rentabilidad automática del ahorro se eliminó. Los intereses públicos se registran tanto como gasto como ingreso de los hogares. El JSON incluye los errores de balance por agente y periodo. No hay mercado bancario, acreedores activos ni interés sobre deuda empresarial.</p></details>' +
    '<details class="accordion"><summary>Monte Carlo e incertidumbre</summary><p>Cada réplica usa una semilla. Los seis sistemas comparten la misma economía inicial y la misma secuencia de perturbaciones exógenas para reducir ruido de comparación. La interfaz informa media, mediana, desviación estándar y percentiles p05–p95 de resultados finales.</p></details>' +
    '</div>' +
    '<div class="card section-card" style="margin-top:14px">' + cardTitle('Parámetros institucionales visibles', 'Rangos editables en la sección Sistemas · los valores son hipótesis experimentales') +
    '<div class="data-table-wrap"><table class="parameter-table"><thead><tr><th>Parámetro</th><th>Unidad</th><th>Rango</th><th>Justificación / rol</th><th>Incertidumbre</th></tr></thead><tbody>' + parameters + '</tbody></table></div></div>' +
    '<div class="card section-card" style="margin-top:14px">' + cardTitle('Sectores y necesidades iniciales', 'Escala abstracta por persona y año · sin correspondencia con una moneda real') +
    '<div class="data-table-wrap"><table><thead><tr><th>Sector</th><th>Demanda base supuesta</th><th>Esencial</th><th>Horas humanas / unidad</th></tr></thead><tbody>' + sectors + '</tbody></table></div></div>' +
    '<div class="split" style="margin-top:14px"><div class="card card-pad bibliography"><div class="form-section-title"><h2>Referencias académicas</h2><span class="tiny-label">PUNTOS DE PARTIDA</span></div><div class="accordion">' +
    '<details open><summary>Economías basadas en agentes</summary><p>Dosi, G., Fagiolo, G. & Roventini, A. (2013). “Agent-based macroeconomics: A baseline model”. <em>Journal of Economic Behavior & Organization</em>, 86, 102–120. Inspira la interacción micro-macro y la posibilidad de desequilibrio. <a href="https://doi.org/10.1016/j.jebo.2012.12.021" target="_blank" rel="noreferrer">DOI ↗</a></p><p>Tieleman, S. et al. (2022). “Towards a Validation Methodology for Macroeconomic Agent-Based Models”. <em>Computational Economics</em>. Referencia para separar validación de mecanismos y calibración empírica. <a href="https://doi.org/10.1007/s10614-021-10191-w" target="_blank" rel="noreferrer">DOI ↗</a></p></details>' +
    '<details><summary>Conocimiento disperso y precios</summary><p>Hayek, F. A. (1945). “The Use of Knowledge in Society”. <em>American Economic Review</em>, 35(4), 519–530. Marco del problema del conocimiento local; inspira las señales de precios e información imperfecta. <a href="https://www.jstor.org/stable/1809376" target="_blank" rel="noreferrer">JSTOR ↗</a></p><p>Lange, O. (1936). “On the Economic Theory of Socialism: Part One”. <em>Review of Economic Studies</em>, 4(1), 53–71. Referencia al debate sobre ajuste de precios y propiedad social. <a href="https://doi.org/10.2307/2967660" target="_blank" rel="noreferrer">DOI ↗</a></p></details>' +
    '<details><summary>Gobernanza policéntrica</summary><p>Ostrom, E. (2010). “Beyond Markets and States: Polycentric Governance of Complex Economic Systems”. <em>American Economic Review</em>, 100(3), 641–672. Inspira la variante de múltiples centros autónomos; la simulación aún no implementa negociación multiagente. <a href="https://doi.org/10.1257/aer.100.3.641" target="_blank" rel="noreferrer">DOI ↗</a></p></details>' +
    '<details><summary>Optimización económica asistida por IA</summary><p>Zheng, S. et al. (2022). “The AI Economist: Taxation Policy Design via Two-Level Deep Multiagent Reinforcement Learning”. <em>Science Advances</em>, 8(18). Referencia para diseño de políticas con agentes y planificador; este proyecto no implementa aprendizaje por refuerzo. <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9067926/" target="_blank" rel="noreferrer">Artículo ↗</a></p></details>' +
    '</div></div><div class="card card-pad"><div class="form-section-title"><h2>Alcance de la versión</h2><span class="tiny-label">V' + ENGINE_VERSION + '</span></div><div class="accordion"><details open><summary>Implementado</summary><ul><li>Seis familias institucionales sobre un motor común.</li><li>Hogares y empresas con estados individuales simplificados.</li><li>Diez sectores, diez recursos, capacidad, precios, salarios, reservas finitas y balances físicos y monetarios comprobables.</li><li>Automatización, crisis parametrizadas, semillas pareadas, Monte Carlo e índices sociales editables.</li><li>Exportación CSV, JSON e informe TXT; historial local en navegador.</li></ul></details><details><summary>Limitaciones actuales</summary><ul><li>Sin bancos ni mercado de crédito privado; la deuda empresarial queda como pasivo simplificado sin intereses ni conducta de acreedores. Sin política monetaria, comercio exterior ni dinámica demográfica.</li><li>Sin matriz input-output nacional ni calibración histórica; coeficientes sectoriales supuestos.</li><li>El planificador central es una heurística auditable, no un solver LP/MILP ni una IA omnisciente.</li><li>La variante policéntrica no incluye aún protocolo de negociación; se aproxima con coordinación y autonomía.</li><li>Los datos no justifican inferencias causales sobre países reales.</li></ul></details></div></div></div>';
}

function renderPage() {
  const root = document.getElementById('content');
  const pageRenderers = {
    overview: renderOverview, simulation: renderSimulation, comparison: renderComparison, systems: renderSystems,
    resources: renderResources, automation: renderAutomation, inequality: renderInequality,
    planner: renderPlanner, experiments: renderExperiments, model: renderModel
  };
  root.innerHTML = (pageRenderers[state.page] || renderOverview)();
  document.getElementById('page-breadcrumb').textContent = PAGES[state.page] || PAGES.overview;
  document.getElementById('seed-chip').innerHTML = 'SEMILLA <b>' + state.config.seed + '</b>';
  document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.page === state.page));
  document.querySelectorAll('select[data-config="runs"]').forEach(select => { select.value = String(state.config.runs); });
  drawAllCharts();
}

function drawAllCharts() {
  if (!state.lastResult) return;
  document.querySelectorAll('canvas[data-chart]').forEach(canvas => {
    const panel = canvas.dataset.chart;
    const metric = canvas.dataset.metric || state.chartMetric[panel] || 'realGdp';
    drawLineChart(canvas, { ...state.lastResult, systems: selectedResults() }, metric, state.config.priorities);
  });
}

function setPage(page) {
  if (!PAGES[page]) return;
  state.page = page;
  renderPage();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyScenario(id) {
  const scenario = SCENARIOS.find(item => item.id === id);
  if (!scenario) return;
  state.activeScenario = id;
  state.config.automation = scenario.automation;
  state.config.crisis.type = scenario.type;
  state.config.crisis.year = Math.min(state.config.years - 1, 24);
  state.config.crisis.severity = scenario.severity;
  state.config.scenarioName = scenario.title;
  persist();
  renderPage();
  toast('Escenario cargado: ' + scenario.title);
}

function updateConfig(key, rawValue, scale) {
  let value = rawValue;
  if (key === 'crisis.year') value = Number(rawValue) - 1;
  else if (key === 'automation' || key === 'crisis.severity') value = Number(rawValue) / 100;
  else if (['years', 'population', 'firms', 'runs', 'seed'].includes(key)) value = Number(rawValue);
  else if (key.startsWith('crisis.')) value = rawValue;
  else if (key === 'plannerMode') value = rawValue;
  if (key.startsWith('crisis.')) state.config.crisis[key.split('.')[1]] = value;
  else state.config[key] = value;
  if (!['seed'].includes(key)) state.config.scenarioName = 'Escenario personalizado';
  persist();
  const output = document.querySelector('[data-range-value="' + key + '"]');
  if (output) output.textContent = key === 'automation' || key === 'crisis.severity' ? Math.round(Number(rawValue)) + '%' : rawValue;
  if (key === 'seed') document.getElementById('seed-chip').innerHTML = 'SEMILLA <b>' + value + '</b>';
}

function updatePolicy(key, rawValue) {
  const [systemId, parameter] = key.split(':');
  state.config.overrides[systemId] = state.config.overrides[systemId] || {};
  state.config.overrides[systemId][parameter] = Number(rawValue) / 100;
  const output = document.querySelector('[data-policy-value="' + key + '"]');
  if (output) output.textContent = Math.round(Number(rawValue)) + '%';
  persist();
}
function updatePriority(key, value) {
  state.config.priorities[key] = Number(value);
  const output = document.querySelector('[data-priority-value="' + key + '"]');
  if (output) output.textContent = number(value, 1);
  drawAllCharts();
  updateScoreDisplays();
  persist();
}
function updatePlannerWeight(key, value) {
  state.config.plannerWeights[key] = Number(value);
  const output = document.querySelector('[data-planner-value="' + key + '"]');
  if (output) output.textContent = number(value, 2);
  persist();
}
function updateScoreDisplays() {
  document.querySelectorAll('[data-system-score]').forEach(element => {
    const system = resultSystem(element.dataset.systemScore);
    element.textContent = number(weightedForSystem(system), 1);
  });
}

function exportFile(filename, content, type) {
  if (!state.lastResult) { toast('Ejecuta una simulación antes de exportar.', true); return; }
  const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function updateProgress(progress) {
  state.progress = progress;
  const fill = document.getElementById('progress-fill');
  if (fill) fill.style.width = (progress.total ? progress.completed / progress.total * 100 : 0) + '%';
  const numbers = document.getElementById('progress-numbers');
  if (numbers) numbers.textContent = progress.completed + ' / ' + progress.total;
  const status = document.getElementById('progress-status');
  if (status) status.textContent = 'Ejecutando ' + progress.system + ' · réplica ' + progress.run;
}

async function startSimulation() {
  if (state.running) return;
  const systems = SYSTEMS.filter(system => state.selected.includes(system.id));
  if (!systems.length) { toast('Selecciona al menos un sistema económico.', true); return; }
  state.running = true;
  state.controller = new AbortController();
  state.progress = { completed: 0, total: state.config.runs * systems.length, system: '', run: 0 };
  renderPage();
  toast('Simulación iniciada · ' + systems.length + ' sistemas · ' + state.config.runs + ' réplica(s).');
  try {
    const result = await runExperiment(structuredClone(state.config), systems, {
      signal: state.controller.signal,
      onProgress: updateProgress
    });
    state.lastResult = result;
    const saved = {
      createdAt: result.createdAt,
      version: result.version,
      config: result.config,
      label: result.config.scenarioName || 'Comparación económica',
      crisisName: CRISIS_NAMES[result.config.crisis.type] || 'Sin crisis',
      systems: result.systems.map(system => ({ id: system.systemId, score: weightedForSystem(system), realGdp: systemMean(system, 'realGdp') }))
    };
    state.history.unshift(saved);
    state.history = state.history.slice(0, 8);
    persist();
    toast('Simulación terminada · resultados reproducibles guardados en este dispositivo.');
  } catch (error) {
    if (error && error.name === 'AbortError') toast('La ejecución se canceló.');
    else {
      console.error(error);
      toast('No se pudo completar la simulación: ' + (error.message || 'error del motor'), true);
    }
  } finally {
    state.running = false;
    state.controller = null;
    renderPage();
  }
}

function saveScenario() {
  const item = {
    name: state.config.scenarioName || 'Configuración ' + (state.scenarios.length + 1),
    savedAt: new Date().toISOString(),
    config: structuredClone(state.config),
    selected: [...state.selected]
  };
  state.scenarios.unshift(item);
  state.scenarios = state.scenarios.slice(0, 12);
  persist();
  toast('Configuración guardada en este navegador.');
  renderPage();
}

function executeAction(action, target) {
  if (action === 'run') { startSimulation(); return; }
  if (action === 'cancel') { if (state.controller) state.controller.abort(); return; }
  if (action === 'export-csv') { if (!state.lastResult) { toast('Ejecuta una simulación antes de exportar.', true); return; } exportFile('economic-systems-lab.csv', resultToCsv(state.lastResult), 'text/csv;charset=utf-8'); return; }
  if (action === 'export-json') { if (!state.lastResult) { toast('Ejecuta una simulación antes de exportar.', true); return; } exportFile('economic-systems-lab.json', JSON.stringify(state.lastResult, null, 2), 'application/json;charset=utf-8'); return; }
  if (action === 'export-report') { if (!state.lastResult) { toast('Ejecuta una simulación antes de exportar.', true); return; } exportFile('informe-economic-systems-lab.txt', resultToReport(state.lastResult), 'text/plain;charset=utf-8'); return; }
  if (action === 'save-scenario') { saveScenario(); return; }
  if (action === 'load-scenario') {
    const item = state.scenarios[Number(target.dataset.scenarioIndex)];
    if (!item) return;
    state.config = mergeConfig(item.config);
    state.selected = item.selected || DEFAULT_SELECTED.slice();
    state.activeScenario = '';
    persist();
    renderPage();
    toast('Configuración cargada: ' + item.name);
    return;
  }
  if (action === 'delete-scenario') {
    state.scenarios.splice(Number(target.dataset.scenarioIndex), 1);
    persist();
    renderPage();
    toast('Configuración eliminada.');
  }
}

document.addEventListener('click', event => {
  const pageButton = event.target.closest('[data-page], [data-page-link]');
  if (pageButton) {
    event.preventDefault();
    setPage(pageButton.dataset.page || pageButton.dataset.pageLink);
    return;
  }
  const scenario = event.target.closest('[data-scenario]');
  if (scenario) { applyScenario(scenario.dataset.scenario); return; }
  const action = event.target.closest('[data-action]');
  if (action) { executeAction(action.dataset.action, action); return; }
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target.dataset.config) updateConfig(target.dataset.config, target.value, target.dataset.scale);
  if (target.dataset.policy) updatePolicy(target.dataset.policy, target.value);
  if (target.dataset.priority) updatePriority(target.dataset.priority, target.value);
  if (target.dataset.plannerWeight) updatePlannerWeight(target.dataset.plannerWeight, target.value);
});

document.addEventListener('change', event => {
  const target = event.target;
  if (target.dataset.systemSelect) {
    if (target.checked) {
      if (!state.selected.includes(target.dataset.systemSelect)) state.selected.push(target.dataset.systemSelect);
    } else state.selected = state.selected.filter(id => id !== target.dataset.systemSelect);
    persist();
    renderPage();
    return;
  }
  if (target.dataset.chartPicker) {
    state.chartMetric[target.dataset.chartPicker] = target.value;
    const canvas = document.querySelector('canvas[data-chart="' + target.dataset.chartPicker + '"]');
    if (canvas) { canvas.dataset.metric = target.value; drawLineChart(canvas, { ...state.lastResult, systems: selectedResults() }, target.value, state.config.priorities); }
    return;
  }
  if (target.dataset.config && target.type === 'select-one') {
    updateConfig(target.dataset.config, target.value, target.dataset.scale);
    if (target.dataset.config === 'plannerMode' || target.dataset.config === 'crisis.type') renderPage();
    return;
  }
  if (target.dataset.priority) { renderPage(); return; }
  if (target.dataset.plannerWeight) { renderPage(); return; }
  if (target.dataset.policy) { renderPage(); return; }
  if (target.dataset.config && target.type === 'number') {
    updateConfig(target.dataset.config, target.value, target.dataset.scale);
    if (['years', 'population', 'firms', 'runs', 'seed'].includes(target.dataset.config)) renderPage();
  }
});

window.addEventListener('resize', () => drawAllCharts());
renderPage();
