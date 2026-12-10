# Tasks: copiar-transaccion V1

- [x] Modo `copy` en `TransactionEditor`: carga detalle, sin selector de tipo, fecha = hoy, partes sin ids, guardar por `create*` en los tres formularios
  - Acceptance: SPEC §3.1–§3.3; test `TransactionEditor.test.tsx` en verde
  - Verify: `cd webui/webapp && npm test`
  - Files: `src/components/TransactionEditor.tsx`, `src/components/TransactionEditor.test.tsx`
- [x] Entradas: `Copy` en el panel de detalle y botón icono por fila (sin abrir el detalle), cableados en `App`/`Transactions`
  - Acceptance: SPEC §3.4; clic/teclado en el botón no abre el detalle
  - Verify: mock `?copy=simple|transfer|split` a 1440×900 y 390×844
  - Files: `src/App.tsx`, `src/components/Transactions.tsx`, `src/components/TransactionPanel.tsx`, `src/components/Icons.tsx`, `src/styles/app.css`
- [x] i18n y mock: textos `Copy*` con `msgstr` es; switch `?copy=` en el mock
  - Acceptance: `npm run i18n:compile` sin errores; el mock abre la copia
  - Verify: `npm run build` + mock
  - Files: `src/locales/{en,es}/messages.po`, `dev/mock-server.mjs`
- [x] Docs y assets: `DESIGN.md`, `README.md`, `AGENTS.md` y build de la SPA commiteado en el árbol
  - Acceptance: SPEC §8; `API.md` intacto
  - Verify: `npm test` y `npm run build` en verde
  - Files: `webui/DESIGN.md`, `webui/webapp/README.md`, `AGENTS.md`, `webui/src/main/assets/webapp/**`
