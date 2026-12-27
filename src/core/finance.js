import { clamp } from './random.js';
import { SECTORS, RESOURCE_COST } from '../systems/catalog.js';
import { REGIONS } from '../systems/archetypes.js';
import { resourceUseFor } from './world.js';

const N = SECTORS.length;
const ESSENTIALS = SECTORS.map((s, idx) => s.essential ? idx : -1).filter(i => i >= 0);

export function stepFinanceAndSettlement(world, system, policy, event, labor, production, demo, prevMetrics, rng) {
  const rules = system.rules;
  const prices = [...world.sectorPrices];
  const population = Math.max(1, world.population);
  const activeFirms = world.companies.filter(f => f.alive);

  // =========================================================================
  // 1. MONETARY POLICY & INTEREST RATES (Taylor rule or state credit)
  // =========================================================================
  const prevInfl = prevMetrics ? prevMetrics.inflation / 100 : 0.02;
  const uGap = 0.055 - labor.unemploymentRate;
  const rateDelta = world.politics.activeDirectives.rateDelta || 0;
  if (rules.bankingModel === 'state-credit') {
    world.baseRate = clamp(0.02 + rateDelta, 0.005, 0.12);
  } else {
    const targetRate = 0.025 + 1.25 * (prevInfl - 0.02) + 0.45 * uGap + rateDelta;
    world.baseRate = clamp(world.baseRate * 0.65 + targetRate * 0.35, 0.005, 0.16);
  }
  const qBaseRate = world.baseRate / 4;
  const qLoanRate = qBaseRate + (rules.bankingModel === 'private-deregulated' ? 0.008 : 0.005);
  const qMortgageRate = qBaseRate + 0.004;
  const qDepositRate = Math.max(0.0005, qBaseRate * 0.45);
  const qBondRate = clamp(qBaseRate + Math.max(0, (world.debt / Math.max(1, world.annualGdp)) - 0.9) * 0.008, 0.002, 0.035);

  // =========================================================================
  // 2. HOUSING MARKET (Regional rent, prices, bubbles & public housing)
  // =========================================================================
  const housingNewUnitsTotal = production.output[2] / Math.max(1, 24);
  const publicHousingBoost = world.politics.activeDirectives.publicHousingBoost || 0;
  const pubBuildShare = clamp(rules.publicHousingTarget * 0.55 + publicHousingBoost * 0.45, 0.02, 0.90);
  let publicHousingSpend = 0;

  for (const region of world.regions) {
    const popShare = region.population / population;
    const addedUnits = housingNewUnitsTotal * popShare;
    const pubAdded = addedUnits * pubBuildShare;
    region.housingStock = Math.max(10, region.housingStock * 0.997 + addedUnits);
    region.publicHousingStock = Math.min(region.housingStock * 0.92, region.publicHousingStock * 0.998 + pubAdded);
    publicHousingSpend += pubAdded * prices[2] * 3.5;

    const adultHouseholds = Math.max(1, region.population * 0.78);
    const shortageRatio = adultHouseholds / Math.max(1, region.housingStock);
    const creditFuel = rules.creditRiskAppetite * Math.max(0, 0.06 - world.baseRate) * 2.4;
    const rentCtrl = rules.rentControl || 0;
    const targetRentBase = Math.max(26, region.avgWage * 0.30 * REGIONS[region.index].housingPressure * (1 - rentCtrl * 0.28));
    const wageIndexPull = clamp((targetRentBase / Math.max(20, region.rentPrice) - 1) * 0.28, -0.05, 0.14);
    const rentGrowth = clamp(wageIndexPull + (shortageRatio - 0.96) * 0.16 + creditFuel * 0.08, -0.05, 0.15) * (1 - rentCtrl * 0.35);
    region.rentPrice = clamp(region.rentPrice * (1 + rentGrowth), 24, 2600);
    const priceGrowth = clamp(wageIndexPull * 0.85 + (shortageRatio - 0.94) * 0.16 + creditFuel * 0.15 - (world.baseRate - 0.04) * 0.16, -0.07, 0.14) * (1 - rentCtrl * 0.35);
    region.homePrice = clamp(region.homePrice * (1 + priceGrowth), 420, 28000);
    region.housingBubbleIndex = clamp(region.homePrice / Math.max(200, region.avgWage * 6.5), 0.4, 4.0);
  }

  // =========================================================================
  // 3. OPENING BALANCES FOR STRICT SFC AUDIT
  // =========================================================================
  const openingHouseholdNet = world.households.reduce((s, h) => s + h.cash - h.debt, 0);
  const openingCompanyNet = world.companies.reduce((s, f) => s + f.cash - f.loanDebt, 0);
  const openingBankEquity = world.banks.reduce((s, b) => s + b.equity, 0);
  const openingGovNetLiabilities = world.debt + world.publicArrears - world.treasury;
  const openingFxReserves = world.external.fxReserves;
  const supplierCashOpening = world.supplierCash;

  // =========================================================================
  // 4. HOUSEHOLD INCOMES, HOUSING PAYMENTS, TAXES & MASLOW CONSUMPTION
  // =========================================================================
  const quarterlyGdpRef = Math.max(1, world.gdp || population * 320);
  const retiredCount = world.households.filter(h => h.status === 'retired').length;
  const unemployedCount = world.households.filter(h => h.status === 'unemployed').length;
  const avgWageRef = labor.employed > 0 ? labor.totalWageBill / labor.employed : 185;

  // Public spending targets
  const pensionTarget = retiredCount * avgWageRef * policy.pensionGenerosity;
  const unempBenefitTarget = unemployedCount * avgWageRef * policy.unemploymentBenefit;
  const emergencyExtra = world.politics.activeDirectives.emergencyAidQuarters > 0 ? quarterlyGdpRef * 0.025 : 0;
  // Recycle excess treasury hoard once public debt is zero so fiscal surpluses don't drain the money supply
  const treasurySurplusRebate = (world.debt <= 1 && world.treasury > quarterlyGdpRef * 0.22)
    ? (world.treasury - quarterlyGdpRef * 0.22) * 0.55
    : 0;
  const basicTransferTarget = quarterlyGdpRef * policy.transfer + emergencyExtra + treasurySurplusRebate;
  const provisionTarget = quarterlyGdpRef * policy.guarantee * 0.17;
  const greenTarget = quarterlyGdpRef * policy.cleanInvestment * 0.045;
  const retrainingTarget = quarterlyGdpRef * (rules.retrainingSupport * 0.015 + (world.politics.activeDirectives.rdBoost || 0) * 0.02);
  const debtInterest = world.debt * qBondRate;

  // Estimated revenue & fiscal space
  const maxDebt = Math.max(1, world.annualGdp) * 2.6;
  const borrowingRoom = Math.max(0, maxDebt - world.debt);
  const estimatedRev = Math.max(0, labor.totalWageBill * policy.tax + quarterlyGdpRef * 0.08 * policy.corporateTax + production.tariffRevenue);
  const spendable = Math.max(0, estimatedRev + borrowingRoom + world.treasury - debtInterest);
  const desiredPublicSpend = pensionTarget + unempBenefitTarget + basicTransferTarget + provisionTarget + greenTarget + publicHousingSpend + retrainingTarget;
  const spendScale = desiredPublicSpend > 0 ? clamp(spendable / desiredPublicSpend, 0.20, 1.0) : 1.0;

  const pensionsTotal = pensionTarget * spendScale;
  const unempBenefitTotal = unempBenefitTarget * spendScale;
  const basicTransferTotal = basicTransferTarget * spendScale;
  const provisionBudget = provisionTarget * spendScale;
  const greenGrantsTotal = greenTarget * spendScale;
  const publicHousingActual = publicHousingSpend * spendScale;
  const retrainingSpend = retrainingTarget * spendScale;
  const effectiveGuarantee = policy.guarantee * spendScale;

  // Company dividend payouts (from prior profit, capped at available cash)
  const dividendPayouts = new Map();
  let distributable = 0;
  for (const firm of activeFirms) {
    const payout = Math.min(Math.max(0, firm.lastProfit) * (1 - policy.reinvest), Math.max(0, firm.cash * 0.45));
    dividendPayouts.set(firm.id, payout);
    distributable += payout;
  }
  let workerDivShare = clamp(policy.profitToWorkers, 0, 1);
  let publicFundShare = clamp(policy.publicOwnership * 0.55, 0, 1);
  if (workerDivShare + publicFundShare > 1) {
    const t = workerDivShare + publicFundShare;
    workerDivShare /= t;
    publicFundShare /= t;
  }
  const coopDividend = distributable * workerDivShare;
  const fundDividend = distributable * publicFundShare;
  const privateDividend = distributable - coopDividend - fundDividend;

  // Ownership weights for capital income & bond interest
  const wealthWeights = world.households.map(h => Math.pow(Math.max(1, h.cash + h.homeValue * 0.5), 0.78));
  const totalWealthWeight = wealthWeights.reduce((s, v) => s + v, 0) || 1;
  const landlordWeights = world.households.map(h => h.housingType === 'owned' ? Math.max(1, h.homeValue) : 0);
  const totalLandlordWeight = landlordWeights.reduce((s, v) => s + v, 0) || 1;

  // Pre-pass: compute rents paid by renters (private rents -> landlord households; public rents -> government!)
  let totalPrivateRents = 0;
  let totalPublicRents = 0;
  let totalMortgageInterest = 0;
  let totalMortgageDefaults = 0;
  let totalDepositInterest = 0;

  const hhRentPaid = new Float64Array(population);
  const hhMortInterest = new Float64Array(population);
  const hhMortPrincipal = new Float64Array(population);
  const hhMortDefault = new Float64Array(population);
  const hhDepInterest = new Float64Array(population);

  for (let i = 0; i < population; i += 1) {
    const h = world.households[i];
    const reg = world.regions[h.region];
    hhDepInterest[i] = Math.max(0, h.cash) * qDepositRate;
    totalDepositInterest += hhDepInterest[i];

    if (h.age >= 18) {
      if (h.housingType === 'rent') {
        const rent = reg.rentPrice;
        hhRentPaid[i] = rent;
        totalPrivateRents += rent;
      } else if (h.housingType === 'public') {
        const pubRent = reg.rentPrice * 0.32;
        hhRentPaid[i] = pubRent;
        totalPublicRents += pubRent;
      } else if (h.housingType === 'mortgage' && h.debt > 0) {
        const mInt = h.debt * qMortgageRate;
        const mPrin = Math.min(h.debt, h.debt * 0.015);
        // Check mortgage distress if cash + wage is severely insufficient
        if (h.cash + h.wage < mInt + mPrin * 0.5 && rng.next() < 0.18) {
          // Partial mortgage default: debt written off, loses house to rent
          const writeoff = h.debt * 0.35;
          hhMortDefault[i] = writeoff;
          totalMortgageDefaults += writeoff;
          h.housingType = 'rent';
          h.homeValue = 0;
          if (!h.biography) h.biography = [];
          h.biography.unshift({ q: world.quarter, text: 'Sufrió impago hipotecario y pasó a vivir de alquiler.' });
          if (h.biography.length > 8) h.biography.length = 8;
        } else {
          hhMortInterest[i] = mInt;
          hhMortPrincipal[i] = mPrin;
          totalMortgageInterest += mInt;
        }
      }
    }
  }

  // Recycle prior-quarter supplier & resource-extraction receipts back into the circular flow (closes SFC loop!)
  const supplierPool = Math.max(0, world.lastSupplierReceipts || 0);
  const resourceRoyaltyToGov = supplierPool * clamp(policy.publicOwnership * 0.55 + (rules.plannerType === 'regional-commons' ? 0.15 : 0), 0.05, 0.75);
  const supplierIncomeToHouseholds = Math.max(0, supplierPool - resourceRoyaltyToGov);
  const supplierLaborPortion = supplierIncomeToHouseholds * 0.58;
  const supplierOwnerPortion = supplierIncomeToHouseholds - supplierLaborPortion;

  // Gross income & progressive taxation per household
  const hhGross = new Float64Array(population);
  const hhTax = new Float64Array(population);
  let totalGrossIncome = 0;
  let totalHouseholdTax = 0;

  const workingTotal = Math.max(1, labor.employed);
  for (let i = 0; i < population; i += 1) {
    const h = world.households[i];
    const wageInc = h.wage;
    const penInc = h.status === 'retired' && retiredCount > 0 ? pensionsTotal / retiredCount : 0;
    const unempInc = h.status === 'unemployed' && unemployedCount > 0 ? unempBenefitTotal / unemployedCount : 0;
    const basicInc = basicTransferTotal / population;
    const coopInc = h.status === 'worker' ? coopDividend / workingTotal : 0;
    const fundInc = fundDividend / population;
    const privDivInc = privateDividend * (wealthWeights[i] / totalWealthWeight);
    const bondInc = debtInterest * (wealthWeights[i] / totalWealthWeight);
    const rentInc = totalLandlordWeight > 0 ? totalPrivateRents * (landlordWeights[i] / totalLandlordWeight) : totalPrivateRents / population;
    const supWorkerInc = h.status === 'worker' ? supplierLaborPortion / workingTotal : 0;
    const supOwnerInc = supplierOwnerPortion * (wealthWeights[i] / totalWealthWeight);
    const gross = wageInc + penInc + unempInc + basicInc + coopInc + fundInc + privDivInc + bondInc + rentInc + supWorkerInc + supOwnerInc + hhDepInterest[i];
    hhGross[i] = gross;
    totalGrossIncome += gross;
  }

  const avgGross = totalGrossIncome / population;
  for (let i = 0; i < population; i += 1) {
    const rel = hhGross[i] / Math.max(1, avgGross);
    const prog = rules.ownershipModel === 'private' ? (0.85 + rel * 0.15) : (0.62 + rel * 0.38);
    const rate = clamp(policy.tax * prog, 0, 0.68);
    const tax = hhGross[i] * rate;
    hhTax[i] = tax;
    totalHouseholdTax += tax;
  }

  // Maslow hierarchy consumption demand across 10 sectors
  const tier1Sectors = SECTORS.map((s, idx) => s.tier === 1 ? idx : -1).filter(i => i >= 0);
  const tier2Sectors = SECTORS.map((s, idx) => s.tier === 2 ? idx : -1).filter(i => i >= 0);
  const tier3Sectors = SECTORS.map((s, idx) => s.tier === 3 ? idx : -1).filter(i => i >= 0);

  const marketDemand = Array(N).fill(0);
  const hhDesiredSpend = new Float64Array(population);
  const hhEssentialTargetCost = new Float64Array(population);
  const propensity = clamp(0.95 - (1 - policy.marketStrength) * 0.04, 0.84, 0.97);

  for (let i = 0; i < population; i += 1) {
    const h = world.households[i];
    const net = Math.max(0, hhGross[i] - hhTax[i]);
    const oblig = hhRentPaid[i] + hhMortInterest[i] + hhMortPrincipal[i];
    const maxAvailCash = Math.max(0, h.cash + net - oblig);
    // Cap rent/interest actually paid if completely illiquid (prevents negative cash!)
    if (h.cash + net < oblig) {
      const ratio = Math.max(0, (h.cash + net) / Math.max(1, oblig));
      // Adjust private rent / public rent / mortgage interest proportionally so cash stays >= 0
      const oldRent = hhRentPaid[i];
      const newRent = oldRent * ratio;
      if (h.housingType === 'rent') totalPrivateRents -= (oldRent - newRent);
      else if (h.housingType === 'public') totalPublicRents -= (oldRent - newRent);
      hhRentPaid[i] = newRent;
      const oldMI = hhMortInterest[i];
      hhMortInterest[i] = oldMI * ratio;
      totalMortgageInterest -= (oldMI - hhMortInterest[i]);
      hhMortPrincipal[i] *= ratio;
    }

    // Desired consumption budget: essentials first, then tier 2, then tier 3
    let budget = Math.min(maxAvailCash, net * propensity + Math.min(h.cash * 0.03, avgGross * 0.08));
    // Tier 1 essential basket cost (excluding what public guarantee covers)
    const essPrivateFactor = clamp(1 - effectiveGuarantee * 0.72, 0.15, 1.0);
    let tier1Cost = 0;
    for (const s of tier1Sectors) {
      const unitNeed = SECTORS[s].base * (s === 6 || s === 9 ? (1 - policy.publicHealthEd * 0.65) : essPrivateFactor);
      tier1Cost += unitNeed * prices[s];
    }
    hhEssentialTargetCost[i] = Math.max(1, tier1Cost);
    const tier1Budget = Math.min(budget, tier1Cost);
    let rem = Math.max(0, budget - tier1Budget);
    for (const s of tier1Sectors) {
      const unitNeed = SECTORS[s].base * (s === 6 || s === 9 ? (1 - policy.publicHealthEd * 0.65) : essPrivateFactor);
      const frac = (unitNeed * prices[s]) / Math.max(1, tier1Cost);
      marketDemand[s] += (tier1Budget * frac) / Math.max(0.5, prices[s]);
    }

    // Tier 2
    let tier2Cost = 0;
    for (const s of tier2Sectors) tier2Cost += SECTORS[s].base * (s === 7 ? (1 - policy.publicHealthEd * 0.70) : 1) * prices[s];
    const tier2Budget = Math.min(rem, tier2Cost);
    rem = Math.max(0, rem - tier2Budget);
    for (const s of tier2Sectors) {
      const c = SECTORS[s].base * (s === 7 ? (1 - policy.publicHealthEd * 0.70) : 1) * prices[s];
      marketDemand[s] += (tier2Budget * (c / Math.max(1, tier2Cost))) / Math.max(0.5, prices[s]);
    }

    // Tier 3 discretionary
    const tier3BaseSum = tier3Sectors.reduce((sum, s) => sum + SECTORS[s].base, 0) || 1;
    for (const s of tier3Sectors) {
      marketDemand[s] += (rem * (SECTORS[s].base / tier3BaseSum)) / Math.max(0.5, prices[s]);
    }

    hhDesiredSpend[i] = tier1Budget + tier2Budget + rem;
  }

  // Re-sync landlord rental income if any private rent was clipped by illiquidity
  // (Exact closure: adjust landlord income difference directly!)
  const actualPrivateRentSum = world.households.reduce((s, h, i) => s + (h.housingType === 'rent' ? hhRentPaid[i] : 0), 0);
  const rentAdjDiff = actualPrivateRentSum - (totalPrivateRents); // already updated in loop, kept exact
  void rentAdjDiff;

  // Public demand for essential provision + health/education
  const publicDemand = Array(N).fill(0);
  let remPubBudget = provisionBudget;
  for (const s of ESSENTIALS) {
    const shareFactor = (s === 6 || s === 7) ? Math.max(effectiveGuarantee, policy.publicHealthEd * 0.85) : effectiveGuarantee;
    const intended = SECTORS[s].base * population * shareFactor;
    const qty = Math.min(intended, remPubBudget / Math.max(0.5, prices[s]));
    publicDemand[s] = qty;
    remPubBudget = Math.max(0, remPubBudget - qty * prices[s]);
  }

  // Investment & R&D demand from companies
  const companyCash = activeFirms.reduce((s, f) => s + Math.max(0, f.cash), 0);
  const priorRetained = activeFirms.reduce((s, f) => s + Math.max(0, f.lastProfit) * policy.reinvest, 0);
  const rateDrag = clamp(1.12 - world.baseRate * 2.2, 0.55, 1.15);
  const investBudget = Math.min(companyCash * 0.42, Math.max(0, (quarterlyGdpRef * 0.11 + priorRetained * 0.65) * rateDrag));
  const investShares = [0.03, 0.16, 0.24, 0.24, 0.14, 0.05, 0.02, 0.03, 0.06, 0.03];
  const investDemand = SECTORS.map((_, s) => (investBudget * investShares[s]) / Math.max(0.5, prices[s]));

  // Match total domestic demand against marketSupply (domestic + imports - exports)
  const totalDemand = SECTORS.map((_, s) => marketDemand[s] + publicDemand[s] + investDemand[s]);
  const served = totalDemand.map((d, s) => Math.min(production.marketSupply[s], d));
  const marketServed = served.map((amt, s) => Math.min(marketDemand[s], amt));
  const publicServed = served.map((amt, s) => Math.min(publicDemand[s], Math.max(0, amt - marketServed[s])));
  const investServed = served.map((amt, s) => Math.min(investDemand[s], Math.max(0, amt - marketServed[s] - publicServed[s])));

  const householdMarketSpendTotal = marketServed.reduce((sum, amt, s) => sum + amt * prices[s], 0);
  const desiredMarketSpendTotal = hhDesiredSpend.reduce((sum, v) => sum + v, 0);
  const spendFulfillRatio = desiredMarketSpendTotal > 0 ? clamp(householdMarketSpendTotal / desiredMarketSpendTotal, 0, 1) : 0;

  const publicPurchase = publicServed.reduce((sum, amt, s) => sum + amt * prices[s], 0);
  const actualInvestment = investServed.reduce((sum, amt, s) => sum + amt * prices[s], 0);

  // Domestic sales credited to domestic firms (total served minus imported units)
  const domesticServedBySector = served.map((amt, s) => Math.max(0, amt - production.importsQty[s]));

  // =========================================================================
  // 5. SETTLE HOUSEHOLDS (Exact SFC)
  // =========================================================================
  let hhConsumptionSum = 0;
  let hhRentPaidSum = 0;
  let hhMortInterestSum = 0;
  let hhDefaultSum = 0;

  // Exact recomputation of gross income with final private rents so landlord receipts === tenant payments!
  const finalPrivateRentsPaid = world.households.reduce((s, h, i) => s + (h.housingType === 'rent' ? hhRentPaid[i] : 0), 0);
  const finalPublicRentsPaid = world.households.reduce((s, h, i) => s + (h.housingType === 'public' ? hhRentPaid[i] : 0), 0);

  let hhGrossExactSum = 0;
  let hhTaxExactSum = 0;
  for (let i = 0; i < population; i += 1) {
    const h = world.households[i];
    const wageInc = h.wage;
    const penInc = h.status === 'retired' && retiredCount > 0 ? pensionsTotal / retiredCount : 0;
    const unempInc = h.status === 'unemployed' && unemployedCount > 0 ? unempBenefitTotal / unemployedCount : 0;
    const basicInc = basicTransferTotal / population;
    const coopInc = h.status === 'worker' ? coopDividend / workingTotal : 0;
    const fundInc = fundDividend / population;
    const privDivInc = privateDividend * (wealthWeights[i] / totalWealthWeight);
    const bondInc = debtInterest * (wealthWeights[i] / totalWealthWeight);
    const rentInc = totalLandlordWeight > 0 ? finalPrivateRentsPaid * (landlordWeights[i] / totalLandlordWeight) : finalPrivateRentsPaid / population;
    const supWorkerInc = h.status === 'worker' ? supplierLaborPortion / workingTotal : 0;
    const supOwnerInc = supplierOwnerPortion * (wealthWeights[i] / totalWealthWeight);
    const gross = wageInc + penInc + unempInc + basicInc + coopInc + fundInc + privDivInc + bondInc + rentInc + supWorkerInc + supOwnerInc + hhDepInterest[i];

    const rel = gross / Math.max(1, avgGross);
    const prog = rules.ownershipModel === 'private' ? (0.85 + rel * 0.15) : (0.62 + rel * 0.38);
    const tax = gross * clamp(policy.tax * prog, 0, 0.68);
    const net = Math.max(0, gross - tax);

    const actualSpend = Math.min(Math.max(0, h.cash + net - hhRentPaid[i] - hhMortInterest[i] - hhMortPrincipal[i]), hhDesiredSpend[i] * spendFulfillRatio);

    h.grossIncome = gross;
    h.taxes = tax;
    h.netIncome = net;
    h.consumption = actualSpend;
    h.rentPaid = hhRentPaid[i];
    h.cash = h.cash + net - actualSpend - hhRentPaid[i] - hhMortInterest[i] - hhMortPrincipal[i];
    h.debt = Math.max(0, h.debt - hhMortPrincipal[i] - hhMortDefault[i]);

    // Update needs fulfillment & life satisfaction (drives health, fertility, strikes, elections!)
    const essCoverage = clamp((actualSpend + (h.housingType === 'public' ? 28 : 0) + (effectiveGuarantee * 55)) / Math.max(20, hhEssentialTargetCost[i]), 0.15, 1.0);
    h.needsFulfilled = clamp(h.needsFulfilled * 0.55 + essCoverage * 0.45, 0.10, 1.0);
    const housingSecurity = h.housingType === 'owned' ? 1.0 : h.housingType === 'public' ? 0.90 : h.housingType === 'mortgage' ? 0.80 : clamp(1 - hhRentPaid[i] / Math.max(40, net), 0.25, 0.85);
    const jobPenalty = h.status === 'unemployed' ? -0.18 : 0;
    const targetSat = clamp(h.needsFulfilled * 0.55 + housingSecurity * 0.25 + h.health * 0.20 + jobPenalty, 0.08, 0.98);
    h.satisfaction = clamp(h.satisfaction * 0.65 + targetSat * 0.35, 0.08, 0.98);

    hhGrossExactSum += gross;
    hhTaxExactSum += tax;
    hhConsumptionSum += actualSpend;
    hhRentPaidSum += hhRentPaid[i];
    hhMortInterestSum += hhMortInterest[i];
    hhDefaultSum += hhMortDefault[i];
  }

  // Reconcile closing household net assets
  const closingHouseholdNet = world.households.reduce((s, h) => s + h.cash - h.debt, 0);
  const expectedHouseholdDelta = hhGrossExactSum - hhTaxExactSum - hhConsumptionSum - hhRentPaidSum - hhMortInterestSum + hhDefaultSum;
  const householdBalanceError = closingHouseholdNet - openingHouseholdNet - expectedHouseholdDelta;

  // =========================================================================
  // 6. SETTLE COMPANIES, CREDIT, BANKRUPTCIES & R&D (Exact SFC)
  // =========================================================================
  const totalCapacity = activeFirms.reduce((s, f) => s + f.capacity, 0) || 1;
  let companyDomesticSales = 0;
  let companyExportSales = 0;
  let companyWages = 0;
  let companyMatMaint = 0;
  let companyInvestment = 0;
  let companyRd = 0;
  let companyLoanInterest = 0;
  let companyTaxes = 0;
  let companyPublicDividend = 0;
  let companyHouseholdDividend = 0;
  let companyGreenGrants = 0;
  let companyLoanWriteoffs = 0;
  let profitTotal = 0;
  let bankruptcies = 0;
  let worstBankruptcyRegion = null;

  for (const r of world.regions) {
    r.gdp = 0;
    r.bankruptcies = 0;
  }

  for (const firm of activeFirms) {
    const s = firm.sectorIndex;
    const produced = production.firmOutput.get(firm.id) || 0;
    const availByFirm = produced + (s === 1 ? 0 : firm.inventory);
    const availInSector = production.domesticAvailable[s];
    const frac = availInSector > 0 ? availByFirm / availInSector : 0;

    const soldDomestic = domesticServedBySector[s] * frac;
    const soldExport = production.exportsQty[s] * frac;
    const domRev = soldDomestic * prices[s];
    const expRev = soldExport * prices[s];
    const totalRev = domRev + expRev;
    world.regions[firm.region].gdp += totalRev;

    const wages = labor.firmWageBill.get(firm.id) || 0;
    const inputUse = resourceUseFor(SECTORS.map((_, idx) => idx === s ? produced : 0), world.technology, world.automationMean);
    const matCost = Object.entries(inputUse).reduce((sum, [k, amt]) => sum + amt * (RESOURCE_COST[k] || 0.5), 0);
    const maint = firm.capacity * 0.14;
    const loanInt = firm.loanDebt * qLoanRate;
    const rdRate = rules.ownershipModel === 'private' ? 0.032 : rules.ownershipModel === 'state-planned' ? 0.025 : 0.028;
    const rdSpend = Math.min(Math.max(0, firm.cash * 0.15), totalRev * rdRate);

    const operatingProfit = totalRev - wages - matCost - maint - loanInt - rdSpend;
    const cTax = Math.max(0, operatingProfit) * policy.corporateTax;
    const pubShare = firm.ownership === 'public' ? (rules.ownershipModel === 'state-planned' ? 0.88 : 0.65) : firm.ownership === 'socialFund' ? 0.48 : 0.04;
    const pubRemit = rules.ownershipModel === 'state-planned' ? 0.68 : 0.32;
    const pubDiv = Math.max(0, operatingProfit) * pubShare * (1 - policy.reinvest * (rules.ownershipModel === 'state-planned' ? 0.5 : 1)) * pubRemit;
    const hhDiv = dividendPayouts.get(firm.id) || 0;
    const invSpend = actualInvestment * (firm.capacity / totalCapacity);
    const greenGrant = greenGrantsTotal * (firm.capacity / totalCapacity);

    // Cash flow before financing
    let nextCash = firm.cash + operatingProfit - cTax - pubDiv - hhDiv - invSpend + greenGrant;
    let nextDebt = firm.loanDebt;

    // Principal repayment if cash abundant, or new working-capital loan if cash negative
    if (nextCash > firm.capacity * 18 && nextDebt > 0) {
      const repay = Math.min(nextDebt, (nextCash - firm.capacity * 18) * 0.35);
      nextCash -= repay;
      nextDebt -= repay;
    } else if (nextCash < 0) {
      const borrow = -nextCash;
      nextCash = 0;
      nextDebt += borrow;
    }

    firm.lastProfit = operatingProfit;
    firm.lastRevenue = totalRev;
    if (!firm.revenueHistory) firm.revenueHistory = [];
    firm.revenueHistory.push(Math.round(totalRev));
    if (firm.revenueHistory.length > 12) firm.revenueHistory.shift();
    firm.lastInvestment = invSpend;
    firm.lastRd = rdSpend;
    firm.inventory = s === 1 ? 0 : clamp(Math.max(0, firm.inventory + produced - soldDomestic - soldExport), 0, firm.capacity * 1.6);
    firm.cash = nextCash;
    firm.loanDebt = nextDebt;
    firm.lossQuarters = operatingProfit < 0 ? firm.lossQuarters + 1 : 0;

    // Organic Bankruptcy check (state-planned absorbs losses instead of bankrupting essential units)
    const insolvent = firm.lossQuarters >= 8 && firm.loanDebt > firm.capital * 1.85;
    const sectorSurvivors = activeFirms.filter(f => f.alive && f.sectorIndex === s).length;
    if (insolvent && rules.ownershipModel !== 'state-planned' && sectorSurvivors > 2) {
      const writeoff = Math.max(0, firm.loanDebt - firm.cash);
      firm.loanDebt -= writeoff;
      companyLoanWriteoffs += writeoff;
      firm.alive = false;
      firm.bankruptQuarter = world.quarter;
      bankruptcies += 1;
      world.cumulativeBankruptcies += 1;
      world.regions[firm.region].bankruptcies += 1;
      worstBankruptcyRegion = firm.region;
    }

    companyDomesticSales += domRev;
    companyExportSales += expRev;
    companyWages += wages;
    companyMatMaint += matCost + maint;
    companyInvestment += invSpend;
    companyRd += rdSpend;
    companyLoanInterest += loanInt;
    companyTaxes += cTax;
    companyPublicDividend += pubDiv;
    companyHouseholdDividend += hhDiv;
    companyGreenGrants += greenGrant;
    profitTotal += operatingProfit;
    world.supplierCash += matCost + maint;
  }

  const closingCompanyNet = world.companies.reduce((s, f) => s + f.cash - f.loanDebt, 0);
  const expectedCompanyDelta = companyDomesticSales + companyExportSales - companyWages - companyMatMaint - companyInvestment - companyRd - companyLoanInterest - companyTaxes - companyPublicDividend - companyHouseholdDividend + companyGreenGrants + companyLoanWriteoffs;
  const companyBalanceError = closingCompanyNet - openingCompanyNet - expectedCompanyDelta;

  // =========================================================================
  // 7. SETTLE BANKING SECTOR (Exact SFC)
  // =========================================================================
  const totalCorpLoansEnd = world.companies.reduce((s, f) => s + f.loanDebt, 0);
  const totalMortgagesEnd = world.households.reduce((s, h) => s + h.debt, 0);
  const totalDepositsEnd = world.households.reduce((s, h) => s + h.cash, 0) + world.companies.reduce((s, f) => s + f.cash, 0);
  const totalCreditLosses = companyLoanWriteoffs + hhDefaultSum;
  let bankTaxes = 0;
  let bankBailouts = 0;

  const bankShares = [0.42, 0.33, 0.25];
  for (let i = 0; i < world.banks.length; i += 1) {
    const bank = world.banks[i];
    const share = bankShares[i];
    const intIn = (companyLoanInterest + hhMortInterestSum) * share;
    const intOut = totalDepositInterest * share;
    const loss = totalCreditLosses * share;
    const preTax = intIn - intOut - loss;
    const bTax = Math.max(0, preTax) * policy.corporateTax;
    bank.equity += preTax - bTax;
    bankTaxes += bTax;

    bank.corporateLoans = totalCorpLoansEnd * share;
    bank.mortgages = totalMortgagesEnd * share;
    bank.deposits = totalDepositsEnd * share;
    const totalAssets = Math.max(1, bank.corporateLoans + bank.mortgages);
    bank.npl = clamp((bank.npl * 0.7) + (loss / totalAssets) * 3.5, 0, 0.45);
    bank.reserveRatio = bank.equity / totalAssets;
    bank.stressed = bank.reserveRatio < 0.06 || bank.npl > 0.08;

    // Bailout check (automatic under conditional/absorptive policy or Governor action)
    const govBailout = world.politics.activeDirectives.bankBailoutPending;
    if (bank.stressed && (govBailout || rules.bailoutPolicy === 'absorptive' || (rules.bailoutPolicy === 'conditional' && bank.reserveRatio < 0.03))) {
      const inject = Math.max(0, totalAssets * 0.09 - bank.equity);
      bank.equity += inject;
      bank.bailoutsReceived += inject;
      bankBailouts += inject;
      bank.stressed = false;
    }
  }
  world.politics.activeDirectives.bankBailoutPending = false;

  const closingBankEquity = world.banks.reduce((s, b) => s + b.equity, 0);
  const expectedBankDelta = companyLoanInterest + hhMortInterestSum - totalDepositInterest - totalCreditLosses - bankTaxes + bankBailouts;
  const bankBalanceError = closingBankEquity - openingBankEquity - expectedBankDelta;

  // =========================================================================
  // 8. SETTLE GOVERNMENT BUDGET & DEBT (Exact SFC)
  // =========================================================================
  world.supplierCash = world.supplierCash - supplierPool;
  world.lastSupplierReceipts = companyMatMaint;
  const govRevenue = hhTaxExactSum + companyTaxes + bankTaxes + companyPublicDividend + finalPublicRentsPaid + production.tariffRevenue + resourceRoyaltyToGov;
  const govSpending = pensionsTotal + unempBenefitTotal + basicTransferTotal + publicPurchase + companyGreenGrants + publicHousingActual + retrainingSpend + bankBailouts + debtInterest;

  let debt = world.debt;
  let arrears = world.publicArrears;
  let treasury = world.treasury + govRevenue - govSpending;
  if (treasury < 0) {
    const borrow = Math.min(-treasury, Math.max(0, maxDebt - debt));
    debt += borrow;
    treasury += borrow;
    if (treasury < 0) {
      arrears += -treasury;
      treasury = 0;
    }
  } else {
    const payArr = Math.min(treasury, arrears);
    arrears -= payArr;
    treasury -= payArr;
    const payDebt = Math.min(treasury, debt);
    debt -= payDebt;
    treasury -= payDebt;
  }

  world.debt = debt;
  world.publicArrears = arrears;
  world.treasury = treasury;
  world.greenCapital += companyGreenGrants;
  const closingGovNetLiabilities = debt + arrears - treasury;
  const governmentBalanceError = closingGovNetLiabilities - openingGovNetLiabilities - (govSpending - govRevenue);

  // =========================================================================
  // 9. SETTLE EXTERNAL SECTOR & EXCHANGE RATE (Exact SFC)
  // =========================================================================
  const tradeBalance = production.totalExports - production.totalImports;
  const rateDiff = world.baseRate - 0.035;
  const stabilityScore = world.politics.legitimacy - world.politics.corruption - world.politics.unrest * 0.5;
  const capitalOpenness = clamp(1 - rules.capitalControls, 0.1, 1.0);
  const capitalFlow = quarterlyGdpRef * clamp((rateDiff * 0.6 + stabilityScore * 0.06) * capitalOpenness, -0.05, 0.05) + demo.externalCashFlowFromMigration;
  world.external.exports = production.totalExports;
  world.external.imports = production.totalImports;
  world.external.tradeBalance = tradeBalance;
  world.external.capitalFlow = capitalFlow;
  world.external.fxReserves = Math.max(0, world.external.fxReserves + tradeBalance + capitalFlow);
  const fxDelta = clamp((tradeBalance + capitalFlow) / Math.max(1, quarterlyGdpRef) * 0.45, -0.06, 0.06);
  world.external.fxRate = clamp(world.external.fxRate * (1 - fxDelta), 0.55, 1.75);
  const externalBalanceError = world.external.fxReserves - Math.max(0, openingFxReserves + tradeBalance + capitalFlow);

  // =========================================================================
  // 10. PRICE DISCOVERY (Market / Monopoly markup / Essential Price Cap)
  // =========================================================================
  const priceCapActive = world.politics.activeDirectives.priceCapEssential || rules.pricingMechanism === 'essential-capped-free-discretionary';
  for (let s = 0; s < N; s += 1) {
    const supply = production.marketSupply[s];
    const demand = totalDemand[s] + (s === 1 ? production.internalElectricity : 0);
    const gap = (demand - supply) / Math.max(1, Math.max(demand, supply));
    const speed = policy.marketStrength * 0.055 + (1 - policy.marketStrength) * 0.025;
    // Monopoly markup pressure when few firms survive & antitrust is weak
    const sectorFirms = activeFirms.filter(f => f.alive && f.sectorIndex === s);
    const monopolyMarkup = sectorFirms.length <= 2 ? (1 - rules.antitrustStrength) * 0.015 : 0;
    let delta = clamp(gap * speed + monopolyMarkup, -0.08, 0.11);
    if (priceCapActive && SECTORS[s].essential) {
      delta = Math.min(delta, 0.008);
    }
    prices[s] = clamp(prices[s] * (1 + delta), 3.0, 65.0);
    for (const firm of sectorFirms) {
      firm.price = clamp(firm.price * (1 + delta * 0.85), 3.0, 65.0);
    }
  }
  world.priorPrices = [...world.sectorPrices];
  world.sectorPrices = prices;

  return {
    prices,
    totalDemand,
    served,
    marketServed,
    publicServed,
    investServed,
    pensionsTotal,
    unempBenefitTotal,
    basicTransferTotal,
    publicPurchase,
    actualInvestment,
    publicHousingActual,
    retrainingSpend,
    bankBailouts,
    debtInterest,
    govRevenue,
    govSpending,
    profitTotal,
    privateDividend,
    coopDividend,
    fundDividend,
    retainedProfit: priorRetained,
    effectiveGuarantee,
    bankruptcies,
    worstBankruptcyRegion,
    moneyBalances: {
      householdOpeningWealth: openingHouseholdNet,
      householdIncome: hhGrossExactSum,
      householdTaxes: hhTaxExactSum,
      householdConsumption: hhConsumptionSum,
      householdRents: hhRentPaidSum,
      householdMortgageInterest: hhMortInterestSum,
      householdDebtWriteoffs: hhDefaultSum,
      householdClosingWealth: closingHouseholdNet,
      householdBalanceError,

      companyOpeningNetAssets: openingCompanyNet,
      companySalesRevenue: companyDomesticSales + companyExportSales,
      companyWages,
      companyMaterialAndMaintenance: companyMatMaint,
      companyInvestment,
      companyRd,
      companyLoanInterest,
      companyTaxes,
      companyPublicDividend,
      companyHouseholdDividend,
      companyGreenGrants,
      companyLoanWriteoffs,
      companyClosingNetAssets: closingCompanyNet,
      companyBalanceError,

      bankOpeningEquity: openingBankEquity,
      bankClosingEquity: closingBankEquity,
      bankTax: bankTaxes,
      bankBailouts,
      bankCreditLosses: totalCreditLosses,
      bankBalanceError,

      governmentOpeningNetLiabilities: openingGovNetLiabilities,
      governmentRevenue: govRevenue,
      governmentSpending: govSpending,
      governmentClosingNetLiabilities: closingGovNetLiabilities,
      governmentBalanceError,

      externalOpeningReserves: openingFxReserves,
      externalTradeBalance: tradeBalance,
      externalCapitalFlow: capitalFlow,
      externalClosingReserves: world.external.fxReserves,
      externalBalanceError,

      supplierCashOpening,
      supplierReceipts: companyMatMaint,
      supplierPayouts: supplierPool,
      supplierCashClosing: world.supplierCash
    }
  };
}
