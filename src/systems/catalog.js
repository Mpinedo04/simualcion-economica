export const SYSTEMS = [
  {
    id: 'free-market',
    name: 'Mercado libre',
    short: 'MERCADO',
    color: '#f3a05b',
    icon: '↗',
    premise: 'Propiedad privada, banca privada desregulada, precios y salarios libres, mínima fiscalidad e intervención pública.',
    strengths: 'Alta creación de startups, velocidad de innovación y flexibilidad productiva.',
    vulnerabilities: 'Burbujas de crédito y vivienda, concentración monopolística, vulnerabilidad en salud/pensiones y conflictividad por desigualdad.',
    parameters: {
      tax: 0.12,
      corporateTax: 0.14,
      guarantee: 0.08,
      reinvest: 0.56,
      publicOwnership: 0.07,
      coordination: 0.46,
      infoQuality: 0.66,
      autonomy: 0.95,
      marketStrength: 0.96,
      transfer: 0.03,
      unemploymentBenefit: 0.08,
      pensionGenerosity: 0.16,
      competition: 0.84,
      cleanInvestment: 0.12,
      profitToWorkers: 0.05,
      publicHealthEd: 0.18,
      tariffRate: 0.03
    },
    rules: {
      ownershipModel: 'private',
      bankingModel: 'private-deregulated',
      pricingMechanism: 'free',
      housingPolicy: 'private-market',
      laborRegime: 'flexible',
      entryMechanism: 'private-startups',
      plannerType: 'none',
      antitrustStrength: 0.20,
      bailoutPolicy: 'none',
      creditRiskAppetite: 1.25,
      capitalControls: 0.04,
      unionFreedom: 0.55,
      electionCycleQuarters: 16,
      democraticFeedback: true,
      automationIncentive: 1.28,
      retrainingSupport: 0.14,
      publicHousingTarget: 0.03,
      rentControl: 0.0
    }
  },
  {
    id: 'welfare-market',
    name: 'Mercado con bienestar',
    short: 'BIENESTAR',
    color: '#6fc8b4',
    icon: '◉',
    premise: 'Economía privada regulada con impuestos progresivos, sanidad y educación universales, pensiones y banco central activo.',
    strengths: 'Estabilidad social, cobertura de salud/educación, amortiguadores fiscales automáticos y control antimonopolio.',
    vulnerabilities: 'Presión fiscal creciente con el envejecimiento demográfico, deuda pública en recesiones largas y costes laborales más rígidos.',
    parameters: {
      tax: 0.29,
      corporateTax: 0.24,
      guarantee: 0.52,
      reinvest: 0.52,
      publicOwnership: 0.20,
      coordination: 0.68,
      infoQuality: 0.76,
      autonomy: 0.78,
      marketStrength: 0.85,
      transfer: 0.11,
      unemploymentBenefit: 0.45,
      pensionGenerosity: 0.56,
      competition: 0.80,
      cleanInvestment: 0.28,
      profitToWorkers: 0.10,
      publicHealthEd: 0.78,
      tariffRate: 0.07
    },
    rules: {
      ownershipModel: 'mixed',
      bankingModel: 'regulated-central-bank',
      pricingMechanism: 'regulated-market',
      housingPolicy: 'social-mix',
      laborRegime: 'bargained',
      entryMechanism: 'regulated-startups',
      plannerType: 'indicative',
      antitrustStrength: 0.78,
      bailoutPolicy: 'conditional',
      creditRiskAppetite: 0.90,
      capitalControls: 0.16,
      unionFreedom: 0.88,
      electionCycleQuarters: 16,
      democraticFeedback: true,
      automationIncentive: 1.06,
      retrainingSupport: 0.68,
      publicHousingTarget: 0.22,
      rentControl: 0.28
    }
  },
  {
    id: 'ai-planning',
    name: 'Planificación central IA',
    short: 'PLAN IA',
    color: '#8e91f1',
    icon: '⌘',
    premise: 'Propiedad pública productiva y asignación algorítmica iterativa de balances materiales, vivienda y empleo.',
    strengths: 'Ausencia de burbujas financieras privadas, prioridad a necesidades esenciales, movilización rápida en transición energética y pleno empleo formal.',
    vulnerabilities: 'Fricción informativa en preferencias discretas, menor emprendimiento espontáneo, riesgo de rigidez burocrática o cuellos de botella en shocks de información.',
    parameters: {
      tax: 0.06,
      corporateTax: 0.0,
      guarantee: 0.82,
      reinvest: 0.74,
      publicOwnership: 0.94,
      coordination: 0.86,
      infoQuality: 0.72,
      autonomy: 0.24,
      marketStrength: 0.20,
      transfer: 0.14,
      unemploymentBenefit: 0.65,
      pensionGenerosity: 0.62,
      competition: 0.22,
      cleanInvestment: 0.36,
      profitToWorkers: 0.14,
      publicHealthEd: 0.92,
      tariffRate: 0.14
    },
    rules: {
      ownershipModel: 'state-planned',
      bankingModel: 'state-credit',
      pricingMechanism: 'material-plan',
      housingPolicy: 'universal-public',
      laborRegime: 'guaranteed-assigned',
      entryMechanism: 'state-directives',
      plannerType: 'material-balance-ai',
      antitrustStrength: 0.95,
      bailoutPolicy: 'absorptive',
      creditRiskAppetite: 0.65,
      capitalControls: 0.78,
      unionFreedom: 0.26,
      electionCycleQuarters: 20,
      democraticFeedback: false,
      automationIncentive: 1.12,
      retrainingSupport: 0.80,
      publicHousingTarget: 0.82,
      rentControl: 0.85
    }
  },
  {
    id: 'market-socialism',
    name: 'Socialismo de mercado',
    short: 'SOC. MERCADO',
    color: '#64a8e5',
    icon: '◇',
    premise: 'Fondos públicos/sociales financian el capital productivo mientras empresas autónomas compiten con precios libres y reparten dividendos.',
    strengths: 'Combina señales de precios competitivas con menor concentración patrimonial y dividendo social financiado por beneficios empresariales.',
    vulnerabilities: 'Menor atracción de capital especulativo externo, tensión entre rentabilidad comercial y objetivos sociales, riesgo de politización del fondo de inversión.',
    parameters: {
      tax: 0.16,
      corporateTax: 0.18,
      guarantee: 0.42,
      reinvest: 0.60,
      publicOwnership: 0.68,
      coordination: 0.70,
      infoQuality: 0.75,
      autonomy: 0.76,
      marketStrength: 0.82,
      transfer: 0.10,
      unemploymentBenefit: 0.34,
      pensionGenerosity: 0.48,
      competition: 0.78,
      cleanInvestment: 0.27,
      profitToWorkers: 0.24,
      publicHealthEd: 0.70,
      tariffRate: 0.08
    },
    rules: {
      ownershipModel: 'social-fund',
      bankingModel: 'public-commercial',
      pricingMechanism: 'competitive-social',
      housingPolicy: 'municipal-regulated',
      laborRegime: 'worker-stake',
      entryMechanism: 'social-fund-grants',
      plannerType: 'fund-allocation',
      antitrustStrength: 0.82,
      bailoutPolicy: 'selective',
      creditRiskAppetite: 0.85,
      capitalControls: 0.32,
      unionFreedom: 0.82,
      electionCycleQuarters: 16,
      democraticFeedback: true,
      automationIncentive: 1.02,
      retrainingSupport: 0.60,
      publicHousingTarget: 0.38,
      rentControl: 0.35
    }
  },
  {
    id: 'polycentric',
    name: 'Coordinación policéntrica',
    short: 'POLICÉNTRICA',
    color: '#c0a2e7',
    icon: '❖',
    premise: 'Cooperativas autogestionadas, banca cooperativa y gestión comunitaria regional de agua, energía y suelo.',
    strengths: 'Alta cohesión social, gestión sostenible de recursos comunes locales, baja desigualdad salarial y fuerte resiliencia regional.',
    vulnerabilities: 'Fricción en coordinación interregional de grandes infraestructuras, menor escala de capital riesgo para saltos tecnológicos intensivos.',
    parameters: {
      tax: 0.18,
      corporateTax: 0.14,
      guarantee: 0.44,
      reinvest: 0.58,
      publicOwnership: 0.34,
      coordination: 0.74,
      infoQuality: 0.70,
      autonomy: 0.88,
      marketStrength: 0.68,
      transfer: 0.09,
      unemploymentBenefit: 0.32,
      pensionGenerosity: 0.46,
      competition: 0.72,
      cleanInvestment: 0.30,
      profitToWorkers: 0.38,
      publicHealthEd: 0.66,
      tariffRate: 0.08
    },
    rules: {
      ownershipModel: 'cooperative',
      bankingModel: 'credit-unions',
      pricingMechanism: 'negotiated-local',
      housingPolicy: 'coop-land-trust',
      laborRegime: 'self-managed',
      entryMechanism: 'community-coops',
      plannerType: 'regional-commons',
      antitrustStrength: 0.84,
      bailoutPolicy: 'mutual',
      creditRiskAppetite: 0.76,
      capitalControls: 0.24,
      unionFreedom: 0.94,
      electionCycleQuarters: 12,
      democraticFeedback: true,
      automationIncentive: 0.92,
      retrainingSupport: 0.64,
      publicHousingTarget: 0.44,
      rentControl: 0.45
    }
  },
  {
    id: 'ecpi',
    name: 'ECPI',
    short: 'ECPI',
    color: '#d8d078',
    icon: '✳',
    premise: 'Piso universal garantizado en vivienda básica, energía, sanidad y educación + sector privado competitivo y libre en bienes discrecionales e innovación.',
    strengths: 'Protege contra la exclusión básica sin asfixiar startups privadas ni precios competitivos en sectores no esenciales.',
    vulnerabilities: 'Exige financiación sólida del piso universal y coordinación delicada en la frontera entre sectores esenciales públicos y mercados privados.',
    parameters: {
      tax: 0.23,
      corporateTax: 0.21,
      guarantee: 0.68,
      reinvest: 0.63,
      publicOwnership: 0.52,
      coordination: 0.78,
      infoQuality: 0.78,
      autonomy: 0.80,
      marketStrength: 0.78,
      transfer: 0.10,
      unemploymentBenefit: 0.42,
      pensionGenerosity: 0.54,
      competition: 0.82,
      cleanInvestment: 0.36,
      profitToWorkers: 0.18,
      publicHealthEd: 0.88,
      tariffRate: 0.06
    },
    rules: {
      ownershipModel: 'hybrid-essentials',
      bankingModel: 'dual-regulated',
      pricingMechanism: 'essential-capped-free-discretionary',
      housingPolicy: 'universal-basic-plus-private',
      laborRegime: 'protected-flex',
      entryMechanism: 'public-essential-private-rest',
      plannerType: 'essential-guarantee',
      antitrustStrength: 0.80,
      bailoutPolicy: 'conditional',
      creditRiskAppetite: 0.88,
      capitalControls: 0.18,
      unionFreedom: 0.84,
      electionCycleQuarters: 16,
      democraticFeedback: true,
      automationIncentive: 1.14,
      retrainingSupport: 0.76,
      publicHousingTarget: 0.56,
      rentControl: 0.40
    }
  }
];

export const SECTORS = [
  {
    id: 'food', name: 'Alimentación', short: 'Alimentos',
    base: 8.75, essential: true, tier: 1, labor: 3.6, maxAuto: 0.72,
    tradable: true, worldPrice: 10.2, color: '#e2b66c',
    needs: { water: 0.20, land: 0.075, electricity: 0.08 },
    ioInputs: { 1: 0.06, 5: 0.04 }
  },
  {
    id: 'energy', name: 'Energía y electricidad', short: 'Energía',
    base: 6.50, essential: true, tier: 1, labor: 2.8, maxAuto: 0.86,
    tradable: true, worldPrice: 10.5, color: '#f1a865',
    needs: { fuel: 0.038, copper: 0.003 },
    ioInputs: { 3: 0.03 }
  },
  {
    id: 'housing', name: 'Construcción y vivienda', short: 'Vivienda',
    base: 2.00, essential: true, tier: 1, labor: 11.2, maxAuto: 0.54,
    tradable: false, worldPrice: 10.0, color: '#c79768',
    needs: { steel: 0.11, copper: 0.018, electricity: 0.07, land: 0.022 },
    ioInputs: { 1: 0.05, 3: 0.08, 5: 0.04 }
  },
  {
    id: 'industry', name: 'Industria pesada', short: 'Industria',
    base: 3.50, essential: false, tier: 3, labor: 9.2, maxAuto: 0.88,
    tradable: true, worldPrice: 10.0, color: '#9aa9be',
    needs: { steel: 0.085, aluminum: 0.055, copper: 0.045, electricity: 0.11 },
    ioInputs: { 1: 0.09, 4: 0.03, 5: 0.05 }
  },
  {
    id: 'electronics', name: 'Electrónica y hardware', short: 'Electrónica',
    base: 1.60, essential: false, tier: 3, labor: 9.0, maxAuto: 0.84,
    tradable: true, worldPrice: 10.4, color: '#83b5de',
    needs: { silicon: 0.075, copper: 0.038, electricity: 0.075 },
    ioInputs: { 1: 0.06, 3: 0.04, 8: 0.03 }
  },
  {
    id: 'transport', name: 'Transporte y logística', short: 'Transporte',
    base: 2.50, essential: true, tier: 2, labor: 7.5, maxAuto: 0.78,
    tradable: false, worldPrice: 10.0, color: '#d88475',
    needs: { fuel: 0.072, steel: 0.025, electricity: 0.048 },
    ioInputs: { 1: 0.06, 3: 0.03 }
  },
  {
    id: 'health', name: 'Sanidad y cuidados', short: 'Sanidad',
    base: 1.85, essential: true, tier: 1, labor: 14.8, maxAuto: 0.42,
    tradable: false, worldPrice: 10.0, color: '#71c6af',
    needs: { water: 0.028, electricity: 0.038 },
    ioInputs: { 4: 0.02, 8: 0.02 }
  },
  {
    id: 'education', name: 'Educación e investigación', short: 'Educación',
    base: 1.55, essential: true, tier: 2, labor: 13.0, maxAuto: 0.46,
    tradable: false, worldPrice: 10.0, color: '#aaa1e7',
    needs: { electricity: 0.03 },
    ioInputs: { 8: 0.03 }
  },
  {
    id: 'digital', name: 'Servicios digitales e IA', short: 'Digital',
    base: 1.45, essential: false, tier: 3, labor: 7.2, maxAuto: 0.90,
    tradable: true, worldPrice: 10.3, color: '#78a6db',
    needs: { silicon: 0.028, copper: 0.018, electricity: 0.065 },
    ioInputs: { 1: 0.06, 4: 0.05 }
  },
  {
    id: 'public', name: 'Servicios públicos y agua', short: 'Servicios',
    base: 2.00, essential: true, tier: 1, labor: 15.5, maxAuto: 0.50,
    tradable: false, worldPrice: 10.0, color: '#6eb8ad',
    needs: { water: 0.048, electricity: 0.038, land: 0.01 },
    ioInputs: { 1: 0.04, 3: 0.02 }
  }
];

export const RESOURCES = [
  { id: 'electricity', name: 'Electricidad', unit: 'u/trimestre', finite: false, type: 'Flujo' },
  { id: 'water', name: 'Agua', unit: 'unidades', finite: true, type: 'Regenerable' },
  { id: 'food', name: 'Alimentos', unit: 'u/trimestre', finite: false, type: 'Producción' },
  { id: 'steel', name: 'Acero', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'aluminum', name: 'Aluminio', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'copper', name: 'Cobre', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'fuel', name: 'Combustibles', unit: 'unidades', finite: true, type: 'No renovable' },
  { id: 'silicon', name: 'Silicio y componentes', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'land', name: 'Suelo e infraestructura', unit: 'unidades', finite: true, type: 'Finito' },
  { id: 'labor', name: 'Trabajo humano', unit: 'horas/trimestre', finite: false, type: 'Capacidad viva' }
];

export const RESOURCE_KEYS = ['water', 'steel', 'aluminum', 'copper', 'fuel', 'silicon', 'land'];
export const RESOURCE_COST = { water: 0.42, steel: 1.15, aluminum: 1.05, copper: 1.38, fuel: 1.12, silicon: 1.52, land: 0.38 };

export function getPolicy(system, overrides = {}, plannerMode = 'imperfect', dynamicPolicy = null) {
  const base = system.parameters;
  const saved = (overrides && overrides[system.id]) || {};
  const dyn = dynamicPolicy || {};
  const policy = { ...base, ...saved, ...dyn };
  if (system.id === 'ai-planning') {
    policy.infoQuality = plannerMode === 'perfect' ? 1 : Number(dyn.infoQuality ?? saved.infoQuality ?? base.infoQuality ?? 0.72);
  }
  return policy;
}
