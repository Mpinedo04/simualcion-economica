import { createRandom, clamp } from './random.js';
import { SECTORS, RESOURCE_KEYS, RESOURCE_COST, SYSTEMS } from '../systems/catalog.js';
import { REGIONS, getArchetype } from '../systems/archetypes.js';

export const RESERVE_YEARS = {
  water: 34,
  steel: 58,
  aluminum: 58,
  copper: 52,
  fuel: 42,
  silicon: 42,
  land: 62
};

// Quarterly regeneration rates (annual / 4)
export const REGENERATION_QUARTERLY = {
  water: 0.022 / 4,
  steel: 0.006 / 4,
  aluminum: 0.006 / 4,
  copper: 0.004 / 4,
  fuel: 0.0003 / 4,
  silicon: 0.004 / 4,
  land: 0.001 / 4
};

const FIRM_PREFIXES = [
  'Agro', 'Bio', 'Ener', 'Hidro', 'Const', 'Urb', 'Acer', 'Metal',
  'Micro', 'Sili', 'Trans', 'Logi', 'Medi', 'Vida', 'Edu', 'Saber',
  'Data', 'Nube', 'Aguas', 'Red'
];
const FIRM_SUFFIXES = ['Sur', 'Norte', 'Nova', 'Plus', 'Coop', 'Central', 'Global', 'Red', 'Sol', 'Vanguard'];

function pickRegion(random) {
  const r = random.next();
  let acc = 0;
  for (let i = 0; i < REGIONS.length; i += 1) {
    acc += REGIONS[i].popShare;
    if (r <= acc) return i;
  }
  return 0;
}

export function makeFirmName(id, sectorIndex, ownership) {
  const p = FIRM_PREFIXES[(sectorIndex * 2 + (id % 2)) % FIRM_PREFIXES.length];
  const s = FIRM_SUFFIXES[id % FIRM_SUFFIXES.length];
  const tag = ownership === 'coop' ? ' Coop.' : ownership === 'public' ? ' Pública' : ownership === 'socialFund' ? ' Social' : '';
  return p + s + tag + ' #' + id;
}

export function createWorld(config = {}) {
  const population = Math.max(100, Math.min(20_000, Math.round(Number(config.population) || 1200)));
  const firmCount = Math.max(20, Math.min(300, Math.round(Number(config.firms) || 60)));
  const seed = (Number(config.seed) >>> 0) || 20261104;
  const archetype = getArchetype(config.archetypeId || 'mature-industrial');
  const overrides = config.initialOverrides || {};
  const profile = { ...archetype.profile, ...overrides };
  const random = createRandom(seed);

  const regionPopCounts = Array(REGIONS.length).fill(0);
  const households = [];

  for (let i = 0; i < population; i += 1) {
    const region = pickRegion(random);
    regionPopCounts[region] += 1;
    // Approximate bell curve for age using 3 uniforms
    const z = (random.next() + random.next() + random.next() - 1.5) * 1.15;
    const age = clamp(Math.round(profile.medianAge + z * profile.ageSpread), 0, 88);
    const education = clamp(profile.educationMean + (random.next() - 0.5) * 0.45, 0.15, 1.0);
    const skill = clamp(0.55 + education * 0.65 + (random.next() - 0.5) * 0.25, 0.45, 1.65);
    const health = clamp(0.95 - Math.max(0, age - 45) * 0.008 + (random.next() - 0.5) * 0.12, 0.35, 1.0);
    const status = age < 18 ? 'student' : age >= 65 ? 'retired' : 'unemployed';
    const rawSkew = Math.pow(random.next(), profile.inequalitySkew);
    const initialCash = (40 + rawSkew * 1200) * profile.initialSavingsFactor;

    let housingType = 'rent';
    let homeValue = 0;
    let mortgageDebt = 0;
    if (age >= 24) {
      const ownRoll = random.next();
      const baseHomePrice = 1150 * REGIONS[region].housingPressure;
      if (ownRoll < 0.28 + rawSkew * 0.28) {
        housingType = 'owned';
        homeValue = baseHomePrice * (0.85 + random.next() * 0.45);
      } else if (ownRoll < 0.58 + rawSkew * 0.15) {
        housingType = 'mortgage';
        homeValue = baseHomePrice * (0.85 + random.next() * 0.40);
        mortgageDebt = homeValue * (0.35 + random.next() * 0.40);
      }
    }

    households.push({
      id: i + 1,
      region,
      age,
      ageQuarters: age * 4 + Math.floor(random.next() * 4),
      education,
      skill,
      health,
      status,
      employerId: null,
      sectorIndex: -1,
      wage: 0,
      grossIncome: 0,
      netIncome: 0,
      taxes: 0,
      consumption: 0,
      rentPaid: 0,
      cash: initialCash,
      debt: mortgageDebt,
      housingType,
      homeValue,
      needsFulfilled: 0.85,
      satisfaction: clamp(0.62 + (random.next() - 0.5) * 0.16, 0.2, 0.95),
      unemployedQuarters: 0,
      striking: false,
      alive: true,
      homeAngle: random.next() * Math.PI * 2,
      homeRadius: 0.35 + random.next() * 0.60,
      biography: [
        { q: 0, text: `Inicio en ${REGIONS[region].short} (${age} años, ${housingType === 'owned' ? 'casa propia' : housingType === 'mortgage' ? 'hipoteca' : 'alquiler'}).` }
      ]
    });
  }

  // Create firms distributed across sectors and regions favoring regional specialties
  const sectorCounts = Array(SECTORS.length).fill(0);
  const companies = [];
  for (let i = 0; i < firmCount; i += 1) {
    const sectorIndex = i % SECTORS.length;
    sectorCounts[sectorIndex] += 1;
    // Prefer regions specializing in this sector
    const specialtyRegions = REGIONS.filter(r => r.specialtySectors.includes(sectorIndex));
    const region = specialtyRegions.length && random.next() < 0.72
      ? specialtyRegions[Math.floor(random.next() * specialtyRegions.length)].index
      : i % REGIONS.length;
    companies.push({
      id: i + 1,
      name: makeFirmName(i + 1, sectorIndex, 'private'),
      sectorIndex,
      region,
      ownership: 'private',
      capacity: 0,
      baseCapacity: 0,
      capital: 0,
      cash: 4_500 + random.next() * 9_000,
      loanDebt: 1_200 + random.next() * 3_200,
      price: 10 * (0.96 + random.next() * 0.08),
      quality: 0.95 + random.next() * 0.12,
      inventory: 0,
      workers: 0,
      targetWorkers: 0,
      wageOffer: 142 * profile.initialTech * (0.94 + random.next() * 0.12),
      automation: clamp(profile.initialAutomation * (0.75 + random.next() * 0.5), 0.02, SECTORS[sectorIndex].maxAuto * 0.8),
      innovation: random.next() * 0.04,
      lastProfit: 0,
      lastRevenue: 0,
      lastInvestment: 0,
      lastRd: 0,
      lossQuarters: 0,
      striking: false,
      alive: true,
      createdQuarter: 0,
      bankruptQuarter: null,
      slotAngle: random.next() * Math.PI * 2,
      slotRadius: 0.30 + random.next() * 0.58,
      revenueHistory: []
    });
  }

  for (const firm of companies) {
    const sector = SECTORS[firm.sectorIndex];
    const randomFactor = 0.88 + random.next() * 0.24;
    const reserveMargin = sector.id === 'energy' ? 1.85 : 1.24;
    firm.baseCapacity = Math.max(1, (sector.base * population * reserveMargin / Math.max(1, sectorCounts[firm.sectorIndex])) * randomFactor);
    firm.capacity = firm.baseCapacity;
    firm.capital = firm.capacity * 10;
    firm.inventory = sector.id === 'energy' ? 0 : firm.capacity * 0.14;
  }

  // Regional housing, stocks and trade metadata
  const totalInitialStocks = {};
  for (const key of RESOURCE_KEYS) {
    const annualDemandPerCitizen = SECTORS.reduce((sum, sector) => sum + (sector.base * 4) * Number(sector.needs[key] || 0), 0);
    const directWater = key === 'water' ? 12 : 0;
    const mult = key === 'water' ? profile.waterMultiplier : key === 'fuel' ? profile.fuelMultiplier : profile.resourceMultiplier;
    totalInitialStocks[key] = Math.max(1, (annualDemandPerCitizen + directWater) * population * RESERVE_YEARS[key] * mult);
  }

  const regions = REGIONS.map((meta, idx) => {
    const pop = Math.max(1, regionPopCounts[idx]);
    const stocks = {};
    const initialStocks = {};
    for (const key of RESOURCE_KEYS) {
      const amt = totalInitialStocks[key] * meta.resourceShare[key];
      stocks[key] = amt;
      initialStocks[key] = amt;
    }
    const adultHouseholds = Math.max(1, Math.round(pop * 0.78));
    const totalHousing = Math.max(10, Math.round(adultHouseholds * profile.housingRatio / meta.housingPressure));
    return {
      index: idx,
      id: meta.id,
      name: meta.name,
      short: meta.short,
      x: meta.x,
      y: meta.y,
      isPort: meta.isPort,
      color: meta.color,
      population: pop,
      housingStock: totalHousing,
      publicHousingStock: Math.round(totalHousing * 0.06),
      rentPrice: 46 * meta.housingPressure * profile.initialTech,
      homePrice: 920 * meta.housingPressure * profile.initialTech,
      housingBubbleIndex: 1.0,
      avgWage: 142 * profile.initialTech,
      unemployment: 0.06,
      gdp: 0,
      unrest: 0.08,
      waterStress: 0,
      stocks,
      initialStocks,
      tradeOut: Array(REGIONS.length).fill(0),
      migrationOut: Array(REGIONS.length).fill(0),
      activeFirms: 0,
      bankruptcies: 0
    };
  });

  // Initial aggregate stocks mirrored from regions
  const stocks = {};
  const initialStocks = {};
  for (const key of RESOURCE_KEYS) {
    stocks[key] = regions.reduce((s, r) => s + r.stocks[key], 0);
    initialStocks[key] = regions.reduce((s, r) => s + r.initialStocks[key], 0);
  }

  // Banks (3 commercial/institutional banks + central policy rate)
  const totalMortgages = households.reduce((s, h) => s + h.debt, 0);
  const totalCorpLoans = companies.reduce((s, f) => s + f.loanDebt, 0);
  const totalDeposits = households.reduce((s, h) => s + h.cash, 0) + companies.reduce((s, f) => s + f.cash, 0);
  const banks = [0, 1, 2].map(i => {
    const share = i === 0 ? 0.42 : i === 1 ? 0.33 : 0.25;
    const loans = totalCorpLoans * share;
    const mortgages = totalMortgages * share;
    const deposits = totalDeposits * share;
    const equity = Math.max(8_000, (loans + mortgages) * 0.14);
    return {
      id: i + 1,
      name: i === 0 ? 'Banco Central Metropolitano' : i === 1 ? 'Banco Industrial y Agrario' : 'Caja Regional y Tech',
      equity,
      deposits,
      corporateLoans: loans,
      mortgages,
      npl: 0,
      reserveRatio: 0.14,
      stressed: false,
      bailoutsReceived: 0
    };
  });

  const initialAnnualGdp = SECTORS.reduce((sum, s) => sum + (s.base * 4) * population * 10, 0);
  const initialPublicDebt = initialAnnualGdp * profile.publicDebtToGdp;

  return {
    archetypeId: archetype.id,
    archetypeName: archetype.name,
    profile,
    seed,
    quarter: 0,
    year: 0,
    population,
    initialPopulation: population,
    nextHouseholdId: population + 1,
    nextFirmId: companies.length + 1,
    households,
    companies,
    regions,
    banks,
    stocks,
    initialStocks,
    baseRate: 0.035, // annual nominal central bank rate
    debt: initialPublicDebt,
    treasury: initialAnnualGdp * 0.04,
    publicArrears: 0,
    greenCapital: 0,
    supplierCash: 0,
    lastSupplierReceipts: SECTORS.reduce((sum, s) => sum + s.base * population * 1.8, 0),
    cleanShare: profile.cleanShare,
    technology: profile.initialTech,
    automationMean: profile.initialAutomation,
    priceLevel: 1.0,
    wageIndex: profile.initialTech,
    gdp: initialAnnualGdp / 4, // quarterly nominal GDP
    annualGdp: initialAnnualGdp,
    lastRealGdpPerCapita: (initialAnnualGdp / 4) / population,
    lastDemand: SECTORS.map(s => s.base * population),
    priorPrices: Array(SECTORS.length).fill(10),
    sectorPrices: Array(SECTORS.length).fill(10),
    accumulatedEmissions: 0,
    cumulativeBirths: 0,
    cumulativeDeaths: 0,
    cumulativeStartups: 0,
    cumulativeBankruptcies: 0,
    external: {
      fxRate: 1.0,
      fxReserves: initialAnnualGdp * 0.18,
      worldEnergyPrice: 10.5,
      worldFoodPrice: 10.2,
      worldTechPrice: 10.4,
      exports: 0,
      imports: 0,
      tradeBalance: 0,
      capitalFlow: 0,
      netMigrationExternal: 0
    },
    politics: {
      legitimacy: profile.institutionalTrust,
      socialCohesion: clamp(profile.institutionalTrust + 0.08, 0.25, 0.92),
      unrest: 0.08,
      strikeRate: 0,
      corruption: clamp(0.32 - profile.institutionalTrust * 0.30, 0.04, 0.45),
      institutionalEfficiency: clamp(0.55 + profile.institutionalTrust * 0.35, 0.35, 0.95),
      electionCountdown: 16,
      rulingLean: 0, // -1 social/interventionist to +1 pro-market
      dynamicPolicy: {},
      governedByUser: false,
      governorActions: [],
      activeDirectives: {
        taxDelta: 0,
        rateDelta: 0,
        tariffDelta: 0,
        publicHousingBoost: 0,
        rdBoost: 0,
        greenBoost: 0,
        priceCapEssential: false,
        emergencyAidQuarters: 0,
        bankBailoutPending: false
      }
    },
    chronicle: [
      {
        quarter: 0,
        year: 1,
        q: 1,
        severity: 'info',
        category: 'Inicio',
        title: `Inicio de la simulación: ${archetype.name}`,
        detail: `${population} hogares representativos en 5 regiones, ${companies.length} empresas y deuda pública inicial al ${Math.round(profile.publicDebtToGdp * 100)}% del PIB.`,
        region: null
      }
    ],
    randomState: random.getState(),
    reserveYears: RESERVE_YEARS,
    regenerationQuarterly: REGENERATION_QUARTERLY,
    resourceCost: RESOURCE_COST
  };
}

export function adaptWorldToSystem(world, system) {
  const rules = system.rules;
  // Set initial institutional ownership structure fairly without changing total wealth/stocks
  for (const firm of world.companies) {
    const sector = SECTORS[firm.sectorIndex];
    let ownership = 'private';
    if (rules.ownershipModel === 'state-planned') ownership = 'public';
    else if (rules.ownershipModel === 'social-fund') ownership = 'socialFund';
    else if (rules.ownershipModel === 'cooperative') ownership = sector.id === 'public' ? 'public' : 'coop';
    else if (rules.ownershipModel === 'hybrid-essentials') ownership = sector.essential ? 'public' : 'private';
    else if (rules.ownershipModel === 'mixed') ownership = (sector.id === 'public' || sector.id === 'health' || sector.id === 'education') ? 'public' : 'private';
    firm.ownership = ownership;
    firm.name = makeFirmName(firm.id, firm.sectorIndex, ownership);
  }
  // Adjust initial public housing share label smoothly according to system rules
  const targetPub = rules.publicHousingTarget || 0.06;
  for (const region of world.regions) {
    region.publicHousingStock = Math.round(region.housingStock * Math.min(0.65, targetPub * 0.65 + 0.04));
  }
  // Assign public housing labels to some renters if system starts with strong public housing
  if (targetPub > 0.35) {
    let converted = 0;
    const cap = Math.round(world.households.length * (targetPub * 0.35));
    for (const h of world.households) {
      if (converted >= cap) break;
      if (h.housingType === 'rent') {
        h.housingType = 'public';
        converted += 1;
      }
    }
  }
  world.politics.electionCountdown = rules.electionCycleQuarters || 16;
  return world;
}

export function cloneWorld(world) {
  return {
    ...world,
    profile: { ...world.profile },
    households: world.households.map(h => ({ ...h, biography: (h.biography || []).map(b => ({ ...b })) })),
    companies: world.companies.map(c => ({ ...c, revenueHistory: [...(c.revenueHistory || [])] })),
    regions: world.regions.map(r => ({
      ...r,
      stocks: { ...r.stocks },
      initialStocks: { ...r.initialStocks },
      tradeOut: [...r.tradeOut],
      migrationOut: [...r.migrationOut]
    })),
    banks: world.banks.map(b => ({ ...b })),
    stocks: { ...world.stocks },
    initialStocks: { ...world.initialStocks },
    lastDemand: [...world.lastDemand],
    priorPrices: [...world.priorPrices],
    sectorPrices: [...world.sectorPrices],
    external: { ...world.external },
    politics: {
      ...world.politics,
      dynamicPolicy: { ...world.politics.dynamicPolicy },
      governorActions: [...world.politics.governorActions],
      activeDirectives: { ...world.politics.activeDirectives }
    },
    chronicle: world.chronicle.map(e => ({ ...e })),
    reserveYears: { ...world.reserveYears },
    regenerationQuarterly: { ...world.regenerationQuarterly },
    resourceCost: { ...world.resourceCost }
  };
}

export function resourceUseFor(outputs, technology = 1, automation = 0) {
  const use = { water: 0, steel: 0, aluminum: 0, copper: 0, fuel: 0, silicon: 0, land: 0 };
  const efficiency = clamp(1 - (technology - 1) * 0.09 - automation * 0.04, 0.62, 1.12);
  for (let i = 0; i < SECTORS.length; i += 1) {
    const sector = SECTORS[i];
    for (const [resource, amount] of Object.entries(sector.needs)) {
      if (resource === 'electricity') continue;
      use[resource] += outputs[i] * amount * efficiency;
    }
  }
  return use;
}

export function syncAggregateStocks(world) {
  for (const key of RESOURCE_KEYS) {
    world.stocks[key] = world.regions.reduce((sum, region) => sum + region.stocks[key], 0);
  }
}

export function getSystemById(id) {
  return SYSTEMS.find(s => s.id === id) || SYSTEMS[0];
}
