import { SYSTEMS } from '../systems/catalog.js';
import { getArchetype } from '../systems/archetypes.js';
import { createWorld, cloneWorld, adaptWorldToSystem } from '../core/world.js';
import { generateQuarterEvent } from '../core/events.js';
import { stepQuarter, createWorldSnapshot, createDeepInspection } from '../core/simulator.js';
import { applyGovernorAction } from '../core/politics.js';
import { runExperiment } from '../core/experiment.js';
import { runViabilityMatrix, VIABILITY_REGIMES } from '../core/viability.js';

let config = null;
let worlds = new Map();
let histories = new Map();
let quarter = 0;
let playing = false;
let speed = 4;
let timer = null;
let focusedSystemId = 'free-market';
let pendingLabShock = null;
let scheduledCrisis = null;
let batchAbort = null;
let viabilityAbort = null;

function initWorlds(nextConfig) {
  stopTimer();
  playing = false;
  config = nextConfig;
  quarter = 0;
  pendingLabShock = null;
  scheduledCrisis = (nextConfig && nextConfig.scheduledCrisis && nextConfig.scheduledCrisis.type !== 'none')
    ? { ...nextConfig.scheduledCrisis }
    : null;
  worlds.clear();
  histories.clear();

  const archetype = getArchetype(config.archetypeId || 'mature-industrial');
  const baseWorld = createWorld({
    population: config.population || 1000,
    firms: config.firms || 50,
    seed: config.seed || 20261104,
    archetypeId: archetype.id,
    initialOverrides: config.initialOverrides || {}
  });

  const activeSystems = SYSTEMS.filter(s => !config.selected || config.selected.includes(s.id));
  const snapshots = [];

  for (const system of activeSystems) {
    const w = adaptWorldToSystem(cloneWorld(baseWorld), system);
    if (config.governorSystemId && config.governorSystemId === system.id) {
      w.politics.governedByUser = true;
    }
    worlds.set(system.id, w);
    histories.set(system.id, []);
    const ev0 = generateQuarterEvent(((config.seed || 20261104) + 9176) >>> 0, 0, w.profile.climateRisk, null);
    const row = stepQuarter(w, system, ev0, config);
    histories.get(system.id).push(compactRow(row));
    snapshots.push(createWorldSnapshot(w, system, row));
  }
  quarter = 1;
  if (!worlds.has(focusedSystemId) && activeSystems.length) {
    focusedSystemId = activeSystems[0].id;
  }

  postMessage({
    type: 'STATE_INIT',
    quarter,
    year: 1,
    qInYear: 1,
    playing,
    speed,
    snapshots,
    histories: Object.fromEntries(histories.entries()),
    inspection: buildFocusedInspection()
  });
}

function compactRow(row) {
  return {
    quarter: row.quarter,
    year: row.year,
    qInYear: row.qInYear,
    label: row.label,
    realGdp: row.realGdp,
    wellbeing: row.wellbeing,
    employment: row.employment,
    unemployment: row.unemployment,
    automationRate: row.automationRate,
    cleanShare: row.cleanShare,
    giniIncome: row.giniIncome,
    giniWealth: row.giniWealth,
    rentBurden: row.rentBurden,
    homePriceAvg: row.homePriceAvg,
    inflation: row.inflation,
    baseRate: row.baseRate,
    bankNplRatio: row.bankNplRatio,
    bankEquityRatio: row.bankEquityRatio,
    banksStressed: row.banksStressed,
    debtRatio: row.debtRatio,
    publicArrears: row.publicArrears,
    taxRevenue: row.taxRevenue,
    fiscalSpending: row.fiscalSpending,
    tradeBalanceRatio: row.tradeBalanceRatio,
    fxRate: row.fxRate,
    socialCohesion: row.socialCohesion,
    legitimacy: row.legitimacy,
    unrest: row.unrest,
    strikeRate: row.strikeRate,
    emissions: row.emissions,
    resources: row.resources,
    productivity: row.productivity,
    innovation: row.innovation,
    resilience: row.resilience,
    freedom: row.freedom,
    population: row.population,
    medianAge: row.medianAge,
    dependencyRatio: row.dependencyRatio,
    companiesActive: row.companiesActive,
    essentialAccess: row.essentialAccess,
    wages: row.wages,
    privateCapital: row.privateCapital,
    cooperativeDividend: row.cooperativeDividend,
    publicDividend: row.publicDividend,
    retainedInvestment: row.retainedInvestment,
    score: row.score,
    resourceBalances: row.resourceBalances,
    sectorResults: row.sectorResults,
    moneyBalances: row.moneyBalances
  };
}

function buildFocusedInspection() {
  const w = worlds.get(focusedSystemId);
  const sys = SYSTEMS.find(s => s.id === focusedSystemId);
  if (!w || !sys) return null;
  return createDeepInspection(w, sys);
}

function tickOnce() {
  if (!config || worlds.size === 0) return;
  const archetype = getArchetype(config.archetypeId || 'mature-industrial');
  const climateRisk = Number((config.initialOverrides && config.initialOverrides.climateRisk) ?? archetype.profile.climateRisk);

  let injected = null;
  if (pendingLabShock && pendingLabShock.remainingQuarters > 0) {
    injected = { type: pendingLabShock.type, severity: pendingLabShock.severity };
    pendingLabShock.remainingQuarters -= 1;
    if (pendingLabShock.remainingQuarters <= 0) pendingLabShock = null;
  } else if (scheduledCrisis && scheduledCrisis.type && scheduledCrisis.type !== 'none') {
    const startQ = Number(scheduledCrisis.year || 4) * 4;
    const dur = scheduledCrisis.type === 'technology' ? 2 : 6;
    if (quarter >= startQ && quarter < startQ + dur) {
      injected = { type: scheduledCrisis.type, severity: scheduledCrisis.severity ?? 0.75 };
    }
  }

  const ev = generateQuarterEvent(((config.seed || 20261104) + 9176) >>> 0, quarter, climateRisk, injected);
  const snapshots = [];

  for (const [sysId, w] of worlds.entries()) {
    const sys = SYSTEMS.find(s => s.id === sysId);
    const row = stepQuarter(w, sys, ev, config);
    const hist = histories.get(sysId);
    hist.push(compactRow(row));
    if (hist.length > 400) hist.shift();
    snapshots.push(createWorldSnapshot(w, sys, row));
  }

  quarter += 1;
  const year = Math.floor((quarter - 1) / 4) + 1;
  const qInYear = ((quarter - 1) % 4) + 1;

  postMessage({
    type: 'TICK',
    quarter,
    year,
    qInYear,
    playing,
    speed,
    activeShock: pendingLabShock ? { ...pendingLabShock } : null,
    snapshots,
    inspection: buildFocusedInspection()
  });
}

function stopTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function scheduleNextTick() {
  stopTimer();
  if (!playing) return;
  const delay = speed >= 50 ? 20 : speed >= 12 ? 85 : speed >= 4 ? 250 : 850;
  timer = setTimeout(() => {
    if (!playing) return;
    const stepsPerFrame = speed >= 50 ? 2 : 1;
    for (let i = 0; i < stepsPerFrame; i += 1) tickOnce();
    scheduleNextTick();
  }, delay);
}

self.onmessage = async event => {
  const msg = event.data || {};
  try {
    switch (msg.type) {
      case 'INIT_WORLDS':
        initWorlds(msg.config);
        break;
      case 'PLAY':
        playing = true;
        scheduleNextTick();
        postMessage({ type: 'STATUS', playing, speed });
        break;
      case 'PAUSE':
        playing = false;
        stopTimer();
        postMessage({ type: 'STATUS', playing, speed });
        break;
      case 'STEP':
        playing = false;
        stopTimer();
        tickOnce();
        postMessage({ type: 'STATUS', playing, speed });
        break;
      case 'SET_SPEED':
        speed = Number(msg.speed) || 4;
        if (playing) scheduleNextTick();
        postMessage({ type: 'STATUS', playing, speed });
        break;
      case 'SET_FOCUS':
        focusedSystemId = msg.systemId;
        postMessage({ type: 'INSPECTION', inspection: buildFocusedInspection() });
        break;
      case 'INJECT_EVENT':
        pendingLabShock = {
          type: msg.eventType,
          severity: Number(msg.severity ?? 0.65),
          remainingQuarters: msg.eventType === 'technology' ? 2 : 4
        };
        postMessage({ type: 'SHOCK_SCHEDULED', activeShock: { ...pendingLabShock } });
        break;
      case 'TOGGLE_GOVERNOR': {
        const w = worlds.get(msg.systemId);
        const sys = SYSTEMS.find(s => s.id === msg.systemId);
        if (w && sys) {
          w.politics.governedByUser = Boolean(msg.enabled);
          postMessage({
            type: 'WORLD_UPDATED',
            snapshot: createWorldSnapshot(w, sys, w._lastRow),
            inspection: msg.systemId === focusedSystemId ? buildFocusedInspection() : null
          });
        }
        break;
      }
      case 'GOVERNOR_ACTION': {
        const w = worlds.get(msg.systemId);
        const sys = SYSTEMS.find(s => s.id === msg.systemId);
        if (w && sys) {
          applyGovernorAction(w, msg.actionId);
          postMessage({
            type: 'WORLD_UPDATED',
            snapshot: createWorldSnapshot(w, sys, w._lastRow),
            inspection: msg.systemId === focusedSystemId ? buildFocusedInspection() : null
          });
        }
        break;
      }
      case 'UPDATE_PRIORITIES':
        if (config) config.priorities = msg.priorities;
        break;
      case 'RUN_BATCH': {
        if (batchAbort) batchAbort.abort();
        batchAbort = new AbortController();
        const activeSystems = SYSTEMS.filter(s => msg.selected.includes(s.id));
        const result = await runExperiment(msg.config, activeSystems, {
          signal: batchAbort.signal,
          onProgress: progress => postMessage({ type: 'BATCH_PROGRESS', progress })
        });
        postMessage({ type: 'BATCH_DONE', result });
        break;
      }
      case 'CANCEL_BATCH':
        if (batchAbort) batchAbort.abort();
        break;
      case 'RUN_VIABILITY_MATRIX': {
        if (viabilityAbort) viabilityAbort.abort();
        viabilityAbort = new AbortController();
        const activeSystems = SYSTEMS.filter(s => !msg.selected || msg.selected.includes(s.id));
        const result = await runViabilityMatrix({
          systems: activeSystems,
          regimes: VIABILITY_REGIMES,
          years: Number(msg.years) || 15,
          population: Number(msg.population) || 400,
          firms: Number(msg.firms) || 30,
          seed: Number(msg.seed) || 20261104,
          signal: viabilityAbort.signal,
          onProgress: progress => postMessage({ type: 'VIABILITY_PROGRESS', progress })
        });
        postMessage({ type: 'VIABILITY_DONE', result });
        break;
      }
      case 'CANCEL_VIABILITY_MATRIX':
        if (viabilityAbort) viabilityAbort.abort();
        break;
    }
  } catch (error) {
    if (error && error.name === 'AbortError') {
      postMessage({ type: 'BATCH_CANCELLED' });
    } else {
      postMessage({ type: 'ERROR', message: error?.message || String(error) });
    }
  }
};
