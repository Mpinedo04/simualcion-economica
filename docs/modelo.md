# Modelo y Metodología — Economic Systems Lab v1.0

## Propósito y alcance

**Economic Systems Lab v1.0** es una simulación socioeconómica experimental basada en agentes con contabilidad cerrada (*Stock-Flow Consistent Agent-Based Model*, SFC-ABM) a resolución **trimestral** (4 trimestres por año). Permite observar cómo una misma sociedad inicial —con idénticos ciudadanos, edades, ahorro, vivienda, empresas, bancos, 5 regiones y secuencia de eventos naturales— evoluciona de forma orgánica bajo seis arquitecturas institucionales distintas.

Aunque incorpora mecanismos realistas (ciclo vital, mercado laboral empresa-persona, vivienda, banca, comercio exterior, I+D/automatización endógena y dinámica política), sigue siendo un modelo estilizado con unidades experimentales: sirve para explorar mecanismos, trade-offs y efectos emergentes, no para predecir un país real concreto.

---

## Ciclo trimestral del motor

En cada trimestre, cada uno de los 6 mundos ejecuta de manera determinista:

1. **Eventos naturales y de laboratorio** (`events.js`): variaciones de clima/cosechas, tensiones energéticas globales, turbulencias financieras o avances científicos pareados por semilla entre los 6 sistemas.
2. **Demografía y ciclo vital** (`demography.js`): envejecimiento, graduación a los 18 años con educación influida por inversión pública y renta familiar, jubilación a los 65, mortalidad ligada a edad y salud, natalidad sensible a bienestar y coste de vivienda, migración entre las 5 regiones y fuga/atracción de talento exterior.
3. **Política e instituciones** (`politics.js`): actualización de legitimidad, cohesión social, malestar, conflictividad laboral y captura/corrupción; ciclos electorales (cada 16 trimestres en democracias, 12 en policéntrica, revisión quinquenal en planificación central) o aplicación directa de decretos del **Modo Gobernante**.
4. **Empresas, I+D y automatización endógena** (`production.js`): inversión en capital e I+D, adopción orgánica de automatización cuando el salario supera el coste relativo de la tecnología (acotada al techo sectorial `maxAuto`) y entrada orgánica de nuevas empresas (startups privadas, fondos sociales, cooperativas o directivas públicas financiadas mediante crédito bancario inicial).
5. **Mercado laboral real** (`labor.js`): cada empresa calcula vacantes según capacidad y su propio nivel de automatización, puja salarios según productividad y tensión laboral regional, contrata/despide agentes reales de su región y sufre reducciones de horas si estallan huelgas locales.
6. **Producción, matriz input-output y comercio** (`production.js`):
   - En **Planificación central IA** se ejecuta un **solver iterativo Leontief** (4 iteraciones de balance material entre demanda final y coeficientes intermedios `ioInputs` + electricidad, sujeto al grado de calidad informativa).
   - En el resto de sistemas las empresas producen de forma descentralizada con límites físicos de capacidad, horas efectivas, electricidad intermedia y los 7 recursos finitos distribuidos en las 5 regiones.
   - Se calculan flujos comerciales entre regiones y comercio exterior (exportaciones/importaciones en sectores comerciables vía Costa/Puerto con aranceles y tipo de cambio).
7. **Vivienda, banca, consumo y cierre contable SFC** (`finance.js`):
   - Regla monetaria de tipos de interés (`baseRate`), alquileres y precios de vivienda regionales con posible burbuja crediticia, construcción residencial privada y pública.
   - Consumo de cada hogar en **jerarquía de necesidades** (Nivel 1 esenciales -> Nivel 2 transporte/educación -> Nivel 3 discrecional).
   - Reciclaje circular de pagos a proveedores/extracción de recursos (regalías públicas + rentas del sector de suministros) y reciclaje de superávits excesivos del Tesoro cuando la deuda pública es cero para preservar la circulación monetaria.
   - Liquidación empresarial, quiebras orgánicas con morosidad bancaria, rescates bancarios según regla del sistema o decreto del Gobernante, presupuesto público y balanza exterior.
8. **Crónica histórica emergente** (`events.js`): generación automática de titulares a partir de hechos reales del trimestre (quiebras, estrés bancario, crisis de vivienda, huelgas, hitos de automatización, alertas hídricas, elecciones o decretos del Gobernante).

---

## Diferencias estructurales entre los 6 sistemas

| Sistema | Propiedad | Banca y Crédito | Vivienda | Trabajo | Entrada empresarial |
|---|---|---|---|---|---|
| **Mercado libre** | Privada | Banca privada sin rescates automáticos, alto apetito crediticio | Mercado libre | Flexible | Startups privadas libres |
| **Mercado con bienestar** | Mixta regulada | Banco central con regla de Taylor, rescate condicional | Mixta + regulación parcial | Negociación + paro/pensiones | Startups reguladas |
| **Planificación central IA** | Pública | Crédito estatal administrativo, pérdidas absorbidas | Vivienda pública universal | Empleo formal garantizado | Directivas estatales + solver Leontief |
| **Socialismo de mercado** | Fondo social productivo | Banca público-comercial | Municipal regulada | Participación en excedentes | Subvenciones del fondo social |
| **Coordinación policéntrica** | Cooperativas + comunes | Cooperativas de crédito | Cooperativas y fideicomisos de suelo | Autogestión cooperativa | Cooperativas comunitarias |
| **ECPI** | Esenciales públicos + resto privado | Dual regulada | Piso básico universal + mercado privado | Protección básica + flexibilidad | Público en esenciales, startups en resto |

---

## Cierres contables y físicos auditados (`node --test`)

Cada trimestre verifica con error menor a `1e-5`:

- **Conservación física por recurso `k`**: `opening + regeneration - used - closing - spill = 0`.
- **Balance de hogares**: `Δ(cash - debt) = grossIncome - taxes - consumption - rents - mortgageInterest + debtWriteoffs`.
- **Balance de empresas**: `Δ(cash - loanDebt) = sales - wages - materialsAndMaint - investment - rd - loanInterest - taxes - dividends + greenGrants + loanWriteoffs`.
- **Balance bancario**: `Δequity = loanInterest + mortgageInterest - depositInterest - creditLosses - bankTax + bailouts`.
- **Balance público**: `Δ(debt + arrears - treasury) = spending - revenue`.
- **Balance exterior**: `closingFxReserves = max(0, openingFxReserves + tradeBalance + capitalFlow)`.
