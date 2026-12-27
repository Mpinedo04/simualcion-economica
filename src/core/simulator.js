import { createRandom, clamp, mean } from './random.js';
import { SECTORS, RESOURCE_KEYS, getPolicy } from '../systems/catalog.js';
import { stepDemography } from './demography.js';
import { stepPolitics } from './politics.js';
import { stepLaborMarket } from './labor.js';
import { stepEnterpriseAndRD, stepProductionAndTrade } from './production.js';
import { stepFinanceAndSettlement } from './finance.js';
import { detectEmergentChronicle } from './events.js';
import { calculateInequality, agePyramid } from './metrics.js';
import { adaptWorldToSystem } from './world.js';

const BASE_PRICE = 10;
const ESSENTIALS = SECTORS.map((s, idx) => s.essential ? idx : -1).filter(i => i >= 0);

export const HISTORY_METRICS = [
  'realGdp', 'output', 'employment', 'unemployment', 'hoursPerWorker',
  'giniIncome', 'giniWealth', 'wellbeing', 'inflation', 'priceIndex',
  'emissions', 'resources', 'productivity', 'innovation', 'automationRate',
  'resilience', 'freedom', 'debtRatio', 'foodAccess', 'essentialAccess',
  'rentBurden', 'homePriceAvg', 'baseRate', 'bankNplRatio', 'tradeBalanceRatio',
  'fxRate', 'socialCohesion', 'legitimacy', 'unrest', 'strikeRate',
  'population', 'medianAge', 'dependencyRatio', 'companiesActive',
  'wages', 'privateCapital', 'cooperativeDividend', 'publicDividend', 'retainedInvestment',
  'score'
];

export function scoreMetrics(metrics, priorities = {}) {
  const dimensions = {
    production: clamp(metrics.realGdp / 15, 0, 100),
    wellbeing: clamp(metrics.wellbeing, 0, 100),
    equality: clamp(100 - metrics.giniIncome * 62 - metrics.giniWealth * 38, 0, 100),
    freedom: clamp(metrics.freedom, 0, 100),
    resilience: clamp(metrics.resilience, 0, 100),
    sustainability: clamp(100 - metrics.emissions * 7.5 - Math.max(0, 60 - metrics.resources) * 0.55, 0, 100),
    cohesion: clamp(metrics.socialCohesion, 0, 100),
    innovation: clamp(metrics.innovation, 0, 100)
  };
  let total = 0;
  let totalWeight = 0;
  for (const [key, value] of Object.entries(dimensions)) {
    const w = Math.max(0, Number(priorities[key] ?? 1));
    total += value * w;
    totalWeight += w;
  }
  return { score: totalWeight ? total / totalWeight : 0, dimensions };
}

export function stepQuarter(world, system, event, options = {}) {
  world.quarter += 1;
  world.year = Math.floor((world.quarter - 1) / 4) + 1;
  const qInYear = ((world.quarter - 1) % 4) + 1;

  const rng = createRandom(((world.randomState + world.quarter * 2654435761) >>> 0) || 1);
  const basePolicy = getPolicy(system, options.overrides, options.plannerMode, null);
  world.plannerWeights = options.plannerWeights || world.plannerWeights || { needs: 0.55, cost: 0.20, emissions: 0.15, reliability: 0.10 };

  const prevRow = world._lastRow || null;

  // 1. Demography & Life Cycle
  const demo = stepDemography(world, system, basePolicy, rng);

  // 2. Politics, Social Unrest, Elections & Governor Directives
  const { effectivePolicy, electionResult } = stepPolitics(world, system, basePolicy, prevRow, rng);

  // 3. Enterprise Capacity, Endogenous R&D / Automation & Organic Entry
  const { startups } = stepEnterpriseAndRD(world, system, effectivePolicy, event, rng);

  // 4. Real Agent-Firm Labor Matching & Strikes
  const labor = stepLaborMarket(world, system, effectivePolicy, event, rng);

  // 5. Production, I-O Material Balance, Regional Resources & International Trade
  const production = stepProductionAndTrade(world, system, effectivePolicy, event, labor, rng);

  // 6. Housing, Banking, Consumption Hierarchy, Public Budget & Exact SFC Settlement
  const finance = stepFinanceAndSettlement(world, system, effectivePolicy, event, labor, production, demo, prevRow, rng);

  // 7. Compute Rich Quarterly Metrics
  const pop = Math.max(1, world.population);
  const need = SECTORS.map(s => s.base * pop);
  const realQuarterTotal = finance.served.reduce((sum, amt, s) => sum + amt * BASE_PRICE, 0);
  const nomQuarterTotal = finance.served.reduce((sum, amt, s) => sum + amt * finance.prices[s], 0);
  const realGdp = (realQuarterTotal * 4) / pop; // annualized per capita
  const nominalGdp = (nomQuarterTotal * 4) / pop;
  const output = (finance.served.reduce((sum, amt) => sum + amt, 0) * 4) / pop;

  // Systematic sample up to 240 households for fast exact-ish Gini
  const sampleStep = Math.max(1, Math.ceil(pop / 240));
  const sample = [];
  for (let i = 0; i < pop; i += sampleStep) sample.push(world.households[i]);
  const giniIncome = calculateInequality(sample.map(h => h.grossIncome));
  const giniWealth = calculateInequality(sample.map(h => Math.max(0, h.cash + h.homeValue - h.debt)));

  const essentialAccess = mean(ESSENTIALS.map(s => Math.min(need[s], finance.served[s]) / Math.max(1, need[s]))) * 100;
  const foodAccess = Math.min(1, finance.served[0] / Math.max(1, need[0])) * 100;
  const waterAccess = Math.min(1, production.householdWaterUse / Math.max(1, pop * 3.0)) * 100;

  const avgSat = world.households.reduce((s, h) => s + h.satisfaction, 0) / pop;
  const avgHealth = world.households.reduce((s, h) => s + h.health, 0) / pop;
  const avgRent = mean(world.regions.map(r => r.rentPrice));
  const avgWage = mean(world.regions.map(r => r.avgWage));
  const rentBurden = (avgRent / Math.max(40, avgWage)) * 100;
  const homePriceAvg = mean(world.regions.map(r => r.homePrice));

  const wellbeing = clamp(
    essentialAccess * 0.42 + avgSat * 100 * 0.34 + avgHealth * 100 * 0.14 + clamp(100 - Math.max(0, rentBurden - 25) * 1.8, 0, 100) * 0.10,
    0, 100
  );

  // Price index & annualized inflation
  const needSum = need.reduce((s, v) => s + v, 0) || 1;
  const weights = need.map(v => v / needSum);
  const priceIndex = finance.prices.reduce((sum, p, s) => sum + weights[s] * (p / BASE_PRICE), 0) * 100;
  const prevPriceIndex = prevRow ? prevRow.priceIndex : 100;
  const qInfl = (priceIndex / Math.max(1, prevPriceIndex) - 1);
  const inflation = (Math.pow(1 + qInfl, 4) - 1) * 100;

  const resources = RESOURCE_KEYS.reduce((sum, k) => sum + world.stocks[k] / Math.max(1, world.initialStocks[k]), 0) / RESOURCE_KEYS.length * 100;
  const emissions = (production.resourceUse.fuel * 2.1 * (1 - world.cleanShare * 0.78) * 4) / pop;
  const employment = labor.activeLaborForce > 0 ? (labor.employed / labor.activeLaborForce) * 100 : 0;
  const unemployment = Math.max(0, 100 - employment);
  const hoursPerWorker = labor.employed > 0 ? (labor.totalHours * 4) / labor.employed : 0;
  const productivity = labor.totalHours > 0 ? realQuarterTotal / labor.totalHours : 0;
  const activeFirms = world.companies.filter(f => f.alive);
  const innovation = clamp((world.technology - 0.7) * 32 + mean(activeFirms.map(f => f.innovation)) * 55 + world.automationMean * 22, 0, 100);

  const annualNomGdpTotal = Math.max(1, nomQuarterTotal * 4);
  const publicLiabilities = world.debt + world.publicArrears;
  const debtRatio = (publicLiabilities / annualNomGdpTotal) * 100;
  const bankNplRatio = mean(world.banks.map(b => b.npl)) * 100;
  const bankEquityRatio = mean(world.banks.map(b => b.reserveRatio)) * 100;
  const tradeBalanceRatio = (world.external.tradeBalance / Math.max(1, nomQuarterTotal)) * 100;

  const shortage = Math.max(0, 100 - essentialAccess);
  const resilience = clamp(92 - shortage * 0.45 - production.resourceConstraint * 14 - world.politics.unrest * 25 + world.politics.institutionalEfficiency * 12, 0, 100);
  const freedom = clamp(
    20 + effectivePolicy.marketStrength * 34 + effectivePolicy.autonomy * 26 + effectivePolicy.competition * 12 + (system.rules.democraticFeedback ? 10 : -8) - world.politics.corruption * 22,
    0, 100
  );

  // Demographics summary
  const ages = world.households.map(h => h.age).sort((a, b) => a - b);
  const medianAge = ages[Math.floor(ages.length / 2)] || 35;
  const dependents = world.households.filter(h => h.age < 18 || h.age >= 65).length;
  const workingAge = Math.max(1, pop - dependents);
  const dependencyRatio = (dependents / workingAge) * 100;

  const row = {
    quarter: world.quarter,
    year: world.year,
    qInYear,
    label: `A${world.year}·T${qInYear}`,
    realGdp,
    nominalGdp,
    output,
    growth: prevRow ? ((realGdp - prevRow.realGdp) / Math.max(1, prevRow.realGdp)) * 100 : 0,
    employment,
    unemployment,
    hoursPerWorker,
    giniIncome,
    giniWealth,
    wellbeing,
    inflation,
    priceIndex,
    emissions,
    resources,
    productivity,
    innovation,
    automationRate: world.automationMean * 100,
    cleanShare: world.cleanShare * 100,
    resilience,
    freedom,
    debtRatio,
    foodAccess,
    waterAccess,
    essentialAccess,
    rentBurden,
    homePriceAvg,
    baseRate: world.baseRate * 100,
    bankNplRatio,
    bankEquityRatio,
    banksStressed: world.banks.filter(b => b.stressed).length,
    tradeBalanceRatio,
    fxRate: world.external.fxRate,
    fxReserves: world.external.fxReserves / pop,
    socialCohesion: world.politics.socialCohesion * 100,
    legitimacy: world.politics.legitimacy * 100,
    unrest: world.politics.unrest * 100,
    strikeRate: world.politics.strikeRate * 100,
    corruption: world.politics.corruption * 100,
    governedByUser: world.politics.governedByUser,
    population: pop,
    medianAge,
    dependencyRatio,
    births: demo.births,
    deaths: demo.deaths,
    startups,
    bankruptcies: finance.bankruptcies,
    companiesActive: activeFirms.length,
    publicArrears: world.publicArrears,
    companyDebt: world.companies.reduce((s, f) => s + f.loanDebt, 0),
    wages: (labor.totalWageBill * 4) / pop,
    privateCapital: (finance.privateDividend * 4) / pop,
    cooperativeDividend: (finance.coopDividend * 4) / pop,
    publicDividend: (finance.fundDividend * 4) / pop,
    retainedInvestment: (finance.retainedProfit * 4) / pop,
    taxRevenue: (finance.govRevenue * 4) / pop,
    fiscalSpending: (finance.govSpending * 4) / pop,
    crisis: (event.severity || 0) * 100,
    resourceBalances: Object.fromEntries(RESOURCE_KEYS.map(key => {
      const a = production.resourceLedger[key];
      return [key, {
        opening: a.opening,
        regeneration: a.regeneration,
        used: a.used,
        closing: a.closing,
        spill: a.spill,
        balanceError: a.balanceError,
        remaining: (a.closing / Math.max(1, world.initialStocks[key])) * 100,
        annualUsePerPerson: (a.used * 4) / pop
      }];
    })),
    moneyBalances: finance.moneyBalances,
    sectorResults: SECTORS.map((sec, idx) => ({
      id: sec.id,
      name: sec.name,
      outputPerPerson: (finance.served[idx] * 4) / pop,
      coverage: Math.min(1, finance.served[idx] / Math.max(1, need[idx])) * 100,
      priceIndex: (finance.prices[idx] / BASE_PRICE) * 100
    }))
  };

  const scored = scoreMetrics(row, options.priorities || {});
  row.score = scored.score;
  row.dimensions = scored.dimensions;

  // Update rolling world macro trackers
  world.gdp = Math.max(1, nomQuarterTotal);
  world.annualGdp = annualNomGdpTotal;
  world.priceLevel = priceIndex / 100;
  world.lastDemand = finance.totalDemand.map((d, idx) => Math.min(d, production.marketSupply[idx]));
  world.lastRealGdpPerCapita = realGdp;
  world.lastEssentialAccess = essentialAccess;
  world.accumulatedEmissions += production.resourceUse.fuel * 2.1 * (1 - world.cleanShare * 0.78);
  world.randomState = rng.getState();

  // Detect emergent historical headlines
  detectEmergentChronicle(world, system, row, prevRow, event, {
    startups,
    bankruptcies: finance.bankruptcies,
    worstBankruptcyRegion: finance.worstBankruptcyRegion,
    electionResult
  });

  world._lastRow = row;
  return row;
}

export function createWorldSnapshot(world, system, row) {
  return {
    systemId: system.id,
    quarter: world.quarter,
    year: world.year,
    row,
    governedByUser: world.politics.governedByUser,
    activeDirectives: { ...world.politics.activeDirectives },
    governorActions: world.politics.governorActions.slice(0, 8),
    latestNews: world.chronicle.slice(0, 3),
    alerts: buildAlerts(world, row),
    regions: world.regions.map(r => ({
      index: r.index,
      id: r.id,
      name: r.name,
      short: r.short,
      x: r.x,
      y: r.y,
      isPort: r.isPort,
      color: r.color,
      population: r.population,
      housingStock: Math.round(r.housingStock),
      publicHousingStock: Math.round(r.publicHousingStock),
      rentPrice: r.rentPrice,
      homePrice: r.homePrice,
      housingBubbleIndex: r.housingBubbleIndex,
      avgWage: r.avgWage,
      unemployment: r.unemployment * 100,
      gdp: r.gdp,
      unrest: r.unrest * 100,
      waterStress: r.waterStress * 100,
      activeFirms: r.activeFirms,
      bankruptcies: r.bankruptcies,
      tradeOut: [...r.tradeOut],
      migrationOut: [...r.migrationOut]
    })),
    external: { ...world.external }
  };
}

export function createDeepInspection(world, system) {
  const firms = world.companies
    .filter(f => f.alive)
    .sort((a, b) => b.lastRevenue - a.lastRevenue)
    .slice(0, 60)
    .map(f => ({
      id: f.id,
      name: f.name,
      sector: SECTORS[f.sectorIndex].short,
      sectorColor: SECTORS[f.sectorIndex].color,
      region: world.regions[f.region].short,
      regionIndex: f.region,
      ownership: f.ownership,
      workers: f.workers,
      targetWorkers: f.targetWorkers,
      wageOffer: f.wageOffer,
      price: f.price,
      automation: f.automation * 100,
      cash: f.cash,
      loanDebt: f.loanDebt,
      lastProfit: f.lastProfit,
      striking: f.striking
    }));

  // Sample diverse households across regions and statuses
  const step = Math.max(1, Math.floor(world.households.length / 80));
  const households = [];
  for (let i = 0; i < world.households.length && households.length < 80; i += step) {
    const h = world.households[i];
    households.push({
      id: h.id,
      region: world.regions[h.region].short,
      regionIndex: h.region,
      age: h.age,
      status: h.status,
      education: h.education * 100,
      health: h.health * 100,
      wage: h.wage,
      grossIncome: h.grossIncome,
      cash: h.cash,
      debt: h.debt,
      housingType: h.housingType,
      rentPaid: h.rentPaid,
      satisfaction: h.satisfaction * 100,
      striking: h.striking
    });
  }

  // Visual scene packet for 2D Living City & 3D Orbital World (real agents!)
  const visualFirms = world.companies
    .filter(f => f.alive || (f.bankruptQuarter && world.quarter - f.bankruptQuarter <= 6))
    .slice(0, 140)
    .map(f => ({
      id: f.id,
      name: f.name,
      sectorIndex: f.sectorIndex,
      sector: SECTORS[f.sectorIndex].short,
      sectorColor: SECTORS[f.sectorIndex].color,
      regionIndex: f.region,
      region: world.regions[f.region].short,
      ownership: f.ownership,
      slotAngle: f.slotAngle ?? ((f.id * 1.618) % (Math.PI * 2)),
      slotRadius: f.slotRadius ?? 0.55,
      capacity: f.capacity,
      revenue: f.lastRevenue,
      profit: f.lastProfit,
      cash: f.cash,
      loanDebt: f.loanDebt,
      workers: f.workers,
      targetWorkers: f.targetWorkers,
      automation: f.automation * 100,
      alive: f.alive,
      bankruptQuarter: f.bankruptQuarter || null,
      striking: f.striking,
      ageQuarters: Math.max(0, world.quarter - (f.createdQuarter || 0)),
      revenueHistory: [...(f.revenueHistory || [])]
    }));

  const citStep = Math.max(1, Math.floor(world.households.length / 220));
  const visualCitizens = [];
  for (let i = 0; i < world.households.length && visualCitizens.length < 220; i += citStep) {
    const h = world.households[i];
    visualCitizens.push({
      id: h.id,
      regionIndex: h.region,
      region: world.regions[h.region].short,
      age: h.age,
      status: h.status,
      employerId: h.employerId,
      sectorIndex: h.sectorIndex,
      housingType: h.housingType,
      satisfaction: h.satisfaction * 100,
      health: h.health * 100,
      education: h.education * 100,
      wage: h.wage,
      grossIncome: h.grossIncome,
      cash: h.cash,
      debt: h.debt,
      homeAngle: h.homeAngle ?? ((h.id * 2.399) % (Math.PI * 2)),
      homeRadius: h.homeRadius ?? 0.55,
      striking: h.striking,
      biography: [...(h.biography || [])]
    });
  }

  const lastRow = world._lastRow || {};
  const smogLevel = clamp((Number(lastRow.emissions) || 0) / 8.5 * (1 - world.cleanShare * 0.55), 0, 1);

  return {
    systemId: system.id,
    chronicle: world.chronicle.slice(0, 45),
    pyramid: agePyramid(world.households),
    banks: world.banks.map(b => ({ ...b })),
    firms,
    households,
    visualScene: {
      systemId: system.id,
      quarter: world.quarter,
      year: world.year,
      qInYear: ((world.quarter - 1) % 4) + 1,
      emissions: Number(lastRow.emissions) || 0,
      cleanShare: world.cleanShare * 100,
      smogLevel,
      regions: world.regions.map(r => ({
        index: r.index,
        id: r.id,
        name: r.name,
        short: r.short,
        x: r.x,
        y: r.y,
        isPort: r.isPort,
        color: r.color,
        population: r.population,
        housingStock: Math.round(r.housingStock),
        publicHousingStock: Math.round(r.publicHousingStock),
        rentPrice: r.rentPrice,
        homePrice: r.homePrice,
        avgWage: r.avgWage,
        unemployment: r.unemployment * 100,
        unrest: r.unrest * 100,
        waterStress: r.waterStress * 100,
        activeFirms: r.activeFirms,
        bankruptcies: r.bankruptcies,
        tradeOut: [...r.tradeOut],
        migrationOut: [...r.migrationOut]
      })),
      firms: visualFirms,
      citizens: visualCitizens,
      banks: world.banks.map(b => ({ name: b.name, stressed: b.stressed, reserveRatio: b.reserveRatio, npl: b.npl })),
      external: { ...world.external }
    },
    totals: {
      births: world.cumulativeBirths,
      deaths: world.cumulativeDeaths,
      startups: world.cumulativeStartups,
      bankruptcies: world.cumulativeBankruptcies,
      aliveFirms: world.companies.filter(f => f.alive).length,
      totalHouseholds: world.households.length
    }
  };
}

function buildAlerts(world, row) {
  const alerts = [];
  if (row.banksStressed > 0) alerts.push({ type: 'critical', label: 'Estrés bancario' });
  if (row.strikeRate > 8) alerts.push({ type: 'critical', label: 'Huelgas' });
  if (row.rentBurden > 42) alerts.push({ type: 'warning', label: 'Vivienda cara' });
  if (row.inflation > 9) alerts.push({ type: 'warning', label: 'Inflación alta' });
  if (row.debtRatio > 140) alerts.push({ type: 'warning', label: 'Deuda alta' });
  if (row.unemployment > 14) alerts.push({ type: 'critical', label: 'Paro alto' });
  if (world.regions.some(r => r.waterStress > 0.72)) alerts.push({ type: 'critical', label: 'Estrés hídrico' });
  return alerts.slice(0, 3);
}

export function simulateOne(world, system, events, options = {}) {
  adaptWorldToSystem(world, system);
  const history = [];
  for (let q = 0; q < events.length; q += 1) {
    const row = stepQuarter(world, system, events[q], options);
    history.push(row);
  }
  return {
    systemId: system.id,
    history,
    final: history[history.length - 1],
    chronicle: world.chronicle.slice(0, 30)
  };
}

export function summarizeRuns(systemRuns, dimensions) {
  return systemRuns.map(system => {
    const first = system.runs[0];
    const history = [];
    const len = first ? first.history.length : 0;
    for (let idx = 0; idx < len; idx += 1) {
      const sampleRow = first.history[idx];
      const row = {
        quarter: sampleRow.quarter,
        year: sampleRow.year,
        qInYear: sampleRow.qInYear,
        label: sampleRow.label
      };
      for (const key of dimensions) {
        row[key] = system.runs.reduce((sum, run) => sum + Number(run.history[idx][key] || 0), 0) / system.runs.length;
      }
      const resKeys = Object.keys(sampleRow.resourceBalances || {});
      row.resourceBalances = Object.fromEntries(resKeys.map(k => [k, {
        opening: system.runs.reduce((s, r) => s + Number(r.history[idx].resourceBalances[k].opening || 0), 0) / system.runs.length,
        regeneration: system.runs.reduce((s, r) => s + Number(r.history[idx].resourceBalances[k].regeneration || 0), 0) / system.runs.length,
        used: system.runs.reduce((s, r) => s + Number(r.history[idx].resourceBalances[k].used || 0), 0) / system.runs.length,
        closing: system.runs.reduce((s, r) => s + Number(r.history[idx].resourceBalances[k].closing || 0), 0) / system.runs.length,
        spill: system.runs.reduce((s, r) => s + Number(r.history[idx].resourceBalances[k].spill || 0), 0) / system.runs.length,
        balanceError: Math.max(...system.runs.map(r => Math.abs(Number(r.history[idx].resourceBalances[k].balanceError) || 0))),
        remaining: system.runs.reduce((s, r) => s + Number(r.history[idx].resourceBalances[k].remaining || 0), 0) / system.runs.length,
        annualUsePerPerson: system.runs.reduce((s, r) => s + Number(r.history[idx].resourceBalances[k].annualUsePerPerson || 0), 0) / system.runs.length
      }]));
      const mKeys = Object.keys(sampleRow.moneyBalances || {});
      row.moneyBalances = Object.fromEntries(mKeys.map(k => [k,
        k.endsWith('BalanceError')
          ? Math.max(...system.runs.map(r => Math.abs(Number(r.history[idx].moneyBalances[k]) || 0)))
          : system.runs.reduce((s, r) => s + Number(r.history[idx].moneyBalances[k] || 0), 0) / system.runs.length
      ]));
      row.sectorResults = (sampleRow.sectorResults || []).map((sec, sIdx) => ({
        ...sec,
        outputPerPerson: system.runs.reduce((s, r) => s + Number(r.history[idx].sectorResults[sIdx].outputPerPerson || 0), 0) / system.runs.length,
        coverage: system.runs.reduce((s, r) => s + Number(r.history[idx].sectorResults[sIdx].coverage || 0), 0) / system.runs.length,
        priceIndex: system.runs.reduce((s, r) => s + Number(r.history[idx].sectorResults[sIdx].priceIndex || 0), 0) / system.runs.length
      }));
      history.push(row);
    }

    const metrics = {};
    for (const key of dimensions) {
      const values = system.runs.map(run => Number(run.final[key]) || 0).sort((a, b) => a - b);
      const average = values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);
      const sd = Math.sqrt(values.reduce((s, v) => s + (v - average) ** 2, 0) / Math.max(1, values.length - 1));
      const quantile = q => {
        if (!values.length) return 0;
        const pt = (values.length - 1) * q;
        const lo = Math.floor(pt);
        return values[lo] * (1 - (pt - lo)) + values[Math.min(lo + 1, values.length - 1)] * (pt - lo);
      };
      metrics[key] = { mean: average, median: quantile(0.5), sd, p05: quantile(0.05), p95: quantile(0.95) };
    }
    return {
      systemId: system.systemId,
      runs: system.runs.length,
      metrics,
      history,
      chronicle: first ? first.chronicle : [],
      firstRun: first || null
    };
  });
}
