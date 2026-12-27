import { clamp, mean } from './random.js';
import { SYSTEMS } from '../systems/catalog.js';
import { getArchetype } from '../systems/archetypes.js';
import { createWorld, cloneWorld } from './world.js';
import { makeEventSchedule } from './events.js';
import { simulateOne } from './simulator.js';

export const VIABILITY_REGIMES = [
  {
    id: 'balanced',
    name: 'Sociedad equilibrada',
    short: 'Equilibrada',
    icon: '⚖',
    summary: 'País industrializado maduro sin choques extremos: referencia base para comparar desempeño orgánico.',
    archetypeId: 'mature-industrial',
    initialOverrides: {},
    crisis: null
  },
  {
    id: 'extreme-aging',
    name: 'Envejecimiento demográfico extremo',
    short: 'Envejecimiento',
    icon: '⌛',
    summary: 'Edad mediana de 52 años, baja natalidad (1,15) y deuda inicial del 115% del PIB que tensiona pensiones y sanidad.',
    archetypeId: 'aging-hightech',
    initialOverrides: { medianAge: 52, fertilityRate: 1.15, publicDebtToGdp: 1.15 },
    crisis: null
  },
  {
    id: 'high-inequality',
    name: 'Alta desigualdad de partida',
    short: 'Desigualdad',
    icon: '◈',
    summary: 'Economía emergente con fuerte concentración patrimonial inicial y baja confianza en las instituciones (42%).',
    archetypeId: 'emerging-resource',
    initialOverrides: { inequalitySkew: 3.8, institutionalTrust: 0.42 },
    crisis: null
  },
  {
    id: 'hyper-automation',
    name: 'Ola acelerada de IA y robótica',
    short: 'Hiper-IA',
    icon: '🤖',
    summary: 'Parte con 38% de automatización y sufre un salto disruptivo de IA en el año 3 que desplaza empleos y dispara productividad.',
    archetypeId: 'aging-hightech',
    initialOverrides: { initialAutomation: 0.38 },
    crisis: { type: 'technology', year: 3, severity: 0.9 }
  },
  {
    id: 'climate-water',
    name: 'Estrés climático e hídrico severo',
    short: 'Clima y Agua',
    icon: '🌵',
    summary: 'Reservas hídricas iniciales al 44%, riesgo climático elevado y sequía severa en el año 4 que golpea agua y alimentos.',
    archetypeId: 'climate-stressed',
    initialOverrides: { waterMultiplier: 0.44, climateRisk: 2.2 },
    crisis: { type: 'climate', year: 4, severity: 0.8 }
  },
  {
    id: 'debt-crisis',
    name: 'Deuda soberana y crisis financiera',
    short: 'Crisis Deuda',
    icon: '📉',
    summary: 'Deuda pública inicial del 140% del PIB combinada con una crisis financiera internacional severa en el año 4.',
    archetypeId: 'mature-industrial',
    initialOverrides: { publicDebtToGdp: 1.40 },
    crisis: { type: 'financial', year: 4, severity: 0.8 }
  },
  {
    id: 'low-trust',
    name: 'Baja confianza institucional y corrupción',
    short: 'Baja Confianza',
    icon: '🏛',
    summary: 'Confianza institucional inicial del 28%, alta fricción burocrática y crisis logística/informativa en el año 4.',
    archetypeId: 'emerging-resource',
    initialOverrides: { institutionalTrust: 0.28 },
    crisis: { type: 'institutional', year: 4, severity: 0.75 }
  },
  {
    id: 'energy-shock',
    name: 'Shock energético prolongado',
    short: 'Shock Energía',
    icon: '⚡',
    summary: 'Reservas de combustible al 48% y fuerte encarecimiento energético global en el año 4 que presiona inflación e industria.',
    archetypeId: 'climate-stressed',
    initialOverrides: { fuelMultiplier: 0.48 },
    crisis: { type: 'energy', year: 4, severity: 0.85 }
  }
];

const SYSTEM_CONDITIONS = {
  'free-market': 'Requiere baja concentración de vivienda y mercados competitivos con colchón familiar; falla si la desigualdad, el crédito desregulado o un shock externo desatan quiebras y conflictividad.',
  'welfare-market': 'Necesita una base fiscal y laboral suficientemente dinámica para financiar sanidad, pensiones y vivienda social sin entrar en espiral de deuda pública.',
  'ai-planning': 'Depende de datos fiables, baja corrupción y capacidad logística estable; sufre cuando fallan la información o los incentivos de innovación descentralizada.',
  'market-socialism': 'Funciona mejor con empresas rentables que nutren el dividendo social y banca pública disciplinada; se debilita si caen los beneficios o se paraliza la inversión.',
  'polycentric': 'Prospera con cohesión comunitaria, gestión prudente de recursos locales y redes cooperativas activas; pierde tracción si necesita inversión tecnológica de gran escala o sufre escasez extrema.',
  'ecpi': 'Se sostiene cuando la recaudación del sector privado dinámico financia el piso universal básico sin ahogar la inversión ni disparar la deuda pública.'
};

function fmtNum(v, decimals = 1) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  return n.toFixed(decimals).replace('.', ',');
}

function getSystemId(system) {
  if (!system) return null;
  if (typeof system === 'string') return system;
  return system.id || system.systemId || null;
}

function computeAnnualDebtSlope(history, currentRow) {
  if (!Array.isArray(history) || history.length < 4) return 0;
  const recent = history.slice(-16);
  const first = recent[0];
  const last = currentRow || recent[recent.length - 1];
  const quarters = Math.max(1, (last.quarter || recent.length) - (first.quarter || 1));
  const years = quarters / 4;
  if (years <= 0) return 0;
  return ((Number(last.debtRatio) || 0) - (Number(first.debtRatio) || 0)) / years;
}

function getMinCriticalResource(row) {
  const rb = row && row.resourceBalances;
  if (!rb || typeof rb !== 'object') {
    return { key: 'general', remaining: Number(row?.resources ?? 100) };
  }
  const criticalKeys = ['water', 'fuel', 'land'];
  let worstKey = 'water';
  let worstVal = 100;
  let found = false;
  for (const key of criticalKeys) {
    if (rb[key] && Number.isFinite(Number(rb[key].remaining))) {
      const rem = Number(rb[key].remaining);
      if (!found || rem < worstVal) {
        worstVal = rem;
        worstKey = key;
        found = true;
      }
    }
  }
  return found ? { key: worstKey, remaining: worstVal } : { key: 'general', remaining: Number(row?.resources ?? 100) };
}

const RESOURCE_LABELS = {
  water: 'agua',
  fuel: 'combustibles',
  land: 'suelo',
  general: 'recursos naturales'
};

function blendedRecent(row, history, key, windowSize = 8, currentWeight = 0.35) {
  const curr = Number(row?.[key]);
  const safeCurr = Number.isFinite(curr) ? curr : 0;
  if (!Array.isArray(history) || history.length < 2) return safeCurr;
  const slice = history.slice(-windowSize);
  const vals = slice.map(item => Number(item?.[key])).filter(Number.isFinite);
  if (!vals.length) return safeCurr;
  const avg = mean(vals);
  return avg * (1 - currentWeight) + safeCurr * currentWeight;
}

export function diagnoseWorldViability(row, history = [], system = null) {
  if (!row || typeof row !== 'object') {
    return {
      score: 50,
      status: 'fragile',
      label: 'Frágil',
      pillars: { fiscal: 50, financial: 50, social: 50, ecological: 50, productive: 50 },
      strengths: ['Simulación en estado inicial sin datos suficientes todavía.'],
      bottlenecks: ['Avanza la simulación para observar tensiones causales.'],
      conditionsForSuccess: SYSTEM_CONDITIONS[getSystemId(system)] || 'Requiere equilibrio entre solvencia fiscal, cohesión social y límites ecológicos.'
    };
  }

  const debtRatio = Number(row.debtRatio) || 0;
  const publicArrears = Math.max(0, Number(row.publicArrears) || 0);
  const taxRevenue = Math.max(0, Number(row.taxRevenue) || 0);
  const fiscalSpending = Math.max(0, Number(row.fiscalSpending) || 0);
  const nominalGdp = Math.max(1, Number(row.nominalGdp) || Number(row.realGdp) || 1000);
  const pop = Math.max(1, Number(row.population) || 400);
  const debtSlope = computeAnnualDebtSlope(history, row);

  const bankNplRatio = Math.max(0, blendedRecent(row, history, 'bankNplRatio', 8, 0.30));
  const banksStressedCurrent = Math.max(0, Number(row.banksStressed) || 0);
  const banksStressedAvg = Math.max(0, blendedRecent(row, history, 'banksStressed', 8, 0.30));
  const bankEquityRatio = Number.isFinite(Number(row.bankEquityRatio)) ? Number(row.bankEquityRatio) : 14;
  const inflation = blendedRecent(row, history, 'inflation', 6, 0.45);
  const inflationCurrent = Number(row.inflation) || 0;
  const fxRate = Number.isFinite(Number(row.fxRate)) ? Number(row.fxRate) : 1.0;

  const wellbeing = clamp(Number(row.wellbeing) || 0, 0, 100);
  const socialCohesion = clamp(Number(row.socialCohesion) || 0, 0, 100);
  const employment = clamp(Number(row.employment) || 0, 0, 100);
  const unemployment = clamp(Number(row.unemployment) || (100 - employment), 0, 100);
  const essentialAccess = clamp(Number(row.essentialAccess) || 0, 0, 100);
  const foodAccess = clamp(Number(row.foodAccess) || essentialAccess, 0, 100);
  const rentBurden = Math.max(0, Number(row.rentBurden) || 0);
  const strikeRate = Math.max(0, blendedRecent(row, history, 'strikeRate', 6, 0.45));
  const unrest = Math.max(0, Number(row.unrest) || 0);
  const giniIncome = clamp(Number(row.giniIncome) || 0, 0, 1);

  const resources = clamp(Number(row.resources) || 0, 0, 100);
  const emissions = Math.max(0, Number(row.emissions) || 0);
  const cleanShare = clamp(Number(row.cleanShare) || 0, 0, 100);
  const criticalRes = getMinCriticalResource(row);

  const realGdp = Math.max(0, Number(row.realGdp) || 0);
  const innovation = clamp(Number(row.innovation) || 0, 0, 100);
  const companiesActive = Math.max(0, Number(row.companiesActive) || 0);
  const tradeBalanceRatio = Number(row.tradeBalanceRatio) || 0;

  const firstRow = Array.isArray(history) && history.length ? history[0] : null;
  const initialFirms = Math.max(10, Number(firstRow?.companiesActive) || companiesActive || 30);
  const initialGdp = Math.max(100, Number(firstRow?.realGdp) || realGdp || 1100);

  // 1. FISCAL PILLAR (0..100)
  let fiscal = 98;
  if (debtRatio > 80) {
    fiscal -= Math.min(26, (debtRatio - 80) * 0.24);
  }
  if (debtRatio > 110) {
    fiscal -= (debtRatio - 110) * 0.40;
  }
  if (debtRatio > 190) {
    fiscal -= (debtRatio - 190) * 0.34;
  }
  const arrearsPctGdp = (publicArrears / Math.max(1, nominalGdp * pop)) * 100;
  if (publicArrears > 0) {
    fiscal -= Math.min(44, 10 + arrearsPctGdp * 2.4);
  }
  if (debtSlope > 3.5 && debtRatio > 75) {
    fiscal -= Math.min(24, (debtSlope - 3.5) * 1.4);
  } else if (debtSlope < -1.5 && debtRatio > 95) {
    fiscal += Math.min(8, Math.abs(debtSlope) * 0.8);
  }
  const fiscalDeficitPct = ((fiscalSpending - taxRevenue) / nominalGdp) * 100;
  if (fiscalDeficitPct > 4 && debtRatio > 85) {
    fiscal -= Math.min(18, (fiscalDeficitPct - 4) * 1.1);
  }
  fiscal = Math.round(clamp(fiscal, 0, 100));

  // 2. FINANCIAL PILLAR (0..100)
  let financial = 98;
  if (bankNplRatio > 3) {
    financial -= Math.min(44, (bankNplRatio - 3) * 1.85);
  }
  financial -= Math.min(34, banksStressedAvg * 11.5);
  if (bankEquityRatio < 9) {
    financial -= (9 - bankEquityRatio) * 3.5;
  }
  const inflEval = Math.abs(inflationCurrent) > Math.abs(inflation) ? (inflation * 0.65 + inflationCurrent * 0.35) : inflation;
  if (inflEval > 5) {
    financial -= Math.min(10, (inflEval - 5) * 1.5);
  }
  if (inflEval > 8) {
    financial -= (inflEval - 8) * 3.5;
  }
  if (inflEval < -1.5) {
    financial -= Math.min(8, (-1.5 - inflEval) * 2.0);
  }
  if (inflEval < -3) {
    financial -= (-3 - inflEval) * 4.2;
  }
  if (fxRate < 0.75) {
    const fxPenalty = (0.75 - fxRate) * (tradeBalanceRatio < -2 ? 120 : 72);
    financial -= Math.min(28, fxPenalty);
  } else if (fxRate < 0.82 && tradeBalanceRatio < -4) {
    financial -= (0.82 - fxRate) * 60;
  }
  financial = Math.round(clamp(financial, 0, 100));

  // 3. SOCIAL PILLAR (0..100)
  let social = wellbeing * 0.38 + socialCohesion * 0.24 + employment * 0.22 + clamp(essentialAccess * 1.12, 0, 100) * 0.16;
  if (rentBurden > 33) {
    social -= (rentBurden - 33) * 1.15;
  }
  if (rentBurden > 40) {
    social -= (rentBurden - 40) * 0.9;
  }
  if (strikeRate > 2) {
    social -= Math.min(28, (strikeRate - 2) * 1.75);
  }
  if (unrest > 25) {
    social -= Math.min(24, (unrest - 25) * 0.7);
  }
  if (giniIncome > 0.35) {
    social -= (giniIncome - 0.35) * 85;
  }
  if (unemployment > 10) {
    social -= (unemployment - 10) * 1.3;
  }
  if (essentialAccess < 62) {
    social -= (62 - essentialAccess) * 0.95;
  }
  social = Math.round(clamp(social, 0, 100));

  // 4. ECOLOGICAL PILLAR (0..100)
  const resourcePart = clamp(resources * 1.05, 0, 100);
  const emissionsPart = clamp(100 - emissions * 9.5 + cleanShare * 0.36, 0, 100);
  const criticalPart = clamp(criticalRes.remaining * 1.12, 0, 100);
  let ecological = resourcePart * 0.46 + emissionsPart * 0.36 + criticalPart * 0.18;
  if (criticalRes.remaining < 35) {
    ecological -= (35 - criticalRes.remaining) * 0.85;
  }
  if (resources < 55) {
    ecological -= (55 - resources) * 0.7;
  }
  ecological = Math.round(clamp(ecological, 0, 100));

  // 5. PRODUCTIVE PILLAR (0..100)
  const gdpLevelScore = clamp((realGdp / 1180) * 84, 0, 100);
  const gdpChangeRatio = realGdp / initialGdp;
  const firmRatio = companiesActive / initialFirms;
  let firmScore = clamp(firmRatio * 88 + 10, 0, 100);
  if (companiesActive < 12) {
    firmScore -= (12 - companiesActive) * 5;
  }
  let tradeScore = 90;
  if (tradeBalanceRatio < -5) {
    tradeScore -= (-5 - tradeBalanceRatio) * 3.0;
  } else if (tradeBalanceRatio > 18) {
    tradeScore -= (tradeBalanceRatio - 18) * 0.8;
  }
  tradeScore = clamp(tradeScore, 15, 100);

  let productive = gdpLevelScore * 0.46 + clamp(innovation * 1.25 + 15, 0, 100) * 0.22 + clamp(firmScore, 0, 100) * 0.20 + tradeScore * 0.12;
  if (gdpChangeRatio < 0.82) {
    productive -= (0.82 - gdpChangeRatio) * 95;
  }
  if (essentialAccess < 58) {
    productive -= (58 - essentialAccess) * 0.65;
  }
  productive = Math.round(clamp(productive, 0, 100));

  const pillars = { fiscal, financial, social, ecological, productive };

  // Weighted overall viability score + collapse cap
  const rawScore =
    social * 0.27 +
    productive * 0.22 +
    fiscal * 0.18 +
    financial * 0.17 +
    ecological * 0.16;

  const pillarValues = Object.values(pillars);
  const minPillar = Math.min(...pillarValues);
  const weakPillars = pillarValues.filter(v => v < 42).length;

  let score = rawScore;
  if (minPillar < 28) {
    score = Math.min(score, 22 + minPillar * 0.92);
  } else if (minPillar < 38) {
    score = Math.min(score, 52 + (minPillar - 28) * 1.4);
  }
  if (weakPillars >= 2) {
    score = Math.min(score, 49);
  }
  if (weakPillars >= 3) {
    score = Math.min(score, 35);
  }
  score = Math.round(clamp(score, 0, 100));

  let status = 'failing';
  let label = 'Riesgo de colapso';
  if (score >= 72) {
    status = 'viable';
    label = 'Viable y próspero';
  } else if (score >= 54) {
    status = 'tense';
    label = 'Viable con tensiones';
  } else if (score >= 38) {
    status = 'fragile';
    label = 'Frágil';
  }

  // Causal Bottlenecks (ranked by severity)
  const bottleneckCandidates = [];

  if (debtRatio > 110 || publicArrears > 0) {
    const severity = (debtRatio > 110 ? (debtRatio - 100) * 0.72 : 0) + (publicArrears > 0 ? 38 + arrearsPctGdp * 2.2 : 0) + Math.max(0, debtSlope * 2);
    const reasonParts = [];
    if (fiscalDeficitPct > 2.5) reasonParts.push('gasto social sin recaudación equivalente');
    if (debtSlope > 4) reasonParts.push(`alza de +${fmtNum(debtSlope, 1)} pp/año`);
    if (publicArrears > 0) reasonParts.push(`atrasos en pagos públicos (${Math.round(publicArrears).toLocaleString('es-ES')} u.)`);
    const reason = reasonParts.length ? ` por ${reasonParts.join(' y ')}` : '';
    bottleneckCandidates.push({
      severity,
      text: `Presión fiscal ${debtRatio > 165 || publicArrears > 0 ? 'insostenible' : 'elevada'}: deuda al ${Math.round(debtRatio)}% del PIB${reason}`
    });
  }

  if (banksStressedAvg >= 0.8 || bankNplRatio > 7.5 || bankEquityRatio < 6.5) {
    const severity = banksStressedAvg * 24 + Math.max(0, bankNplRatio - 4) * 3.2 + Math.max(0, 7 - bankEquityRatio) * 6;
    const stressCount = Math.max(banksStressedCurrent, Math.round(banksStressedAvg));
    bottleneckCandidates.push({
      severity,
      text: `Fragilidad bancaria sostenida: morosidad media del ${fmtNum(bankNplRatio, 1)}%${stressCount > 0 ? ` con ${stressCount} ${stressCount === 1 ? 'banco' : 'bancos'} bajo estrés` : ''}`
    });
  }

  if (inflEval > 7.5) {
    bottleneckCandidates.push({
      severity: (inflEval - 5) * 6,
      text: `Inflación alta (${fmtNum(inflEval, 1)}% anual) que erosiona poder adquisitivo y ahorro familiar`
    });
  } else if (inflEval < -2.5) {
    bottleneckCandidates.push({
      severity: (-inflEval - 1) * 7,
      text: `Deflación persistente (${fmtNum(inflEval, 1)}% anual) que contrae márgenes y encarece las deudas`
    });
  }

  if (fxRate < 0.75) {
    bottleneckCandidates.push({
      severity: (0.80 - fxRate) * 140 + (tradeBalanceRatio < 0 ? 18 : 0),
      text: `Desajuste cambiario externo: tipo de cambio en ${fmtNum(fxRate, 2)} (saldo comercial ${fmtNum(tradeBalanceRatio, 1)}% del PIB)`
    });
  }

  if (rentBurden > 35 || giniIncome > 0.39) {
    const severity = Math.max(0, rentBurden - 30) * 2.5 + Math.max(0, giniIncome - 0.35) * 150;
    const parts = [];
    if (rentBurden > 35) parts.push(`alquileres (${Math.round(rentBurden)}% del salario)`);
    if (giniIncome > 0.39) parts.push(`desigualdad (Gini ${fmtNum(giniIncome, 2)})`);
    bottleneckCandidates.push({
      severity,
      text: `Tensión social por ${parts.join(' y ')}`
    });
  }

  if (strikeRate > 4.5 || unrest > 30) {
    bottleneckCandidates.push({
      severity: strikeRate * 3.4 + Math.max(0, unrest - 22) * 1.4,
      text: `Conflictividad laboral y social (${Math.round(strikeRate)}% en huelga, malestar ${Math.round(unrest)}/100) que frena la oferta`
    });
  }

  if (unemployment > 10) {
    bottleneckCandidates.push({
      severity: (unemployment - 7) * 3.5,
      text: `Desempleo elevado (${fmtNum(unemployment, 1)}%) con pérdida de ingresos familiares y consumo`
    });
  }

  if (essentialAccess < 66) {
    bottleneckCandidates.push({
      severity: (74 - essentialAccess) * 2.9,
      text: `Brecha en cobertura de bienes esenciales (${fmtNum(essentialAccess, 0)}% cubierto; alimentación ${fmtNum(foodAccess, 0)}%)`
    });
  }

  if (criticalRes.remaining < 46 || resources < 60) {
    const severity = Math.max(0, 66 - resources) * 1.5 + Math.max(0, 52 - criticalRes.remaining) * 1.8;
    const critLabel = RESOURCE_LABELS[criticalRes.key] || 'recursos';
    bottleneckCandidates.push({
      severity,
      text: `Agotamiento acelerado de recursos naturales (${Math.round(resources)}% restante; ${critLabel} al ${Math.round(criticalRes.remaining)}%)`
    });
  } else if (emissions > 4.2 && cleanShare < 42) {
    bottleneckCandidates.push({
      severity: (emissions - 3.2) * 14 + (45 - cleanShare) * 0.5,
      text: `Transición energética lenta: emisiones de ${fmtNum(emissions, 1)} u./persona con solo ${Math.round(cleanShare)}% de energía limpia`
    });
  }

  if (firmRatio < 0.72 || gdpChangeRatio < 0.84 || realGdp < 720) {
    const severity = Math.max(0, 0.85 - firmRatio) * 90 + Math.max(0, 0.90 - gdpChangeRatio) * 110 + Math.max(0, 740 - realGdp) * 0.12;
    bottleneckCandidates.push({
      severity,
      text: `Debilitamiento del tejido productivo (${companiesActive} empresas activas y PIB real de ${Math.round(realGdp)} u./persona)`
    });
  }

  bottleneckCandidates.sort((a, b) => b.severity - a.severity);
  const bottlenecks = bottleneckCandidates.slice(0, 3).map(b => b.text);
  if (!bottlenecks.length) {
    const weakestKey = Object.entries(pillars).sort((a, b) => a[1] - b[1])[0][0];
    const watchMap = {
      fiscal: `Vigilar la trayectoria fiscal a largo plazo (deuda actual al ${Math.round(debtRatio)}% del PIB).`,
      financial: `Mantener disciplina crediticia para evitar repuntes de impagos (morosidad media ${fmtNum(bankNplRatio, 1)}%, inflación ${fmtNum(inflEval, 1)}%).`,
      social: `Cuidar el acceso a vivienda (${Math.round(rentBurden)}% del salario) y la equidad (Gini ${fmtNum(giniIncome, 2)}).`,
      ecological: `Acelerar la descarbonización (energía limpia al ${Math.round(cleanShare)}%, reservas al ${Math.round(resources)}%).`,
      productive: `Sostener la innovación (${Math.round(innovation)}/100) y el dinamismo empresarial (${companiesActive} empresas activas).`
    };
    bottlenecks.push(watchMap[weakestKey]);
  }

  // Causal Strengths (2–3 concrete positives observed)
  const strengthCandidates = [];

  if (essentialAccess >= 72 && wellbeing >= 74) {
    strengthCandidates.push({
      weight: wellbeing * 0.65 + essentialAccess * 0.35,
      text: `Sólido bienestar ciudadano (${Math.round(wellbeing)}/100) con ${Math.round(essentialAccess)}% de cobertura en bienes esenciales`
    });
  }
  if (employment >= 92 && strikeRate < 3.5) {
    strengthCandidates.push({
      weight: employment + (3.5 - strikeRate) * 2,
      text: `Mercado laboral estable con ${fmtNum(employment, 1)}% de empleo y baja conflictividad`
    });
  }
  if (socialCohesion >= 66 && giniIncome <= 0.36) {
    strengthCandidates.push({
      weight: socialCohesion + (0.42 - giniIncome) * 80,
      text: `Fuerte cohesión social (${Math.round(socialCohesion)}/100) y desigualdad contenida (Gini ${fmtNum(giniIncome, 2)})`
    });
  }
  if (rentBurden <= 28) {
    strengthCandidates.push({
      weight: 94 - rentBurden,
      text: `Vivienda asequible: el alquiler absorbe solo ${Math.round(rentBurden)}% del salario medio`
    });
  }
  if (fiscal >= 78 && publicArrears === 0) {
    strengthCandidates.push({
      weight: fiscal + 4,
      text: `Cuentas públicas saneadas con deuda controlada al ${Math.round(debtRatio)}% del PIB`
    });
  }
  if (financial >= 80 && banksStressedAvg < 0.5) {
    strengthCandidates.push({
      weight: financial,
      text: `Estabilidad financiera y monetaria (inflación ${fmtNum(inflEval, 1)}%, morosidad media ${fmtNum(bankNplRatio, 1)}%)`
    });
  }
  if (ecological >= 74 || cleanShare >= 42) {
    strengthCandidates.push({
      weight: ecological + cleanShare * 0.2,
      text: `Buen desempeño ecológico: ${Math.round(resources)}% de reservas restantes y ${Math.round(cleanShare)}% de energía limpia`
    });
  }
  if (realGdp >= 980 || innovation >= 45) {
    strengthCandidates.push({
      weight: clamp(realGdp / 14, 0, 92) + innovation * 0.3,
      text: `Motor productivo sólido: PIB real de ${Math.round(realGdp)} u./persona y ${companiesActive} empresas activas`
    });
  }

  strengthCandidates.sort((a, b) => b.weight - a.weight);
  const strengths = strengthCandidates.slice(0, 3).map(s => s.text);
  while (strengths.length < 2) {
    const fallbacks = [
      `Mantiene ${companiesActive} empresas operativas y cobertura esencial del ${Math.round(essentialAccess)}%.`,
      `Reservas naturales al ${Math.round(resources)}% con ${Math.round(cleanShare)}% de energía limpia.`
    ];
    const next = fallbacks[strengths.length];
    if (!strengths.includes(next)) strengths.push(next);
    else break;
  }

  // System-specific + context-aware conditionsForSuccess
  const sysId = getSystemId(system);
  let conditionsForSuccess = SYSTEM_CONDITIONS[sysId]
    || 'Requiere equilibrio entre solvencia fiscal, banca estable, cohesión social y transición ecológica.';
  if (minPillar < 42) {
    const worstKey = Object.entries(pillars).sort((a, b) => a[1] - b[1])[0][0];
    const fixHint = {
      fiscal: ' En este escenario, exige corregir el déficit y contener la deuda pública antes de que ahogue la inversión.',
      financial: ' En este escenario, necesita frenar la morosidad bancaria y estabilizar precios y divisa.',
      social: ' En este escenario, necesita aliviar el coste de vivienda, empleo o desigualdad para evitar fractura social.',
      ecological: ' En este escenario, exige acelerar energía limpia y proteger agua y materias primas críticas.',
      productive: ' En este escenario, requiere reactivar el tejido empresarial, la productividad y el abastecimiento.'
    };
    conditionsForSuccess = `${conditionsForSuccess}${fixHint[worstKey] || ''}`;
  }

  return {
    score,
    status,
    label,
    pillars,
    strengths,
    bottlenecks,
    conditionsForSuccess
  };
}

export async function runViabilityMatrix(options = {}) {
  const systems = Array.isArray(options.systems) && options.systems.length ? options.systems : SYSTEMS;
  const regimes = Array.isArray(options.regimes) && options.regimes.length ? options.regimes : VIABILITY_REGIMES;
  const years = Math.max(2, Math.min(40, Math.round(Number(options.years) || 15)));
  const totalQuarters = years * 4;
  const population = Math.max(120, Math.min(5000, Math.round(Number(options.population) || 400)));
  const firms = Math.max(15, Math.min(150, Math.round(Number(options.firms) || 30)));
  const seed = (Number(options.seed) >>> 0) || 20261104;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const signal = options.signal || null;

  const cells = {};
  const bestByRegime = {};
  const sysAccum = Object.fromEntries(systems.map(s => [s.id, {
    systemId: s.id,
    name: s.name,
    short: s.short,
    color: s.color,
    scores: [],
    viableCount: 0,
    tenseCount: 0,
    fragileCount: 0,
    failingCount: 0,
    pillarSums: { fiscal: 0, financial: 0, social: 0, ecological: 0, productive: 0 },
    bestRegime: null,
    worstRegime: null
  }]));

  const total = regimes.length * systems.length;
  let completed = 0;

  for (let rIdx = 0; rIdx < regimes.length; rIdx += 1) {
    if (signal && signal.aborted) {
      throw new DOMException('Análisis de viabilidad cancelado', 'AbortError');
    }
    const regime = regimes[rIdx];
    const archetype = getArchetype(regime.archetypeId || 'mature-industrial');
    const climateRisk = Number(
      (regime.initialOverrides && regime.initialOverrides.climateRisk) ?? archetype.profile.climateRisk
    );
    const regimeSeed = (seed + rIdx * 104729) >>> 0;
    const eventSeed = (regimeSeed + 9176) >>> 0;

    const events = makeEventSchedule(eventSeed, totalQuarters, climateRisk, regime.crisis || null);
    const baseWorld = createWorld({
      population,
      firms,
      seed: regimeSeed,
      archetypeId: archetype.id,
      initialOverrides: regime.initialOverrides || {}
    });

    let bestForRegime = null;

    for (let sIdx = 0; sIdx < systems.length; sIdx += 1) {
      if (signal && signal.aborted) {
        throw new DOMException('Análisis de viabilidad cancelado', 'AbortError');
      }
      const sys = systems[sIdx];
      const world = cloneWorld(baseWorld);
      const sim = simulateOne(world, sys, events, { years, population, firms, seed: regimeSeed });
      const diagnosis = diagnoseWorldViability(sim.final, sim.history, sys);

      const key = `${regime.id}::${sys.id}`;
      const f = sim.final || {};
      cells[key] = {
        key,
        regimeId: regime.id,
        systemId: sys.id,
        diagnosis,
        final: {
          realGdp: f.realGdp,
          wellbeing: f.wellbeing,
          employment: f.employment,
          unemployment: f.unemployment,
          debtRatio: f.debtRatio,
          inflation: f.inflation,
          giniIncome: f.giniIncome,
          rentBurden: f.rentBurden,
          bankNplRatio: f.bankNplRatio,
          banksStressed: f.banksStressed,
          resources: f.resources,
          cleanShare: f.cleanShare,
          emissions: f.emissions,
          socialCohesion: f.socialCohesion,
          strikeRate: f.strikeRate,
          companiesActive: f.companiesActive,
          essentialAccess: f.essentialAccess,
          fxRate: f.fxRate,
          publicArrears: f.publicArrears,
          automationRate: f.automationRate
        },
        chronicle: (sim.chronicle || []).slice(0, 5)
      };

      if (!bestForRegime || diagnosis.score > bestForRegime.score) {
        bestForRegime = {
          regimeId: regime.id,
          systemId: sys.id,
          systemName: sys.name,
          short: sys.short,
          color: sys.color,
          score: diagnosis.score,
          status: diagnosis.status,
          label: diagnosis.label
        };
      }

      const acc = sysAccum[sys.id];
      acc.scores.push(diagnosis.score);
      if (diagnosis.status === 'viable') acc.viableCount += 1;
      else if (diagnosis.status === 'tense') acc.tenseCount += 1;
      else if (diagnosis.status === 'fragile') acc.fragileCount += 1;
      else acc.failingCount += 1;
      for (const pKey of Object.keys(acc.pillarSums)) {
        acc.pillarSums[pKey] += diagnosis.pillars[pKey] || 0;
      }
      if (!acc.bestRegime || diagnosis.score > acc.bestRegime.score) {
        acc.bestRegime = { regimeId: regime.id, name: regime.name, score: diagnosis.score };
      }
      if (!acc.worstRegime || diagnosis.score < acc.worstRegime.score) {
        acc.worstRegime = { regimeId: regime.id, name: regime.name, score: diagnosis.score };
      }

      completed += 1;
      if (onProgress) {
        onProgress({
          completed,
          total,
          pct: Math.round((completed / total) * 100),
          regimeId: regime.id,
          regime: regime.name,
          systemId: sys.id,
          system: sys.name
        });
      }

      if (completed % 2 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }

    bestByRegime[regime.id] = bestForRegime;
  }

  const systemAverages = {};
  for (const sys of systems) {
    const acc = sysAccum[sys.id];
    const count = Math.max(1, acc.scores.length);
    const avgScore = Math.round(mean(acc.scores));
    let status = 'failing';
    let label = 'Riesgo de colapso';
    if (avgScore >= 72) {
      status = 'viable';
      label = 'Viable y próspero';
    } else if (avgScore >= 54) {
      status = 'tense';
      label = 'Viable con tensiones';
    } else if (avgScore >= 38) {
      status = 'fragile';
      label = 'Frágil';
    }
    systemAverages[sys.id] = {
      systemId: sys.id,
      name: sys.name,
      short: sys.short,
      color: sys.color,
      avgScore,
      status,
      label,
      viableCount: acc.viableCount,
      tenseCount: acc.tenseCount,
      fragileCount: acc.fragileCount,
      failingCount: acc.failingCount,
      totalRegimes: regimes.length,
      bestRegime: acc.bestRegime,
      worstRegime: acc.worstRegime,
      avgPillars: Object.fromEntries(
        Object.entries(acc.pillarSums).map(([k, v]) => [k, Math.round(v / count)])
      )
    };
  }

  return {
    createdAt: new Date().toISOString(),
    years,
    regimes,
    systems: systems.map(s => ({ id: s.id, name: s.name, short: s.short, color: s.color })),
    cells,
    bestByRegime,
    systemAverages
  };
}
