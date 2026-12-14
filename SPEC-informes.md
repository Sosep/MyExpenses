# Spec Map: Informes — V1

Status: mapa aprobado 2026-12-14; implementado 2026-12-14 (QA en dispositivo pendiente, ver AGENTS.md Open work) · Ámbito: rediseño de la sección Informes del
servidor web. Investigación de referencia:
[`research/2026-12-14-informes-referencias.md`](./research/2026-12-14-informes-referencias.md).
Este mapa es el índice de la iniciativa; cada módulo tiene su spec y su propio
ciclo Specify → Plan → Tasks → Implement. Ningún módulo se implementa sin
aprobar antes su spec.

## Módulos

| Module id | Spec | Depende de | Estado |
|---|---|---|---|
| `reports-api-contract` | [`SPEC-reports-api-contract.md`](./SPEC-reports-api-contract.md) | — | implemented |
| `report-shell` | [`SPEC-report-shell.md`](./SPEC-report-shell.md) | `reports-api-contract` | implemented |
| `flows-breakdown` | [`SPEC-flows-breakdown.md`](./SPEC-flows-breakdown.md) | `report-shell`, `reports-api-contract` | implemented |
| `resumen-dashboard` | [`SPEC-resumen-dashboard.md`](./SPEC-resumen-dashboard.md) | `report-shell`, `flows-breakdown` | implemented |
| `patrimonio-cuentas` | [`SPEC-patrimonio-cuentas.md`](./SPEC-patrimonio-cuentas.md) | `report-shell`, `reports-api-contract` | implemented |
| `presupuestos-variance` | [`SPEC-presupuestos-variance.md`](./SPEC-presupuestos-variance.md) | `report-shell`, `reports-api-contract` | implemented |
| `inversiones-asignacion` | [`SPEC-inversiones-asignacion.md`](./SPEC-inversiones-asignacion.md) | `report-shell` | implemented |
| `informe-anual` | [`SPEC-informe-anual.md`](./SPEC-informe-anual.md) | `flows-breakdown`, `reports-api-contract` | implemented |

## Orden de construcción

`reports-api-contract` → `report-shell` → `flows-breakdown` →
`resumen-dashboard` → (`patrimonio-cuentas` ∥ `presupuestos-variance`) →
`inversiones-asignacion` → `informe-anual`.

## Decisiones del mapa (aprobadas)

- 5 pantallas: **Resumen, Flujos, Patrimonio, Presupuestos, Inversiones**.
  Flujos fusiona las actuales Gastos e Ingresos. `informe-anual` es una
  sección de Resumen en V1, no una sexta pestaña.
- Los ids internos de pestaña se conservan donde ya existen
  (`summary`, `accounts`, `investments`, `budgets`) para no romper
  `ui-preferences` ni enlaces guardados; solo cambia la etiqueta visible de
  `accounts` a Patrimonio. Los enlaces antiguos `?tab=expenses|income`
  mapean a Flujos con su tipo.
- `DESIGN.md` es normativo: Geist Sans, tokens de `tokens.css`, Tailwind v4,
  sin librería de gráficos nueva ni dependencias nuevas.
- Fuera de V1 (ver «No hacer ahora» en la investigación §6): builder de
  informes a medida, detección de recurrentes/suscripciones, forecast,
  Sankey/treemap como pantalla principal, 50/30/20, serie histórica de
  carteras (solo existe último precio manual).

## Base común heredada (todas las specs)

- Contrato público: `webui/API.md`. Sistema visual: `webui/DESIGN.md`.
  Reglas del repo: `AGENTS.md` («Documentation is part of done»).
- SPA: `cd webui/webapp && npm run build`; mock `npm run mock`
  (`http://localhost:4173/app/`); tests `npm test`;
  i18n `npm run i18n:extract` y rellenar el `msgstr` en español.
- Kotlin (Docker, ids de `.env`): `docker compose run --rm android-build
  :webui:compileDebugKotlin`, `:webui:ktlintCheck`,
  `:webui:testDebugUnitTest`.
- Dinero en unidades menores + divisa; totales del servidor, nunca sumados
  en cliente; importes tras `Money`/`useMoney` (`privacy.tsx`); textos por
  Lingui `t`/`<Trans>`; QA visual del mock a 1440×900 y 390×844.
