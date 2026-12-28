# API web de MyExpenses (borrador de contrato)

Estado: **lectura, escritura simple, transferencias, divididas, ficheros,
presupuestos e informes implementados**. El resto del documento describe el
contrato objetivo (plantillas y v2).
Alcance: API JSON consumida por la web app de escritorio. La app Android sigue
siendo la fuente de verdad; el servidor corre en el móvil (Ktor, dentro del
módulo `:webui`). Interfaz y sistema visual: [`DESIGN.md`](./DESIGN.md).

## 1. Principios

1. **Un solo origen.** La web app se sirve desde el mismo Ktor (`/app`), así que
   no hay CORS en producción y las credenciales viajan en la misma sesión.
2. **El API no formatea.** Nada de `amountFormatted`, `dateFormatted` ni textos
   traducidos. El cliente decide cómo presentar.
3. **Dinero exacto.** Importes en unidades menores (`Long`) + código de divisa.
   Nunca `Float`.
4. **Fechas ISO.** `YYYY-MM-DD` y `HH:mm`. Se interpretan en la zona horaria del
   dispositivo que aloja el servidor.
5. **Lectura unificada, escritura explícita.** Una transacción se lee con un
   modelo único (`kind`), pero se crea/actualiza por endpoints distintos según
   sea simple, transferencia o dividida, porque las reglas de dominio difieren.
6. **El servidor arma el dominio.** El cliente no construye las dos caras de una
   transferencia ni el padre de un split; envía la intención y el servidor
   deriva `uuid`, `SPLIT_CATID`, importes espejo, etc.
7. **Errores como datos.** Cuerpo JSON con código, mensaje y errores por campo.

## 2. Convenciones

- Base: `/api/v1`
- `Content-Type: application/json; charset=utf-8`
- IDs: `Long` (los de la base local; no son globales, `uuid` se expone solo como
  lectura cuando aporta).
- Errores HTTP: `400` petición malformada, `401` no autenticado, `404` no existe,
  `409` conflicto de estado, `422` validación, `500` error interno.
- **Los campos nulos se omiten** del JSON (`parentId`, `start`, `end`,
  `periodAllocationMinor`, `criteria`…): un cliente debe tratar "ausente" y
  `null` igual, y no asumir que la clave existe.
- Cuerpo de error:

```json
{
  "error": "validation_failed",
  "message": "El importe de las partes no coincide con el total",
  "fields": { "parts": "la suma debe ser -10000" }
}
```

- Paginación: `limit` (por defecto 50, entre 1 y 500) y `offset` (cero o
  positivo). Fuera de rango: `400 invalid_limit` / `400 invalid_offset`, sin
  recortar en silencio. Respuesta:

```json
{ "items": [ ... ], "total": 1234, "limit": 50, "offset": 0 }
```

  Se reserva `cursor` para más adelante; el cliente no debe asumir offset estable
  si hay escrituras concurrentes.
- Filtros explícitos. **No** se aplican los filtros guardados por la app salvo
  `useSavedFilters=true`.

## 3. Autenticación

Sesión por cookie con la contraseña de `PrefKey.WEBUI_PASSWORD`. Basic ya no se
usa en la SPA.

- `POST /api/v1/session` con `{"password": "..."}` → `204` y
  `Set-Cookie: myexpenses_session=…; HttpOnly; SameSite=Strict; Path=/`, más
  `Secure` cuando el servidor usa HTTPS. Contraseña incorrecta: `401
  unauthorized`.
- `DELETE /api/v1/session` → borra el token y la cookie (`204`).
- La cookie vale 7 días con expiración deslizante; los tokens viven en memoria
  del servicio, así que reiniciar el servidor obliga a entrar de nuevo.
- `/app` es el shell público; `/api/v1/**` y las descargas exigen sesión cuando
  hay contraseña. Sin contraseña configurada el API queda abierto, como antes.
- `/` redirige a `/app/` y `/download` a `/app/?view=files`; el formulario HTML
  antiguo ya no se sirve.
- CSRF: `SameSite=Strict` y misma origen. La SPA usa `credentials: same-origin`
  y no guarda la contraseña ni la cookie en JavaScript.
- Nunca se registra la contraseña ni el token en logs.
- Intentos: 5 fallos por cliente en 60 s. El siguiente intento responde `429
  too_many_attempts` con `Retry-After` en segundos; un acierto reinicia la
  ventana. No se distingue entre contraseña incorrecta y bloqueo en los logs.

Transporte y cabeceras:

- gzip para respuestas de más de 1 KiB (`text/*`, JSON y JS), así que el bundle
  de ~388 kB viaja comprimido cuando el cliente lo pide.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `X-Frame-Options: DENY` y `Permissions-Policy` sin cámara, micrófono ni
  geolocalización.
- `Content-Security-Policy` propia: en `/api/**`, `default-src 'none'`; en el
  resto, todo desde el mismo origen (`script-src 'self' 'unsafe-inline'` porque
  el `index.html` arranca el tema con un script en línea; pasarlo al bundle es
  trabajo pendiente, ver `SPEC-endurecimiento.md`).

## 4. Recursos

Límite de importes: `amountMinor` se rechaza con `422 validation_failed`
(`amountMinor: Out of range`) cuando supera 10^12 unidades menores en valor
absoluto, en transacciones, transferencias, partes de dividida y presupuestos.

### 4.1 Meta

`GET /meta`

```json
{
  "appVersion": "3.x",
  "serverTime": "2026-11-17T10:00:00",
  "timeZone": "Europe/Madrid",
  "locale": "es-ES",
  "homeCurrency": "EUR",
  "currencies": [
    { "code": "EUR", "symbol": "€", "fractionDigits": 2 }
  ],
  "features": { "webUi": true, "attachments": true, "templates": true },
  "preferences": {
    "timeEnabled": false,
    "valueDateEnabled": false,
    "aggregateNeutral": false
  }
}
```

`fractionDigits` es necesario porque la app permite dígitos personalizados por
divisa; el cliente formatea con eso, no con un valor fijo.

### 4.2 Preferencias de la interfaz web

La SPA guarda en el teléfono las selecciones que antes vivían solo en
`localStorage`. Cada arranque del servidor puede exponer otra URL y
`localStorage` está atado al origen, así que sin esto el tema, el idioma, la
agrupación o la cuenta se perdían al cambiar de IP o puerto.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/ui-preferences` | Documento completo; cada campo es `null` hasta que se guarda |
| PUT | `/ui-preferences` | Actualización parcial: solo los campos presentes cambian |

```json
{
  "theme": "dark",
  "locale": "es",
  "accountId": 2,
  "grouping": "WEEK",
  "hideTotals": true,
  "hideTransactions": false,
  "reportTab": "summary",
  "reportFlowType": "expense",
  "reportPeriod": "quarter",
  "reportCustomFrom": "2026-01-01",
  "reportCustomTo": "2026-03-31",
  "reportCompare": "previous",
  "reportBalanceRange": "y1",
  "reportBalanceFrom": "2025-01-01",
  "reportBalanceTo": "2026-01-01",
  "reportAccountIds": [1, 2],
  "budgetMonth": "2026-11",
  "transactionType": "expense"
}
```

- `theme`: `light` \| `dark`; `locale`: `en` \| `es`; `grouping`: `NONE` \|
  `DAY` \| `WEEK` \| `MONTH` \| `YEAR`; `transactionType`: `all` \|
  `expense` \| `income`.
- Informes: `reportTab`: `summary` \| `flows` \| `accounts` \|
  `investments` \| `budgets` (`expenses`/`income` se siguen aceptando como
  valores antiguos y la SPA los abre en Flujos con su lado);
  `reportFlowType`: `expense` \| `income` \| `both` (el último lado visto
  en Flujos); `reportPeriod`: `week` \| `month` \| `quarter` \|
  `year` \| `lastYear` \| `custom`; `reportCompare`: `none` \| `previous`;
  `reportBalanceRange`: `m1` \| `m3` \| `m6` \| `y1` \| `y2` \| `y5` \|
  `all` \| `custom`; `reportAccountIds` es una lista de ids positivos.
- `accountId` es un entero positivo. No se comprueba que la cuenta exista: la
  SPA ya cae a la primera cuenta si el id desapareció.
- `reportMonth` y `budgetMonth` son `YYYY-MM`. `reportCustomFrom/To` y
  `reportBalanceFrom/To` son `YYYY-MM-DD`.
- Las claves antiguas `reportMonth`, `reportRange`, `reportBreakdown`,
  `reportType` y `reportAllAccounts` siguen siendo legibles para no romper una
  SPA anterior; la sección Informes ya no las usa ni las escribe.
- La respuesta del `PUT` es el documento ya fusionado. Un `PUT` vacío conserva
  todo. Valor de enum o mes inválido: `422 validation_failed` con `fields`; el
  resto de campos del cuerpo no se guarda.
- Los campos desconocidos se ignoran, para que un cliente más nuevo no rompa un
  servidor anterior.
- El último cambio gana por campo. `localStorage` sigue siendo la caché del
  primer pintado (tema, idioma) y el respaldo cuando el teléfono no responde.
- Se guarda el **booleano** de `hideTotals`/`hideTransactions`, nunca importes:
  los importes se ocultan en el render local.
- `GET /meta` no cambia: su objeto `preferences` (`timeEnabled`,
  `valueDateEnabled`, `aggregateNeutral`) son ajustes de la app Android, no de
  la web.

### 4.3 Cuentas

`GET /accounts` — incluye saldos, que ya calcula el provider:

```json
[
  {
    "id": 1,
    "label": "Cuenta corriente",
    "type": "2",
    "typeName": "BANK",
    "currency": "EUR",
    "openingBalanceMinor": 0,
    "currentBalanceMinor": 123456,
    "totalMinor": 123456,
    "incomeMinor": 500000,
    "expensesMinor": -376544,
    "excludeFromTotals": false,
    "sealed": false,
    "color": -16776961,
    "parentId": null,
    "portfolioRole": "NONE",
    "dynamicExchangeRates": false,
    "valuationMinor": null
  }
]
```

`GET /accounts/{id}` — mismo objeto; id desconocido, `404 account_not_found`.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/account-types` | Tipos de cuenta disponibles |
| POST | `/accounts` | Alta de cuenta |
| PUT | `/accounts/{id}` | Edición |
| DELETE | `/accounts/{id}` | Borrado con sus movimientos |

`POST /accounts` (`201` + `Location`):

```json
{
  "label": "Cuenta de pruebas",
  "type": "2",
  "currency": "EUR",
  "openingBalanceMinor": 0,
  "excludeFromTotals": false,
  "color": null
}
```

- `label`, `type` (id de `/account-types`) y `currency` son obligatorios; una
  divisa o un tipo desconocidos son `422 validation_failed` con `fields`.
- La cuenta nace sin movimientos y con el saldo de apertura indicado.
- `PUT` cambia etiqueta, saldo de apertura, `excludeFromTotals` y color. Tipo y
  divisa solo se pueden cambiar mientras la cuenta **no** tenga movimientos;
  si los tiene, `422 unsupported_account_change`.
- `parentId` no se admite todavía desde la web: enviarlo es
  `422 unsupported_account_hierarchy` (las subcuentas se siguen creando en la
  app), en vez de aceptarlo y descartarlo en silencio.
- `DELETE` borra la cuenta **y sus movimientos**, como la app (el provider
  actualiza las parejas de transferencia). Con una deuda sellada responde
  `409 account_sealed`. El cliente pide confirmación; el servidor no.

`GET /account-types`:

```json
[{ "id": 1, "name": "CASH", "isAsset": true, "supportsReconciliation": false }]
```

- `type` es el **id** del tipo de cuenta y es lo que se compara con
  `methods[].accountTypes` (también ids). `typeName` es el nombre que usa la app
  (`CASH`, `BANK`, `CCARD`, `ASSET`, `LIABILITY`); los nombres internos
  (`_CASH_`) viajan sin guiones bajos, y un tipo propio conserva su nombre.
- `openingBalanceMinor` es el saldo de apertura, separado del saldo actual.

Cuenta virtual para el dashboard: `GET /accounts?includeAggregate=true` añade un
elemento con `id: "all"` (en la app son IDs negativos) y saldos convertidos a la
divisa base. Alternativa más simple para v1: el cliente suma solo cuentas de la
misma divisa y el dashboard avisa si hay divisas mixtas.

Cada cuenta añade ahora `portfolioRole` (`NONE`, o `CONTAINER` / `CASH` /
`ASSET`), `dynamicExchangeRates` y, en los contenedores, `valuationMinor`
(valoración: saldo propio + hijos convertidos al último precio guardado, como
`BalanceType.VALUATION`). Las subcuentas de cartera (efectivo y activos) se
listan en `/accounts` pero el cliente las **oculta** del selector y del
agregado, como hace la app.

### 4.4 Carteras

Espejo de `PortfolioSetupDialog` / `createPortfolio` de la app. Una cartera es
una cuenta con `portfolioRole = CONTAINER`; sus hijos (efectivo y activos) los
crea la app al registrar operaciones, no el editor web.

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/portfolios` | Alta de cartera (`201` + `Location` sobre `/accounts/{id}`) |
| PUT | `/portfolios/{id}` | Edición |
| GET | `/portfolios/{id}/assets` | Efectivo, activos y valoración |
| GET | `/portfolios/{id}/trades?limit&offset` | Operaciones, paginadas (50 por página) |
| GET | `/portfolios/{id}/trades/{transactionId}` | Detalle de una operación |

`POST /portfolios`:

```json
{
  "label": "Cartera conjunto",
  "type": "6",
  "currency": "USD",
  "color": null,
  "dynamicExchangeRates": false,
  "exchangeRate": 1.08
}
```

- `label`, `type` y `currency` obligatorios (422); divisa o tipo desconocidos,
  `422 validation_failed`. La divisa debe ser **fiat** como en el diálogo de la
  app: un activo (Security, Crypto, Commodity) es `422 validation_failed`.
- `exchangeRate` es el tipo de cambio **real** (unidades mayores a mayores,
  como en el diálogo de la app); se almacena en bruto con
  `storeExchangeRate`. Obligatorio (> 0) si `dynamicExchangeRates` es false y
  la divisa no es la base; si falta, `422 missing_exchangeRate`.
- Sin saldo de apertura ni «excluir de totales»: el efectivo entra con un
  Depósito.
- Sin licencia Profesional solo se permite **una** cartera; la segunda es
  `409 portfolio_limit_reached` (la comprobación vive en el servidor, como
  `ContribFeature.PORTFOLIO`).
- `PUT` cambia etiqueta, color, divisa, tipo y modo de cambio. Cambiar la
  divisa de una cartera con movimientos es `422 unsupported_account_change`.
  El modo dinámico guarda el cambio solo cuando es fijo y la divisa es extranjera.

`GET /portfolios/{id}/assets` (`404 portfolio_not_found` si el id no es un
contenedor):

```json
{
  "portfolioId": 7,
  "label": "Investments",
  "currency": "EUR",
  "fractionDigits": 2,
  "cashAccountId": 9,
  "cashMinor": 25000,
  "valuationMinor": 110000,
  "assets": [
    {
      "id": 10,
      "label": "Apple Inc.",
      "symbol": "AAPL",
      "fractionDigits": 4,
      "quantityMinor": 30000,
      "priceMinor": 0.05,
      "valuationMinor": 1500
    }
  ]
}
```

- `priceMinor` es el último precio **en bruto** (unidades menores de la divisa
  de la cartera por unidad menor del activo; el valor de la tabla de
  precios). El cliente lo muestra en unidades mayores dividiendo entre
  `10^(fdCartera − fdActivo)`.
- `valuationMinor` (por activo y total) usa el precio guardado y, sin precio,
  un cambio de 1.0, igual que `FullAccount.enrich`.

`GET /portfolios/{id}/trades` — mapeo directo de `Repository.loadTrades`:

```json
{
  "items": [
    {
      "id": 701,
      "type": "BUY",
      "accountId": 7,
      "currency": "EUR",
      "date": "2026-11-12",
      "time": null,
      "comment": "",
      "assetSymbol": "AAPL",
      "fractionDigits": 4,
      "quantityMinor": 30000,
      "price": "5.0",
      "principalMinor": 1500,
      "feeMinor": 500,
      "peerAccountId": 9,
      "peerAccountLabel": "Cash"
    }
  ],
  "total": 5,
  "limit": 50,
  "offset": 0
}
```

- `type`: `BUY` | `SELL` | `DEPOSIT` | `WITHDRAW` | `TRANSFER_IN` |
  `TRANSFER_OUT` (el traspaso entra y sale según la cartera).
- `price` es el precio real como string decimal (`null` con cantidad 0);
  Depósitos y Retiradas devuelven `"1"` y usan la divisa de la cartera como
  `assetSymbol`.
- `feeMinor` suma las partes de coste adicionales; `null` si no hay.
- `peerAccountId`/`peerAccountLabel` identifican la contraparte: la
  subcuenta de efectivo (financiación de cartera), una cuenta externa o la
  otra cartera en un traspaso.

`POST /portfolios/{id}/trades` (`201` + `Location`) y
`PUT /portfolios/{id}/trades/{transactionId}` reemplazan una operación con el
mismo dominio que la app (`TradeIntent` → `RepositoryTrades`). El borrado usa
`DELETE /transactions/{transactionId}`.

```json
{
  "type": "BUY",
  "assetSymbol": "AAPL",
  "quantity": "3",
  "price": "5.0",
  "feeMinor": 500,
  "feeCategoryId": null,
  "fundingSource": "PORTFOLIO",
  "peerAccountId": null,
  "comment": "",
  "date": "2026-11-12",
  "time": null
}
```

- `type`: `BUY`, `SELL`, `DEPOSIT`, `WITHDRAW`, `TRANSFER_IN` o
  `TRANSFER_OUT`. `quantity` y `price` son strings decimales en unidades
  mayores; el principal se deriva (`cantidad × precio`) salvo que se envíe
  `principalMinor`.
- Depósitos y Retiradas usan la divisa de la cartera como activo, precio 1, y
  exigen `fundingSource` `ACCOUNT` o `EXTERNAL` (`PORTFOLIO` es
  `422 validation_failed`, como el `require` de `TradeIntent`).
- Compra/Venta: `fundingSource` `PORTFOLIO` (por defecto), `ACCOUNT` (exige
  `peerAccountId` de una cuenta normal **en la divisa de la cartera**) o
  `EXTERNAL`. Traspaso: `peerAccountId` debe ser otra cartera y distinta
  (`422`); entre carteras se permite cualquier divisa, como en la app.
- Cantidad y precio > 0, comisión ≥ 0 (`422 validation_failed` con `fields`).
  El guardado actualiza además el histórico de precios con fuente `USER`.
- `assetSymbol` debe ser una divisa **no fiat** registrada en la app (las de
  Ajustes > Datos); un código desconocido o una divisa fiat es
  `422 unknown_asset` con `fields.assetSymbol`. Depósitos y Retiradas no lo
  necesitan (usan la divisa de la cartera).
- `PUT` reemplaza la operación conservando sus piernas; id desconocido o de
  otra cartera, `404 trade_not_found`. No cambia de familia (`422
  unsupported_trade_change`): una Compra/Venta sigue siéndolo, un
  Depósito/Retirada y un Traspaso también, como en el editor de la app.

### 4.5 Transacciones

Modelo de lectura (`kind` explícito):

```json
{
  "id": 10,
  "kind": "SIMPLE",
  "accountId": 1,
  "amountMinor": -1234,
  "currency": "EUR",
  "date": "2026-11-17",
  "time": null,
  "valueDate": "2026-11-17",
  "payee": { "id": 5, "name": "Mercadona" },
  "category": { "id": 12, "label": "Supermercado", "path": ["Alimentación", "Supermercado"] },
  "tags": [ { "id": 3, "label": "semanal" } ],
  "comment": "compra",
  "method": { "id": 2, "label": "Tarjeta" },
  "referenceNumber": null,
  "crStatus": "UNRECONCILED",
  "transferPeerId": null,
  "transferAccountId": null,
  "splitParts": null,
  "attachments": []
}
```

- `kind`: `SIMPLE` | `TRANSFER` | `SPLIT`
- En `TRANSFER`, `transferPeerId` apunta a la otra cara (misma `uuid`).
- En `SPLIT`, `splitParts` trae las partes; el padre lleva `categoryId = 0`
  (marca interna `SPLIT_CATID`), que el API traduce a `kind: "SPLIT"` y no
  expone como categoría.
- Las etiquetas se cargan siempre (`withTags = true`). El modelo actual ya las
  devuelve.

Endpoints:

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/transactions?accountId&from&to&type&limit&offset&…criterios` | Lista paginada; ver criterios abajo |
| GET | `/transactions/{id}` | Detalle con partes, peer y etiquetas |
| POST | `/transactions` | Crear simple |
| PUT | `/transactions/{id}` | Actualizar simple |
| DELETE | `/transactions/{id}` | Borrar cualquier tipo (el provider ya borra hijos y peer) |
| POST | `/transfers` | Crear transferencia |
| PUT | `/transfers/{id}` | Actualizar transferencia (id de cualquiera de las dos caras) |
| POST | `/split-transactions` | Crear dividida |
| PUT | `/split-transactions/{id}` | Reemplazar partes y datos del padre |

#### Criterios de la lista

Todos opcionales, combinados con **AND**; dentro de una dimensión, OR.

| Parámetro | Semántica |
|---|---|
| `accountId` | obligatorio |
| `from`, `to` | rango de fechas inclusivo; sin ellos, todo el historial |
| `type` | `income`, `expense` o `both` |
| `categoryId` | repetible (`?categoryId=1&categoryId=2`); **significa la rama**: el id y todos sus descendientes, como el `CategoryCriterion` de la app. Varios ids devuelven la unión, sin duplicados. Una dividida entra si alguna parte cae en la rama. Elegir una hija no trae la madre |
| `payeeId`, `tagId`, `methodId` | repetibles; `tagId` coincide con cualquiera de las etiquetas |
| `q` | texto en comentario, nombre del beneficiario y referencia; no distingue mayúsculas **ni acentos** (las dos caras se pliegan); máximo 200 caracteres |
| `uncategorized` | `true` limita a movimientos sin categoría; no se puede combinar con `categoryId` (`400 invalid_filter`) |
| `amountMin`, `amountMax` | importe absoluto en unidades menores, ambos inclusive |
| `status` | repetible; `UNRECONCILED`, `CLEARED`, `RECONCILED`, `VOID` |
| `transfer` | `true` solo transferencias, `false` excluye las transferencias; ausente = todas |
| `limit`, `offset` | paginación; `limit` 1–500 (por defecto 50) |

Errores: `400 invalid_categoryId` (lista con un valor ≤ 0), `400 invalid_status`,
`400 invalid_range` (`amountMin > amountMax`), `400 invalid_transfer`.

#### POST /transactions

```json
{
  "accountId": 1,
  "amountMinor": -1234,
  "date": "2026-11-17",
  "time": null,
  "valueDate": "2026-11-17",
  "payeeId": 5,
  "categoryId": 12,
  "tagIds": [3],
  "comment": "compra",
  "methodId": 2,
  "referenceNumber": null
}
```

Servidor: valida cuenta/categoría/beneficiario/método, construye `Transaction`
con `uuid = generateUuid()`, `crStatus = UNRECONCILED`, y delega en
`Repository.createTransaction`. Responde `201` + `Location`.

El cuerpo se deserializa en `TransactionWriteDto`: los campos opcionales son
nullables y el servidor aplica los valores por defecto. Si `time` se omite, la
fecha se guarda a mediodía; si `valueDate` se omite, se usa `date`.

#### PUT /transactions/{id}

Mismos campos. Reglas:

- `crStatus` **no** se envía: se conserva el actual (corrige el bug actual que lo
  resetea a `UNRECONCILED`).
- Si la transacción no es `SIMPLE`, responde `409 unsupported_kind` y sugiere el
  endpoint correcto.
- Etiquetas: se reemplaza la lista si viene `tagIds`, incluida una lista vacía;
  si se omite, se conservan.
- Si `time` se omite, se conserva la hora local existente; si `valueDate` se
  omite, se conserva el valor existente. Así una edición parcial no mueve la
  transacción a mediodía ni pierde la fecha valor.
- `uuid` no se modifica.

#### Estado de implementación

Implementado en `/api/v1`: lectura, alta/edición/borrado de transacciones
**simples**, **transferencias** y **divididas**. La SPA usa los tres editores.
Presupuestos, informes y ficheros son el siguiente contrato; las reglas de
dominio de transferencias y divididas se validan también en el dispositivo.

#### POST /transfers

```json
{
  "fromAccountId": 1,
  "toAccountId": 2,
  "amountMinor": 5000,
  "date": "2026-11-17",
  "time": null,
  "valueDate": "2026-11-17",
  "payeeId": null,
  "comment": "traspaso",
  "methodId": null,
  "referenceNumber": null,
  "tagIds": []
}
```

Servidor: `amountMinor` es **magnitud positiva**; genera las dos caras (origen
`-5000`, destino `+5000`), mismo `uuid`, categoría de transferencia por defecto,
`transferAccountId`/`transferPeerId` cruzados, y llama a
`Repository.createTransaction(RepositoryTransaction(...))`. Rechaza la misma
cuenta con `422`. `tagIds` es opcional: se aplica a ambas caras.

#### PUT /transfers/{id}

Cuerpo igual. El servidor carga la pareja (`loadTransaction` con peer), aplica
los cambios a ambas caras y actualiza la pareja. Se permite cambiar las cuentas
de origen/destino; validar el caso en dispositivo. Si `tagIds` se omite, cada
cara conserva sus etiquetas.

#### POST /split-transactions

```json
{
  "accountId": 1,
  "amountMinor": -10000,
  "date": "2026-11-17",
  "time": null,
  "valueDate": "2026-11-17",
  "comment": "compra grande",
  "tagIds": [2],
  "parts": [
    { "amountMinor": -6000, "categoryId": 3, "tagIds": [1], "comment": "comida" },
    { "amountMinor": -4000, "categoryId": 4, "payeeId": 7 }
  ]
}
```

Reglas (ya existen en `createSplitTransaction`):

- al menos una parte; cada `parts[].amountMinor` es distinto de cero y **con signo**
- `sum(parts.amountMinor) == amountMinor`
- todas las partes comparten cuenta y fecha; `categoryId = SPLIT_CATID` en el padre
- **cada parte lleva su propio `uuid`** (padre y partes se enlazan por `parent_id`;
  compartir el `uuid` del padre choca con el índice único sobre
  `(account_id, uuid, status)`); etiquetas por padre y por parte
- partes con transferencia: v2 (`parts[].transferAccountId`)

Update: `PUT /split-transactions/{id}` envía el mismo cuerpo. Una parte con `id`
actualiza la existente; las existentes que no se envían se borran; una parte sin
`id` se inserta. La cuenta del padre no se puede cambiar en este corte (`422`).
`updateSplitTransaction` gestiona altas, bajas y cambios de forma atómica.

Los filtros `categoryId`, `payeeId`, `tagId` y `methodId` son opcionales y se combinan con AND. `categoryId` significa la categoría **y toda su rama** (`parent_id` a cualquier profundidad, sin ascendientes); una dividida entra si alguna parte cae en la rama y el `total` ya cuenta el subárbol. `tagId` coincide con cualquiera de las etiquetas. Solo se listan transacciones completas (padre), no partes sueltas.

### 4.6 Categorías, beneficiarios, etiquetas, métodos

| Recurso | Endpoints | Notas |
|---|---|---|
| Categorías | `GET /categories?tree=true` · `POST/PUT/DELETE /categories[/{id}]` | `tree` devuelve `id,parentId,label,level,color,type`; `move`/`merge` en v2 |
| Beneficiarios | `GET /payees` · `POST /payees` | modelo `Party`: `name,shortName,iban,bic,parentId`; `PUT`/`DELETE` pendientes |
| Etiquetas | `GET /tags` · `POST/PUT/DELETE /tags[/{id}]` | requiere envoltorio nuevo en `db2` (hoy la creación vive en la UI) |
| Métodos | `GET /methods` · `POST/PUT/DELETE /methods[/{id}]` | incluye `type` y `accountTypes` para filtrar en el formulario |

"Contraparte" en la app son dos cosas distintas: **payee** (pagador/beneficiario)
y **transfer peer** (la otra cara de una transferencia). El API las expone por
separado; el editor de transferencias no usa `payee` para elegir la cuenta.

### 4.7 Datos de la app

CRUD de los maestros de Ajustes > Datos. Las reglas viven en el repositorio de
la app; el API las expone tal cual.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/payees` | Lista de beneficiarios |
| POST | `/payees` | Alta buscar-o-crear por nombre (`name`) |
| POST/PUT | `/categories[/{id}]` | Alta y edición (`parentId`, `label`, `color`, `type`) |
| DELETE | `/categories/{id}?remapTo=` | Borrado con remapeo de movimientos |
| POST/PUT | `/methods[/{id}]` | Alta y edición (`label`, `type`, `isNumbered`, `accountTypes`) |
| DELETE | `/methods/{id}` | Borrado |
| POST/PUT | `/tags[/{id}]` | Alta y edición (`label`) |
| DELETE | `/tags/{id}` | Borrado |
| GET/POST | `/currencies` | Lista y alta (`code`, `label`, `symbol`, `fractionDigits`, `commodityType`) |
| PUT/DELETE | `/currencies/{code}` | Edición y borrado |
| GET | `/prices?commodity=` | Historial manual del activo a la divisa base |
| POST | `/prices` | Alta/actualización manual (`commodity`, `date`, `value`) |
| PUT/DELETE | `/prices/{commodity}/{date}` | Edición y borrado del precio manual |

- **Beneficiarios**: `POST /payees` recibe `{ "name": "..." }`, lo recorta y
  busca un beneficiario con ese nombre exacto (como `requireParty` de la app);
  si existe responde `200` con el mismo `PayeeDto` y si no lo crea y responde
  `201` con `Location: /api/v1/payees/{id}`. Un nombre vacío o solo espacios
  es `422 validation_failed` con `fields.name`. El editor web lo usa al
  guardar una transacción, transferencia o split cuando el usuario escribe un
  beneficiario nuevo; `PUT`/`DELETE /payees` siguen sin implementar.
- **Categorías**: `label` obligatorio; `type` es la máscara de la app
  (1 gasto, 2 ingreso, 3 neutro); un hijo toma el tipo de su padre y en la
  edición el servidor ignora el tipo de un hijo, como `saveCategory`; `PUT`
  no cambia de padre (`422 unsupported_move`). Una rama está en uso si la
  referencian transacciones (partes de split incluidas), plantillas o
  asignaciones de presupuesto; sin `remapTo` responde `409 category_in_use`.
  El borrado con `remapTo` reutiliza el merge de la app: mueve las filas de
  transacciones, plantillas, registro de cambios y asignaciones de presupuesto,
  borra la rama y actualiza los filtros de cuenta/presupuesto guardados.
  `remapTo` debe existir, no estar dentro de la rama y tener el mismo tipo
  (`422 invalid_remapTo`).
- **Métodos**: `type` -1 (gasto), 0 (neutro) o 1 (ingreso); `accountTypes`
  son ids de `/account-types`.
- **Divisas**: `commodityType` es `FIAT`, `SECURITY`, `CRYPTO` o `COMMODITY`;
  `fractionDigits` entre 0 y 8; `priceMinor` es el último precio en bruto
  (unidades menores de la base por unidad menor del activo). Un código
  existente es `409 currency_already_defined`; una divisa usada por una cuenta
  o transacción no se borra (`409 currency_still_used`).
- **Precios**: `value` es el precio real (mayor a mayor) de una unidad del
  activo en la divisa base, > 0. El precio manual es único por
  (activo, fecha): `POST` reemplaza, `PUT` exige que exista y `DELETE` de uno
  inexistente es `404 price_not_found`. La fuente de un precio manual es
  `USER`.

### 4.8 Presupuestos

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/budgets` | Lista con configuración |
| GET | `/budgets/{id}/history?months=12` | Serie de asignado/gastado por periodo |
| GET | `/budgets/{id}/breakdown?year&second` | Reparto del gasto por categoría del presupuesto |
| GET | `/budgets/{id}?year&second` | Progreso del periodo (gastado, asignado, restante) |
| POST/PUT/DELETE | `/budgets[/{id}]` | CRUD |

`BudgetDto`:

```json
{
  "id": 1,
  "accountId": 1,
  "title": "Groceries",
  "description": null,
  "currency": "EUR",
  "fractionDigits": 2,
  "grouping": "MONTH",
  "color": 0,
  "start": null,
  "end": null,
  "accountName": "Everyday",
  "isDefault": false,
  "uuid": "…",
  "criteria": {
    "categoryIds": [2, 5],
    "payeeIds": [],
    "methodIds": [],
    "tagIds": [],
    "statuses": ["CLEARED"]
  },
  "criteriaUnsupported": false
}
```

- `criteria` es el filtro guardado del presupuesto: **AND entre dimensiones, OR
  dentro de cada lista**. Lista vacía = sin restricción en esa dimensión; todo
  vacío = la cuenta completa. `statuses` usa `CrStatus` (`UNRECONCILED`,
  `CLEARED`, `RECONCILED`, `VOID`).
- `criteriaUnsupported: true` significa que la app guardó un criterio que la web
  no puede expresar (compuesto, o una dimensión que no ofrece). El cliente no
  debe guardar por encima: se edita en la app Android.
- El filtro **no está en la base de datos**: vive en las preferencias de la app
  (`budgetFilter_<id>`) como JSON del criterio. La API lee y escribe esa misma
  clave, así que un cambio aquí se ve en el móvil sin tocar la app.
- `POST /budgets` y `PUT /budgets/{id}` aceptan `criteria` con la misma forma.
  Omitirlo conserva el guardado; enviarlo con todas las listas vacías lo borra.
  Ids inexistentes o estados desconocidos: `422 validation_failed` con `fields`.
- `POST /budgets/{id}/duplicate` copia el filtro a la copia y
  `DELETE /budgets/{id}` borra la preferencia.

`BudgetProgressDto` (periodo actual si se omite `year`/`second`):

```json
{
  "budgetId": 1,
  "accountId": 1,
  "title": "Groceries",
  "currency": "EUR",
  "fractionDigits": 2,
  "grouping": "MONTH",
  "periodYear": 2026,
  "periodSecond": 10,
  "periodStart": "2026-11-01",
  "periodEnd": "2026-11-30",
  "periodDescription": "November 2026",
  "allocatedMinor": 40000,
  "spentMinor": 31200,
  "remainingMinor": 8800,
  "totalDays": 30,
  "currentDay": 17
}
```

- `spentMinor` es positivo (gasto del periodo); `remainingMinor = allocated - spent`
  y puede ser negativo (sobregiro). En las transacciones divididas, una que entra
  entera en el filtro del presupuesto cuenta una vez con su **total** (neto, como
  en el resto de la app con "dividida como total"); si solo algunas partes
  entran, cuentan las partes que sí.
- El servidor reutiliza `loadBudgetProgress` y `sumLoaderForBudget`; el cliente no
  suma transacciones.
- `year` y `second` van juntos; si falta uno, `400 invalid_period`. `second` es el
  **índice del periodo dentro de la agrupación**, con la misma base que la app:
  `MONTH` **0–11** (enero = 0, noviembre = 10), `WEEK` 1–53, `DAY` 1–366,
  `YEAR` 0–11 (mes). Un presupuesto `NONE` tiene fechas fijas y no admite
  `year`/`second`. Fuera de rango o negativo: `400 invalid_period`, nunca `500`.
  El cliente convierte el mes que muestra (`YYYY-MM`, 1–12) a este índice al
  llamar; el servidor no lo desplaza.
- `GET /budgets/{id}` devuelve el progreso, no la configuración; la configuración
  viene en la lista. Un id desconocido es `404 budget_not_found`.
- Los presupuestos de cuentas y divisas distintas se devuelven en la misma lista;
  el cliente solo agrega importes cuando comparten divisa y periodo.
- `grouping` usa los nombres de la app: `DAY`, `WEEK`, `MONTH`, `YEAR`, `NONE`.
- `allocationMinor` es la asignación por defecto (la fila sin año ni periodo), o
  `null` si el presupuesto solo tiene asignaciones por periodo. El editor la usa
  como importe inicial.

#### POST /budgets

```json
{
  "accountId": 1,
  "title": "Groceries",
  "description": null,
  "grouping": "MONTH",
  "start": null,
  "end": null,
  "isDefault": false,
  "amountMinor": 40000
}
```

- `201` + `Location: /api/v1/budgets/{id}`; responde `BudgetDto`.
- `accountId`, `title`, `grouping` y `amountMinor` son obligatorios;
  `amountMinor` no puede ser negativo.
- `description` es opcional: si falta o viene vacía se guarda como `""` (la
  columna no admite `NULL`). En `PUT`, omitirla conserva la existente y enviarla
  vacía la borra.
- `grouping` inválido: `422 invalid_grouping`.
- `NONE` exige `start` y `end` (`YYYY-MM-DD`, `end >= start`); los demás tipos no
  admiten fechas (`422 validation_failed`).
- La divisa y `fractionDigits` se derivan de la cuenta.
- La asignación inicial se guarda como asignación por defecto (categoría 0, sin
  periodo), igual que en la app.

#### PUT /budgets/{id}

Mismo cuerpo. Actualiza título, descripción, fechas de `NONE` e `isDefault`. Si
`amountMinor` viene, actualiza la asignación por defecto; no toca las
asignaciones por periodo ni el rollover. La cuenta y el `grouping` no se pueden
cambiar (`422 unsupported_move` / `422 unsupported_grouping_change`); omite
`start`/`end` en `NONE` para conservar las fechas actuales.

#### GET /budgets/{id}/allocations?year&second

Lista por categoría con `allocatedMinor` y `spentMinor` del periodo. Sin
`year`/`second` usa el periodo actual; `year` y `second` van juntos.

#### PUT /budgets/{id}/allocations

```json
{
  "year": 2026,
  "second": 10,
  "allocations": [
    { "categoryId": 2, "amountMinor": 35000 },
    { "categoryId": 0, "amountMinor": 45000, "oneTime": true }
  ],
  "rollover": [{ "categoryId": 2, "amountMinor": 5000 }]
}
```

Actualiza la asignación de cada categoría para ese periodo. No admite
presupuestos `NONE` (`422 unsupported_grouping`).

- `categoryId: 0` es el **total del periodo**. `oneTime: true` evita que ese
  importe se convierta en el valor recurrente de meses posteriores.
- `amountMinor: null` borra el override de esa categoría/periodo y vuelve al
  valor por defecto.
- `rollover` es opcional y solo para `MONTH`/`YEAR`: escribe `rollOverNext` en el
  periodo actual y `rollOverPrevious` en el siguiente; un importe `0` lo borra.
- `BudgetProgressDto.periodAllocationMinor` es el importe específico del periodo
  o `null` si se está usando el valor por defecto.

#### GET /budgets/{id}/breakdown?year&second | ?from&to

Reparto del gasto del presupuesto entre **sus** categorías, para la vista de
detalle. No sustituye a `/allocations`: esta última devuelve el árbol completo de
la cuenta para el editor.

```json
{
  "budgetId": 18,
  "accountId": 1,
  "title": "2 - Supermercado",
  "currency": "EUR",
  "fractionDigits": 2,
  "grouping": "MONTH",
  "periodYear": 2026,
  "periodSecond": 10,
  "periodDescription": "noviembre de 2026",
  "periodStart": "2026-11-01",
  "periodEnd": "2026-11-30",
  "totalAllocatedMinor": 36000,
  "totalSpentMinor": 15123,
  "operationCount": 12,
  "categories": [
    {
      "categoryId": 33,
      "label": "Supermercado",
      "level": 2,
      "parentId": 25,
      "allocatedMinor": 0,
      "spentMinor": 13224,
      "rolloverPreviousMinor": 0,
      "rolloverNextMinor": 0
    }
  ]
}
```

- Solo aparecen las categorías del filtro guardado del presupuesto **y sus
  descendientes** con gasto. Un padre que no está en el filtro no se devuelve
  aunque una hija sí lo esté.
- En una fila con descendientes, `spentMinor` es su gasto propio **más** el de
  las hijas. `totalSpentMinor` es el **total del progreso** del presupuesto (el
  mismo número que devuelven `/budgets` y `/budgets/{id}`), no la suma de hojas.
- El gasto por categoría usa las **partes** de las transacciones divididas (la
  categoría vive en la parte), nunca el importe del padre: una parte fuera del
  filtro no entra. El progreso, en cambio, cuenta una transacción dividida
  **una vez con su total** cuando todas sus partes entran en el filtro, así que
  una parte de abono no infla el presupuesto por encima del total de la
  transacción; las filas por categoría siguen atribuyendo por partes.
- Una fila con `categoryId: 0` y `label: null` es el gasto del presupuesto que
  ninguna categoría recoge: transacciones sin categoría y, en cualquiera de los
  dos signos, la diferencia entre el total del progreso y las partes atribuidas
  (p. ej. el ajuste de un split completo); el cliente la rotula. Con esa fila se
  cumple `sum(filas) = totalSpentMinor`.
- `year`/`second` siguen la misma regla que el progreso; `NONE` los omite. Un id
  desconocido es `404 budget_not_found`.
- `operationCount` cuenta las **operaciones enteras** que cumplen el filtro
  guardado en el periodo o rango, con la misma consulta que la lista de
  transacciones (una dividida cuenta una vez); es el número que rotula el
  enlace "Ver las N transacciones del filtro" del panel. Si el presupuesto
  tiene un filtro que la web no puede expresar vale `0` y el panel oculta el
  enlace.
- **Vista de rango (`from` + `to`, ISO `YYYY-MM-DD`)**: `from` y `to` van
  juntos y `from <= to` (si no, `400 invalid_range`; fecha mal formada,
  `400 invalid_from`/`invalid_to`). Sustituyen a `year`/`second`: el rango no es
  un periodo del presupuesto, así que `periodYear`/`periodSecond` son `null`,
  `periodStart`/`periodEnd` son `from`/`to`, `periodDescription` es la etiqueta
  del rango, `totalAllocatedMinor` y `allocatedMinor`/rollover van a `0`.
  `totalSpentMinor` es el gasto del **filtro guardado** en el rango con la misma
  estrategia de splits que el progreso (`TOTAL_IF_ALL_PARTS_MATCH`, para que un
  split cubierto entero cuente su total y un abono no infle nada) y las filas
  se atribuyen por partes con el mismo bucket de reconciliación, de modo que
  `sum(filas) = totalSpentMinor` también en rango. Un id desconocido sigue
  siendo `404 budget_not_found`.

#### GET /budgets/{id}/history?months=12

Serie de hasta 24 periodos mensuales (`months`, por defecto 12; un valor menor que
1 se trata como 1), **del más antiguo al actual**, que va al final:
`periodYear`, `periodSecond` (0–11, noviembre = 10), `periodDescription`,
`allocatedMinor`, `spentMinor`, `remainingMinor`. Para presupuestos no mensuales
devuelve solo el periodo actual. Un id desconocido es `404 budget_not_found`.

#### POST /budgets/{id}/duplicate

Crea una copia con el título `… (copy)`, la misma configuración y la asignación
por defecto; responde `201` + `Location` con el nuevo `BudgetDto`.

#### DELETE /budgets/{id}

`204` si existía, `404 budget_not_found` si no.

Asignaciones por categoría, total y rollover del periodo y duplicación están en
las rutas de arriba; lo que sigue solo en la app Android es la preferencia
"agregar neutrales" por presupuesto y los criterios compuestos (`Or`/`Not`),
que la web detecta pero no reescribe.

### 4.9 Informes y agrupaciones

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/reports/grouped?accountId&grouping=DAY\|WEEK\|MONTH\|YEAR\|NONE&from&to&type=both\|income\|expense&categoryId&payeeId&tagId&methodId&q&amountMin&amountMax&status&transfer&uncategorized` | Serie temporal: ingresos, gastos, transferencias, total por grupo |
| GET | `/reports/summary?accountId&from&to&categoryId&payeeId&tagId&methodId&status` | Totales del rango, incluidas devoluciones; criterios opcionales como en `/transactions` |
| GET | `/reports/breakdown?accountId&from&to&by=category\|payee\|tag\|method&type=expense\|income\|both&categoryId&compare=previous` | Reparto con importe, número y porcentaje; `categoryId` acota la rama; `compare=previous` añade el periodo anterior por fila |
| GET | `/reports/transactions?accountId&by&id&type&from&to&limit&offset` | Drill-down de un grupo; `accountId=all` también. Sin `by`/`id`: movimientos de una cuenta en el rango |
| GET | `/reports/balance-series?accountIds&from&to&granularity=auto\|day\|week\|month` | Saldo histórico por cuenta y totales por divisa (con activos/deudas por punto) |
| GET | `/reports/budget-variance?accountId&from&to` | Asignado vs gastado por categoría en los periodos completos del rango |
| GET | `/reports/annual?accountId&to` | Últimos 12 meses con totales y medias del servidor |
| GET | `/reports/investments` | Valor, coste, resultado y fecha de la última valoración manual |

`grouping` usa el mismo enum que la app, así los números coinciden con el móvil.
La serie sale de `IAccount.groupingQuery`; el resumen y el reparto usan
`TRANSACTIONS_EXTENDED` con agregación en `ApiQueries.kt`.

Cada grupo de `/reports/grouped` lleva `year` y `second` con la misma base 0 que
los presupuestos: `MONTH` 0–11, así que **noviembre es `10`**. El cliente compara
sus cursors `YYYY-MM` con ese índice, no con el mes 1–12.

Cada grupo lleva además `firstDate` (ISO): la fecha de su primera transacción.
Los grupos vienen ordenados y son disjuntos, así que el cliente asigna cada fila
al último grupo cuyo `firstDate` no sea posterior a ella; no necesita recalcular
inicios de mes ni de semana.

`type`, `categoryId`, `payeeId`, `tagId`, `methodId`, `q`, `amountMin`,
`amountMax`, `status`, `transfer` y `uncategorized` son los **mismos criterios**
que `/transactions` (misma expansión de la rama de categorías y misma semántica
de OR dentro de una dimensión y AND entre dimensiones). Los importes del grupo
se calculan **después** del filtro, así que la cabecera de un periodo siempre
coincide con las filas que tiene debajo; un periodo sin movimientos que cumplan
los criterios no aparece.

`ReportSummaryDto`:

```json
{
  "accountId": 1,
  "from": "2026-11-01",
  "to": "2026-11-30",
  "currency": "EUR",
  "fractionDigits": 2,
  "incomeMinor": 295000,
  "expensesMinor": -113867,
  "netMinor": 181133,
  "count": 59,
  "expenseCount": 52,
  "incomeCount": 7,
  "returnsMinor": 5000
}
```

`returnsMinor` son los importes **positivos** asignados a categorías de gasto (una
devolución). El KPI de gasto del cliente es `|expensesMinor| − returnsMinor` y el
de ingresos `incomeMinor − returnsMinor`; `netMinor` no cambia. `incomeMinor` y
`expensesMinor` agregan las **partes** de una dividida por su propia categoría y
signo (nunca el padre, que es el total técnico); `count` sigue contando
operaciones completas, así que una dividida es una operación y no una por parte.
`expenseCount` e `incomeCount` cuentan las operaciones completas que cumplen el
lado de gasto/ingreso y los criterios del resumen, para que el KPI `Operaciones`
de Flujos siga el filtro activo (una dividida con partes en ambos lados puede
contar en los dos lados, pero una sola vez en cada uno). Una devolución nunca se
presenta como ingreso ordinario.

`summary` acepta además los criterios de la lista (`categoryId` con rama,
`payeeId`, `tagId`, `methodId`, `status` repetibles; OR dentro de cada
dimensión y AND entre dimensiones, con la misma validación). Los totales
se calculan **después** de filtrar, así que un KPI filtrado coincide con
su desglose. La semántica por fila es la de cada agregación: las partes
aportan su categoría en los flujos y una dividida cuenta como operación
cuando cualquier parte cae en la rama. `VOID` sigue excluido siempre, así
que `status=VOID` a solas devuelve ceros.

`BreakdownDto`:

```json
{
  "accountId": 1,
  "from": "2026-11-01",
  "to": "2026-11-30",
  "by": "category",
  "type": "expense",
  "currency": "EUR",
  "fractionDigits": 2,
  "totalMinor": 113867,
  "items": [
    { "id": 2, "label": "Food > Groceries", "amountMinor": 32407, "count": 15, "share": 28.46 }
  ]
}
```

- Importes del reparto en **magnitud positiva**; `share` es porcentaje 0–100
  calculado en el servidor sobre el total de las filas devueltas.
- `from`/`to` son inclusivos; si se omiten, últimos 12 meses hasta hoy.
- Se excluyen transferencias, movimientos `VOID` y cuentas sin divisa.
- `type=expense` incluye los importes negativos **y** los positivos asignados a
  categorías de gasto (devoluciones), de modo que una devolución netea su fila en
  lugar de desaparecer. `type=income` excluye esos positivos: una devolución
  nunca aparece como ingreso. `type=both` conserva el signo de cada fila.
- `by=category` agrega las partes de una dividida y excluye el padre; `payee`,
  `method` y `tag` cuentan la transacción completa (padre) una vez. El `count`
  visible cuenta **operaciones completas** en todos los agrupamientos: una
  dividida cuenta una vez por grupo que toca, nunca una vez por parte. Los
  importes de las filas son la magnitud de la suma neta (`|suma|`).
- Una transacción con varias etiquetas aparece en cada etiqueta; el total del
  reparto por etiqueta puede superar el gasto real del periodo.
- `by` admite también `method`; inválido: `400 invalid_by`; `type` inválido:
  `400 invalid_type`; cuenta desconocida: `404 account_not_found`.
- `categoryId` se puede repetir (`?categoryId=1&categoryId=4`); cada id se
  expande a su rama (como el `CategoryCriterion` de Android). `totalMinor` y
  `share` se recalculan sobre las filas devueltas, lo que permite abrir las
  subcategorías de una fila.
- `accountId=all` agrega todas las cuentas en servidor: los importes se
  convierten a la **divisa base** con el importe equivalente de la app, así que
  pueden convivir cuentas de divisas distintas. `BreakdownDto` incluye `currency`
  y `fractionDigits` de la divisa resultante.
- `/reports/transactions` lista las transacciones de un grupo (`by` + `id`).
  Acepta `accountId=all`; en ese caso cada fila conserva su propia divisa.
  Sin `by` ni `id` lista los movimientos completos de **una** cuenta en el
  rango (transferencias incluidas; `type` por defecto `both`); con
  `accountId=all` en ese modo responde `400 invalid_filter`.
- `compare=previous` (opcional) añade por fila `previousAmountMinor`,
  `previousCount` y `previousShare`, más `previousTotalMinor` en el DTO.
  El periodo anterior es el inmediatamente anterior de igual longitud,
  calculado en el servidor; otro valor de `compare` es `400
  invalid_compare`. Las filas son la **unión** de ambos periodos: un grupo
  ausente en el actual aparece con importe 0 y su cifra anterior, para que
  una categoría que desaparece se siga viendo. `totalMinor` y `share`
  siguen siendo los del periodo actual filtrado.
- `/reports/grouped` acepta `accountId=all`: suma las cuentas incluidas en
  totales (sin carteras ni subcuentas) y devuelve los importes convertidos a la
  divisa base.

#### GET /reports/balance-series

`saldo(fecha) = saldo de apertura + Σ movimientos con fecha efectiva ≤ fecha`.
Los movimientos `VOID` y archivados se excluyen; una dividida cuenta por su
padre (las partes duplicarían el saldo); una transferencia conserva su signo en
cada cuenta y suma cero en el total cuando están las dos. Los movimientos se
agrupan por día calendario real y cada uno cambia la serie en su fecha. Los días
sin movimientos repiten el último saldo. Un rango válido sin movimientos
devuelve `200` con una serie densa y saldo plano igual al saldo inicial.

```json
{
  "from": "2026-01-01", "to": "2026-11-21",
  "granularity": "WEEK", "granularityFallback": false,
  "mixedCurrencies": false,
  "currencies": [{ "code": "EUR", "fractionDigits": 2 }],
  "accounts": [{
    "id": 1, "label": "Everyday", "color": -16776961,
    "currency": "EUR", "fractionDigits": 2,
    "startBalanceMinor": 1234500, "firstTransactionDate": "2025-02-03",
    "periodIncomeMinor": 500000, "periodExpensesMinor": -376544,
    "series": [{ "date": "2026-01-04", "balanceMinor": 1234500 }]
  }],
  "totals": [{
    "currency": "EUR", "fractionDigits": 2,
    "startBalanceMinor": 2000000,
    "periodIncomeMinor": 700000, "periodExpensesMinor": -500000,
    "series": [{ "date": "2026-01-04", "balanceMinor": 2000000 }]
  }]
}
```

- `accountIds` es obligatorio y admite coma o parámetro repetido; una cuenta
  desconocida es `404 account_not_found`; `granularity` inválida,
  `400 invalid_granularity`; `from` obligatorio y `from > to`,
  `400 invalid_range`.
- `auto` usa diario hasta 70 días, semanal hasta ~30 meses y mensual después.
  Una granularidad explícita que supere ~400 puntos cae al automático y
  `granularityFallback` es `true`.
- **No se convierte**: `totals` lleva una entrada por divisa y
  `mixedCurrencies` avisa cuando hay más de una. La SPA muestra una línea por
  divisa en lugar de sumar monedas distintas.
- `periodIncomeMinor`/`periodExpensesMinor` son flujos del rango, sin
  transferencias. La serie es de saldo, no de flujo.
- El último punto, si `to` es hoy, coincide con `currentBalanceMinor` de la
  cuenta (reconciliación cubierta por `BalanceMathTest`).
- Cada punto de `totals[].series` lleva además `assetsMinor` (suma de los
  saldos positivos de esa divisa en esa fecha) y `debtsMinor` (magnitud de
  la suma de los negativos), con el invariante
  `assetsMinor − debtsMinor == balanceMinor` en cada punto. La
  clasificación es por signo del saldo, no por tipo de cuenta: una cuenta
  de pasivo con saldo positivo cuenta como activo.

#### GET /reports/budget-variance

Asignado frente a gastado por categoría para los presupuestos cuyos
periodos completos caen dentro de `[from,to]` (`accountId` omitido o
`all` = todas las cuentas de informe; cuenta desconocida `404`).

```json
{
  "budgetId": 1, "title": "Groceries", "accountId": 1,
  "currency": "EUR", "fractionDigits": 2, "grouping": "MONTH",
  "periodStart": "2026-11-01", "periodEnd": "2026-11-30",
  "allocatedMinor": 40000, "spentMinor": 31200, "remainingMinor": 8800,
  "unaccountedMinor": 200,
  "categories": [
    { "categoryId": 2, "label": "Food > Groceries", "level": 2, "parentId": 1,
      "allocatedMinor": 40000, "spentMinor": 31000, "varianceMinor": 9000, "share": 99.36 }
  ]
}
```

- Los periodos se sondean con el cargador de progreso de la app (el
  inicio de mes y las semanas son los de la app, no del servidor). Un
  presupuesto mensual se evalúa por meses completos: un rango de un
  trimestre suma sus 3 meses. **Nunca se prorratea** un periodo parcial;
  si el rango no contiene ningún periodo completo, el presupuesto no
  aparece en la respuesta.
- `spentMinor` usa la regla del presupuesto (`TOTAL_IF_ALL_PARTS_MATCH`):
  una dividida cuyo filtro cubren todas sus partes cuenta una vez con su
  total; el reparto por categoría atribuye por partes y un padre lleva
  su gasto más el de sus hijas incluidas, como en
  `/budgets/{id}/breakdown`. `unaccountedMinor` reconcilia el total con
  las filas (sin categoría y ajuste de splits), en cualquier signo.
- `varianceMinor = allocatedMinor − spentMinor` (negativo = exceso).
  `share` es el gasto de la fila sobre el total del presupuesto.
- `allocatedMinor`/`remainingMinor` son `null` (omitidos) solo en
  respuestas de clientes antiguos; en V1 todo presupuesto devuelto trae
  asignación porque sin periodo completo no se devuelve.

#### GET /reports/annual

Últimos 12 meses hasta `to` (por defecto hoy), con el mes de `to`
incluido aunque vaya incompleto. Cada mes trae `incomeMinor`,
`expensesMinor` (con signo), `netMinor`, `count` y, cuando hay
presupuestos mensuales en la divisa de la respuesta para las cuentas
seleccionadas, `budgetAllocatedMinor` (suma de asignaciones de ese mes;
omitido si no hay ninguno). `totals` suma el intervalo en el servidor e
incluye las medias mensuales (`income/12`, etc., división entera) y la
suma de asignados. Meses sin movimientos aparecen con ceros. Con
`accountId=all` los importes van en la divisa base y solo suman
asignaciones de presupuestos en esa divisa.

#### GET /reports/investments

```json
{
  "homeCurrency": "EUR",
  "portfolios": [{
    "id": 7, "label": "Investments", "currency": "EUR", "fractionDigits": 2,
    "cashMinor": 25000, "valuationMinor": 110000,
    "costKnown": true, "costMinor": 90000, "resultMinor": 20000,
    "lastValuationDate": "2026-11-19",
    "assets": [{
      "symbol": "AAPL", "label": "Apple Inc.", "fractionDigits": 4,
      "quantityMinor": 30000, "priceMinor": 0.05,
      "lastPriceDate": "2026-11-19", "valuationMinor": 1500,
      "costKnown": true, "costMinor": 2000, "resultMinor": -500
    }]
  }],
  "totals": [{
    "currency": "EUR", "fractionDigits": 2,
    "valuationMinor": 110000, "costKnown": true,
    "costMinor": 90000, "resultMinor": 20000
  }]
}
```

- Valor = cantidad × último precio manual. `lastValuationDate` es siempre la
  fecha del último precio introducido; **nunca** una cotización en tiempo real.
- Coste = coste medio ponderado de BUY/SELL (principal + comisión). Un traspaso
  entrante, una cantidad que no coincide con las unidades de las operaciones o
  la falta de precio de compra dejan `costKnown: false` y ocultan coste y
  resultado; un activo con saldo manual y sin compras tampoco tiene coste
  conocido.
- `valuationMinor` incluye el efectivo de la cartera, pero `resultMinor` es el
  valor de los **activos** menos su coste: el efectivo no se presenta como
  beneficio.
- Sin carteras devuelve listas vacías; la SPA muestra un estado vacío.

### 4.10 Ficheros

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/files` | Lista de backups/exportaciones (`name`, `size`, `modified`, `link`) |
| GET | `/files/{name}` | Descarga en streaming con `Content-Disposition: attachment` |

Modelo de lectura:

```json
{
  "name": "myexpenses-2026-11-17.backup",
  "size": 482913,
  "modified": 1763373600000,
  "link": "/api/v1/files/myexpenses-2026-11-17.backup"
}
```

- `modified` es epoch en milisegundos; la SPA lo formatea en local.
- Se mantiene el comportamiento actual (`AppDirHelper`): solo ficheros no vacíos
  del directorio de la app, ordenados por fecha descendente.
- El nombre se valida contra travesía de rutas (`/`, vacío) antes de servir;
  cualquier otro nombre se busca con `findFile` y, si no existe, `404`.
- La descarga exige autenticación (Basic hasta la cookie). La SPA no usa un
  `<a href>`: pide el fichero con `fetch`, recibe un `Blob` y lo guarda con
  `URL.createObjectURL`, para enviar la cabecera `Authorization`.
- Implementación: rutas en `WebInputService` porque dependen de `AppDirHelper` y
  del `ContentResolver`; no pasan por `WebApiDataSource`.

### 4.11 Plantillas y planes (v2)

`GET /templates`, `POST /templates/{id}/instantiate`. Fuera de v1.

## 5. Mapeo a la capa de datos

| Endpoint | Implementación existente | Trabajo nuevo |
|---|---|---|
| `/accounts` | query `ACCOUNTS_BASE_URI` (incluye `current_balance`, `total`, `sum_income`, `sum_expenses`) | mapeador a DTO |
| `/transactions` lista | `Repository.loadTransactions(accountId, limit)` | filtros de fecha/tipo/búsqueda + `offset`; hoy aplica filtros guardados y límite 200 |
| `/transactions/{id}` | `Repository.loadTransaction(id, withTransfer = true, withTags = true)` | mapeo de `kind` y partes |
| POST simple | `createTransaction(Transaction)` | validación + DTO |
| PUT simple | `updateTransaction(Transaction)` | conservar `crStatus`; rechazar no-simple |
| DELETE | `deleteTransaction(id)` | ninguna: el provider ya borra hijos y peer |
| transfers | `createTransfer`, `updateTransfer` | construir ambas caras |
| splits | `createSplitTransaction`, `updateSplitTransaction` | validación de suma + DTO |
| categorías | `CATEGORIES_URI` jerárquica, `saveCategory`, `deleteCategory` | mapeador |
| payees | `PAYEES_URI`, `createParty`, `saveParty`, `deleteParty` | mapeador |
| tags | `TAGS_URI`, `saveTagsForTransaction` | **CRUD nuevo** en `db2` |
| methods | `METHODS_URI`, `loadPaymentMethod`, `createPaymentMethod`, `updatePaymentMethod`, `deleteMethod` | mapeador |
| budgets | `loadBudget`, `loadBudgetProgress`, `saveBudget`, `deleteBudget` | mapeador |
| ui-preferences | `Repository.webUiPreferences()` / `saveWebUiPreferences()` (DataStore, una clave `webuiPreferences` con el JSON) | DTO, validación y fusión por campo |
| reports/grouped | `IAccount.groupingQuery` / `TransactionsUri/groups/{Grouping}` | mapeador de cursor; `accountId=all` suma las cuentas en `ApiQueries` |
| reports/breakdown | `TRANSACTIONS_SUM_URI` + `groupBy` | `categoryId` expandido con `categoryBranchIds` |
| reports/summary | `TRANSACTIONS_EXTENDED` | devoluciones por categoría de gasto (`returnsMinor`) |
| reports/balance-series | `EXTENDED_URI` (movimientos padre) + `opening_balance` | `queryBalanceSeries` + plegado puro en `BalanceMath.kt` |
| reports/investments | `queryAccounts`, `loadTrades`, precios manuales | coste medio ponderado en `queryInvestments` |
| reports/budget-variance | `loadBudgetProgress` por periodo completo + `queryBudgetAllocations` con el criterio del presupuesto | agregación por categoría con rollup de padres en `AndroidWebApiDataSource` |
| reports/annual | `queryReportSummary` por mes + asignaciones mensuales (`loadBudgetProgress`) | totales y medias en servidor |
| files | `AppDirHelper` | mapeador + validación de nombre |

Todo es aditivo: no hace falta tocar el esquema de base de datos.

## 6. Decisiones pendientes

1. Sesión por cookie vs Basic en v1.
2. `accountId: "all"` en informes o cliente suma por divisa.
3. Importes en unidades menores (recomendado) vs decimal string.
4. Paginación por `offset` o por cursor `(date,id)`.
5. Moneda y zona horaria: asumir la del móvil (recomendado v1) o enviar offset
   explícito en cada petición.
6. ~~v1 incluye transferencias y splits en escritura~~. El corte actual escribe
   solo transacciones simples; transferencias y divididas van en el siguiente.

## 7. Correcciones sobre el análisis previo

Tras revisar de nuevo el código:

- **Las etiquetas no se pierden** al editar desde la web. `Transaction.projection`
  incluye `KEY_TAGLIST`, `TransactionDTO.fromEntity` lo mapea y el provider trata
  `KEY_TAGLIST` en insert/update. La afirmación anterior era incorrecta.
- **Sí se pierde el estado de conciliación**: `toEntity` fuerza
  `CrStatus.UNRECONCILED` y `updateTransaction` lo escribe.
- **Las transferencias son editables por error en la UI actual**: `fromEntity`
  nunca rellena `transferPeer`, así que el JSON lo omite y
  `transferPeer == undefined` es cierto para una transferencia. El PUT no envía
  `transferAccountId`, por lo que puede dejar la pareja inconsistente. El API
  nuevo debe rechazarlo con `409`.
- **`GET /transactions` aplica los filtros guardados de la app** y un límite de
  200; el API debe exponer filtros explícitos.

## 8. Pruebas

- **Rutas en JVM**: `webui/src/test/java/org/totschnig/webui/api/ApiRoutesTest.kt`
  con un `WebApiDataSource` fake y Ktor `testApplication`. 96 tests cubren
  routing, validación, `201/204/404/409/422`, JSON, body malformado, los
  endpoints de transferencias/divididas, el CRUD y las asignaciones de
  presupuestos, los informes con drill-down, la serie de saldos, los conteos de
  operaciones por lado y las inversiones, carteras y operaciones, los datos de
  la app y las preferencias de la web (documento vacío, fusión parcial, `422`
  con `fields` y campos desconocidos). `BalanceMathTest` añade 15 pruebas del
  plegado puro: días sin movimientos, un rango vacío plano, movimientos en
  varios días del mes, la reconciliación del último punto (con el total
  acumulado y con el saldo actual del proveedor), los puntos mensuales al
  cierre de mes y los semanales en domingo, la granularidad `auto` y su fallback
  a `auto`, la transferencia que suma cero en el total, los tipos heredados, el
  coste desconocido sin operaciones y la suma de series en la misma divisa.
  `BreakdownSelectionTest` (4), `CategoryBranchTest` (7), `LoginThrottleTest`
  (5) y `SessionStoreTest` (4) completan las 131 pruebas de la suite.
  Comando: `docker compose run --rm android-build :webui:testDebugUnitTest`.
- **Capa Android**: `AndroidWebApiDataSource` y el `ContentProvider` se validan
  en el móvil o con tests instrumentados; los mapeadores puros pueden probarse
  sin Android.
- **Contrato JSON**: la SPA usa el mock server para QA visual; los fixtures
  pueden compartirse cuando se añada Vitest.
- **Pendientes en dispositivo**: suma de split incorrecta, transferencia a la
  misma cuenta, borrado de split, edición de transferencia como simple, importes
  con dígitos personalizados.
