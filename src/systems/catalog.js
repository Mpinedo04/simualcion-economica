export const SYSTEMS = [
  {
    id: 'free-market', name: 'Mercado libre', short: 'MERCADO', color: '#f3a05b', icon: '↗',
    premise: 'Propiedad privada, precios descentralizados y protección social reducida.',
    parameters: { tax: 0.08, guarantee: 0.08, reinvest: 0.55, publicOwnership: 0.08, coordination: 0.54, infoQuality: 0.62, autonomy: 0.92, marketStrength: 0.96, transfer: 0.035, unemploymentBenefit: 0.02, competition: 0.88, cleanInvestment: 0.12, profitToWorkers: 0.06 }
  },
  {
    id: 'welfare-market', name: 'Mercado con bienestar', short: 'BIENESTAR', color: '#6fc8b4', icon: '◉',
    premise: 'Mercados privados junto a fiscalidad progresiva, transferencias y servicios públicos.',
    parameters: { tax: 0.27, guarantee: 0.48, reinvest: 0.51, publicOwnership: 0.19, coordination: 0.66, infoQuality: 0.73, autonomy: 0.78, marketStrength: 0.87, transfer: 0.16, unemploymentBenefit: 0.24, competition: 0.78, cleanInvestment: 0.24, profitToWorkers: 0.12 }
  },
  {
    id: 'ai-planning', name: 'Planificación central IA', short: 'PLAN IA', color: '#8e91f1', icon: '⌘',
    premise: 'Propiedad colectiva y objetivos de producción coordinados centralmente.',
    parameters: { tax: 0.02, guarantee: 0.76, reinvest: 0.78, publicOwnership: 0.96, coordination: 0.77, infoQuality: 0.70, autonomy: 0.22, marketStrength: 0.20, transfer: 0.14, unemploymentBenefit: 0.35, competition: 0.20, cleanInvestment: 0.31, profitToWorkers: 0.16 }
  },
  {
    id: 'market-socialism', name: 'Socialismo de mercado', short: 'SOC. MERCADO', color: '#64a8e5', icon: '◇',
    premise: 'Activos sociales, empresas autónomas y precios competitivos.',
    parameters: { tax: 0.12, guarantee: 0.32, reinvest: 0.59, publicOwnership: 0.66, coordination: 0.69, infoQuality: 0.72, autonomy: 0.76, marketStrength: 0.82, transfer: 0.12, unemploymentBenefit: 0.12, competition: 0.77, cleanInvestment: 0.25, profitToWorkers: 0.23 }
  },
  {
    id: 'polycentric', name: 'Coordinación policéntrica', short: 'POLICÉNTRICA', color: '#c0a2e7', icon: '⌘',
    premise: 'Cooperativas, comunidades y empresas coordinan decisiones locales.',
    parameters: { tax: 0.16, guarantee: 0.36, reinvest: 0.56, publicOwnership: 0.34, coordination: 0.71, infoQuality: 0.65, autonomy: 0.86, marketStrength: 0.68, transfer: 0.10, unemploymentBenefit: 0.18, competition: 0.69, cleanInvestment: 0.23, profitToWorkers: 0.30 }
  },
  {
    id: 'ecpi', name: 'ECPI', short: 'ECPI', color: '#d8d078', icon: '✳',
    premise: 'Infraestructura pública, necesidades esenciales garantizadas y mercados discrecionales.',
    parameters: { tax: 0.20, guarantee: 0.62, reinvest: 0.63, publicOwnership: 0.61, coordination: 0.76, infoQuality: 0.76, autonomy: 0.73, marketStrength: 0.73, transfer: 0.13, unemploymentBenefit: 0.25, competition: 0.72, cleanInvestment: 0.35, profitToWorkers: 0.21 }
  }
];

export const SECTORS = [
  { id: 'food', name: 'Alimentación', short: 'Alimentos', base: 35, essential: true, labor: 4, color: '#e2b66c', needs: { water: 0.22, land: 0.08, electricity: 0.10 } },
  { id: 'energy', name: 'Energía y electricidad', short: 'Energía', base: 26, essential: true, labor: 3, color: '#f1a865', needs: { fuel: 0.04, copper: 0.003 } },
  { id: 'housing', name: 'Construcción y vivienda', short: 'Vivienda', base: 8, essential: true, labor: 12, color: '#c79768', needs: { steel: 0.12, copper: 0.02, electricity: 0.08, land: 0.02 } },
  { id: 'industry', name: 'Industria pesada', short: 'Industria', base: 14, essential: false, labor: 10, color: '#9aa9be', needs: { steel: 0.09, aluminum: 0.06, copper: 0.05, electricity: 0.12 } },
  { id: 'electronics', name: 'Electrónica', short: 'Electrónica', base: 6, essential: false, labor: 10, color: '#83b5de', needs: { silicon: 0.08, copper: 0.04, electricity: 0.08 } },
  { id: 'transport', name: 'Transporte y logística', short: 'Transporte', base: 10, essential: true, labor: 8, color: '#d88475', needs: { fuel: 0.08, steel: 0.03, electricity: 0.05 } },
  { id: 'health', name: 'Sanidad', short: 'Sanidad', base: 7, essential: true, labor: 16, color: '#71c6af', needs: { water: 0.03, electricity: 0.04 } },
  { id: 'education', name: 'Educación', short: 'Educación', base: 6, essential: true, labor: 14, color: '#aaa1e7', needs: { electricity: 0.03 } },
  { id: 'digital', name: 'Servicios digitales', short: 'Digital', base: 5, essential: true, labor: 8, color: '#78a6db', needs: { silicon: 0.03, copper: 0.02, electricity: 0.06 } },
  { id: 'public', name: 'Servicios públicos y agua', short: 'Servicios', base: 8, essential: true, labor: 18, color: '#6eb8ad', needs: { water: 0.05, electricity: 0.04, land: 0.01 } }
];

export const RESOURCES = [
  { id: 'electricity', name: 'Electricidad', unit: 'unidades/año', finite: false, type: 'Flujo' },
  { id: 'water', name: 'Agua', unit: 'unidades', finite: true, type: 'Regenerable' },
  { id: 'food', name: 'Alimentos', unit: 'unidades/año', finite: false, type: 'Producción' },
  { id: 'steel', name: 'Acero', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'aluminum', name: 'Aluminio', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'copper', name: 'Cobre', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'fuel', name: 'Combustibles', unit: 'unidades', finite: true, type: 'No renovable' },
  { id: 'silicon', name: 'Silicio y componentes', unit: 'unidades', finite: true, type: 'Reciclable' },
  { id: 'land', name: 'Suelo e infraestructura', unit: 'unidades', finite: true, type: 'Finito' },
  { id: 'labor', name: 'Trabajo humano', unit: 'horas/año', finite: false, type: 'Capacidad anual' }
];

export const RESOURCE_COST = { water: 0.42, steel: 1.15, aluminum: 1.05, copper: 1.38, fuel: 1.12, silicon: 1.52, land: 0.38 };

export function getPolicy(system, overrides, plannerMode) {
  const base = system.parameters;
  const saved = (overrides && overrides[system.id]) || {};
  const policy = { ...base, ...saved };
  if (system.id === 'ai-planning') policy.infoQuality = plannerMode === 'perfect' ? 1 : Number(saved.infoQuality ?? 0.68);
  return policy;
}
