# Modelo y alcance — Economic Systems Lab 0.2

## Propósito

El programa sirve para explorar cómo reglas institucionales diferentes pueden cambiar trayectorias en un sistema económico estilizado. No predice el desempeño de países, no ordena ideologías como resultado universal y no estima efectos causales.

## Unidades y agentes

- Hogares: un agente por ciudadano configurado, con actividad, habilidad, ingreso, ahorro y patrimonio líquido simplificados.
- Empresas: unidades productivas distribuidas entre diez sectores y cinco etiquetas regionales. La primera versión no implementa mercados regionales separados.
- Sectores: diez tipos con demanda inicial abstracta por persona y año.
- Recursos: electricidad y alimentos como flujos de producción; agua, acero, aluminio, cobre, combustible, silicio/componentes y suelo como existencias finitas con regeneración o reciclaje simplificados; trabajo como capacidad anual renovable.
- Horizonte: de 1 a 100 periodos anuales.

Las magnitudes llamadas créditos y unidades solo son unidades del modelo. No son euros ni cantidades físicas observadas.

## Reglas comunes

### Previsión y producción

La previsión combina demanda anterior, señales de precio y un factor informativo. Los mercados reaccionan más a la demanda observada; los sistemas con más coordinación institucional aproximan parte de las necesidades esenciales. La oferta queda acotada por capacidad, electricidad intermedia, horas humanas y existencias.

> Producción sectorial ≤ min(capacidad efectiva, previsión sectorial)

> Capacidad(t+1) = clamp(capacidad(t) × (1 + expansión − mantenimiento))

El plan central usa prioridades configurables para necesidades, costes, emisiones y continuidad. En esta versión son multiplicadores heurísticos pequeños de la previsión sectorial; no existe un solver LP/MILP ni una solución global óptima.

### Precios y ventas

Los precios cambian parcialmente con la brecha entre demanda prevista y suministro. El precio se acota entre 3 y 55 créditos experimentales. Las ventas y el consumo no superan el suministro final contabilizado.

> Brecha = (demanda − oferta) / max(1, demanda, oferta)

> Precio(t+1) = clamp[precio(t) × (1 + ajuste institucional × brecha)]

La velocidad de ajuste depende de la fuerza de mercado; los sistemas planificados conservan señales de escasez con menor ajuste de precio.

### Trabajo y automatización

La fuerza laboral se fija en el 66% de los hogares; la jornada anual disponible es 1.600 horas. El parámetro de automatización reduce horas por unidad por un factor lineal 0,84 y eleva productividad/capacidad bajo otra regla.

> Horas necesarias = Σ(producción sectorial × horas base × (1 − 0,84 × automatización))

Estos factores son supuestos de diseño y no elasticidades estimadas.

### Recursos

Stocks iniciales = uso anual supuesto × años de reserva por recurso. La producción se reduce antes de registrar el uso cuando algún insumo no está disponible; el agua doméstica tiene prioridad sobre el uso industrial. Por recurso y periodo se exportan saldo inicial, regeneración, uso, saldo final, excedente regenerativo y error de balance.

> Stock inicial + regeneración = uso productivo y doméstico + stock final + excedente regenerativo

> Stock final = clamp(stock inicial + regeneración − uso, 0, 1,25 × stock inicial)

| Recurso | Reserva inicial supuesta (años de uso) | Regeneración anual del stock inicial |
|---|---:|---:|
| Agua | 34 | 2,2% (modulada por clima) |
| Acero | 58 | 0,6% |
| Aluminio | 58 | 0,6% |
| Cobre | 52 | 0,4% |
| Combustible | 42 | 0,03% |
| Silicio/componentes | 42 | 0,4% |
| Suelo/infraestructura | 62 | 0,1% |

Las reservas y tasas no proceden de inventarios públicos; son valores ficticios que permiten observar agotamiento y escasez en pruebas de estrés.

### Sectores y necesidades iniciales

| Sector | Unidades iniciales/persona/año | Horas por unidad antes de automatizar | Esencial |
|---|---:|---:|---|
| Alimentación | 35 | 4 | Sí |
| Energía | 26 de demanda final, más electricidad intermedia | 3 | Sí |
| Vivienda/construcción | 8 | 12 | Sí |
| Industria pesada | 14 | 10 | No |
| Electrónica | 6 | 10 | No |
| Transporte | 10 | 8 | Sí |
| Sanidad | 7 | 16 | Sí |
| Educación | 6 | 14 | Sí |
| Digital | 5 | 8 | Sí |
| Servicios públicos/agua | 8 | 18 | Sí |

Los coeficientes de insumo por sector están expresados en src/systems/catalog.js. Las tablas input-output reales aún no están incorporadas.

## Perfiles institucionales iniciales

Valores como fracción o índice de 0 a 1, salvo indicación contraria. Los controles de la UI permiten cambiar impuestos, garantía, reinversión y propiedad pública; los perfiles completos se definen en src/systems/catalog.js.

| Sistema | Impuesto | Garantía esencial | Reinversión | Propiedad pública | Coordinación | Información | Autonomía | Mercado | Transferencia | Competencia | Inversión limpia | Reparto a trabajadores |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Mercado libre | 0,08 | 0,08 | 0,55 | 0,08 | 0,54 | 0,62 | 0,92 | 0,96 | 0,035 | 0,88 | 0,12 | 0,06 |
| Mercado con bienestar | 0,27 | 0,48 | 0,51 | 0,19 | 0,66 | 0,73 | 0,78 | 0,87 | 0,16 | 0,78 | 0,24 | 0,12 |
| Planificación central IA | 0,02 | 0,76 | 0,78 | 0,96 | 0,77 | 0,70 | 0,22 | 0,20 | 0,14 | 0,20 | 0,31 | 0,16 |
| Socialismo de mercado | 0,12 | 0,32 | 0,59 | 0,66 | 0,69 | 0,72 | 0,76 | 0,82 | 0,12 | 0,77 | 0,25 | 0,23 |
| Policéntrica | 0,16 | 0,36 | 0,56 | 0,34 | 0,71 | 0,65 | 0,86 | 0,68 | 0,10 | 0,69 | 0,23 | 0,30 |
| ECPI | 0,20 | 0,62 | 0,63 | 0,61 | 0,76 | 0,76 | 0,73 | 0,73 | 0,13 | 0,72 | 0,35 | 0,21 |

La tabla distingue perfiles de reglas programados; no representa estimaciones empíricas ni un juicio sobre sistemas reales. Calidad informativa perfecta solo quita error de medición presente al planificador central; no concede conocimiento del futuro.

## Parámetros transversales fijos en v0.2

| Parámetro | Valor inicial | Rango/cambio | Justificación | Incertidumbre |
|---|---:|---|---|---|
| Jornada anual máxima | 1.600 h | fijo | Escala de capacidad laboral | Alta |
| Población activa | 66% | fijo | Supuesto demográfico | Alta |
| Precio inicial por unidad | 10 | fijo | Unidad abstracta | Muy alta |
| Salario nominal por hora | 0,86 | fijo, ajusta 0,4% anual | Escala monetaria interna | Muy alta |
| Intensidad de sustitución laboral | 0,84 | fijo | Conversión de automatización a horas | Muy alta |
| Propensión a consumir | 0,88–0,985 | derivada de fuerza de mercado | Regla presupuestaria simplificada | Alta |
| Ajuste de precios | 0,045–0,085 | derivado de fuerza de mercado | Convergencia parcial oferta-demanda | Alta |
| Coste de insumos | fijo por recurso, en src/systems/catalog.js | fijo | Conversión interna a costes | Muy alta |
| Interés de deuda pública | 2,5% | fijo | Coste fiscal ilustrativo | Alta |
| Umbral de deuda | 260% del PIB previsto | fijo | Límite de endeudamiento simulado | Muy alta |
| Respuesta de transición limpia | 0,8% del objetivo/año + automatización | depende de política | Transición ilustrativa | Muy alta |
| Perturbaciones anuales | pequeñas variaciones aleatorias | semilla/crisis configurables | Incertidumbre exógena | Alta |

Las recetas de recursos, reservas, sectores y reglas de crisis están definidas en src/core/world.js, src/core/simulator.js y src/systems/catalog.js.

## Escenarios exógenos

- Energía: reduce la oferta productiva del sector energético durante tres periodos.
- Financiero: reduce previsiones de electrónica e industria durante tres periodos.
- Climático: reduce agua renovada y producción agrícola durante tres periodos.
- Tecnológico: eleva temporalmente productividad en industria, electrónica y digital.
- Institucional: reduce la calidad de información durante tres periodos.

El momento e intensidad son parámetros de escenario. La forma reducida de los shocks no representa modelos climáticos, financieros o epidemiológicos.

## Contabilidad monetaria y semillas

Las unidades monetarias son créditos experimentales. Los balances guardados por año permiten revisar estos cierres:

> Riqueza final de hogares = riqueza inicial + ingresos − impuestos − gasto de consumo

> Variación de pasivos públicos netos = gasto público − ingresos públicos

> Variación de activos financieros netos de empresas = ventas − salarios − insumos y mantenimiento − inversión − impuestos y dividendos + subvenciones verdes

El patrimonio de hogares no recibe una rentabilidad automática sin contrapartida. Los ahorros retirados para consumir reducen riqueza. Los intereses de deuda pública se registran como gasto público e ingreso de hogares. El gasto verde se registra como subvención a empresas y como capital verde; los pagos por recursos y mantenimiento se acumulan en una cuenta simplificada de proveedores. Si el Estado llega al límite de deuda, el exceso se muestra como atrasos. Si una empresa termina con posición neta negativa, se registra como deuda empresarial; todavía no se modelan bancos, tasas de interés ni conducta de acreedores.

Los saldos monetarios y físicos se mantienen separados: las cuentas monetarias no convierten dinero en producción, y el PIB se calcula a partir de bienes efectivamente servidos. Esta versión cierra los balances internos descritos arriba, pero todavía no constituye un sistema completo de cuentas nacionales: no modela proveedores como agentes, activos financieros, pagos de deuda privada ni comercio exterior.

Para cada réplica se guarda la semilla `semilla inicial + índice × 104729`; la secuencia externa usa esa semilla más `9176`. Los seis sistemas reciben copias del mismo mundo inicial y la misma secuencia de perturbaciones de cada réplica. La exportación JSON conserva ambas listas, la versión del motor, la configuración, los resultados y los residuos de balance.

## Métricas e índice

- PIB real: cantidades finales servidas multiplicadas por el precio de referencia inicial.
- Productividad: PIB real agregado dividido por horas humanas.
- Empleo: personas trabajando / hogares activos. Los hogares que trabajan reciben la masa salarial distribuida según horas y habilidad del agente.
- Gini: coeficiente sobre ingresos y patrimonio líquido. Por rendimiento se calcula en una muestra sistemática de hasta 120 hogares; es una estimación muestral.
- Bienestar: mezcla programada de cobertura esencial, agua e igualdad de ingresos.
- Inflación: variación de un índice ponderado por demanda inicial.
- Reservas: promedio simple de las fracciones remanentes de siete existencias.
- Emisiones: combustible usado por intensidad restante tras transición energética.
- Índice: media ponderada de ocho dimensiones 0–100. Los pesos elegidos por el usuario no son hechos científicos; conviene inspeccionar cada métrica.

Los flujos de salario, capital, dividendos y reinversión mostrados en Automatización describen canales contables aproximados. No identifican causalmente qué parte del ingreso proviene de una innovación automatizadora. La primera versión no calcula un contrafactual automatización 0% apareado.

## Verificación y validación

La orden npm test comprueba valores de Gini conocidos, igualdad de mundos y perturbaciones con semilla repetida, trayectorias deterministas, repetición de experimentos completos, valores finitos, métricas acotadas, conservación física y cierres monetarios de hogares, empresas y administración. Esto verifica coherencia interna; no valida el comportamiento empírico del modelo.

No hay calibración con OCDE, Eurostat, Penn World Table ni cuentas nacionales. Las pruebas históricas, calibración a un país, validación predictiva y análisis de sensibilidad global siguen pendientes.

## Bibliografía de partida

- Leontief, W. (1936). “Quantitative Input and Output Relations in the Economic System of the United States”. Review of Economics and Statistics, 18(3), 105–125. [DOI](https://doi.org/10.2307/1927837). Inspira coeficientes sectoriales; sus tablas no se usan para calibrar esta demo.
- Hayek, F. A. (1945). “The Use of Knowledge in Society”. American Economic Review, 35(4), 519–530. [JSTOR](https://www.jstor.org/stable/1809376). Inspira la distinción entre información local, precios y planificación.
- Lange, O. (1936). “On the Economic Theory of Socialism: Part One”. Review of Economic Studies, 4(1), 53–71. [DOI](https://doi.org/10.2307/2967660). Referencia al ajuste de precios en socialismo de mercado.
- Ostrom, E. (2010). “Beyond Markets and States: Polycentric Governance of Complex Economic Systems”. American Economic Review, 100(3), 641–672. [DOI](https://doi.org/10.1257/aer.100.3.641). Inspira la familia policéntrica; negociación organizacional queda pendiente.
- Dosi, G., Fagiolo, G. & Roventini, A. (2013). “Agent-based macroeconomics: A baseline model”. Journal of Economic Behavior & Organization, 86, 102–120. [DOI](https://doi.org/10.1016/j.jebo.2012.12.021). Referencia para heterogeneidad, interacción y desequilibrio.
- Zheng, S. et al. (2022). “The AI Economist: Taxation Policy Design via Two-Level Deep Multiagent Reinforcement Learning”. Science Advances, 8(18). [Artículo](https://pmc.ncbi.nlm.nih.gov/articles/PMC9067926/). Ejemplo de aprendizaje multiagente aplicado a políticas; no se reproduce su entorno.
- Tieleman, S. et al. (2022). “Towards a Validation Methodology for Macroeconomic Agent-Based Models”. Computational Economics. [DOI](https://doi.org/10.1007/s10614-021-10191-w). Inspira la separación entre mecanismos, calibración y validación.

## Fases posteriores

Calibración histórica, matriz input-output real, negociación policéntrica, bancos/moneda/crédito, comercio exterior, vivienda como patrimonio, cuidados, población dinámica, preferencias heterogéneas y análisis de sensibilidad automatizado.
