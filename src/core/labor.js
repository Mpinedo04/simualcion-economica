import { clamp } from './random.js';
import { SECTORS } from '../systems/catalog.js';
import { REGIONS } from '../systems/archetypes.js';

export const HOURS_PER_QUARTER = 400; // 1600 h/year

function pushBio(h, quarter, text) {
  if (!h.biography) h.biography = [];
  if (h.biography[0] && h.biography[0].text === text) return;
  h.biography.unshift({ q: quarter, text });
  if (h.biography.length > 8) h.biography.length = 8;
}

export function stepLaborMarket(world, system, policy, event, rng) {
  const rules = system.rules;
  const activeFirms = world.companies.filter(f => f.alive);
  const firmById = new Map(activeFirms.map(f => [f.id, f]));

  // 1. Clean up stale employment links (dead/bankrupt firms) & count current workers per firm
  for (const firm of activeFirms) firm.workers = 0;
  const unemployedByRegion = Array.from({ length: REGIONS.length }, () => []);
  const workersByFirm = new Map(activeFirms.map(f => [f.id, []]));

  let activeLaborForce = 0;
  for (const h of world.households) {
    if (h.status === 'student' || h.status === 'retired') {
      h.employerId = null;
      h.sectorIndex = -1;
      h.wage = 0;
      h.striking = false;
      continue;
    }
    activeLaborForce += 1;
    if (h.employerId && firmById.has(h.employerId)) {
      const firm = firmById.get(h.employerId);
      // Ensure worker is still in same region
      if (firm.region === h.region) {
        h.status = 'worker';
        h.sectorIndex = firm.sectorIndex;
        h.unemployedQuarters = 0;
        firm.workers += 1;
        workersByFirm.get(firm.id).push(h);
        continue;
      }
    }
    h.employerId = null;
    h.sectorIndex = -1;
    h.wage = 0;
    h.status = 'unemployed';
    h.unemployedQuarters += 1;
    unemployedByRegion[h.region].push(h);
  }

  // 2. Retraining for displaced unemployed workers
  const retrainRate = clamp(
    rules.retrainingSupport * 0.045 + (world.politics.activeDirectives.rdBoost || 0) * 0.03 + policy.publicHealthEd * 0.015,
    0.005, 0.12
  );
  for (let r = 0; r < REGIONS.length; r += 1) {
    for (const h of unemployedByRegion[r]) {
      if (h.unemployedQuarters >= 2 && rng.next() < retrainRate) {
        h.education = clamp(h.education + 0.04, 0.2, 1.0);
        h.skill = clamp(h.skill + 0.05, 0.5, 1.8);
      }
    }
  }

  // 3. Each firm sets target workers and wage offers based on capacity, automation, and regional tightness
  const regionActiveCounts = Array(REGIONS.length).fill(0);
  for (const h of world.households) {
    if (h.status === 'worker' || h.status === 'unemployed') regionActiveCounts[h.region] += 1;
  }

  const regionalTightness = world.regions.map((_, r) => {
    const uRate = unemployedByRegion[r].length / Math.max(1, regionActiveCounts[r]);
    return clamp(1 - uRate * 4.5, -0.4, 1.0);
  });

  const inflationDrift = clamp((world.priceLevel - 1) * 0.12, -0.02, 0.035);
  const minWageFloor = rules.laborRegime === 'flexible' ? 88 : rules.laborRegime === 'guaranteed-assigned' ? 112 : 108;

  for (const firm of activeFirms) {
    const sector = SECTORS[firm.sectorIndex];
    const desiredOutput = firm.capacity * clamp(0.88 + (firm.lastProfit > 0 ? 0.10 : -0.04), 0.55, 1.08);
    const laborPerUnit = sector.labor * (1 - firm.automation * 0.80);
    const neededHours = desiredOutput * laborPerUnit;
    firm.targetWorkers = Math.max(1, Math.round(neededHours / HOURS_PER_QUARTER));

    // Wage bidding responds to productivity (revenue/worker), tightness, profitability, and inflation
    const revPerWorker = firm.workers > 0 && firm.lastRevenue > 0 ? firm.lastRevenue / firm.workers : firm.wageOffer * 1.9;
    const affordableWage = revPerWorker * (firm.ownership === 'coop' ? 0.60 : rules.laborRegime === 'flexible' ? 0.48 : 0.54);
    const anchorPull = clamp((affordableWage / Math.max(40, firm.wageOffer) - 1) * 0.14, -0.035, 0.035);
    const profitSignal = firm.lastRevenue > 0 ? clamp(firm.lastProfit / Math.max(1, firm.lastRevenue), -0.20, 0.20) : 0;
    const tightnessSignal = regionalTightness[firm.region] * 0.015;
    const unionPush = rules.unionFreedom * world.politics.unrest * 0.010;
    const wageGrowth = clamp(anchorPull + tightnessSignal + profitSignal * 0.06 + inflationDrift * 0.18 + unionPush, -0.04, 0.045);
    if (rules.laborRegime === 'guaranteed-assigned') {
      firm.wageOffer = clamp(firm.wageOffer * (1 + clamp(wageGrowth * 0.50, -0.02, 0.022)), minWageFloor, 800);
    } else {
      firm.wageOffer = clamp(firm.wageOffer * (1 + wageGrowth), minWageFloor * Math.max(0.7, world.priceLevel * 0.75), 1100);
    }

    // Firing when overstaffed or incurring sustained losses
    const currentList = workersByFirm.get(firm.id);
    const layoffFlexibility = rules.laborRegime === 'flexible' ? 0.52
      : rules.laborRegime === 'guaranteed-assigned' ? 0.08
      : rules.laborRegime === 'self-managed' ? 0.18 : 0.32;
    if (currentList.length > firm.targetWorkers + 1 && (firm.lossQuarters >= 2 || currentList.length > firm.targetWorkers * 1.28)) {
      const excess = currentList.length - firm.targetWorkers;
      const toFire = Math.max(1, Math.floor(excess * layoffFlexibility));
      // Sort lowest skill first to lay off
      currentList.sort((a, b) => a.skill - b.skill);
      for (let i = 0; i < Math.min(toFire, currentList.length - 1); i += 1) {
        const w = currentList.shift();
        w.employerId = null;
        w.sectorIndex = -1;
        w.wage = 0;
        w.status = 'unemployed';
        firm.workers -= 1;
        pushBio(w, world.quarter, `Perdió empleo en ${firm.name} por reajuste de plantilla.`);
        unemployedByRegion[w.region].push(w);
      }
    }
  }

  // 4. Hiring matching: sort firms in each region by wageOffer descending, match highest-skill applicants
  for (let r = 0; r < REGIONS.length; r += 1) {
    const seekers = unemployedByRegion[r];
    if (!seekers.length) continue;
    seekers.sort((a, b) => b.skill - a.skill);
    const hiringFirms = activeFirms
      .filter(f => f.region === r && f.workers < f.targetWorkers)
      .sort((a, b) => b.wageOffer - a.wageOffer);

    for (const firm of hiringFirms) {
      let vacancies = firm.targetWorkers - firm.workers;
      // Can't aggressively hire if deeply cash-strapped unless state-planned
      if (rules.ownershipModel !== 'state-planned' && firm.cash < firm.wageOffer * 0.5 && firm.lossQuarters >= 2) {
        vacancies = Math.min(vacancies, 1);
      }
      while (vacancies > 0 && seekers.length > 0) {
        const candidate = seekers.shift();
        candidate.employerId = firm.id;
        candidate.sectorIndex = firm.sectorIndex;
        candidate.status = 'worker';
        candidate.unemployedQuarters = 0;
        firm.workers += 1;
        pushBio(candidate, world.quarter, `Contratado/a en ${firm.name} (${SECTORS[firm.sectorIndex].short}).`);
        workersByFirm.get(firm.id).push(candidate);
        vacancies -= 1;
      }
    }

    // In central AI planning (guaranteed-assigned), remaining seekers are absorbed into regional public/essential units
    if (rules.laborRegime === 'guaranteed-assigned' && seekers.length > 0) {
      const regionFirms = activeFirms.filter(f => f.region === r);
      if (regionFirms.length > 0) {
        let idx = 0;
        while (seekers.length > 0) {
          const candidate = seekers.shift();
          const targetFirm = regionFirms[idx % regionFirms.length];
          candidate.employerId = targetFirm.id;
          candidate.sectorIndex = targetFirm.sectorIndex;
          candidate.status = 'worker';
          candidate.unemployedQuarters = 0;
          targetFirm.workers += 1;
          workersByFirm.get(targetFirm.id).push(candidate);
          idx += 1;
        }
      }
    }
  }

  // 5. Compute effective work hours, strikes, and wage bill per firm
  const firmEffectiveHours = new Map();
  const firmWageBill = new Map();
  const pandemicFactor = event.pandemic || 1;
  let totalEmployed = 0;
  let totalHours = 0;
  let totalWageBill = 0;

  const regionWageSum = Array(REGIONS.length).fill(0);
  const regionWorkerCount = Array(REGIONS.length).fill(0);

  for (const firm of activeFirms) {
    const list = workersByFirm.get(firm.id) || [];
    const regionUnrest = world.regions[firm.region].unrest;
    // Probability a firm experiences a strike this quarter
    const strikeRisk = clamp(world.politics.strikeRate * (0.7 + regionUnrest) * (firm.ownership === 'coop' ? 0.35 : 1.0), 0, 0.55);
    firm.striking = strikeRisk > 0.06 && rng.next() < strikeRisk;
    const strikeEfficiency = firm.striking ? 0.62 : 1.0;

    // Under guaranteed-assigned or cooperative work-sharing, hours per worker adapt smoothly if overstaffed
    const hoursScale = (rules.laborRegime === 'guaranteed-assigned' || rules.laborRegime === 'self-managed')
      ? clamp(firm.targetWorkers / Math.max(1, list.length), 0.55, 1.0)
      : 1.0;

    let hoursSum = 0;
    let bill = 0;
    for (const w of list) {
      w.striking = firm.striking;
      const workerHours = HOURS_PER_QUARTER * hoursScale * strikeEfficiency * pandemicFactor * clamp(0.70 + w.health * 0.32, 0.55, 1.02);
      const effectiveSkillHours = workerHours * (0.65 + w.skill * 0.38);
      const pay = firm.wageOffer * (0.62 + w.skill * 0.42) * hoursScale * (firm.striking ? 0.72 : 1.0) * pandemicFactor;
      w.wage = pay;
      hoursSum += effectiveSkillHours;
      bill += pay;
      totalEmployed += 1;
      regionWageSum[firm.region] += pay;
      regionWorkerCount[firm.region] += 1;
    }

    firmEffectiveHours.set(firm.id, hoursSum);
    firmWageBill.set(firm.id, bill);
    totalHours += hoursSum;
    totalWageBill += bill;
  }

  // Update regional labor stats
  for (let r = 0; r < REGIONS.length; r += 1) {
    const region = world.regions[r];
    region.avgWage = regionWorkerCount[r] > 0
      ? regionWageSum[r] / regionWorkerCount[r]
      : region.avgWage * 0.98;
    const activeR = Math.max(1, regionActiveCounts[r]);
    region.unemployment = clamp((activeR - regionWorkerCount[r]) / activeR, 0, 1);
  }

  world.wageIndex = clamp(
    (totalEmployed > 0 ? totalWageBill / totalEmployed : 142) / 142,
    0.45, 8.0
  );

  return {
    activeLaborForce,
    employed: totalEmployed,
    unemployed: Math.max(0, activeLaborForce - totalEmployed),
    unemploymentRate: activeLaborForce > 0 ? Math.max(0, activeLaborForce - totalEmployed) / activeLaborForce : 0,
    totalHours,
    totalWageBill,
    firmEffectiveHours,
    firmWageBill,
    workersByFirm
  };
}
