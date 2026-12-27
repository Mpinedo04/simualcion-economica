import { SYSTEMS } from './systems/catalog.js';
import { ARCHETYPES, REGIONS, getArchetype } from './systems/archetypes.js';
import { LAB_EVENTS } from './core/events.js';
import { METRIC_CATALOG } from './core/metrics.js';
import { resultToCsv, resultToReport, ENGINE_VERSION } from './core/experiment.js';
import { VIABILITY_REGIMES } from './core/viability.js';
import { CHART_METRICS, drawLineChart, drawSparkline, drawAgePyramid, renderLegend, weightedScore } from './ui/charts.js';
import { drawCountry2D, drawCity2D, hitTest2D, renderEntityCard } from './ui/world2d.js';
import { create3DController } from './ui/world3d.js';
import { renderChronicle, renderInspector } from './ui/inspector.js';
import { renderGovernorPanel } from './ui/governor.js';
import { renderLiveViabilityCard, renderViabilityLab } from './ui/viability.js';

const STORAGE_KEY = 'economic-systems-lab-v2';
const SPEEDS = [1, 4, 12, 50];

const PRIORITIES = [
  ['wellbeing', 'Nivel de vida'],
  ['equality', 'Igualdad'],
  ['production', 'Riqueza producida'],
  ['cohesion', 'Paz social'],
  ['sustainability', 'Medio ambiente'],
  ['freedom', 'Libertad económica'],
  ['resilience', 'Resistencia a crisis'],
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
  scheduledCrisis: null,
  overrides: {},
  priorities: { production: 1.0, wellbeing: 1.4, equality: 1.2, freedom: 0.9, resilience: 1.1, sustainability: 1.2, cohesion: 1.2, innovation: 1.0 },
  batchYears: 25,
  batchRuns: 5,
  batchCrisis: { type: 'none', year: 8, severity: 0.65 }
};

function loadSaved() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}

const saved = loadSaved();
const state = {
  page: 'observatory',          // observatory | society | compare | model
  societyTab: 'map',            // map | governor | agents
  visualMode: '3d',             // '2d-country' | '2d-city' | '3d'
  cityIndex: 0,                 // active city when in 2d-city or 3d city focus
  selectedEntity: null,         // { type: 'region'|'firm'|'citizen', id/index }
  compareTab: 'live',           // live | viability | batch
  detailMode: saved.detailMode === 'economist' ? 'economist' : 'simple',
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
  compareMetric: 'wellbeing',
  quarter: 1,
  year: 1,
  qInYear: 1,
  playing: false,
  speed: 4,
  activeShock: null,
  activeRegimeLabel: null,
  snapshots: new Map(),
  histories: new Map(),
  inspection: null,
  batchRunning: false,
  batchProgress: { completed: 0, total: 0, run: 0, system: '' },
  batchResult: null,
  viabilityRunning: false,
  viabilityProgress: { completed: 0, total: 48, pct: 0, regime: '', system: '' },
  viabilityResult: null,
  selectedViabilityCell: null
};

let controller3D = null;
let controller3DCanvas = null;

function persistConfig() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      config: state.config,
      selected: state.selected,
      detailMode: state.detailMode
    }));
  } catch { /* ignore */ }
}

function destroy3D() {
  if (controller3D) {
    controller3D.destroy();
    controller3D = null;
    controller3DCanvas = null;
  }
}

// =========================================================================
// WEB WORKER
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
      state.selectedEntity = null;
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
      // Preserve live 3D orbit / 2D stage without destroying canvas DOM on ticks!
      if (state.page === 'society' && state.societyTab === 'map') {
        patchLiveSocietyPanels();
      } else if (state.page === 'observatory' || state.page === 'society' || (state.page === 'compare' && state.compareTab === 'live')) {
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
      if (state.page === 'society') {
        if (state.societyTab === 'map' && document.getElementById('society-stage-root')) {
          patchLiveSocietyPanels();
        } else {
          renderPage();
        }
      }
      break;

    case 'WORLD_UPDATED':
      if (msg.snapshot) state.snapshots.set(msg.snapshot.systemId, msg.snapshot);
      if (msg.inspection) state.inspection = msg.inspection;
      renderPage();
      break;

    case 'SHOCK_SCHEDULED':
      state.activeShock = msg.activeShock;
      toast('Evento activado en los 6 mundos: ' + (LAB_EVENTS.find(e => e.id === msg.activeShock.type)?.name || msg.activeShock.type));
      if (state.page === 'observatory') renderPage();
      break;

    case 'BATCH_PROGRESS':
      state.batchProgress = msg.progress;
      updateBatchProgress();
      break;

    case 'BATCH_DONE':
      state.batchRunning = false;
      state.batchResult = msg.result;
      toast('Simulación rápida completada.');
      if (state.page === 'compare') renderPage();
      break;

    case 'VIABILITY_PROGRESS':
      state.viabilityProgress = msg.progress;
      updateViabilityProgress();
      break;

    case 'VIABILITY_DONE':
      state.viabilityRunning = false;
      state.viabilityResult = msg.result;
      toast('Matriz de viabilidad 6×8 completada.');
      if (state.page === 'compare' && state.compareTab === 'viability') renderPage();
      break;

    case 'BATCH_CANCELLED':
      state.batchRunning = false;
      state.viabilityRunning = false;
      toast('Operación cancelada.');
      if (state.page === 'compare') renderPage();
      break;

    case 'ERROR':
      state.batchRunning = false;
      state.viabilityRunning = false;
      toast('Error del motor: ' + msg.message, true);
      break;
  }
};

function initSimulation() {
  persistConfig();
  worker.postMessage({ type: 'INIT_WORLDS', config: { ...state.config, selected: state.selected } });
}

// =========================================================================
// PLAIN-LANGUAGE TRANSLATORS
// =========================================================================
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fmt(v, d = 1) {
  return Number.isFinite(Number(v)) ? Number(v).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
}
function sysMeta(id) { return SYSTEMS.find(s => s.id === id) || SYSTEMS[0]; }

function barColor(score) {
  if (score >= 72) return '#34d399';
  if (score >= 52) return '#38bdf8';
  if (score >= 35) return '#fbbf24';
  return '#fb7185';
}

function societyMood(r) {
  const health = r.wellbeing * 0.45 + r.socialCohesion * 0.30 + (100 - Math.min(100, r.unemployment * 3.5)) * 0.25;
  if (r.banksStressed > 0 || r.strikeRate > 12 || health < 42) return { cls: 'mood-bad', label: 'En crisis' };
  if (r.rentBurden > 42 || r.inflation > 9 || r.debtRatio > 160 || health < 60) return { cls: 'mood-warn', label: 'En tensión' };
  if (health >= 76) return { cls: 'mood-great', label: 'Próspera' };
  return { cls: 'mood-ok', label: 'Estable' };
}

function buildHumanStory(r, meta) {
  const good = [];
  const bad = [];
  if (r.wellbeing >= 76) good.push('alto nivel de vida');
  if (r.unemployment <= 5.5) good.push('casi pleno empleo');
  if (r.giniIncome <= 0.33) good.push('baja desigualdad');
  if (r.socialCohesion >= 68) good.push('buena cohesión social');
  if (r.realGdp >= 1050) good.push('fuerte producción');

  if (r.rentBurden > 38) bad.push('alquileres muy caros');
  if (r.unemployment > 12) bad.push(`paro elevado (${fmt(r.unemployment, 0)}%)`);
  if (r.giniIncome > 0.42) bad.push('desigualdad alta');
  if (r.debtRatio > 150) bad.push(`deuda pública alta (${fmt(r.debtRatio, 0)}%)`);
  if (r.strikeRate > 8) bad.push('huelgas y protestas');
  if (r.banksStressed > 0) bad.push('bancos en apuros');
  if (r.inflation > 8) bad.push('precios subiendo rápido');
  if (r.resources < 45) bad.push('recursos naturales agotándose');

  if (good.length && bad.length) return `Destaca por ${good.slice(0, 2).join(' y ')}, pero sufre ${bad.slice(0, 2).join(' y ')}.`;
  if (good.length) return `Sociedad equilibrada con ${good.slice(0, 2).join(' y ')} y automatización al ${fmt(r.automationRate, 0)}%.`;
  if (bad.length) return `Atraviesa un momento difícil por ${bad.slice(0, 2).join(' y ')}.`;
  return meta.premise;
}

function toast(message, isError = false) {
  const region = document.getElementById('toast-region');
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = message;
  region.append(el);
  setTimeout(() => el.remove(), 3800);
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
  const archEl = document.getElementById('header-archetype-name');
  if (archEl) archEl.textContent = state.activeRegimeLabel || arch.name;

  const dock = document.getElementById('time-dock');
  const playIcon = document.getElementById('play-icon');
  const playLabel = document.getElementById('play-label');
  const clockLabel = document.getElementById('clock-label');
  const clockStatus = document.getElementById('clock-status');
  const speedBtn = document.getElementById('btn-speed-cycle');

  if (dock) dock.classList.toggle('running', state.playing);
  if (playIcon) playIcon.textContent = state.playing ? '❚❚' : '▶';
  if (playLabel) playLabel.textContent = state.playing ? 'Pausar' : 'Simular';
  if (clockLabel) clockLabel.textContent = `Año ${state.year} · T${state.qInYear}`;
  if (clockStatus) clockStatus.textContent = state.playing ? 'Evolucionando' : 'En pausa';
  if (speedBtn) speedBtn.textContent = `${state.speed}x`;

  document.querySelectorAll('.nav-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.nav === state.page || (state.page === 'model' && btn.dataset.nav === 'compare'));
  });
}

// =========================================================================
// VIEW 1: 6 MUNDOS EN PARALELO
// =========================================================================
function renderObservatory() {
  const arch = getArchetype(state.config.archetypeId);
  const activeIds = state.selected.filter(id => state.snapshots.has(id));
  const isEcon = state.detailMode === 'economist';

  const cards = activeIds.map(id => {
    const meta = sysMeta(id);
    const snap = state.snapshots.get(id);
    const r = snap.row;
    const mood = societyMood(r);
    const story = buildHumanStory(r, meta);
    const latest = (snap.latestNews && snap.latestNews[0]) || null;

    const lifeScore = Math.round(r.wellbeing);
    const jobsScore = Math.round(Math.max(0, Math.min(100, 100 - r.unemployment * 3.5)));
    const eqScore = Math.round(Math.max(0, Math.min(100, (1 - r.giniIncome) * 65 + r.socialCohesion * 0.45)));
    const ecoScore = Math.round(Math.max(0, Math.min(100, (r.realGdp / 13) * 0.65 + Math.max(0, 100 - Math.abs(r.inflation - 2) * 5 - Math.max(0, r.debtRatio - 100) * 0.3) * 0.35)));

    const bodyMetrics = isEcon
      ? `
        <div class="econ-grid">
          <div class="econ-cell"><small>PIB real</small><strong>${fmt(r.realGdp, 0)}</strong></div>
          <div class="econ-cell"><small>Paro</small><strong class="${r.unemployment > 12 ? 'neg' : ''}">${fmt(r.unemployment, 1)}%</strong></div>
          <div class="econ-cell"><small>Gini ing.</small><strong>${fmt(r.giniIncome, 3)}</strong></div>
          <div class="econ-cell"><small>Alquiler</small><strong class="${r.rentBurden > 40 ? 'neg' : ''}">${fmt(r.rentBurden, 0)}%</strong></div>
          <div class="econ-cell"><small>Inflación</small><strong>${fmt(r.inflation, 1)}%</strong></div>
          <div class="econ-cell"><small>Deuda/PIB</small><strong class="${r.debtRatio > 140 ? 'neg' : ''}">${fmt(r.debtRatio, 0)}%</strong></div>
        </div>
      `
      : `
        <div class="pillar-list">
          <div class="pillar">
            <div class="pillar-top"><span class="pillar-label">Nivel de vida</span><span class="pillar-val">${lifeScore}/100</span></div>
            <div class="pillar-bar"><div class="pillar-fill" style="width:${lifeScore}%;background:${barColor(lifeScore)}"></div></div>
          </div>
          <div class="pillar">
            <div class="pillar-top"><span class="pillar-label">Empleo</span><span class="pillar-val">${fmt(r.employment, 0)}%</span></div>
            <div class="pillar-bar"><div class="pillar-fill" style="width:${jobsScore}%;background:${barColor(jobsScore)}"></div></div>
          </div>
          <div class="pillar">
            <div class="pillar-top"><span class="pillar-label">Igualdad y paz</span><span class="pillar-val">${eqScore}/100</span></div>
            <div class="pillar-bar"><div class="pillar-fill" style="width:${eqScore}%;background:${barColor(eqScore)}"></div></div>
          </div>
          <div class="pillar">
            <div class="pillar-top"><span class="pillar-label">Economía</span><span class="pillar-val">${ecoScore}/100</span></div>
            <div class="pillar-bar"><div class="pillar-fill" style="width:${ecoScore}%;background:${barColor(ecoScore)}"></div></div>
          </div>
        </div>
      `;

    return `
      <article class="world-card" style="--sys-color:${meta.color}" data-zoom-system="${id}">
        <div class="wc-top">
          <div class="wc-identity">
            <span class="wc-icon">${meta.icon}</span>
            <div>
              <h3>${esc(meta.name)}</h3>
              <small>${snap.governedByUser ? '★ Bajo tu mando' : `${r.population} familias · ${r.companiesActive} empresas`}</small>
            </div>
          </div>
          <span class="mood-badge ${mood.cls}">${mood.label}</span>
        </div>

        <p class="wc-story">${esc(story)}</p>
        ${bodyMetrics}

        <div class="spark-box"><canvas data-spark="${id}" aria-label="Evolución de ${esc(meta.name)}"></canvas></div>

        <div class="wc-footer">
          <span class="wc-news" title="${latest ? esc(latest.title) : ''}">${latest ? '📰 ' + esc(latest.title) : 'Haz clic para ver sus ciudades en 2D y 3D'}</span>
          <span class="wc-cta">Ver en 2D / 3D →</span>
        </div>
      </article>
    `;
  }).join('');

  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Mismo origen · ${esc(state.activeRegimeLabel || arch.name)}</span>
        <h1>Una misma sociedad, seis futuros posibles.</h1>
        <p>Pulsa <strong>Simular</strong> arriba para observar cómo evoluciona cada país. Haz clic en cualquiera para explorar sus ciudades en <strong>2D y 3D</strong>, seguir ciudadanos y empresas, o probar el <strong>Laboratorio de Viabilidad</strong>.</p>
      </div>
      <div class="header-controls">
        <button class="btn btn-secondary btn-sm" data-open-viability>Matriz de viabilidad 6×8 →</button>
        <div class="segmented" role="group" aria-label="Nivel de detalle">
          <button class="seg-btn ${!isEcon ? 'active' : ''}" data-detail-mode="simple">Modo sencillo</button>
          <button class="seg-btn ${isEcon ? 'active' : ''}" data-detail-mode="economist">Modo economista</button>
        </div>
      </div>
    </div>

    ${state.activeShock ? `
      <div class="banner banner-warn">
        <span>⚡ <strong>Evento global en curso:</strong> ${esc(LAB_EVENTS.find(e => e.id === state.activeShock.type)?.name || state.activeShock.type)} (${state.activeShock.remainingQuarters} trimestres restantes).</span>
      </div>
    ` : ''}

    <div class="worlds-grid">${cards}</div>
  `;
}

// =========================================================================
// VIEW 2: EXPLORAR UNA SOCIEDAD (2D PAÍS · 2D CIUDAD VIVA · 3D ORBITAL)
// =========================================================================
function buildSocietyKpis(r, isEcon) {
  return isEcon
    ? `
      <div class="kpi-tile"><small>PIB real / persona</small><strong>${fmt(r.realGdp, 0)}</strong><span>Crecimiento ${fmt(r.growth, 1)}% · Infl. ${fmt(r.inflation, 1)}%</span></div>
      <div class="kpi-tile"><small>Desempleo · Auto.</small><strong>${fmt(r.unemployment, 1)}%</strong><span>Automatización al ${fmt(r.automationRate, 1)}%</span></div>
      <div class="kpi-tile"><small>Gini ingresos · Vivienda</small><strong>${fmt(r.giniIncome, 3)}</strong><span>Alquiler: ${fmt(r.rentBurden, 0)}% del salario</span></div>
      <div class="kpi-tile"><small>Deuda pública · Tipos</small><strong>${fmt(r.debtRatio, 0)}%</strong><span>Tipos ${fmt(r.baseRate, 1)}% · Mora ${fmt(r.bankNplRatio, 1)}%</span></div>
    `
    : `
      <div class="kpi-tile"><small>Nivel de vida</small><strong style="color:${barColor(r.wellbeing)}">${Math.round(r.wellbeing)} / 100</strong><span>Necesidades cubiertas al ${fmt(r.essentialAccess, 0)}%</span></div>
      <div class="kpi-tile"><small>Personas con empleo</small><strong>${fmt(r.employment, 0)}%</strong><span>${fmt(r.automationRate, 0)}% de tareas automatizadas</span></div>
      <div class="kpi-tile"><small>Coste de la vivienda</small><strong class="${r.rentBurden > 38 ? 'neg' : ''}">${fmt(r.rentBurden, 0)}% del sueldo</strong><span>${r.rentBurden > 38 ? 'Difícil para familias jóvenes' : 'Asequible en la mayoría de zonas'}</span></div>
      <div class="kpi-tile"><small>Clima social y confianza</small><strong>${Math.round(r.socialCohesion)} / 100</strong><span>${r.strikeRate > 8 ? 'Protestas y huelgas activas' : 'Estabilidad institucional'}</span></div>
    `;
}

function buildVisualScene(snap) {
  if (state.inspection && state.inspection.visualScene && state.inspection.visualScene.systemId === state.focusedSystemId) {
    return state.inspection.visualScene;
  }
  return {
    systemId: snap.systemId,
    quarter: snap.quarter,
    year: snap.year,
    qInYear: ((snap.quarter - 1) % 4) + 1,
    emissions: snap.row.emissions || 0,
    cleanShare: snap.row.cleanShare || 20,
    smogLevel: Math.min(1, (snap.row.emissions || 0) / 8),
    regions: snap.regions,
    firms: [],
    citizens: [],
    banks: [],
    external: snap.external
  };
}

function renderSocietyZoom() {
  const id = state.focusedSystemId;
  const meta = sysMeta(id);
  const snap = state.snapshots.get(id);
  if (!snap) return '<div style="padding:32px;text-align:center;color:var(--text-muted)">Cargando sociedad...</div>';
  const r = snap.row;
  const isEcon = state.detailMode === 'economist';
  const visualScene = buildVisualScene(snap);
  const history = state.histories.get(id) || [];

  const switcher = state.selected.map(sysId => {
    const m = sysMeta(sysId);
    const s = state.snapshots.get(sysId);
    return `<button class="sys-chip ${sysId === id ? 'active' : ''}" style="--sys-color:${m.color}" data-focus-system="${sysId}"><i></i>${esc(m.name)}${s && s.governedByUser ? ' ★' : ''}</button>`;
  }).join('');

  let tabContent = '';
  if (state.societyTab === 'map') {
    const cityPills = (state.visualMode === '2d-city' || state.visualMode === '3d')
      ? `
        <div class="city-pills">
          ${state.visualMode === '3d' ? `<button class="chip-btn ${state.selectedRegionIdx === null ? 'active' : ''}" data-city-focus="all">Todo el país</button>` : ''}
          ${REGIONS.map(reg => `
            <button class="chip-btn ${(state.visualMode === '2d-city' ? state.cityIndex === reg.index : state.selectedRegionIdx === reg.index) ? 'active' : ''}" data-city-focus="${reg.index}">${esc(reg.short)}</button>
          `).join('')}
        </div>
      `
      : '';

    const camBar = state.visualMode === '3d'
      ? `
        <div class="cam-controls" title="Controles de cámara 3D">
          <button class="cam-btn" data-cam="rot-left">⟲</button>
          <button class="cam-btn" data-cam="rot-right">⟳</button>
          <button class="cam-btn" data-cam="zoom-in">+</button>
          <button class="cam-btn" data-cam="zoom-out">−</button>
          <button class="cam-btn" data-cam="reset">↺</button>
        </div>
      `
      : '';

    const stageClass = state.visualMode === '3d' ? 'stage-3d' : state.visualMode === '2d-city' ? 'stage-city' : '';
    const canvasId = state.visualMode === '3d' ? 'world-3d-canvas' : 'world-2d-canvas';

    tabContent = `
      <div class="map-news-layout" id="society-stage-root">
        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="card card-body">
            <div class="stage-toolbar">
              <div class="segmented" role="group" aria-label="Modo de visualización">
                <button class="seg-btn ${state.visualMode === '3d' ? 'active' : ''}" data-visual-mode="3d">3D Mundo Orbital</button>
                <button class="seg-btn ${state.visualMode === '2d-city' ? 'active' : ''}" data-visual-mode="2d-city">2D Ciudad Viva</button>
                <button class="seg-btn ${state.visualMode === '2d-country' ? 'active' : ''}" data-visual-mode="2d-country">2D País</button>
              </div>
              ${camBar}
            </div>
            ${cityPills ? `<div style="margin-bottom:10px">${cityPills}</div>` : ''}
            <div class="map-stage ${stageClass}">
              <canvas id="${canvasId}" aria-label="Visualización viva de la sociedad"></canvas>
            </div>
          </div>

          <div id="society-viability-slot">
            ${renderLiveViabilityCard(r, history, meta)}
          </div>
        </div>

        <div class="side-stack">
          <div id="society-entity-slot">
            ${renderEntityCard(visualScene, state.selectedEntity)}
          </div>

          <div class="card card-body">
            <h2 style="margin:0 0 4px;font-size:16.5px">Periódico de la Sociedad</h2>
            <p style="margin:0 0 12px;font-size:12.5px;color:var(--text-secondary)">Eventos reales generados por la economía y la población.</p>
            <div id="society-news-slot">
              ${renderChronicle(state.inspection ? state.inspection.chronicle : snap.latestNews, state.newsFilter)}
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (state.societyTab === 'governor') {
    tabContent = renderGovernorPanel(snap, meta);
  } else {
    tabContent = `
      <div class="card card-body" style="margin-bottom:16px">
        <h2 style="margin:0 0 4px;font-size:17px">¿Cómo funciona ${esc(meta.name)}?</h2>
        <p style="margin:0 0 8px;font-size:13.5px;color:var(--text-secondary)">${esc(meta.premise)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px">
          <span style="color:#6ee7b7">✓ Puntos fuertes: ${esc(meta.strengths)}</span>
          <span style="color:#fda4af">⚠ Riesgos: ${esc(meta.vulnerabilities)}</span>
        </div>
      </div>
      <div class="card card-body">
        ${renderInspector(snap, state.inspection, state.inspectorTab, state.selectedRegionIdx)}
      </div>
    `;
  }

  return `
    <div class="sys-bar">${switcher}</div>

    <div class="view-header" style="margin-bottom:16px">
      <div>
        <span class="eyebrow" style="color:${meta.color}">${esc(meta.short)} ${snap.governedByUser ? '· ★ BAJO TU MANDO' : ''}</span>
        <h1>${esc(meta.name)}</h1>
        <p id="society-story">${esc(buildHumanStory(r, meta))}</p>
      </div>
      <div class="header-controls">
        <div class="segmented">
          <button class="seg-btn ${!isEcon ? 'active' : ''}" data-detail-mode="simple">Sencillo</button>
          <button class="seg-btn ${isEcon ? 'active' : ''}" data-detail-mode="economist">Economista</button>
        </div>
      </div>
    </div>

    <div class="kpi-strip" id="society-kpis">${buildSocietyKpis(r, isEcon)}</div>

    <div class="subtab-bar">
      <div class="segmented" role="tablist">
        <button class="seg-btn ${state.societyTab === 'map' ? 'active' : ''}" data-society-tab="map">Mundo 2D / 3D y Noticias</button>
        <button class="seg-btn ${state.societyTab === 'governor' ? 'active' : ''}" data-society-tab="governor">Tomar Decisiones ${snap.governedByUser ? '★' : ''}</button>
        <button class="seg-btn ${state.societyTab === 'agents' ? 'active' : ''}" data-society-tab="agents">Familias, Empresas y Bancos</button>
      </div>
      <button class="btn btn-secondary btn-sm" data-nav="observatory">← Ver los 6 mundos</button>
    </div>

    ${tabContent}
  `;
}

// Smooth live patching during ticks so 3D camera drag/orbit NEVER resets!
function patchLiveSocietyPanels() {
  const id = state.focusedSystemId;
  const meta = sysMeta(id);
  const snap = state.snapshots.get(id);
  if (!snap) return;
  const r = snap.row;
  const visualScene = buildVisualScene(snap);
  const history = state.histories.get(id) || [];

  const kpisEl = document.getElementById('society-kpis');
  if (kpisEl) kpisEl.innerHTML = buildSocietyKpis(r, state.detailMode === 'economist');

  const storyEl = document.getElementById('society-story');
  if (storyEl) storyEl.textContent = buildHumanStory(r, meta);

  const newsEl = document.getElementById('society-news-slot');
  if (newsEl) newsEl.innerHTML = renderChronicle(state.inspection ? state.inspection.chronicle : snap.latestNews, state.newsFilter);

  const entityEl = document.getElementById('society-entity-slot');
  if (entityEl) entityEl.innerHTML = renderEntityCard(visualScene, state.selectedEntity);

  const viabEl = document.getElementById('society-viability-slot');
  if (viabEl) viabEl.innerHTML = renderLiveViabilityCard(r, history, meta);

  if (state.visualMode === '3d' && controller3D) {
    controller3D.setScene(visualScene, meta, state.selectedEntity);
  }
}

// =========================================================================
// VIEW 3: COMPARAR, VIABILIDAD POR CONDICIONES Y EXPERIMENTOS
// =========================================================================
function renderCompare() {
  let inner = '';
  if (state.compareTab === 'live') {
    const metricOpts = Object.entries(CHART_METRICS)
      .map(([k, v]) => `<option value="${k}" ${state.compareMetric === k ? 'selected' : ''}>${esc(v.label)}</option>`)
      .join('');

    const ranked = state.selected
      .filter(id => state.snapshots.has(id))
      .map(id => ({ systemId: id, snap: state.snapshots.get(id), score: weightedScore(state.snapshots.get(id).row, state.config.priorities) }))
      .sort((a, b) => b.score - a.score);

    inner = `
      <div class="two-col">
        <div class="card">
          <div class="card-head">
            <div><h2>Evolución comparada en vivo</h2><p>Las 6 sociedades sobre la misma línea temporal</p></div>
            <select class="select-clean" id="compare-metric-picker">${metricOpts}</select>
          </div>
          <div class="legend-row">${renderLegend(ranked)}</div>
          <div class="chart-box"><canvas id="live-compare-chart" aria-label="Gráfico comparativo"></canvas></div>
        </div>

        <div class="card">
          <div class="card-head"><div><h2>Según lo que tú valoras</h2><p>Ajusta abajo qué importa más para ti</p></div></div>
          <div class="rank-list">
            ${ranked.map(item => {
              const m = sysMeta(item.systemId);
              return `
                <div class="rank-item">
                  <span class="rank-name"><span class="swatch" style="background:${m.color}"></span>${esc(m.name)}${item.snap.governedByUser ? ' ★' : ''}</span>
                  <div class="rank-track"><div class="rank-fill" style="width:${Math.max(4, Math.min(100, item.score))}%;background:${m.color}"></div></div>
                  <span class="rank-score">${fmt(item.score, 0)}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="card card-body" style="margin-top:18px">
        <details>
          <summary style="cursor:pointer;font-weight:700;font-size:14.5px">⚖ Personalizar tus prioridades sociales</summary>
          <div class="slider-grid" style="margin-top:14px">
            ${PRIORITIES.map(([k, lbl]) => {
              const val = Number(state.config.priorities[k] ?? 1);
              return `<div class="slider-field"><label>${lbl} <output data-priority-out="${k}">${fmt(val, 1)}</output></label><input type="range" min="0" max="3" step="0.1" value="${val}" data-priority="${k}"></div>`;
            }).join('')}
          </div>
        </details>
      </div>

      <div class="card" style="margin-top:18px">
        <div class="card-head">
          <div><h2>Resumen cara a cara (Año ${state.year} · Trim. ${state.qInYear})</h2><p>Haz clic en cualquier fila para entrar en esa sociedad</p></div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-secondary btn-sm" data-action="export-csv">CSV ↓</button>
            <button class="btn btn-secondary btn-sm" data-action="export-report">Informe TXT ↓</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sistema</th><th class="num">Nivel de vida</th><th class="num">Empleo</th><th class="num">Alquiler</th>
                <th class="num">Desigualdad</th><th class="num">PIB real</th><th class="num">Inflación</th>
                <th class="num">Deuda/PIB</th><th class="num">Auto.</th><th class="num">Recursos</th>
              </tr>
            </thead>
            <tbody>
              ${ranked.map(item => {
                const m = sysMeta(item.systemId);
                const r = item.snap.row;
                return `
                  <tr data-zoom-system="${m.id}" style="cursor:pointer">
                    <td><span class="swatch" style="background:${m.color}"></span><strong>${esc(m.name)}</strong>${item.snap.governedByUser ? ' ★' : ''}</td>
                    <td class="num">${fmt(r.wellbeing, 0)}/100</td>
                    <td class="num">${fmt(r.employment, 0)}%</td>
                    <td class="num">${fmt(r.rentBurden, 0)}%</td>
                    <td class="num">${fmt(r.giniIncome, 2)}</td>
                    <td class="num">${fmt(r.realGdp, 0)}</td>
                    <td class="num">${fmt(r.inflation, 1)}%</td>
                    <td class="num">${fmt(r.debtRatio, 0)}%</td>
                    <td class="num">${fmt(r.automationRate, 0)}%</td>
                    <td class="num">${fmt(r.resources, 0)}%</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (state.compareTab === 'viability') {
    inner = renderViabilityLab(state.viabilityResult, state.viabilityRunning, state.viabilityProgress, state.selectedViabilityCell);
  } else {
    const crisisOpts = LAB_EVENTS.map(e =>
      `<option value="${e.id}" ${state.config.batchCrisis.type === e.id ? 'selected' : ''}>${esc(e.name)}</option>`
    ).join('');

    const prog = state.batchRunning
      ? `<div style="margin-top:14px;padding:14px;border-radius:12px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.3)">
          <div style="display:flex;justify-content:space-between;font-size:13px"><strong>Simulando en segundo plano...</strong><span id="batch-numbers">${state.batchProgress.completed} / ${state.batchProgress.total}</span></div>
          <div class="progress-bar"><div class="progress-fill" id="batch-fill" style="width:${state.batchProgress.total ? (state.batchProgress.completed / state.batchProgress.total) * 100 : 0}%"></div></div>
          <div style="display:flex;justify-content:space-between;align-items:center"><small id="batch-status" style="color:var(--text-secondary)">${esc(state.batchProgress.system)} · réplica ${state.batchProgress.run}</small><button class="btn btn-danger btn-sm" data-action="cancel-batch">Cancelar</button></div>
        </div>`
      : '';

    const resTable = state.batchResult
      ? `
        <div class="chart-box" style="margin-bottom:14px"><canvas id="batch-chart"></canvas></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Sistema</th><th class="num">Nivel de vida</th><th class="num">PIB real (p05–p95)</th><th class="num">Paro</th><th class="num">Auto.</th><th class="num">Gini</th><th class="num">Deuda</th><th class="num">Reservas</th></tr>
            </thead>
            <tbody>
              ${state.batchResult.systems.map(s => {
                const m = sysMeta(s.systemId);
                const g = k => s.metrics[k] ? s.metrics[k].mean : 0;
                const gdp = s.metrics.realGdp;
                return `
                  <tr>
                    <td><span class="swatch" style="background:${m.color}"></span><strong>${esc(m.name)}</strong></td>
                    <td class="num">${fmt(g('wellbeing'), 1)}</td>
                    <td class="num">${fmt(gdp.mean, 0)} <small style="color:var(--text-muted)">(${fmt(gdp.p05, 0)}–${fmt(gdp.p95, 0)})</small></td>
                    <td class="num">${fmt(g('unemployment'), 1)}%</td>
                    <td class="num">${fmt(g('automationRate'), 0)}%</td>
                    <td class="num">${fmt(g('giniIncome'), 3)}</td>
                    <td class="num">${fmt(g('debtRatio'), 0)}%</td>
                    <td class="num">${fmt(g('resources'), 0)}%</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `
      : '<div style="padding:26px;text-align:center;color:var(--text-muted)">Pulsa <strong>Ejecutar simulación rápida</strong> para comparar décadas enteras con múltiples semillas aleatorias.</div>';

    inner = `
      <div class="card card-body" style="margin-bottom:18px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap">
          <div>
            <h2 style="margin:0 0 4px;font-size:18px">Simulación Rápida (Monte Carlo)</h2>
            <p style="margin:0;font-size:13.5px;color:var(--text-secondary)">Corre varias décadas de golpe y repite el experimento con distintas semillas para exportar datos.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-primary" data-action="run-batch" ${state.batchRunning ? 'disabled' : ''}>▶ Ejecutar simulación rápida</button>
            <button class="btn btn-secondary" data-action="export-csv">CSV ↓</button>
            <button class="btn btn-secondary" data-action="export-json">JSON ↓</button>
            <button class="btn btn-secondary" data-action="export-report">Informe ↓</button>
          </div>
        </div>
        <div class="form-grid" style="margin-top:16px">
          <div class="field"><label>Años a simular</label><input type="number" min="2" max="50" value="${state.config.batchYears}" data-setup="batchYears"></div>
          <div class="field"><label>Repeticiones (semillas)</label><select data-setup="batchRuns"><option value="1" ${state.config.batchRuns == 1 ? 'selected' : ''}>1 · prueba rápida</option><option value="5" ${state.config.batchRuns == 5 ? 'selected' : ''}>5 · estándar</option><option value="15" ${state.config.batchRuns == 15 ? 'selected' : ''}>15 · robusto</option></select></div>
          <div class="field"><label>Crisis programada</label><select data-batch-crisis="type">${crisisOpts}</select></div>
          <div class="field"><label>Año de la crisis</label><input type="number" min="1" max="45" value="${state.config.batchCrisis.year}" data-batch-crisis="year"></div>
        </div>
        ${prog}
      </div>
      <div class="card card-body">${resTable}</div>
    `;
  }

  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Análisis, Viabilidad y Experimentos</span>
        <h1>¿Cuándo funciona o fracasa cada sistema?</h1>
        <p>Compara trayectorias en vivo o prueba los 6 sistemas bajo 8 condiciones sociales y económicas extremas.</p>
      </div>
      <div class="header-controls">
        <div class="segmented">
          <button class="seg-btn ${state.compareTab === 'live' ? 'active' : ''}" data-compare-tab="live">En vivo</button>
          <button class="seg-btn ${state.compareTab === 'viability' ? 'active' : ''}" data-compare-tab="viability">Viabilidad por condiciones</button>
          <button class="seg-btn ${state.compareTab === 'batch' ? 'active' : ''}" data-compare-tab="batch">Lote y Exportar</button>
        </div>
      </div>
    </div>
    ${inner}
  `;
}

// =========================================================================
// VIEW 4: CÓMO FUNCIONA EL MODELO
// =========================================================================
function renderModel() {
  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Transparencia · Motor v${ENGINE_VERSION}</span>
        <h1>Cómo funciona esta simulación por dentro.</h1>
        <p>Cada trimestre se simulan familias reales, empresas, bancos, viviendas, 5 ciudades, comercio exterior y política con contabilidad cerrada y visualización 2D/3D.</p>
      </div>
      <button class="btn btn-secondary" data-nav="observatory">← Volver a los 6 mundos</button>
    </div>

    <div class="two-col" style="margin-bottom:18px">
      <div class="card card-body">
        <h2 style="margin:0 0 12px;font-size:17px">Qué ocurre cada trimestre</h2>
        <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:9px;color:var(--text-secondary);font-size:14px">
          <li><strong style="color:var(--text)">Vida de las personas:</strong> nacen, estudian, buscan trabajo en empresas de su ciudad, pagan alquiler o hipoteca, compran primero esenciales, envejecen, se jubilan y acumulan una biografía real clicable en 2D y 3D.</li>
          <li><strong style="color:var(--text)">Empresas y tecnología:</strong> nacen startups/cooperativas/unidades públicas, automatizan cuando les sale rentable y quiebran si acumulan pérdidas.</li>
          <li><strong style="color:var(--text)">Vivienda, banca y viabilidad:</strong> las burbujas, la deuda soberana, el envejecimiento o el agotamiento hídrico ponen a prueba los 5 pilares de viabilidad de cada sistema.</li>
        </ul>
      </div>

      <div class="card card-body">
        <h2 style="margin:0 0 12px;font-size:17px">Los 6 sistemas explicados en sencillo</h2>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${SYSTEMS.map(s => `
            <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border-left:3px solid ${s.color}">
              <strong style="font-size:14px">${esc(s.name)}</strong>
              <p style="margin:3px 0 0;font-size:12.5px;color:var(--text-secondary)">${esc(s.premise)}</p>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="card card-body">
      <h2 style="margin:0 0 12px;font-size:17px">Glosario de indicadores</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Indicador</th><th>Grupo</th><th>Qué mide</th></tr></thead>
          <tbody>
            ${METRIC_CATALOG.map(m => `<tr><td><strong>${esc(m.name)}</strong></td><td>${esc(m.group)}</td><td style="white-space:normal">${esc(m.formula)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// =========================================================================
// COUNTRY SETUP MODAL
// =========================================================================
function renderSetupModal() {
  const modalBody = document.getElementById('setup-modal-body');
  if (!modalBody) return;
  const arch = getArchetype(state.config.archetypeId);
  const eff = { ...arch.profile, ...(state.config.initialOverrides || {}) };

  const govOpts = '<option value="">Ninguno (los 6 evolucionan solos)</option>' +
    SYSTEMS.map(s => `<option value="${s.id}" ${state.config.governorSystemId === s.id ? 'selected' : ''}>Empezar gobernando ${esc(s.name)}</option>`).join('');

  modalBody.innerHTML = `
    <div class="modal-head">
      <div>
        <h2>Elige qué tipo de país quieres simular</h2>
        <p>Los 6 sistemas económicos empezarán desde exactamente este mismo punto de partida.</p>
      </div>
      <button class="close-btn" data-action="close-setup" aria-label="Cerrar">×</button>
    </div>

    <div class="archetype-grid">
      ${ARCHETYPES.map(a => `
        <button class="arch-card ${state.config.archetypeId === a.id ? 'selected' : ''}" data-pick-archetype="${a.id}">
          <strong>${esc(a.name)}</strong>
          <p>${esc(a.tagline)}</p>
          <div class="arch-pills">
            <span>Edad media ${a.profile.medianAge}</span>
            <span>Deuda ${Math.round(a.profile.publicDebtToGdp * 100)}%</span>
            <span>Recursos ${a.profile.resourceMultiplier}x</span>
          </div>
        </button>
      `).join('')}
    </div>

    <details class="adv-accordion">
      <summary>⚙ Ajustes avanzados (población, semilla, deuda inicial, sistemas activos...)</summary>
      <div class="form-grid">
        <div class="field"><label>Familias simuladas</label><input type="number" min="200" max="3000" step="100" value="${state.config.population}" data-setup="population"></div>
        <div class="field"><label>Empresas iniciales</label><input type="number" min="20" max="120" step="5" value="${state.config.firms}" data-setup="firms"></div>
        <div class="field"><label>Semilla aleatoria</label><input type="number" value="${state.config.seed}" data-setup="seed"></div>
        <div class="field"><label>Info del Planificador IA</label>
          <select data-setup="plannerMode">
            <option value="imperfect" ${state.config.plannerMode === 'imperfect' ? 'selected' : ''}>Realista (con errores y retrasos)</option>
            <option value="perfect" ${state.config.plannerMode === 'perfect' ? 'selected' : ''}>Perfecta actual (sin ver futuro)</option>
          </select>
        </div>
        <div class="field"><label>Deuda inicial (% PIB)</label><input type="number" min="0" max="200" step="5" value="${Math.round(eff.publicDebtToGdp * 100)}" data-init-override="publicDebtToGdp" data-pct="1"></div>
        <div class="field"><label>Automatización inicial (%)</label><input type="number" min="2" max="55" step="2" value="${Math.round(eff.initialAutomation * 100)}" data-init-override="initialAutomation" data-pct="1"></div>
        <div class="field"><label>Modo Gobernante inicial</label><select data-setup="governorSystemId">${govOpts}</select></div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
        ${SYSTEMS.map(s => `
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">
            <input type="checkbox" style="accent-color:var(--accent)" data-system-toggle="${s.id}" ${state.selected.includes(s.id) ? 'checked' : ''}>
            <span>${esc(s.name)}</span>
          </label>
        `).join('')}
      </div>
    </details>

    <div style="display:flex;justify-content:flex-end;gap:10px">
      <button class="btn btn-secondary" data-action="close-setup">Cancelar</button>
      <button class="btn btn-primary" data-action="apply-setup">▶ Crear esta sociedad y empezar</button>
    </div>
  `;
}

function openSetupModal() { renderSetupModal(); document.getElementById('setup-modal')?.classList.remove('hidden'); }
function closeSetupModal() { document.getElementById('setup-modal')?.classList.add('hidden'); }

// =========================================================================
// CANVAS LIFECYCLE (2D ANIMATION LOOP + 3D CONTROLLER)
// =========================================================================
function syncVisualStage() {
  if (state.page === 'society' && state.societyTab === 'map') {
    const snap = state.snapshots.get(state.focusedSystemId);
    if (!snap) return;
    const meta = sysMeta(state.focusedSystemId);
    const visualScene = buildVisualScene(snap);

    if (state.visualMode === '3d') {
      const c3d = document.getElementById('world-3d-canvas');
      if (c3d) {
        if (controller3DCanvas !== c3d) {
          destroy3D();
          controller3DCanvas = c3d;
          controller3D = create3DController(c3d, {
            onSelectEntity: entity => {
              state.selectedEntity = entity;
              if (entity && entity.type === 'region') {
                state.selectedRegionIdx = entity.index;
                state.cityIndex = entity.index;
                controller3D?.focusCity(entity.index);
              }
              const slot = document.getElementById('society-entity-slot');
              if (slot) slot.innerHTML = renderEntityCard(buildVisualScene(state.snapshots.get(state.focusedSystemId)), state.selectedEntity);
              controller3D?.setScene(buildVisualScene(state.snapshots.get(state.focusedSystemId)), sysMeta(state.focusedSystemId), state.selectedEntity);
            }
          });
        }
        controller3D.setScene(visualScene, meta, state.selectedEntity);
      }
      return;
    }

    destroy3D();
    const c2d = document.getElementById('world-2d-canvas');
    if (c2d) {
      if (state.visualMode === '2d-city') {
        drawCity2D(c2d, visualScene, state.cityIndex, state.selectedEntity, meta.color);
      } else {
        drawCountry2D(c2d, visualScene, state.selectedRegionIdx, meta.color);
      }
    }
    return;
  }

  destroy3D();
  if (state.page === 'observatory') {
    document.querySelectorAll('canvas[data-spark]').forEach(canvas => {
      const id = canvas.dataset.spark;
      drawSparkline(canvas, state.histories.get(id) || [], state.detailMode === 'economist' ? 'realGdp' : 'wellbeing', sysMeta(id).color);
    });
  } else if (state.page === 'society' && state.societyTab === 'agents') {
    const pyrCanvas = document.querySelector('canvas[data-pyramid]');
    if (pyrCanvas && state.inspection && state.inspection.pyramid) {
      drawAgePyramid(pyrCanvas, state.inspection.pyramid, sysMeta(state.focusedSystemId).color);
    }
  } else if (state.page === 'compare') {
    if (state.compareTab === 'live') {
      const chartCanvas = document.getElementById('live-compare-chart');
      if (chartCanvas) {
        const seriesList = state.selected.filter(id => state.histories.has(id)).map(id => ({ systemId: id, history: state.histories.get(id) }));
        drawLineChart(chartCanvas, seriesList, state.compareMetric, state.config.priorities);
      }
    } else if (state.compareTab === 'batch' && state.batchResult) {
      const batchCanvas = document.getElementById('batch-chart');
      if (batchCanvas) drawLineChart(batchCanvas, state.batchResult.systems, 'wellbeing', state.config.priorities);
    }
  }
}

function renderPage() {
  const content = document.getElementById('content');
  if (!content) return;
  if (state.page !== 'society' || state.societyTab !== 'map' || state.visualMode !== '3d') {
    destroy3D();
  }
  if (state.page === 'observatory') content.innerHTML = renderObservatory();
  else if (state.page === 'society') content.innerHTML = renderSocietyZoom();
  else if (state.page === 'compare') content.innerHTML = renderCompare();
  else content.innerHTML = renderModel();
  syncVisualStage();
}

function updateBatchProgress() {
  const num = document.getElementById('batch-numbers');
  const st = document.getElementById('batch-status');
  const fill = document.getElementById('batch-fill');
  if (num) num.textContent = `${state.batchProgress.completed} / ${state.batchProgress.total}`;
  if (st) st.textContent = `${state.batchProgress.system} · réplica ${state.batchProgress.run}`;
  if (fill && state.batchProgress.total) fill.style.width = `${(state.batchProgress.completed / state.batchProgress.total) * 100}%`;
}

function updateViabilityProgress() {
  const num = document.getElementById('viability-numbers');
  const st = document.getElementById('viability-status');
  const fill = document.getElementById('viability-fill');
  if (num) num.textContent = `${state.viabilityProgress.completed} / ${state.viabilityProgress.total}`;
  if (st) st.textContent = `${state.viabilityProgress.regime || ''} · ${state.viabilityProgress.system || ''}`;
  if (fill) fill.style.width = `${state.viabilityProgress.pct || 0}%`;
}

// Continuous 60fps animation loop for 2D modes (3D runs its own RAF inside controller3D)
function anim2DLoop() {
  if (state.page === 'society' && state.societyTab === 'map' && state.visualMode !== '3d') {
    const c2d = document.getElementById('world-2d-canvas');
    const snap = state.snapshots.get(state.focusedSystemId);
    if (c2d && snap) {
      const meta = sysMeta(state.focusedSystemId);
      const scene = buildVisualScene(snap);
      if (state.visualMode === '2d-city') drawCity2D(c2d, scene, state.cityIndex, state.selectedEntity, meta.color);
      else drawCountry2D(c2d, scene, state.selectedRegionIdx, meta.color);
    }
  }
  requestAnimationFrame(anim2DLoop);
}
requestAnimationFrame(anim2DLoop);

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
// EVENTS
// =========================================================================
document.addEventListener('click', event => {
  const target = event.target;
  const toolsMenu = document.getElementById('tools-menu');

  if (toolsMenu && !toolsMenu.classList.contains('hidden') && !target.closest('.popover-wrap')) {
    toolsMenu.classList.add('hidden');
  }
  if (target && target.id === 'setup-modal') { closeSetupModal(); return; }

  // 2D Canvas click picking (Country -> zoom into city! City -> inspect firm or citizen!)
  if (target && target.id === 'world-2d-canvas') {
    const hit = hitTest2D(target, event.clientX, event.clientY);
    if (hit && hit.type === 'region') {
      state.selectedRegionIdx = hit.index;
      state.cityIndex = hit.index;
      state.selectedEntity = hit;
      // Clicking a city in 2D Country dives straight into 2D Living City!
      if (state.visualMode === '2d-country') {
        state.visualMode = '2d-city';
        renderPage();
        return;
      }
    } else {
      state.selectedEntity = hit;
    }
    const slot = document.getElementById('society-entity-slot');
    const snap = state.snapshots.get(state.focusedSystemId);
    if (slot && snap) slot.innerHTML = renderEntityCard(buildVisualScene(snap), state.selectedEntity);
    return;
  }

  const navBtn = target.closest('[data-nav]');
  if (navBtn) {
    event.preventDefault();
    state.page = navBtn.dataset.nav;
    updateChrome();
    renderPage();
    return;
  }

  if (target.closest('[data-open-viability]')) {
    state.page = 'compare';
    state.compareTab = 'viability';
    updateChrome();
    renderPage();
    return;
  }

  const visModeBtn = target.closest('[data-visual-mode]');
  if (visModeBtn) {
    state.visualMode = visModeBtn.dataset.visualMode;
    renderPage();
    return;
  }

  const cityFocusBtn = target.closest('[data-city-focus]');
  if (cityFocusBtn) {
    const val = cityFocusBtn.dataset.cityFocus;
    if (val === 'all') {
      state.selectedRegionIdx = null;
      controller3D?.focusCity(null);
      renderPage();
    } else {
      const idx = Number(val);
      state.cityIndex = idx;
      state.selectedRegionIdx = idx;
      if (state.visualMode === '3d' && controller3D) {
        controller3D.focusCity(idx);
        document.querySelectorAll('[data-city-focus]').forEach(b => b.classList.toggle('active', b.dataset.cityFocus === String(idx)));
      } else {
        renderPage();
      }
    }
    return;
  }

  const camBtn = target.closest('[data-cam]');
  if (camBtn && controller3D) {
    const c = camBtn.dataset.cam;
    if (c === 'rot-left') controller3D.rotateBy(-0.45, 0);
    else if (c === 'rot-right') controller3D.rotateBy(0.45, 0);
    else if (c === 'zoom-in') controller3D.setZoom(1.22);
    else if (c === 'zoom-out') controller3D.setZoom(0.82);
    else if (c === 'reset') {
      state.selectedRegionIdx = null;
      controller3D.resetCamera();
    }
    return;
  }

  // Click cross-links inside Biography / Firm cards (person -> employer firm, firm -> employee!)
  const inspFirm = target.closest('[data-inspect-firm]');
  if (inspFirm) {
    state.selectedEntity = { type: 'firm', id: Number(inspFirm.dataset.inspectFirm) };
    patchLiveSocietyPanels();
    return;
  }
  const inspCit = target.closest('[data-inspect-citizen]');
  if (inspCit) {
    state.selectedEntity = { type: 'citizen', id: Number(inspCit.dataset.inspectCitizen) };
    patchLiveSocietyPanels();
    return;
  }

  const modeBtn = target.closest('[data-detail-mode]');
  if (modeBtn) { state.detailMode = modeBtn.dataset.detailMode; persistConfig(); renderPage(); return; }

  const socTab = target.closest('[data-society-tab]');
  if (socTab) { state.societyTab = socTab.dataset.societyTab; renderPage(); return; }

  const cmpTab = target.closest('[data-compare-tab]');
  if (cmpTab) { state.compareTab = cmpTab.dataset.compareTab; renderPage(); return; }

  const zoomEl = target.closest('[data-zoom-system]');
  if (zoomEl) {
    state.focusedSystemId = zoomEl.dataset.zoomSystem;
    state.selectedRegionIdx = null;
    state.selectedEntity = null;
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
    state.selectedEntity = null;
    worker.postMessage({ type: 'SET_FOCUS', systemId: state.focusedSystemId });
    renderPage();
    return;
  }

  const viabCell = target.closest('[data-viability-cell]');
  if (viabCell) {
    state.selectedViabilityCell = viabCell.dataset.viabilityCell;
    renderPage();
    return;
  }

  const loadRegimeBtn = target.closest('[data-load-regime]');
  if (loadRegimeBtn) {
    const reg = VIABILITY_REGIMES.find(x => x.id === loadRegimeBtn.dataset.loadRegime);
    if (reg) {
      state.config.archetypeId = reg.archetypeId;
      state.config.initialOverrides = { ...(reg.initialOverrides || {}) };
      state.config.scheduledCrisis = reg.crisis ? { ...reg.crisis } : null;
      state.activeRegimeLabel = reg.name;
      initSimulation();
      state.page = 'observatory';
      updateChrome();
      toast(`Escenario cargado: ${reg.name}. Pulsa Simular para verlo en vivo.`);
    }
    return;
  }

  const injectBtn = target.closest('[data-inject]');
  if (injectBtn) {
    worker.postMessage({ type: 'INJECT_EVENT', eventType: injectBtn.dataset.inject, severity: 0.68 });
    toolsMenu?.classList.add('hidden');
    return;
  }

  const govAction = target.closest('[data-governor-action]');
  if (govAction && !govAction.disabled) {
    worker.postMessage({ type: 'GOVERNOR_ACTION', systemId: govAction.dataset.systemId, actionId: govAction.dataset.governorAction });
    toast('Medida aplicada en ' + sysMeta(govAction.dataset.systemId).name);
    return;
  }

  const newsBtn = target.closest('[data-news-filter]');
  if (newsBtn) { state.newsFilter = newsBtn.dataset.newsFilter; renderPage(); return; }

  const inspBtn = target.closest('[data-inspector-tab]');
  if (inspBtn) { state.inspectorTab = inspBtn.dataset.inspectorTab; renderPage(); return; }

  const selRegion = target.closest('[data-select-region]');
  if (selRegion) {
    const idx = Number(selRegion.dataset.selectRegion);
    state.selectedRegionIdx = state.selectedRegionIdx === idx ? null : idx;
    renderPage();
    return;
  }
  if (target.closest('[data-clear-region]')) { state.selectedRegionIdx = null; renderPage(); return; }

  const archBtn = target.closest('[data-pick-archetype]');
  if (archBtn) {
    state.config.archetypeId = archBtn.dataset.pickArchetype;
    state.config.initialOverrides = {};
    state.config.scheduledCrisis = null;
    state.activeRegimeLabel = null;
    renderSetupModal();
    return;
  }

  const actionBtn = target.closest('[data-action]');
  if (actionBtn) {
    const act = actionBtn.dataset.action;
    if (act === 'toggle-play') {
      worker.postMessage({ type: state.playing ? 'PAUSE' : 'PLAY' });
    } else if (act === 'cycle-speed') {
      const nextIdx = (SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length;
      state.speed = SPEEDS[nextIdx];
      worker.postMessage({ type: 'SET_SPEED', speed: state.speed });
      updateChrome();
    } else if (act === 'toggle-tools-menu') {
      toolsMenu?.classList.toggle('hidden');
    } else if (act === 'step') {
      worker.postMessage({ type: 'STEP' });
      toolsMenu?.classList.add('hidden');
    } else if (act === 'reset-worlds') {
      initSimulation();
      toolsMenu?.classList.add('hidden');
      toast('Simulación reiniciada al Año 1.');
    } else if (act === 'open-setup') {
      openSetupModal();
    } else if (act === 'close-setup') {
      closeSetupModal();
    } else if (act === 'apply-setup') {
      closeSetupModal();
      state.activeRegimeLabel = null;
      initSimulation();
      state.page = 'observatory';
      updateChrome();
      toast('Nueva sociedad creada en los 6 sistemas.');
    } else if (act === 'run-viability') {
      state.viabilityRunning = true;
      state.viabilityProgress = { completed: 0, total: VIABILITY_REGIMES.length * state.selected.length, pct: 0, regime: '', system: '' };
      renderPage();
      worker.postMessage({
        type: 'RUN_VIABILITY_MATRIX',
        selected: state.selected,
        years: 15,
        population: 400,
        firms: 30,
        seed: state.config.seed
      });
    } else if (act === 'run-batch') {
      state.batchRunning = true;
      state.batchProgress = { completed: 0, total: state.config.batchRuns * state.selected.length, run: 1, system: '' };
      renderPage();
      worker.postMessage({
        type: 'RUN_BATCH',
        selected: state.selected,
        config: { ...state.config, years: state.config.batchYears, runs: state.config.batchRuns, crisis: state.config.batchCrisis }
      });
    } else if (act === 'cancel-batch') {
      worker.postMessage({ type: 'CANCEL_BATCH' });
      worker.postMessage({ type: 'CANCEL_VIABILITY_MATRIX' });
    } else if (act === 'export-csv') {
      downloadFile('economic-systems-lab.csv', resultToCsv(exportSource()), 'text/csv;charset=utf-8');
    } else if (act === 'export-json') {
      downloadFile('economic-systems-lab.json', JSON.stringify(exportSource(), null, 2), 'application/json');
    } else if (act === 'export-report') {
      downloadFile('economic-systems-lab-informe.txt', resultToReport(exportSource()), 'text/plain;charset=utf-8');
    }
  }
});

document.addEventListener('change', event => {
  const el = event.target;
  if (el.id === 'compare-metric-picker') {
    state.compareMetric = el.value;
    renderPage();
  } else if (el.dataset.toggleGovernor) {
    const id = el.dataset.toggleGovernor;
    worker.postMessage({ type: 'TOGGLE_GOVERNOR', systemId: id, enabled: el.checked });
    toast(el.checked ? `Ahora gobiernas ${sysMeta(id).name}.` : `${sysMeta(id).name} vuelve a piloto automático.`);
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
    if (state.page === 'compare' && state.compareTab === 'live') renderPage();
  }
});

window.addEventListener('resize', () => {
  if (state.page !== 'society' || state.visualMode !== '3d') syncVisualStage();
});

// Boot
initSimulation();
