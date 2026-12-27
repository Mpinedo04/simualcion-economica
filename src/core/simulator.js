import { clamp, mean } from './random.js';
import { SECTORS, getPolicy, RESOURCE_COST } from '../systems/catalog.js';
import { resourceUseFor } from './world.js';
import { calculateInequality } from './metrics.js';

const N = SECTORS.length;
const KEYS = ['water', 'steel', 'aluminum', 'copper', 'fuel', 'silicon', 'land'];
const ESSENTIALS = SECTORS.map((sector, index) => sector.essential ? index : -1).filter(index => index >= 0);
const HOURS_PER_WORKER = 1600;
const ACTIVE_SHARE = 0.66;
const BASE_PRICE = 10;
const METRICS = ['realGdp', 'output', 'employment', 'unemployment', 'hours', 'giniIncome', 'giniWealth', 'wellbeing', 'inflation', 'priceIndex', 'emissions', 'resources', 'productivity', 'innovation', 'resilience', 'freedom', 'debtRatio', 'foodAccess', 'essentialAccess', 'wagePerHour', 'wageShare', 'capitalShare', 'publicShare', 'consumerShare', 'score'];

const baseNeed = population => SECTORS.map(sector => sector.base * population);

function sectorPrices(world) {
  return SECTORS.map((_, index) => {
    const firms = world.companies.filter(company => company.sectorIndex === index);
    if (!firms.length) return BASE_PRICE;
    const capacity = firms.reduce((sum, firm) => sum + Math.max(0.1, firm.capacity), 0);
    return firms.reduce((sum, firm) => sum + firm.price * Math.max(0.1, firm.capacity), 0) / capacity;
  });
}

function forecast(world, policy, shock, prices) {
  const base = baseNeed(world.population);
  const information = clamp(policy.infoQuality * shock.institutional, 0.05, 1);
  return SECTORS.map((sector, index) => {
    const growth = (shock.demand - 1) * (0.25 + policy.marketStrength * 0.75) + (shock.financial - 1) * 0.28;
    let estimate;
    if (policy.marketStrength > 0.78) {
      const memory = 0.85 + 0.15 * information;
      estimate = world.lastDemand[index] * (1 + growth) * memory + base[index] * (1 - memory);
    } else if (policy.marketStrength < 0.28) {
      const need = sector.essential ? base[index] * (1 + growth * 0.12) : world.lastDemand[index] * (1 + growth * 0.25);
      const freshness = 0.72 + 0.28 * information;
      estimate = need * freshness + world.lastDemand[index] * (1 - freshness);
    } else {
      const memory = 0.85 + 0.15 * information;
      const marketEstimate = world.lastDemand[index] * (1 + growth) * memory + base[index] * (1 - memory);
      const socialEstimate = sector.essential ? base[index] : world.lastDemand[index];
      const institutionalWeight = policy.publicOwnership * 0.35 + policy.guarantee * 0.25;
      estimate = marketEstimate * (1 - institutionalWeight) + socialEstimate * institutionalWeight;
    }
    const priceSignal = prices[index] / Math.max(1, world.priorPrices[index]);
    const correction = clamp((priceSignal - 1) * policy.marketStrength * 0.05, -0.06, 0.06);
    estimate *= 1 - correction;
    if (policy.systemId === 'ai-planning') {
      const weights = policy.plannerWeights || { needs: 0.55, cost: 0.2, emissions: 0.15, reliability: 0.1 };
      const totalWeight = Object.values(weights).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0) || 1;
      const needs = Math.max(0, Number(weights.needs) || 0) / totalWeight;
      const cost = Math.max(0, Number(weights.cost) || 0) / totalWeight;
      const emissions = Math.max(0, Number(weights.emissions) || 0) / totalWeight;
      const reliability = Math.max(0, Number(weights.reliability) || 0) / totalWeight;
      const needsBias = sector.essential ? 1 + (needs - 0.25) * 0.13 : 1 - (needs - 0.25) * 0.035;
      const emissionsExposure = ['energy', 'industry', 'transport'].includes(sector.id) ? 1 : 0;
      const costExposure = ['industry', 'electronics', 'housing'].includes(sector.id) ? 1 : 0;
      const reliabilityBias = sector.essential ? 1 + (reliability - 0.25) * 0.035 : 1;
      estimate *= needsBias * (1 - emissionsExposure * (emissions - 0.25) * 0.08) * (1 - costExposure * (cost - 0.25) * 0.035) * reliabilityBias;
    }
    return clamp(estimate, base[index] * 0.1, base[index] * 2.4);
  });
}

function updateCapacity(world, policy, shock, automation) {
  const rate = 0.004 + policy.reinvest * 0.009 + policy.cleanInvestment * 0.003;
  world.technology = clamp(world.technology * shock.productivity * (1 + rate), 0.65, 5.5);
  world.cleanShare = clamp(world.cleanShare + policy.cleanInvestment * 0.008 + automation * 0.0008, 0.08, 0.86);
  for (const firm of world.companies) {
    if (!firm.alive) continue;
    const minimumCapital = firm.baseCapacity * 8 * 0.15;
    const maximumCapital = firm.baseCapacity * 8 * 3.4;
    firm.capital = clamp(firm.capital + firm.lastInvestment - firm.capital * 0.006, minimumCapital, maximumCapital);
    firm.capacity = firm.capital / 8;
    firm.lastInvestment = 0;
    firm.innovation = clamp(firm.innovation + 0.0007 + policy.reinvest * 0.0005 + policy.autonomy * 0.0003, 0, 0.45);
    const sector = SECTORS[firm.sectorIndex];
    const disruption = ['industry', 'electronics', 'digital'].includes(sector.id) ? shock.technology : 1;
    firm._productivity = shock.productivity * disruption * (1 + firm.innovation + (world.technology - 1) * 0.035 + automation * 0.16);
  }
  world.wageIndex = clamp(world.wageIndex * (1.004 + Math.max(0, 0.45 - automation) * 0.0015), 0.75, 4.8);
}

function produce(world, policy, expected, shock, automation) {
  const output = Array(N).fill(0);
  const firmOutput = new Map();
  for (let sectorIndex = 0; sectorIndex < N; sectorIndex += 1) {
    const firms = world.companies.filter(firm => firm.alive && firm.sectorIndex === sectorIndex);
    const totalCapacity = firms.reduce((sum, firm) => sum + firm.capacity, 0);
    const powerInputs = sectorIndex === 1
      ? SECTORS.reduce((sum, sector, index) => sum + (index === 1 ? 0 : expected[index] * (sector.needs.electricity || 0)), 0)
      : 0;
    const sectorTarget = expected[sectorIndex] + powerInputs;
    let remaining = sectorTarget;
    for (const firm of firms) {
      const share = firm.capacity / Math.max(1, totalCapacity);
      const direction = ((firm.id * 17 + sectorIndex * 11) % 7 - 3) / 3;
      const forecastError = (1 - policy.infoQuality * shock.institutional) * 0.035 * direction;
      let amount = Math.min(firm.capacity * firm._productivity, Math.max(0, sectorTarget * share * (1 + forecastError) - firm.inventory * 0.26), remaining);
      if (sectorIndex === 1) amount *= shock.energy;
      if (sectorIndex === 0) amount *= shock.climate * shock.weather;
      output[sectorIndex] += amount;
      firmOutput.set(firm.id, amount);
      remaining = Math.max(0, remaining - amount);
    }
  }
  const materialFactor = clamp(1 - (world.technology - 1) * 0.025 - automation * 0.03, 0.72, 1.08);
  const powerUse = () => SECTORS.reduce((sum, sector, index) => sum + (index === 1 ? 0 : output[index] * (sector.needs.electricity || 0) * materialFactor), 0);
  const expectedPower = powerUse() + expected[1];
  const powerFactor = output[1] > 0 ? clamp(output[1] / Math.max(1, expectedPower), 0.15, 1) : 0.15;
  if (powerFactor < 1) {
    for (let index = 0; index < N; index += 1) {
      if (index === 1) continue;
      output[index] *= powerFactor;
      for (const firm of world.companies) if (firm.sectorIndex === index && firmOutput.has(firm.id)) firmOutput.set(firm.id, firmOutput.get(firm.id) * powerFactor);
    }
  }
  const laborHours = () => output.reduce((sum, amount, index) => sum + amount * SECTORS[index].labor * (1 - automation * 0.84) * materialFactor, 0);
  const potentialHours = world.population * ACTIVE_SHARE * HOURS_PER_WORKER;
  const laborFactor = clamp(potentialHours / Math.max(1, laborHours()), 0, 1);
  if (laborFactor < 1) {
    for (let index = 0; index < N; index += 1) {
      output[index] *= laborFactor;
      for (const firm of world.companies) if (firm.sectorIndex === index && firmOutput.has(firm.id)) firmOutput.set(firm.id, firmOutput.get(firm.id) * laborFactor);
    }
  }
  const regeneration = Object.fromEntries(KEYS.map(key => [
    key,
    world.initialStocks[key] * world.regeneration[key] * (key === 'water' ? shock.climate : 1)
  ]));
  const available = Object.fromEntries(KEYS.map(key => [key, Math.max(0, world.stocks[key] + regeneration[key])]));
  const householdWaterDemand = world.population * 12;
  const householdWaterUse = Math.min(householdWaterDemand, available.water);
  let resourceConstraint = 0;
  for (const key of KEYS) {
    const use = resourceUseFor(output, world.technology, automation)[key];
    const firmAvailability = key === 'water' ? Math.max(0, available[key] - householdWaterUse) : available[key];
    if (use <= firmAvailability || use <= 0) continue;
    const sectorFactor = clamp(firmAvailability / use, 0, 1);
    resourceConstraint = Math.max(resourceConstraint, 1 - sectorFactor);
    for (let index = 0; index < N; index += 1) {
      if (!(SECTORS[index].needs[key] > 0)) continue;
      output[index] *= sectorFactor;
      for (const firm of world.companies) if (firm.sectorIndex === index && firmOutput.has(firm.id)) firmOutput.set(firm.id, firmOutput.get(firm.id) * sectorFactor);
    }
  }
  const internalElectricity = SECTORS.reduce((sum, sector, index) => sum + (index === 1 ? 0 : output[index] * (sector.needs.electricity || 0) * materialFactor), 0);
  const finalPowerDemand = internalElectricity + expected[1];
  const finalPowerFactor = output[1] > 0 ? clamp(output[1] / Math.max(1, finalPowerDemand), 0, 1) : 0;
  if (finalPowerFactor < 1) {
    for (let index = 0; index < N; index += 1) {
      if (index === 1) continue;
      output[index] *= finalPowerFactor;
      for (const firm of world.companies) if (firm.sectorIndex === index && firmOutput.has(firm.id)) firmOutput.set(firm.id, firmOutput.get(firm.id) * finalPowerFactor);
    }
  }
  const balancedFirmUse = resourceUseFor(output, world.technology, automation);
  const balancedUse = { ...balancedFirmUse, water: balancedFirmUse.water + householdWaterUse };
  const finalSupply = [...output];
  const balancedInternalElectricity = SECTORS.reduce((sum, sector, index) => sum + (index === 1 ? 0 : output[index] * (sector.needs.electricity || 0) * materialFactor), 0);
  finalSupply[1] = Math.max(0, output[1] - balancedInternalElectricity);
  const inventoryBySector = Array(N).fill(0);
  for (const firm of world.companies) {
    if (firm.sectorIndex !== 1) inventoryBySector[firm.sectorIndex] += firm.inventory;
  }
  const marketSupply = finalSupply.map((amount, index) => amount + (index === 1 ? 0 : inventoryBySector[index]));
  const requiredHours = output.reduce((sum, amount, index) => sum + amount * SECTORS[index].labor * (1 - automation * 0.84) * materialFactor, 0);
  return {
    output, firmOutput, finalSupply, marketSupply, inventoryBySector,
    resourceUse: balancedUse, firmResourceUse: balancedFirmUse,
    regeneration, householdWaterUse, laborHours: requiredHours,
    energyUse: balancedInternalElectricity, materialFactor, resourceConstraint
  };
}

function assignLabor(world, laborHours, wageBill) {
  const active = world.households.filter(household => household.activity);
  const jobs = clamp(laborHours / HOURS_PER_WORKER, 0, active.length);
  const fullJobs = Math.floor(jobs);
  const partial = (jobs - fullJobs) * HOURS_PER_WORKER;
  const workers = active.slice(active.length - fullJobs - (partial > 0 ? 1 : 0));
  for (const household of world.households) {
    household.hours = 0;
    household.grossWage = 0;
  }
  const partialIndex = partial > 0 && workers.length ? workers[0].index : -1;
  for (const household of workers) household.hours = household.index === partialIndex ? partial : HOURS_PER_WORKER;
  const weighted = world.households.reduce((sum, household) => sum + household.hours * household.skill, 0);
  for (const household of world.households) household.grossWage = weighted ? wageBill * household.hours * household.skill / weighted : 0;
  return { employed: fullJobs + (partial > 0 ? 1 : 0), active: active.length };
}

function allocateDemand(world, policy, supply, prices, wageBill, expectedProfit, publicRevenue, settings) {
  const population = world.population;
  const gdp = Math.max(1, world.gdp || population * 1250);
  const basicTransferTarget = gdp * policy.transfer;
  const activeHouseholds = world.households.filter(household => household.activity);
  const unemployedHouseholds = activeHouseholds.filter(household => household.hours === 0);
  const availableWorkHours = activeHouseholds.length * HOURS_PER_WORKER;
  const currentHours = world.households.reduce((sum, household) => sum + household.hours, 0);
  const unemploymentBenefitTarget = Math.max(0, availableWorkHours - currentHours) * 0.86 * world.wageIndex * (policy.unemploymentBenefit || 0);
  const provisionTarget = gdp * policy.guarantee * 0.18;
  const greenTarget = gdp * policy.cleanInvestment * 0.045;
  const interest = world.debt * 0.025;
  const maxDebt = gdp * 2.6;
  const borrowingRoom = Math.max(0, maxDebt - world.debt);
  const spendable = Math.max(0, publicRevenue + borrowingRoom + world.treasury - interest);
  const desiredPublicSpend = basicTransferTarget + unemploymentBenefitTarget + provisionTarget + greenTarget;
  const spendScale = desiredPublicSpend > 0 ? clamp(spendable / desiredPublicSpend, 0, 1) : 0;
  const basicTransfer = basicTransferTarget * spendScale;
  const unemploymentBenefit = unemploymentBenefitTarget * spendScale;
  const transfer = basicTransfer + unemploymentBenefit;
  const provisionBudget = provisionTarget * spendScale;
  const green = greenTarget * spendScale;
  const guarantee = policy.guarantee * spendScale;

  const dividendPayouts = Object.fromEntries(world.companies.map(firm => [
    firm.id,
    Math.min(Math.max(0, firm.lastProfit) * (1 - policy.reinvest), firm.cash)
  ]));
  const distributable = Object.values(dividendPayouts).reduce((sum, value) => sum + value, 0);
  let workerShare = clamp(policy.profitToWorkers, 0, 1);
  let publicFundShare = clamp(policy.publicOwnership, 0, 1);
  const dividendShareTotal = workerShare + publicFundShare;
  if (dividendShareTotal > 1) {
    workerShare /= dividendShareTotal;
    publicFundShare /= dividendShareTotal;
  }
  const coopDividend = distributable * workerShare;
  const fundDividend = distributable * publicFundShare;
  const privateDividend = distributable - coopDividend - fundDividend;
  const owners = world.households.map(household => Math.pow(Math.max(1, household.wealth), 0.72));
  const ownerWeight = owners.reduce((sum, value) => sum + value, 0) || 1;
  const payroll = wageBill;
  const grossIncome = new Array(population);
  const totalEarned = world.households.reduce((sum, household) => sum + household.grossWage, 0);
  const taxable = [];
  for (let index = 0; index < population; index += 1) {
    const coop = coopDividend * world.households[index].hours / Math.max(1, currentHours);
    const benefit = world.households[index].activity && world.households[index].hours === 0 && unemployedHouseholds.length
      ? unemploymentBenefit / unemployedHouseholds.length
      : 0;
    const interestIncome = interest * owners[index] / ownerWeight;
    const gross = world.households[index].grossWage + coop + fundDividend / population + privateDividend * owners[index] / ownerWeight + basicTransfer / population + benefit + interestIncome;
    grossIncome[index] = gross;
    taxable.push(gross);
  }
  const averageTaxable = taxable.reduce((sum, value) => sum + value, 0) / Math.max(1, population);
  let householdTax = 0;
  const taxes = new Array(population);
  for (let index = 0; index < population; index += 1) {
    const relativeIncome = taxable[index] / Math.max(1, averageTaxable);
    const tax = taxable[index] * clamp(policy.tax * (0.72 + relativeIncome * 0.28), 0, 0.72);
    taxes[index] = tax;
    householdTax += tax;
  }
  const incomeAfterTax = Math.max(0, grossIncome.reduce((sum, value, index) => sum + value - taxes[index], 0));
  const savingsRelease = world.households.reduce((sum, household) => sum + Math.min(household.wealth * 0.012, household.lastIncome * 0.035), 0);
  const propensity = clamp(0.965 - (1 - policy.marketStrength) * 0.035, 0.88, 0.985);
  const marketBudget = incomeAfterTax * propensity + savingsRelease;
  const shareTotal = SECTORS.reduce((sum, sector) => sum + sector.base, 0);
  const marketDemand = SECTORS.map((sector, index) => marketBudget * sector.base / shareTotal / Math.max(0.5, prices[index]));
  const publicDemand = Array(N).fill(0);
  const essentialTotal = ESSENTIALS.reduce((sum, index) => sum + SECTORS[index].base, 0);
  let remainingBudget = provisionBudget;
  for (const index of ESSENTIALS) {
    const intended = SECTORS[index].base * population * guarantee;
    const amount = Math.min(intended, remainingBudget / Math.max(0.5, prices[index]));
    publicDemand[index] = amount;
    remainingBudget = Math.max(0, remainingBudget - amount * prices[index]);
  }
  const priorRetainedProfit = world.companies.reduce((sum, firm) => sum + Math.max(0, firm.lastProfit) * policy.reinvest, 0);
  const companyCash = world.companies.reduce((sum, firm) => sum + (firm.alive ? Math.max(0, firm.cash) : 0), 0);
  const investmentTarget = gdp * 0.11 + priorRetainedProfit * 0.74;
  const investmentBudget = Math.min(companyCash * 0.45, Math.max(0, investmentTarget));
  const investmentShares = [0.04, 0.18, 0.25, 0.25, 0.12, 0.04, 0.02, 0.02, 0.04, 0.04];
  const investmentDemand = SECTORS.map((_, index) => investmentBudget * investmentShares[index] / Math.max(0.5, prices[index]));
  const totalDemand = SECTORS.map((_, index) => marketDemand[index] + publicDemand[index] + investmentDemand[index]);
  const served = totalDemand.map((demand, index) => Math.min(supply[index], demand));
  const marketServed = served.map((amount, index) => Math.min(marketDemand[index], amount));
  const publicServed = served.map((amount, index) => Math.min(publicDemand[index], Math.max(0, amount - marketServed[index])));
  const investmentServed = served.map((amount, index) => Math.min(investmentDemand[index], Math.max(0, amount - marketServed[index] - publicServed[index])));
  const publicPurchase = publicServed.reduce((sum, amount, index) => sum + amount * prices[index], 0);
  const actualInvestment = investmentServed.reduce((sum, amount, index) => sum + amount * prices[index], 0);
  const salesRevenue = served.reduce((sum, amount, index) => sum + amount * prices[index], 0);
  const householdMarketSpend = marketServed.reduce((sum, amount, index) => sum + amount * prices[index], 0);
  const marketSpendRatio = marketBudget > 0 ? clamp(householdMarketSpend / marketBudget, 0, 1) : 0;
  const inputUse = resourceUseFor(supply, world.technology, Number(settings.automation || 0));
  const inputCost = Object.entries(inputUse).reduce((sum, [resource, amount]) => sum + amount * (RESOURCE_COST[resource] || 0.5), 0);
  return {
    demand: totalDemand, marketDemand, publicDemand, investmentDemand, served, marketServed, publicServed, investmentServed,
    salesRevenue, publicPurchase, actualInvestment, inputCost, householdTax, taxes, grossIncome,
    transfer, basicTransfer, unemploymentBenefit, green, publicSpend: transfer + publicPurchase + green + interest, guarantee,
    debtLimit: maxDebt, investmentBudget, propensity, savingsRelease, incomeAfterTax, totalEarned,
    expectedProfit, publicRevenue, payroll, essentialTotal, incomeTaxRevenue: householdTax, fundDividend,
    privateDividend, cooperativeDividend: coopDividend, retainedInvestment: priorRetainedProfit,
    dividendPayouts,
    marketBudget, householdMarketSpend, marketSpendRatio
  };
}

function updateCompanies(world, policy, production, fiscal, prices, automation) {
  let profitTotal = 0;
  let publicProfit = 0;
  let companyTax = 0;
  let publicDividend = 0;
  let companySalesRevenue = 0;
  let companyWages = 0;
  let materialAndMaintenance = 0;
  let householdDividend = 0;
  let greenGrants = 0;
  const openingNetAssets = world.companies.reduce((sum, firm) => sum + firm.cash - firm.debt, 0);
  const supplierCashOpening = world.supplierCash;
  const totalCapacity = world.companies.filter(firm => firm.alive).reduce((sum, firm) => sum + firm.capacity, 0);
  for (const firm of world.companies) {
    const produced = production.firmOutput.get(firm.id) || 0;
    const sectorIndex = firm.sectorIndex;
    const availableByFirm = produced + (sectorIndex === 1 ? 0 : firm.inventory);
    const availableInSector = production.marketSupply[sectorIndex];
    const fraction = availableInSector > 0 ? availableByFirm / availableInSector : 0;
    const sold = fiscal.served[sectorIndex] * fraction;
    const revenue = sold * prices[sectorIndex];
    const laborCost = produced * SECTORS[sectorIndex].labor * (1 - automation * 0.84) * production.materialFactor * 0.86 * world.wageIndex;
    const input = resourceUseFor(SECTORS.map((_, index) => index === sectorIndex ? produced : 0), world.technology, automation);
    const materialCost = Object.entries(input).reduce((sum, [resource, amount]) => sum + amount * (RESOURCE_COST[resource] || 0.5), 0);
    const maintenance = firm.alive ? firm.capacity * 0.25 : 0;
    const profit = revenue - laborCost - materialCost - maintenance;
    const companyTaxForFirm = Math.max(0, profit) * policy.tax;
    const publicShare = clamp(policy.publicOwnership + (SECTORS[sectorIndex].id === 'energy' || SECTORS[sectorIndex].id === 'public' ? 0.11 : 0), 0, 1);
    const publicDividendForFirm = Math.max(0, profit) * publicShare * (1 - policy.reinvest) * 0.35;
    const householdDividendForFirm = Number(fiscal.dividendPayouts[firm.id] || 0);
    const investmentSpend = firm.alive ? fiscal.actualInvestment * firm.capacity / Math.max(1, totalCapacity) : 0;
    const greenGrant = firm.alive ? fiscal.green * firm.capacity / Math.max(1, totalCapacity) : 0;
    const netAssets = firm.cash - firm.debt + profit - investmentSpend - companyTaxForFirm - publicDividendForFirm - householdDividendForFirm + greenGrant;
    firm.lastProfit = profit;
    firm.lastSales = sold;
    firm.inventory = sectorIndex === 1 ? 0 : clamp(Math.max(0, firm.inventory + produced - sold), 0, firm.capacity * 1.8);
    firm.cash = Math.max(0, netAssets);
    firm.debt = Math.max(0, -netAssets);
    firm.lastInvestment = investmentSpend;
    firm.lossYears = profit < 0 ? firm.lossYears + 1 : 0;
    if (firm.lossYears >= 5 && firm.capacity < firm.baseCapacity * 0.23) firm.alive = false;
    profitTotal += profit;
    publicProfit += Math.max(0, profit) * publicShare;
    companyTax += companyTaxForFirm;
    publicDividend += publicDividendForFirm;
    companySalesRevenue += revenue;
    companyWages += laborCost;
    materialAndMaintenance += materialCost + maintenance;
    householdDividend += householdDividendForFirm;
    greenGrants += greenGrant;
    world.supplierCash += materialCost + maintenance;
  }
  const closingNetAssets = world.companies.reduce((sum, firm) => sum + firm.cash - firm.debt, 0);
  const expectedNetChange = companySalesRevenue - companyWages - materialAndMaintenance - fiscal.actualInvestment - companyTax - publicDividend - householdDividend + greenGrants;
  return {
    profitTotal, publicProfit, companyTax, publicDividend,
    openingNetAssets, closingNetAssets,
    salesRevenue: companySalesRevenue, wages: companyWages,
    materialAndMaintenance, investment: fiscal.actualInvestment,
    householdDividend, greenGrants,
    balanceError: closingNetAssets - openingNetAssets - expectedNetChange,
    supplierCashOpening, supplierReceipts: materialAndMaintenance, supplierCashClosing: world.supplierCash
  };
}

function updateHouseholds(world, fiscal) {
  const openingWealth = world.households.reduce((sum, household) => sum + household.wealth, 0);
  for (let index = 0; index < world.population; index += 1) {
    const household = world.households[index];
    const income = fiscal.grossIncome[index] || 0;
    const tax = fiscal.taxes[index] || 0;
    const net = Math.max(0, income - tax);
    const desired = net * fiscal.propensity + Math.min(household.wealth * 0.012, household.lastIncome * 0.035);
    household.income = income;
    household.taxes = tax;
    household.consumption = desired * fiscal.marketSpendRatio;
    household.lastIncome = net;
    household.wealth = Math.max(0, household.wealth + net - household.consumption);
  }
  const income = world.households.reduce((sum, household) => sum + household.income, 0);
  const taxes = world.households.reduce((sum, household) => sum + household.taxes, 0);
  const consumption = world.households.reduce((sum, household) => sum + household.consumption, 0);
  const closingWealth = world.households.reduce((sum, household) => sum + household.wealth, 0);
  return {
    openingWealth, income, taxes, consumption, closingWealth,
    balanceError: closingWealth - (openingWealth + income - taxes - consumption)
  };
}

function settleGovernment(world, revenue, spending, debtLimit) {
  const openingNetLiabilities = world.debt + world.publicArrears - world.treasury;
  let debt = world.debt;
  let arrears = world.publicArrears;
  let treasury = world.treasury + revenue - spending;
  if (treasury < 0) {
    const borrowing = Math.min(-treasury, Math.max(0, debtLimit - debt));
    debt += borrowing;
    treasury += borrowing;
    if (treasury < 0) {
      arrears += -treasury;
      treasury = 0;
    }
  } else {
    const arrearsPayment = Math.min(treasury, arrears);
    arrears -= arrearsPayment;
    treasury -= arrearsPayment;
    const debtPayment = Math.min(treasury, debt);
    debt -= debtPayment;
    treasury -= debtPayment;
  }
  const closingNetLiabilities = debt + arrears - treasury;
  return {
    debt, arrears, treasury, openingNetLiabilities, closingNetLiabilities,
    revenue, spending,
    balanceError: closingNetLiabilities - openingNetLiabilities - (spending - revenue)
  };
}

function updatePrices(world, policy, production, fiscal, prices) {
  for (let index = 0; index < N; index += 1) {
    const supply = production.marketSupply[index];
    const demand = fiscal.demand[index] + (index === 1 ? production.energyUse : 0);
    const gap = (demand - supply) / Math.max(1, Math.max(demand, supply));
    const adjustment = policy.marketStrength * 0.085 + (1 - policy.marketStrength) * 0.045;
    prices[index] = clamp(prices[index] * (1 + clamp(gap * adjustment, -0.15, 0.20)), 3, 55);
    for (const firm of world.companies.filter(company => company.sectorIndex === index)) {
      firm.price = clamp(firm.price * (1 + clamp(gap * adjustment * 0.45, -0.09, 0.11)), 3, 55);
    }
  }
}

function metricsFor(world, system, policy, settings, production, ledger, fiscal, prices, previousPrices, year, shock, householdMoney, governmentMoney) {
  const population = world.population;
  const need = baseNeed(population);
  const realTotal = fiscal.served.reduce((sum, amount, index) => sum + amount * BASE_PRICE, 0);
  const nominalTotal = fiscal.served.reduce((sum, amount, index) => sum + amount * prices[index], 0);
  const realGdp = realTotal / population;
  const output = fiscal.served.reduce((sum, amount) => sum + amount, 0) / population;
  const sampleStep = Math.max(1, Math.ceil(population / 120));
  const sample = world.households.filter((_, index) => index % sampleStep === 0).slice(0, 120);
  const incomes = sample.map(household => household.income);
  const wealth = sample.map(household => household.wealth);
  const giniIncome = calculateInequality(incomes);
  const giniWealth = calculateInequality(wealth);
  const essentialAccess = mean(ESSENTIALS.map(index => Math.min(need[index], fiscal.served[index]) / Math.max(1, need[index]))) * 100;
  const foodAccess = Math.min(1, fiscal.served[0] / Math.max(1, need[0])) * 100;
  const waterAccess = Math.min(1, production.householdWaterUse / Math.max(1, population * 12));
  const wellbeing = clamp(essentialAccess * 0.82 + waterAccess * 8 + Math.max(0, 100 - Math.max(0, giniIncome - 0.2) * 90) * 0.10, 0, 100);
  const weights = need.map(amount => amount / Math.max(1, need.reduce((sum, value) => sum + value, 0)));
  const inflation = prices.reduce((sum, price, index) => sum + weights[index] * (price / Math.max(0.1, previousPrices[index]) - 1), 0) * 100;
  const priceIndex = prices.reduce((sum, price, index) => sum + weights[index] * price / BASE_PRICE, 0) * 100;
  const resources = KEYS.reduce((sum, key) => sum + world.stocks[key] / Math.max(1, world.initialStocks[key]), 0) / KEYS.length * 100;
  const emissions = production.resourceUse.fuel * 2.1 * (1 - world.cleanShare * 0.76) / population;
  const hours = production.laborHours / population;
  const jobs = ledger.employed.employed;
  const employment = ledger.employed.active ? jobs / ledger.employed.active * 100 : 0;
  const productivity = production.laborHours ? realTotal / production.laborHours : 0;
  const innovation = clamp((world.technology - 1) * 38 + mean(world.companies.map(company => company.innovation)) * 40, 0, 100);
  const publicLiabilities = fiscal.nextDebt + fiscal.nextArrears;
  const debtRatio = publicLiabilities / Math.max(1, nominalTotal) * 100;
  const shortage = Math.max(0, 100 - essentialAccess);
  const resilience = clamp(94 - shortage * 0.48 - production.resourceConstraint * 8 + policy.coordination * 8, 0, 100);
  const freedom = clamp(25 + policy.marketStrength * 40 + policy.autonomy * 30 + policy.competition * 12 - policy.publicOwnership * 10, 0, 100);
  const hourly = production.laborHours > 0 ? ledger.wageBill / production.laborHours : 0;
  const profitDenominator = Math.max(1, Math.abs(ledger.profitTotal) + ledger.wageBill + fiscal.salesRevenue);
  const wageShare = ledger.wageBill / profitDenominator * 100;
  const capitalShare = Math.max(0, ledger.privateProfit) / profitDenominator * 100;
  const publicShare = Math.max(0, fiscal.fundDividend + ledger.publicProfit * 0.25) / profitDenominator * 100;
  const consumerShare = Math.max(0, 100 - wageShare - capitalShare - publicShare);
  return {
    year: year + 1, realGdp, nominalGdp: nominalTotal / population, output,
    growth: year ? (realGdp - world.lastOutput) / Math.max(1, world.lastOutput) * 100 : 0,
    employment, unemployment: Math.max(0, 100 - employment), hours, hoursPerWorker: jobs ? production.laborHours / jobs : 0,
    giniIncome, giniWealth, wellbeing, inflation, priceIndex, emissions, resources, productivity, innovation,
    resilience, freedom, debtRatio, foodAccess, waterAccess: waterAccess * 100, essentialAccess,
    wagePerHour: hourly, wageShare, capitalShare, publicShare, consumerShare,
    taxRevenue: fiscal.taxRevenueActual, fiscalSpending: fiscal.publicSpend, debt: publicLiabilities,
    publicDebt: fiscal.nextDebt, publicArrears: fiscal.nextArrears, publicTreasury: fiscal.nextTreasury,
    companyDebt: world.companies.reduce((sum, firm) => sum + firm.debt, 0),
    greenCapital: world.greenCapital,
    energySupply: production.finalSupply[1] / population, companiesActive: world.companies.filter(company => company.alive).length,
    profit: ledger.profitTotal / population, wages: ledger.wageBill / population,
    investment: fiscal.actualInvestment / population, transfers: fiscal.transfer / population,
    privateCapital: fiscal.privateDividend / population,
    cooperativeDividend: fiscal.cooperativeDividend / population,
    publicDividend: fiscal.fundDividend / population,
    retainedInvestment: fiscal.retainedInvestment / population,
    publicGuarantee: fiscal.guarantee * 100, crisis: shock.severity * 100,
    dimensions: {},
    resourceBalances: Object.fromEntries(KEYS.map(key => {
      const account = world.resourceLedger[key];
      return [key, {
        opening: account.opening,
        regeneration: account.regeneration,
        used: account.used,
        closing: account.closing,
        spill: account.spill,
        balanceError: account.balanceError,
        remaining: account.closing / Math.max(1, world.initialStocks[key]) * 100,
        annualUsePerPerson: account.used / population
      }];
    })),
    moneyBalances: {
      householdOpeningWealth: householdMoney.openingWealth,
      householdIncome: householdMoney.income,
      householdTaxes: householdMoney.taxes,
      householdConsumption: householdMoney.consumption,
      householdClosingWealth: householdMoney.closingWealth,
      householdBalanceError: householdMoney.balanceError,
      ...governmentMoney,
      companyOpeningNetAssets: ledger.openingNetAssets,
      companySalesRevenue: ledger.salesRevenue,
      companyWages: ledger.wages,
      companyMaterialAndMaintenance: ledger.materialAndMaintenance,
      companyInvestment: ledger.investment,
      companyTaxes: ledger.companyTax,
      companyPublicDividend: ledger.publicDividend,
      companyHouseholdDividend: ledger.householdDividend,
      companyGreenGrants: ledger.greenGrants,
      companyClosingNetAssets: ledger.closingNetAssets,
      companyBalanceError: ledger.balanceError,
      supplierCashOpening: ledger.supplierCashOpening,
      supplierReceipts: ledger.supplierReceipts,
      supplierCashClosing: ledger.supplierCashClosing
    },
    sectorResults: SECTORS.map((sector, index) => ({
      id: sector.id,
      name: sector.name,
      outputPerPerson: fiscal.served[index] / population,
      coverage: Math.min(1, fiscal.served[index] / Math.max(1, need[index])) * 100,
      priceIndex: prices[index] / BASE_PRICE * 100
    }))
  };
}

function score(metrics, priorities) {
  const dimensions = {
    production: clamp(metrics.realGdp / 14, 0, 100),
    wellbeing: metrics.wellbeing,
    equality: clamp(100 - metrics.giniIncome * 62 - metrics.giniWealth * 38, 0, 100),
    freedom: metrics.freedom,
    resilience: metrics.resilience,
    sustainability: clamp(100 - metrics.emissions * 9 - Math.max(0, 55 - metrics.resources) * 0.45, 0, 100),
    time: clamp(100 - metrics.hoursPerWorker / 19, 0, 100),
    innovation: metrics.innovation
  };
  let total = 0;
  let totalWeight = 0;
  for (const [key, value] of Object.entries(dimensions)) {
    const weight = Math.max(0, Number(priorities[key] ?? 1));
    total += value * weight;
    totalWeight += weight;
  }
  return { score: totalWeight ? total / totalWeight : 0, dimensions };
}

function makeProfitEstimate(world, production, prices, automation) {
  let revenue = 0;
  let payroll = production.laborHours * 0.86 * world.wageIndex;
  const input = resourceUseFor(production.output, world.technology, automation);
  const inputs = Object.entries(input).reduce((sum, [key, amount]) => sum + amount * (RESOURCE_COST[key] || 0.5), 0);
  for (let index = 0; index < N; index += 1) revenue += Math.min(production.marketSupply[index], world.lastDemand[index]) * prices[index];
  const maintenance = world.companies.reduce((sum, firm) => sum + firm.capacity * 0.25, 0);
  return { profit: revenue - payroll - inputs - maintenance, payroll };
}

function settleResourceStocks(world, production) {
  const ledger = {};
  for (const key of KEYS) {
    const opening = world.stocks[key];
    const regeneration = production.regeneration[key];
    const used = production.resourceUse[key];
    const cap = world.initialStocks[key] * 1.25;
    const beforeCap = opening + regeneration - used;
    const closing = clamp(beforeCap, 0, cap);
    const spill = Math.max(0, beforeCap - cap);
    ledger[key] = {
      opening, regeneration, used, closing, spill,
      balanceError: opening + regeneration - used - closing - spill
    };
    world.stocks[key] = closing;
  }
  world.resourceLedger = ledger;
  return ledger;
}

export function simulateOne(world, system, shocks, settings) {
  const policy = getPolicy(system, settings.overrides, settings.plannerMode);
  policy.systemId = system.id;
  policy.plannerWeights = settings.plannerWeights || { needs: 0.55, cost: 0.2, emissions: 0.15, reliability: 0.1 };
  const automation = clamp(Number(settings.automation || 0), 0, 0.95);
  const history = [];
  let prices = [...world.priorPrices];
  for (let year = 0; year < shocks.length; year += 1) {
    const shock = shocks[year];
    const previousPrices = [...prices];
    updateCapacity(world, policy, shock, automation);
    const expected = forecast(world, policy, shock, prices);
    if (shock.financial < 1) {
      expected[3] *= shock.financial;
      expected[4] *= shock.financial;
    }
    const production = produce(world, policy, expected, shock, automation);
    const wageBill = production.laborHours * 0.86 * world.wageIndex;
    const employed = assignLabor(world, production.laborHours, wageBill);
    const estimate = makeProfitEstimate(world, production, prices, automation);
    const estimatedPublicRevenue = Math.max(0, wageBill * policy.tax + Math.max(0, estimate.profit) * policy.tax + Math.max(0, estimate.profit) * policy.publicOwnership * (1 - policy.reinvest) * 0.3);
    const fiscal = allocateDemand(world, policy, production.marketSupply, prices, wageBill, estimate.profit, estimatedPublicRevenue, settings);
    const ledger = updateCompanies(world, policy, production, fiscal, prices, automation);
    const actualTaxRevenue = fiscal.householdTax + ledger.companyTax + ledger.publicDividend;
    fiscal.taxRevenueActual = actualTaxRevenue;
    fiscal.publicDividendRevenue = ledger.publicDividend;
    fiscal.actualInvestment = fiscal.actualInvestment || 0;
    const householdMoney = updateHouseholds(world, fiscal);
    const government = settleGovernment(world, actualTaxRevenue, fiscal.publicSpend, fiscal.debtLimit);
    fiscal.nextDebt = government.debt;
    fiscal.nextArrears = government.arrears;
    fiscal.nextTreasury = government.treasury;
    const governmentMoney = {
      governmentOpeningNetLiabilities: government.openingNetLiabilities,
      governmentRevenue: government.revenue,
      governmentSpending: government.spending,
      governmentClosingNetLiabilities: government.closingNetLiabilities,
      governmentBalanceError: government.balanceError
    };
    settleResourceStocks(world, production);
    world.treasury = fiscal.nextTreasury;
    world.publicArrears = fiscal.nextArrears;
    world.greenCapital += fiscal.green;
    updatePrices(world, policy, production, fiscal, prices);
    const row = metricsFor(world, system, policy, settings, production, { ...ledger, employed, wageBill }, fiscal, prices, previousPrices, year, shock, householdMoney, governmentMoney);
    const scored = score(row, settings.priorities || {});
    row.score = scored.score;
    row.dimensions = scored.dimensions;
    row.policy = { ...policy };
    history.push(row);
    world.lastDemand = fiscal.demand.map((quantity, index) => Math.min(quantity, production.marketSupply[index]));
    world.priorPrices = [...previousPrices];
    world.priceLevel = row.priceIndex / 100;
    world.gdp = Math.max(1, row.nominalGdp * world.population);
    world.debt = fiscal.nextDebt;
    world.lastTransferPerPerson = fiscal.transfer / world.population;
    world.hoursPerCitizen = production.laborHours / world.population;
    world.lastOutput = row.realGdp;
    world.accumulatedEmissions += production.resourceUse.fuel * 2.1 * (1 - world.cleanShare * 0.76);
  }
  return { systemId: system.id, history, final: history[history.length - 1] };
}

export function summarizeRuns(systemRuns, dimensions) {
  return systemRuns.map(system => {
    const first = system.runs[0];
    const history = [];
    for (let year = 0; year < (first ? first.history.length : 0); year += 1) {
      const row = { year: year + 1 };
      for (const key of dimensions) row[key] = system.runs.reduce((sum, run) => sum + Number(run.history[year][key] || 0), 0) / system.runs.length;
      row.score = system.runs.reduce((sum, run) => sum + Number(run.history[year].score || 0), 0) / system.runs.length;
      const resources = Object.keys((first.history[year] && first.history[year].resourceBalances) || {});
      row.resourceBalances = Object.fromEntries(resources.map(key => [key, {
        opening: system.runs.reduce((sum, run) => sum + Number(run.history[year].resourceBalances[key].opening || 0), 0) / system.runs.length,
        regeneration: system.runs.reduce((sum, run) => sum + Number(run.history[year].resourceBalances[key].regeneration || 0), 0) / system.runs.length,
        used: system.runs.reduce((sum, run) => sum + Number(run.history[year].resourceBalances[key].used || 0), 0) / system.runs.length,
        closing: system.runs.reduce((sum, run) => sum + Number(run.history[year].resourceBalances[key].closing || 0), 0) / system.runs.length,
        spill: system.runs.reduce((sum, run) => sum + Number(run.history[year].resourceBalances[key].spill || 0), 0) / system.runs.length,
        balanceError: Math.max(...system.runs.map(run => Math.abs(Number(run.history[year].resourceBalances[key].balanceError) || 0))),
        remaining: system.runs.reduce((sum, run) => sum + Number(run.history[year].resourceBalances[key].remaining || 0), 0) / system.runs.length,
        annualUsePerPerson: system.runs.reduce((sum, run) => sum + Number(run.history[year].resourceBalances[key].annualUsePerPerson || 0), 0) / system.runs.length
      }]));
      const moneyKeys = Object.keys((first.history[year] && first.history[year].moneyBalances) || {});
      row.moneyBalances = Object.fromEntries(moneyKeys.map(key => [key,
        key.endsWith('BalanceError')
          ? Math.max(...system.runs.map(run => Math.abs(Number(run.history[year].moneyBalances[key]) || 0)))
          : system.runs.reduce((sum, run) => sum + Number(run.history[year].moneyBalances[key] || 0), 0) / system.runs.length
      ]));
      row.sectorResults = (first.history[year] && first.history[year].sectorResults || []).map((sector, index) => ({
        ...sector,
        outputPerPerson: system.runs.reduce((sum, run) => sum + Number(run.history[year].sectorResults[index].outputPerPerson || 0), 0) / system.runs.length,
        coverage: system.runs.reduce((sum, run) => sum + Number(run.history[year].sectorResults[index].coverage || 0), 0) / system.runs.length,
        priceIndex: system.runs.reduce((sum, run) => sum + Number(run.history[year].sectorResults[index].priceIndex || 0), 0) / system.runs.length
      }));
      history.push(row);
    }
    const metrics = {};
    for (const key of dimensions.concat(['score'])) {
      const values = system.runs.map(run => Number(run.final[key]) || 0).sort((a, b) => a - b);
      const average = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
      const sd = Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / Math.max(1, values.length - 1));
      const quantile = q => {
        if (!values.length) return 0;
        const point = (values.length - 1) * q;
        const lower = Math.floor(point);
        return values[lower] * (1 - (point - lower)) + values[Math.min(lower + 1, values.length - 1)] * (point - lower);
      };
      metrics[key] = { mean: average, median: quantile(0.5), sd, p05: quantile(0.05), p95: quantile(0.95) };
    }
    return { systemId: system.systemId, runs: system.runs.length, metrics, history, firstRun: first || null };
  });
}

export const HISTORY_METRICS = METRICS;
