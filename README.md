# Economic Systems Lab v2.0

Simulador socioeconómico vivo basado en agentes (**SFC-ABM**, *Stock-Flow Consistent Agent-Based Model*) con **visualización 2D y 3D interactiva** y **Laboratorio de Viabilidad por condiciones sociales y económicas**, en JavaScript modular puro sin dependencias externas.

## Ejecutar

Requiere Node.js 18 o superior.

```bash
node server.mjs
```

Abre <http://127.0.0.1:4173>.

## Novedades clave de v2.0

1. **Visualización 3D Orbital (`src/ui/world3d.js`)**:
   - Motor 3D interactivo sin librerías externas: gira 360° arrastrando el ratón, haz zoom y enfoca cualquiera de las 5 ciudades.
   - Edificios 3D extruidos por cada empresa real (altura por capacidad/ingresos, color por sector, baliza de automatización, alerta en huelga/pérdidas, colapso en quiebra), bloques de vivienda privada vs pública, partículas 3D de ciudadanos yiendo al trabajo, arcos 3D de comercio/migración y cúpula atmosférica reactiva a emisiones.
2. **Visualización 2D Dual — País y Ciudad Viva (`src/ui/world2d.js`)**:
   - Alterna entre el mapa nacional de 5 ciudades y el **interior vivo de cualquier ciudad** con sus distritos (Residencial, Industrial, Tech/Servicios, Financiero y Parques).
   - Observa a los ciudadanos reales desplazándose de casa a su empresa concreta y haz clic en cualquier persona o empresa para ver su **biografía vital o evolución empresarial** (con enlaces cruzados persona ↔ empresa).
3. **Laboratorio de Viabilidad (`src/core/viability.js` y `src/ui/viability.js`)**:
   - **Diagnóstico causal en vivo** en cada sociedad (5 pilares: Fiscal, Financiera, Social, Ecológica, Productiva).
   - **Matriz de Viabilidad 6×8**: prueba automáticamente los 6 sistemas bajo 8 regímenes de condiciones sociales y económicas (equilibrada, envejecimiento extremo, alta desigualdad, ola de IA, crisis hídrica, deuda soberana, baja confianza y shock energético), con mapa de calor interactivo y botón para cargar cualquier régimen en vivo.
4. **Interfaz intuitiva para cualquiera**:
   - **Modo Sencillo** (resumen narrativo + 4 barras humanas) y **Modo Economista** a un clic.
   - **Modo Gobernante** activable antes o a mitad de partida en cualquiera de los 6 sistemas.

## Validar pruebas automáticas

```bash
node --test
```

Verifica conservación física de los 7 recursos, cierre contable SFC exacto (`< 1e-5`) en 5 cuentas institucionales, biografías/coordenadas de `visualScene`, diagnósticos causales y matriz de viabilidad `6×8`, y estabilidad a 30 años.
