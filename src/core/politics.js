import { clamp } from './random.js';
import { pushGovernorNews } from './events.js';

export const GOVERNOR_CATALOG = [
  {
    id: 'tax_up', group: 'Fiscalidad', label: 'Subir impuestos (+3 pp)',
    desc: 'Aumenta ingresos fiscales y progresividad; reduce consumo privado a corto plazo.'
  },
  {
    id: 'tax_down', group: 'Fiscalidad', label: 'Bajar impuestos (-3 pp)',
    desc: 'Estimula renta disponible y empresas; eleva déficit si no recorta gasto.'
  },
  {
    id: 'rate_up', group: 'Banca y Moneda', label: 'Subir tipos (+100 pb)',
    desc: 'Enfría inflación y burbujas inmobiliarias; encarece hipotecas y crédito empresarial.'
  },
  {
    id: 'rate_down', group: 'Banca y Moneda', label: 'Bajar tipos (-100 pb)',
    desc: 'Reactiva inversión y crédito; puede recalentar vivienda e inflación.'
  },
  {
    id: 'public_housing', group: 'Vivienda y Social', label: 'Plan de vivienda pública',
    desc: 'Construye vivienda pública en regiones tensionadas con cargo al presupuesto.'
  },
  {
    id: 'emergency_aid', group: 'Vivienda y Social', label: 'Escudo social (4 trim.)',
    desc: 'Transferencia temporal a familias vulnerables para frenar malestar y pobreza.'
  },
  {
    id: 'price_cap', group: 'Vivienda y Social', label: 'Alternar tope a esenciales',
    desc: 'Contiene inflación básica a corto plazo, pero puede crear escasez si el margen cae.'
  },
  {
    id: 'rd_retrain', group: 'Innovación y Verde', label: 'Impulso I+D y formación',
    desc: 'Acelera productividad, educación y reconversión laboral ante la automatización.'
  },
  {
    id: 'green_push', group: 'Innovación y Verde', label: 'Plan de transición limpia',
    desc: 'Acelera energía renovable y reduce emisiones y dependencia de combustibles.'
  },
  {
    id: 'bank_bailout', group: 'Banca y Moneda', label: 'Rescate bancario de liquidez',
    desc: 'Recapitaliza bancos en estrés para evitar congelación del crédito (aumenta deuda).'
  },
  {
    id: 'tariff_up', group: 'Exterior', label: 'Subir aranceles (+4 pp)',
    desc: 'Protege industria local y reduce déficit comercial; encarece bienes importados.'
  },
  {
    id: 'tariff_down', group: 'Exterior', label: 'Abrir comercio (-4 pp)',
    desc: 'Abarata insumos importados y energía; expone industria local a competencia.'
  }
];

export function applyGovernorAction(world, actionId) {
  const dir = world.politics.activeDirectives;
  world.politics.governedByUser = true;
  let title = '';
  let detail = '';

  switch (actionId) {
    case 'tax_up':
      dir.taxDelta = clamp(dir.taxDelta + 0.03, -0.15, 0.20);
      title = 'Decreto fiscal: subida de impuestos (+3 pp)';
      detail = `Ajuste acumulado de fiscalidad: ${Math.round(dir.taxDelta * 100)} pp.`;
      break;
    case 'tax_down':
      dir.taxDelta = clamp(dir.taxDelta - 0.03, -0.15, 0.20);
      title = 'Decreto fiscal: recorte de impuestos (-3 pp)';
      detail = `Ajuste acumulado de fiscalidad: ${Math.round(dir.taxDelta * 100)} pp.`;
      break;
    case 'rate_up':
      dir.rateDelta = clamp(dir.rateDelta + 0.01, -0.04, 0.06);
      title = 'Política monetaria: subida de tipos (+100 pb)';
      detail = `Sesgo manual de tipos: ${(dir.rateDelta * 100).toFixed(1)}%.`;
      break;
    case 'rate_down':
      dir.rateDelta = clamp(dir.rateDelta - 0.01, -0.04, 0.06);
      title = 'Política monetaria: bajada de tipos (-100 pb)';
      detail = `Sesgo manual de tipos: ${(dir.rateDelta * 100).toFixed(1)}%.`;
      break;
    case 'public_housing':
      dir.publicHousingBoost = clamp(dir.publicHousingBoost + 0.25, 0, 1.0);
      title = 'Lanzado plan extraordinario de vivienda pública';
      detail = 'Se amplía la inversión pública en construcción residencial en regiones tensionadas.';
      break;
    case 'emergency_aid':
      dir.emergencyAidQuarters = 4;
      title = 'Activado escudo social de emergencia (4 trimestres)';
      detail = 'Transferencias directas a desempleados y hogares con menor cobertura.';
      break;
    case 'price_cap':
      dir.priceCapEssential = !dir.priceCapEssential;
      title = dir.priceCapEssential ? 'Activado tope temporal a bienes esenciales' : 'Levantado tope temporal a bienes esenciales';
      detail = dir.priceCapEssential ? 'Limita subidas de precios en alimentación y energía.' : 'Los precios esenciales vuelven a la regla del sistema.';
      break;
    case 'rd_retrain':
      dir.rdBoost = clamp(dir.rdBoost + 0.25, 0, 1.0);
      title = 'Plan nacional de I+D y reconversión laboral';
      detail = 'Mayor inversión pública en formación, universidades y absorción tecnológica.';
      break;
    case 'green_push':
      dir.greenBoost = clamp(dir.greenBoost + 0.25, 0, 1.0);
      title = 'Plan acelerado de transición energética limpia';
      detail = 'Aumentan las subvenciones verdes para descarbonizar generación y transporte.';
      break;
    case 'bank_bailout':
      dir.bankBailoutPending = true;
      title = 'Aprobado paquete de recapitalización bancaria';
      detail = 'El Tesoro inyectará capital en entidades en estrés en el próximo cierre financiero.';
      break;
    case 'tariff_up':
      dir.tariffDelta = clamp(dir.tariffDelta + 0.04, -0.10, 0.25);
      title = 'Política comercial: aumento de aranceles (+4 pp)';
      detail = `Ajuste arancelario acumulado: ${Math.round(dir.tariffDelta * 100)} pp.`;
      break;
    case 'tariff_down':
      dir.tariffDelta = clamp(dir.tariffDelta - 0.04, -0.10, 0.25);
      title = 'Política comercial: reducción de aranceles (-4 pp)';
      detail = `Ajuste arancelario acumulado: ${Math.round(dir.tariffDelta * 100)} pp.`;
      break;
    default:
      return;
  }

  world.politics.governorActions.unshift({
    quarter: world.quarter,
    actionId,
    title
  });
  if (world.politics.governorActions.length > 30) world.politics.governorActions.length = 30;
  pushGovernorNews(world, title, detail);
}

export function stepPolitics(world, system, basePolicy, prevMetrics, rng) {
  const rules = system.rules;
  const politics = world.politics;
  const dir = politics.activeDirectives;

  // Decay temporary governor boosts gradually so policies require sustained governance
  if (dir.emergencyAidQuarters > 0) dir.emergencyAidQuarters -= 1;
  dir.publicHousingBoost = Math.max(0, dir.publicHousingBoost - 0.03);
  dir.rdBoost = Math.max(0, dir.rdBoost - 0.02);
  dir.greenBoost = Math.max(0, dir.greenBoost - 0.02);

  // Average satisfaction & economic grievances
  const avgSatisfaction = world.households.reduce((s, h) => s + h.satisfaction, 0) / Math.max(1, world.households.length);
  const unemployment = prevMetrics ? prevMetrics.unemployment / 100 : 0.06;
  const inflation = prevMetrics ? prevMetrics.inflation : 2.0;
  const gini = prevMetrics ? prevMetrics.giniIncome : 0.34;
  const essentialGap = prevMetrics ? Math.max(0, (92 - prevMetrics.essentialAccess) / 100) : 0.05;

  // Market concentration / regulatory capture drift
  const aliveFirms = world.companies.filter(c => c.alive);
  const avgFirmsPerSector = aliveFirms.length / 10;
  const concentrationPressure = clamp((4.5 - avgFirmsPerSector) * 0.012, 0, 0.03) * (1 - rules.antitrustStrength);
  const bureaucraticDrift = rules.ownershipModel === 'state-planned' ? 0.005 * (1 - basePolicy.infoQuality) : 0;
  const transparencyCorrection = rules.democraticFeedback ? 0.003 * politics.legitimacy : 0.001;
  politics.corruption = clamp(politics.corruption + concentrationPressure + bureaucraticDrift - transparencyCorrection, 0.03, 0.58);
  politics.institutionalEfficiency = clamp(0.95 - politics.corruption * 0.72 + (politics.legitimacy - 0.5) * 0.18, 0.35, 0.98);

  // Legitimacy and social unrest
  const legitimacyTarget = clamp(
    avgSatisfaction * 0.65 + (1 - unemployment * 2.2) * 0.20 + (1 - Math.max(0, inflation - 4) * 0.03) * 0.15 - essentialGap * 0.55 - politics.corruption * 0.25,
    0.12, 0.96
  );
  politics.legitimacy = clamp(politics.legitimacy * 0.84 + legitimacyTarget * 0.16, 0.10, 0.98);

  const cohesionTarget = clamp(
    (1 - gini * 0.85) * 0.50 + politics.legitimacy * 0.35 + (rules.ownershipModel === 'cooperative' ? 0.12 : 0) - unemployment * 0.8,
    0.12, 0.96
  );
  politics.socialCohesion = clamp(politics.socialCohesion * 0.86 + cohesionTarget * 0.14, 0.10, 0.98);

  const unrestTarget = clamp(
    Math.max(0, 0.56 - avgSatisfaction) * 1.15 + Math.max(0, unemployment - 0.08) * 1.6 + Math.max(0, inflation - 7) * 0.02 + essentialGap * 1.1 - politics.socialCohesion * 0.30,
    0.01, 0.85
  );
  politics.unrest = clamp(politics.unrest * 0.75 + unrestTarget * 0.25, 0.01, 0.88);

  // Strike rate emerges from unrest + union freedom (or underground productivity slowdown in authoritarian planning)
  const strikeRate = clamp(
    Math.max(0, politics.unrest - 0.18) * (0.28 + rules.unionFreedom * 0.62),
    0, 0.35
  );
  politics.strikeRate = strikeRate;

  // Regional unrest
  for (const r of world.regions) {
    const rentBurden = r.rentPrice / Math.max(40, r.avgWage);
    r.unrest = clamp(politics.unrest * 0.65 + Math.max(0, r.unemployment - 0.07) * 1.2 + Math.max(0, rentBurden - 0.34) * 0.8, 0.01, 0.90);
  }

  // Endogenous institutional autopilot (elections / reforms) when NOT overridden by user Governor
  let electionResult = null;
  politics.electionCountdown -= 1;
  if (politics.electionCountdown <= 0) {
    politics.electionCountdown = rules.electionCycleQuarters || 16;
    if (!politics.governedByUser) {
      const dyn = politics.dynamicPolicy;
      if (rules.democraticFeedback) {
        // Voters respond organically to inequality/unemployment vs debt/inflation
        const socialDemand = (gini - 0.33) * 1.8 + (unemployment - 0.07) * 2.4 + essentialGap * 1.5;
        const fiscalDemand = ((prevMetrics ? prevMetrics.debtRatio : 60) - 95) * 0.008 + (inflation - 5) * 0.04;
        const shift = clamp(socialDemand - fiscalDemand + (rng.next() - 0.5) * 0.10, -0.35, 0.35);
        politics.rulingLean = clamp(politics.rulingLean * 0.5 - shift, -1, 1);
        const taxShift = clamp(-politics.rulingLean * 0.045, -0.06, 0.06);
        const guarShift = clamp(-politics.rulingLean * 0.07, -0.08, 0.08);
        dyn.tax = clamp(basePolicy.tax + taxShift, 0.04, 0.55);
        dyn.guarantee = clamp(basePolicy.guarantee + guarShift, 0.04, 0.92);
        electionResult = {
          title: politics.rulingLean < -0.15
            ? 'Ciclo electoral: giro hacia mayor protección social'
            : politics.rulingLean > 0.15
              ? 'Ciclo electoral: giro hacia disciplina fiscal y estímulo de mercado'
              : 'Ciclo electoral: continuidad institucional moderada',
          detail: `Legitimidad ${Math.round(politics.legitimacy * 100)}%, paro ${(unemployment * 100).toFixed(1)}%, inflación ${inflation.toFixed(1)}%.`
        };
      } else {
        // Central planner recalibrates priorities after 5-year review
        const infoGain = clamp((world.technology - 1) * 0.03 - politics.corruption * 0.05, -0.04, 0.04);
        dyn.infoQuality = clamp((dyn.infoQuality ?? basePolicy.infoQuality) + infoGain, 0.40, 0.96);
        electionResult = {
          title: 'Revisión quinquenal del plan central',
          detail: `Se ajustan coeficientes de planificación y calidad informativa (${Math.round((dyn.infoQuality ?? basePolicy.infoQuality) * 100)}%).`
        };
      }
    }
  }

  // Merge active policy (system base + endogenous autopilot + user governor directives)
  const effectivePolicy = {
    ...basePolicy,
    ...politics.dynamicPolicy
  };
  effectivePolicy.tax = clamp(effectivePolicy.tax + dir.taxDelta, 0.02, 0.65);
  effectivePolicy.corporateTax = clamp(effectivePolicy.corporateTax + dir.taxDelta * 0.8, 0.0, 0.55);
  effectivePolicy.tariffRate = clamp((effectivePolicy.tariffRate || 0.05) + dir.tariffDelta, 0.0, 0.45);
  effectivePolicy.cleanInvestment = clamp(effectivePolicy.cleanInvestment + dir.greenBoost * 0.18, 0.05, 0.85);
  effectivePolicy.guarantee = clamp(effectivePolicy.guarantee + (dir.emergencyAidQuarters > 0 ? 0.10 : 0), 0.04, 0.96);

  return { effectivePolicy, electionResult };
}
