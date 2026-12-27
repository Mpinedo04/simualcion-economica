export const REGIONS = [
  {
    id: 'metro',
    index: 0,
    name: 'Metrópoli Central',
    short: 'Metrópoli',
    role: 'Servicios, finanzas y núcleo urbano',
    x: 0.49,
    y: 0.46,
    popShare: 0.30,
    isPort: false,
    specialtySectors: [2, 6, 7, 8, 9],
    resourceShare: { water: 0.14, steel: 0.08, aluminum: 0.10, copper: 0.08, fuel: 0.06, silicon: 0.14, land: 0.10 },
    housingPressure: 1.24,
    climateExposure: 0.75,
    color: '#78a6db'
  },
  {
    id: 'valley',
    index: 1,
    name: 'Valle Agrícola',
    short: 'Valle',
    role: 'Alimentación, cuencas hídricas y suelo fértil',
    x: 0.20,
    y: 0.33,
    popShare: 0.18,
    isPort: false,
    specialtySectors: [0, 9],
    resourceShare: { water: 0.38, steel: 0.06, aluminum: 0.06, copper: 0.08, fuel: 0.06, silicon: 0.06, land: 0.38 },
    housingPressure: 0.84,
    climateExposure: 1.45,
    color: '#9ec97f'
  },
  {
    id: 'industrial',
    index: 2,
    name: 'Cinturón Industrial',
    short: 'Industrial',
    role: 'Manufactura pesada, metalurgia y logística',
    x: 0.25,
    y: 0.72,
    popShare: 0.20,
    isPort: false,
    specialtySectors: [2, 3, 5],
    resourceShare: { water: 0.18, steel: 0.46, aluminum: 0.42, copper: 0.36, fuel: 0.20, silicon: 0.14, land: 0.20 },
    housingPressure: 0.96,
    climateExposure: 0.90,
    color: '#d4a36a'
  },
  {
    id: 'coast',
    index: 3,
    name: 'Costa Energética y Puerto',
    short: 'Costa/Puerto',
    role: 'Generación energética, combustible y comercio exterior',
    x: 0.78,
    y: 0.69,
    popShare: 0.16,
    isPort: true,
    specialtySectors: [1, 5],
    resourceShare: { water: 0.16, steel: 0.22, aluminum: 0.20, copper: 0.22, fuel: 0.58, silicon: 0.16, land: 0.16 },
    housingPressure: 1.02,
    climateExposure: 1.20,
    color: '#e69463'
  },
  {
    id: 'tech',
    index: 4,
    name: 'Polo Tecnológico',
    short: 'Polo Tech',
    role: 'Electrónica, semiconductores, universidades e I+D',
    x: 0.75,
    y: 0.26,
    popShare: 0.16,
    isPort: false,
    specialtySectors: [4, 6, 7, 8],
    resourceShare: { water: 0.14, steel: 0.18, aluminum: 0.22, copper: 0.26, fuel: 0.10, silicon: 0.50, land: 0.16 },
    housingPressure: 1.14,
    climateExposure: 0.70,
    color: '#a994e6'
  }
];

export const REGION_DISTANCES = [
  [0.00, 0.32, 0.34, 0.36, 0.33],
  [0.32, 0.00, 0.40, 0.68, 0.56],
  [0.34, 0.40, 0.00, 0.53, 0.68],
  [0.36, 0.68, 0.53, 0.00, 0.43],
  [0.33, 0.56, 0.68, 0.43, 0.00]
];

export const TRADE_ROUTES = [
  [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 2], [2, 3], [3, 4], [1, 4]
];

export const ARCHETYPES = [
  {
    id: 'mature-industrial',
    name: 'País Industrializado Maduro',
    short: 'INDUSTRIAL MADURO',
    tagline: 'Economía diversificada con pirámide intermedia, deuda moderada y vivienda tensionada en la capital.',
    profile: {
      medianAge: 40,
      ageSpread: 21,
      fertilityRate: 1.68,
      inequalitySkew: 2.4,
      educationMean: 0.68,
      initialTech: 1.04,
      initialAutomation: 0.16,
      publicDebtToGdp: 0.62,
      resourceMultiplier: 1.0,
      waterMultiplier: 1.0,
      fuelMultiplier: 0.92,
      housingRatio: 0.98,
      cleanShare: 0.24,
      climateRisk: 1.0,
      tradeOpenness: 0.32,
      initialSavingsFactor: 1.05,
      institutionalTrust: 0.64
    }
  },
  {
    id: 'emerging-resource',
    name: 'Economía Emergente Rica en Recursos',
    short: 'EMERGENTE RECURSOS',
    tagline: 'Población joven en expansión, abundantes materias primas, baja automatización y alta desigualdad de partida.',
    profile: {
      medianAge: 28,
      ageSpread: 18,
      fertilityRate: 2.42,
      inequalitySkew: 3.3,
      educationMean: 0.45,
      initialTech: 0.78,
      initialAutomation: 0.06,
      publicDebtToGdp: 0.38,
      resourceMultiplier: 1.65,
      waterMultiplier: 1.45,
      fuelMultiplier: 1.75,
      housingRatio: 0.92,
      cleanShare: 0.12,
      climateRisk: 1.15,
      tradeOpenness: 0.42,
      initialSavingsFactor: 0.68,
      institutionalTrust: 0.48
    }
  },
  {
    id: 'aging-hightech',
    name: 'Sociedad Envejecida y Tecnológica',
    short: 'ENVEJECIDA TECH',
    tagline: 'Alta esperanza de vida, fuerte presión de pensiones y sanidad, escasez laboral y alto capital tecnológico.',
    profile: {
      medianAge: 49,
      ageSpread: 20,
      fertilityRate: 1.26,
      inequalitySkew: 2.0,
      educationMean: 0.84,
      initialTech: 1.32,
      initialAutomation: 0.30,
      publicDebtToGdp: 1.05,
      resourceMultiplier: 0.70,
      waterMultiplier: 0.85,
      fuelMultiplier: 0.62,
      housingRatio: 1.04,
      cleanShare: 0.34,
      climateRisk: 0.90,
      tradeOpenness: 0.38,
      initialSavingsFactor: 1.42,
      institutionalTrust: 0.72
    }
  },
  {
    id: 'climate-stressed',
    name: 'País bajo Estrés Climático y Energético',
    short: 'ESTRÉS CLIMÁTICO',
    tagline: 'Reservas hídricas y fósiles críticas, alta exposición a sequías y urgencia de transición energética.',
    profile: {
      medianAge: 35,
      ageSpread: 19,
      fertilityRate: 1.92,
      inequalitySkew: 2.8,
      educationMean: 0.58,
      initialTech: 0.92,
      initialAutomation: 0.12,
      publicDebtToGdp: 0.78,
      resourceMultiplier: 0.80,
      waterMultiplier: 0.54,
      fuelMultiplier: 0.56,
      housingRatio: 0.94,
      cleanShare: 0.16,
      climateRisk: 1.75,
      tradeOpenness: 0.36,
      initialSavingsFactor: 0.84,
      institutionalTrust: 0.54
    }
  }
];

export function getArchetype(id) {
  return ARCHETYPES.find(item => item.id === id) || ARCHETYPES[0];
}
