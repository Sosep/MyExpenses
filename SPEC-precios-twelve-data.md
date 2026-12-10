# Spec: Precios automáticos con Twelve Data — V1

Estado: **sustituida** por `SPEC-actualizar-precios-datos.md` (el usuario
priorizó un botón en Datos con las fuentes actuales). Twelve Data queda
diferido como proveedor futuro; no implementar esta spec tal cual.

## Supuestos (corregir antes de aprobar)

1. Twelve Data se usa solo para activos **no FIAT** (`SECURITY`, `CRYPTO`, `COMMODITY`).
   Las divisas siguen con Frankfurter/OpenExchangeRates/CoinAPI como hoy.
2. La conversión de la divisa de cotización **sí está en V1**: Twelve Data
   devuelve el precio en la divisa del instrumento (`meta.currency`, p. ej.
   USD para IWDA en Londres); la rama del servicio lo multiplica por el tipo
   de cambio quote→base de esa fecha obtenido de Frankfurter (ya inyectado en
   `ExchangeRateService`, sin cupo). Si no se puede convertir (divisa no
   soportada por Frankfurter o sin tipo para la fecha ni arrastre desde el
   día anterior dentro del rango), no se escribe ninguna fila y se muestra
   el motivo. El endpoint `/time_series/cross` (5 créditos) queda como
   alternativa futura, no se usa en V1.
3. El mapeo activo→proveedor se guarda en **dos columnas nuevas en la tabla
   `currency`** (`external_symbol`, `external_exchange`), editables desde la
   edición del activo en la app. Sin mapeo se usa el `code` del activo y sin
   exchange (Twelve Data resuelve tickers únicos; el mapeo hace falta para
   listados ambiguos o en otra bolsa/divisa).
4. La V1 incluye además un botón global «Sincronizar precios actuales» para
   todos los activos mapeados — separable: si se recorta, el proveedor sigue
   funcionando con los botones ya existentes de `PriceHistory` (descarga de
   fecha y descarga por lotes).
5. Cada usuario usa **su propia clave** de Twelve Data (plan gratis, uso
   personal), guardada en preferencias del teléfono igual que las de
   CoinAPI/OpenExchangeRates. Ninguna clave se embebe en el repo ni en la APK.
6. Se guarda la **fecha que devuelve el proveedor** (hora local de la bolsa),
   no la fecha pedida — mismo criterio que hoy aplica Frankfurter en fin de
   semana. Precedente: `ExchangeRateService.kt:242-246`.
7. Alcance solo Android. Nada de web UI ni de API en V1.

## Objective

Hoy un activo `SECURITY`/`CRYPTO`/`COMMODITY` solo puede tener historial de
precios manual o importado: los proveedores actuales son de divisas
(Frankfurter, ~31 fiat del BCE) y CoinAPI (con clave y cupo bajo). No hay
forma de actualizar el histórico de un ETF como IWDA con un botón.

V1 añade **Twelve Data** como un módulo proveedor más del sistema existente
de precios, de modo que:

- Un activo con mapeo (símbolo + exchange/MIC, p. ej. `IWDA` en `LSE`
  cotizando en USD con cartera en EUR) pueda descargar su precio actual y su
  histórico diario **ya convertido a la divisa base**, guardándolo en la
  tabla `prices` con fuente `TWELVEDATA`, reutilizando `Repository.savePrice`
  (que ya recalcula los importes equivalentes).
- Los botones que ya existen en `PriceHistory` (descargar fecha y descarga
  por lotes) funcionen con Twelve Data sin UI nueva por activo.
- Un botón global sincronice el último precio de todos los activos mapeados.

Éxito = poder mantener el histórico de carteras de valores/cripto al día con
el plan gratis de Twelve Data (800 créditos/día; 1 crédito por símbolo y
llamada en `/eod` y `/time_series`), convirtiendo la divisa de cotización a
la base cuando difieran, sin cambiar las rutas actuales de divisas fiat.

### Mapa de módulos de esta feature

| Module id | Responsabilidad | Depende de |
|---|---|---|
| `twelve-data-provider` | Interfaz Retrofit + ramas en `ExchangeRateService` (`/eod`, `/time_series`) | sistema de precios existente |
| `asset-mapping` | Columnas símbolo/exchange en `currency`, modelo y edición del activo | BD v193 |
| `price-sync-ui` | Entrada de Twelve Data en preferencias (clave + proveedor) y botón global de sincronización | `twelve-data-provider`, `asset-mapping` |

## Tech Stack

- Android/Kotlin, Retrofit + Gson (patrón existente: `Frankfurter.kt`, `CoinApi.kt`).
- API Twelve Data: `https://api.twelvedata.com/`
  - `GET /eod?symbol=&mic_code=&date=&apikey=` → `{close, datetime, currency, status}` (1 crédito).
  - `GET /time_series?symbol=&mic_code=&interval=1day&start_date=&end_date=&apikey=` → `{meta:{currency,...}, values:[{datetime, close}], status}` (1 crédito por símbolo).
  - Errores: JSON con `status:"error"` y `message` (también puede venir con HTTP 200).
  - `meta.currency`/`currency` = divisa de cotización; si difiere de la base
    pedida, la conversión quote→base usa la interfaz `Frankfurter` ya
    existente (histórico y series, sin cupo), nunca el endpoint cross.
- BD: SQLite vía `TransactionProvider`; esquema actual v192 (`DATABASE_VERSION`).
- Sin dependencias nuevas.

## Commands

```bash
# Compilar app (flavor extern; el host no tiene JDK, todo va en Docker)
docker compose run --rm android-build :myExpenses:compileExternDebugKotlin

# Tests unitarios del módulo de precios (JVM/Robolectric, sin red salvo alive-tests guardados)
docker compose run --rm android-build :myExpenses:testExternDebugUnitTest --tests "*ExchangeRateServiceTest*" --tests "*TwelveData*"

# Lint del módulo
docker compose run --rm android-build :myExpenses:ktlintCheck
```

## Project Structure

Nuevos:

- `myExpenses/src/main/java/org/totschnig/myexpenses/retrofit/TwelveData.kt`
  — interfaz Retrofit (`eod`, `timeSeries`) y DTOs con `@Keep`.
- `myExpenses/src/test/java/org/totschnig/myexpenses/retrofit/TwelveDataExchangeRateTest.kt`
  — tests con falso de la interfaz (sin red).

Modificados (patrón existente, sin reescribir capas):

- `retrofit/ExchangeRateService.kt` — objeto `TWELVEDATA`
  (`SourceWithApiKey`, `prefKey=TWELVE_DATA_API_KEY`, `hasTimeSeriesRequest=true`),
  ramas en `getRate`/`getTimeSeries`, `getLatest` no soportado, manejo de
  `status:"error"` → `IOException(message)`, parámetros opcionales de mapeo
  (`providerSymbol`, `providerExchange`) en la firma del servicio, y conversión
  quote→base dentro de la rama Twelve Data vía el `Frankfurter` ya inyectado
  (en series: mapa de FX del rango con arrastre del último día disponible;
  se calcula todo antes de devolver, para no escribir filas parciales).
- `di/NetworkModule.kt` — `provideTwelveData(...)` (baseUrl
  `https://api.twelvedata.com/`) y nuevo argumento en `provideExchangeRateService`.
- `preference/PrefKey.kt`, `res/values/keys.xml`, `res/xml/preferences_data.xml`,
  `res/values/strings.xml` — clave `TWELVE_DATA_API_KEY` y su `Preference`
  (visible solo si el proveedor está seleccionado, como CoinAPI/OER).
- `build.gradle` (app) — `buildConfigField TWELVE_DATA_API_KEY` desde la
  propiedad local, igual que `COIN_API_API_KEY`, solo para el alive-test.
- `util/ExchangeRateHandler.kt` — resuelve el mapeo desde `CurrencyContext`
  (símbolo externo o `code`, exchange/MIC), filtra Twelve Data a activos no
  FIAT en `relevantSources`, y la orquestación de sincronización global.
- `model/CurrencyUnit.kt` (+2 campos con default `null`),
  `model/DatabaseCurrencyContext.kt` (lectura del cursor),
  `db2/RepositoryCurrency.kt` (`insertCurrency`/`updateCurrency` con
  parámetros opcionales, para no romper llamantes —incl. `:webui`—).
- `provider/constants.kt` (claves nuevas), `provider/TransactionDatabase.java`
  (CREATE de instalaciones nuevas), `provider/BaseTransactionDatabase.kt`
  (`DATABASE_VERSION` 192→193 + `ALTER TABLE` en la ruta de upgrade),
  `provider/TransactionProvider.java` (proyección de currencies).
- `fragment/preferences/PreferenceDataFragment.kt` — Twelve Data en los
  arrays de proveedores con clave (resumen con `pref_exchange_rates_api_key_summary`,
  visibilidad según selección) y punto de entrada del botón global.
- Pantalla de edición del activo que ya edita símbolo/dígitos/tipo — campos
  opcionales «Símbolo en Twelve Data» y «Exchange (MIC)».
- `activity/PriceHistory.kt` — solo lo imprescindible para que la fuente
  aparezca entre las relevantes y el botón global sea alcanzable; sin rediseño.

## Code Style

El módulo sigue el patrón exacto de los proveedores actuales
(`CoinApi.kt` + `SourceWithApiKey` en `ExchangeRateService.kt`):

```kotlin
interface TwelveData {
    @GET("eod")
    suspend fun getEod(
        @Query("symbol") symbol: String,
        @Query("mic_code") micCode: String?,
        @Query("date") date: LocalDate?,
        @Query("apikey") apiKey: String,
    ): EodResult

    @Keep
    data class EodResult(
        val symbol: String, val exchange: String, val mic_code: String?,
        val currency: String, val datetime: LocalDate, val close: String,
        val status: String,
    )
}

data object TwelveData : SourceWithApiKey(
    prefKey = PrefKey.TWELVE_DATA_API_KEY,
    host = "twelvedata.com",
    id = R.id.TWELVE_DATA_ID,
    name = "TWELVEDATA",
) {
    override fun extractError(body: ResponseBody): String? = extractJsonError(body, "message")
}
```

Convenciones: nombres de campo = claves JSON tal cual (Gson), precios como
`String` en DTO y `BigDecimal` en el servicio, fechas `LocalDate`, y toda
escritura pasa por `Repository.savePrice(...)` (nunca inserción directa).

## Testing Strategy

- **Unitarios JVM (sin red)** con falsos de `TwelveData` y `Frankfurter`:
  - `getRate` devuelve `(datetime del proveedor, close)`; si
    `currency != base pedida` aplica el FX del falso y devuelve el producto;
    falla con `IOException` si `status="error"`, si falta la clave
    (`MissingApiKeyException`) o si el FX no existe para esa fecha.
  - `getTimeSeries` parsea el rango diario, convierte cada `close` con el FX
    de su fecha (con arrastre si falta) y no devuelve filas si la respuesta
    es de error o alguna conversión es imposible.
  - `relevantSources`: Twelve Data nunca se ofrece para FIAT; sin clave
    configurada se comporta como el resto de fuentes con clave.
- **Alive-test guardado** como los actuales (`ExchangeRateServiceTest`):
  solo si `BuildConfig.TWELVE_DATA_API_KEY` no está vacía (`Assume`).
- **Migración BD**: test de upgrade 192→193 en el estilo de los tests de
  provider existentes (las columnas nuevas son nullable, sin reescritura de datos).
- **QA en dispositivo** (el mock web no aplica: es Android): clave real,
  un ETF europeo con mapeo, un cripto (`BTC/EUR`), un fin de semana
  (fecha devuelta ≠ pedida) y el botón global con un activo roto a propósito
  (el resto sincroniza y se informa del fallo).
- Regresión: deben seguir pasando los tests actuales de precios/divisas.

## Boundaries

- **Always:** reutilizar `ExchangeRateSource`, la tabla `prices` y
  `savePrice` (único punto de escritura, con recálculo de equivalentes);
  respetar la precedencia existente (un precio `USER` manual del mismo día
  no lo pisa la sincronización: la PK incluye la fuente); tratar los errores
  de la API como `IOException` legible; documentar en el commit el cambio de
  esquema y de preferencias.
- **Ask first:** cambiar los supuestos 1–7 (en especial el botón global);
  cualquier dependencia nueva; tocar `:webui` o la API HTTP; aplicar gating
  de licencia a la descarga manual.
- **Never:** embeber una clave de desarrollador en el repo/APK; hacer
  scraping de Yahoo; guardar precios intradía en el histórico diario;
  guardar un precio **sin convertir** cuando cotiza en otra divisa (o
  fallar en silencio: si no hay FX, error y ninguna fila);
  modificar el comportamiento de Frankfurter/OER/CoinAPI como proveedores
  de divisas (su uso interno para convertir cotizaciones no cambia sus rutas).

## Success Criteria

1. Con Twelve Data seleccionado y clave guardada, la pantalla de historial de
   un activo `SECURITY`/`CRYPTO`/`COMMODITY` ofrece Twelve Data entre las
   fuentes y su botón de descarga guarda una fila `source=TWELVEDATA` con la
   fecha y el cierre que devuelve la API.
2. Si la cotización está en otra divisa que la base pedida (p. ej. USD con
   base EUR), el precio guardado es el convertido con el FX de Frankfurter de
   esa fecha; si ese FX no existe ni puede arrastrarse, la descarga falla con
   mensaje claro y **no escribe ninguna fila**.
3. La descarga por lotes rellena el rango diario completo con **1 crédito**
   por activo (no uno por día) y salta los días ya presentes según el flujo actual.
4. Sin mapeo explícito se usa el `code` del activo; con mapeo se envía el
   símbolo y el MIC configurados (verificable en el falso de los tests y en QA).
5. Sin clave configurada, el error es el existente de clave ausente
   (`MissingApiKeyException`, host `twelvedata.com`); con `status:"error"`
   de la API, el mensaje de la API llega a la UI sin filas parciales.
6. El botón global sincroniza cada activo mapeado de forma independiente:
   con N activos y 1 roto, persisten N−1 y el resumen informa de ambos conteos.
7. Un precio manual (`USER`) del mismo día/activo/divisa se conserva intacto
   tras sincronizar.
8. La actualización 192→193 y la instalación nueva crean las columnas;
   divisas, activos y precios existentes quedan intactos.
9. Pasan en Docker: compilación, tests unitarios del módulo y ktlint;
   no hay regresión en los tests de `ExchangeRateService` existentes.

## Out of Scope (Deferred)

- Otros proveedores (Binance público, CoinGecko, Stooq, EODHD): módulos
  futuros reutilizando el mismo mapeo; no bloquean esta V1.
- Endpoint `/time_series/cross` de Twelve Data como vía de conversión
  alternativa (5 créditos por llamada): la conversión V1 es local con
  Frankfurter; solo se revisa si aparecen divisas de cotización que
  Frankfurter no cubre.
- Descarga automática diaria (WorkManager) para valores/cripto: hoy lo
  automático es feature de pago y solo cubre cuentas fiat; la V1 es manual.
- Botón de sincronización y edición del mapeo en la web (`:webui`/API):
  primero el teléfono; la web expondrá el mapeo cuando exista el endpoint.
- Buscador de símbolos (`/symbol_search`) para autocompletar el mapeo:
  en V1 el usuario escribe ticker y MIC a mano.
- Ajuste por dividendos/splits más allá del default de la API en
  `/time_series`, y cualquier dato fundamental (perfil, dividendos, etc.).

## Open Questions

1. **Supuesto 4 (botón global):** ¿incluimos la sincronización de todos los
   activos mapeados en V1, o basta con los botones por activo ya existentes?
2. **Supuesto 3 (mapeo):** ¿columnas en `currency` editables en la edición
   del activo, o preferís mapa en preferencias (sin migración de BD)?
3. ¿`adjust` por defecto de `/time_series` (splits) es aceptable para el
   histórico de la V1, dado que `/eod` no ofrece ajuste?
4. ¿Confirmas la clave propia del usuario (plan gratis, uso personal) como
   modelo, en línea con CoinAPI/OpenExchangeRates actuales?
5. Conversión (decidida: incluida en V1, local con Frankfurter): ¿aceptas
   ese mecanismo, o preferías el endpoint cross de Twelve Data (5 créditos)?
