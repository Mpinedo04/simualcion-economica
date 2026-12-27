# Economic Systems Lab

Laboratorio local para ejecutar y comparar seis reglas institucionales sobre un mismo motor económico experimental.

## Ejecutar

Requiere Node.js 18 o superior. No necesita paquetes ni servicios de pago.

    npm start

Abre <http://127.0.0.1:4173>. La aplicación guarda configuración e historial únicamente en el almacenamiento local del navegador.

## Primera ejecución

1. Abre **Simulación** y confirma población, empresas, periodos, automatización, réplicas y semilla.
2. Elige una crisis o un escenario preparado.
3. Selecciona los sistemas a comparar y ejecuta.
4. Revisa trayectorias, intervalos p05–p95, existencias y distribución.
5. Exporta las series a CSV, los resultados a JSON o el informe a TXT.

La configuración inicial usa 1.000 hogares, 20 empresas y 50 periodos. Los coeficientes y unidades no están calibrados con una economía nacional.

## Módulos

- src/core/world.js: hogares, empresas, stocks físicos y perturbaciones comunes.
- src/core/simulator.js: producción, demanda, empleo, precios, fiscalidad y métricas.
- src/systems/catalog.js: seis perfiles institucionales, sectores y recursos.
- src/core/experiment.js: semillas pareadas, réplicas Monte Carlo e informes/exportación.
- src/main.js y src/ui/charts.js: navegación, controles y gráficos con datos del motor.
- docs/modelo.md: ecuaciones, parámetros, bibliografía y alcance.

## Validar coherencia del código

    npm test

Las pruebas cubren semillas pareadas y reproducibles, límites de métricas, conservación de existencias y cierres de balances monetarios de hogares, empresas y administración. No validan el comportamiento empírico del modelo frente a datos reales.
