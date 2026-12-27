# Spec: i18n-copy — V1

## Objective
Eliminar textos sin traducir y formatos de fecha/periodo inconsistentes entre español e inglés en las pantallas afectadas por la QA: Informes, Presupuestos, Datos de la app y editor de cuentas, además de no mostrar errores crudos del servidor.

## Current Behavior
- En UI española de Informes: `No category`, `No payee`, `No method`, `Internal server error`.
- En UI inglesa, las tarjetas/detalle de presupuestos mensuales muestran `diciembre de 2026`; los presupuestos únicos muestran `1/6/26 - 30/6/26` en ambos idiomas (ambiguo en inglés).
- En `Datos de la app > Métodos` y en el editor de cuenta los tipos se muestran como `BANK`, `CASH`, `CCARD`, `INVST`, `ASSET`, `LIABILITY`.

## Requirements
- Textos de grupos sin valor en Informes/localizaciones:
  - ES: `Sin categoría`, `Sin beneficiario`, `Sin método` (y equivalentes para etiqueta si aparecen).
  - EN: `No category`, `No payee`, `No method` (mantener).
  - Deben salir de Lingui `t`/`<Trans>` con `msgstr` en `src/locales/es/messages.po` y `en/messages.po`.
- Errores de API en UI: mapear errores conocidos a copy localizada (`No se pudo cargar el informe.` / `Could not load this report.`) y no mostrar `Internal server error` crudo en español; mantener el detalle técnico solo en consola/logs.
- Fechas/periodos de presupuestos:
  - Formatear el periodo mensual con el locale activo: ES `diciembre de 2026`, EN `December 2026`.
  - Formatear rangos de presupuesto único con el locale activo y sin ambigüedad: ES `1 jun 2026 – 30 jun 2026` (o formato local equivalente coherente), EN `1 Jun 2026 – 30 Jun 2026`; nunca `1/6/26 - 30/6/26`.
  - Aplicar a tarjetas de Presupuestos, detalle de presupuesto, informe de Presupuestos y textos de la pestaña de presupuestos.
- Tipos de cuenta localizados en UI (sin cambiar los códigos del API):
  - ES: `Efectivo`, `Cuenta bancaria`, `Tarjeta de crédito`, `Inversión`, `Activo`, `Pasivo`.
  - EN: `Cash`, `Bank account`, `Credit card`, `Investment`, `Asset`, `Liability`.
  - Aplicar en `Datos de la app > Métodos` (columna tipos de cuenta), editor de cuenta/cartera y cualquier selector de tipo.
- No traducir datos del usuario (títulos de presupuesto, notas, etiquetas).

## Tech Stack
React + TypeScript + Lingui (`t`/`<Trans>`), `Intl.DateTimeFormat`/helpers existentes de `format.ts`.

## Commands
- Tests SPA: `cd webui/webapp && npm test`
- Extraer/compilar copy: `cd webui/webapp && npm run i18n:extract && npm run i18n:compile`
- Build SPA: `cd webui/webapp && npm run build`
- Verificación mock: `cd webui/webapp && npm run mock`

## Project Structure
- `webui/webapp/src/locales/es/messages.po`, `en/messages.po`
- `webui/webapp/src/components/reports/FlowsTab.tsx`, `SummaryTab.tsx`, `BudgetsTab.tsx`, `AnnualSection.tsx`
- `webui/webapp/src/components/Budgets.tsx`, `BudgetDetailPanel.tsx`
- `webui/webapp/src/components/AppData.tsx`, `AccountEditor.tsx`, `PortfolioSetupDialog.tsx`
- `webui/webapp/src/appDataUi.ts` (`accountTypeNames`), `accountUi.ts` (`accountTypeName`/helpers)
- `webui/webapp/src/format.ts`, `format.test.ts`
- `webui/webapp/src/api.ts` (`describeError`)
- `webui/DESIGN.md` si se documenta un formato de fecha.

## Code Style
Todo texto visible con `t`/`<Trans>`; fechas con helpers de `format.ts` que reciban el locale activo; no concatenar meses en español a mano ni usar `toLocaleDateString('es-ES')` fijo.

## Testing Strategy
- Tests de `format.ts` para meses/rangos en `es` y `en` (incluido presupuesto único y mensual).
- Tests de componente/render en Presupuestos/Informes para comprobar `December 2026` en EN y `diciembre de 2026` en ES; y ausencia de `No category`/`No method` en ES.
- Test de mapeo de tipos de cuenta en ES/EN y de error localizado.
- Verificación manual con `?locale=es` / `?locale=en` y cambio de idioma en caliente.

## Boundaries
- Always: actualizar ambos `.po` y compilar Lingui; mantener los códigos del API intactos; probar ambos idiomas y temas.
- Ask first: cambiar el DTO del API para añadir etiquetas localizadas o cambiar los formatos de fecha del resto de pantallas.
- Never: hardcodear meses en un idioma, usar `Internal server error` como copy de usuario, traducir datos del usuario.

## Success Criteria
- En ES no aparecen `No category`, `No payee`, `No method` ni `Internal server error`; en EN no aparece `diciembre de 2026` en presupuestos; los rangos únicos se muestran localizados y sin el formato `1/6/26 - 30/6/26`.
- Tipos de cuenta legibles en ES/EN en Datos y editores, con códigos internos sin cambios.
- `npm run i18n:compile`, `npm test` y `npm run build` pasan.

## Out of Scope (Deferred)
- Localizar nombres de divisas/activos más allá de lo ya soportado.
- Añadir nuevos idiomas.
- Cambiar el idioma del servidor o de logs.

## Open Questions
- Ninguna. Se asume formato de fecha corto con mes abreviado y año (`1 jun 2026 – 30 jun 2026` / `1 Jun 2026 – 30 Jun 2026`) para eliminar ambigüedad.
