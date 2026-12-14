# Spec: presupuestos-variance — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Depende de [`SPEC-report-shell.md`](./SPEC-report-shell.md) y
[`SPEC-reports-api-contract.md`](./SPEC-reports-api-contract.md) ·
Hereda `webui/API.md` §4.8 y el panel Detalle de Presupuestos (`DESIGN.md`).

## Objetivo

Que la pestaña Presupuestos responda «¿en qué categoría estoy pasando el
límite y cuánto me queda?» con asignado-vs-gastado por categoría en el
periodo elegido, y muestre la evolución de 12 meses. Es la pieza nº5 del
canon (mapa *Variance to Budget Detail*, 钱迹 presupuesto por categoría,
月度预算/超预算） y hoy exige cruzar dos payloads con periodos distintos.

## Comportamiento actual

- KPIs del periodo actual (límite, gastado, disponible, consumido) solo
  si todos los presupuestos visibles comparten divisa y periodo; alertas
  «cerca/superado» con icono+texto; tarjeta por presupuesto con barra de
  consumo y enlaces a operaciones y al Detalle. El Detalle (en la vista
  Presupuestos) ya muestra progreso, importe del periodo con su origen,
  reparto por categoría del presupuesto y últimos 12 meses.

## Comportamiento nuevo

- Fuente principal: `GET /reports/budget-variance` con el periodo global
  de la pantalla (cuando el rango no contiene periodos completos para un
  presupuesto, su tarjeta muestra gastado y la nota «sin asignación
  comparable en este rango», sin inventar prorrateos).
- Por presupuesto: cabecera con título, cuenta, agrupación y periodo;
  KPIs asignado/gastado/restante; barra de consumo con estado textual.
- **Tabla/barras por categoría**: por fila, asignado, gastado,
  variación (`asignado − gastado`, con signo explicado: negativo =
  exceso) y share de gasto. Dos barras pareadas por fila (asignado
  tenue, gastado pleno) con etiquetas directas; el exceso se marca con
  icono `!` + texto «Superado», nunca solo color (patrón vigente).
  La fila `unaccounted` se rotula «Sin atribuir» y reconcilia el total.
- Filtros propios conservados: frecuencia y cuenta. El KPI agregado solo
  aparece si divisa y periodo coinciden entre los visibles (regla actual).
- **Histórico 12 meses**: con **selector de un presupuesto** (decidido
  2026-12-14) y gráfico de barras agrupadas asignado/gastado por mes
  desde `/budgets/{id}/history`; tabla textual debajo. Para presupuestos
  no mensuales devuelve solo el periodo actual (contrato vigente): la
  tarjeta lo indica.
- Enlaces: «Ver operaciones» (lista filtrada por el presupuesto, como
  hoy) y «Abrir el presupuesto» (Detalle en la vista Presupuestos).

## Ficheros probables

- `webui/webapp/src/components/reports/BudgetsTab.tsx`
- `webui/webapp/src/components/reports/budgetProgress.ts` (resumen y
  estados; reutilizar `budgetStateLabel`/`budgetPercent`)
- `webui/webapp/src/api.ts` (`getBudgetVariance` nuevo)
- `webui/webapp/src/components/Chart.tsx` (barras agrupadas; si no
  soporta pares asignado/gastado, variante mínima dentro de BudgetsTab)
- Mock: handler de `budget-variance` en `dev/mock-server.mjs`

## Criterios de éxito

- Con el fixture (presupuesto con split completo dentro del filtro), el
  total gastado de la tarjeta coincide con el del Detalle y
  `Σ categorías + sin atribuir == gastado`.
- Una categoría superada muestra icono+texto y variación negativa; una
  dentro de límite no se marca.
- Rango sin periodo completo: gastado visible, asignado ausente con nota;
  ningún «0 € asignado» falso.
- El histórico de un presupuesto mensual muestra 12 meses asignado/gastado
  y su tabla textual suma (en servidor) el mismo gastado que la tarjeta
  para el mes actual.
- Móvil 390×844: barras pareadas legibles, filtros ≥140 px (regla vigente),
  sin overflow.

## Boundaries

- Always: la regla de divididas es la del presupuesto en servidor
  (`TOTAL_IF_ALL_PARTS_MATCH`); el cliente no recalcula gastado.
- Ask first: prorratear asignaciones en rangos parciales.
- Never: agregar presupuestos de distinta divisa o periodo en un KPI;
  ocultar la fila «sin atribuir» para que la tabla parezca cuadrada.

## Fuera de alcance

- Editar asignaciones desde Informes (sigue en la vista Presupuestos).
- Metas de ahorro como entidad propia (no hay modelo en MyExpenses).
- Previsión de cierre de mes («a este ritmo te pasas»): posible futuro
  sobre el progreso actual; no en V1.

## Decisiones (2026-12-14)

- Los presupuestos se evalúan **por mes**: el periodo de pantalla solo
  muestra asignado cuando contiene meses (periodos) completos, y nunca
  se reparte un mes a medias. Rango sin mes completo ⇒ se muestra lo
  gastado con la nota de no comparable.

## Open questions

Ninguna. (Decidido 2026-12-14: el histórico se ve con selector de un
presupuesto, no todos a la vez.)
