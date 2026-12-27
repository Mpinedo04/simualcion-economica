import { clamp } from './random.js';
import { REGIONS } from '../systems/archetypes.js';

function addBio(h, quarter, text) {
  if (!h.biography) h.biography = [];
  h.biography.unshift({ q: quarter, text });
  if (h.biography.length > 8) h.biography.length = 8;
}

export function stepDemography(world, system, policy, rng) {
  const rules = system.rules;
  let births = 0;
  let deaths = 0;
  let retirements = 0;
  let graduates = 0;
  let internalMigrations = 0;
  let externalNetMigration = 0;

  // Reset regional migration matrix
  for (const region of world.regions) {
    region.migrationOut.fill(0);
  }

  const healthAccess = clamp(policy.publicHealthEd * 0.65 + (world.lastEssentialAccess || 80) / 100 * 0.35, 0.25, 1.0);
  const educationInvest = clamp(policy.publicHealthEd * 0.70 + (world.politics.activeDirectives.rdBoost || 0) * 0.20 + 0.20, 0.2, 1.0);

  // Average satisfaction & rent-to-wage across regions to drive migration
  const regionAttractiveness = world.regions.map(r => {
    const rentBurden = r.rentPrice / Math.max(40, r.avgWage);
    return (r.avgWage / 180) * 0.45 + (1 - r.unemployment) * 0.35 - rentBurden * 0.45 - r.unrest * 0.25;
  });

  // Track deceased wealth to inherit within region (keeps household stock-flow closed!)
  let inheritedCashPool = 0;
  let writtenOffDeadDebt = 0;

  for (const h of world.households) {
    if (!h.alive) continue;
    h.ageQuarters += 1;
    h.age = Math.floor(h.ageQuarters / 4);

    // Health evolution depends on age, health access, and needs fulfillment
    const ageWear = h.age > 55 ? (h.age - 55) * 0.00055 : 0.0001;
    const careGain = (healthAccess * 0.014 + h.needsFulfilled * 0.012 - ageWear) * 0.4;
    h.health = clamp(h.health + careGain, 0.08, 1.0);

    // Life stage transitions
    if (h.status === 'student' && h.age >= 18) {
      h.status = 'unemployed';
      // Education improves with public education + family cash
      const familyBoost = Math.min(0.22, h.cash / 3000);
      h.education = clamp(0.32 + educationInvest * 0.42 + familyBoost + (rng.next() - 0.5) * 0.16, 0.18, 1.0);
      h.skill = clamp(0.55 + h.education * 0.68 + (rng.next() - 0.5) * 0.18, 0.45, 1.75);
      addBio(h, world.quarter, `Completó estudios y entró al mercado laboral en ${REGIONS[h.region].short}.`);
      graduates += 1;
    } else if ((h.status === 'worker' || h.status === 'unemployed') && h.age >= 65) {
      if (h.employerId) {
        const firm = world.companies.find(c => c.id === h.employerId);
        if (firm) firm.workers = Math.max(0, firm.workers - 1);
      }
      h.employerId = null;
      h.sectorIndex = -1;
      h.wage = 0;
      h.status = 'retired';
      addBio(h, world.quarter, `Se jubiló a los ${h.age} años en ${REGIONS[h.region].short}.`);
      retirements += 1;
    }

    // Mortality (quarterly hazard rises with age and poor health)
    let deathProb = 0.00025;
    if (h.age >= 60) deathProb = 0.002 + Math.pow((h.age - 60) / 30, 2.4) * 0.045;
    if (h.age >= 85) deathProb = 0.09;
    deathProb *= (1.45 - h.health * 0.85);
    if (rng.next() < deathProb) {
      if (h.employerId) {
        const firm = world.companies.find(c => c.id === h.employerId);
        if (firm) firm.workers = Math.max(0, firm.workers - 1);
      }
      h.alive = false;
      inheritedCashPool += h.cash;
      writtenOffDeadDebt += h.debt;
      h.cash = 0;
      h.debt = 0;
      deaths += 1;
      continue;
    }

    // Fertility for prime-age adults (22-40)
    if (h.age >= 22 && h.age <= 40 && world.households.length < world.initialPopulation * 1.45) {
      const region = world.regions[h.region];
      const housingPenalty = clamp(1.15 - (region.rentPrice / Math.max(50, region.avgWage)) * 0.55, 0.45, 1.15);
      const wellbeingFactor = clamp(0.55 + h.needsFulfilled * 0.55, 0.4, 1.2);
      // Convert total fertility rate over ~76 quarters (19 years) for half the cohort
      const qBirthProb = (world.profile.fertilityRate / 2) / 76 * housingPenalty * wellbeingFactor;
      if (rng.next() < qBirthProb) {
        births += 1;
      }
    }

    // Internal regional migration for working-age adults seeking jobs or cheaper housing
    if ((h.status === 'unemployed' || (h.status === 'worker' && h.satisfaction < 0.46)) && h.age >= 20 && h.age <= 52) {
      const moveProb = h.status === 'unemployed' ? 0.045 : 0.012;
      if (rng.next() < moveProb) {
        const currentScore = regionAttractiveness[h.region];
        let bestRegion = h.region;
        let bestScore = currentScore + 0.08;
        for (let r = 0; r < REGIONS.length; r += 1) {
          if (r === h.region) continue;
          const score = regionAttractiveness[r] + (rng.next() - 0.5) * 0.10;
          if (score > bestScore) {
            bestScore = score;
            bestRegion = r;
          }
        }
        if (bestRegion !== h.region) {
          const from = h.region;
          if (h.employerId) {
            const firm = world.companies.find(c => c.id === h.employerId);
            if (firm) firm.workers = Math.max(0, firm.workers - 1);
            h.employerId = null;
            h.sectorIndex = -1;
            h.wage = 0;
            h.status = 'unemployed';
          }
          h.region = bestRegion;
          if (h.housingType === 'public' && rules.publicHousingTarget < 0.4) h.housingType = 'rent';
          world.regions[from].migrationOut[bestRegion] += 1;
          addBio(h, world.quarter, `Se mudó de ${REGIONS[from].short} a ${REGIONS[bestRegion].short} buscando mejores oportunidades.`);
          internalMigrations += 1;
        }
      }
    }
  }

  // Compact deceased agents out and keep inheritance strictly closed!
  if (deaths > 0) {
    world.households = world.households.filter(h => h.alive);
    if (world.households.length > 0 && inheritedCashPool > 0) {
      const perCapita = inheritedCashPool / world.households.length;
      for (const h of world.households) h.cash += perCapita;
    }
    // Dead mortgage debt written off against banks proportionally (recorded in balance!)
    if (writtenOffDeadDebt > 0) {
      const totalMort = world.banks.reduce((s, b) => s + b.mortgages, 0) || 1;
      for (const b of world.banks) {
        const share = b.mortgages / totalMort;
        const cut = Math.min(b.mortgages, writtenOffDeadDebt * share);
        b.mortgages -= cut;
        b.equity -= cut;
      }
    }
  }

  // Add newborns
  for (let i = 0; i < births; i += 1) {
    const region = Math.floor(rng.next() * REGIONS.length);
    world.households.push({
      id: world.nextHouseholdId++,
      region,
      age: 0,
      ageQuarters: 0,
      education: 0.20,
      skill: 0.55,
      health: clamp(0.88 + healthAccess * 0.10, 0.65, 1.0),
      status: 'student',
      employerId: null,
      sectorIndex: -1,
      wage: 0,
      grossIncome: 0,
      netIncome: 0,
      taxes: 0,
      consumption: 0,
      rentPaid: 0,
      cash: 0,
      debt: 0,
      housingType: 'rent',
      homeValue: 0,
      needsFulfilled: 0.85,
      satisfaction: 0.72,
      unemployedQuarters: 0,
      striking: false,
      alive: true,
      homeAngle: rng.next() * Math.PI * 2,
      homeRadius: 0.35 + rng.next() * 0.60,
      biography: [{ q: world.quarter, text: `Nació en ${REGIONS[region].short}.` }]
    });
  }

  // External talent flight or immigration (bounded, cash-neutral with external sector)
  const avgSatisfaction = world.households.reduce((s, h) => s + h.satisfaction, 0) / Math.max(1, world.households.length);
  const openness = clamp(1 - rules.capitalControls * 0.75, 0.15, 1.0);
  const attractGap = (avgSatisfaction - 0.54) + (world.politics.legitimacy - 0.52) * 0.45 - world.politics.unrest * 0.40;
  let externalCashFlowFromMigration = 0;

  if (attractGap < -0.14 && world.households.length > world.initialPopulation * 0.65) {
    // Brain drain: high-skill young workers leave
    const leaversTarget = Math.min(6, Math.round(Math.abs(attractGap) * 14 * openness));
    const candidates = world.households.filter(h => h.age >= 22 && h.age <= 42 && h.skill > 1.05 && h.debt < 10);
    for (let i = 0; i < Math.min(leaversTarget, candidates.length); i += 1) {
      const h = candidates[i];
      if (h.employerId) {
        const firm = world.companies.find(c => c.id === h.employerId);
        if (firm) firm.workers = Math.max(0, firm.workers - 1);
      }
      externalCashFlowFromMigration -= h.cash;
      h.alive = false;
      externalNetMigration -= 1;
    }
    if (externalNetMigration < 0) world.households = world.households.filter(h => h.alive);
  } else if (attractGap > 0.12 && world.households.length < world.initialPopulation * 1.45) {
    // Skilled immigration
    const arrivals = Math.min(5, Math.round(attractGap * 11 * openness));
    for (let i = 0; i < arrivals; i += 1) {
      const entryCash = 120;
      externalCashFlowFromMigration += entryCash;
      world.households.push({
        id: world.nextHouseholdId++,
        region: rng.next() < 0.5 ? 0 : 4,
        age: 24 + Math.floor(rng.next() * 14),
        ageQuarters: (24 + Math.floor(rng.next() * 14)) * 4,
        education: clamp(0.62 + rng.next() * 0.30, 0.4, 0.98),
        skill: clamp(0.95 + rng.next() * 0.42, 0.75, 1.55),
        health: 0.90,
        status: 'unemployed',
        employerId: null,
        sectorIndex: -1,
        wage: 0,
        grossIncome: 0,
        netIncome: 0,
        taxes: 0,
        consumption: 0,
        rentPaid: 0,
        cash: entryCash,
        debt: 0,
        housingType: 'rent',
        homeValue: 0,
        needsFulfilled: 0.80,
        satisfaction: 0.68,
        unemployedQuarters: 0,
        striking: false,
        alive: true,
        homeAngle: rng.next() * Math.PI * 2,
        homeRadius: 0.35 + rng.next() * 0.60,
        biography: [{ q: world.quarter, text: 'Inmigró desde el exterior atraído por oportunidades laborales.' }]
      });
      externalNetMigration += 1;
    }
  }

  // Update regional population counts & world population
  for (const r of world.regions) r.population = 0;
  for (const h of world.households) world.regions[h.region].population += 1;
  world.population = world.households.length;
  world.cumulativeBirths += births;
  world.cumulativeDeaths += deaths;
  world.external.netMigrationExternal = externalNetMigration;

  return {
    births,
    deaths,
    retirements,
    graduates,
    internalMigrations,
    externalNetMigration,
    writtenOffDeadDebt,
    externalCashFlowFromMigration
  };
}
