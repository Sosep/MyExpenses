# Spec: patrimonio-cuentas — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Depende de [`SPEC-report-shell.md`](./SPEC-report-shell.md) y
[`SPEC-reports-api-contract.md`](./SPEC-reports-api-contract.md) ·
Hereda `webui/DESIGN.md` §Informes y `webui/API.md` §balance-series.

## Objetivo

Que la actual pestaña Cuentas responda «¿cuánto tengo, cuánto debo y cómo
ha cambiado?» renombrándola **Patrimonio** (el id interno `accounts` no
cambia) y separando activos de deudas en el gráfico, que es la pieza que
falta frente al canon (*Net Worth* de YNAB, 资产概况 de 随手记).

## Comportamiento actual

- KPIs «dinero disponible» por divisa, `BalanceCard` (Total/Por cuenta,
  rangos 1m–todo/personalizado, granularidad automática), tabla de
  cuentas con saldo actual, entrado/salido del periodo y cambio, botón
  «ver en el gráfico». Cuentas excluidas: carteras y subcuentas de
  cartera, excluidas de totales y selladas.

## Comportamiento nuevo

- Etiqueta visible «Patrimonio» (EN: Net worth). El selector múltiple de
  cuentas del gráfico y su persistencia (`reportAccountIds`) no cambian.
- KPIs: por divisa, **activos**, **deudas** (magnitud) y **neto**
  (`activos − deudas`), cada uno con su divisa; nunca un total mezclando
  divisas. Se conserva el KPI actual de disponible por divisa como
  «neto», para no perder la cifra que ya se muestra.
- Gráfico: el modo actual «Total» **es sustituido** por **Activos y
  deudas** sobre los totales por divisa de `balance-series` cuando el
  payload trae `assetsMinor/debtsMinor` (decidido 2026-12-14): los
  botones quedan en «Activos y deudas» y «Por cuenta». Dos series
  apiladas con el mismo eje; la línea neta (activos − deudas) se dibuja
  como referencia. En «Por cuenta» el modo no aplica y se oculta.
  Leyenda conmutable y tabla textual en `details`, como el resto de
  `LineChart`.
- La clasificación activos/deudas es por signo del saldo en cada fecha
  (contrato de `reports-api-contract`); la limitación (pasivo con saldo
  positivo cuenta como activo) se nombra en la ayuda de la tarjeta.
- Tabla de cuentas: se añade acción «Ver movimientos» por fila, que abre
  `ReportPanel` con el drill por cuenta+rango del contrato nuevo, en el
  rango de saldos activo. «Ver en el gráfico» se conserva.
- Carteras: tarjeta separada «Carteras» con su valoración por divisa
  (desde `/reports/investments`) y enlace a la pestaña Inversiones. No se
  suman a los activos de cuentas en V1 para no mezclar dos fuentes de
  valoración (saldo provider vs último precio manual) sin decirlo; el
  neto de cuentas se rotula «cuentas (sin carteras)».

## Ficheros probables

- `webui/webapp/src/components/reports/AccountsTab.tsx` (pasa a Patrimonio)
- `webui/webapp/src/components/reports/BalanceCard.tsx` (serie
  activos/deudas y leyenda)
- `webui/webapp/src/components/LineChart.tsx` (solo si el apilado lo exige)
- `webui/webapp/src/components/ReportPanel.tsx` (modo cuenta+rango)
- i18n: etiqueta nueva y textos de ayuda (extract + `msgstr` es)

## Criterios de éxito

- Con el fixture del mock, en cada divisa y fecha visible:
  `activos − deudas == neto` y el neto final coincide con la suma de
  saldos actuales de las cuentas incluidas (`minus carteras`).
- Con divisas mixtas se muestra una línea/sección por divisa y el aviso
  existente; ningún KPI suma EUR+USD.
- «Ver movimientos» de una cuenta lista solo movimientos de esa cuenta
  dentro del rango de saldos, sin banner de error.
- `prefers-reduced-motion` y tabla textual: el gráfico es comprensible
  sin animación ni color (series etiquetadas en leyenda y en la tabla).
- Móvil 390×844: la tabla pasa a tarjetas por cuenta sin overflow.

## Boundaries

- Always: totales por divisa en servidor; el apilado es presentación de
  `assetsMinor/debtsMinor`, no suma en cliente.
- Ask first: incluir la valoración de carteras dentro del neto (cambia la
  definición de la cifra; requiere cambiar el contrato).
- Never: convertir divisas con tipos actuales para «rellenar» huecos
  históricos (regla vigente: sin conversión histórica).

## Fuera de alcance

- Patrimonio con inmuebles/otros activos manuales fuera de cuentas.
- Serie histórica de valoración de carteras (ver `inversiones-asignacion`).

## Decisiones (2026-12-14)

- Carteras **fuera** del neto de cuentas en V1, con tarjeta separada y su
  fecha de valoración (probado así; a revisar tras el uso real).

## Open questions

Ninguna. (Decidido 2026-12-14: «Activos y deudas» sustituye al modo
«Total» por divisa; no conviven.)
