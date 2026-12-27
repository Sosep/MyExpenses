# Spec: reports-balance-series — V1

## Objective
Corregir la serie histórica de saldos para que `GET /api/v1/reports/balance-series` responda `200` en rangos válidos sin movimientos y agregue cada movimiento en su fecha real. La gráfica/tabla “Evolución de mis saldos” debe reflejar los cambios de saldo por día, semana o mes, y mostrar un estado vacío o plano en lugar de `Internal server error` cuando no hay actividad.

## Current Behavior
- `GET /api/v1/reports/balance-series?accountIds=1&from=2026-01-01&to=2026-01-28` devuelve `500 Internal server error`.
- Un rango anual con movimientos de mayo a noviembre solo cambia una vez (`+4995,35 €` el `2026-09-02`).
- En junio, el cambio neto `+464,99 €` aparece entero el `2026-06-23`; en julio `+647,16 €` el `2026-07-25`; en agosto `+899,53 €` el `2026-08-07`.
- La UI muestra `Internal server error` al elegir `RANGO = 1 mes` (2026-12-27 sin movimientos recientes) y oculta gráfica/tabla.

## Requirements
- Un rango válido sin movimientos devuelve `200` con la serie densa de `bucketDates(from, to, granularidad)`, saldo constante igual a `openingBalanceMinor + movimientos anteriores a from`, y `granularityFallback` calculado como hoy.
- La consulta agrupa por día calendario real en la misma zona horaria que las fechas mostradas en la lista de transacciones; cada día con movimientos aporta su importe en su fecha, no en una fecha arbitraria del mes.
- Mantener las reglas de saldo: splits cuentan por su padre, transferencias con signo por cuenta, `VOID`/archivados excluidos, `startBalanceMinor` incluye movimientos anteriores a `from`, y el último punto cuadra con `currentBalanceMinor` cuando `to` cubre el último movimiento.
- Funciona con una cuenta y con varias cuentas/divisas (totales por divisa sin conversión).
- En UI, un rango vacío no muestra banner de error; muestra la gráfica/tabla plana o el estado vacío existente. Solo errores reales muestran banner localizado (nunca el texto crudo `Internal server error` en español).
- Al cambiar `RANGO` entre `1 mes`, `1 año`, etc. la UI se recupera sin recargar y sin dejar el error pegado.

## Tech Stack
Kotlin/Ktor en `:webui`, React + TypeScript + TanStack Query + Lingui en `webui/webapp`, SQLite/`TransactionProvider` en la app Android.

## Commands
- Compilar Kotlin: `docker compose run --rm android-build :webui:compileDebugKotlin`
- Tests JVM: `docker compose run --rm android-build :webui:testDebugUnitTest`
- Lint Kotlin: `docker compose run --rm android-build :webui:ktlintCheck`
- Tests SPA: `cd webui/webapp && npm test`
- Build SPA: `cd webui/webapp && npm run build`
- i18n si añade copy: `cd webui/webapp && npm run i18n:extract && npm run i18n:compile`

## Project Structure
- `webui/src/main/java/org/totschnig/webui/api/ApiQueries.kt` (`queryBalanceSeries`)
- `webui/src/main/java/org/totschnig/webui/api/BalanceMath.kt`
- `webui/src/test/java/org/totschnig/webui/api/` (`BalanceMathTest.kt`, `ApiRoutesTest.kt`)
- `webui/webapp/src/components/reports/BalanceCard.tsx`, `ReportsSection.tsx`, `SummaryTab.tsx`, `AccountsTab.tsx`
- `webui/webapp/src/components/reports/ReportsSection.test.tsx`
- `webui/API.md`, `AGENTS.md`

## Code Style
Kotlin ktlint/detekt; funciones puras en `BalanceMath.kt` y acceso a datos/provider en `ApiQueries.kt`. TypeScript con componentes funcionales, hooks de datos existentes (`useAsync`/`useQuery`) y copy con `t`/`<Trans>`.

## Testing Strategy
- JVM: añadir casos en `BalanceMathTest` para días repartidos en un mes y rango vacío; en `ApiRoutesTest` cubrir `balance-series` 200 con rango vacío y con movimientos en varios días (fixture fake).
- SPA: test de `ReportsSection`/`BalanceCard` con rango vacío sin crash y con error real mostrando banner.
- Verificación manual con mock y con el sandbox: `RANGO = 1 mes`, `1 año`, `Por cuenta`, `Diario/Semanal/Mensual`, y comprobar que el saldo final coincide con `currentBalanceMinor`.

## Boundaries
- Always: mantener el contrato de `API.md` (campos DTO y parámetros), ejecutar tests Kotlin y SPA, actualizar `API.md`/`AGENTS.md` si cambia una regla.
- Ask first: cambiar la forma de la respuesta, tocar el provider Android fuera de la consulta de saldos o añadir dependencias.
- Never: calcular totales sumando páginas en el cliente, hacer conversiones de divisa en la serie, romper la reconciliación del último punto.

## Success Criteria
- `/reports/balance-series` con `from=2026-01-01&to=2026-01-28` devuelve `200` y una serie de 28 puntos con saldo constante `0`.
- Para 2026, los movimientos de junio producen cambios en sus fechas reales y el último punto es `499535`; el saldo final coincide con `/accounts.currentBalanceMinor`.
- `Informes > Patrimonio` y `Resumen` con `RANGO = 1 mes` sin movimientos no muestran `Internal server error`.
- `BalanceMathTest`, `ApiRoutesTest`, tests SPA y `:webui:compileDebugKotlin` pasan.

## Out of Scope (Deferred)
- Nuevos rangos, granularidades o indicadores de la gráfica.
- Exportación CSV distinta de la existente.
- Cambios en el cálculo del saldo actual de cuentas.

## Open Questions
- Ninguna. El tiempo/zona debe ser el mismo que usa la lista de transacciones y las fechas ISO del API.
