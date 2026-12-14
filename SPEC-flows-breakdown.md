# Spec: flows-breakdown — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Depende de [`SPEC-report-shell.md`](./SPEC-report-shell.md) y
[`SPEC-reports-api-contract.md`](./SPEC-reports-api-contract.md) ·
Hereda `webui/DESIGN.md` §Informes (patrón Categorías) y `API.md` §4.9.

## Objetivo

Sustituir Gastos e Ingresos por una única pantalla **Flujos** que responde
«¿en qué gasto?» y «¿de dónde viene lo que gano?» con el mismo componente:
selector Gasto/Ingreso/Ambos, evolución temporal, y desglose agrupable por
categoría, comercio (payee), método o etiqueta. La API ya soporta los
cuatro `by`; la UI actual solo pide `by=category`.

## Comportamiento actual

- `FlowsTab` pinta KPIs (total, media diaria/mensual, devoluciones),
  `EvolutionCard` con `getGrouped(type)`, filtros de cuenta y categoría, y
  `BreakdownCard` con `by=category`, drill a subcategoría
  (`onCategoryIds([id])`) y `ReportPanel` de operaciones. El KPI de total
  viene de `/reports/summary` sin el criterio de categoría.

## Comportamiento nuevo

- Selector segmentado arriba: **Gasto · Ingreso · Ambos**. La pantalla
  abre en el tipo desde el que se llegó (decidido 2026-12-14: los enlaces
  antiguos `?tab=expenses|income` conservan su lado; **«Ambos» es opt-in,
  nunca el defecto**) y recuerda ese tipo entre visitas
  (`SPEC-report-shell.md`). En «Ambos» el desglose usa `type=both` (con
  signo por fila) y se ordena por magnitud; la evolución muestra las dos
  series.
- Selector «Agrupar por»: **Categoría · Comercio · Método · Etiqueta**
  (`by=category|payee|method|tag` de `getBreakdown`, `api.ts:412`).
  Es **una sola elección global** de la pantalla (decidido 2026-12-14):
  si agrupas por comercio en Gastos, al pasar a Ingresos también agrupa
  por comercio. Cambiar la agrupación no cambia el periodo ni los
  filtros.
- Cada filtro visible estrecha KPI y desglose a la vez: cuenta y
  categoría (si agrupa por categoría) y, cuando
  `reports-api-contract` entregue criterios en `summary`, también
  payee/method/tag/status según la agrupación activa. Hasta entonces esos
  selectores no se renderizan (regla de honestidad de `report-shell`).
- Fila del desglose: etiqueta, importe (`Money`), barra de share,
  porcentaje, nº de operaciones y, si hay comparación activa, delta frente
  al periodo anterior en importe y flecha+texto (componente `Delta`; nunca
  solo color). Sin comparación, la fila es como hoy.
- Acciones por fila: «Ver operaciones» abre `ReportPanel` con el `by`
  activo; «Ver subcategorías» solo cuando `by=category` y la fila tiene
  hijas y no es ya la rama filtrada (regla actual de `canDrill`).
- Bloque «Mayores cambios» (solo con comparación): hasta 3 filas con
  mayor aumento de magnitud en el tipo activo, calculadas desde el delta
  por fila del contrato; en ingresos, los mayores aumentos; nunca
  «ahorro» presentado como ingreso (las devoluciones no suman a ingreso,
  semántica vigente de `API.md` §4.9).
- Vacío: mensaje y acción («Prueba otro periodo o borra un filtro»), como
  hoy; nunca un gráfico sin ejes ni contexto.

## Ficheros probables

- `webui/webapp/src/components/reports/FlowsTab.tsx` (reescritura acotada)
- `webui/webapp/src/components/reports/shared.tsx` (`BreakdownCard`: delta
  por fila, agrupación; mismas props con opcionales nuevos)
- `webui/webapp/src/components/ReportPanel.tsx` (aceptar `by` de método y
  etiqueta si hoy solo acepta categoría/payee)
- `webui/webapp/src/api.ts` (`getBreakdown` ya admite los 4 `by`;
  `getReportSummary` gana criterios opcionales)
- Tests: `ReportsSection.test.tsx` y, si aplica, `shared`/`FlowsTab` en
  `webui/webapp/src/components/reports/`

## Criterios de éxito

- Agrupar por Comercio muestra importes por payee y «Ver operaciones»
  lista exactamente esas operaciones (`/reports/transactions?by=payee`).
- Con comparación activa, cada fila muestra delta; la suma de shares del
  periodo actual sigue siendo 100 sobre el total filtrado.
- Filtrar por una categoría padre incluye sus hijas en total y desglose
  (rama, semántica `categoryId` vigente) y el KPI coincide con el desglose.
- En «Ambos», una devolución resta en su categoría de gasto y no aparece
  como fila de ingreso.
- Mock 1440×900 y 390×844: desglose como lista legible en móvil, sin
  scroll horizontal; foco/lector anuncian selección del selector.

## Boundaries

- Always: los porcentajes y el delta vienen del servidor; en cliente solo
  se presenta. Respetar `Money`/`useMoney` y el patrón Categorías de
  `DESIGN.md`.
- Ask first: nueva librería de gráficos (por defecto: no; `Chart` SVG
  propio).
- Never: sumar filas para «cuadrar» un total en cliente; presentar una
  devolución como ingreso.

## Fuera de alcance

- Sankey/treemap (widget opcional futuro sobre el mismo `breakdown`).
- Agrupación 50/30/20: no hay mapeo categoría→grupo en el modelo.
- Detección de recurrentes/suscripciones por comercio.

## Open questions

Ninguna. (Decidido 2026-12-14: abre en el tipo de entrada —«Ambos» es
opt-in— y la agrupación es una sola elección global para los tres
modos.)
