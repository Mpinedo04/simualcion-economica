import { SYSTEMS, SECTORS, RESOURCES } from './systems/catalog.js';
import { ARCHETYPES, getArchetype } from './systems/archetypes.js';
import { LAB_EVENTS } from './core/events.js';
import { METRIC_CATALOG } from './core/metrics.js';
import { resultToCsv, resultToReport, ENGINE_VERSION } from './core/experiment.js';
import { CHART_METRICS, drawLineChart, drawSparkline, drawAgePyramid, renderLegend, weightedScore } from './ui/charts.js';
import { drawLivingMap, hitTestRegion } from './ui/map.js';
import { renderChronicle, renderInspector } from './ui/inspector.js';
import { renderGovernorPanel } from './ui/governor.js';

const STORAGE_KEY = 'economic-systems-lab-v1';
const PAGES = {
  observatory: '6 MUNDOS EN PARALELO',
  society: 'ZOOM DE SOCIEDAD VIVA',
  comparison: 'COMPARADOR EN VIVO',
  setup: 'SOCIEDAD INICIAL',
  experiments: 'EXPERIMENTOS Y EXPORTACIÓN',
  model: 'MODELO Y METODOLOGÍA'
};

const PRIORITIES = [
  ['production', 'Producción'],
  ['wellbeing', 'Bienestar'],
  ['equality', 'Igualdad'],
  ['freedom', 'Libertad'],
  ['resilience', 'Resiliencia'],
  ['sustainability', 'Sostenibilidad'],
  ['cohesion', 'Cohesión social'],
  ['innovation', 'Innovación']
];

const DEFAULT_CONFIG = {
  archetypeId: 'mature-industrial',
  population: 1000,
  firms: 50,
  seed: 20261104,
  plannerMode: 'imperfect',
  governorSystemId: '',
  initialOverrides: {},
  overrides: {},
  priorities: { production: 1.0, wellbeing: 1.35, equality: 1.25, freedom: 0.9, resilience: 1.1, sustainability: 1.2, cohesion: 1.15, innovation: 1.0 },
  batchYears: 25,
  batchRuns: 5,
  batchCrisis: { type: 'none', year: 8, severity: 0.65 }
};

function loadSaved() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}

const saved = loadSaved();
const state = {
  page: 'observatory',
  config: {
    ...DEFAULT_CONFIG,
    ...(saved.config || {}),
    priorities: { ...DEFAULT_CONFIG.priorities, ...((saved.config && saved.config.priorities) || {}) },
    batchCrisis: { ...DEFAULT_CONFIG.batchCrisis, ...((saved.config && saved.config.batchCrisis) || {}) },
    initialOverrides: (saved.config && saved.config.initialOverrides) || {}
  },
  selected: Array.isArray(saved.selected) && saved.selected.length ? saved.selected : SYSTEMS.map(s => s.id),
  focusedSystemId: 'free-market',
  selectedRegionIdx: null,
  inspectorTab: 'regions',
  newsFilter: 'all',
  compareMetric: 'realGdp',
  sparkMetric: 'realGdp',
  quarter: 1,
  year: 1,
  qInYear: 1,
  playing: false,
  speed: 4,
  activeShock: null,
  snapshots: new Map(),   // systemId -> snapshot
  histories: new Map(),   // systemId -> compactRow[]
  inspection: null,       // deep inspection for focusedSystemId
  batchRunning: false,
  batchProgress: { completed: 0, total: 0, run: 0, system: '' },
  batchResult: null
};

function persistConfig() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ config: state.config, selected: state.selected }));
  } catch { /* ignore quota errors */ }
}

// =========================================================================
// WEB WORKER CONNECTION
// =========================================================================
const worker = new Worker('/src/worker/sim-worker.js', { type: 'module' });

worker.onmessage = event => {
  const msg = event.data || {};
  switch (msg.type) {
    case 'STATE_INIT':
      state.quarter = msg.quarter;
      state.year = msg.year;
      state.qInYear = msg.qInYear;
      state.playing = msg.playing;
      state.speed = msg.speed;
      state.activeShock = null;
      state.snapshots.clear();
      state.histories.clear();
      for (const snap of msg.snapshots) state.snapshots.set(snap.systemId, snap);
      for (const [id, arr] of Object.entries(msg.histories || {})) state.histories.set(id, arr);
      state.inspection = msg.inspection;
      updateChrome();
      renderPage();
      break;

    case 'TICK':
      state.quarter = msg.quarter;
      state.year = msg.year;
      state.qInYear = msg.qInYear;
      state.playing = msg.playing;
      state.activeShock = msg.activeShock || null;
      for (const snap of msg.snapshots) {
        state.snapshots.set(snap.systemId, snap);
        const arr = state.histories.get(snap.systemId) || [];
        arr.push(snap.row);
        if (arr.length > 400) arr.shift();
        state.histories.set(snap.systemId, arr);
      }
      if (msg.inspection) state.inspection = msg.inspection;
      updateChrome();
      if (state.page === 'observatory' || state.page === 'society' || state.page === 'comparison') {
        renderPage();
      }
      break;

    case 'STATUS':
      state.playing = msg.playing;
      state.speed = msg.speed;
      updateChrome();
      break;

    case 'INSPECTION':
      state.inspection = msg.inspection;
      if (state.page === 'society') renderPage();
      break;

    case 'WORLD_UPDATED':
      if (msg.snapshot) state.snapshots.set(msg.snapshot.systemId, msg.snapshot);
      if (msg.inspection) state.inspection = msg.inspection;
      renderPage();
      break;

    case 'SHOCK_SCHEDULED':
      state.activeShock = msg.activeShock;
      toast('Evento de laboratorio activado en los 6 mundos (' + (LAB_EVENTS.find(e => e.id === msg.activeShock.type)?.name || msg.activeShock.type) + ').');
      break;

    case 'BATCH_PROGRESS':
      state.batchProgress = msg.progress;
      updateBatchProgress();
      break;

    case 'BATCH_DONE':
      state.batchRunning = false;
      state.batchResult = msg.result;
      toast('Experimento en lote completado (' + msg.result.config.runs + ' réplicas × ' + msg.result.systems.length + ' sistemas).');
      if (state.page === 'experiments') renderPage();
      break;

    case 'BATCH_CANCELLED':
      state.batchRunning = false;
      toast('Experimento cancelado.');
      if (state.page === 'experiments') renderPage();
      break;

    case 'ERROR':
      state.batchRunning = false;
      toast('Error del motor: ' + msg.message, true);
      break;
  }
};

function initSimulation() {
  persistConfig();
  worker.postMessage({
    type: 'INIT_WORLDS',
    config: { ...state.config, selected: state.selected }
  });
}

// =========================================================================
// HELPERS
// =========================================================================
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fmt(v, d = 1) {
  return Number.isFinite(Number(v)) ? Number(v).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
}
function intFmt(v) {
  return Number.isFinite(Number(v)) ? Math.round(Number(v)).toLocaleString('es-ES') : '—';
}
function sysMeta(id) { return SYSTEMS.find(s => s.id === id) || SYSTEMS[0]; }
function toast(message, isError = false) {
  const region = document.getElementById('toast-region');
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = message;
  region.append(el);
  setTimeout(() => el.remove(), 4200);
}
function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function updateChrome() {
  const arch = getArchetype(state.config.archetypeId);
  const archEl = document.getElementById('sidebar-archetype-name');
  if (archEl) archEl.textContent = arch.name;

  const crumb = document.getElementById('page-breadcrumb');
  if (crumb) crumb.textContent = PAGES[state.page] || 'OBSERVATORIO';

  const clock = document.getElementById('live-clock');
  const clockLabel = document.getElementById('clock-label');
  const clockStatus = document.getElementById('clock-status');
  const clockDot = document.getElementById('clock-dot');
  const sideDot = document.getElementById('sidebar-live-dot');
  const playBtn = document.getElementById('btn-play-toggle');

  if (clockLabel) clockLabel.textContent = `AÑO ${state.year} · T${state.qInYear}`;
  if (clockStatus) clockStatus.textContent = state.playing ? `EN VIVO · ${state.speed}x` : 'PAUSADO';
  if (clock) clock.classList.toggle('running', state.playing);
  if (clockDot) clockDot.classList.toggle('paused', !state.playing);
  if (sideDot) sideDot.classList.toggle('paused', !state.playing);
  if (playBtn) playBtn.textContent = state.playing ? '❚❚ Pausar' : '▷ Iniciar';

  document.querySelectorAll('.speed-btn').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.speed) === state.speed);
  });
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === state.page);
  });
}

// =========================================================================
// VIEW 1: OBSERVATORIO VIVO (6 MUNDOS EN PARALELO)
// =========================================================================
function renderObservatory() {
  const arch = getArchetype(state.config.archetypeId);
  const activeIds = state.selected.filter(id => state.snapshots.has(id));
  const sparkOptions = [
    ['realGdp', 'PIB real'],
    ['wellbeing', 'Bienestar'],
    ['unemployment', 'Desempleo'],
    ['automationRate', 'Automatización'],
    ['giniIncome', 'Gini ingresos'],
    ['debtRatio', 'Deuda pública'],
    ['socialCohesion', 'Cohesión']
  ].map(([k, lbl]) => `<option value="${k}" ${state.sparkMetric === k ? 'selected' : ''}>Curva: ${lbl}</option>`).join('');

  const cards = activeIds.map(id => {
    const meta = sysMeta(id);
    const snap = state.snapshots.get(id);
    const r = snap.row;
    const latest = (snap.latestNews && snap.latestNews[0]) || null;
    const alerts = (snap.alerts || []).map(a => `<span class="mini-badge ${a.type === 'critical' ? 'danger' : 'warn'}">${esc(a.label)}</span>`).join('');
    const govBadge = snap.governedByUser ? '<span class="mini-badge warn">INTERVENIDO</span>' : '<span class="mini-badge ok">AUTÓNOMO</span>';

    return `
      <article class="world-card" style="--model-color:${meta.color}">
        <div class="world-card-head">
          <div class="world-title">
            <span class="world-icon">${meta.icon}</span>
            <div>
              <h3>${esc(meta.name)}</h3>
              <small>${esc(meta.short)} · ${r.companiesActive} emp · ${r.population} hog</small>
            </div>
          </div>
          ${govBadge}
        </div>
        <div class="world-metrics">
          <div class="wm-cell"><small>PIB real</small><strong>${fmt(r.realGdp, 0)}</strong></div>
          <div class="wm-cell"><small>Bienestar</small><strong>${fmt(r.wellbeing, 1)}</strong></div>
          <div class="wm-cell"><small>Paro</small><strong class="${r.unemployment > 12 ? 'neg' : ''}">${fmt(r.unemployment, 1)}%</strong></div>
          <div class="wm-cell"><small>Gini ing.</small><strong>${fmt(r.giniIncome, 3)}</strong></div>
          <div class="wm-cell"><small>Auto.</small><strong>${fmt(r.automationRate, 1)}%</strong></div>
          <div class="wm-cell"><small>Vivienda</small><strong class="${r.rentBurden > 40 ? 'neg' : ''}">${fmt(r.rentBurden, 0)}%</strong></div>
          <div class="wm-cell"><small>Inflación</small><strong>${fmt(r.inflation, 1)}%</strong></div>
          <div class="wm-cell"><small>Deuda/PIB</small><strong class="${r.debtRatio > 130 ? 'neg' : ''}">${fmt(r.debtRatio, 0)}%</strong></div>
          <div class="wm-cell"><small>Cohesión</small><strong>${fmt(r.socialCohesion, 0)}</strong></div>
        </div>
        <div class="spark-wrap"><canvas data-spark="${id}" aria-label="Curva de ${esc(meta.name)}"></canvas></div>
        <div class="alert-strip">${alerts || '<span class="mini-badge">Sin alertas críticas</span>'}</div>
        <div class="world-headline">
          <small>${latest ? `AÑO ${latest.year} · T${latest.q} · ${esc(latest.category).toUpperCase()}` : 'CRÓNICA EMERGENTE'}</small>
          ${latest ? esc(latest.title) : 'Sociedad en evolución orgánica.'}
        </div>
        <div class="world-actions">
          <button class="button button-primary button-small" data-zoom-system="${id}">Entrar · Mapa vivo →</button>
          <button class="button button-ghost button-small" data-quick-governor="${id}">${snap.governedByUser ? 'Gobernando ⚙' : 'Gobernar'}</button>
        </div>
      </article>
    `;
  }).join('');

  return `
    <div class="page-head">
      <div>
        <p class="eyebrow">OBSERVATORIO PARALELO · ${esc(arch.short)}</p>
        <h1>Seis sociedades vivas, un mismo origen.</h1>
        <p class="lede">Todas arrancan con los mismos ciudadanos, empresas, bancos, regiones y eventos naturales. Pulsa <strong>Iniciar</strong> arriba para ver cómo evoluciona cada una o haz clic en cualquiera para explorar su mapa y tomar decisiones.</p>
      </div>
      <div class="head-actions">
        <select class="chart-select" id="spark-metric-picker">${sparkOptions}</select>
        <button class="button button-ghost button-small" data-page="setup">Cambiar arquetipo</button>
      </div>
    </div>
    ${state.activeShock ? `<div class="notice warning" style="margin-bottom:14px"><span class="notice-symbol">⚡</span><div><strong>Evento común activo:</strong> ${esc(LAB_EVENTS.find(e => e.id === state.activeShock.type)?.name || state.activeShock.type)} (${state.activeShock.remainingQuarters} trimestres restantes).</div></div>` : ''}
    <div class="worlds-grid">${cards}</div>
  `;
}

// =========================================================================
// VIEW 2: ZOOM DE SOCIEDAD (MAPA VIVO + CRÓNICA + GOBERNANTE + INSPECTOR)
// =========================================================================
function renderSocietyZoom() {
  const id = state.focusedSystemId;
  const meta = sysMeta(id);
  const snap = state.snapshots.get(id);
  if (!snap) return '<div class="empty-inline">Inicializando sociedad...</div>';
  const r = snap.row;

  const switcher = state.selected.map(sysId => {
    const m = sysMeta(sysId);
    const s = state.snapshots.get(sysId);
    return `<button class="sys-pill ${sysId === id ? 'active' : ''}" style="--pill-color:${m.color}" data-focus-system="${sysId}"><i></i>${esc(m.name)}${s && s.governedByUser ? ' ★' : ''}</button>`;
  }).join('');

  return `
    <div class="page-head" style="margin-bottom:14px">
      <div>
        <p class="eyebrow">SOCIEDAD EN DETALLE · ${esc(meta.short)} ${snap.governedByUser ? '· MODO GOBERNANTE' : ''}</p>
        <h1>${esc(meta.name)}</h1>
        <p class="lede">${esc(meta.premise)}</p>
      </div>
      <div class="head-actions">
        <button class="button button-ghost button-small" data-page="observatory">← Volver a los 6 mundos</button>
      </div>
    </div>

    <div class="system-switcher">${switcher}</div>

    <div class="kpi-grid" style="margin-bottom:15px">
      <div class="card kpi-card"><span class="kpi-label">PIB real / persona</span><strong class="kpi-value">${fmt(r.realGdp, 0)}</strong><span class="kpi-meta">crecimiento ${fmt(r.growth, 1)}% · infl. ${fmt(r.inflation, 1)}%</span></div>
      <div class="card kpi-card"><span class="kpi-label">Bienestar · Cohesión</span><strong class="kpi-value kpi-accent">${fmt(r.wellbeing, 1)}</strong><span class="kpi-meta">cohesión ${fmt(r.socialCohesion, 0)} · legitimidad ${fmt(r.legitimacy, 0)}</span></div>
      <div class="card kpi-card"><span class="kpi-label">Empleo · Automatización</span><strong class="kpi-value">${fmt(r.employment, 1)}%</strong><span class="kpi-meta">auto. emergente ${fmt(r.automationRate, 1)}% · paro ${fmt(r.unemployment, 1)}%</span></div>
      <div class="card kpi-card"><span class="kpi-label">Vivienda · Banca · Deuda</span><strong class="kpi-value">${fmt(r.rentBurden, 0)}% alq.</strong><span class="kpi-meta">tipos ${fmt(r.baseRate, 2)}% · mora ${fmt(r.bankNplRatio, 1)}% · deuda ${fmt(r.debtRatio, 0)}%</span></div>
    </div>

    <div class="zoom-grid">
      <div class="card section-card">
        <div class="card-header">
          <div>
            <h2>Mapa Regional Vivo (5 Regiones + Puerto Exterior)</h2>
            <p>Flujos comerciales, migración, estrés hídrico/vivienda y empresas activas en tiempo real.</p>
          </div>
          <span class="status-tag">AÑO ${state.year} · T${state.qInYear}</span>
        </div>
        <div style="padding:0 16px 16px">
          <div class="map-wrap"><canvas id="living-map-canvas" aria-label="Mapa interactivo de las 5 regiones"></canvas></div>
        </div>
      </div>

      <div class="card card-pad">
        <div class="form-section-title"><h2>Periódico Histórico Emergente</h2><span class="tiny-label">HECHOS REALES</span></div>
        ${renderChronicle(state.inspection ? state.inspection.chronicle : snap.latestNews, state.newsFilter)}
      </div>
    </div>

    <div style="margin-top:15px">
      ${renderGovernorPanel(snap, meta)}
    </div>

    <div class="card card-pad" style="margin-top:15px">
      <div class="form-section-title"><h2>Inspector de Agentes, Banca y Demografía</h2><span class="tiny-label">NIVEL MICRO</span></div>
      ${renderInspector(snap, state.inspection, state.inspectorTab, state.selectedRegionIdx)}
    </div>
  `;
}

// =========================================================================
// VIEW 3: COMPARADOR EN VIVO
// =========================================================================
function renderComparison() {
  const metricOptions = Object.entries(CHART_METRICS)
    .map(([k, v]) => `<option value="${k}" ${state.compareMetric === k ? 'selected' : ''}>${esc(v.label)}</option>`)
    .join('');

  const activeSeries = state.selected
    .filter(id => state.snapshots.has(id))
    .map(id => ({ systemId: id, snap: state.snapshots.get(id), score: weightedScore(state.snapshots.get(id).row, state.config.priorities) }))
    .sort((a, b) => b.score - a.score);

  const bars = activeSeries.map((item, idx) => {
    const m = sysMeta(item.systemId);
    return `
      <div class="bar-row">
        <div class="bar-label"><span class="rank-badge">${idx + 1}</span>${esc(m.name)}${item.snap.governedByUser ? ' ★' : ''}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, Math.min(100, item.score))}%;--bar-color:${m.color}"></div></div>
        <div class="bar-value">${fmt(item.score, 1)}</div>
      </div>
    `;
  }).join('');

  const weights = PRIORITIES.map(([k, lbl]) => {
    const val = Number(state.config.priorities[k] ?? 1);
    return `<div class="policy-control"><label>${lbl} <output data-priority-out="${k}">${fmt(val, 1)}</output></label><input type="range" min="0" max="3" step="0.1" value="${val}" data-priority="${k}"></div>`;
  }).join('');

  const tableRows = activeSeries.map(item => {
    const m = sysMeta(item.systemId);
    const r = item.snap.row;
    return `
      <tr>
        <td><span class="system-name-cell"><i class="system-swatch" style="background:${m.color}"></i>${esc(m.name)}${item.snap.governedByUser ? ' <span class="mini-badge warn">★</span>' : ''}</span></td>
        <td class="numeric">${fmt(r.realGdp, 0)}</td>
        <td class="numeric">${fmt(r.wellbeing, 1)}</td>
        <td class="numeric">${fmt(r.unemployment, 1)}%</td>
        <td class="numeric">${fmt(r.automationRate, 1)}%</td>
        <td class="numeric">${fmt(r.giniIncome, 3)}</td>
        <td class="numeric">${fmt(r.rentBurden, 0)}%</td>
        <td class="numeric">${fmt(r.inflation, 1)}%</td>
        <td class="numeric">${fmt(r.debtRatio, 0)}%</td>
        <td class="numeric">${fmt(r.tradeBalanceRatio, 1)}%</td>
        <td class="numeric">${fmt(r.socialCohesion, 0)}</td>
        <td class="numeric">${fmt(r.resources, 0)}%</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="page-head">
      <div>
        <p class="eyebrow">COMPARACIÓN SINCRONIZADA · AÑO ${state.year} T${state.qInYear}</p>
        <h1>Cómo diverge una misma sociedad.</h1>
        <p class="lede">Todas las curvas se actualizan en vivo conforme avanza el reloj. Los pesos de prioridades solo cambian la lectura del índice resumen, nunca alteran el motor.</p>
      </div>
    </div>

    <div class="split">
      <div class="card section-card">
        <div class="card-header">
          <div><h2>Trayectoria comparada en vivo</h2><p>${esc(CHART_METRICS[state.compareMetric]?.unit || '')}</p></div>
          <select class="chart-select" id="compare-metric-picker">${metricOptions}</select>
        </div>
        <div class="chart-legend">${renderLegend(activeSeries)}</div>
        <div class="chart-wrap"><canvas id="live-compare-chart" aria-label="Gráfico comparativo en vivo"></canvas></div>
      </div>

      <div class="card section-card">
        <div class="card-header"><div><h2>Lectura según prioridades</h2><p>Índice compuesto 0–100 · no es un ranking universal</p></div></div>
        <div class="comparison-bars">${bars}</div>
      </div>
    </div>

    <div class="card card-pad" style="margin-top:14px">
      <div class="form-section-title"><h2>Prioridades sociales (pesos del índice)</h2><span class="tiny-label">REPONDERA EN VIVO</span></div>
      <div class="policy-grid">${weights}</div>
    </div>

    <div class="card section-card" style="margin-top:14px">
      <div class="card-header"><div><h2>Tabla instantánea de los 6 sistemas</h2><p>Estado actual del trimestre ${state.quarter}</p></div></div>
      <div class="data-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sistema</th><th class="numeric">PIB real</th><th class="numeric">Bienestar</th><th class="numeric">Paro</th>
              <th class="numeric">Auto.</th><th class="numeric">Gini ing.</th><th class="numeric">Alquiler</th>
              <th class="numeric">Inflación</th><th class="numeric">Deuda/PIB</th><th class="numeric">Bal. Com.</th>
              <th class="numeric">Cohesión</th><th class="numeric">Reservas</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </div>
  `;
}

// =========================================================================
// VIEW 4: CONFIGURAR SOCIEDAD INICIAL (ARQUETIPOS + AJUSTES)
// =========================================================================
function renderSetup() {
  const arch = getArchetype(state.config.archetypeId);
  const eff = { ...arch.profile, ...(state.config.initialOverrides || {}) };

  const archCards = ARCHETYPES.map(a => `
    <button class="archetype-card ${state.config.archetypeId === a.id ? 'selected' : ''}" data-pick-archetype="${a.id}">
      <small class="code">${esc(a.short)}</small>
      <strong>${esc(a.name)}</strong>
      <p>${esc(a.tagline)}</p>
      <div class="arch-tags">
        <span>Edad med. ${a.profile.medianAge}</span>
        <span>Deuda ${Math.round(a.profile.publicDebtToGdp * 100)}%</span>
        <span>Auto. ${Math.round(a.profile.initialAutomation * 100)}%</span>
        <span>Recursos ${a.profile.resourceMultiplier}x</span>
      </div>
    </button>
  `).join('');

  const govOptions = '<option value="">Ninguno (los 6 en piloto automático)</option>' +
    SYSTEMS.map(s => `<option value="${s.id}" ${state.config.governorSystemId === s.id ? 'selected' : ''}>Gobernar ${esc(s.name)} desde Año 1</option>`).join('');

  return `
    <div class="page-head">
      <div>
        <p class="eyebrow">CONFIGURACIÓN INICIAL DE LA SOCIEDAD</p>
        <h1>Elige el punto de partida.</h1>
        <p class="lede">Selecciona un arquetipo realista de país y ajusta sus condiciones de arranque si lo deseas. Al aplicar, los 6 sistemas renacen en paralelo desde ese mismo instante.</p>
      </div>
      <div class="head-actions">
        <button class="button button-primary" data-action="apply-setup">▷ Lanzar nueva sociedad</button>
      </div>
    </div>

    <div class="card card-pad" style="margin-bottom:14px">
      <div class="form-section-title"><h2>1 · Arquetipo de sociedad inicial</h2><span class="tiny-label">4 PERFILES REALISTAS</span></div>
      <div class="archetype-grid">${archCards}</div>
    </div>

    <div class="split">
      <div class="card card-pad">
        <div class="form-section-title"><h2>2 · Escala, semilla y condiciones iniciales</h2><span class="tiny-label">OPCIONAL</span></div>
        <div class="form-grid">
          <div class="field"><label>Hogares representativos</label><input type="number" min="200" max="3000" step="100" value="${state.config.population}" data-setup="population"><span class="field-hint">Recomendado: 800–1.500 para 6 mundos fluidos</span></div>
          <div class="field"><label>Empresas iniciales</label><input type="number" min="20" max="120" step="5" value="${state.config.firms}" data-setup="firms"><span class="field-hint">Luego nacen y quiebran solas</span></div>
          <div class="field"><label>Semilla aleatoria</label><input type="number" value="${state.config.seed}" data-setup="seed"><span class="field-hint">Misma semilla = misma historia</span></div>
          <div class="field"><label>Información del Planificador IA</label>
            <select data-setup="plannerMode">
              <option value="imperfect" ${state.config.plannerMode === 'imperfect' ? 'selected' : ''}>Imperfecta · ruido y retrasos reales</option>
              <option value="perfect" ${state.config.plannerMode === 'perfect' ? 'selected' : ''}>Actual perfecta · sin conocer el futuro</option>
            </select>
          </div>
          <div class="field"><label>Deuda pública inicial (% PIB)</label><input type="number" min="0" max="200" step="5" value="${Math.round(eff.publicDebtToGdp * 100)}" data-init-override="publicDebtToGdp" data-pct="1"></div>
          <div class="field"><label>Educación media inicial (%)</label><input type="number" min="20" max="98" step="2" value="${Math.round(eff.educationMean * 100)}" data-init-override="educationMean" data-pct="1"></div>
          <div class="field"><label>Automatización inicial (%)</label><input type="number" min="2" max="55" step="2" value="${Math.round(eff.initialAutomation * 100)}" data-init-override="initialAutomation" data-pct="1"></div>
          <div class="field"><label>Riesgo climático (multiplicador)</label><input type="number" min="0.4" max="2.5" step="0.1" value="${eff.climateRisk}" data-init-override="climateRisk"></div>
        </div>
      </div>

      <div class="card card-pad">
        <div class="form-section-title"><h2>3 · Sistemas activos y Modo Gobernante</h2><span class="tiny-label">${state.selected.length} / 6 ACTIVOS</span></div>
        <div class="form-grid" style="margin-bottom:14px">
          ${SYSTEMS.map(s => `
            <label class="switch-row" style="padding:7px 0">
              <input type="checkbox" data-system-toggle="${s.id}" ${state.selected.includes(s.id) ? 'checked' : ''}>
              <span><strong>${esc(s.name)}</strong><small>${esc(s.short)}</small></span>
            </label>
          `).join('')}
        </div>
        <div class="field">
          <label>Modo Gobernante inicial (también activable a mitad de partida)</label>
          <select data-setup="governorSystemId">${govOptions}</select>
        </div>
        <div style="margin-top:14px">
          <button class="button button-primary" data-action="apply-setup">▷ Reiniciar los 6 mundos con esta sociedad</button>
        </div>
      </div>
    </div>
  `;
}

// =========================================================================
// VIEW 5: EXPERIMENTOS EN LOTE / MONTE CARLO Y EXPORTACIÓN
// =========================================================================
function renderExperiments() {
  const crisisOpts = LAB_EVENTS.map(e =>
    `<option value="${e.id}" ${state.config.batchCrisis.type === e.id ? 'selected' : ''}>${esc(e.name)}</option>`
  ).join('');

  const prog = state.batchRunning
    ? `<div class="simulation-progress" id="batch-progress"><div class="progress-row"><strong>Ejecutando experimento Monte Carlo</strong><span id="batch-numbers">${state.batchProgress.completed} / ${state.batchProgress.total}</span></div><p id="batch-status">${esc(state.batchProgress.system)} · réplica ${state.batchProgress.run}</p><div class="progress-track"><div class="progress-fill" id="batch-fill" style="width:${state.batchProgress.total ? (state.batchProgress.completed / state.batchProgress.total) * 100 : 0}%"></div></div><button class="button button-danger button-small" style="margin-top:10px" data-action="cancel-batch">Cancelar</button></div>`
    : '';

  let resultSection = '<div class="empty-inline">Ejecuta un experimento en lote para obtener bandas estadísticas p05–p95 entre múltiples semillas y exportar CSV, JSON o informe TXT.</div>';
  if (state.batchResult) {
    const res = state.batchResult;
    resultSection = `
      <div class="chart-wrap" style="margin-bottom:14px"><canvas id="batch-chart" aria-label="Curva media de experimento en lote"></canvas></div>
      <div class="data-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sistema</th><th class="numeric">PIB real (p05–p95)</th><th class="numeric">Bienestar</th><th class="numeric">Paro</th>
              <th class="numeric">Auto.</th><th class="numeric">Gini ing.</th><th class="numeric">Deuda/PIB</th>
              <th class="numeric">Cohesión</th><th class="numeric">Reservas</th>
            </tr>
          </thead>
          <tbody>
            ${res.systems.map(s => {
              const m = sysMeta(s.systemId);
              const g = k => s.metrics[k] ? s.metrics[k].mean : 0;
              const gdp = s.metrics.realGdp;
              return `
                <tr>
                  <td><span class="system-name-cell"><i class="system-swatch" style="background:${m.color}"></i>${esc(m.name)}</span></td>
                  <td class="numeric">${fmt(gdp.mean, 0)} <small style="display:block;color:#6c7d79;font:9px var(--mono)">${fmt(gdp.p05, 0)}–${fmt(gdp.p95, 0)}</small></td>
                  <td class="numeric">${fmt(g('wellbeing'), 1)}</td>
                  <td class="numeric">${fmt(g('unemployment'), 1)}%</td>
                  <td class="numeric">${fmt(g('automationRate'), 1)}%</td>
                  <td class="numeric">${fmt(g('giniIncome'), 3)}</td>
                  <td class="numeric">${fmt(g('debtRatio'), 0)}%</td>
                  <td class="numeric">${fmt(g('socialCohesion'), 0)}</td>
                  <td class="numeric">${fmt(g('resources'), 0)}%</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  return `
    <div class="page-head">
      <div>
        <p class="eyebrow">MODO EXPERIMENTO RÁPIDO · MONTE CARLO</p>
        <h1>Simula décadas y múltiples semillas de golpe.</h1>
        <p class="lede">Ejecuta réplicas pareadas con el mismo motor trimestral SFC-ABM en segundo plano (Web Worker) para analizar variabilidad estadística y descargar datos.</p>
      </div>
      <div class="head-actions">
        <button class="button button-primary" data-action="run-batch" ${state.batchRunning ? 'disabled' : ''}>▷ Ejecutar lote (${state.config.batchYears} años × ${state.config.batchRuns} réplicas)</button>
      </div>
    </div>

    <div class="split">
      <div class="card card-pad">
        <div class="form-section-title"><h2>Parámetros del experimento</h2><span class="tiny-label">ARQUETIPO: ${esc(getArchetype(state.config.archetypeId).short)}</span></div>
        <div class="form-grid">
          <div class="field"><label>Años a simular</label><input type="number" min="2" max="50" value="${state.config.batchYears}" data-setup="batchYears"><span class="field-hint">4 trimestres por año</span></div>
          <div class="field"><label>Réplicas Monte Carlo</label><select data-setup="batchRuns"><option value="1" ${state.config.batchRuns == 1 ? 'selected' : ''}>1 · rápido</option><option value="5" ${state.config.batchRuns == 5 ? 'selected' : ''}>5 · exploración</option><option value="15" ${state.config.batchRuns == 15 ? 'selected' : ''}>15 · comparativa</option><option value="30" ${state.config.batchRuns == 30 ? 'selected' : ''}>30 · robusto</option></select></div>
          <div class="field"><label>Evento programado</label><select data-batch-crisis="type">${crisisOpts}</select></div>
          <div class="field"><label>Año de inicio del evento</label><input type="number" min="1" max="45" value="${state.config.batchCrisis.year}" data-batch-crisis="year"></div>
        </div>
        ${prog}
      </div>

      <div class="card card-pad">
        <div class="form-section-title"><h2>Exportar resultados</h2><span class="tiny-label">DATOS Y AUDITORÍA SFC</span></div>
        <p class="field-hint" style="margin-bottom:12px">Exporta tanto el último experimento en lote como el historial vivo actual de los 6 mundos.</p>
        <div class="quick-options">
          <button class="quick-option" data-action="export-csv"><span>Series trimestrales y errores de balance</span><span>CSV ↓</span></button>
          <button class="quick-option" data-action="export-json"><span>Resultados completos y semillas</span><span>JSON ↓</span></button>
          <button class="quick-option" data-action="export-report"><span>Informe interpretativo completo</span><span>TXT ↓</span></button>
        </div>
      </div>
    </div>

    <div class="card card-pad" style="margin-top:14px">
      <div class="form-section-title"><h2>Resultados del lote</h2><span class="tiny-label">${state.batchResult ? `${state.batchResult.config.years} años · ${state.batchResult.config.runs} réplicas` : 'EN ESPERA'}</span></div>
      ${resultSection}
    </div>
  `;
}

// =========================================================================
// VIEW 6: MODELO Y METODOLOGÍA
// =========================================================================
function renderModel() {
  return `
    <div class="page-head">
      <div>
        <p class="eyebrow">ARQUITECTURA DEL MOTOR · v${ENGINE_VERSION}</p>
        <h1>Un motor socioeconómico transparente.</h1>
        <p class="lede">Cada trimestre cierra contablemente el patrimonio de hogares, empresas, bancos, Estado y sector exterior, además de la conservación física de los 7 recursos en las 5 regiones.</p>
      </div>
    </div>

    <div class="split">
      <div class="card card-pad">
        <div class="form-section-title"><h2>Módulos vivos en cada trimestre</h2></div>
        <ul style="margin:0;padding-left:18px;color:#b2beb9;display:flex;flex-direction:column;gap:8px">
          <li><strong>Demografía viva:</strong> envejecimiento, natalidad sensible a bienestar y vivienda, jubilación (65+), mortalidad ligada a salud, migración entre las 5 regiones y fuga/atracción de talento exterior.</li>
          <li><strong>Mercado laboral real:</strong> vacantes por empresa y región, puja salarial, contratación/despido, reciclaje educativo y huelgas emergentes ante malestar social.</li>
          <li><strong>Producción, I+D y cadenas input-output:</strong> 10 sectores interdependientes, 7 recursos finitos por región, automatización que surge orgánicamente cuando los salarios superan el coste tecnológico, startups y quiebras reales, y solver iterativo de balances materiales para Planificación IA.</li>
          <li><strong>Vivienda, banca y crisis endógenas:</strong> precios y alquileres regionales, hipotecas, morosidad, contagio bancario, regla monetaria de tipos, rescates y economía abierta con tipo de cambio.</li>
          <li><strong>Política y Modo Gobernante:</strong> legitimidad, cohesión social, ciclos electorales/revisión quinquenal y opción de intervención directa del usuario en cualquier momento.</li>
        </ul>
      </div>

      <div class="card card-pad">
        <div class="form-section-title"><h2>Los 6 sistemas estructurales</h2></div>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${SYSTEMS.map(s => `
            <div style="padding:9px 11px;border-radius:6px;background:#11181a;border-left:3px solid ${s.color}">
              <strong style="color:#eff5ef">${esc(s.name)}</strong>
              <p style="margin:3px 0;font-size:11.5px;color:#98a7a3">${esc(s.premise)}</p>
              <small style="display:block;font-size:10.5px;color:#7ad0b8">Fortalezas: ${esc(s.strengths)}</small>
              <small style="display:block;font-size:10.5px;color:#e38b82">Tensiones: ${esc(s.vulnerabilities)}</small>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="card card-pad" style="margin-top:14px">
      <div class="form-section-title"><h2>Catálogo de métricas verificadas</h2></div>
      <div class="data-table-wrap">
        <table>
          <thead><tr><th>Métrica</th><th>Grupo</th><th>Unidad</th><th>Definición</th></tr></thead>
          <tbody>
            ${METRIC_CATALOG.map(m => `<tr><td><strong>${esc(m.name)}</strong></td><td>${esc(m.group)}</td><td>${esc(m.unit)}</td><td>${esc(m.formula)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// =========================================================================
// RENDER PIPELINE & 60FPS MAP LOOP
// =========================================================================
function drawCanvases() {
  if (state.page === 'observatory') {
    document.querySelectorAll('canvas[data-spark]').forEach(canvas => {
      const id = canvas.dataset.spark;
      const meta = sysMeta(id);
      drawSparkline(canvas, state.histories.get(id) || [], state.sparkMetric, meta.color);
    });
  } else if (state.page === 'society') {
    const mapCanvas = document.getElementById('living-map-canvas');
    const snap = state.snapshots.get(state.focusedSystemId);
    if (mapCanvas && snap) {
      drawLivingMap(mapCanvas, snap, state.selectedRegionIdx, sysMeta(state.focusedSystemId).color);
    }
    const pyrCanvas = document.querySelector('canvas[data-pyramid]');
    if (pyrCanvas && state.inspection && state.inspection.pyramid) {
      drawAgePyramid(pyrCanvas, state.inspection.pyramid, sysMeta(state.focusedSystemId).color);
    }
  } else if (state.page === 'comparison') {
    const chartCanvas = document.getElementById('live-compare-chart');
    if (chartCanvas) {
      const seriesList = state.selected
        .filter(id => state.histories.has(id))
        .map(id => ({ systemId: id, history: state.histories.get(id) }));
      drawLineChart(chartCanvas, seriesList, state.compareMetric, state.config.priorities);
    }
  } else if (state.page === 'experiments' && state.batchResult) {
    const batchCanvas = document.getElementById('batch-chart');
    if (batchCanvas) {
      drawLineChart(batchCanvas, state.batchResult.systems, 'realGdp', state.config.priorities);
    }
  }
}

function renderPage() {
  const content = document.getElementById('content');
  if (!content) return;
  let html = '';
  if (state.page === 'observatory') html = renderObservatory();
  else if (state.page === 'society') html = renderSocietyZoom();
  else if (state.page === 'comparison') html = renderComparison();
  else if (state.page === 'setup') html = renderSetup();
  else if (state.page === 'experiments') html = renderExperiments();
  else html = renderModel();
  content.innerHTML = html;
  drawCanvases();
}

function updateBatchProgress() {
  const num = document.getElementById('batch-numbers');
  const st = document.getElementById('batch-status');
  const fill = document.getElementById('batch-fill');
  if (num) num.textContent = `${state.batchProgress.completed} / ${state.batchProgress.total}`;
  if (st) st.textContent = `${state.batchProgress.system} · réplica ${state.batchProgress.run}`;
  if (fill && state.batchProgress.total) fill.style.width = `${(state.batchProgress.completed / state.batchProgress.total) * 100}%`;
}

// Smooth animation loop for regional map flow particles
function mapAnimationLoop() {
  if (state.page === 'society') {
    const mapCanvas = document.getElementById('living-map-canvas');
    const snap = state.snapshots.get(state.focusedSystemId);
    if (mapCanvas && snap) {
      drawLivingMap(mapCanvas, snap, state.selectedRegionIdx, sysMeta(state.focusedSystemId).color);
    }
  }
  requestAnimationFrame(mapAnimationLoop);
}
requestAnimationFrame(mapAnimationLoop);

// Build exportable result object from either batchResult or live histories
function exportSource() {
  if (state.batchResult) return state.batchResult;
  const systems = state.selected.filter(id => state.histories.has(id)).map(id => {
    const history = state.histories.get(id) || [];
    const last = history[history.length - 1] || {};
    const metrics = {};
    for (const [k, v] of Object.entries(last)) {
      if (typeof v === 'number') metrics[k] = { mean: v, median: v, sd: 0, p05: v, p95: v };
    }
    return { systemId: id, runs: 1, metrics, history };
  });
  return {
    version: ENGINE_VERSION,
    createdAt: new Date().toISOString(),
    archetypeName: getArchetype(state.config.archetypeId).name,
    config: { ...state.config, years: Math.ceil(state.quarter / 4), totalQuarters: state.quarter, runs: 1, crisis: state.activeShock || { type: 'none' } },
    replicaSeeds: [state.config.seed],
    systems,
    systemNames: SYSTEMS.map(s => ({ id: s.id, name: s.name, color: s.color }))
  };
}

// =========================================================================
// EVENT DELEGATION
// =========================================================================
document.addEventListener('click', event => {
  const target = event.target;

  // Map region click
  if (target && target.id === 'living-map-canvas') {
    const hit = hitTestRegion(target, event.clientX, event.clientY);
    state.selectedRegionIdx = hit === state.selectedRegionIdx ? null : hit;
    renderPage();
    return;
  }

  const pageBtn = target.closest('[data-page], [data-page-link]');
  if (pageBtn) {
    event.preventDefault();
    state.page = pageBtn.dataset.page || pageBtn.dataset.pageLink;
    updateChrome();
    renderPage();
    return;
  }

  const speedBtn = target.closest('[data-speed]');
  if (speedBtn) {
    state.speed = Number(speedBtn.dataset.speed);
    worker.postMessage({ type: 'SET_SPEED', speed: state.speed });
    updateChrome();
    return;
  }

  const zoomBtn = target.closest('[data-zoom-system]');
  if (zoomBtn) {
    state.focusedSystemId = zoomBtn.dataset.zoomSystem;
    state.selectedRegionIdx = null;
    state.page = 'society';
    worker.postMessage({ type: 'SET_FOCUS', systemId: state.focusedSystemId });
    updateChrome();
    renderPage();
    return;
  }

  const focusBtn = target.closest('[data-focus-system]');
  if (focusBtn) {
    state.focusedSystemId = focusBtn.dataset.focusSystem;
    state.selectedRegionIdx = null;
    worker.postMessage({ type: 'SET_FOCUS', systemId: state.focusedSystemId });
    renderPage();
    return;
  }

  const quickGov = target.closest('[data-quick-governor]');
  if (quickGov) {
    const id = quickGov.dataset.quickGovernor;
    const snap = state.snapshots.get(id);
    if (snap && !snap.governedByUser) {
      worker.postMessage({ type: 'TOGGLE_GOVERNOR', systemId: id, enabled: true });
      toast('Modo Gobernante activado en ' + sysMeta(id).name + '.');
    }
    state.focusedSystemId = id;
    state.page = 'society';
    worker.postMessage({ type: 'SET_FOCUS', systemId: id });
    updateChrome();
    renderPage();
    return;
  }

  const govAction = target.closest('[data-governor-action]');
  if (govAction && !govAction.disabled) {
    const actionId = govAction.dataset.governorAction;
    const systemId = govAction.dataset.systemId;
    worker.postMessage({ type: 'GOVERNOR_ACTION', systemId, actionId });
    toast('Decisión aplicada en ' + sysMeta(systemId).name + '.');
    return;
  }

  const newsBtn = target.closest('[data-news-filter]');
  if (newsBtn) {
    state.newsFilter = newsBtn.dataset.newsFilter;
    renderPage();
    return;
  }

  const inspBtn = target.closest('[data-inspector-tab]');
  if (inspBtn) {
    state.inspectorTab = inspBtn.dataset.inspectorTab;
    renderPage();
    return;
  }

  const selRegion = target.closest('[data-select-region]');
  if (selRegion) {
    const idx = Number(selRegion.dataset.selectRegion);
    state.selectedRegionIdx = state.selectedRegionIdx === idx ? null : idx;
    renderPage();
    return;
  }

  if (target.closest('[data-clear-region]')) {
    state.selectedRegionIdx = null;
    renderPage();
    return;
  }

  const archBtn = target.closest('[data-pick-archetype]');
  if (archBtn) {
    state.config.archetypeId = archBtn.dataset.pickArchetype;
    state.config.initialOverrides = {};
    persistConfig();
    renderPage();
    return;
  }

  const actionBtn = target.closest('[data-action]');
  if (actionBtn) {
    const act = actionBtn.dataset.action;
    if (act === 'toggle-play') {
      worker.postMessage({ type: state.playing ? 'PAUSE' : 'PLAY' });
    } else if (act === 'step') {
      worker.postMessage({ type: 'STEP' });
    } else if (act === 'reset-worlds') {
      initSimulation();
      toast('Los 6 mundos se han reiniciado desde el Año 1.');
    } else if (act === 'inject-shock') {
      const sel = document.getElementById('quick-shock-select');
      if (sel) worker.postMessage({ type: 'INJECT_EVENT', eventType: sel.value, severity: 0.68 });
    } else if (act === 'apply-setup') {
      initSimulation();
      state.page = 'observatory';
      updateChrome();
      toast('Nueva sociedad generada en los 6 sistemas.');
    } else if (act === 'run-batch') {
      state.batchRunning = true;
      state.batchProgress = { completed: 0, total: state.config.batchRuns * state.selected.length, run: 1, system: '' };
      renderPage();
      worker.postMessage({
        type: 'RUN_BATCH',
        selected: state.selected,
        config: {
          ...state.config,
          years: state.config.batchYears,
          runs: state.config.batchRuns,
          crisis: state.config.batchCrisis
        }
      });
    } else if (act === 'cancel-batch') {
      worker.postMessage({ type: 'CANCEL_BATCH' });
    } else if (act === 'export-csv') {
      downloadFile('economic-systems-lab-v1.csv', resultToCsv(exportSource()), 'text/csv;charset=utf-8');
    } else if (act === 'export-json') {
      downloadFile('economic-systems-lab-v1.json', JSON.stringify(exportSource(), null, 2), 'application/json');
    } else if (act === 'export-report') {
      downloadFile('economic-systems-lab-v1-informe.txt', resultToReport(exportSource()), 'text/plain;charset=utf-8');
    }
  }
});

document.addEventListener('change', event => {
  const el = event.target;
  if (el.id === 'spark-metric-picker') {
    state.sparkMetric = el.value;
    drawCanvases();
  } else if (el.id === 'compare-metric-picker') {
    state.compareMetric = el.value;
    renderPage();
  } else if (el.dataset.toggleGovernor) {
    const id = el.dataset.toggleGovernor;
    worker.postMessage({ type: 'TOGGLE_GOVERNOR', systemId: id, enabled: el.checked });
    toast(el.checked ? `Modo Gobernante activado en ${sysMeta(id).name}.` : `${sysMeta(id).name} vuelve a piloto automático.`);
  } else if (el.dataset.setup) {
    const k = el.dataset.setup;
    state.config[k] = el.type === 'number' ? Number(el.value) : el.value;
    persistConfig();
  } else if (el.dataset.initOverride) {
    const k = el.dataset.initOverride;
    const raw = Number(el.value);
    state.config.initialOverrides[k] = el.dataset.pct ? raw / 100 : raw;
    persistConfig();
  } else if (el.dataset.batchCrisis) {
    const k = el.dataset.batchCrisis;
    state.config.batchCrisis[k] = k === 'year' ? Number(el.value) : el.value;
    persistConfig();
  } else if (el.dataset.systemToggle) {
    const id = el.dataset.systemToggle;
    if (el.checked && !state.selected.includes(id)) state.selected.push(id);
    else if (!el.checked && state.selected.length > 1) state.selected = state.selected.filter(x => x !== id);
    else el.checked = true;
    persistConfig();
  }
});

document.addEventListener('input', event => {
  const el = event.target;
  if (el.dataset.priority) {
    const k = el.dataset.priority;
    state.config.priorities[k] = Number(el.value);
    const out = document.querySelector(`[data-priority-out="${k}"]`);
    if (out) out.textContent = fmt(el.value, 1);
    worker.postMessage({ type: 'UPDATE_PRIORITIES', priorities: state.config.priorities });
    persistConfig();
    if (state.page === 'comparison') renderPage();
  }
});

window.addEventListener('resize', () => drawCanvases());

// Boot immediately with the 6 twin worlds ready at Year 1, Q1!
initSimulation();
