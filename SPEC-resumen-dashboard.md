# Spec: resumen-dashboard — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Depende de [`SPEC-report-shell.md`](./SPEC-report-shell.md) y
[`SPEC-flows-breakdown.md`](./SPEC-flows-breakdown.md) ·
Hereda `webui/DESIGN.md` §Informes y la semántica de devoluciones de
`webui/API.md` §4.9.

## Objetivo

Que Resumen responda en 10 segundos «¿estoy sano este periodo?» sin
recorrer el resto de pestañas: flujo del periodo con su tasa de ahorro,
evolución, dónde se concentró el gasto, y alertas (presupuestos, dinero
disponible, invertido). No añade datos nuevos: reordena y jerarquiza lo
que `SummaryTab` ya calcula.

## Comportamiento actual

- KPIs: Ingresos, Gastado (neto de `returnsMinor`), Balance del periodo y
  Tasa de ahorro, con `Delta` vs periodo anterior. Después: `BalanceCard`,
  `EvolutionCard` (both), top-6 categorías de gasto con drill a Flujos y a
  operaciones, y tres tarjetas (dinero disponible por divisa, dinero
  invertido con fecha de valoración manual, presupuestos dentro/cerca/
  superados).

## Comportamiento nuevo

- Sin cabecera ni frase resumen adicional (decidido 2026-12-14): las
  cajas de KPIs actuales bastan como apertura. El orden de lectura pasa a
  ser: KPIs → evolución ingreso/gasto → principales categorías → alertas.
  `BalanceCard` (saldo histórico) se mantiene pero **deja de abrir la
  pantalla**: en Resumen se muestra en modo compacto tras la evolución, y
  el detalle completo vive en Patrimonio (evita duplicar el mismo gráfico
  en dos pestañas con rangos distintos).
- Principales categorías: top 6 de gasto con delta por fila si la
  comparación está activa (campo de `reports-api-contract`); «Ver en
  Flujos» abre Flujos filtrado por esa categoría, como hoy.
- Tarjeta de presupuestos: además de los contadores dentro/cerca/
  superados, lista hasta 3 presupuestos **solo si hay alguno cerca del
  límite o superado** (decidido 2026-12-14; si todos van bien, basta el
  contador); cada uno con «Ver operaciones», reutilizando la lógica de
  alertas de `BudgetsTab`
  (`budgetProgress.ts`). Si llega `budget-variance`, la tarjeta enlaza
  también a la variación (spec `presupuestos-variance`).
- Tarjetas de dinero disponible e invertido: sin cambios de cálculo.
  Dinero disponible suma por divisa y nunca mezcla divisas; invertido
  muestra valor con último precio manual y fecha, coste solo si
  `costKnown` (reglas vigentes).
- Acceso visible a `informe-anual`: botón/ancla «Ver los últimos 12
  meses» tras la evolución.

## Ficheros probables

- `webui/webapp/src/components/reports/SummaryTab.tsx` (reordenar; sin
  cabecera adicional, las cajas de KPIs actuales quedan como apertura)
- `webui/webapp/src/components/reports/shared.tsx` (solo si `Kpi`/`Delta`
  necesitan una variante; preferir no tocar)
- `webui/webapp/src/components/reports/BalanceCard.tsx` (modo compacto
  ya existe: sin tocar su contrato)
- Tests existentes de `ReportsSection` y regresión visual del mock

## Criterios de éxito

- Con datos del mock, las cajas de KPIs muestran ingreso, gastado neto,
  balance y tasa; con ingresos 0, la tasa es `—` y no «NaN».
- El gastado del KPI coincide con `|expensesMinor| − returnsMinor` del
  payload.
- Activar comparación muestra deltas en KPIs y en el top de categorías;
  sin comparación, ningún delta fantasma.
- En móvil 390×844 las cajas no desbordan y el botón al informe anual es
  alcanzable sin scroll horizontal.
- Sin errores de consola en el mock en ambos temas y locales.

## Boundaries

- Always: ninguna cifra nueva calculada en cliente salvo la tasa ya
  existente (`balance/income`); `Money` con scope `totals` en agregados.
- Ask first: eliminar la banda de KPIs (sería pérdida de información;
  la propuesta la conserva).
- Never: llamar «ganancia» al cambio de saldo (regla vigente de
  `DESIGN.md`); mezclar divisas en la tarjeta de disponible.

## Fuera de alcance

- Widgets personalizables por el usuario (tipo Actual Budget).
- Cifras «saludables» de referencia (ahorro objetivo editable): la tasa
  se muestra sin juicio de valor en V1.

## Decisiones (2026-12-14)

- La tarjeta de presupuestos solo lista presupuestos cuando hay alguno
  cerca del límite o superado; sin avisos, solo contadores.
- No quedan preguntas abiertas en este módulo.
