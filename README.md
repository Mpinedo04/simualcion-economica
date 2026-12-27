# Economic Systems Lab v1.0

Laboratorio socioeconómico vivo basado en agentes (**SFC-ABM**, *Stock-Flow Consistent Agent-Based Model*) para observar en tiempo real cómo evoluciona una misma sociedad inicial bajo **seis sistemas económicos con reglas estructurales distintas**, sin dependencias externas.

## Ejecutar

Requiere Node.js 18 o superior. No necesita paquetes ni servicios externos.

```bash
npm start
# o directamente:
node server.mjs
```

Abre <http://127.0.0.1:4173>.

## Qué incluye la v1.0

1. **Observatorio Vivo (6 mundos gemelos en paralelo)**:
   - Todos los sistemas arrancan con la misma población, edades, empresas, bancos, 5 regiones, recursos y eventos naturales pareados por semilla.
   - Reloj trimestral continuo (`Play / Pausa / +1 Trimestre / 1x–50x`) ejecutado en un **Web Worker** dedicado a 60 fps.
   - Opción de inyectar un **evento histórico común de laboratorio** (shock energético, crisis financiera, sequía, salto de IA, pandemia o fallo informativo) en cualquier momento.
2. **4 Arquetipos iniciales realistas** (+ ajuste libre de condiciones de arranque):
   - *País Industrializado Maduro*
   - *Economía Emergente Rica en Recursos*
   - *Sociedad Envejecida y Tecnológica*
   - *País bajo Estrés Climático y Energético*
3. **Motor socioeconómico orgánico y emergente**:
   - **Demografía viva**: edad, natalidad, envejecimiento, jubilación (65+), salud, mortalidad, migración entre las 5 regiones y fuga/atracción de talento exterior.
   - **Mercado laboral real**: vacantes empresa-persona, puja salarial, contratación/despido, reconversión laboral y huelgas emergentes.
   - **Empresas, I+D y automatización endógena**: startups, cooperativas, fondos sociales o unidades públicas según sistema; automatización que surge orgánicamente cuando el coste laboral supera el tecnológico; quiebras reales y cadenas input-output en 10 sectores.
   - **Vivienda, banca y economía abierta**: alquileres y burbujas inmobiliarias regionales, hipotecas, morosidad y estrés bancario, regla monetaria de tipos de interés, comercio exterior y tipo de cambio.
   - **Dinámica política**: legitimidad, cohesión social, corrupción/captura regulatoria, ciclos electorales/revisiones de plan y **Crónica Histórica Emergente**.
4. **Modo Gobernante opcional**:
   - Activable antes de empezar o a mitad de partida sobre cualquier sistema para tomar decisiones reales (fiscalidad, tipos de interés, vivienda pública, escudo social, tope a esenciales, I+D, transición verde, rescate bancario, aranceles), marcado claramente como *Intervenido*.
5. **Zoom de Sociedad, Mapa Vivo e Inspector Micro**:
   - Mapa interactivo en Canvas de las **5 regiones + Puerto Exterior** con flujos animados de comercio y migración.
   - Inspector individual de regiones, empresas, hogares, bancos y pirámide poblacional.
6. **Modo Experimento / Monte Carlo y Exportación**:
   - Corridas rápidas de múltiples décadas y semillas con percentiles `p05–p95` y descarga en **CSV, JSON y TXT**.

## Arquitectura de módulos

- `src/systems/archetypes.js`: 4 arquetipos iniciales, 5 regiones heterogéneas y rutas comerciales.
- `src/systems/catalog.js`: reglas estructurales de los 6 sistemas, matriz input-output de 10 sectores y recursos.
- `src/core/world.js`: generador determinista de mundos, hogares, empresas, bancos y regiones.
- `src/core/demography.js`: ciclo vital, salud, natalidad, mortalidad, migración interna y externa.
- `src/core/labor.js`: emparejamiento laboral empresa-persona, salarios, reconversión y huelgas.
- `src/core/production.js`: solver iterativo Leontief (Planificación IA), I+D/automatización endógena, startups, conservación física por región y comercio exterior.
- `src/core/finance.js`: banca, crédito, vivienda/alquileres, consumo por jerarquía de necesidades, presupuesto público y cierre contable SFC exacto.
- `src/core/politics.js`: legitimidad, cohesión, ciclos electorales y decretos del Modo Gobernante.
- `src/core/events.js`: eventos naturales estocásticos, eventos de laboratorio y detector de crónica histórica.
- `src/core/simulator.js` y `src/core/experiment.js`: paso trimestral, snapshots, inspecciones profundas y corredor Monte Carlo.
- `src/worker/sim-worker.js`: ejecución paralela en segundo plano de los 6 mundos.
- `src/ui/map.js`, `src/ui/charts.js`, `src/ui/inspector.js`, `src/ui/governor.js`, `src/main.js`: interfaz viva.

## Validar integridad contable y física

```bash
node --test
```

Las pruebas verifican determinismo con semillas pareadas, conservación física exacta de los 7 recursos, cierre contable SFC (`< 1e-5`) en hogares, empresas, bancos, Estado y sector exterior, fenómenos emergentes (automatización, demografía, crónica), divergencia real entre sistemas, Modo Gobernante y estabilidad a 30 años (120 trimestres).
