export function calculateInequality(values) {
  if (!values.length) return 0;
  const sorted = values.map(value => Math.max(0, Number(value) || 0)).sort((a, b) => a - b);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  if (total === 0) return 0;
  let weighted = 0;
  for (let index = 0; index < sorted.length; index += 1) weighted += (index + 1) * sorted[index];
  return Math.max(0, Math.min(1, (2 * weighted) / (sorted.length * total) - (sorted.length + 1) / sorted.length));
}

export function meanAndInterval(values) {
  if (!values.length) return { mean: 0, median: 0, sd: 0, p05: 0, p95: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const average = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  const variance = sorted.reduce((sum, value) => sum + Math.pow(value - average, 2), 0) / Math.max(1, sorted.length - 1);
  const quantile = q => {
    const point = (sorted.length - 1) * q;
    const lower = Math.floor(point);
    const fraction = point - lower;
    return sorted[lower] * (1 - fraction) + sorted[Math.min(lower + 1, sorted.length - 1)] * fraction;
  };
  return { mean: average, median: quantile(0.5), sd: Math.sqrt(variance), p05: quantile(0.05), p95: quantile(0.95) };
}

export function agePyramid(households) {
  // 9 age buckets: 0-9, 10-19, ..., 80+
  const buckets = Array(9).fill(0);
  for (const h of households) {
    const idx = Math.min(8, Math.floor(Math.max(0, h.age) / 10));
    buckets[idx] += 1;
  }
  return buckets;
}

export const METRIC_CATALOG = [
  { id: 'realGdp', name: 'PIB real anualizado / persona', unit: 'créditos base', group: 'Producción', formula: 'Producción final servida × precio base × 4 / población.' },
  { id: 'wellbeing', name: 'Bienestar vital', unit: '0–100', group: 'Bienestar', formula: 'Cobertura de necesidades básicas, acceso a vivienda, salud y equidad.' },
  { id: 'employment', name: 'Tasa de empleo', unit: '% población activa', group: 'Trabajo', formula: 'Trabajadores empleados en empresas / fuerza laboral activa.' },
  { id: 'unemployment', name: 'Desempleo', unit: '% población activa', group: 'Trabajo', formula: 'Desempleados en busca activa / fuerza laboral activa.' },
  { id: 'automationRate', name: 'Automatización emergente', unit: '% tareas', group: 'Tecnología', formula: 'Nivel medio de automatización adoptado orgánicamente por empresas.' },
  { id: 'giniIncome', name: 'Gini de ingresos', unit: '0–1', group: 'Igualdad', formula: 'Coeficiente de Gini sobre renta bruta trimestral de los hogares.' },
  { id: 'giniWealth', name: 'Gini de patrimonio', unit: '0–1', group: 'Igualdad', formula: 'Coeficiente de Gini sobre riqueza neta (liquidez + vivienda − deuda).' },
  { id: 'rentBurden', name: 'Esfuerzo de vivienda', unit: '% salario', group: 'Vivienda', formula: 'Alquiler medio regional dividido por salario medio.' },
  { id: 'inflation', name: 'Inflación anualizada', unit: '%', group: 'Precios', formula: 'Variación interanual del índice ponderado de precios al consumo.' },
  { id: 'baseRate', name: 'Tipo de interés base', unit: '%', group: 'Banca', formula: 'Tipo de política monetaria anualizado.' },
  { id: 'bankNplRatio', name: 'Morosidad bancaria', unit: '% activos', group: 'Banca', formula: 'Ratio de créditos impagados del sistema bancario.' },
  { id: 'debtRatio', name: 'Deuda pública / PIB', unit: '% PIB anual', group: 'Fiscal', formula: '(Deuda pública + atrasos) / PIB nominal anualizado.' },
  { id: 'tradeBalanceRatio', name: 'Balanza comercial / PIB', unit: '% PIB', group: 'Exterior', formula: '(Exportaciones − Importaciones) / PIB nominal trimestral.' },
  { id: 'fxRate', name: 'Tipo de cambio', unit: 'índice', group: 'Exterior', formula: 'Valor externo de la divisa (1,00 inicial; >1 apreciación exterior).' },
  { id: 'socialCohesion', name: 'Cohesión social', unit: '0–100', group: 'Sociedad', formula: 'Estabilidad institucional, equidad y baja conflictividad.' },
  { id: 'legitimacy', name: 'Legitimidad institucional', unit: '0–100', group: 'Política', formula: 'Confianza ciudadana emergente en el sistema económico.' },
  { id: 'resources', name: 'Reservas físicas', unit: '% stock inicial', group: 'Ecología', formula: 'Media de reservas remanentes de los 7 recursos finitos.' },
  { id: 'emissions', name: 'Emisiones / persona', unit: 'índice anual', group: 'Ecología', formula: 'Combustible usado × intensidad fósil restante × 4 / población.' }
];
