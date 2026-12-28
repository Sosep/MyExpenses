# SPEC: Desglose de presupuesto por rango (semana / fechas) y acceso a sus transacciones

## Intención

En la vista web de presupuestos, el panel de detalle solo muestra el desglose
del **periodo del presupuesto**. Hace falta ver cuánto se ha gastado en la
**semana actual o en fechas concretas** ("cómo voy esta semana"), sin dividir
ni redefinir el presupuesto: solo el total del rango y su reparto por
categoría. Además, un botón que abra la lista de transacciones con **todo el
filtro del presupuesto** dentro del periodo o del rango, para encontrar rápido
las operaciones que componen esos resultados en presupuestos con filtros
complejos o muchas subcategorías.

## Objetivos

- Panel de detalle con dos pestañas: **Presupuesto** (el panel de hoy, periodo)
  y **Vista de rango** (esta semana o fechas personalizadas).
- En Vista de rango: total del rango, número de operaciones, desglose por
  categoría y navegación a los movimientos de cada fila **con esas fechas**.
- Objetivo de "ambas pestañas": enlace compacto
  "Ver las N transacciones del filtro" (clase `link`) en Presupuesto con el
  periodo del presupuesto; en Vista de rango con el rango elegido. Abre la
  lista de transacciones con el filtro completo del presupuesto (categorías
  —cada raíz, que la API expande a su rama—, comercios, métodos, etiquetas y
  estados) y el rango como fechas personalizadas.
- Los números del rango los calcula **el servidor** con las mismas reglas que
  el progreso del presupuesto.

## No objetivos

- No se divide ni reasigna el presupuesto: nada de asignaciones prorrateadas
  ni progreso de periodo en la vista de rango.
- No se cambia el panel para el móvil Android ni los informes.
- No se toca `/reports/breakdown` ni la lista de transacciones (solo se
  reutilizan sus filtros).

## Anti-objetivos (fracaso aunque funcione)

- Que el total del rango no cuadre con las reglas del presupuesto (splits
  contados por partes, un abono inflando el total).
- Que el desglose del rango use un filtro distinto al guardado del presupuesto.
- Perder el rótulo o el enlace de una fila porque las referencias llegan tarde.

## Enfoques considerados

1. **Elegido — extender `GET /budgets/{id}/breakdown` con `from`/`to`.** El
   servidor ya tiene todas las piezas (filtro guardado vía
   `budgetCriteria`, gasto por categorías vía `queryBudgetAllocations` con
   `from`/`to`, y la estrategia de splits `TOTAL_IF_ALL_PARTS_MATCH` del
   progreso). Una sola fuente de verdad para las reglas; requiere cambio en
   Kotlin + tests JVM + mock.
2. Reutilizar `/reports/breakdown` desde el cliente: sin cambio de servidor,
   pero pierde los filtros por comercio/método/etiqueta/estado y cuenta los
   splits por partes; el total divergiría del progreso. Descartado.
3. Sumar en el cliente las transacciones del rango: va contra la regla "los
   totales vienen del servidor" y hereda el mismo problema de splits.
   Descartado.

## Diseño

### API — `GET /budgets/{id}/breakdown?from&to`

- Parámetros nuevos `from`/`to` (ISO `YYYY-MM-DD`). Sin ellos, el endpoint se
  comporta como hoy (`year`/`second`). `from` > `to` es `400`; id desconocido,
  `404 budget_not_found`.
- Con `from`/`to`:
  - `totalSpentMinor` es el gasto del presupuesto (filtro guardado) en el
    rango, con la **misma estrategia de splits** que el progreso
    (`TOTAL_IF_ALL_PARTS_MATCH`), para que un split cubierto entero cuente su
    total y un abono no infle nada. Se añade una variante de
    `sumLoaderForBudget` con cláusula de fechas arbitraria en
    `RepositoryBudget.kt` (regla de dominio en la app, no en `:webui`).
  - `categories` atribuye por **partes** (la categoría vive en la parte) con
    rollup a padres incluidos y el bucket `categoryId: 0` de reconciliación,
    igual que en periodo; `allocatedMinor`/rollover van a `0` (no aplican a un
    rango arbitrario).
  - `periodYear`/`periodSecond` van a `null`, `periodStart`/`periodEnd` son
    `from`/`to` y `periodDescription` una etiqueta del rango.
  - Nuevo campo `operationCount`: número de **operaciones enteras** que
    cumplen el filtro en el rango (misma semántica que los contadores de
    `/reports/summary`), para rotular el botón sin sumar en el cliente.

### SPA — panel de detalle (`BudgetDetailPanel`)

- Dos pestañas dentro del panel (`segmented`): **Presupuesto** (el cuerpo
  actual, sin cambios salvo el botón nuevo) y **Vista de rango**.
- Vista de rango: chips *Periodo / Esta semana / Fechas…* (`Esta semana` =
  lunes–domingo en curso; `Fechas…` = dos `input type=date`); encima del total
  del rango, un bloque compacto del **periodo del presupuesto** (gasto del
  periodo, asignado, restante y barra) rotulado "Periodo del presupuesto" para
  comparar ambos totales de un vistazo; debajo, el héroe del rango (total y
  `operationCount`), el enlace "Ver las N transacciones del filtro" y el
  desglose por categoría.
- Enlace compacto "Ver las N transacciones del filtro" (clase `link`, sin
  botón) en **ambas** pestañas con el mismo estilo: en Presupuesto usa
  `periodStart`/`periodEnd` del presupuesto; en Vista de rango, las fechas
  activas. El enlace lo construye `budgetDrilldownSearch` extendido para
  serializar también las categorías del criteria (hoy solo las añade por
  fila). Las filas del desglose enlazan igual pero con las fechas del rango.
- Privacidad: el total y las filas pasan por `useMoney('totals')`, igual que
  hoy; el botón respeta el switch de importes.
- Solo pestañas y rótulos nuevos pasan por Lingui (ya extraídos y traducidos
  durante el prototipo); fechas y dinero usan el locale activo.

### Mock y QA

- El mock implementa el mismo contrato en `/budgets/{id}/breakdown` (`from`/
  `to`, `operationCount`, reglas de splits y bucket de reconciliación
  equivalentes a las del servidor).
- Los gastos de la semana actual sembrados durante el prototipo entran como
  fixtures por defecto del mock, para que "Esta semana" tenga datos siempre.
- Sin QA switches nuevos: se prueba con `?view=budgets` → Detalle en
  1440×900 y 390×844, ambos temas y locales.

### Pruebas y docs (mismo commit)

- `ApiRoutesTest`: `from`/`to` válidos (filas, total, `operationCount`,
  bucket), rango invertido (`400`), id desconocido (`404`), y periodo sin los
  parámetros nuevos (sin cambio).
- `API.md`, `DESIGN.md` (patrón de pestañas dentro del panel),
  `webapp/README.md` y el estado actual de `AGENTS.md` actualizados.

### Prototipo

Las tres variantes y el switcher (`BudgetDetailPrototype.tsx`, el montaje en
`Budgets.tsx` y `dev/seed-prototype-week.mjs`) se retiran en el commit de
implementación, una vez C esté en el panel real.
