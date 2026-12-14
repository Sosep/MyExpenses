# Spec: reports-api-contract — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Hereda `AGENTS.md`, `webui/API.md` §4.9 y §presupuestos, y `DESIGN.md`.
No implementar hasta aprobación humana de esta spec.

## Objetivo

Cerrar los tres huecos de datos que la investigación
(`research/2026-12-14-informes-referencias.md` §6) encontró frente al canon,
con cambios aditivos y retrocompatibles en `/api/v1/reports/*`:

1. Delta por fila del reparto frente al periodo anterior (hoy la SPA pide
   `breakdown` dos veces y solo compara totales).
2. Activos vs deudas por punto en `balance-series` (hoy solo saldo neto).
3. Presupuesto vs real por categoría en un payload (`budget-variance`),
   con la misma regla de divididas que el presupuesto
   (`TOTAL_IF_ALL_PARTS_MATCH`).

Más dos piezas de soporte: criterios en `/reports/summary` (payee/method/
tag/status/categoría) para que el KPI se estreche con el filtro mostrable,
drill-down por cuenta+rango en `/reports/transactions`, y totales de 12
meses para el informe anual.

## Comportamiento actual

- `GET /reports/breakdown?accountId&from&to&by&type&categoryId` devuelve
  `{id,label,amountMinor,count,share}` + `totalMinor`; sin campo de periodo
  anterior. `share` se calcula sobre el total de las filas devueltas.
- `GET /reports/balance-series` devuelve por divisa `series[].balanceMinor`
  y totales por cuenta/divisa; no separa positivo/negativo.
- El gasto por categoría de un presupuesto vive en
  `GET /budgets/{id}/breakdown?year&second` (periodo único) y el reparto
  general en `/reports/breakdown`; cruzarlos en cliente descuadra periodos.
- `GET /reports/summary?accountId&from&to` no acepta criterios: el KPI de
  Gastos/Ingresos no se estrecha con el filtro de categoría (hueco ya
  anotado en `AGENTS.md`, sección Open work).
- `GET /reports/transactions` exige `by`+`id`; no hay listado por
  cuenta+rango sin grupo.
- `GET /reports/grouped?grouping=MONTH` devuelve filas por mes; no hay
  total ni media del intervalo en el payload.

## Comportamiento nuevo (contrato)

Todos los campos nuevos son opcionales y se omiten cuando no aplican
(convención «los campos nulos se omiten», `API.md` §2). Un cliente anterior
sigue funcionando sin cambios.

### 1. `breakdown` con comparación

- Parámetro opcional `compare=previous`. Otro valor: `400 invalid_compare`.
- El periodo anterior es el inmediatamente anterior de igual longitud
  (`[from − duración, from − 1 día]`), calculado en servidor con la misma
  semántica que ya usa la SPA (`previousRange` en `reportUi.ts`).
- Cada fila añade `previousAmountMinor`, `previousCount` y
  `previousShare` (sobre `previousTotalMinor`, campo nuevo del DTO).
- Filas: unión de ids del periodo actual y del anterior. Id ausente en un
  periodo ⇒ importe 0, count 0, share 0 en ese periodo. `totalMinor` y
  `share` siguen refiriéndose al periodo actual filtrado.
- Orden: importe actual descendente; las filas solo-anteriores, al final,
  por importe anterior descendente.
- Se mantiene la semántica de devoluciones y de partes de dividida de
  `API.md` §4.9 (`type=expense` incluye devoluciones; `by=category` agrega
  partes). `categoryId` repetible sigue expandiendo la rama.

### 2. `balance-series` activos/deudas

- Cada punto de `totals[].series` añade `assetsMinor` y `debtsMinor`:
  suma de saldos positivos y magnitud de la suma de saldos negativos de las
  cuentas de esa divisa en esa fecha. Invariante:
  `assetsMinor − debtsMinor == balanceMinor` en cada punto.
- Clasificación por signo del saldo en la fecha (no por tipo de cuenta).
  Limitación declarada: una cuenta de pasivo con saldo positivo cuenta
  como activo; se documenta en `API.md`.
- Sin conversión entre divisas: se mantiene `mixedCurrencies` y una
  entrada por divisa. `accounts[]` no cambia.

### 3. `GET /reports/budget-variance` (nuevo)

- Parámetros: `accountId` opcional (omitido = cuentas de informe;
  `all` = todas las incluidas en totales), `from`, `to` (obligatorios,
  inclusivos; `from > to` ⇒ `400 invalid_range`).
- Respuesta: lista de presupuestos que solapan el rango, cada uno con:
  `budgetId`, `title`, `accountId`, `currency`, `fractionDigits`,
  `grouping`, `periodStart`/`periodEnd` del solape,
  `allocatedMinor`, `spentMinor`, `remainingMinor`, `unaccountedMinor`, y
  `categories[]` con `{categoryId, label, level, parentId,
  allocatedMinor, spentMinor, varianceMinor, share}`.
- `spentMinor` usa la regla del presupuesto: dividida completa dentro del
  filtro cuenta una vez con su total (`TOTAL_IF_ALL_PARTS_MATCH`); el
  reparto por categoría atribuye por partes, igual que
  `/budgets/{id}/breakdown`. `unaccountedMinor` reconcilia el total con
  las filas (sin categoría y ajuste de splits), como en aquel endpoint.
- `allocatedMinor`: suma de asignaciones de los periodos **completos**
  del presupuesto contenidos en `[from,to]`. Si el rango no contiene
  ningún periodo completo, `allocatedMinor` se omite (nunca prorratear).
  `varianceMinor = allocatedMinor − spentMinor` (signo: positivo =
  margen, negativo = exceso); se omite si no hay asignación.
- `share` = `spentMinor` de la fila sobre `spentMinor` del presupuesto
  (0 si el total es 0). Filas con asignado 0 y gastado 0 no aparecen.
- AccountId desconocida ⇒ `404 account_not_found`, como en el resto.

### 4. Criterios en `/reports/summary`

- Acepta los mismos criterios que `/transactions` (§4.5): `categoryId`
  repetible (rama), `payeeId`, `tagId`, `methodId`, `status` repetibles,
  con OR dentro de cada dimensión y AND entre dimensiones; reutiliza la
  misma validación y errores (`400 invalid_categoryId`, etc.).
- `incomeMinor`, `expensesMinor`, `netMinor`, `count` y `returnsMinor` se
  calculan **después** de aplicar los criterios, con la semántica actual de
  devoluciones y partes (`API.md` §4.9). La forma de la respuesta no cambia.
- Alcance incluido solo si la UI los mostrará (`report-shell`): si un
  criterio se implementa aquí pero la UI no lo expone, igualmente queda
  cubierto por tests de contrato.

### 5. Drill-down por cuenta+rango y totales anuales

- `/reports/transactions`: si faltan `by`/`id` pero viene `accountId`
  concreto con `from`/`to`, devuelve el listado paginado de la cuenta en
  el rango (comportamiento actual con `by`+`id` no cambia). Sin
  `accountId` válido y sin grupo ⇒ `400`.
- Nuevo `GET /reports/annual?accountId&to` (o `from`/`to` de 12 meses):
  devuelve meses (`YYYY-MM`, ingreso, gasto con signo, neto, nº ops y
  `budgetAllocatedMinor` opcional), `totals` del intervalo y media
  mensual por campo, calculados en servidor. Forma exacta en el plan;
  esta spec fija: ningún total del año se suma en cliente.
  `budgetAllocatedMinor` por mes = suma de asignaciones de los
  presupuestos mensuales de las cuentas seleccionadas para ese mes
  (decidido 2026-12-14; se omite si ese mes no tiene ninguno).

## Ficheros probables

- `webui/src/main/java/org/totschnig/webui/api/ApiRoutes.kt` (rutas)
- `webui/src/main/java/org/totschnig/webui/api/ApiQueries.kt` (consultas)
- `webui/src/main/java/org/totschnig/webui/api/ApiDtos.kt` (DTOs)
- `webui/src/test/java/org/totschnig/webui/api/ApiRoutesTest.kt`
- `webui/webapp/src/types.ts`, `webui/webapp/src/api.ts` (tipos cliente)
- `webui/webapp/dev/mock-server.mjs` + `mockServer.test.ts` (paridad mock)
- `webui/API.md` (contrato, en el mismo commit)

## Criterios de éxito

- `breakdown?compare=previous`: fila solo en anterior aparece con actual 0;
  `share` actual suma 100 sobre el filtrado; sin `compare`, la respuesta
  es byte-equivalente en campos a la actual.
- `balance-series`: en cada punto y divisa del fixture,
  `assetsMinor − debtsMinor == balanceMinor`; el último punto sigue
  reconciliando con `currentBalanceMinor` (`BalanceMathTest`).
- `budget-variance`: con un split completo dentro del filtro, el total del
  presupuesto cuenta el padre una vez y `Σ filas + unaccounted == spent`;
  rango sin periodo completo omite `allocatedMinor`.
- `summary` con `categoryId` de rama devuelve el mismo total que la suma
  de `/transactions` con ese criterio en el fixture.
- `unit` Kotlin y mock en verde (comandos de la base común); `API.md`
  actualizado en el mismo commit.

## Boundaries

- Always: cambios aditivos; errores con el código HTTP y `error` de
  `API.md` §2; tests JVM antes que dispositivo; reglas de dominio en el
  módulo `:myExpenses`, `:webui` solo adapta HTTP.
- Ask first: cualquier campo obligatorio nuevo en respuestas existentes;
  tocar el provider/`TRANSACTIONS_EXTENDED`; cambiar la semántica de
  devoluciones o de `TOTAL_IF_ALL_PARTS_MATCH`.
- Never: convertir divisas en totales (solo base explícita donde ya se
  hace); prorratear asignaciones; devolver listas vacías ante error SQL.

## Fuera de alcance

- Prorrateo de asignaciones para rangos parciales.
- Activos/pasivos por tipo de cuenta (se usa signo; ver limitación).
- Serie histórica de valoración de carteras (no hay precios históricos
  agregados en la API; lo trata `inversiones-asignacion` como deferred).

## Decisiones (2026-12-14)

- `compare=previous`: el rango anterior lo calcula el servidor, de igual
  longitud, sin fechas explícitas del cliente.
- `budget-variance`: los presupuestos se evalúan por periodos completos
  —en la práctica, por meses completos—; nunca se parte un periodo para
  prorratear su asignación. Un rango de 3 meses suma los 3 periodos
  mensuales completos que contiene.
- Los criterios de `summary` entran en V1: todo filtro visible en la UI
  estrecha también los KPIs.
- No quedan preguntas abiertas en este módulo.
