import { clamp } from './random.js';
import { SECTORS, RESOURCE_KEYS, RESOURCE_COST } from '../systems/catalog.js';
import { REGIONS, REGION_DISTANCES } from '../systems/archetypes.js';
import { makeFirmName, resourceUseFor, syncAggregateStocks } from './world.js';

const N = SECTORS.length;

/**
 * Iterative Leontief Material-Balance Solver for AI Central Planning.
 * Resolves final essential + discretionary targets plus intermediate sector ioInputs.
 */
function solveMaterialBalancePlan(world, policy, event, plannerWeights) {
  const weights = plannerWeights || { needs: 0.55, cost: 0.20, emissions: 0.15, reliability: 0.10 };
  const wSum = Object.values(weights).reduce((s, v) => s + Math.max(0, Number(v) || 0), 0) || 1;
  const wNeeds = (Number(weights.needs) || 0) / wSum;
  const wCost = (Number(weights.cost) || 0) / wSum;
  const wEmiss = (Number(weights.emissions) || 0) / wSum;
  const wRel = (Number(weights.reliability) || 0) / wSum;

  const info = clamp(policy.infoQuality * event.institutional * world.politics.institutionalEfficiency, 0.18, 1.0);
  const finalTarget = SECTORS.map((sector, idx) => {
    const base = sector.base * world.population;
    const needsTilt = sector.essential ? 1 + (wNeeds - 0.25) * 0.20 : 1 - (wNeeds - 0.25) * 0.08;
    const emissTilt = ['energy', 'industry', 'transport'].includes(sector.id) ? 1 - (wEmiss - 0.25) * 0.14 : 1;
    const costTilt = ['industry', 'electronics', 'housing'].includes(sector.id) ? 1 - (wCost - 0.25) * 0.06 : 1;
    const relTilt = sector.essential ? 1 + (wRel - 0.25) * 0.08 : 1;
    // Informational friction distorts non-essential preference estimation
    const signalNoise = 1 + (((world.quarter * 13 + idx * 7) % 11) - 5) / 5 * (1 - info) * (sector.essential ? 0.06 : 0.22);
    const blend = sector.essential ? base * 0.72 + world.lastDemand[idx] * 0.28 : base * 0.35 + world.lastDemand[idx] * 0.65;
    return clamp(blend * needsTilt * emissTilt * costTilt * relTilt * signalNoise, base * 0.25, base * 2.6);
  });

  // 4 Leontief iterations: X_{k+1} = Y + A * X_k
  let gross = [...finalTarget];
  for (let iter = 0; iter < 4; iter += 1) {
    const next = [...finalTarget];
    for (let i = 0; i < N; i += 1) {
      const inputs = SECTORS[i].ioInputs || {};
      for (const [depIdxStr, coeff] of Object.entries(inputs)) {
        const depIdx = Number(depIdxStr);
        next[depIdx] += gross[i] * coeff;
      }
      // Electricity intermediate demand
      if (i !== 1 && SECTORS[i].needs.electricity) {
        next[1] += gross[i] * SECTORS[i].needs.electricity;
      }
    }
    gross = next;
  }
  return { finalTarget, grossTarget: gross };
}

export function stepEnterpriseAndRD(world, system, policy, event, rng) {
  const rules = system.rules;
  const activeFirms = world.companies.filter(f => f.alive);
  const rdBoost = world.politics.activeDirectives.rdBoost || 0;
  const greenBoost = world.politics.activeDirectives.greenBoost || 0;

  // 1. Macro technology & clean transition evolution (endogenous to R&D, education, autonomy/competition, and clean investment)
  const avgEducation = world.households.reduce((s, h) => s + h.education, 0) / Math.max(1, world.households.length);
  const totalRd = activeFirms.reduce((s, f) => s + (f.lastRd || 0), 0);
  const rdIntensity = clamp(totalRd / Math.max(1, world.gdp), 0, 0.12);
  const marketDynamism = policy.autonomy * 0.55 + policy.competition * 0.45;
  const fiscalDrag = clamp(1 - Math.max(0, (world.debt / Math.max(1, world.annualGdp)) - 1.35) * 0.25, 0.65, 1.0);
  const techStep = (0.0012 + rdIntensity * 0.095 + avgEducation * 0.0030 + marketDynamism * 0.0024 + rdBoost * 0.004) * fiscalDrag * (event.technology > 1 ? 1.8 : 1);
  world.technology = clamp(world.technology * (1 + techStep) * Math.pow(event.productivity, 0.25), 0.65, 6.5);

  const cleanStep = (policy.cleanInvestment * 0.0055 + greenBoost * 0.004 + world.automationMean * 0.0008) * (1 - world.cleanShare * 0.35);
  world.cleanShare = clamp(world.cleanShare + cleanStep, 0.08, 0.94);

  // 2. Firm capacity update & endogenous automation adoption
  let autoSum = 0;
  for (const firm of activeFirms) {
    const sector = SECTORS[firm.sectorIndex];
    const depreciation = firm.capital * 0.011; // ~4.4% annual depreciation
    const minCap = firm.baseCapacity * 10 * 0.16;
    const maxCap = firm.baseCapacity * 10 * 5.0;
    firm.capital = clamp(firm.capital + firm.lastInvestment - depreciation, minCap, maxCap);
    firm.capacity = firm.capital / 10;
    firm.lastInvestment = 0;

    // Firm R&D innovation
    const firmRdRate = firm.lastRevenue > 0 ? clamp(firm.lastRd / firm.lastRevenue, 0, 0.12) : 0;
    firm.innovation = clamp(firm.innovation + 0.0005 + firmRdRate * 0.06 + (rules.ownershipModel === 'private' ? 0.0006 : 0.0003), 0, 0.65);

    // Endogenous Automation: driven by wage pressure relative to tech/capital cost + tech shocks!
    const wagePressure = clamp((firm.wageOffer / 185) / Math.max(0.6, world.technology * 0.85) - 0.72, 0, 1.5);
    const aiShock = event.technology > 1.05 ? 0.012 : 0;
    const autoGain = (0.0008 + wagePressure * 0.0065 + firmRdRate * 0.045 + aiShock) * rules.automationIncentive;
    if (firm.lastProfit >= 0 || rules.ownershipModel === 'state-planned') {
      firm.automation = clamp(firm.automation + autoGain * (1 - firm.automation / sector.maxAuto), 0.02, sector.maxAuto);
    }
    autoSum += firm.automation;
  }
  world.automationMean = activeFirms.length ? autoSum / activeFirms.length : world.automationMean;

  // 3. Organic Firm Entry (Startups / Coops / Social Fund / Public Directives)
  // Financed by bank startup loans (exact SFC: cash = loanDebt -> zero net wealth jump)
  let startups = 0;
  const maxFirms = Math.min(180, Math.round(world.population * 0.12) + 20);
  if (activeFirms.length < maxFirms) {
    const healthiestBank = world.banks.reduce((best, b) => b.equity > best.equity ? b : best, world.banks[0]);
    const creditAvailable = !healthiestBank.stressed || rules.ownershipModel === 'state-planned';

    for (let s = 0; s < N; s += 1) {
      const sectorFirms = activeFirms.filter(f => f.sectorIndex === s);
      const priceSignal = world.sectorPrices[s] / 10;
      const underServed = sectorFirms.length < 3 || priceSignal > 1.08;
      if (!underServed) continue;

      let entryProb = 0.06;
      if (rules.entryMechanism === 'private-startups') entryProb = 0.26 * clamp(priceSignal - 0.75, 0.25, 1.6);
      else if (rules.entryMechanism === 'regulated-startups') entryProb = 0.18 * clamp(priceSignal - 0.80, 0.2, 1.4);
      else if (rules.entryMechanism === 'public-essential-private-rest') entryProb = SECTORS[s].essential ? 0.14 : 0.22 * clamp(priceSignal - 0.78, 0.2, 1.5);
      else if (rules.entryMechanism === 'social-fund-grants') entryProb = 0.15;
      else if (rules.entryMechanism === 'community-coops') entryProb = 0.13;
      else if (rules.entryMechanism === 'state-directives') entryProb = sectorFirms.length < 2 ? 0.18 : 0.06;

      if (creditAvailable && rng.next() < entryProb && startups < 5) {
        // Choose region with highest specialization or demand
        const specRegions = REGIONS.filter(r => r.specialtySectors.includes(s));
        const region = specRegions.length ? specRegions[Math.floor(rng.next() * specRegions.length)].index : Math.floor(rng.next() * REGIONS.length);

        let ownership = 'private';
        if (rules.ownershipModel === 'state-planned') ownership = 'public';
        else if (rules.ownershipModel === 'social-fund') ownership = 'socialFund';
        else if (rules.ownershipModel === 'cooperative') ownership = 'coop';
        else if (rules.ownershipModel === 'hybrid-essentials') ownership = SECTORS[s].essential ? 'public' : 'private';
        else if (rules.ownershipModel === 'mixed' && SECTORS[s].id === 'public') ownership = 'public';

        const startupLoan = 2800;
        const baseCap = Math.max(25, SECTORS[s].base * world.population * 0.22);
        const id = world.nextFirmId++;
        world.companies.push({
          id,
          name: makeFirmName(id, s, ownership),
          sectorIndex: s,
          region,
          ownership,
          capacity: baseCap,
          baseCapacity: baseCap,
          capital: baseCap * 10,
          cash: startupLoan,
          loanDebt: startupLoan,
          price: world.sectorPrices[s] * 0.97,
          quality: 1.0 + world.technology * 0.06,
          inventory: 0,
          workers: 0,
          targetWorkers: 3,
          wageOffer: world.regions[region].avgWage * 1.03,
          automation: clamp(world.automationMean * 1.08, 0.04, SECTORS[s].maxAuto),
          innovation: 0.05 + rng.next() * 0.06,
          lastProfit: 0,
          lastRevenue: 0,
          lastInvestment: 0,
          lastRd: 0,
          lossQuarters: 0,
          striking: false,
          alive: true,
          createdQuarter: world.quarter,
          bankruptQuarter: null,
          slotAngle: rng.next() * Math.PI * 2,
          slotRadius: 0.30 + rng.next() * 0.58,
          revenueHistory: []
        });
        healthiestBank.corporateLoans += startupLoan;
        healthiestBank.deposits += startupLoan;
        startups += 1;
        world.cumulativeStartups += 1;
      }
    }
  }

  return { startups };
}

export function stepProductionAndTrade(world, system, policy, event, labor, rng) {
  const rules = system.rules;
  const activeFirms = world.companies.filter(f => f.alive);

  // 1. Forecast / Plan target gross production by sector
  let sectorTargets;
  if (rules.plannerType === 'material-balance-ai') {
    const plan = solveMaterialBalancePlan(world, policy, event, world.plannerWeights);
    sectorTargets = plan.grossTarget;
  } else {
    const info = clamp(policy.infoQuality * event.institutional, 0.15, 1.0);
    sectorTargets = SECTORS.map((sector, idx) => {
      const base = sector.base * world.population;
      const demandGrowth = (event.demand - 1) * 0.7 + (event.financial - 1) * 0.35;
      const priceSignal = world.sectorPrices[idx] / Math.max(1, world.priorPrices[idx]);
      const marketEst = Math.max(base * 0.58, world.lastDemand[idx]) * (1 + demandGrowth + clamp((priceSignal - 1) * 0.28, -0.08, 0.14));
      const socialEst = sector.essential ? Math.max(base, world.lastDemand[idx]) : world.lastDemand[idx];
      const weight = rules.plannerType === 'essential-guarantee' && sector.essential ? 0.65
        : rules.plannerType === 'regional-commons' && sector.essential ? 0.45
        : policy.publicOwnership * 0.30;
      const est = marketEst * (1 - weight) + socialEst * weight;
      const noise = 1 + (rng.next() - 0.5) * (1 - info) * 0.08;
      // Add intermediate electricity & IO estimates
      const intermediateBoost = idx === 1 ? 1.24 : idx === 3 || idx === 5 ? 1.09 : 1.02;
      return clamp(est * intermediateBoost * noise, base * 0.45, base * 3.2);
    });
  }

  if (event.financial < 1) {
    sectorTargets[3] *= event.financial;
    sectorTargets[4] *= event.financial;
    sectorTargets[2] *= (0.4 + 0.6 * event.financial);
  }
  if (event.pandemic < 1) {
    sectorTargets[6] *= (1 + (1 - event.pandemic) * 0.65); // Higher health demand
  }

  // 2. Firm-level production constrained by capacity AND actual firm labor hours!
  const output = Array(N).fill(0);
  const regionSectorOutput = Array.from({ length: REGIONS.length }, () => Array(N).fill(0));
  const firmOutput = new Map();
  const materialEfficiency = clamp(1 - (world.technology - 1) * 0.05 - world.automationMean * 0.03, 0.68, 1.08);

  // Institutional coordination efficiency: central planning loses efficiency under imperfect info/bureaucracy & extreme debt
  const plannerInfoDrag = rules.plannerType === 'material-balance-ai'
    ? clamp(0.76 + policy.infoQuality * 0.22 - world.politics.corruption * 0.28 - Math.max(0, world.debt / Math.max(1, world.annualGdp) - 1.5) * 0.12, 0.62, 1.02)
    : 1.0;
  const coordFactor = (rules.plannerType === 'regional-commons' ? 0.96 : 1.0) * plannerInfoDrag;

  for (let s = 0; s < N; s += 1) {
    const sector = SECTORS[s];
    const firms = activeFirms.filter(f => f.sectorIndex === s);
    const totalCap = firms.reduce((sum, f) => sum + f.capacity, 0) || 1;
    for (const firm of firms) {
      const share = firm.capacity / totalCap;
      const desired = Math.max(0, sectorTargets[s] * share - firm.inventory * 0.28);
      const disruption = ['industry', 'electronics', 'digital'].includes(sector.id) ? event.technology : 1;
      const techProd = (1 + firm.innovation + (world.technology - 1) * 0.14 + firm.automation * 0.22) * event.productivity * disruption * coordFactor;
      const capLimit = firm.capacity * techProd;

      const firmHours = labor.firmEffectiveHours.get(firm.id) || 0;
      const laborPerUnit = Math.max(0.25, sector.labor * (1 - firm.automation * 0.82) * materialEfficiency);
      const laborLimit = firmHours / laborPerUnit;

      let produced = Math.min(desired, capLimit, laborLimit);
      if (s === 1) produced *= event.energy;
      if (s === 0) produced *= event.climate * event.weather * (1 - (REGIONS[firm.region].climateExposure - 1) * (1 - event.climate) * 0.35);
      produced = Math.max(0, produced);

      firmOutput.set(firm.id, produced);
      output[s] += produced;
      regionSectorOutput[firm.region][s] += produced;
    }
  }

  // 3. Physical Resource Constraints (strict per-region conservation with inter-regional resource sharing)
  const regionRegen = world.regions.map(region => {
    const reg = {};
    for (const key of RESOURCE_KEYS) {
      const climateMult = key === 'water' ? clamp(event.climate * event.weather, 0.35, 1.3) : 1;
      // Polycentric commons improve water/land regeneration stewardship slightly
      const commonsBonus = (rules.plannerType === 'regional-commons' && (key === 'water' || key === 'land')) ? 1.15 : 1.0;
      reg[key] = region.initialStocks[key] * world.regenerationQuarterly[key] * climateMult * commonsBonus;
    }
    return reg;
  });

  // Compute available per region & aggregate
  const totalAvailable = {};
  for (const key of RESOURCE_KEYS) {
    totalAvailable[key] = world.regions.reduce((sum, r, idx) => sum + Math.max(0, r.stocks[key] + regionRegen[idx][key]), 0);
  }

  const householdWaterDemand = world.population * 3.0; // quarterly direct water
  const householdWaterUse = Math.min(householdWaterDemand, totalAvailable.water);

  let resourceConstraint = 0;
  for (const key of RESOURCE_KEYS) {
    const firmUse = resourceUseFor(output, world.technology, world.automationMean)[key];
    const firmAvail = key === 'water' ? Math.max(0, totalAvailable[key] - householdWaterUse) : totalAvailable[key];
    if (firmUse > firmAvail && firmUse > 0) {
      const scale = clamp(firmAvail / firmUse, 0, 1);
      resourceConstraint = Math.max(resourceConstraint, 1 - scale);
      for (let s = 0; s < N; s += 1) {
        if (!(SECTORS[s].needs[key] > 0)) continue;
        output[s] *= scale;
        for (let r = 0; r < REGIONS.length; r += 1) regionSectorOutput[r][s] *= scale;
        for (const f of activeFirms) {
          if (f.sectorIndex === s) firmOutput.set(f.id, (firmOutput.get(f.id) || 0) * scale);
        }
      }
    }
  }

  // 4. Intermediate Electricity Constraint (energy sector feeds all other sectors)
  const calcInternalPower = () => SECTORS.reduce((sum, sec, idx) => sum + (idx === 1 ? 0 : output[idx] * (sec.needs.electricity || 0) * materialEfficiency), 0);
  const internalPower = calcInternalPower();
  if (output[1] < internalPower * 1.05 && internalPower > 0) {
    const pScale = clamp((output[1] * 0.92) / internalPower, 0.15, 1);
    for (let s = 0; s < N; s += 1) {
      if (s === 1) continue;
      output[s] *= pScale;
      for (let r = 0; r < REGIONS.length; r += 1) regionSectorOutput[r][s] *= pScale;
      for (const f of activeFirms) {
        if (f.sectorIndex === s) firmOutput.set(f.id, (firmOutput.get(f.id) || 0) * pScale);
      }
    }
  }

  const finalInternalPower = calcInternalPower();
  const finalSupply = [...output];
  finalSupply[1] = Math.max(0, output[1] - finalInternalPower);

  // 5. Settle Physical Resource Stocks strictly across regions (conservation error === 0)
  const firmResourceUse = resourceUseFor(output, world.technology, world.automationMean);
  const totalResourceUse = { ...firmResourceUse, water: firmResourceUse.water + householdWaterUse };
  const resourceLedger = {};

  for (const key of RESOURCE_KEYS) {
    const openingTotal = world.regions.reduce((s, r) => s + r.stocks[key], 0);
    const regenTotal = regionRegen.reduce((s, reg) => s + reg[key], 0);
    const availByRegion = world.regions.map((r, idx) => Math.max(0, r.stocks[key] + regionRegen[idx][key]));
    const availSum = availByRegion.reduce((s, v) => s + v, 0);
    const usedTotal = Math.min(totalResourceUse[key], availSum);
    let closingTotal = 0;
    let spillTotal = 0;

    for (let idx = 0; idx < REGIONS.length; idx += 1) {
      const region = world.regions[idx];
      const regUsed = availSum > 0 ? usedTotal * (availByRegion[idx] / availSum) : 0;
      const cap = region.initialStocks[key] * 1.25;
      const beforeCap = region.stocks[key] + regionRegen[idx][key] - regUsed;
      const closing = clamp(beforeCap, 0, cap);
      const spill = Math.max(0, beforeCap - cap);
      region.stocks[key] = closing;
      closingTotal += closing;
      spillTotal += spill;
    }

    resourceLedger[key] = {
      opening: openingTotal,
      regeneration: regenTotal,
      used: usedTotal,
      closing: closingTotal,
      spill: spillTotal,
      balanceError: openingTotal + regenTotal - usedTotal - closingTotal - spillTotal
    };
  }
  syncAggregateStocks(world);

  // Regional water stress indicator
  for (const r of world.regions) {
    r.waterStress = clamp(1 - r.stocks.water / Math.max(1, r.initialStocks.water), 0, 1);
  }

  // 6. Inter-regional trade flows (for animated map & transport costs)
  for (const r of world.regions) {
    r.tradeOut.fill(0);
    r.activeFirms = activeFirms.filter(f => f.region === r.index).length;
  }
  for (let s = 0; s < N; s += 1) {
    const sectorTotal = output[s];
    if (sectorTotal <= 0) continue;
    const balances = world.regions.map((r, idx) => {
      const regionalNeed = sectorTotal * (r.population / Math.max(1, world.population));
      return regionSectorOutput[idx][s] - regionalNeed;
    });
    const exporters = balances.map((b, idx) => ({ idx, amt: b })).filter(x => x.amt > 0);
    const importers = balances.map((b, idx) => ({ idx, amt: -b })).filter(x => x.amt > 0);
    const totalImp = importers.reduce((sum, x) => sum + x.amt, 0) || 1;
    for (const exp of exporters) {
      for (const imp of importers) {
        const flow = exp.amt * (imp.amt / totalImp) * world.sectorPrices[s];
        world.regions[exp.idx].tradeOut[imp.idx] += flow;
      }
    }
  }

  // 7. Inventory & Open Economy (Exports & Imports via Costa/Puerto)
  const inventoryBySector = Array(N).fill(0);
  for (const f of activeFirms) {
    if (f.sectorIndex !== 1) inventoryBySector[f.sectorIndex] += f.inventory;
  }

  const domesticAvailable = finalSupply.map((amt, idx) => amt + (idx === 1 ? 0 : inventoryBySector[idx]));
  const exportsQty = Array(N).fill(0);
  const importsQty = Array(N).fill(0);
  const exportsValueBySector = Array(N).fill(0);
  const importsValueBySector = Array(N).fill(0);
  let tariffRevenue = 0;

  const worldEnergyPrice = 10.5 * event.worldPriceShock;
  const worldFoodPrice = 10.2 * (event.climate < 0.85 ? 1.25 : 1.0);
  const worldTechPrice = 10.4 / Math.max(0.8, Math.pow(event.technology, 0.3));
  world.external.worldEnergyPrice = worldEnergyPrice;
  world.external.worldFoodPrice = worldFoodPrice;
  world.external.worldTechPrice = worldTechPrice;

  const fx = world.external.fxRate;
  const tariff = clamp(policy.tariffRate || 0.05, 0, 0.45);
  const openness = clamp(world.profile.tradeOpenness * (1 - rules.capitalControls * 0.35), 0.10, 0.55);

  for (let s = 0; s < N; s += 1) {
    const sector = SECTORS[s];
    if (!sector.tradable) continue;
    const refWorldPrice = (s === 1 ? worldEnergyPrice : s === 0 ? worldFoodPrice : s === 4 || s === 8 ? worldTechPrice : sector.worldPrice) * fx;
    const domPrice = world.sectorPrices[s];
    const baseDomesticNeed = sector.base * world.population;

    // Exports if domestic firms have surplus or price competitiveness
    const competitiveness = clamp(refWorldPrice / Math.max(1, domPrice), 0.5, 1.8);
    const surplus = Math.max(0, domesticAvailable[s] - baseDomesticNeed * 0.92);
    const maxExport = domesticAvailable[s] * openness * 0.45 * competitiveness;
    const expQty = Math.min(surplus * 0.72 + domesticAvailable[s] * openness * 0.14 * Math.max(0, competitiveness - 0.85), maxExport, domesticAvailable[s] * 0.35);
    exportsQty[s] = Math.max(0, expQty);
    exportsValueBySector[s] = exportsQty[s] * domPrice;

    // Imports if domestic supply falls short of need or foreign goods are much cheaper
    const deficit = Math.max(0, baseDomesticNeed - (domesticAvailable[s] - exportsQty[s]));
    const importPrice = refWorldPrice * (1 + tariff);
    const cheapPull = domPrice > importPrice * 1.08 ? baseDomesticNeed * openness * 0.20 : 0;
    const maxImportAffordable = Math.max(0, world.external.fxReserves * 0.35) / Math.max(1, refWorldPrice);
    const impQty = Math.min(deficit * 0.80 + cheapPull, baseDomesticNeed * 0.42, maxImportAffordable);
    importsQty[s] = Math.max(0, impQty);
    importsValueBySector[s] = importsQty[s] * refWorldPrice;
    tariffRevenue += importsQty[s] * refWorldPrice * tariff;
  }

  const marketSupply = domesticAvailable.map((amt, idx) => Math.max(0, amt - exportsQty[idx] + importsQty[idx]));
  const totalExports = exportsValueBySector.reduce((s, v) => s + v, 0);
  const totalImports = importsValueBySector.reduce((s, v) => s + v, 0);

  return {
    output,
    regionSectorOutput,
    firmOutput,
    finalSupply,
    domesticAvailable,
    marketSupply,
    inventoryBySector,
    exportsQty,
    importsQty,
    exportsValueBySector,
    importsValueBySector,
    totalExports,
    totalImports,
    tariffRevenue,
    resourceUse: totalResourceUse,
    firmResourceUse,
    resourceLedger,
    householdWaterUse,
    internalElectricity: finalInternalPower,
    materialEfficiency,
    resourceConstraint
  };
}
