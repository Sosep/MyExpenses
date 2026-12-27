# Spec: reports-budgets-period — V1

## Objective
Mostrar en `Informes > Presupuestos` el mismo filtro de periodo que en Resumen/Flujos, visible y compartido, para que el desglose de presupuestos deje de depender de un periodo oculto y el usuario pueda controlarlo desde la propia pestaña.

## Current Behavior
- `Informes > Presupuestos` no muestra el selector de periodo de Resumen/Flujos, pero el desglose “Asignado frente a gasto por categoría” usa el `period` de la URL que viene de Resumen/Flujos.
- Con `period=year`, `QA mensual (edit)` muestra `2026-01-01 – 2026-12-31` y `Asignado 19.400,00 €`.
- Si antes se elige `Este mes` en Resumen (`period=month`), el mismo presupuesto muestra `2026-12-01 – 2026-12-31`, `Asignado 1.600,00 €`, y el desglose de `QA junio` desaparece.
- El usuario no ve el filtro que causa esos cambios y no puede cambiarlo desde la pestaña de Presupuestos.

## Requirements
- `Informes > Presupuestos` renderiza el mismo filtro de periodo que `Resumen`/`Flujos`: botones de preset (`Esta semana`, `Este mes`, `Este trimestre`, `Este año`, `Año anterior`, `Personalizado`) y el rango personalizado (`from`/`to`) con la misma lógica y validación.
- El filtro comparte el estado y los parámetros de URL ya existentes (`period`, `from`, `to`) con Resumen/Flujos: cambiarlo en Presupuestos actualiza el rango de Resumen/Flujos y viceversa, y se conserva al cambiar de pestaña o recargar.
- El desglose de cada presupuesto usa el rango visible elegido en ese filtro (comportamiento actual del cálculo), de modo que el usuario entiende y controla por qué `QA mensual (edit)` muestra un año o un mes y por qué el desglose de `QA junio` aparece o no según el rango.
- La tarjeta de cada presupuesto sigue mostrando su periodo actual (mensual = mes actual; único = `start..end`) y el histórico de 12 meses y los filtros de frecuencia/cuenta se mantienen.
- No hay ningún estado de periodo oculto ni cambios de datos al cambiar de pestaña sin que el filtro visible lo refleje.
- La copy del filtro y formatos de fechas deben ser coherentes con Resumen/Flujos en ES/EN.

## Tech Stack
React + TypeScript + TanStack Query + Lingui; estado de URL/preferencias existente en `ReportsSection`.

## Commands
- Tests SPA: `cd webui/webapp && npm test`
- Build SPA: `cd webui/webapp && npm run build`
- Tests JVM: `docker compose run --rm android-build :webui:testDebugUnitTest`
- i18n: `cd webui/webapp && npm run i18n:extract && npm run i18n:compile`

## Project Structure
- `webui/webapp/src/components/reports/ReportsSection.tsx` (renderizado/estado del filtro y pestañas; `showPeriod`)
- `webui/webapp/src/components/reports/BudgetsTab.tsx` (`getBudgetVariance(accountId, range.from, range.to)`)
- `webui/webapp/src/api.ts` (`getBudgetVariance`)
- `webui/webapp/src/components/reports/budgetProgress.ts`, `budgetProgress.test.ts`
- `webui/webapp/src/components/reports/ReportsSection.test.tsx`
- `webui/webapp/src/uiPreferences.ts` (si el filtro se persiste)
- `webui/API.md` (`GET /reports/budget-variance`)

## Code Style
Reutilizar el componente/controles de periodo de `ReportsSection` en lugar de duplicar lógica; mantener los parámetros de URL y helpers puros para rangos; copy con `t`/`<Trans>`.

## Testing Strategy
- Test de `ReportsSection`: el filtro de periodo aparece en la pestaña Presupuestos, al pulsar `Este mes`/`Este año` se actualiza la URL y el desglose, y el estado coincide al cambiar a Resumen.
- Test de rango personalizado y de persistencia al recargar/cambiar pestaña.
- Verificación manual con mock/sandbox: `?view=reports&tab=budgets` con `period=year` y `period=month`, y cambio desde la propia pestaña.
- Actualizar `webui/webapp/README.md` y `AGENTS.md` si cambia la documentación de qué pestañas comparten periodo.

## Boundaries
- Always: mantener la misma fuente de verdad de periodo que Resumen/Flujos; actualizar tests y `README.md` si cambia el QA switch; enlaces/URL compartidos.
- Ask first: añadir un selector de periodo nuevo distinto al de Resumen/Flujos o cambiar el cálculo de asignaciones/breakdown.
- Never: duplicar el filtro con estado local aislado, ocultar el periodo activo o romper la persistencia de `period`/`from`/`to`.

## Success Criteria
- En `Informes > Presupuestos` se ve el mismo filtro de periodo que en Resumen y cambiarlo actualiza el desglose y la URL.
- Cambiar `period` entre `year` y `month` desde Presupuestos o desde Resumen produce el mismo estado visible en ambas pestañas y nunca cambia el desglose sin que el filtro lo muestre.
- Tests SPA y build pasan; filtro y fechas funcionan en ES/EN.

## Out of Scope (Deferred)
- Cambiar el cálculo de progreso, rollover o asignaciones.
- Navegación entre meses dentro del informe de Presupuestos.
- Un selector de periodo independiente por presupuesto.

## Open Questions
- Ninguna. Decisión tomada: Presupuestos muestra el mismo filtro de periodo que Resumen/Flujos y comparte su estado/URL.
