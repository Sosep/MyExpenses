# SPEC: Campos de fecha y hora de texto en toda la web (+ últimos 7 días por defecto)

Status: approved

## Objetivo

- Que **todas** las fechas y horas de la SPA se introduzcan escribiendo en un
  campo de texto, sin abrir el selector nativo del navegador/móvil: formato
  local, autoformato tipo datetimepicker (escribir `31122026` → `31/12/2026` y
  `1230` → `12:30`) y teclado numérico, para teclear rápido. Hoy hay 17
  `<input type="date">` y 4 `<input type="time">` en 9 componentes.
- En el detalle de presupuesto, **Vista de rango**, que el rango por defecto
  sea **una semana hacia atrás desde hoy** (los últimos 7 días con hoy
  incluido: `hoy − 6 días` → `hoy`) y no la semana natural ni el mes: ese es
  el rango del chip por defecto (antes *Esta semana*, pasa a *Últimos 7 días*) y
  el valor inicial de *Fechas…*, para no tener que cambiarlo cada vez ni cruzar
  de año. Además, las fechas personalizadas «Desde / hasta» de la lista de
  transacciones (que hoy abren con el mes natural) pasan a abrir con esos
  mismos últimos 7 días.
- Sin cambios de API, Kotlin ni mock: es un cambio de la SPA (y de sus tests y
  documentación).

## Asunciones (corregir si no)

1. «Última semana» = **últimos 7 días con hoy incluido** (`hoy − 6 días` →
   `hoy`); p. ej. hoy 28/12/2026 → 22/12/2026 → 28/12/2026. Sustituye a la
   semana natural lunes–domingo (`currentWeekRange`).
2. Formato visible **dd/mm/aaaa** en los dos idiomas (es-ES y en-GB); el parser
   acepta además ISO `aaaa-mm-dd`, `dd/mm/aaaa` y 8 dígitos seguidos, con o sin
   ceros a la izquierda en día/mes.
3. Los campos de **hora** también pasan a texto `HH:MM` (24 h, teclado
   numérico, `1230` → `12:30`), con el mismo contrato que las fechas.
4. Sin selector de calendario emergente: solo texto (el valor de fecha que
   viaja a la API sigue siendo ISO `YYYY-MM-DD`; la hora sigue siendo `HH:MM`).

## Stack y comandos

- React + TypeScript + Vite + Tailwind v4 + Lingui + TanStack Query en
  `webui/webapp`; servidor de pruebas `dev/mock-server.mjs`.
- Build: `cd webui/webapp && npm run build` (regenera
  `webui/src/main/assets/webapp`, que se commitea).
- Tests: `cd webui/webapp && npm test` (vitest + jsdom).
- i18n: `npm run i18n:extract` y rellenar `msgstr` español; `npm run i18n:compile`.
- Mock: `npm run mock` (http://localhost:4173/app/).

## Estructura y estilo

- Nuevo componente compartido `webui/webapp/src/components/DateField.tsx` y
  helpers puros (`formatDateInput`, `parseDateInput`) en `src/format.ts` (o
  `src/dateInput.ts`) con tests unitarios.
- Estilo: reutilizar las clases existentes de campo (`input`, `invalid`,
  `field-error`) y los patrones del `DESIGN.md`; nada de CSS nuevo salvo que
  haga falta un token/patrón y entonces se documenta.
- Ejemplo de uso:

```tsx
<label className="field">
  <span className="field-label">{t`Date`}</span>
  <DateField
    ariaLabel={t`Date`}
    value={state.date}
    onChange={(iso) => update('date', iso)}
  />
</label>
```

## Comportamiento del campo de fecha

> Ampliado por `SPEC-fechas-texto-picker.md` (implementado en 4.1.11): el
> campo abre además un calendario mensual emergente y el de hora un selector
> 24 h de dos columnas.

- Input `type="text"` con `inputMode="numeric"`, `autoComplete="off"` y
  `placeholder` localizado (`dd/mm/aaaa` / `dd/mm/yyyy`).
- Al escribir dígitos se insertan las barras solas (`DD/MM/AAAA`, máximo 8
  dígitos). Pegar o escribir ISO (`2026-12-31`), local (`31/12/2026`) o
  compacto (`31122026`) también funciona.
- Valida fechas reales (meses de 30/31, febrero y años bisiestos) y los límites
  `min`/`max` ISO que ya usan algunos campos.
- Contrato controlado: `value` ISO (o `''`), `onChange(iso)`.
  - Texto completo y válido (y dentro de `min`/`max`) → emite el ISO.
  - Texto vacío → emite `''`.
  - Texto incompleto o fecha imposible → no emite valor (el padre ve `''`) y el
    campo se marca `invalid` + `aria-invalid="true"`; el texto tecleado se
    conserva para corregirlo. En un campo obligatorio, el guardado existente
    responde `Required.`; en un filtro opcional, ese límite queda inactivo.
- El formateo visible sigue el idioma activo (`es-ES`/`en-GB`).
- Campos de **hora** (`TimeField`): input de texto con `inputMode="numeric"`,
  placeholder `HH:MM`, autoformato (escribir `1230` → `12:30`, acepta `9:5` →
  `09:05` y `1230`/`12.30` pegados), valida 00–23 h y 00–59 min; mismo
  contrato que `DateField` (`value` `HH:MM` o `''`, `onChange`, inválido sin
  emitir si está incompleto o imposible). Sustituye los 4 `<input type="time">`
  de `TransactionEditor.tsx` (transacción, transferencia y split) y
  `TradeEditor.tsx`.
- Campos a sustituir (todos los `type="date"` y `type="time"`):
  - `Transactions.tsx` (filtro Desde/Hasta).
  - `ReportsSection.tsx` (periodo personalizado) y `BalanceCard.tsx` (rango de
    saldos personalizado).
  - `TransactionEditor.tsx` (fecha y fecha valor en los formularios de
    transacción, transferencia y split).
  - `TradeEditor.tsx` (fecha de la operación).
  - `BudgetEditor.tsx` (inicio/fin de presupuesto de una sola vez).
  - `BudgetDetailPanel.tsx` (rango personalizado de *Vista de rango*).
  - `AppData.tsx` (fecha del precio manual).

## Valores por defecto de rango (últimos 7 días)

- Nuevo helper `lastDaysRange(7, today)` (en `budgetUi.ts` o `format.ts`):
  `from = hoy − 6 días`, `to = hoy` (7 días con hoy incluido). Sustituye a
  `currentWeekRange` en la vista de rango; se elimina si nadie más lo usa.
- **Vista de rango de presupuestos**: los chips pasan a
  `Periodo` · `Últimos 7 días` · `Fechas…`; el chip activo al abrir es
  **Últimos 7 días** (rango `hoy − 6` → `hoy`), y *Fechas…* inicializa
  `from`/`to` con ese mismo rango de últimos 7 días (así al abrirlo ya está
  listo y no hay que tocar nada para ver la última semana).
- **Transacciones — «Desde / hasta»**: al activar el chip, el rango inicial
  pasa de `monthRange(currentMonth())` a los últimos 7 días (`hoy − 6` → `hoy`).

## Estrategia de pruebas

- Unitarias de `parseDateInput`/`formatDateInput`: formatos aceptados (local,
  ISO, compacto, día/mes sin cero), fechas imposibles (31/02, 29/02 en no
  bisiesto, 29/02 en bisiesto), vacío y `min`/`max`.
- Componente `DateField`: autoformato al teclear, emisión de ISO, pegado,
  estado inválido y limpieza.
- Tests de integración existentes que toquen fechas (p. ej. editor de
  transacción) actualizados al nuevo campo; test de `lastDaysRange` (28/12/2026
  → 22/12/2026 → 28/12/2026, también cruzando meses/años); test de que
  *Fechas…* de *Vista de rango* abre con los últimos 7 días y de que «Desde /
  hasta» de transacciones también.
- QA con el mock a 1440×900 y 390×844, dos temas e idiomas: teclear rápido en
  cada pantalla con fecha, ver el teclado numérico en móvil, errores de fecha
  inválida y que las fechas que llegan a la API siguen siendo ISO.

## Criterios de éxito

- No queda ningún `<input type="date">` en `webui/webapp/src`.
- En cualquier campo de fecha, teclear `31122026` deja `31/12/2026` y el valor
  ISO `2026-12-31`; `31022026` se marca inválido y no envía fecha; vaciar un
  filtro opcional lo desactiva.
- Vista de rango de presupuestos: chip activo *Últimos 7 días* al abrir; el
  rango mostrado es `hoy − 6` → `hoy`; *Fechas…* abre con ese mismo rango.
  Transacciones «Desde / hasta» abre también con `hoy − 6` → `hoy`.
- `npm test`, `npm run build` y `npm run i18n:compile` pasan sin cadenas
  pendientes; mock verificado en escritorio y móvil.

## Fuera de alcance (deferred)

- Selector de calendario emergente o botón de calendario: solo texto.
- Campos de hora (`type="time"`): **incluidos** en este spec (texto `HH:MM`).
- Año opcional al teclear (escribir solo día/mes): descartado, el problema era
  el rango por defecto.
- Valores por defecto de fechas personalizadas de Informes (se quedan como
  están).
- Cambios en servidor, API o mock.

## Límites

- **Siempre**: copy por Lingui con español rellenado; reutilizar clases y
  patrones de `DESIGN.md`; build de la SPA y assets en el mismo commit; tests y
  docs (`DESIGN.md`, `AGENTS.md`, `README.md`) en el mismo commit.
- **Preguntar antes**: cambiar más valores por defecto de fechas de otras
  pantallas.
- **Nunca**: cambiar el contrato de la API (las fechas siguen viajando como ISO
  `YYYY-MM-DD` y las horas `HH:MM`); aceptar fechas u horas imposibles; romper
  la validación existente de formularios.

## Open Questions

Ninguna: aprobado con los campos de hora también como texto.
