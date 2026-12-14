# Informes · Referencias verificables (apps y plantillas)

Fecha: 2026-12-14 · Ámbito: rediseño de la sección **Informes** del servidor web
(`Resumen`, `Gastos`, `Ingresos`, `Cuentas`, `Inversiones`, `Presupuestos`).

---

## 1. Resumen ejecutivo

1. El "canon" del informe doméstico es corto y coincide con lo que MyExpenses ya tiene:
   **ingresos vs gastos por categoría**, **tendencia mensual**, **saldo/neto por cuenta a lo
   largo del tiempo**, **presupuesto vs gasto real** y **resumen del mes** con variación
   frente al periodo anterior. Las 13 hojas de cálculo inspeccionadas y las 6 apps
   occidentales verificadas giran alrededor de esas cinco piezas.
2. Reddit no recomienda apps "bonitas": recomienda **hoja de cálculo primero**
   (Excel/Google Sheets) y, si se paga, **YNAB**, **Actual Budget** (gratis/open source) y
   **Monarch**. Tiller es el puente "spreadsheet + import automático". Empower se usa casi
   solo para patrimonio neto. La comunidad europea añade **Portfolio Performance** y
   **beancount + fava** para inversión.
3. Nuestro `Resumen` ya cubre KPIs, **tasa de ahorro**, reparto, evolución y comparación
   con el periodo anterior (verificado en `SummaryTab.tsx`: KPI `Savings rate`, `Delta`
   y toggle `Compare with`). Lo que falta frente al canon es **presupuesto vs real en el
   mismo payload**, **activos vs pasivos** en la serie de patrimonio y la **matriz anual**.
   Todo lo demás (Sankey, treemap, "Age of Money", crossover point) es diferencial y
   prescindible.
4. En China el canon es idéntico pero con dos obsesiones propias: **presupuesto
   mensual + presupuesto por categoría** y **exportación gratuita a Excel** (钱迹 la usa
   como argumento de venta). 随手记 añade "18 tipos de informe" y multi-libro; el resto
   (鲨鱼, 一木, iCost, 喵喵) ofrece estadística semanal/mensual/anual y gráficos.
5. 网易有钱 **está muerto desde 2021-04-01** (cierre de servidores y borrado de datos
   anunciado por la propia empresa): no es referencia viva, pero su caso justifica que la
   exportación no dependa de un servicio.
6. Las 4 plantillas nuevas descargadas para esta investigación son seguras (OOXML real,
   sin `vbaProject`, sin OLE, sin `externalLink`) y confirman dos ideas: **la plantilla
   útil es pequeña** (2 hojas, 64 fórmulas) y **el dashboard grande no lo usa nadie**
   (mapa: 39.127 fórmulas).
7. Recomendación de orden: (a) **presupuesto vs real** por categoría con endpoint propio;
   (b) activos/pasivos en `balance-series`; (c) informe anual de 12 meses;
   (d) drill-down de Cuentas a sus movimientos; (e) treemap/Sankey en cliente sobre
   `/reports/breakdown`; (f) asignación de cartera y export CSV. Forecast y recurrentes:
   fuera de alcance.

---

## 2. Método y criterios de verificación

### 2.1 Reddit

- Reddit bloquea `curl`, `webfetch` y el proxy de lectura (`403 Forbidden`, comprobado con
  `https://r.jina.ai/https://www.reddit.com/r/personalfinance/wiki/tools`). La wiki
  `r/personalfinance/wiki/tools` **no se pudo leer** y se marca como *no verificado*.
- Se usó la API pública de archivo `https://api.pullpush.io/reddit/search/submission/` y
  `/comment/` con `User-Agent` propio, `size=100`, y `link_id` para hilos concretos.
  Resultado: **6 subreddits**, **707 envíos únicos indexados** y **677 comentarios**
  descargados de **14 hilos** (`/tmp/fin-research/reddit/comments.json`).
- Límites encontrados y declarados: `r/budget` devolvió *timeout* en todas las consultas;
  `r/actualbudgeting` solo aceptó la búsqueda "best app"; a partir de cierto volumen la API
  respondió `429 Too Many Requests`. Por eso **r/budget no está representado** con citas.
- Cada recomendación se cita con el **permalink del comentario**, no con el hilo: el hilo
  da contexto y el comentario da la cita literal.

### 2.2 Apps chinas

- Prioridad a **sitio oficial**, **App Store/应用宝/Microsoft Store** y **documentación del
  producto**; los artículos SEO (maigoo, acmefree, smzdm) se usan solo cuando la fuente
  primaria no publica el dato, y se etiquetan como secundarios.
- Precios: se copian del listado de compras integradas de la App Store china cuando está
  visible; si no, se escribe *no verificado*.

### 2.3 Descargas de hojas de cálculo

Para **cada** fichero descargado en esta sesión:

1. `curl -sL` con código HTTP y `content-length` registrados (todos `200`).
2. Tipo real con `file` (todos `Microsoft Excel 2007+`, es decir ZIP/OOXML, ninguno HTML
   disfrazado).
3. `sha256sum` (anexo §7).
4. Inspección del ZIP: ausencia de `xl/vbaProject.bin` (macros), `xl/embeddings/*` (OLE
   incrustado), `xl/oleObject*` y `xl/externalLinks/*` (enlaces externos). Solo aparecen
   `xl/printerSettings/*.bin`, que es un metadato de impresión inocuo.
5. `openpyxl` para hojas, dimensiones, número de fórmulas, tablas y gráficos.

Los 9 ficheros de la fase anterior se re-verificaron con el mismo script: mismo resultado
(0 macros, 0 OLE, 0 enlaces externos).

> Marcado del documento: **[V]** = verificado en fuente primaria esta sesión;
> **[S]** = fuente secundaria; **[I]** = inferencia propia, no comprobada.

---

## 3. Apps de referencia × informes que ofrecen

### 3.1 Occidentales (recomendadas en Reddit)

| App | Precio | Informes / analítica que ofrece | Fuente |
|---|---|---|---|
| **YNAB** | Pago (~10 $/mes; los hilos lo llaman "premium") | `Reflect`: **Net Worth** (mensual, activos vs deudas), **Spending Breakdown** (categorías ordenadas por % y filtro por cuenta), **Spending Trends** (barras por grupo → categoría → transacción), **Income v Expense** (ingresos por pagador, gastos por categoría, media mensual, neto), **Age of Money**; export CSV/TSV de cada informe | [V] O1–O3; precio en R3, R8 |
| **Actual Budget** | Gratis, open source; sync bancaria ~12–15 $/año opcional | Dashboard de informes **personalizable y multi-página**: **Cash Flow** (solo cuentas de presupuesto), **Net Worth** (todas, incluidas inversión; modo *Trend* y *Stacked*), **Spending Analysis** (mes vs mes), tarjetas Summary/Calendar, **Custom Reports** (tabla, barras, línea, área, donut; split por categoría, grupo, pagador, cuenta, mes, etiquetas), **Crossover Point**; experimentales: Budget Analysis, Balance Forecast, **Sankey**, Monte Carlo | [V] O5–O6; gratis en R12, R6 |
| **Monarch Money** | Pago (suscripción; 7 días de prueba) | Pestañas **Cash Flow** (Sankey + trend bars + savings rate), **Spending** (pastel, breakdown, barras, **treemap**; por categoría/grupo/comercio), **Income** (espejo), **Net Worth**, **Monthly review** (10 páginas: cash flow, plan vs real, top categorías, net worth 4 meses), **informes guardados** y descarga de cada gráfico | [V] O7–O10 |
| **PocketSmith** | Pago (plan gratuito limitado) | **Reporting Dashboards** configurables, **Income & Expense**, **Net Worth**, **Cashflow Statement** (histórico y futuro), **forecast hasta 60 años**, escenarios *what-if*, calendario de presupuesto, multi-divisa con conversión diaria | [V] O11 |
| **Lunch Money** | Pago ("pay what you want" según un usuario) | Analítica de gasto, **Stats & Trends**, **Net Worth Calculator**, presupuesto, calendario, seguimiento de cripto, multi-divisa | [V] O12 (features); precio en R13b |
| **Tiller** | Pago (prueba gratis) | No es una app de informes: **vierte las transacciones en tu Google Sheets/Excel** y ofrece **plantillas de presupuesto y de patrimonio neto**; el usuario construye el informe | [V] O13; R5 |
| **Quicken Simplifi** | Pago | "Insights with reports", proyección de cash flow, presupuesto; en los hilos se valora la sincronización y el desglose automático de categorías | [V] O16 (marketing); R17a |
| **Empower** (ex Personal Capital) | Gratis | Se usa en la comunidad casi exclusivamente como **dashboard de patrimonio neto** ("YNAB + Empower for NW") | [S] R3, R17b |
| **Buckets** | 64 $ pago único, prueba sin límite | Presupuesto familiar local/privado; se recomienda como "YNAB sin suscripción" | [V] O15; R10 |
| **Goodbudget** | Gratis hasta 10 sobres | Presupuesto por sobres (envelope) | [S] R14 |
| **Firefly III** | Gratis, open source, autoalojado | Partida doble, presupuestos/categorías/etiquetas y multi-divisa; un usuario lo descartó por la app móvil | [V] O14; R15c |
| **GnuCash** | Gratis | Contabilidad de partida doble; en el hilo se usa "solo para registrar, no para presupuestar" | [S] R2b |
| **Portfolio Performance** | Gratis | Seguimiento de cartera de acciones/ETF/cripto con rendimiento; recomendado en r/eupersonalfinance | [S] R18a |
| **beancount + fava** | Gratis | Contabilidad en texto con UI web y plugins de cotizaciones | [S] R19b |
| **Wallet by BudgetBakers** | Freemium | Seguimiento de gastos, efectivo y "analytics" | [S] R20a |

### 3.2 Chinas

| App | Precio | Informes / estadísticas que ofrece | Fuente |
|---|---|---|---|
| **随手记 (Feidee)** | Gratis con publicidad + VIP; exportación avanzada de pago | **18 tipos de informe**, pastel y barras; **收支表** semana/mes/año; **资产概况** (activos, pasivos, patrimonio neto); **本月分类支出**; **本月支出趋势**; presupuesto; multi-libro (estándar/viaje/negocio); versión web con los mismos informes | [V] C1–C2; exportación de pago [S] C23 |
| **钱迹 (MoneyWhere)** | Gratis; VIP para temas y libro compartido | Estadística **por año, mes y rango personalizado**, detalle por categoría, **pastel, barras y líneas**; presupuesto **anual y mensual, total y por categoría**; activos multi-divisa; multi-libro y libro compartido; **exportación gratuita Excel/CSV/JSON** e importación de otras apps | [V] C4–C7 |
| **鲨鱼记账** | Gratis con anuncios; VIP 15 ¥/mes, 38 ¥/trimestre, 148 ¥/año; Pro 30 ¥ pago único (iOS) | **消费趋势** (gráficos por semana/mes/año, día de la semana, media), presupuesto mensual y por categoría, calendario de ingresos/gastos, **exportación a Excel** (CSV solo en fuentes secundarias), libro adicional con VIP | [V] C8–C10; multi-libro y CSV [S] C21, C23 |
| **一木记账** | Pago (≈4,08 ¥/mes anual, 98 ¥ compra única) [S] | "**7 日收支、月/年账单、分类预算、资产统计**"; además tendencia ingreso/gasto/saldo, reparto ingreso/gasto, evolución del patrimonio, filtro avanzado (de pago), vista calendario | [V] C11–C12; detalle [S] C20 |
| **iCost** | Gratis + compras integradas | "**图表分析** con estadísticas multidimensionales", presupuesto **semanal/mensual/anual total y por categoría**, multi-libro, multi-divisa (50+), exportación a Excel, importación de 30+ plataformas, backup iCloud | [V] C14–C15 |
| **喵喵记账** | Gratis con anuncios; VIP 18 ¥/mes o 98 ¥/año; VIP permanente 88 ¥ | "统计功能... **周、月、年视图**", exportación CSV, nube sin límite; **sin multi-libro** según la comparativa de 36Kr | [V] C16–C17; multi-libro [S] C21 |
| **网易有钱** | — (cerrado) | Tenía sincronización bancaria automática y gestión de activos (efectivo, tarjetas, bolsa, fondos, depósitos, cuentas por cobrar). **Cesó el 2021-04-01**, servidores cerrados y datos borrados | [V] C18–C19 |

### 3.3 Citas literales de Reddit (8–15 recomendaciones)

| # | Recomendación | Cita | Gratis | Permalink |
|---|---|---|---|---|
| 1 | **Hoja de cálculo** (primera respuesta del hilo "best budgeting app") | "Excel." (28 puntos) | Sí | R2 |
| 2 | **Excel / Google Sheets** como opción libre y ajustable | "Monarch or YNAB if you don't mind spending money on a subscription. Empower if you want something free. Excel or Google sheets if you want something free and tweakable with some manual effort." | Sí | R3 |
| 3 | **YNAB** | "YNAB" (10 puntos) / "I love YNAB, been using it for years. But truth be told a spreadsheet can do 90% of the job for free." | No | R2c, R9 |
| 4 | **Monarch** | "I really like Monarch. It's worth the subscription IMO. They don't sell your data..." | No | R3b |
| 5 | **Tiller** (spreadsheet + import) | "if you like Excel sheets, Tiller is very powerful and customizable." | No | R5 |
| 6 | **Empower** (patrimonio neto gratis) | "YNAB + Empower for NW" | Sí | R17b |
| 7 | **Actual Budget** | "Actual Budget. Free and open source budgeting... I pay $15/year to sync all of my bank accounts and that's my entire cost" | Sí | R6 |
| 8 | **Actual Budget** (sin hosting) | "I use Actual Budget. I don't host it on a server and upload all my statements manually so there's no cost" | Sí | R15a |
| 9 | **Lunch Money** | "Lunch money. It's replaced mint for me. Love it. Pay what you want." | No | R13b |
| 10 | **Quicken / Simplifi** | "What finally clicked was quicken simplifi because it pulls real transactions..." | No | R17a |
| 11 | **Buckets** | "I liked the concept of YNAB but not the subscription. Opted for Budget with Buckets" | No (64 $ una vez) | R10 |
| 12 | **Goodbudget** | "Goodbudget has 10 envelopes for free." | Freemium | R14 |
| 13 | **Wallet by BudgetBakers** | "Tracking expenses, cash, viewing analytics - this app helped me a lot." | Freemium | R20a |
| 14 | **Portfolio Performance** | "For portfolio tracking, I'm using portfolio-performance.info" | Sí | R18a |
| 15 | **Plantilla propia en Google Sheets** (cartera) | "This is my spreadsheet. Crypto and Stocks update automatically :)" — descargada y auditada (§7) | Sí | R19c |
| 16 | **Plantilla de pago en Etsy** | "go on Etsy and search for 'budgeting spreadsheet' and you'll find dozens of good ones for a couple of dollars" | No | R16a |

Conteo bruto de menciones en los 677 comentarios (script sobre `comments.json`):
YNAB 112 · "spreadsheet" 80 · Actual 44 · Excel 35 · Monarch 22 · Google Sheets 20 ·
Quicken 10 · Mint 9 · Buckets 9 · Simplifi 6 · Lunch Money 4 · Tiller 2 · Goodbudget 2 ·
Copilot 2 · GnuCash 1 · Firefly 1. **[V]**

Lectura: la hoja de cálculo, sumando "spreadsheet" + "Excel" + "Google Sheets", es la
opción más mencionada del corpus; YNAB es la app más mencionada y Actual la alternativa
gratuita dominante.

### 3.4 Hojas de cálculo recomendadas en Reddit

- **Descargable y descargada**: la hoja de cartera de un usuario en r/eupersonalfinance
  (R19c). Google Sheets público → export `format=xlsx` (`HTTP 200`,
  `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, 121.084 bytes).
  Auditada en §7 y §5.
- **No descargables sin login / no enlazadas**: las plantillas de la wiki
  `r/personalfinance/wiki/tools` (bloqueada), las de Etsy (de pago) y las de Tiller
  (requieren cuenta). **No se descargaron**; se declaran *no verificadas*.
- Las plantillas de Vertex42 y The Measure of a Plan **no vienen de Reddit**: se
  descargaron en la fase anterior desde sus webs y se conservan como referencia del canon
  comercial.

---

## 4. Plantillas Excel inspeccionadas

| Fichero | Origen | Hojas | Fórmulas / gráficos | Qué demuestra | Veredicto |
|---|---|---|---|---|---|
| `en/money-tracker.xlsx` | Vertex42 `money-tracker.html` | 7 (CASH, CHECK, CREDIT, SAVE, Settings, Help) | 240 / 0 | Registro por **tipo de cuenta** con saldo corrido; el "informe" es el propio libro | útil como libro de cuentas, no como informe |
| `en/money-manager.xlsx` | Vertex42 `money-management-template.html` | 9 (Budget, Accounts, Transactions, Goals, Report, YearlyReport, Categories) | 3.521 / 3 | Presupuesto anual + **metas de ahorro** + **informe anual** | plantilla "completa" clásica; buen modelo de *YearlyReport* |
| `en/income-expense-worksheet.xlsx` | Vertex42 `income-and-expense-worksheet.html` | 4 (Register, Settings, Help) | 89 / 1 | Registro mínimo ingresos/gastos con nombres definidos | demasiado pobre |
| `en/mapa.xlsx` | The Measure of a Plan | 13 (Expenses, Income, Budget Targets, Dashboard, Variance to Budget Detail, Selected Time Period Data/Total, Chart Backup, Date Info…) | 39.127 / 33 | **Dashboard + variación vs presupuesto + ratios**, filtros por periodo | referencia del canon, pero inmantenible |
| `en/mapa-gsheet.xlsx` | export de la hoja Google del mismo autor | 4 (instrucciones + datos dummy) | — | solo evidencia de la versión Sheets | no es el dashboard |
| `cn/cn-github-dashboard.xlsx` | GitHub `tswdt/personal-finance-template` | 6 (使用说明, 类别管理, 记账记录, 仪表盘, 月度汇总, 预算设置) | 57 / 3 (pastel "支出类别分布" + 2) | 本月总收入/总支出/结余/预算使用率 + categorías + tendencia mensual | **la plantilla china más cercana a nuestro `Resumen`** |
| `cn/tw-home-finance-01.xlsx` | pptx.com.tw `home-finance-01` | 3 | 14 / 0 | presupuesto trimestral por meses | mínimo, casi un formulario |
| `cn/tw-home-finance-02.xlsx` | pptx.com.tw `home-finance-02` | 1 | 303 / 0 | presupuesto personal mes a mes | simple y usable |
| `cn/tw-home-finance-03.xlsx` | pptx.com.tw `home-finance-03` | 1 | 97 / 0 | tarjeta de crédito: saldo e intereses | nicho |
| `cn2/gh-jizhang-lite.xlsx` | GitHub `alapha888/excel-jizhang-lite` | 2 (收支记录, 月度汇总) | 64 / 1 (pastel "支出类别占比") | ingreso/gasto/结余 por mes, **mes presupuesto + aviso "⚠ 超预算"**, reparto por categoría | **mejor relación valor/peso**: 2 hojas bastan |
| `cn2/gh-xiaoshengyi.xlsx` | GitHub `fzilong842-dot/xiaoshengyi-jizhang` | 2 (订单流水, 月度汇总) | 124 / 0 | P&L de reventa: **毛利, 毛利率, 退款率** por mes | negocio, no finanzas personales; útil por los ratios |
| `cn2/gh-aa-travel.xlsx` | GitHub `qingyongziliaoku/free-resources` | 4 (结算汇总, 成员设置, 费用明细, 三人示例) | 1.424 / 0 | **liquidación AA** entre 2–8 personas, 100 gastos, quién paga y quién participa | diferencial; fuera de alcance hoy |
| `reddit-dl/rp-portfolio-gsheet.xlsx` | Google Sheets de un usuario de r/eupersonalfinance (R19c) | 5 (Overview, Ledger, hipoteca ×2, Loan Parents) | 1.592 / 4 (pastel, 2 líneas, área) | cartera por clase de activo + pasivos + amortización | hoja personal, no plantilla; demuestra el "Overview + Ledger" |
| `en/tiller.html` | Tiller (solo página, sin xlsx) | — | — | catálogo de plantillas presupuesto/net worth | referencia comercial |

Patrón: **las plantillas que la gente usa tienen 1–6 hojas y <300 fórmulas**; las de
39.000 fórmulas (mapa) son un producto editorial, no lo que un usuario mantiene. **[I]**
a partir de la tabla anterior.

---

## 5. Qué se repite (canon) y qué es diferencial pero prescindible

### 5.1 Canon (repetido en varias de las 13 plantillas y en ≥4 apps)

1. **Resumen del periodo**: ingresos, gastos, saldo/结余 y variación vs periodo anterior.
   (mapa *Dashboard*, cn-github *仪表盘*, jizhang-lite *月度汇总*, money-manager *Report*;
   YNAB *Income v Expense*, Actual *Summary*, Monarch *Cash Flow summary*).
2. **Reparto por categoría** con porcentaje y orden descendente; casi siempre pastel o
   barras (las plantillas que traen gráfico lo usan exactamente para esto: mapa,
   cn-github, jizhang-lite, rp-portfolio). `breakdown` ya lo devuelve con `share`.
3. **Tendencia temporal** mes a mes (barras o línea). (`grouped` con `MONTH`.)
4. **Saldo/patrimonio a lo largo del tiempo**, por cuenta o agregado. (`balance-series`.)
5. **Presupuesto vs real** por categoría y mes, con aviso de exceso.
   (mapa *Variance to Budget Detail*, jizhang-lite `IF(C>E,"⚠ 超预算","正常")`,
   money-manager *Budget*; YNAB/Monarch/Actual/钱迹/一木/iCost/鲨鱼.)
6. **Drill-down**: de la categoría a la lista de transacciones. (YNAB, Monarch, Actual;
   nuestro `breakdown` + `/reports/transactions`.)
7. **Exportación** CSV/Excel del resultado. (YNAB, 钱迹 gratis, 鲨鱼, iCost, 一木.)
8. **Multi-divisa sin convertir el total** o convirtiendo a una base explícita.
   (PocketSmith, Lunch Money, 钱迹, iCost; nuestro `balance-series` ya devuelve
   `mixedCurrencies` y totales por divisa.)

### 5.2 Diferencial (visto en 1–2 sitios, no es canon)

- **Sankey** ingresos → categorías (Monarch, Actual experimental). Vistoso, pero requiere
  jerarquía de dos niveles y no aporta una cifra nueva: sale del mismo `breakdown`.
- **Treemap** de categorías (Monarch).
- **Age of Money** (YNAB) y **Crossover Point** (Actual): métricas propietarias que
  necesitan una definición propia y educar al usuario.
- **Forecast / what-if hasta 60 años** (PocketSmith) y **Monte Carlo** (Actual experimental):
  producto distinto, no un informe.
- **Liquidación AA / gastos compartidos** (gh-aa-travel): encaja en "divididas", no en
  Informes.
- **Ratios de negocio** (毛利率/退款率, gh-xiaoshengyi): fuera de finanzas personales.
- **Amortización de hipoteca** (rp-portfolio-gsheet): calculadora, no informe.
- **Metas de ahorro** (money-manager *Goals*): es presupuesto con otro nombre; el modelo de
  MyExpenses no tiene metas.

---

## 6. Recomendaciones para MyExpenses Informes

Ordenadas por valor/coste. "Endpoint" remite a `webui/API.md` §4.9 y a presupuestos.

### P0 — lo que ya está hecho y lo que exige un cambio mínimo

1. **Tasa de ahorro: ya está hecha.** `SummaryTab.tsx` muestra el KPI `Savings rate`
   (`income > 0 ? (balance / income) * 100 : null`) con `—` cuando no hay ingresos, más el
   delta frente al periodo anterior. **No requiere trabajo.** Lo único que falta es
   llevarla también a la matriz anual para poder comparar meses entre sí.
2. **Comparación con el periodo anterior: también existe**, con toggle `Compare with`
   (`none` \| `previous`) y el componente `Delta`, que escribe flecha + texto. Lo que sí
   falta es **el delta por fila del reparto**: hoy `breakdown` se pide dos veces y se
   comparan totales, no cada categoría. *Falta*: que el servidor devuelva
   `previousAmountMinor` y el delta por fila, o un `breakdown` con `compare=previous`.
3. **Drill-down de cualquier fila del reparto** ya existe; extenderlo a `Cuentas`
   (de la serie al listado de movimientos de esa cuenta en el rango). *Endpoint*:
   `/reports/transactions` con `accountId` + `from`/`to` (hoy exige `by`+`id`).
   *Falta*: aceptar rango sin grupo.

### P1 — el hueco real: presupuesto vs real

4. **"Presupuesto vs real" por categoría para el periodo elegido**, en `Presupuestos` y como
   tarjeta en `Resumen`. Es el elemento nº5 del canon y la razón por la que la gente usa
   mapa/money-manager. *Endpoints*: `/budgets` (progreso del periodo),
   `/budgets/{id}/breakdown` (gasto por categoría **del presupuesto**) y
   `/reports/breakdown` (gasto por categoría del rango). *Falta*: un
   `GET /reports/budget-variance?accountId&from&to` que devuelva
   `{categoryId, allocatedMinor, spentMinor, varianceMinor, share}` para **todos** los
   presupuestos que solapen el rango, con la misma regla de divididas
   (`TOTAL_IF_ALL_PARTS_MATCH`) que ya usa el presupuesto. Sin él, el cliente tiene que
   cruzar dos payloads con periodos distintos y puede descuadrar.
5. **Serie de 12 meses del presupuesto** (historial) ya existe por presupuesto; llevarla a
   la pestaña como gráfico de barras presupuesto/gasto. *Endpoint*: historial de
   `/budgets` (12 meses). Sin cambios.

### P2 — patrimonio y cuentas

6. **Activos vs pasivos** en la serie de patrimonio (lo que YNAB llama *Net Worth* y
   随手记 *资产概况*). Hoy `balance-series` da el saldo por cuenta y totales por divisa,
   pero no separa deuda de activo. *Endpoint*: `/reports/balance-series`. *Falta*:
   `totalAssetsMinor` / `totalDebtsMinor` por punto (o por cuenta, usando el signo y el
   tipo), y `mixedCurrencies` ya resuelto.
7. **Informe anual de 12 meses** (matriz mes × ingreso/gasto/neto/tasa de ahorro/presupuesto),
   el *YearlyReport* de Vertex42. *Endpoint*: `/reports/grouped?grouping=MONTH&from&to`
   cubre los totales; *falta* la media por mes y el total del año en el mismo payload para no
   sumar en cliente (regla del proyecto: los totales vienen del servidor).

### P3 — diferencial barato (solo cliente)

8. **Treemap y Sankey** a partir de `/reports/breakdown?type=both` (el `share` y el signo ya
   vienen). No requiere API; añadir `prefers-reduced-motion`, tabla textual y `Money`/
   `useMoney` para privacidad. Prioridad baja: Monarch y Actual lo tienen, YNAB no.
9. **"Top movers"** del mes: variación por categoría vs periodo anterior (dos llamadas a
   `breakdown`, o el delta del punto 2).

### P4 — inversión y exportación

10. **Asignación de cartera** (por clase de activo, divisa y cartera) y **serie temporal del
    valor** de la cartera. *Endpoint*: `/reports/investments` (valor, coste, resultado,
    última valoración). *Falta*: `allocation` y una serie histórica (hoy solo el último
    precio manual).
11. **Exportar la vista a CSV** (YNAB y 钱迹 lo tienen gratis; es argumento de confianza).
    *Endpoint*: ninguno. *Falta*: `GET /reports/export?view=…` o generación en cliente desde
    los DTOs ya cargados; decidir cuál antes de implementar.

### No hacer ahora

- Recurrentes/suscripciones y forecast: no hay modelo de datos; sería un producto nuevo.
- "Age of Money" / "Crossover Point": métricas propietarias sin definición en el dominio.
- Liquidación AA: pertenece a divididas, no a Informes.
- Filtros por pagador/método/estado en `summary`: ya está en *Open work* de `AGENTS.md` y
  requiere criterios nuevos en `/reports/summary`, no un rediseño de la sección.

---

## 7. Anexo: ficheros descargados y verificados

Todos: `HTTP 200`, OOXML real (`file` = "Microsoft Excel 2007+"), sin
`vbaProject.bin`, sin `embeddings/`, sin `oleObject`, sin `externalLinks`.

### 7.1 Fase anterior (9)

| Fichero | Bytes | SHA-256 | Hojas | Fórmulas | Gráficos |
|---|---|---|---|---|---|
| `en/money-tracker.xlsx` | 80.670 | `3104c7b3ce070d2ac08156b72087896dfdca0dcd988997eaf580b2c6fb0681a6` | 7 | 240 | 0 |
| `en/money-manager.xlsx` | 185.146 | `3e0dd2c3ef7f044f3ba114f20e0cc740d31de79f77bd496d4c0dbd91b9994261` | 9 | 3.521 | 3 |
| `en/income-expense-worksheet.xlsx` | 51.527 | `66b5e94d8f7d1d96ac148ca4ec524f5bd240a8e6c0279b8c517ee93c5e2fa01a` | 4 | 89 | 1 |
| `en/mapa.xlsx` | 1.249.924 | `bc37e135587857bb6f02df40f974d9dc87d80e69fb60a78764aa03d1ca99639d` | 13 | 39.127 | 33 |
| `en/mapa-gsheet.xlsx` | 184.612 | `9337a2c93db088a843f26d52d1fc23efeb63ed3614936efd03711b72a41f6ce2` | 4 | — | 0 |
| `cn/cn-github-dashboard.xlsx` | 18.610 | `7682441a8b47142b7d61067c0f39270336bf6bfb5682e62ff47d7546ff2d770f` | 6 | 57 | 3 |
| `cn/tw-home-finance-01.xlsx` | 10.022 | `d92180e087206ea9f64e1f6f366c8fa8e64648e3975646ea712034a3f36f14bf` | 3 | 14 | 0 |
| `cn/tw-home-finance-02.xlsx` | 18.077 | `3973102c9ee139c2011ed164075c28b6665f192a158ccab383bc7685cb6edd4c` | 1 | 303 | 0 |
| `cn/tw-home-finance-03.xlsx` | 11.250 | `afb1ce158f08f0bbde268fcff920637088da4a0c7900a50665eb795481489ce3` | 1 | 97 | 0 |

### 7.2 Descargas de esta sesión (4)

| Fichero | URL | Bytes | Content-Type | SHA-256 | Hojas | Fórmulas | Gráficos |
|---|---|---|---|---|---|---|---|
| `cn2/gh-jizhang-lite.xlsx` | `https://raw.githubusercontent.com/alapha888/excel-jizhang-lite/HEAD/jizhang-lite.xlsx` | 12.021 | `application/octet-stream` | `d222f4831e61bd7cc706569669d55adeed9e12315180a1801042f46163900b37` | 2 | 64 | 1 (pastel) |
| `cn2/gh-xiaoshengyi.xlsx` | `https://raw.githubusercontent.com/fzilong842-dot/xiaoshengyi-jizhang/HEAD/小生意记账复盘表-精简版.xlsx` | 11.934 | `application/octet-stream` | `2e979c70ed3094083794646ed8f519c76a652f3e8c444175887f10daf2c4b3ac` | 2 | 124 | 0 |
| `cn2/gh-aa-travel.xlsx` | `https://raw.githubusercontent.com/qingyongziliaoku/free-resources/HEAD/aa-travel.xlsx` | 39.788 | `application/octet-stream` | `c55d6345a69a42d422802c754975440f5d9e10b4f95994dabc89cc10c3b638c0` | 4 | 1.424 | 0 |
| `reddit-dl/rp-portfolio-gsheet.xlsx` | `https://docs.google.com/spreadsheets/d/1a4uisLWceLlhkvR5YeJ6hsNa4cAyWns1n6qPuqnd0e0/export?format=xlsx` | 121.084 | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | `76bd660a678773349983797dbaf85c02302212cab571b20b1d9c2deafdb0aa80` | 5 | 1.592 | 4 (pastel, 2 líneas, área) |

Veredicto de seguridad: los cuatro son seguros de abrir; ninguno contiene código. El
`Content-Type: application/octet-stream` de GitHub es la respuesta por defecto para
`raw.githubusercontent.com` y no indica riesgo: el tipo real se comprobó con `file` y con
la inspección del ZIP.

Rutas locales: `/tmp/fin-research/{en,cn,cn2,reddit-dl}/`.

---

## 8. Fuentes

### Reddit (hilos y comentarios citados)

- **R1** Hilo *what is the best budgeting app to use?* — r/personalfinance.
  https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/
  - **R2** "Excel." — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p324ta3/
  - **R2b** GnuCash — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p32asfn/
  - **R2c** "YNAB" — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p3256up/
  - **R3** Monarch/YNAB/Empower/sheets — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p3254h7/
  - **R3b** "I really like Monarch" — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p3qvwng/
  - **R4** "A spreadsheet. Google Sheets or Excel…" — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p3252bw/
  - **R5** Tiller — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p32pjgu/
  - **R6** Actual Budget ($15/año) — https://www.reddit.com/r/personalfinance/comments/1vll8n0/what_is_the_best_budgeting_app_to_use/p32ck5b/
- **R7** Hilo *best user-friendly budgeting software app in Canada* — r/PersonalFinanceCanada.
  https://www.reddit.com/r/PersonalFinanceCanada/comments/1p2mhd4/what_is_the_best_most_userfriendly_budgeting/
  - **R8** "Just a spreadsheet… Ynab is what I use" — https://www.reddit.com/r/PersonalFinanceCanada/comments/1p2mhd4/what_is_the_best_most_userfriendly_budgeting/npycr02/
  - **R9** "a spreadsheet can do 90% of the job for free" — https://www.reddit.com/r/PersonalFinanceCanada/comments/1p2mhd4/what_is_the_best_most_userfriendly_budgeting/npym0y7/
  - **R10** Buckets — https://www.reddit.com/r/PersonalFinanceCanada/comments/1p2mhd4/what_is_the_best_most_userfriendly_budgeting/npz9yot/
  - **R13b** Lunch Money — https://www.reddit.com/r/PersonalFinanceCanada/comments/1p2mhd4/what_is_the_best_most_userfriendly_budgeting/npzgu2n/
- **R11** Hilo *Budgeting Apps* — https://www.reddit.com/r/PersonalFinanceCanada/comments/1t5h7r2/budgeting_apps/
  - **R12** Actual "free, open-source" — https://www.reddit.com/r/PersonalFinanceCanada/comments/1t5h7r2/budgeting_apps/okaakye/
  - **R13** Lunch Money — https://www.reddit.com/r/PersonalFinanceCanada/comments/1t5h7r2/budgeting_apps/okamqwi/
  - **R14** Goodbudget — https://www.reddit.com/r/PersonalFinanceCanada/comments/1t5h7r2/budgeting_apps/okbqqwv/
- **R15** Hilo *Best free budgeting app in canada* — https://www.reddit.com/r/PersonalFinanceCanada/comments/1ob1x8e/best_free_budgeting_app_in_canada/
  - **R15a** Actual sin hosting — https://www.reddit.com/r/PersonalFinanceCanada/comments/1ob1x8e/best_free_budgeting_app_in_canada/nkecpat/
  - **R15b** hojas con tabla dinámica — https://www.reddit.com/r/PersonalFinanceCanada/comments/1ob1x8e/best_free_budgeting_app_in_canada/nkew2ua/
  - **R15c** Firefly III — https://www.reddit.com/r/PersonalFinanceCanada/comments/1ob1x8e/best_free_budgeting_app_in_canada/nkfaig4/
- **R16** Hilo *Budget App Recommendation* — https://www.reddit.com/r/PersonalFinanceCanada/comments/1t3m6ck/budget_app_recommendation/
  - **R16a** plantillas de Etsy — https://www.reddit.com/r/PersonalFinanceCanada/comments/1t3m6ck/budget_app_recommendation/ojw1w7n/
  - **R16b** Actual — https://www.reddit.com/r/PersonalFinanceCanada/comments/1t3m6ck/budget_app_recommendation/ojwd8tx/
- **R17** Hilo *What budgeting apps do you actually use?* — https://www.reddit.com/r/ynab/comments/1qihqd3/what_budgeting_apps_do_you_actually_use/
  - **R17a** Quicken — https://www.reddit.com/r/ynab/comments/1qihqd3/what_budgeting_apps_do_you_actually_use/o5nzlog/
  - **R17b** "YNAB + Empower for NW" — https://www.reddit.com/r/ynab/comments/1qihqd3/what_budgeting_apps_do_you_actually_use/o0ri0qq/
- **R18** Hilo *What apps, websites, and services do you use?* — r/eupersonalfinance.
  https://www.reddit.com/r/eupersonalfinance/comments/gcwu4q/what_apps_websites_and_services_do_you_use/
  - **R18a** Portfolio Performance — https://www.reddit.com/r/eupersonalfinance/comments/gcwu4q/what_apps_websites_and_services_do_you_use/fpels09/
- **R19** Hilo *Good spreadsheet template for manager/overview my portfolio* —
  https://www.reddit.com/r/eupersonalfinance/comments/em233u/good_spreadsheet_template_for_manageroverview_my/
  - **R19b** beancount+fava — https://www.reddit.com/r/eupersonalfinance/comments/em233u/good_spreadsheet_template_for_manageroverview_my/fdmrjg8/
  - **R19c** hoja propia (descargada) — https://www.reddit.com/r/eupersonalfinance/comments/em233u/good_spreadsheet_template_for_manageroverview_my/fdmrt0m/
- **R20** Hilo *Privacy when using online spreadsheets* — https://www.reddit.com/r/eupersonalfinance/comments/jmjju7/privacy_when_using_online_spreadsheets_for/
  - **R20a** Wallet by BudgetBakers — https://www.reddit.com/r/eupersonalfinance/comments/jmjju7/privacy_when_using_online_spreadsheets_for/gavo227/
- **R21** Hilo *Anyone else supplement YNAB with a spreadsheet…* — https://www.reddit.com/r/ynab/comments/1suktpd/anyone_else_supplement_ynab_with_a_spreadsheet/
- **R22** Hilo *Why I'm loving Actual* — https://www.reddit.com/r/actualbudgeting/comments/1ppfs7l/why_im_loving_actual/
- **R23** Hilo *Budgeting Apps / Programs for couples* — https://www.reddit.com/r/PersonalFinanceCanada/comments/1s9zfkw/budgeting_apps_programs_for_couples/
  - **R23a** Lunch Money — https://www.reddit.com/r/PersonalFinanceCanada/comments/1s9zfkw/budgeting_apps_programs_for_couples/ods3je4/
  - **R23b** YNAB 4 — https://www.reddit.com/r/PersonalFinanceCanada/comments/1s9zfkw/budgeting_apps_programs_for_couples/odt9j5g/
- **R24** Hilo *Budgeting apps haven't worked for me* — https://www.reddit.com/r/personalfinance/comments/1ui70g8/budgeting_apps_havent_worked_for_me_how_did_you/
  - **R24a** "use a spreadsheet" — https://www.reddit.com/r/personalfinance/comments/1ui70g8/budgeting_apps_havent_worked_for_me_how_did_you/oudf0cf/
  - **R24b** Tiller — https://www.reddit.com/r/personalfinance/comments/1ui70g8/budgeting_apps_havent_worked_for_me_how_did_you/oudnzo1/
- **R25** Wiki de herramientas (bloqueada, *no verificada*) — https://www.reddit.com/r/personalfinance/wiki/tools

### Documentación oficial de apps occidentales

- **O1** YNAB, *Reflect in YNAB* — https://support.ynab.com/en_us/reflect-in-ynab-B1GJsrWkj
- **O2** YNAB, *Spending Breakdown* — https://support.ynab.com/en_us/spending-breakdown-H1H7YxmD0
- **O3** YNAB, *Spending Trends* — https://support.ynab.com/en_us/spending-trends-H1inlhzAc
- **O3b** YNAB, *Income v Expense* — https://support.ynab.com/en_us/income-v-expense-Byu1BYWRq
- **O4** YNAB, *Export reflection data* — https://support.ynab.com/en_us/how-to-export-reflection-data-Bykou09
- **O5** Actual Budget, *Reports Dashboard* — https://actualbudget.org/docs/reports
- **O6** Actual Budget, *Custom Reports* — https://actualbudget.org/docs/reports/custom-reports
- **O7** Monarch, *Using Reports* — https://help.monarchmoney.com/hc/en-us/articles/21846787088916-Reports
- **O8** Monarch, *Cash Flow* — https://help.monarch.com/hc/en-us/articles/20504904768020-Cash-Flow
- **O9** Monarch, *Monthly Progress Report* — https://help.monarch.com/hc/en-us/articles/4402543752468-Monthly-Progress-Report
- **O10** Monarch, *Net worth* — https://www.monarchmoney.com/landing/net-worth
- **O11** PocketSmith, *Features* — https://www.pocketsmith.com/features/
- **O12** Lunch Money, *Features* — https://lunchmoney.app/features
- **O13** Tiller — https://www.tillerhq.com/
- **O14** Firefly III — https://www.firefly-iii.org/
- **O15** Buckets — https://www.budgetwithbuckets.com/
- **O16** Quicken Simplifi — https://www.quicken.com/simplifi/
- **O17** Empower — https://www.empower.com/

### Apps chinas

- **C1** 随手记, centro de descargas (18 informes, pastel/barras) — https://www.sui.com/download/download-center.jsp?item=android
- **C2** 随手记, demo de informes (收支表, 资产概况, 分类支出, 趋势) — https://www.sui.com/report_index.do
- **C3** 随手记, App Store — https://apps.apple.com/cn/app/id372353614
- **C4** 钱迹, documentación (estadísticas, presupuesto, multi-libro) — https://docs.qianjiapp.com/
- **C5** 钱迹, FAQ (gratis vs VIP) — https://docs.qianjiapp.com/faq.html
- **C6** 钱迹, exportación Excel/CSV/JSON — https://docs.qianjiapp.com/export_guide.html
- **C7** 钱迹, App Store — https://apps.apple.com/cn/app/id1473785373
- **C8** 鲨鱼记账, web oficial (presupuesto, exportar Excel, calendario) — https://www.shayujizhang.com/
- **C9** 鲨鱼记账, App Store (VIP 15/38/148 ¥) — https://apps.apple.com/cn/app/id1079718756
- **C10** 鲨鱼记账 Pro, App Store (pastel, búsqueda, presupuesto, 30 ¥) — https://apps.apple.com/cn/app/id1163515895
- **C11** 一木记账, web oficial (7 日收支, 月/年账单, 分类预算, 资产统计) — https://www.yimuapp.com/
- **C12** 一木记账, manual — https://www.yimuapp.com/doc/index.html
- **C13** 一木记账, página de estadística (no respondió en esta sesión) — https://yimuapp.com/doc/function/statistics.html
- **C14** iCost, web oficial — https://icostapp.com/
- **C15** iCost, App Store (图表分析, presupuesto semanal/mensual/anual, multi-libro, export) — https://apps.apple.com/cn/app/id1484262528
- **C16** 喵喵记账, App Store (周/月/年, CSV, VIP) — https://apps.apple.com/cn/app/id1483024444
- **C17** 喵喵记账, 应用宝 — https://sj.qq.com/appdetail/com.youqi.miaomiao
- **C18** cnBeta, *网易有钱 App 将于 2021 年 4 月 1 日全面停止运营* (comunicado íntegro) — https://www.cnbeta.com.tw/articles/tech/1071037.htm
- **C19** 界面新闻, cierre y borrado de datos — https://m.jiemian.com/article/5461626.html
- **C20** 少数派, *16 款安卓个人记账 APP 大横评* (estadísticas y precios) — https://sspai.com/post/98549
- **C21** 36氪, *用记账 APP，真的能省钱？* (comparativa 鲨鱼/喵喵/随手记/iCost) — https://36kr.com/p/3228856304876681
- **C22** 买购网, *十大记账软件* (secundario) — https://www.maigoo.com/top/419730.html
- **C23** AcmeFree, comparativa de exportación (secundario, discrepante) — https://acmefree.com/posts/free-expense-tracker-apps-comparison-2026/

### Plantillas

- **T1** Vertex42, *Money Tracker* — https://www.vertex42.com/ExcelTemplates/money-tracker.html
- **T2** Vertex42, *Money Management Template* — https://www.vertex42.com/ExcelTemplates/money-management-template.html
- **T3** Vertex42, *Income and Expense Worksheet* — https://www.vertex42.com/ExcelTemplates/income-and-expense-worksheet.html
- **T4** Vertex42, *Budgets* — https://www.vertex42.com/ExcelTemplates/budgets.html
- **T5** The Measure of a Plan — https://themeasureofaplan.com/
- **T6** pptx.com.tw, *個人財政預算* — https://pptx.com.tw/excel-library/home-finance-01
- **T7** pptx.com.tw, *個人預算表* — https://pptx.com.tw/excel-library/home-finance-02
- **T8** pptx.com.tw, *信用卡使用記錄* — https://pptx.com.tw/excel-library/home-finance-03
- **T9** GitHub, *personal-finance-template* (cn-github-dashboard) — https://github.com/tswdt/personal-finance-template
- **T10** GitHub, *excel-jizhang-lite* — https://github.com/alapha888/excel-jizhang-lite
- **T11** GitHub, *xiaoshengyi-jizhang* — https://github.com/fzilong842-dot/xiaoshengyi-jizhang
- **T12** GitHub, *free-resources* (AA travel) — https://github.com/qingyongziliaoku/free-resources

### Código del proyecto consultado

- **P1** `webui/API.md` §4.9 (informes y agrupaciones), §presupuestos.
- **P2** `webui/webapp/src/components/reports/` (`ReportsSection`, `SummaryTab`,
  `AccountsTab`, `InvestmentsTab`, `BudgetsTab`, `FlowsTab`).
- **P3** `AGENTS.md` (*Current state* y *Open work*).

---

### Lo que quedó sin verificar

- `r/personalfinance/wiki/tools` (403) y todo `r/budget` (timeouts/429): sin citas.
- Precio exacto de iCost y de 一木 en la App Store china (solo la referencia secundaria de
  少数派: 4,08 ¥/mes anual y 98 ¥ de compra única).
- Si la exportación de 鲨鱼 sigue siendo gratuita: la web oficial dice "导出 EXCEL" y la
  App Store lista VIP, pero hay testimonios de que pasó al VIP. Se deja como discrepancia.
- Contenido de la página de estadística de 一木 (timeout): se usan la portada y el manual.
- La plantilla `mapa-gsheet.xlsx` no conserva la URL exacta de descarga en el registro de la
  fase anterior.
