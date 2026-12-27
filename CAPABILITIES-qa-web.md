# Capability Map: Correcciones QA web sandbox — V1

Estado: aprobado (alcance). Base: checkout local `fork-master`.

| Module id | Responsabilidad | Depende de |
|---|---|---|
| `reports-balance-series` | Corregir `/api/v1/reports/balance-series`: 200 con serie plana en rangos vacíos y agregación correcta por día/semana/mes; estados de error y gráfica/tabla de “Evolución de mis saldos” | — |
| `reports-flows` | Corregir “Mayores cambios” cuando no hay periodo anterior y hacer coherentes KPI “Operaciones” y conteos del desglose con las operaciones del filtro activo | — |
| `reports-budgets-period` | Mostrar en el informe de Presupuestos el mismo filtro de periodo que en Resumen, compartido y visible, eliminando el uso de un periodo oculto | — |
| `transactions-mobile-filters` | Eliminar el desbordamiento horizontal de `Filtros` a 390 px y el recorte de `Conciliado`/`Reconciled` | — |
| `panels-escape` | Cerrar con `Escape` los paneles de drill-down de Informes, igual que el resto de paneles | — |
| `i18n-copy` | Traducir textos pendientes en ES, localizar fechas/periodos de presupuestos y tipos de cuenta, y evitar errores crudos en UI | `reports-flows`, `reports-budgets-period` |

Orden de construcción: `reports-balance-series` → (`reports-flows`, `reports-budgets-period`, `transactions-mobile-filters`, `panels-escape`) → `i18n-copy`.

Base alineada: la rama local ya contiene la UI de Informes del sandbox (`c2a72b947f feat(webui): rebuild Informes with flows, net worth and annual report`): cinco pestañas, Flujos con agrupación por categoría/beneficiario/método/etiqueta y “Mayores cambios”, Patrimonio, Inversiones, Presupuestos y sección anual.

Specs: `SPEC-reports-balance-series.md`, `SPEC-reports-flows.md`, `SPEC-reports-budgets-period.md`, `SPEC-transactions-mobile-filters.md`, `SPEC-panels-escape.md`, `SPEC-i18n-copy.md`.
