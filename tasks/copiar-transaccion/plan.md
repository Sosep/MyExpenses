# Plan: copiar-transaccion V1

Spec: `SPEC-copiar-transaccion.md` (aprobada 2026-12-10: «implementalo»).

## Componentes y orden

1. **Editor `copy`** (`TransactionEditor.tsx`): modo nuevo que carga el
   detalle como `edit`, salta el selector de tipo, pone fecha/hora/fecha
   valor de hoy sobre el estado inicial, quita los `id` de partes en splits
   y guarda siempre por `create*`. Base de todo lo demás.
2. **Entradas**: botón `Copy` en `TransactionPanel` y botón icono por fila en
   `Transactions.renderRow`; `App` gana `EditorState {mode:'copy', id}` y
   `onCopyTransaction`. El detalle se cierra antes de abrir la copia (como Edit).
3. **Icono y celda**: `IconCopy` en `Icons.tsx`; clase de celda de acciones en
   `app.css` solo si hace falta (reutilizar `.icon-btn`).
4. **Tests**: `TransactionEditor.test.tsx` (Vitest, patrón `TradeEditor.test.tsx`):
   copia simple guarda con `createTransaction` y no con `updateTransaction`;
   fecha = hoy; split sin ids de parte y cuenta editable; transferencia por
   `createTransfer`. Cerrar sin tocar no pregunta.
5. **i18n + mock**: textos `Copy*` por Lingui (`es` en el mismo commit);
   switch `?copy=simple|transfer|split` en el script inyectado del mock.
6. **Docs y build**: `DESIGN.md`, `README.md`, `AGENTS.md`; `npm run build`
   commitea assets. Sin cambios en `API.md` ni Kotlin.

## Riesgos y mitigaciones

- Guardar una copia dividida con ids de parte del original → crear con ids
  limpios; test que lo fija.
- El botón de fila dispara también el detalle (click/teclado de la `tr`) →
  `stopPropagation` en click y en `Enter`/`Espacio`; test manual en mock.
- Desbordamiento en móvil al añadir columna → Categoría/Etiquetas ya se
  ocultan; comprobar 390×844 con `?metrics=1`.
- Doble conteo de «sucio» (pedir descartar al abrir) → la base `initial` es
  el estado ya copiado (con el hoy aplicado).

## Verificación entre fases

- Tras 1–2: `npm test` con los tests nuevos en verde.
- Tras 5–6: `npm run build` + mock en 1440×900 y 390×844 (`?copy=simple`,
  `?copy=split`, `?copy=transfer`), ambos temas y locales.
