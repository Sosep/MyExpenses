# Spec: transactions-mobile-filters — V1

## Objective
Corregir el desbordamiento horizontal de los filtros de `Transacciones` en móvil (390×844) para que todos los controles, incluido el estado `Conciliado`/`Reconciled`, queden dentro del viewport y sean clicables.

## Current Behavior
- Con `Filtros` abierto a 390×844, `main.scrollWidth = 423` frente a `clientWidth = 390`.
- El botón de estado `Conciliado`/`Reconciled` termina en `x = 423` y se recorta por el borde derecho; hay scroll horizontal dentro de `main`.

## Requirements
- A 390×844 (y sin ensanchar la página) con `Filtros` abierto:
  - `document.documentElement.scrollWidth === innerWidth`.
  - El contenedor de filtros y `main` no tienen scroll horizontal (`scrollWidth === clientWidth`).
  - `Sin conciliar`, `Compensado` y `Conciliado` (y sus equivalentes EN) son completamente visibles y clicables; si no caben en una línea, se reparten en varias filas.
  - Buscar, importes, categoría, beneficiario, etiqueta, método, estado y transferencias permanecen dentro de 390 px.
- Mantener el layout de escritorio y el comportamiento actual de filtros, URL y persistencia; no cambiar textos ni semántica.
- El botón flotante `+` y la barra inferior no deben tapar controles de filtros al hacer scroll hasta el final.

## Tech Stack
React + TypeScript, Tailwind v4/`app.css` con clases semánticas y tokens de `DESIGN.md`.

## Commands
- Tests SPA: `cd webui/webapp && npm test`
- Build SPA: `cd webui/webapp && npm run build`
- Mock: `cd webui/webapp && npm run mock`
- i18n: no debería añadir copy nuevo; si se añade, `npm run i18n:extract && npm run i18n:compile`

## Project Structure
- `webui/webapp/src/components/Transactions.tsx`
- `webui/webapp/src/styles/app.css` (o estilos de componente equivalentes)
- `webui/webapp/src/filters.test.ts`, tests de componente de `Transactions` si existen
- `webui/webapp/README.md`, `webui/DESIGN.md` si cambia un patrón visual

## Code Style
Usar clases semánticas existentes y `@apply` sobre tokens de `tokens.css`; evitar estilos inline nuevos. En React, mantener la estructura actual de filtros y `aria-label`/roles.

## Testing Strategy
- Verificación automática/visual con el mock en viewport 390×844 (DevTools o navegador), midiendo `main.scrollWidth === main.clientWidth`, en ES y EN.
- Test de componente si se puede comprobar estructura/orden de botones; el overflow real se valida en navegador.
- Comprobar que a escritorio (1289/1440) no hay regresión ni saltos de línea no deseados.

## Boundaries
- Always: mantener accesibilidad y etiquetas existentes; probar ES/EN y tema claro/oscuro; reconstruir assets con `npm run build`.
- Ask first: cambiar el orden de campos o añadir un filtro nuevo.
- Never: resolverlo con scroll horizontal permitido, `overflow: hidden` que recorte controles o tamaños de fuente menores que los tokens.

## Success Criteria
- A 390×844, con `Filtros` abierto en ES y EN: `main.scrollWidth === main.clientWidth`, sin scroll horizontal, y los tres botones de estado completamente visibles y operativos.
- Captura de móvil sin texto cortado en la fila de estado.
- Tests, build y comprobación de escritorio pasan.

## Out of Scope (Deferred)
- Rediseñar el panel de filtros en móvil.
- Añadir nuevos filtros o cambiar su comportamiento.

## Open Questions
- Ninguna. Se asume que los botones de estado pueden envolver en dos filas si no caben en una.
