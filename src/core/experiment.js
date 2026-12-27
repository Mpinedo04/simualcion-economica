import { createWorld, cloneWorld } from './world.js';
import { makeEventSchedule } from './events.js';
import { simulateOne, summarizeRuns, HISTORY_METRICS } from './simulator.js';
import { getArchetype } from '../systems/archetypes.js';

export const ENGINE_VERSION = '1.0.0';
export const AGGREGATE_METRICS = Array.from(new Set(HISTORY_METRICS.concat([
  'growth', 'nominalGdp', 'waterAccess', 'cleanShare', 'bankEquityRatio', 'banksStressed',
  'corruption', 'births', 'deaths', 'startups', 'bankruptcies', 'taxRevenue', 'fiscalSpending',
  'publicArrears', 'companyDebt', 'fxReserves', 'crisis'
])));

function copyConfig(config) {
  return JSON.parse(JSON.stringify(config));
}

export async function runExperiment(config, systems, options = {}) {
  const population = Math.max(100, Math.min(20_000, Math.round(Number(config.population) || 800)));
  const firmCount = Math.max(20, Math.min(300, Math.round(Number(config.firms) || 50)));
  const years = Math.max(1, Math.min(60, Math.round(Number(config.years) || 25)));
  const totalQuarters = years * 4;
  const runs = Math.max(1, Math.min(100, Math.round(Number(config.runs) || 1)));
  const seed = (Number(config.seed) >>> 0) || 20261104;
  const archetype = getArchetype(config.archetypeId || 'mature-industrial');
  const climateRisk = Number((config.initialOverrides && config.initialOverrides.climateRisk) ?? archetype.profile.climateRisk);

  const normalized = { ...copyConfig(config), population, firms: firmCount, years, totalQuarters, runs, seed, archetypeId: archetype.id };
  const replicaSeeds = Array.from({ length: runs }, (_, i) => (seed + i * 104729) >>> 0);
  const eventSeeds = replicaSeeds.map(s => (s + 9176) >>> 0);
  const collections = systems.map(sys => ({ systemId: sys.id, runs: [] }));
  const crisisTemplate = normalized.crisis || { type: 'none', year: 8, severity: 0.65 };

  let completed = 0;
  const total = runs * systems.length;

  for (let runIndex = 0; runIndex < runs; runIndex += 1) {
    if (options.signal && options.signal.aborted) throw new DOMException('Simulación cancelada', 'AbortError');
    const runSeed = replicaSeeds[runIndex];
    const events = makeEventSchedule(eventSeeds[runIndex], totalQuarters, climateRisk, crisisTemplate);
    const initialWorld = createWorld({
      population,
      firms: firmCount,
      seed: runSeed,
      archetypeId: archetype.id,
      initialOverrides: normalized.initialOverrides || {}
    });

    for (let sIdx = 0; sIdx < systems.length; sIdx += 1) {
      if (options.signal && options.signal.aborted) throw new DOMException('Simulación cancelada', 'AbortError');
      const world = cloneWorld(initialWorld);
      const result = simulateOne(world, systems[sIdx], events, normalized);
      collections[sIdx].runs.push(result);
      completed += 1;
      if (options.onProgress) {
        options.onProgress({ completed, total, run: runIndex + 1, runs, system: systems[sIdx].name });
      }
      if (completed % 2 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
  }

  return {
    version: ENGINE_VERSION,
    createdAt: new Date().toISOString(),
    config: normalized,
    archetypeName: archetype.name,
    replicaSeeds,
    shockSeeds: eventSeeds,
    systems: summarizeRuns(collections, AGGREGATE_METRICS),
    systemNames: systems.map(s => ({ id: s.id, name: s.name, color: s.color })),
    notes: [
      'Motor trimestral SFC-ABM v1.0.0: demografía viva, mercado laboral agente-empresa, banca, vivienda, I+D/automatización endógena, comercio exterior y dinámica política.',
      'Los seis sistemas arrancan desde la misma sociedad inicial y reciben la misma secuencia pareada de eventos naturales.'
    ]
  };
}

export function resultToCsv(result) {
  const headers = [
    'trimestre', 'etiqueta', 'sistema', 'pib_real_persona', 'empleo_pct', 'desempleo_pct',
    'automatizacion_pct', 'gini_ingresos', 'gini_patrimonio', 'bienestar', 'esfuerzo_vivienda_pct',
    'inflacion_pct', 'tipo_interes_pct', 'morosidad_bancaria_pct', 'deuda_publica_pct_pib',
    'balanza_comercial_pct_pib', 'tipo_cambio', 'cohesion_social', 'legitimidad', 'emisiones',
    'reservas_pct', 'poblacion', 'edad_mediana', 'empresas_activas', 'indice_compuesto',
    'error_balance_hogares', 'error_balance_empresas', 'error_balance_bancos', 'error_balance_publico', 'error_stock_maximo'
  ];
  const rows = [headers.join(',')];
  for (const sys of result.systems) {
    const name = (result.systemNames.find(item => item.id === sys.systemId) || {}).name || sys.systemId;
    for (const row of sys.history) {
      const m = row.moneyBalances || {};
      const resErrs = Object.values(row.resourceBalances || {}).map(b => Math.abs(Number(b.balanceError) || 0));
      rows.push([
        row.quarter, row.label || ('T' + row.quarter), '"' + name.replaceAll('"', '""') + '"',
        row.realGdp, row.employment, row.unemployment, row.automationRate, row.giniIncome, row.giniWealth,
        row.wellbeing, row.rentBurden, row.inflation, row.baseRate, row.bankNplRatio, row.debtRatio,
        row.tradeBalanceRatio, row.fxRate, row.socialCohesion, row.legitimacy, row.emissions,
        row.resources, row.population, row.medianAge, row.companiesActive, row.score,
        m.householdBalanceError ?? '', m.companyBalanceError ?? '', m.bankBalanceError ?? '', m.governmentBalanceError ?? '',
        resErrs.length ? Math.max(...resErrs) : ''
      ].join(','));
    }
  }
  return rows.join('\n');
}

export function resultToReport(result) {
  const lines = [
    'ECONOMIC SYSTEMS LAB v1.0 — INFORME DE SIMULACIÓN SOCIOECONÓMICA VIVA',
    'Fecha: ' + new Date(result.createdAt).toLocaleString('es-ES'),
    'Motor: v' + result.version + ' | Arquetipo inicial: ' + (result.archetypeName || result.config.archetypeId),
    '',
    'CONDICIONES INICIALES',
    `Horizonte: ${result.config.years} años (${result.config.totalQuarters} trimestres) | Hogares: ${result.config.population} | Empresas iniciales: ${result.config.firms}`,
    `Semilla: ${result.config.seed} | Réplicas: ${result.config.runs} | Semillas de réplica: ${(result.replicaSeeds || []).join(', ')}`,
    `Evento de laboratorio: ${(result.config.crisis && result.config.crisis.type) || 'none'}`,
    '',
    'RESULTADOS AL FINAL DEL HORIZONTE (media entre réplicas)'
  ];
  for (const sys of result.systems) {
    const name = (result.systemNames.find(i => i.id === sys.systemId) || {}).name || sys.systemId;
    const get = k => sys.metrics[k] ? sys.metrics[k].mean : 0;
    const band = k => sys.metrics[k] ? ` (p05–p95 ${sys.metrics[k].p05.toFixed(1)}–${sys.metrics[k].p95.toFixed(1)})` : '';
    lines.push(
      '',
      name,
      `  PIB real anualizado/persona: ${get('realGdp').toFixed(1)}${band('realGdp')}`,
      `  Bienestar: ${get('wellbeing').toFixed(1)}/100 | Cohesión social: ${get('socialCohesion').toFixed(1)}/100 | Legitimidad: ${get('legitimacy').toFixed(1)}/100`,
      `  Empleo: ${get('employment').toFixed(1)}% | Automatización emergente: ${get('automationRate').toFixed(1)}% | Esfuerzo vivienda: ${get('rentBurden').toFixed(1)}%`,
      `  Gini ingresos: ${get('giniIncome').toFixed(3)} | Gini patrimonio: ${get('giniWealth').toFixed(3)}`,
      `  Inflación: ${get('inflation').toFixed(2)}% | Tipo base: ${get('baseRate').toFixed(2)}% | Morosidad bancaria: ${get('bankNplRatio').toFixed(2)}%`,
      `  Deuda pública/PIB: ${get('debtRatio').toFixed(1)}% | Balanza comercial: ${get('tradeBalanceRatio').toFixed(1)}% | Divisa: ${get('fxRate').toFixed(2)}`,
      `  Población: ${Math.round(get('population'))} (edad mediana ${get('medianAge').toFixed(1)}) | Empresas activas: ${Math.round(get('companiesActive'))}`,
      `  Reservas remanentes: ${get('resources').toFixed(1)}% | Emisiones: ${get('emissions').toFixed(2)} | Índice elegido: ${get('score').toFixed(1)}/100`
    );
  }
  return lines.join('\n');
}
