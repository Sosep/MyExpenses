# Spec Delta: Calendario y selector de hora emergentes en los campos de fecha/hora

Status: implemented

Cambio sobre `SPEC-fechas-texto.md` (ya implementado en 4.1.10). Hereda todo
lo que no cambia: los campos siguen siendo texto editable con autoformato
(`dd/mm/aaaa`, `HH:MM`), teclado numérico, validación de fechas/horas reales,
`min`/`max` e inválido sin emitir valor.

## Objective

Que cada campo de fecha/hora tenga además un **picker emergente** al estilo de
la página de referencia (Inspinia → Forms → Pickers: Date Range Picker y
Flatpickr): al abrir el campo aparece un calendario mensual navegable para
elegir el día con el ratón/táctil, y en los campos de hora un selector de
horas/minutos **en formato 24 h**. Teclear sigue siendo igual de rápido y no
se bloquea cuando el popup está abierto.

## Current Behavior

- `DateField`/`TimeField` (`src/components/DateField.tsx`) son solo input de
  texto con autoformato; no hay calendario ni selector de horas emergente.
- Los pares Desde/Hasta (transacciones, Informes, balances, Vista de rango)
  son dos campos independientes con `min`/`max` cruzados.

## New Behavior

### DateField — calendario emergente

- Botón de icono de calendario a la derecha del input (dentro del mismo campo,
  `aria-label` "Abrir calendario"/"Open calendar") que abre/cierra el popup;
  también se abre al hacer clic en el campo (sin quitar el foco ni impedir
  teclear). Se cierra con `Esc`, al elegir un día o al pulsar fuera.
- Popup anclado al campo (portal con `position: fixed`, como `SearchSelect`,
  para que no lo recorten los paneles), con:
  - cabecera `‹` `mes año` `›` (navega meses; el título usa el locale activo),
  - días de la semana y rejilla de 6 semanas con los días de meses vecinos
    atenuados; semanas empezando en lunes (es-ES y en-GB),
  - día de hoy marcado, día seleccionado resaltado con el color de acento,
  - días fuera de `min`/`max` deshabilitados (no seleccionables),
  - pie con botón **Hoy** (pone la fecha actual si está dentro de `min`/`max`).
- Al elegir un día: emite el ISO, actualiza el texto y cierra el popup.
- Al teclear en el campo con el popup abierto, el calendario salta al mes de la
  fecha tecleada cuando es válida.
- Teclado dentro del popup: flechas mueven el día, `Esc` cierra (el foco vuelve
  al input).
- Mismo aspecto en claro/oscuro con los tokens de `DESIGN.md`; sin dependencias
  nuevas (componente propio en React, como `LineChart`).

### TimeField — selector 24 h emergente

- Botón de reloj a la derecha que abre un popup con dos columnas/ruedas
  desplazables de **horas 00–23** y **minutos 00–59** (formato 24 h, sin
  AM/PM), con la hora actual resaltada y scroll hasta la seleccionada.
- Elegir hora y minuto (o cambiar solo uno) emite `HH:MM` y cierra; `Esc` y
  clic fuera cierran; teclear en el campo sigue funcionando igual.

### Dónde aplica

- A todos los `DateField`/`TimeField` ya existentes (filtros de transacciones,
  Informes y balances, editores de transacción/transferencia/split,
  operaciones de cartera, presupuesto de una sola vez, Vista de rango de
  presupuestos y fecha de precio en Datos).
- Los pares Desde/Hasta siguen siendo dos campos, cada uno con su calendario y
  sus `min`/`max` (no se cambia el layout ni los atajos ya existentes como los
  chips `Últimos 7 días`).

## Success Criteria

- Hacer clic en un campo de fecha abre un calendario con el mes de su valor
  (o el actual si está vacío); navegar con `‹`/`›` y elegir un día actualiza el
  campo y el estado como si se hubiera tecleado.
- Hoy aparece marcado; los días fuera de `min`/`max` no se pueden elegir; el
  botón Hoy respeta los límites.
- En campos de hora, el popup ofrece horas 00–23 y minutos 00–59 en 24 h y
  actualiza el campo al elegir.
- Teclear, pegar y validar siguen funcionando igual que en 4.1.10
  (`31122026` → `31/12/2026`, `31022026` inválido); todos los tests existentes
  pasan y se añaden tests del calendario/hora (navegación de mes, selección,
  hoy, min/max, teclado básico, 24 h).
- Popup en portal, sin recortes en paneles laterales ni desborde a 390×844;
  claro/oscuro y es/en; `npm test`, `npm run build`, `npm run i18n:compile`.
- Docs (`DESIGN.md` patrón de picker, `AGENTS.md`, `README.md`) en el mismo
  commit; bump 4.1.11 (versionCode 899) con changelogs y `version_info`; APK
  de release con Docker.

## Boundaries

- **Siempre**: componente propio con tokens/clases de `DESIGN.md`; textos por
  Lingui con español; portal para el popup; foco y `Esc` cuidados; sin romper
  el tecleo rápido; tests y docs en el mismo commit.
- **Preguntar antes**: añadir una dependencia de terceros (flatpickr,
  daterangepicker, etc.); sustituir los pares Desde/Hasta por un único campo
  de rango.
- **Nunca**: cambiar el contrato de la API (ISO `YYYY-MM-DD`, `HH:MM`);
  volver a `input[type=date]`/`type=time` nativos.

## Out of Scope (Deferred)

- Widget único de rango con dos meses en paralelo, barra lateral de rangos
  predefinidos y horas de inicio/fin en el mismo popup (como el Date Range
  Picker de la página): los pares siguen siendo dos campos; ver pregunta
  abierta.
- Selector de fecha y hora combinado en un solo control: fecha y hora siguen
  siendo dos campos.
- Años/meses en vista de scroll (solo navegación con `‹`/`›`).

## Open Questions

Resueltas: (1) cada campo Desde/Hasta lleva su propio calendario y se mantiene
el widget de dos campos; (2) el selector de hora es de dos ruedas 00–23 /
00–59 en 24 h.
