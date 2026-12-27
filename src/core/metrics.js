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

export const METRIC_CATALOG = [
  { id: 'realGdp', name: 'PIB real por persona', unit: 'créditos base/persona', group: 'Producción', formula: 'Suma de cantidades finales servidas × precio de referencia / población.' },
  { id: 'productivity', name: 'Productividad por hora', unit: 'créditos base/hora', group: 'Producción', formula: 'PIB real agregado / horas humanas utilizadas.' },
  { id: 'employment', name: 'Empleo', unit: '% de población activa', group: 'Trabajo', formula: 'Personas empleadas / hogares activos simulados.' },
  { id: 'hoursPerWorker', name: 'Horas por persona empleada', unit: 'horas/año', group: 'Tiempo', formula: 'Horas humanas requeridas / personas empleadas.' },
  { id: 'giniIncome', name: 'Gini de ingresos', unit: '0–1', group: 'Igualdad', formula: 'Coeficiente de Gini calculado sobre ingresos de los hogares simulados.' },
  { id: 'giniWealth', name: 'Gini de patrimonio', unit: '0–1', group: 'Igualdad', formula: 'Coeficiente de Gini sobre patrimonio líquido simplificado.' },
  { id: 'wellbeing', name: 'Cobertura de necesidades', unit: '0–100', group: 'Bienestar', formula: 'Cobertura esencial servida, acceso al agua e igualdad con coeficientes explícitos.' },
  { id: 'inflation', name: 'Inflación anual', unit: '%', group: 'Precios', formula: 'Cambio interanual de un índice ponderado por la cesta inicial.' },
  { id: 'emissions', name: 'Emisiones por persona', unit: 'índice de combustible', group: 'Sostenibilidad', formula: 'Combustible usado × intensidad tras transición energética / población.' },
  { id: 'resources', name: 'Reservas remanentes', unit: '% del stock inicial', group: 'Sostenibilidad', formula: 'Media simple de la fracción remanente en siete recursos finitos.' },
  { id: 'debtRatio', name: 'Pasivos públicos', unit: '% del PIB nominal', group: 'Fiscal', formula: '(deuda pública + atrasos) / PIB nominal; la tesorería se registra por separado.' }
];
