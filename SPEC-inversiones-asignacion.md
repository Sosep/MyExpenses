# Spec: inversiones-asignacion — Informes V1

Status: proposed (2026-12-14) · Mapa: [`SPEC-informes.md`](./SPEC-informes.md) ·
Depende de [`SPEC-report-shell.md`](./SPEC-report-shell.md) ·
Hereda `webui/API.md` §informes/inversiones y las reglas de coste vigentes.

## Objetivo

Que Inversiones responda «¿dónde está mi dinero y cuánto pesa cada
posición?» además de «¿cuánto valen?». Hoy muestra valor, coste y
resultado por cartera y por producto, pero hay que leer la tabla entera
para ver el reparto.

## Comportamiento actual

- KPIs: valor actual, importe invertido (o «Unknown» si falta coste),
  resultado estimado (solo con `costKnown`), nº de productos y fecha de
  última valoración manual. Por cartera: productos con cantidad, valor,
  resultado y fecha de precio; histórico de precios manual desplegable
  por activo. El valor incluye el efectivo de la cartera; el resultado
  excluye el efectivo (nunca se presenta como beneficio).

## Comportamiento nuevo

- **Reparto por cartera**: barra única apilada por cartera con dos
  segmentos etiquetados — efectivo (`cashMinor`) y activos — y, dentro de
  activos, el peso de cada producto como barra de share bajo la tabla
  (importe, %, ordenado descendente). Dos referencias bien rotuladas
  (decidido 2026-12-14): el efectivo como % del **total** de la cartera,
  y el peso de cada producto como % de los **activos** (lo invertido).
  El share se calcula presentando los `valuationMinor` que ya devuelve
  el servidor por activo; el total de la cartera sigue siendo el del
  payload, no una suma en cliente.
- Fila de producto: se añade columna «Peso» (% sobre activos, como
  arriba) y enlace a la ficha de su cartera en la web cuando exista
  enlace directo (decidido 2026-12-14; si no existe, el nombre no se
  toca). Sin precio de un activo, su peso es el que diga su valoración
  actual (cantidad × último precio o cambio 1.0, semántica vigente) y se
  mantiene la nota de fecha.
- Totales por divisa: se conservan separados (nunca sumar divisas). El
  reparto solo se dibuja dentro de cada cartera/divisa.
- Historial de precios por activo: sin cambios (tabla manual desplegable,
  con divisa y fractionDigits de la cartera cuando el precio está en esa
  base).
- Coste desconocido: como hoy, resultado oculto con la nota «coste no
  conocido»; el reparto se sigue mostrando porque no depende del coste.

## Ficheros probables

- `webui/webapp/src/components/reports/InvestmentsTab.tsx`
- `webui/webapp/src/components/reports/shared.tsx` (solo si `BreakdownCard`
  se reutiliza para el reparto; preferir componente local en la pestaña)
- Sin cambios de API en V1 salvo que el plan detecte que `cashMinor` o los
  importes por activo no lleguen en algún caso (verificar contra
  `GET /reports/investments` vigente antes de pedir endpoint nuevo)

## Criterios de éxito

- Con el fixture del mock, los pesos de una cartera suman 100 % (salvo
  redondeo de presentación) y coinciden con `valuationMinor` por activo.
- Una cartera solo con efectivo muestra la barra al 100 % en efectivo y
  ningún segmento de activos fantasma.
- Con `costUnknown`, el resultado sigue oculto y el reparto visible.
- El histórico de precios de un activo sigue mostrando divisa y dígitos
  correctos con privacidad de totales activa (enmascarado `€ ••••`).
- Móvil 390×844: el reparto se lee como lista de barras con etiqueta e
  importe, sin scroll horizontal.

## Boundaries

- Always: la valoración es al último precio manual guardado; se rotula
  siempre con su fecha. El efectivo nunca cuenta como resultado.
- Ask first: pedir al servidor una serie histórica de valoración o una
  clase de activo (hoy no existe en el modelo: hay símbolos, no clases).
- Never: presentar una cotización como «en directo»; mezclar divisas en
  un peso global.

## Fuera de alcance

- Serie temporal de valor de cartera (requiere endpoint de precios
  agregados por fecha; candidato a spec delta posterior).
- Asignación por clase de activo (acciones/fondos/cripto): el modelo no
  clasifica; no se infiere por símbolo.
- Rendimiento temporal (TWR/IRR): sin serie fiable de precios, no.

## Open questions

Ninguna. (Decidido 2026-12-14: efectivo como % del total y cada producto
como % de los activos, bien rotulados; enlace a la ficha de la cartera
cuando exista.)
