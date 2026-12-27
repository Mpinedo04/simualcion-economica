import { createRandom, clamp } from './random.js';
import { REGIONS } from '../systems/archetypes.js';

export const LAB_EVENTS = [
  { id: 'none', name: 'Evolución natural orgánica', description: 'Solo eventos aleatorios naturales y crisis endógenas.' },
  { id: 'energy', name: 'Shock energético global', description: 'Encarece energía importada y reduce oferta energética 4 trimestres.' },
  { id: 'financial', name: 'Crisis financiera internacional', description: 'Contrae demanda global, crédito externo y comercio 4 trimestres.' },
  { id: 'climate', name: 'Sequía extrema y ola de calor', description: 'Reduce regeneración de agua y cosechas agrícolas 4 trimestres.' },
  { id: 'technology', name: 'Salto disruptivo de IA y robótica', description: 'Dispara productividad e incentivos de automatización en industria y digital.' },
  { id: 'pandemic', name: 'Emergencia sanitaria', description: 'Aumenta demanda sanitaria y reduce temporalmente horas laborales y consumo.' },
  { id: 'institutional', name: 'Crisis de información y suministros', description: 'Perturba cadenas logísticas y calidad de datos económicos 4 trimestres.' }
];

export function generateQuarterEvent(seed, quarter, climateRisk = 1.0, injectedEvent = null) {
  const rng = createRandom(((seed + quarter * 7919) >>> 0) || 1);
  const base = {
    quarter,
    productivity: 0.992 + rng.next() * 0.018,
    demand: 0.990 + rng.next() * 0.020,
    weather: 0.95 + rng.next() * 0.10,
    energy: 1,
    financial: 1,
    climate: 1,
    technology: 1,
    pandemic: 1,
    institutional: 1,
    worldPriceShock: 1,
    severity: 0,
    naturalEventName: null,
    naturalEventRegion: null,
    injectedType: null
  };

  // Organic stochastic natural/global events (paired across all 6 worlds via seed!)
  const roll = rng.next();
  if (roll < 0.016 * climateRisk) {
    base.climate = 0.72;
    base.weather = 0.80;
    base.severity = Math.max(base.severity, 0.42);
    base.naturalEventName = 'Sequía estacional en cuenca agrícola';
    base.naturalEventRegion = 1;
  } else if (roll < 0.016 * climateRisk + 0.012) {
    base.energy = 0.82;
    base.worldPriceShock = 1.24;
    base.severity = Math.max(base.severity, 0.35);
    base.naturalEventName = 'Tensión en mercados internacionales de energía';
    base.naturalEventRegion = 3;
  } else if (roll < 0.016 * climateRisk + 0.022) {
    base.technology = 1.18;
    base.naturalEventName = 'Avance científico abierto en eficiencia industrial';
    base.naturalEventRegion = 4;
  } else if (roll < 0.016 * climateRisk + 0.029) {
    base.financial = 0.86;
    base.severity = Math.max(base.severity, 0.30);
    base.naturalEventName = 'Turbulencia en mercados financieros globales';
    base.naturalEventRegion = 0;
  }

  // Optional lab-injected shock (either scheduled in batch or triggered live by user)
  if (injectedEvent && injectedEvent.type && injectedEvent.type !== 'none') {
    const sev = clamp(Number(injectedEvent.severity ?? 0.65), 0.1, 1.0);
    base.injectedType = injectedEvent.type;
    base.severity = Math.max(base.severity, sev);
    if (injectedEvent.type === 'energy') {
      base.energy = Math.min(base.energy, 1 - 0.56 * sev);
      base.worldPriceShock = Math.max(base.worldPriceShock, 1 + 0.65 * sev);
    } else if (injectedEvent.type === 'financial') {
      base.financial = Math.min(base.financial, 1 - 0.48 * sev);
    } else if (injectedEvent.type === 'climate') {
      base.climate = Math.min(base.climate, 1 - 0.52 * sev);
      base.weather = Math.min(base.weather, 1 - 0.35 * sev);
    } else if (injectedEvent.type === 'technology') {
      base.technology = Math.max(base.technology, 1 + 0.45 * sev);
    } else if (injectedEvent.type === 'pandemic') {
      base.pandemic = 1 - 0.34 * sev;
    } else if (injectedEvent.type === 'institutional') {
      base.institutional = Math.min(base.institutional, 1 - 0.50 * sev);
    }
  }

  return base;
}

export function makeEventSchedule(seed, totalQuarters, climateRisk = 1.0, crisis = null) {
  return Array.from({ length: totalQuarters }, (_, q) => {
    let injected = null;
    if (crisis && crisis.type && crisis.type !== 'none') {
      const startQ = Number(crisis.startQuarter ?? (Number(crisis.year || 0) * 4));
      const duration = Number(crisis.duration ?? (crisis.type === 'technology' ? 2 : 6));
      if (q >= startQ && q < startQ + duration) {
        injected = { type: crisis.type, severity: crisis.severity };
      }
    }
    return generateQuarterEvent(seed, q, climateRisk, injected);
  });
}

function pushNews(world, item) {
  const year = Math.floor((world.quarter - 1) / 4) + 1;
  const q = ((world.quarter - 1) % 4) + 1;
  // Deduplicate identical category/title within last 3 quarters
  const recent = world.chronicle.slice(0, 6).some(e => e.title === item.title && world.quarter - e.quarter < 4);
  if (recent) return;
  world.chronicle.unshift({
    quarter: world.quarter,
    year,
    q,
    severity: item.severity || 'info',
    category: item.category || 'Economía',
    title: item.title,
    detail: item.detail,
    region: item.region ?? null
  });
  if (world.chronicle.length > 60) world.chronicle.length = 60;
}

export function detectEmergentChronicle(world, system, row, prevRow, event, stepDetails) {
  // 1. Natural or laboratory shock
  if (event.injectedType) {
    const def = LAB_EVENTS.find(e => e.id === event.injectedType);
    pushNews(world, {
      severity: event.injectedType === 'technology' ? 'positive' : 'critical',
      category: 'Evento Global',
      title: def ? def.name : 'Perturbación externa',
      detail: `Intensidad ${Math.round(event.severity * 100)}%. Cada institución responde con sus reglas propias.`,
      region: event.naturalEventRegion
    });
  } else if (event.naturalEventName) {
    pushNews(world, {
      severity: event.technology > 1.05 ? 'positive' : 'warning',
      category: 'Naturaleza',
      title: event.naturalEventName,
      detail: event.naturalEventRegion !== null ? `Impacto principal en ${REGIONS[event.naturalEventRegion].name}.` : 'Efecto transversal.',
      region: event.naturalEventRegion
    });
  }

  // 2. Banking stress or defaults
  const stressedBanks = world.banks.filter(b => b.stressed);
  if (stressedBanks.length > 0 && (!prevRow || prevRow.bankNplRatio < 6)) {
    pushNews(world, {
      severity: 'critical',
      category: 'Banca',
      title: `Tensión financiera en ${stressedBanks[0].name}`,
      detail: `La morosidad alcanza ${row.bankNplRatio.toFixed(1)}% tras impagos empresariales e hipotecarios.`,
      region: 0
    });
  }

  // 3. Wave of corporate bankruptcies or startup boom
  if (stepDetails.bankruptcies >= 3) {
    pushNews(world, {
      severity: 'critical',
      category: 'Empresas',
      title: `Oleada de cierres empresariales (${stepDetails.bankruptcies} quiebras)`,
      detail: `Empresas insolventes liquidan empleo y elevan el riesgo de contagio crediticio.`,
      region: stepDetails.worstBankruptcyRegion ?? 2
    });
  } else if (stepDetails.startups >= 3) {
    pushNews(world, {
      severity: 'positive',
      category: 'Empresas',
      title: `Auge de creación empresarial (${stepDetails.startups} nuevas entidades)`,
      detail: `El dinamismo del sistema impulsa nueva capacidad productiva y empleo.`,
      region: 4
    });
  }

  // 4. Housing bubble or affordability crunch
  const hottestRegion = world.regions.reduce((best, r) => r.rentPrice / Math.max(40, r.avgWage) > best.rentPrice / Math.max(40, best.avgWage) ? r : best, world.regions[0]);
  const rentBurden = hottestRegion.rentPrice / Math.max(40, hottestRegion.avgWage);
  if (rentBurden > 0.44) {
    pushNews(world, {
      severity: 'warning',
      category: 'Vivienda',
      title: `Crisis de acceso a la vivienda en ${hottestRegion.short}`,
      detail: `El alquiler medio absorbe ${Math.round(rentBurden * 100)}% del salario local.`,
      region: hottestRegion.index
    });
  }

  // 5. Strikes and social unrest
  if (row.strikeRate > 8) {
    pushNews(world, {
      severity: 'critical',
      category: 'Social',
      title: `Huelgas y protestas laborales (${Math.round(row.strikeRate)}% de fuerza afectada)`,
      detail: `La pérdida de poder adquisitivo y el malestar social frenan la producción.`,
      region: 2
    });
  }

  // 6. Inflation spike or deflation
  if (row.inflation > 9 && (!prevRow || prevRow.inflation <= 9)) {
    pushNews(world, {
      severity: 'warning',
      category: 'Precios',
      title: `Repunte inflacionario interanual (${row.inflation.toFixed(1)}%)`,
      detail: `La escasez de oferta o el crédito expansivo presionan el coste de vida.`,
      region: 0
    });
  }

  // 7. Automation milestone (every +10 pp above 25%)
  if (prevRow && Math.floor(row.automationRate / 10) > Math.floor(prevRow.automationRate / 10) && row.automationRate >= 25) {
    const milestone = Math.floor(row.automationRate / 10) * 10;
    pushNews(world, {
      severity: 'info',
      category: 'Tecnología',
      title: `La automatización supera el ${milestone}%`,
      detail: `La sustitución tecnológica alcanza ${row.automationRate.toFixed(1)}% y exige reconversión laboral.`,
      region: 4
    });
  }

  // 8. Election / institutional shift
  if (stepDetails.electionResult) {
    pushNews(world, {
      severity: 'info',
      category: 'Política',
      title: stepDetails.electionResult.title,
      detail: stepDetails.electionResult.detail,
      region: 0
    });
  }

  // 9. Sovereign fiscal stress
  if (row.debtRatio > 150 && (!prevRow || prevRow.debtRatio <= 150)) {
    pushNews(world, {
      severity: 'warning',
      category: 'Fiscal',
      title: `La deuda pública supera el ${Math.round(row.debtRatio)}% del PIB`,
      detail: `El coste de intereses limita el margen presupuestario del sector público.`,
      region: 0
    });
  }

  // 10. Water / Resource critical alert
  const dryRegion = world.regions.find(r => r.stocks.water / Math.max(1, r.initialStocks.water) < 0.25);
  if (dryRegion) {
    pushNews(world, {
      severity: 'critical',
      category: 'Recursos',
      title: `Alerta hídrica severa en ${dryRegion.name}`,
      detail: `Las reservas de agua caen por debajo del 25% de su nivel inicial.`,
      region: dryRegion.index
    });
  }

  // 11. Trade / FX milestone
  if (world.external.fxRate < 0.78 && (!prevRow || prevRow.fxRate >= 0.78)) {
    pushNews(world, {
      severity: 'warning',
      category: 'Exterior',
      title: `Depreciación fuerte de la divisa (tipo ${world.external.fxRate.toFixed(2)})`,
      detail: `El déficit comercial y la salida de capitales encarecen las importaciones.`,
      region: 3
    });
  }
}

export function pushGovernorNews(world, title, detail) {
  pushNews(world, {
    severity: 'info',
    category: 'Gobernante',
    title,
    detail,
    region: 0
  });
}
