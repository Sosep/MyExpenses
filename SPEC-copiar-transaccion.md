# Spec: copiar-transaccion — repetir un gasto/ingreso en dos toques — V1

Status: **implementado** (aprobado e implementado el 2026-12-10)
Scope: solo la SPA web (`webui/webapp`). **Sin cambios de API, sin Kotlin y sin
esquema**: la copia reutiliza los `POST` de creación que ya existen. Hereda los
límites de `webui/API.md` (dinero en unidades menores, `crStatus` no se envía al
crear) y el patrón de paneles de `webui/DESIGN.md`.

Decisiones ya tomadas con el usuario (2026-12-10): los **tres tipos**
(`SIMPLE`, `TRANSFER`, `SPLIT`); al copiar se **abre el editor precargado sin
guardar nada** (como «Clonar» en Android); la copia nace con fecha de **hoy**;
la acción vive en el **panel de detalle y en cada fila de la lista**.

```text
Fila de la lista ──[Copiar]──┐
                             ├──► Editor (modo copy) precargado ──Guardar──► POST (create)
Panel de detalle ─[Copiar]───┘        fecha = hoy, todo editable      └─Cancelar─► nada creado
```

## 1. Objetivo

Registrar el gasto recurrente de este mes (alquiler, suscripción, nómina,
traspaso entre cuentas, compra dividida habitual) sin rellenar el alta desde
cero: desde un movimiento anterior, abrir su editor ya relleno, tocar la fecha
si hace falta y guardar.

Éxito = como mucho **dos toques y un Guardar** desde la lista, en escritorio y
en móvil, para los tres tipos. Cancelar no crea nada. El original nunca se toca.

### Supuestos (corregir ahora si alguno no vale)

1. Es una función **de la web**. Android ya tiene «Clonar»
   (`menu_clone_transaction`, `TransactionList.kt:763-772`); no se toca la app.
2. **No hay endpoint nuevo**: copiar = abrir el editor en modo de creación con
   los datos de origen. Nada que probar con calma en `ApiRoutesTest`.
3. La fecha por defecto es **hoy siempre**, aunque en el teléfono la preferencia
   `CLONE_WITH_CURRENT_DATE` esté apagada (la web no la lee hoy; ver §9).
4. Lo copiado se guarda como movimiento nuevo del servidor: `crStatus`
   `UNRECONCILED`, `uuid` nuevo (lo genera el servidor), sin adjuntos (la web
   no edita adjuntos). Todo lo demás viene del original y se puede editar.

## 2. Comportamiento actual (evidencia)

| Pieza | Hoy |
|---|---|
| Panel de detalle (`TransactionPanel.tsx:268-281`) | Pie con `Edit` y `Delete`. Sin copiar. |
| Filas de la lista (`Transactions.tsx:350-403`, `renderRow`) | La fila entera abre el detalle (`onClick`, `Enter`/`Espacio` con foco en la fila). Sin acciones por fila. |
| Editor (`TransactionEditor.tsx:75,85,184-324`) | Solo `mode: 'create' \| 'edit'`. En `edit` carga `getTransaction(id)`, deriva el `kind` del original y guarda con `update*`. En `create` pide el tipo en un selector (`createKind`) y guarda con `create*`. |
| Estado en `App` (`App.tsx:50,431-443`) | `EditorState = {mode:'create'} \| {mode:'edit', id}`; el id solo viaja en `edit`. |
| Android, referencia | «Clonar» abre el editor con el movimiento cargado: `id = 0`, `uuid` nuevo y, si `CLONE_WITH_CURRENT_DATE` (por defecto `true`), fecha **y** fecha valor = ahora (`TransactionEditViewModel.kt:592-619`). Al guardar en Android es una inserción. |

Consecuencia: el editor ya sabe montar los tres formularios desde un
`Transaction` cargado (`initialFormState`, `transferInitialState`,
`splitInitialState`). Copiar es enseñarle ese mismo cargado pero guardando
por el camino de alta, no por el de edición.

## 3. Comportamiento nuevo

### 3.1 Modo `copy` del editor

- `App.tsx`: `EditorState` gana `{ mode: 'copy'; id: number }`.
  `TransactionEditor` recibe `mode: 'copy'` + `id` (el `id` deja de ser
  «solo en edit»: viaja en `edit` y en `copy`).
- `TransactionEditor` carga el detalle igual que en `edit`
  (`mode !== 'create'` → `getTransaction(id)`), **salta el selector de tipo**
  y deriva el formulario del `kind` del original: copiar una transferencia
  abre el formulario de transferencia, no el simple.
- Guardar en `copy` llama siempre al `create*` correspondiente
  (`createTransaction` / `createTransfer` / `createSplit`) a través de los
  tres `save()` existentes; nunca a un `update*`. **El original no se modifica.**
- Títulos: kicker y título de los tres formularios dicen `Copy` /
  `Copy transaction` (transferencia: `Copy transfer`; dividida:
  `Copy split transaction`) en vez de `New`/`Edit`; el `aria-label` del diálogo
  sigue el mismo texto. El resto del formulario (importe, cuenta, categoría…)
  no cambia.
- La comparación de «sucio» del formulario usa como base el estado **ya
  copiado** (con la fecha de hoy, §3.3): cerrar sin tocar nada no pregunta;
  tocar algo y cancelar sí (`Discard changes?`, como hoy).

### 3.2 Qué se copia y qué no

| Dato | SIMPLE | TRANSFER | SPLIT |
|---|---|---|---|
| Importe y signo | Sí | Magnitud positiva, como hoy | Total firmado y cada parte firmada |
| Cuenta(s) | La del original (editable) | Origen y destino derivados como en edición (editable) | La del padre (editable en copy, ver abajo) |
| Beneficiario, categoría, método, etiquetas, nota, referencia | Sí | Beneficiario, método, nota, referencia (sin etiquetas en el formulario actual) | En el padre y en cada parte, como los trae el detalle |
| Partes | — | — | Todas, con su importe/categoría/beneficiario/etiquetas/nota |
| Fecha / hora / fecha valor | **Hoy** (§3.3) | **Hoy** | **Hoy** (padre; las partes no llevan fecha) |

Reglas concretas por tipo:

1. **Simple**: se reutiliza `initialFormState(transaction, …)` y luego se
   aplica el §3.3. Cambiar cuenta o signo sigue limpiando el método si deja
   de ser válido (lógica actual de `setAccount`/`setSign`).
2. **Transferencia**: `transferInitialState` ya deriva origen/destino del
   signo y `transferAccountId`. La validación «dos cuentas distintas» es la
   de hoy. Cancelar no crea ninguna de las dos caras: el servidor construye
   la pareja solo en el `POST`.
3. **Dividida** — dos detalles que separan copiar de editar:
   - Las partes se montan **sin su `id` de origen** (en el payload van sin
     `id`, como una parte nueva; hoy `save()` manda `id` si `part.id > 0`,
     `TransactionEditor.tsx:1263`). Sin esto, el alta podría intentar
     tocar las partes del original. Las claves de React se generan nuevas.
   - La cuenta del padre queda **editable** en `copy`: la restricción actual
     es de edición (`disabled={mode === 'edit'}`, línea 1349). Copiar es una
     transacción nueva; fijarla en silencio impediría, p. ej., repetir la
     misma compra dividida en la tarjeta en vez del banco.
   - Como los importes no cambian, la copia nace equilibrada (`remaining = 0`)
     salvo que el usuario edite importes.

No se copia: `id`, `uuid`, `crStatus` (el alta crea `UNRECONCILED`), categoría
pseudo de dividida en el padre (la vuelve a poner el servidor) y **adjuntos**
(fuera de alcance: la web no tiene edición de adjuntos, §9).

Disponible para cualquier estado visible en la lista (`UNRECONCILED`,
`CLEARED`, `RECONCILED`, `VOID`): copiar una anulada/conciliada crea un
movimiento corriente nuevo. Sin restricción en V1, igual que clonar en Android
no consulta el estado.

### 3.3 Fecha de la copia: hoy

Sobre el estado inicial de §3.2, los tres formularios aplican lo mismo:

- `date = hoy` (`todayIso()` del módulo `format.ts`, zona del navegador).
- `valueDate = hoy` (cuando el modo de fecha lo muestra).
- `time = ahora` (`nowTime()`, solo cuando el modo es `dateTime`).

Es lo que el usuario quiere para el recurrente de este mes y el defecto de
Android. Todo sigue siendo editable antes de guardar; quien copie para otro
día cambia la fecha y listo. No se lee la preferencia del teléfono en V1 (§9).

### 3.4 Entradas: panel de detalle y fila de la lista

**Panel de detalle** (`TransactionPanel.tsx`):

- Nueva acción `Copy` en `.panel-actions`, entre `Edit` y `Delete`
  (`btn ghost`, mismo patrón visual; sin token nuevo).
- Pulsar: se abre el editor de copia **encima** del detalle y el detalle sigue
  abierto debajo, como el editor de operaciones sobre su detalle
  (`DESIGN.md` §7): dos entradas de historial, `Esc` y Atrás cierran solo la de
  arriba y volver al detalle es otro Atrás. `TransactionPanel` ignora `Esc`
  cuando hay otro panel encima (`isTopPanel`, el guardia que ya usa
  `TradePanel`).
- **Corrección descubierta en QA**: el relevo anterior (cerrar el detalle y
  abrir el editor en el mismo gesto) **no funcionaba** — `closeTransaction()`
  llama a `history.back()`, que es asíncrono, y el `pushState` del editor
  llegaba antes: el `back` se llevaba la entrada del editor y este se cerraba
  solo. Afectaba igual a `Copy` y al `Edit` que ya existía. Por eso ambos
  apilan en vez de relevarse; queda cubierto por los tests de
  `navigation.panels.test.tsx` (que ya modelaban paneles apilados).

**Fila de la lista** (`renderRow` en `Transactions.tsx`):

- Botón icono (`icon-btn` existente, icono nuevo `IconCopy` en `Icons.tsx`
  con el mismo trazo `stroke` del resto) en una celda de acciones estrecha al
  final de la fila, tras el importe. Solo icono: el texto vive en el detalle.
- `aria-label` completo con la descripción (p. ej. `Copy transaction:
  Supermercado`), `type="button"` y `data-action="copy-transaction"` +
  `data-id={transaction.id}` para el switch de QA del mock (§3.6).
- El botón **no abre el detalle**: `stopPropagation` en click y en
  `Enter`/`Espacio` (la fila también escucha esas teclas con `tabIndex={0}`).
  Es alcanzable por teclado como botón real, con su foco visible.
- Sin botón en filas de grupo, de carga (skeletons) ni en el estado vacío:
  solo en `renderRow`, que ya es solo filas de datos.
- En móvil ≤760 px la acción **sigue visible** (es la vía rápida que se pide):
  las columnas Categoría/Etiquetas ya se ocultan (`hide-sm`), así que la
  celda de copiar no debe provocar desbordamiento horizontal; se comprueba
  en 390×844 con `?metrics=1` (regla del repo).

En ambos casos la copia pasa por `App`: `onCopyTransaction(id)` →
`setEditor({ mode: 'copy', id })`, con el mismo `useHistoryPanel` que el alta
y la edición (Atrás cierra el editor; `Esc` pide descartar si hay cambios).

### 3.5 Sin cambios de contrato

Cero rutas y cero DTO nuevos. Guardar una copia usa, tal cual:

- `POST /transactions` (simple)
- `POST /transfers` (transferencia: el servidor crea las dos caras)
- `POST /split-transactions` (dividida: el servidor crea padre y partes con
  `uuid` nuevos)

porque ya existen y ya validan (cuenta, categoría, suma de partes, magnitud
positiva en transferencias). Alternativa descartada: un
`POST /transactions/{id}/duplicate` al instante (como el de presupuestos) —
crearía filas que luego hay que editar o borrar, obligaría a clonar en el
servidor partes/etiquetas con reglas propias y contradice lo pedido
(«para editarlo»). Si algún día se quiere duplicar sin abrir el editor, será
otra spec delta sobre esta.

Además, el mock ya escribe simples y sirve transferencias/divididas como
lectura (no guarda esos `POST` visualmente, `README.md` «Qué escribe el
mock»); la copia de esos dos tipos se prueba visualmente en el mock y de
verdad contra el móvil (§6). `webui/API.md` no cambia: se anota la ausencia
en §8 en vez de tocar el contrato.

### 3.6 Mock y QA

- Switch nuevo en el script inyectado del mock, patrón `?edit=`:
  `?copy=simple`, `?copy=transfer`, `?copy=split` abren la copia de la
  primera transacción de ese tipo pulsando
  `[data-action="copy-transaction"]` (fila) — para el simple también sirve
  abrir el detalle y pulsar `Copy` manualmente.
- Documentado en `webui/webapp/README.md` (tabla QA rápido y cabecera del
  propio mock) y en `AGENTS.md` (Current state), en el mismo commit.

## 4. Comandos

```bash
cd webui/webapp && npm test                    # vitest de la SPA (tests nuevos de copy)
cd webui/webapp && npm run i18n:extract        # tras añadir textos; rellenar msgstr es
cd webui/webapp && npm run i18n:compile        # comprueba los catálogos
cd webui/webapp && npm run build               # regenera webui/src/main/assets/webapp (se commitea)
cd webui/webapp && npm run mock                # http://localhost:4173/app/?copy=simple
```

Sin comandos de Docker/Gradle: esta rebanada no toca Kotlin ni `:webui`.

## 5. Ficheros y estilo

- `webui/webapp/src/App.tsx` — `EditorState` con `copy`, prop
  `onCopyTransaction`, y paso de `id` en `copy` además de `edit`.
- `webui/webapp/src/components/Transactions.tsx` — prop `onCopyTransaction`;
  botón en `renderRow`; el panel abre el editor sin cerrarse (§3.4).
- `webui/webapp/src/components/TransactionPanel.tsx` — prop `onCopy`, botón
  `Copy` en `.panel-actions` y `Esc` solo cuando es el panel superior
  (`isTopPanel`).
- `webui/webapp/src/components/TransactionEditor.tsx` — modo `copy` en los
  tres formularios (§3.1–§3.3).
- `webui/webapp/src/components/Icons.tsx` — `IconCopy` nuevo, mismo patrón:
  ```tsx
  export function IconCopy({ size = 18 }: IconProps) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
        <path d="M9 9h11v11H9z" />{/* dos rectángulos, trazo del resto de iconos */}
      </svg>
    )
  }
  ```
- `webui/webapp/src/styles/app.css` — solo si la celda de acciones necesita
  ajuste; con clases existentes de la capa `components` y tokens de
  `tokens.css`. Sin token nuevo sin tocar `DESIGN.md` en el mismo commit.
- `webui/webapp/src/components/TransactionEditor.test.tsx` (nuevo) —
  tests de §6.
- `webui/webapp/src/locales/{en,es}/messages.po` (+ compilados del build).
- `webui/webapp/dev/mock-server.mjs` — switch `?copy=`.
- Docs en el mismo commit: `webui/DESIGN.md` (acción de fila + `Copy` en el
  panel), `webui/webapp/README.md` (switch y estado), `AGENTS.md` (Current
  state). `webui/API.md` sin cambios (contrato intacto, §3.5).
- `webui/src/main/assets/webapp/**` — build de la SPA, se commitea.

Estilo ya fijado en el repo y que esta rebanada sigue: todo texto visible por
Lingui `t`/`Trans` con `msgstr` español en el mismo commit; importes como
cadena decimal a unidades menores, nunca `Float`; tras guardar, invalidar
caché y refrescar cuentas (lo hace `refreshData` de `App`, sin tocarlo); el
editor abierto no se enmascara por privacidad (regla vigente).

## 6. Estrategia de verificación

- **SPA (`npm test`, vitest nuevo)** — el comportamiento de la copia sin red:
  1. Estado inicial de copia de un simple: mismos importe/signo/cuenta/
     beneficiario/categoría/método/etiquetas/nota/referencia que el origen,
     con `date` y `valueDate` = hoy (reloj fijado en el test).
  2. Transferencia: origen/destino e importe derivados del original; guardar
     llama a `createTransfer`, **no** a `updateTransfer`.
  3. Dividida: todas las partes presentes, ninguna con `id` de origen en el
     payload, suma = total; guardar llama a `createSplit`; la cuenta del
     padre no está deshabilitada en `copy` y sí en `edit`.
  4. Simple: guardar llama a `createTransaction` y nunca a
     `updateTransaction`; el `id` del original no aparece en el payload.
  5. Cerrar la copia sin tocar nada no pide confirmación; tras tocar un campo,
     sí (`Discard changes?`).
  - Si los `initial*State` no son importables tal cual, se extrae lo mínimo
    para poder testear la derivación (p. ej. aplicar el «hoy» y quitar `id`s
    de parte como paso puro sobre el estado inicial). Nada de testear el DOM
    entero contra el servidor.
- **Mock (manual, 1440×900 y 390×844, claro/oscuro, `es`/`en`)**: `?copy=simple`
  abre el editor con datos y fecha de hoy; `?copy=split` y `?copy=transfer`
  abren sus formularios equilibrados; guardar el simple crea la fila y el
  original queda intacto; desde una fila, el botón copia **sin** abrir el
  detalle; desde el detalle, `Copy` releva al editor y Atrás vuelve a la
  lista; sin errores de consola ni desbordamiento (`?metrics=1`); editor
  usable con el panel a ancho completo en móvil.
- **Contra el móvil real** (lo que el mock no puede probar): guardar una copia
  de transferencia y una de dividida crea ambas caras/partes en la app
  Android exactamente igual que si se hubieran dado de alta allí; el
  `RECONCILED`/`VOID` de origen no se hereda (nace `UNRECONCILED`). Se anota
  en `AGENTS.md` Open work, como el resto de slices con QA de dispositivo.
- Sin suite JVM nueva ni `ktlint`: no hay cambios en `:webui` (§3.5).

## 7. Límites

- Always: reutilizar los `POST` de creación y sus validaciones; el modo
  `copy` comparte formularios con alta/edición, sin un cuarto formulario.
- Always: copiar nunca escribe sobre el original ni crea nada antes de
  Guardar; la fecha de la copia es «hoy» y editable.
- Always: todo texto por Lingui con español en el mismo commit; build de la
  SPA commiteado; mock con `?copy=` antes de dar por bueno el visual.
- Ask first: cualquier endpoint o DTO nuevo (p. ej. duplicar al instante),
  leer/enviar la preferencia `CLONE_WITH_CURRENT_DATE` del teléfono, o tocar
  `API.md`.
- Never: mandar `id`s de partes del original en una copia; heredar `crStatus`
  al crear; sumar importes en el cliente para «arreglar» una copia; añadir la
  acción a la pantalla de carteras (las operaciones no son estas
  transacciones, y Android excluye los trades de clonar).

## 8. Criterios de éxito

- [ ] Desde una fila de la lista (escritorio y móvil) y desde el panel de
      detalle de un gasto, un ingreso, una transferencia y una dividida se
      abre el editor correspondiente precargado, sin pulsar Guardar no
      aparece ningún movimiento nuevo.
- [ ] La copia abre con fecha (y fecha valor/hora si aplica) de hoy y con
      importe, cuenta(s), beneficiario, categoría, método, etiquetas, nota y
      referencia del original; en la dividida, con todas sus partes y la
      cuenta editable.
- [ ] Guardar crea **una** transacción nueva (en transferencia, su pareja;
      en dividida, padre y partes con ids/uuid nuevos) y el original no
      cambia; la copia nace `UNRECONCILED`.
- [ ] Cancelar sin cambios no pregunta; con cambios, pide descartar.
- [ ] Atrás/Esc cierran el editor de copia y dejan el detalle abierto debajo
      (el botón de fila no abre el detalle y es operable por teclado).
- [ ] Lo mismo para `Edit` desde el detalle, que antes cerraba los dos.
- [ ] `npm test` en verde (incluidos los tests de copia), build commiteado,
      mock con `?copy=simple|transfer|split`, textos `es`/`en`, docs
      (`DESIGN.md`, `README.md`, `AGENTS.md`) en el mismo commit.
      `API.md` queda intacto a propósito.

## 9. Fuera de alcance (V2)

- **Duplicar al instante** sin abrir el editor (endpoint `.../duplicate`):
  delta sobre esta spec si se pide; hoy el editor permite guardar tal cual
  en un toque.
- **Plantillas/recurrencia automática**: la app Android tiene plantillas
  (`TEMPLATE_FROM_TRANSACTION`); la web no las expone todavía. Copiar a mano
  es el paso previo, no el sustituto.
- Leer la preferencia `CLONE_WITH_CURRENT_DATE` del teléfono (hoy la web
  siempre pone «hoy») ni atajos de fecha («mismo día del mes siguiente»):
  la fecha es editable en el formulario.
- Copiar adjuntos, copiar varias transacciones a la vez, copiar operaciones
  de cartera, y entradas desde Dashboard o Informes.
- Copiar desde la app Android: ya existe («Clonar»); esta spec es paridad en
  la web, no una función nueva de la app.

## 10. Preguntas abiertas

Ninguna bloqueante. Quedan como supuestos de §1/§3.2 para confirmar en la
aprobación: la **referencia se copia tal cual** (editable; si molesta,
borrarla es un campo), copiar una **anullada/conciliada** está permitido y
nace `UNRECONCILED`, y el botón de fila es **solo icono** (el texto `Copy`
vive en el panel de detalle).

## 11. Decisiones cerradas

- Los tres tipos se pueden copiar: simple, transferencia y dividida (2026-12-10).
- Al copiar se abre el editor precargado y no se guarda nada hasta pulsar
  Guardar, como el «Clonar» de Android (2026-12-10).
- La copia nace con fecha de hoy, editable antes de guardar (2026-12-10).
- La acción vive en el panel de detalle **y** como acción rápida en cada
  fila de la lista (2026-12-10).
