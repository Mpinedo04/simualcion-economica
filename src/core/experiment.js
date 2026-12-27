import { createWorld, cloneWorld, makeShockSchedule } from './world.js';
import { simulateOne, summarizeRuns, HISTORY_METRICS } from './simulator.js';

export const ENGINE_VERSION = '0.2.0';
export const AGGREGATE_METRICS = Array.from(new Set(HISTORY_METRICS.concat([
  'growth', 'hoursPerWorker', 'nominalGdp', 'waterAccess', 'taxRevenue', 'fiscalSpending', 'debt',
  'publicArrears', 'publicTreasury', 'companyDebt', 'greenCapital', 'energySupply', 'companiesActive', 'profit', 'wages', 'investment', 'transfers', 'publicGuarantee', 'shortages'
  , 'privateCapital', 'cooperativeDividend', 'publicDividend', 'retainedInvestment'
])));

function copyConfig(config) {
  return JSON.parse(JSON.stringify(config));
}

export async function runExperiment(config, systems, options = {}) {
  const population = Math.max(100, Math.min(100_000, Math.round(Number(config.population) || 1000)));
  const firmCount = Math.max(10, Math.min(1000, Math.round(Number(config.firms) || 20)));
  const years = Math.max(1, Math.min(100, Math.round(Number(config.years) || 50)));
  const runs = Math.max(1, Math.min(500, Math.round(Number(config.runs) || 1)));
  const seed = Number(config.seed) >>> 0 || 1;
  const normalized = { ...copyConfig(config), population, firms: firmCount, years, runs, seed };
  const replicaSeeds = Array.from({ length: runs }, (_, index) => (seed + index * 104729) >>> 0);
  const shockSeeds = replicaSeeds.map(runSeed => (runSeed + 9176) >>> 0);
  const collections = systems.map(system => ({ systemId: system.id, runs: [] }));
  const shockScheduleTemplate = normalized.crisis || { type: 'none', year: 15, severity: 0.5 };
  let completed = 0;
  const total = runs * systems.length;
  for (let runIndex = 0; runIndex < runs; runIndex += 1) {
    if (options.signal && options.signal.aborted) throw new DOMException('Simulación cancelada', 'AbortError');
    const runSeed = replicaSeeds[runIndex];
    const shocks = makeShockSchedule(shockSeeds[runIndex], years, shockScheduleTemplate);
    const initialWorld = createWorld({ population, firms: firmCount, seed: runSeed });
    for (let systemIndex = 0; systemIndex < systems.length; systemIndex += 1) {
      if (options.signal && options.signal.aborted) throw new DOMException('Simulación cancelada', 'AbortError');
      const world = cloneWorld(initialWorld);
      const result = simulateOne(world, systems[systemIndex], shocks, normalized);
      collections[systemIndex].runs.push(result);
      completed += 1;
      if (options.onProgress) options.onProgress({ completed, total, run: runIndex + 1, runs, system: systems[systemIndex].name });
      if (completed % Math.max(1, Math.floor(systems.length / 2)) === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
  }
  return {
    version: ENGINE_VERSION,
    createdAt: new Date().toISOString(),
    config: normalized,
    replicaSeeds,
    shockSeeds,
    systems: summarizeRuns(collections, AGGREGATE_METRICS),
    systemNames: systems.map(system => ({ id: system.id, name: system.name, color: system.color })),
    notes: [
      'Las magnitudes se expresan en unidades experimentales; no son una calibración nacional.',
      'Los parámetros institucionales iniciales son supuestos editables, no estimaciones causales.',
      'Las comparaciones usan estados iniciales y perturbaciones exógenas comunes por semilla.'
    ]
  };
}

export function resultToCsv(result) {
  const headers = ['periodo', 'sistema', 'pib_real_persona', 'produccion', 'empleo_pct', 'desempleo_pct', 'horas_persona_activa', 'gini_ingresos', 'gini_patrimonio', 'bienestar', 'inflacion_pct', 'emisiones_persona', 'reservas_pct_stock_inicial', 'productividad', 'innovacion', 'resiliencia', 'libertad', 'pasivos_publicos_pct_pib', 'deuda_empresas', 'atrasos_publicos', 'cobertura_esencial', 'indice_compuesto', 'error_balance_hogares', 'error_balance_empresas', 'error_balance_publico', 'error_stock_maximo'];
  const rows = [headers.join(',')];
  for (const system of result.systems) {
    const name = (result.systemNames.find(item => item.id === system.systemId) || {}).name || system.systemId;
    for (const row of system.history) {
      const money = row.moneyBalances || {};
      const resourceErrors = Object.values(row.resourceBalances || {}).map(balance => Math.abs(Number(balance.balanceError) || 0));
      const values = [
        row.year, '"' + name.replaceAll('"', '""') + '"', row.realGdp, row.output, row.employment, row.unemployment,
        row.hoursPerWorker, row.giniIncome, row.giniWealth, row.wellbeing, row.inflation, row.emissions,
        row.resources, row.productivity, row.innovation, row.resilience, row.freedom, row.debtRatio, row.companyDebt, row.publicArrears,
        row.essentialAccess, row.score,
        money.householdBalanceError ?? '', money.companyBalanceError ?? '', money.governmentBalanceError ?? '',
        resourceErrors.length ? Math.max(...resourceErrors) : ''
      ];
      rows.push(values.join(','));
    }
  }
  return rows.join('\n');
}

export function resultToReport(result) {
  const lines = [
    'ECONOMIC SYSTEMS LAB — INFORME EXPERIMENTAL',
    'Fecha: ' + new Date(result.createdAt).toLocaleString('es-ES'),
    'Motor: ' + result.version,
    '',
    'CONDICIONES',
    'Periodos: ' + result.config.years + ' | Población: ' + result.config.population + ' | Empresas: ' + result.config.firms,
    'Semilla inicial: ' + result.config.seed + ' | Réplicas: ' + result.config.runs + ' | Semillas de réplica: ' + (result.replicaSeeds || []).join(', ') + ' | Automatización: ' + Math.round(result.config.automation * 100) + '%',
    'Crisis: ' + (result.config.crisis.type || 'none') + ' | Inicio: ' + (Number(result.config.crisis.year) + 1) + ' | Intensidad: ' + Math.round(result.config.crisis.severity * 100) + '%',
    '',
    'RESULTADOS AL FINAL DEL HORIZONTE (media entre réplicas)',
    'Las bandas p05–p95 describen variación entre semillas, no intervalos de confianza causal.'
  ];
  for (const system of result.systems) {
    const name = (result.systemNames.find(item => item.id === system.systemId) || {}).name || system.systemId;
    const get = key => system.metrics[key] ? system.metrics[key].mean : 0;
    const band = key => system.metrics[key] ? ' (p05–p95 ' + system.metrics[key].p05.toFixed(2) + '–' + system.metrics[key].p95.toFixed(2) + ')' : '';
    lines.push(
      '',
      name,
      '  PIB real/persona: ' + get('realGdp').toFixed(2) + band('realGdp'),
      '  Bienestar: ' + get('wellbeing').toFixed(1) + '/100 | Gini ingresos: ' + get('giniIncome').toFixed(3) + ' | Gini patrimonio: ' + get('giniWealth').toFixed(3),
      '  Empleo: ' + get('employment').toFixed(1) + '% | Horas por persona empleada: ' + get('hoursPerWorker').toFixed(0) + ' | Inflación: ' + get('inflation').toFixed(2) + '%',
      '  Recursos remanentes: ' + get('resources').toFixed(1) + '% | Emisiones/persona: ' + get('emissions').toFixed(2) + ' | Pasivos públicos/PIB nominal: ' + get('debtRatio').toFixed(1) + '%',
      '  Deuda empresarial/persona: ' + (get('companyDebt') / Math.max(1, result.config.population)).toFixed(2) + ' | Atrasos públicos/persona: ' + (get('publicArrears') / Math.max(1, result.config.population)).toFixed(2),
      '  Índice ponderado por preferencias: ' + get('score').toFixed(1) + '/100'
    );
  }
  lines.push(
    '',
    'LECTURA Y LÍMITES',
    'Los parámetros son supuestos del simulador y el índice agregado depende de los pesos elegidos. La comparación muestra resultados del modelo bajo una configuración; no estima efectos causales en economías reales.',
    'La primera versión usa una economía cerrada, sin bancos, crédito privado, comercio exterior, demografía ni calibración a tablas input-output nacionales. Los sectores, unidades de recursos, fiscalidad y reglas de conducta son simplificaciones explícitas.',
    'Use las curvas y la dispersión entre semillas para formular hipótesis. No interprete una puntuación compuesta como un ganador universal.'
  );
  return lines.join('\n');
}
