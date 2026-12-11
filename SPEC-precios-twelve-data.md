# Spec Delta: Precios de fondos y valores con Twelve Data — V1

Estado: **implementado** (11/12/2026: espaciar peticiones, `code` como
ISIN/ticker, conversión con Frankfurter).
Delta de `SPEC-actualizar-precios-datos.md`, que ya está implementada. Todo lo
no mencionado aquí se hereda de esa spec (el botón de Datos, la elección de
fuente por commodity, el resumen en snackbar, el aislamiento de fallos por par).

## Supuestos (corregir antes de aprobar)

1. La clave de Twelve Data es **del usuario** y se guarda en preferencias como
   las de CoinAPI y OpenExchangeRates; el plan Basic gratuito (8 créditos por
   minuto, 800 por día, 1 crédito por símbolo y petición) es de uso personal,
   que encaja con una app de finanzas personales. Ninguna clave se embebe.
2. El identificador que se envía a la API es el **`code` del activo**: si
   cumple el patrón de ISIN (`IE00BD0NCM55`) se manda como `isin`, y si no,
   como `symbol`. **No hay mapeo explícito ni migración de BD en esta V1.**
   (Confirmado.)
3. Twelve Data se ofrece solo para activos **no FIAT** (`SECURITY`, `CRYPTO`,
   `COMMODITY`). Las divisas siguen con Frankfurter/OpenExchangeRates/CoinAPI.
4. El precio viene en la **divisa de cotización** del instrumento
   (`meta.currency` / `currency`). Si difiere de la base pedida, se convierte
   con Frankfurter (sin clave y sin cupo). Si no hay tipo de cambio para esa
   fecha, **no se escribe ninguna fila** y el par cuenta como fallo.
   (Confirmado.)
5. La fecha que se guarda es la que devuelve el proveedor, no la pedida (mismo
   criterio que ya aplica Frankfurter en fin de semana).
6. Las peticiones a Twelve Data se espacian para respetar el límite del plan
   gratuito (`Retry-After` si la API responde 429). Sin ese espaciado, un
   botón global con diez activos agotaría el cupo por minuto. (Confirmado:
   espaciar.)

## Objective

Hoy un fondo indexado como `IE00BD0NCM55`, dado de alta como activo
`SECURITY` con la divisa base en EUR, no se puede sincronizar: Frankfurter
rechaza el código, OpenExchangeRates no lo conoce y responde con el engañoso
`Unable to retrieve data for EUR`, y CoinAPI solo cubre cripto y metales. El
histórico de ese fondo solo se puede teclear o importar desde CSV.

Esta V1 añade **Twelve Data** como cuarto proveedor del sistema de precios que
ya existe, de modo que:

- El activo con ISIN descargue su precio actual y su histórico diario, ya
  convertido a la divisa base, por el mismo camino que los demás pares.
- El botón **Update prices** de Datos deje de marcar ese fondo como error y lo
  actualice como a cualquier otro activo.
- El historial por activo lo ofrezca como fuente y su descarga por lotes
  funcione sin UI nueva.

Éxito = un fondo con ISIN mantiene su histórico al día con el plan gratuito,
sin tocar el comportamiento de las fuentes de divisas.

## Current Behavior

- `ExchangeRateApi` tiene tres fuentes; ninguna cotiza fondos.
- `ExchangeRateHandler.relevantSources(commodity)` elige por `code` y por
  `isSupported(homeCurrency, commodity)`; no conoce el `commodityType`.
- `PriceUpdater` recorre los pares, elige fuente, hace *backfill* de una
  petición si la fuente tiene series y aísla los fallos por par.
- `Repository.savePrice` es el único punto de escritura y ya recalcula los
  importes equivalentes.

## New Behavior

1. **Fuente nueva** `TWELVEDATA` (`SourceWithApiKey`, `prefKey =
   TWELVE_DATA_API_KEY`, `hasTimeSeriesRequest = true`), con la misma forma que
   CoinAPI: clave en preferencias, visible solo si está seleccionada, y error
   legible si falta.
2. **Interfaz Retrofit** `retrofit/TwelveData.kt`:
   - `GET /eod?isin=|symbol=&mic_code=&date=&apikey=` → `close`, `datetime`,
     `currency`, `status` (1 crédito).
   - `GET /time_series?isin=|symbol=&interval=1day&start_date=&end_date=&apikey=`
     → `meta.currency`, `values[].datetime`, `values[].close` (1 crédito).
   - `status: "error"` llega con HTTP 200: se traduce a `IOException(message)`.
3. **Conversión**: si `currency != base`, se multiplica por el tipo de cambio
   *quote→base* de esa fecha, tomado de Frankfurter (serie para el rango, con
   arrastre del último día disponible). Todo se calcula antes de escribir: si
   una fecha no se puede convertir, no se guarda ninguna fila de ese par.
4. **Relevancia por tipo**: Twelve Data no se ofrece para FIAT; para el resto,
   `relevantSources` la incluye cuando está configurada y tiene clave.
5. **Espaciado**: entre peticiones a Twelve Data se espera el intervalo
   necesario para no superar el cupo del plan (y se respeta `Retry-After` si
   responde 429). El resto de fuentes no cambia.
6. **Sin cambios** en el contrato HTTP (`/api/v1`), en la web, en el esquema de
   BD ni en la descarga automática diaria.

### Mapa de módulos

| Module id | Responsabilidad | Depende de |
|---|---|---|
| `twelve-data-provider` | Interfaz Retrofit, fuente, conversión y espaciado | `ExchangeRateHandler`, `Frankfurter` |
| `source-relevance` | Ofrecer Twelve Data solo para activos no FIAT | `CurrencyContext` |

Orden: `twelve-data-provider` → `source-relevance`.

## Tech Stack

Retrofit + Gson (patrón de `CoinApi.kt`), Frankfurter ya inyectado en
`ExchangeRateService`, preferencias existentes, sin dependencias nuevas.

## Commands

```bash
# Compilar (host sin JDK: todo en Docker)
docker compose run --rm android-build :myExpenses:compileExternDebugKotlin

# Tests del módulo
docker compose run --rm android-build :myExpenses:testExternDebugUnitTest --tests "*TwelveData*"

# Lint
docker compose run --rm android-build :myExpenses:ktlintCheck
```

## Project Structure

Nuevos:
- `myExpenses/src/main/java/org/totschnig/myexpenses/retrofit/TwelveData.kt`
- `myExpenses/src/test/java/org/totschnig/myexpenses/retrofit/TwelveDataPricingTest.kt`

Tocados:
- `retrofit/ExchangeRateService.kt` — objeto `TWELVEDATA`, ramas en `getRate`
  y `getTimeSeries`, conversión y errores.
- `di/NetworkModule.kt` — `provideTwelveData` y nuevo argumento del servicio.
- `preference/PrefKey.kt`, `res/values/keys.xml`, `res/xml/preferences_data.xml`,
  `res/values/strings.xml` — clave API y su preferencia.
- `util/ExchangeRateHandler.kt` — relevancia por `commodityType`.
- `build.gradle` — `BuildConfig.TWELVE_DATA_API_KEY` solo para el alive-test.

## Code Style

Sigue el patrón de los proveedores actuales; el DTO mantiene los nombres JSON:

```kotlin
@Keep
data class TimeSeriesResult(
    val meta: Meta,
    val values: List<Value>,
    val status: String,
) {
    @Keep data class Meta(val currency: String)
    @Keep data class Value(val datetime: LocalDate, val close: String)
}
```

## Testing Strategy

- **Unitarios sin red** con falsos de `TwelveData` y `Frankfurter`:
  - ISIN → se envía `isin`; ticker → `symbol` (se verifica en el falso).
  - `currency == base` → se guarda el `close` tal cual; `currency != base` →
    se guarda `close × FX`; sin FX → `IOException` y ninguna fila.
  - `status: "error"` → `IOException` con el mensaje del proveedor.
  - Serie: convierte cada día y no devuelve filas parciales.
- **Alive-test** guardado con `Assume` si `TWELVE_DATA_API_KEY` no está vacía.
- **QA en dispositivo** (clave real): el fondo `IE00BD0NCM55` en EUR descarga
  precio y histórico; el botón de Datos lo cuenta como actualizado; un código
  sin cotización se informa como fallo y no escribe nada.
- Regresión: tests actuales de precios y fuentes en verde.

## Boundaries

- **Always:** escribir solo por `Repository.savePrice`; respetar la precedencia
  de fuentes (un precio `USER` del mismo día no se pisa); espaciar las
  peticiones y tratar `Retry-After`; no escribir filas parciales.
- **Ask first:** añadir el mapeo explícito símbolo/exchange (implica migración
  de BD); cambiar el cupo con una clave emebida; tocar `:webui` o la API.
- **Never:** embeber una clave; guardar un precio sin convertir cuando la
  divisa de cotización difiere; silenciar un fallo de conversión; cambiar las
  fuentes de divisas.

## Success Criteria

1. Con la clave configurada, un activo `SECURITY`/`CRYPTO`/`COMMODITY` ofrece
   Twelve Data entre sus fuentes y guarda una fila con la fecha y el cierre
   devueltos por la API.
2. `IE00BD0NCM55` (ISIN) se consulta por `isin` y su precio queda en EUR; si la
   API lo cotiza en otra divisa, se guarda convertido con Frankfurter.
3. Si no hay tipo de cambio para una fecha, ese par falla, no se escribe
   ninguna fila suya y el resumen del snackbar lo cuenta como fallo.
4. Twelve Data **no** aparece como fuente para una divisa FIAT.
5. Una respuesta `status:"error"` produce un mensaje legible y ninguna fila.
6. Las peticiones respetan el cupo del plan (sin 429 en una pasada de 10
   activos) y una pasada no bloquea la UI.
7. Un precio manual `USER` del mismo día y par sigue intacto tras sincronizar.
8. Compilación, tests nuevos y ktlint en verde; sin regresión en las fuentes
   existentes.

## Out of Scope (Deferred)

- Mapeo explícito símbolo/exchange por activo y su migración (V2 si un ticker
  resulta ambiguo).
- Endpoint `/time_series/cross` como vía de conversión alternativa.
- Descarga automática diaria para valores/cripto (sigue siendo manual).
- Buscador de símbolos (`/symbol_search`) para autocompletar.
- Arreglar el mensaje engañoso de OpenExchangeRates («Unable to retrieve data
  for EUR») para activos que no cotiza: delta aparte, no necesario para que
  este fondo sincronice.
- Cualquier cambio en la web o en `/api/v1`.

## Open Questions (resueltas)

1. **Cupo del plan:** espaciar las llamadas para no superar 8 créditos/minuto.
   **Decidido.**
2. **Identificador:** el `code` del activo como ISIN/ticker, sin mapeo
   explícito. **Decidido.**
3. **Conversión:** convertir con Frankfurter cuando la divisa de cotización
   difiere de la base. **Decidido.**
4. **Código del fondo:** queda por confirmar en la QA que `IE00BD0NCM55` está
   dado de alta con ese código exacto; si tuviera un alias, bastaría con
   renombrar el activo o usar el ISIN como código.

## Implementación

- `retrofit/TwelveData.kt` — interfaz (`eod`, `time_series`) y DTOs anulables,
  porque los errores llegan sin `close`/`currency`.
- `retrofit/ExchangeRateService.kt` — fuente `TWELVEDATA`, ramas en `getRate`
  y `getTimeSeries`, elección `isin`/`symbol` por patrón, conversión con
  Frankfurter (con arrastre del último día publicado) y espaciado con
  reintento único en 429.
- `di/NetworkModule.kt` — cliente Retrofit y dependencia del servicio.
- Preferencias: `PrefKey.TWELVE_DATA_API_KEY`, `pref_twelve_data_api_key_key`,
  `EditTextPreference` oculto salvo que la fuente esté seleccionada y
  `BuildConfig.TWELVE_DATA_API_KEY` para el alive-test.
- `util/ExchangeRateHandler.kt` — Twelve Data no es relevante para FIAT.
- `util/PriceUpdater.kt` — usa `relevantSources` como única fuente de verdad
  (la comprobación de «desactivado» sigue aquí).
- `service/DailyExchangeRateDownloadService.kt` y el selector por divisa de
  Datos — excluyen Twelve Data: la descarga diaria sigue siendo de divisas.
- `TwelveDataPricingTest` — 9 casos con falsos de Twelve Data y Frankfurter.
