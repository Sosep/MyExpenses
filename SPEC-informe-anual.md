# Spec: informe-anual — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Depende de [`SPEC-flows-breakdown.md`](./SPEC-flows-breakdown.md),
[`SPEC-report-shell.md`](./SPEC-report-shell.md) y
[`SPEC-reports-api-contract.md`](./SPEC-reports-api-contract.md) ·
Hereda `webui/API.md` §4.9 (`grouped`) y las convenciones de fechas/meses.

## Objetivo

Dar la vista de conjunto que ninguna pantalla actual da: los últimos 12
meses en una tabla —ingreso, gasto, neto y tasa de ahorro por mes, con
totales y medias— equivalente al *YearlyReport* de Vertex42 y a la matriz
de YNAB. Vive como **sección de Resumen** en V1 (ancla desde Resumen y
desde Flujos), no como pestaña propia.

## Comportamiento actual

- `grouped?grouping=MONTH` devuelve filas por mes con
  `incomeMinor/expensesMinor/transfersMinor/totalMinor`, `year` y
  `second` base 0 (noviembre = 10) y `firstDate` por grupo. La SPA usa
  estos datos para el gráfico de evolución, no como tabla anual con
  totales del intervalo.

## Comportamiento nuevo

- Fuente: `GET /reports/annual` del contrato nuevo — meses del intervalo
  con ingreso/gasto/neto/nº ops, más `totals` (sumas y media mensual por
  campo) calculados en servidor. Ningún total del año se suma en cliente.
- Intervalo fijo y rotulado: **últimos 12 meses hasta hoy** (1 del mes de
  hace 11 meses → hoy), independiente del preset de periodo de pantalla
  para que «el año» signifique siempre lo mismo. La cabecera dice el
  intervalo exacto («dic 2025 – nov 2026»).
- Tabla (desktop): columnas Mes · Ingresos · Gastos · Neto · Tasa de
  ahorro · Presupuestos (asignado) · Operaciones. Gastos con la semántica
  vigente (netos de devoluciones según el payload de `grouped`; neto =
  ingreso + gasto con signo del servidor). Tasa por mes =
  neto/ingreso si ingreso > 0, si no `—`. Fila final de totales y media
  mensual desde `totals`.
- Columna «Presupuestos (asignado)» **incluida en V1** (decidido
  2026-12-14): por mes, la suma en servidor de las asignaciones de los
  presupuestos **mensuales** de las cuentas seleccionadas para ese mes
  (campo `budgetAllocatedMinor` del endpoint anual). Si un mes no tiene
  presupuestos mensuales aplicables, la celda va vacía (`—`), nunca 0
  inventado. La fila de totales lleva también su suma del servidor. Es
  la asignación, no un límite del gasto total del mes: la cabecera lo
  rotula «Presupuestos asignados» para no prometer un techo global.
- Cuenta: respeta la cuenta global de `report-shell` («Todas» usa la
  agregación a divisa base ya existente en `summary`/`breakdown`;
  una cuenta usa la suya). Divisa y `fractionDigits` de la respuesta.
- Debajo, mini-gráfico de barras ingreso/gasto por mes reutilizando
  `Chart` con los meses del mismo payload (sin segunda llamada).
- Cada fila enlaza a Flujos con el rango de ese mes (from = día 1,
  to = último día), para bajar al desglose sin cambiar de pestaña
  mentalmente: Flujos abre ya filtrado por fechas de ese mes.
- Export CSV de la tabla incluida vía `report-shell` (mismo botón).

## Ficheros probables

- `webui/webapp/src/components/reports/AnnualSection.tsx` (nuevo,
  montado desde Resumen)
- `webui/webapp/src/components/reports/SummaryTab.tsx` (ancla/a11y)
- `webui/webapp/src/api.ts` (`getAnnual`), `webui/webapp/src/types.ts`
- Mock: handler `annual` en `dev/mock-server.mjs` con el mismo fixture
  de 12 meses (`MOCK_QA_SEED=1` lo puebla)

## Criterios de éxito

- Con el fixture, la suma de los 12 netos de la tabla coincide con
  `totals.netMinor` del payload, y la media mensual es
  `totals.netMinor / 12` con el redondeo del servidor.
- Un mes sin ingresos muestra tasa `—` y no rompe la fila.
- Pulsar un mes abre Flujos con `from`/`to` de ese mes y el mismo total de
  gasto que la fila.
- Con `accountId=all` y cuentas en dos divisas, los meses vienen en la
  divisa base del servidor y la cabecera lo nombra; nunca se promedian
  monedas sin convertir.
- Móvil 390×844: la tabla se presenta como tarjetas por mes (mes, neto,
  tasa) sin scroll horizontal; la tabla completa queda en `details`.

## Boundaries

- Always: meses del servidor con su base 0 (`second`); la SPA convierte
  `YYYY-MM` solo en el borde de llamada (regla vigente).
- Ask first: cambiar el intervalo fijo (p. ej. año natural) — cambia la
  definición de «el año» y el deep link.
- Never: sumar meses en cliente para el total; inventar meses sin
  movimientos como filas con 0 si el contrato decide omitirlos (debe
  quedar fijado en el plan y ser consistente con `grouped`).

## Fuera de alcance

- Comparación año vs año anterior como pantalla (el toggle de pantalla
  ya compara meses sueltos vía Flujos).
- Matriz mes × categoría completa (la profundidad por categoría vive en
  Flujos con rango de un mes).

## Decisiones

- Intervalo: últimos 12 meses hasta hoy, fijo y rotulado (decidido
  2026-12-14).
- Meses sin movimientos: aparecen con ceros; la media mensual divide
  entre 12 (decidido 2026-12-14). El plan lo fija contra `grouped` para
  que evolución y anual coincidan.
- Columna «Presupuestos (asignado)» incluida en V1, solo presupuestos
  mensuales y solo cuando hay asignación para ese mes; si no, `—`
  (decidido 2026-12-14).

## Open questions

Ninguna.
