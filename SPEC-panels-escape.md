# Spec: panels-escape — V1

## Objective
Hacer que los paneles laterales de drill-down de Informes se cierren con la tecla `Escape`, con el mismo comportamiento que el resto de paneles (detalle de transacción, detalle de presupuesto, editores).

## Current Behavior
- Los paneles abiertos desde `Ver operaciones` / `Ver movimientos` en Informes (`Resumen`, `Flujos`, `Patrimonio`, `Presupuestos`) permanecen abiertos al pulsar `Escape`.
- Solo se cierran con el botón `Cerrar` o con el botón Atrás del navegador.

## Requirements
- Con un panel de drill-down de Informes abierto, `Escape` lo cierra y ejecuta el mismo cierre que el botón/Back (pop del historial de `useHistoryPanel`, foco de vuelta al disparador si el panel lo hacía).
- Si hay paneles apilados (por ejemplo un editor sobre un detalle), solo responde el panel superior (`isTopPanel`); `Escape` no cierra el panel inferior.
- `Escape` no debe cerrar un panel si el foco está en un control que consume `Escape` (dropdown de `SearchSelect`, selector de fecha, etc.) sin antes cerrar ese control, siguiendo el comportamiento existente.
- Mantener cierre por botón, click en overlay y botón Atrás.

## Tech Stack
React + TypeScript + hooks `useFocusTrap`/`isTopPanel` y `useHistoryPanel`.

## Commands
- Tests SPA: `cd webui/webapp && npm test`
- Build SPA: `cd webui/webapp && npm run build`

## Project Structure
- `webui/webapp/src/components/reports/FlowsTab.tsx`
- `webui/webapp/src/components/reports/SummaryTab.tsx`
- `webui/webapp/src/components/reports/AccountsTab.tsx` / `BudgetsTab.tsx` (paneles de drill-down)
- `webui/webapp/src/useFocusTrap.ts`
- `webui/webapp/src/components/reports/ReportsSection.test.tsx`

## Code Style
Usar el patrón ya existente en `TransactionPanel.tsx`/`BudgetDetailPanel.tsx`: `useEffect` con listener de `keydown` sobre `window`, comprobando `event.key === 'Escape'` y `isTopPanel(panelRef.current)`, y `useFocusTrap` para el foco.

## Testing Strategy
- Añadir tests en `ReportsSection.test.tsx`: abrir cada tipo de drill-down, disparar `Escape` y verificar que el diálogo desaparece; mantener test de que el botón/Back sigue cerrando.
- Test de paneles apilados si existe un caso en Informes.
- Verificación manual en escritorio y móvil con teclado.

## Boundaries
- Always: respetar `isTopPanel`, no cerrar dos paneles con un solo Escape, mantener restauración de foco.
- Ask first: cambiar el comportamiento de cierre con Back o el historial de paneles.
- Never: cerrar el panel cuando Escape se usa para cerrar un dropdown interno; romper `useHistoryPanel`.

## Success Criteria
- `Escape` cierra cada panel de drill-down de Informes; el foco vuelve al elemento que lo abrió.
- Botón cerrar, overlay y Back siguen funcionando.
- Tests existentes y nuevos pasan y build SPA compila.

## Out of Scope (Deferred)
- Cambiar el diseño o el contenido de los paneles de drill-down.
- Añadir atajos de teclado nuevos.

## Open Questions
- Ninguna. Se aplica el patrón de `TransactionPanel`/`BudgetDetailPanel`.
