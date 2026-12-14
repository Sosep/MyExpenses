# Spec: report-shell — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Depende de [`SPEC-reports-api-contract.md`](./SPEC-reports-api-contract.md) ·
Hereda `AGENTS.md`, `webui/DESIGN.md` §Informes y `webui/API.md` §4.2.

## Objetivo

Reducir las 6 pestañas actuales (Resumen, Gastos, Ingresos, Cuentas,
Inversiones, Presupuestos) a 5 —Resumen, Flujos, Patrimonio, Presupuestos,
Inversiones— con una barra de filtros común donde aplica, enlaces antiguos
funcionando, y exportación CSV de lo visible. Es la carcasa sobre la que
montan las demás specs de UI; no añade datos.

## Comportamiento actual

- `REPORT_TAB_VALUES` = `summary|expenses|income|accounts|investments|budgets`
  (`ReportsSection.tsx`); periodo y comparación solo en Resumen/Gastos/
  Ingresos; Cuentas usa su propio rango; Presupuestos e Inversiones, filtros
  propios. Cada pestaña escribe el estado en la URL con `replaceState` y en
  `ui-preferences` (`reportTab`, `reportPeriod`, `reportCompare`,
  `reportBalanceRange`, `reportAccountIds`).

## Comportamiento nuevo

### Pestañas y navegación

- Nuevo valor de pestaña `flows` (Gastos/Ingresos fusionados, ver
  `SPEC-flows-breakdown.md`). `summary`, `accounts`, `investments`,
  `budgets` conservan id; solo cambia la etiqueta visible de `accounts`
  (Patrimonio), sin tocar el valor persistido.
- Compatibilidad: `?tab=expenses` abre Flujos con tipo=gasto;
  `?tab=income` con tipo=ingreso. Un `reportTab` guardado antiguo
  (`expenses`/`income`) se lee igual y se reescribe como `flows` + tipo.
  El enum aceptado por `GET/PUT /ui-preferences` admite los valores viejos
  y el nuevo; un valor desconocido sigue siendo `422`.
- Parámetro nuevo de URL/preferencia de pantalla: `flowType`
  (`expense|income|both`), solo en Flujos. La URL sigue siendo la fuente
  del deep link; los cambios de filtro usan `replaceState` (no crean
  entradas de historial), como hoy.

### Filtros globales

- Periodo (`week|month|quarter|year|lastYear|custom`) y comparación
  (`none|previous`) visibles en Resumen y Flujos.
- Cuenta única para toda la web: Informes usa la misma cuenta recordada
  que el resto de pantallas (topbar/Transacciones, preferencia
  `accountId`); la última elección vale en todas partes, sin clave
  propia de Informes. La selección múltiple de cuentas del gráfico de
  Patrimonio es la única excepción: compara varias series a la vez y se
  conserva como selección propia de ese gráfico.
- `flowType` persiste entre visitas, como el resto de elecciones de
  Informes (decidido 2026-12-14).
- Presupuestos conserva su filtro de cuenta/frecuencia y su periodo
  propio; Patrimonio, su rango de saldos; Inversiones, su selector de
  cartera. Si un filtro no aplica a una pantalla, no se renderiza.
- Regla de honestidad: todo filtro visible estrecha también los KPIs de
  esa pantalla. Si `summary` aún no aceptara un criterio, ese filtro no
  se muestra en esta spec (entra con `reports-api-contract`).

### Exportación CSV

- Botón «Exportar CSV» por pantalla en Resumen (top categorías),
  Flujos (desglose visible), Patrimonio (tabla de cuentas) e Informe
  anual; genera en cliente desde los DTO ya cargados (sin endpoint).
- Nombre: `informes-<pantalla>-<desde>-<hasta>.csv`. Escape de comillas
  según RFC 4180; cabeceras localizadas por Lingui.
- Privacidad: si el switch que oculta esa clase de importes está activo
  (`hideTotals` en agregados, `hideTransactions` en filas), el botón no
  se ofrece y se muestra la nota «Muestra los importes para exportar».
  Nunca se exportan importes enmascarados ni se revelan sin acción
  explícita del usuario.
- La exportación respeta el orden, el filtro y el periodo visibles: lo
  que ves es lo que sale.

## Ficheros probables

- `webui/webapp/src/components/reports/ReportsSection.tsx`
- `webui/webapp/src/reportUi.ts`, `webui/webapp/src/preferences.ts`,
  `webui/webapp/src/uiPreferences.ts` (validadores y claves)
- `webui/webapp/src/components/reports/ReportsSection.test.tsx`
- `webui/src/main/java/org/totschnig/webui/api/ApiDtos.kt` (enum de prefs)
- `webui/API.md` §4.2, `webui/DESIGN.md` §Informes, `webui/webapp/README.md`
  (switches QA), `AGENTS.md` (Current state)

## Criterios de éxito

- `?tab=expenses` y `?tab=income` abren Flujos con el tipo correcto; un
  `reportTab=expenses` guardado no rompe el arranque.
- Cambiar periodo/cuenta en Resumen se refleja en Flujos al volver
  (misma pantalla, sin recargar).
- Export CSV del desglose de Flujos contiene exactamente las filas
  visibles y el periodo; con privacidad activa el botón no aparece.
- Mock a 1440×900 y 390×844 sin errores de consola ni overflow; teclas y
  lector anuncian pestaña activa (`aria-current` ya existente).
- Documentación actualizada en el mismo commit (`API.md`, `DESIGN.md`,
  `README.md`, `AGENTS.md`).

## Boundaries

- Always: sin tocar ids persistidos salvo añadir `flows`; deep links
  antiguos verificados con test; nada de librerías nuevas.
- Ask first: renombrar valores de `ui-preferences`; endpoint de export en
  servidor en vez de cliente.
- Never: perder back/forward de paneles (`useHistoryPanel`); exportar
  importes enmascarados como si fueran reales.

## Fuera de alcance

- Contenido de cada pantalla (specs de módulo siguientes).
- Export a Excel/PDF: solo CSV en V1.
- Informe imprimible: no.

## Decisiones (2026-12-14)

- La cuenta de Informes es la cuenta única recordada de la web
  (`accountId`): una sola para Transacciones e Informes, sin memoria
  separada por pantalla. La selección múltiple del gráfico de
  Patrimonio se conserva como excepción de comparativa.
- `flowType` persiste entre visitas (si dejaste Ingresos, abre en
  Ingresos).
