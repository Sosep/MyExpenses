# Spec: reports-flows — V1

## Objective
Corregir dos incoherencias en `Informes > Flujos`:
1. “Mayores cambios” no debe mostrar importes como cambios cuando no existe periodo anterior con datos.
2. El KPI “Operaciones” debe corresponder al tipo de flujo activo (`Gastos`, `Ingresos`, `Ambos`) y el desglose no debe presentar un total de “transacciones” que contradiga al KPI sin explicación.

## Current Behavior
- Con `periodo = Este año` y `Comparar con = Periodo anterior`, el resumen dice `No hay periodo anterior con el que comparar`, pero “Mayores cambios” lista `No category +7854,04 €`, etc.
- Filtrado a `Ingresos`, el KPI `Operaciones` muestra `144` mientras el desglose de ingresos dice `8 transacciones`.
- En `Gastos` el desglose suma `148 transacciones` y en `Ambos` `156`, frente a `144` operaciones del periodo, porque el desglose atribuye partes de transacciones divididas.

## Requirements
- Si no hay periodo anterior comparable (sin datos o sin rango anterior), “Mayores cambios” muestra el estado vacío existente (`No hay periodo anterior con el que comparar`) y no lista importes. Si hay periodo anterior, mantiene las diferencias actuales.
- El KPI “Operaciones” de Flujos cuenta operaciones completas del tipo activo y de los filtros activos:
  - `Gastos`: 136 en el fixture 2026.
  - `Ingresos`: 8 en el fixture 2026.
  - `Ambos`: 144 en el fixture 2026.
- El encabezado y las filas del desglose usan el mismo conteo de operaciones del filtro activo: cuentan operaciones completas, no partes de splits. Una operación dividida con partes en varios grupos puede aparecer en cada grupo afectado, pero su conteo es una operación (no una parte) y el total del encabezado es el número de operaciones únicas del filtro. Las filas no deben mostrar `148 transacciones` por contar partes ni contradecir el KPI (`136` gastos / `8` ingresos / `144` ambos en el fixture 2026).
- El cambio no altera importes, porcentajes, totalMinor, shares ni la agrupación por categoría/beneficiario/método/etiqueta.
- Aplicar a `Gastos`, `Ingresos` y `Ambos` y a la comparación con periodo anterior.

## Tech Stack
React + TypeScript + TanStack Query + Lingui; Ktor/Kotlin para `/reports/summary` y `/reports/breakdown`.

## Commands
- Tests SPA: `cd webui/webapp && npm test`
- Build SPA: `cd webui/webapp && npm run build`
- Tests JVM: `docker compose run --rm android-build :webui:testDebugUnitTest`
- i18n: `cd webui/webapp && npm run i18n:extract && npm run i18n:compile`

## Project Structure
- `webui/webapp/src/components/reports/FlowsTab.tsx`
- `webui/webapp/src/components/reports/ReportsSection.tsx`
- `webui/webapp/src/components/reports/ReportsSection.test.tsx`
- `webui/src/main/java/org/totschnig/webui/api/ApiQueries.kt` (`queryReportSummary`, `queryReportBreakdown`)
- `webui/src/main/java/org/totschnig/webui/api/ApiDtos.kt`, `webui/API.md`

## Code Style
Seguir el patrón existente de `FlowsTab`/`SummaryTab`: datos vía `useAsync` o query existente, copy con `t`/`<Trans>`, sin sumar importes en cliente; cálculo de diferencias y conteos en el servidor o en helpers puros testeados.

## Testing Strategy
- JVM: tests de `ApiRoutesTest` para conteo filtrado por tipo (`expense`/`income`/`both`) y para el desglose con splits (conteo de operaciones vs partes).
- SPA: añadir tests en `ReportsSection.test.tsx`:
  - sin periodo anterior, “Mayores cambios” no muestra importes;
  - con periodo anterior, muestra diferencias;
  - KPI `Operaciones` y encabezado del desglose en `Gastos`/`Ingresos`/`Ambos`.
- Verificación manual con mock/sandbox y `?view=reports&tab=flows`.

## Boundaries
- Always: mantener contrato de `/reports/summary` y `/reports/breakdown` documentado en `API.md`; actualizar `API.md` si se añade un campo de conteo.
- Ask first: cambiar la semántica de importes del desglose o añadir una nueva llamada de red si puede resolverse en la existente.
- Never: mostrar importes de cambio sin periodo anterior; sumar importes en el cliente; romper el soporte de splits.

## Success Criteria
- Fixture 2026: `Gastos` → 136 operaciones, `Ingresos` → 8, `Ambos` → 144 en KPI y encabezado; los textos de fila no se contradicen con esos números.
- Sin periodo anterior, “Mayores cambios” queda vacío/con el mensaje de no comparable.
- Con periodo anterior, los valores de “Mayores cambios” coinciden con la diferencia actual − anterior.
- Tests nuevos y existentes pasan y la UI funciona en ES/EN.

## Out of Scope (Deferred)
- Rediseñar el desglose o cambiar su agrupación.
- Nuevas métricas de Flujos.
- Cambiar el conteo de operaciones en otras pantallas (Resumen, Transacciones, Presupuestos).

## Open Questions
- Ninguna. Decisión tomada: todos los conteos visibles de Flujos son operaciones completas coherentes con las operaciones del filtro activo, nunca partes de splits.
