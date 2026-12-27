import { createRandom, clamp } from './random.js';
import { SECTORS, RESOURCE_COST } from '../systems/catalog.js';

const RESERVE_YEARS = { water: 34, steel: 58, aluminum: 58, copper: 52, fuel: 42, silicon: 42, land: 62 };
const REGENERATION = { water: 0.022, steel: 0.006, aluminum: 0.006, copper: 0.004, fuel: 0.0003, silicon: 0.004, land: 0.001 };

export function createWorld({ population, firms, seed }) {
  const random = createRandom(seed);
  const households = Array.from({ length: population }, (_, index) => {
    const skill = 0.72 + random.next() * 0.58;
    const activity = random.next() < 0.66;
    const initialAssets = 35 + Math.pow(random.next(), 2.8) * 1250;
    return { index, skill, activity, wealth: initialAssets, lastIncome: 760 + random.next() * 220, income: 0, hours: 0, taxes: 0, consumption: 0 };
  });
  const sectorCounts = Array(SECTORS.length).fill(0);
  const companies = Array.from({ length: firms }, (_, index) => {
    const sectorIndex = index % SECTORS.length;
    sectorCounts[sectorIndex] += 1;
    return {
      id: index + 1,
      sectorIndex,
      region: index % 5,
      capacity: 0,
      baseCapacity: 0,
      capital: 0,
      cash: 8_000 + random.next() * 18_000,
      debt: 0,
      lastInvestment: 0,
      price: 10,
      inventory: 0,
      lastProfit: 0,
      lastSales: 0,
      alive: true,
      lossYears: 0,
      innovation: random.next() * 0.03
    };
  });
  for (const company of companies) {
    const sector = SECTORS[company.sectorIndex];
    const randomFactor = 0.90 + random.next() * 0.20;
    const reserveMargin = sector.id === 'energy' ? 1.75 : 1.16;
    company.baseCapacity = Math.max(1, (sector.base * population * reserveMargin / sectorCounts[company.sectorIndex]) * randomFactor);
    company.capacity = company.baseCapacity;
    company.capital = company.capacity * 8;
  }
  const stocks = {};
  const initialStocks = {};
  for (const [resource, years] of Object.entries(RESERVE_YEARS)) {
    const annualDemandPerCitizen = SECTORS.reduce((sum, sector) => sum + sector.base * Number(sector.needs[resource] || 0), 0);
    const directWater = resource === 'water' ? 12 : 0;
    initialStocks[resource] = Math.max(1, (annualDemandPerCitizen + directWater) * population * years);
    stocks[resource] = initialStocks[resource];
  }
  return {
    population,
    households,
    companies,
    stocks,
    initialStocks,
    year: 0,
    debt: 0,
    treasury: 0,
    publicArrears: 0,
    greenCapital: 0,
    supplierCash: 0,
    cleanShare: 0.12,
    technology: 1,
    priceLevel: 1,
    wageIndex: 1,
    gdp: SECTORS.reduce((sum, sector) => sum + sector.base * population * 10, 0),
    lastDemand: SECTORS.map(sector => sector.base * population),
    lastProvision: 0,
    lastTransferPerPerson: 105,
    inventoryShare: 0.04,
    hoursPerCitizen: 930,
    revenue: 0,
    fiscalSpending: 0,
    lastOutput: 0,
    accumulatedEmissions: 0,
    priorPrices: Array(SECTORS.length).fill(10),
    randomState: random.getState(),
    reserveYears: RESERVE_YEARS,
    regeneration: REGENERATION,
    resourceCost: RESOURCE_COST
  };
}

export function cloneWorld(world) {
  return {
    ...world,
    companies: world.companies.map(company => ({ ...company })),
    households: world.households.map(household => ({ ...household })),
    stocks: { ...world.stocks },
    initialStocks: { ...world.initialStocks },
    lastDemand: [...world.lastDemand],
    priorPrices: [...world.priorPrices],
    reserveYears: { ...world.reserveYears },
    regeneration: { ...world.regeneration },
    resourceCost: { ...world.resourceCost }
  };
}

export function makeShockSchedule(seed, years, crisis) {
  const random = createRandom(seed);
  return Array.from({ length: years }, (_, year) => {
    const active = crisis && crisis.type !== 'none' && year >= crisis.year && year < crisis.year + (crisis.type === 'technology' ? 1 : 3);
    return {
      year,
      productivity: 0.988 + random.next() * 0.026,
      demand: 0.985 + random.next() * 0.03,
      weather: 0.93 + random.next() * 0.14,
      energy: active && crisis.type === 'energy' ? 1 - 0.72 * crisis.severity : 1,
      financial: active && crisis.type === 'financial' ? 1 - 0.55 * crisis.severity : 1,
      climate: active && crisis.type === 'climate' ? 1 - 0.56 * crisis.severity : 1,
      technology: active && crisis.type === 'technology' ? 1 + 0.62 * crisis.severity : 1,
      institutional: active && crisis.type === 'institutional' ? 1 - 0.52 * crisis.severity : 1,
      severity: active ? crisis.severity : 0
    };
  });
}

export function resourceUseFor(outputs, technology = 1, automation = 0) {
  const use = { water: 0, steel: 0, aluminum: 0, copper: 0, fuel: 0, silicon: 0, land: 0 };
  const efficiency = clamp(1 - (technology - 1) * 0.11 - automation * 0.035, 0.68, 1.08);
  for (let i = 0; i < SECTORS.length; i += 1) {
    const sector = SECTORS[i];
    for (const [resource, amount] of Object.entries(sector.needs)) {
      if (resource === 'electricity') continue;
      use[resource] += outputs[i] * amount * efficiency;
    }
  }
  return use;
}
