# Spec: Actualizar precios desde Datos — V1

Estado: **implementado**. Esta V1 no añade proveedor: usa las fuentes ya
configuradas. El delta `SPEC-precios-twelve-data.md` añade Twelve Data para
fondos y valores.

## Supuestos (confirmados)

1. El universo a actualizar son los pares **(activo, divisa base)** ya
   introducidos en la app: la unión de los pares que la sección Precios de
   Datos ya lista (`usedCurrencies`/`DYNAMIC_CURRENCIES`) y los pares
   distintos presentes en la tabla `prices`, sin duplicados.
2. «Actualizar» descarga el **precio actual** de cada par (la fecha que
   devuelva el proveedor, p. ej. el último día laborable). Además, la
   **primera vez** que un par no tiene ningún precio introducido y su fuente
   soporta series (`hasTimeSeriesRequest`: Frankfurter/CoinAPI), se pide el
   histórico completo en **una sola petición por par** desde la transacción
   más antigua de esa divisa (el mismo límite que usa `PriceHistory`) hasta
   hoy. Con OpenExchangeRates no hay series (sería una petición por día),
   así que ahí solo se trae el actual. Los huecos en pares que ya tienen
   precios se siguen cubriendo con el botón por lotes de cada activo.
3. La fuente de cada par se elige con la lógica existente: preferencia por
   divisa `automaticExchangeRateDownload_<code>` si está activa y entre las
   fuentes configuradas; en su defecto, la primera de
   `ExchangeRateHandler.relevantSources()`; si la preferencia por divisa es
   «desactivado» o no hay fuente relevante, el par se **salta** (cuenta como
   «sin fuente», no como error).
4. Es una acción manual y gratuita: sin gating de licencia (la descarga
   automática diaria sigue siendo la feature de pago, sin cambios).
5. Alcance solo Android, pantalla Ajustes > Datos. Sin web, sin BD nueva,
   sin proveedor nuevo, sin mapeos ni conversión de divisa de cotización.

## Objective

Hoy, para actualizar el precio de lo ya introducido hay que entrar activo a
activo en su historial (`PriceHistory`) y descargar fecha a fecha o por
lotes. Se pide una opción en **Datos** que actualice de una vez los precios
de los activos/pares ya introducidos, usando las fuentes ya configuradas
(Frankfurter, OpenExchangeRates, CoinAPI), mostrando por snackbar cuántos se
han actualizado, cuántos no tienen fuente y cuántos han fallado — sin abortar
el lote por un fallo.

Éxito = pulsar «Actualizar precios» en Datos y dejar al día, en una pasada,
todos los pares introducidos que tengan fuente API, con los precios manuales
(`USER`) intactos.

### Mapa de módulos de esta feature

| Module id | Responsabilidad | Depende de |
|---|---|---|
| `price-update-orchestration` | Universo de pares, elección de fuente por par y resumen de resultados | `ExchangeRateHandler` existente |
| `datos-update-button` | Botón en la categoría Precios de `PreferenceDataFragment` (visible tras la repoblación dinámica, progreso y resumen) | `price-update-orchestration` |

## Tech Stack

- Android/Kotlin, PreferenceScreen (`preferences_data.xml`), coroutines.
- Sin red nueva: se reutilizan `ExchangeRateHandler.loadFromNetwork`,
  `relevantSources` y `Repository.savePrice` tal cual.
- Sin cambios de esquema (BD sigue en v192) ni de preferencias nuevas salvo
  la clave del botón.

## Commands

```bash
# Compilar app (flavor extern; el host no tiene JDK, todo va en Docker)
docker compose run --rm android-build :myExpenses:compileExternDebugKotlin

# Tests unitarios/Robolectric del módulo
docker compose run --rm android-build :myExpenses:testExternDebugUnitTest --tests "*PriceUpdate*" --tests "*ExchangeRateServiceTest*"

# Lint del módulo
docker compose run --rm android-build :myExpenses:ktlintCheck
```

## Project Structure

- `res/xml/preferences_data.xml` — botón `Preference` («Actualizar precios»)
  dentro/junto a la categoría Precios. Ojo: el fragmento hace `removeAll()`
  sobre esa categoría al repoblarla con los pares
  (`PreferenceDataFragment.kt:102-116`), así que el botón debe reinsertarse
  tras esa repoblación o vivir justo encima de la categoría; en ningún caso
  puede desaparecer al aparecer el primer par.
- `preference/PrefKey.kt` + `res/values/keys.xml` — clave del botón (p. ej.
  `UPDATE_PRICES`), siguiendo el patrón de `CATEGORY_PRICES`.
- `fragment/preferences/PreferenceDataFragment.kt` — click del botón:
  deshabilitar mientras corre, ejecutar en `lifecycleScope`/`viewModelScope`
  y mostrar el resumen **solo en snackbar** (decisión cerrada): conteos de
  actualizados / sin fuente / errores y, si los hay, el primer mensaje de
  error abreviado, vía el `showSnackBar` de `PreferenceActivity`.
- `viewmodel/CurrencyViewModel.kt` (o `ExchangeRateHandler`, a decidir en el
  plan según inyecciones existentes) — método de orquestación
  `updateLatestPrices()`: construye el universo (pares de `usedCurrencies`
  ∪ pares distintos de la tabla `prices`), elige fuente por par con la
  lógica del supuesto 3 y devuelve un resumen
  (actualizados / sin fuente / errores con mensajes).
- `util/ExchangeRateHandler.kt` — como mucho, un método fino que exponga
  por par la resolución de fuente + `loadFromNetwork(now, ...)` reutilizando
  lo actual; no se toca `relevantSources` ni la semántica de proveedores.
- `res/values/strings.xml` — título/resumen del botón y textos del resumen
  con plurales (`R.plurals`), como `batch_download_result`.

No se tocan: `ExchangeRateService`, `NetworkModule`, ningún proveedor, ni
`DailyExchangeRateDownloadService` (lo automático diario queda igual).

## Code Style

Reutilizar el patrón de decisión de fuente ya existente
(`ExchangeRateHandler.relevantSources` + preferencia por divisa de
`DailyExchangeRateDownloadService.kt:128-132`), no inventar otro:

```kotlin
// eleccion por par: desactivado -> skip; preferencia activa y configurada -> esa;
// si no, primera fuente relevante; ninguna -> sin fuente (no error)
val source = prefHandler.getString("${AUTOMATIC_EXCHANGE_RATE_DOWNLOAD_PREF_KEY_PREFIX}${pair.first.code}")
    ?.takeIf { it != SERVICE_DEACTIVATED }
    ?.let { ExchangeRateApi.getByName(it) }
    ?.takeIf { configuredSources.contains(it) }
    ?: exchangeRateHandler.relevantSources(pair.first.code).firstOrNull()
```

Y una llamada por par, aislada en `try/catch`, vía la API actual:

```kotlin
exchangeRateHandler.loadFromNetwork(source, LocalDate.now(), commodity.code, base.code)
```

## Testing Strategy

- **Unitario de la agregación**: función pura de resumen (pares × resultado
  por par → conteos y mensajes) con falsos por par: éxito, sin fuente y
  error de red mezclados → el resumen cuenta los tres grupos y no pierde
  los éxitos.
- **Unitario de selección de universo/fuente**: duplicados entre
  `usedCurrencies` y `prices` se deduplican; «desactivado» salta el par;
  sin fuentes configuradas todo cuenta como sin fuente.
- **Robolectric/existente**: reutilizar el estilo de `PricesTest` /
  `DynamicCurrenciesTest` para el universo leído del provider.
- **QA en dispositivo** (requiere claves reales para OER/CoinAPI):
  1. Datos con un par fiat (Frankfurter) y un manual sin fuente: el botón
     actualiza el fiat y el resumen dice «1 actualizado, 1 sin fuente».
  2. Con un par cuyo proveedor falla (sin clave): el resto se actualiza y
     el resumen incluye el error.
  3. Pulsar dos veces el mismo día: no duplica filas (la PK incluye fuente)
     y el precio manual `USER` del mismo día sigue intacto.
  4. Sin pares introducidos: el botón no aparece o queda deshabilitado.
- Regresión: tests actuales de precios/divisas y el flujo por activo de
  `PriceHistory` sin cambios.

## Boundaries

- **Always:** reutilizar `relevantSources`, `loadFromNetwork` y `savePrice`
  (único punto de escritura, con su recálculo de equivalentes); aislar el
  fallo de cada par; respetar «desactivado» por divisa; mantener el botón
  visible tras la repoblación dinámica de la categoría; actualizar el
  resumen con plurales correctos en inglés (fuente) en el mismo commit.
- **Ask first:** ampliar el universo a **todos** los activos dados de alta
  aunque no estén en cuentas dinámicas ni tengan precios; rellenar huecos
  históricos en pares ya introducidos en la misma pasada; mostrar selector
  de fuente en el botón global (como en `PriceHistory`); tocar la descarga
  automática o su licencia.
- **Never:** crear un precio para un par sin fuente inventando una; guardar
  filas parciales de un par que falló a medias; lanzar la pasada si el
  fragmento ya no está en `STARTED`; introducir proveedor nuevo o migración
  de BD en esta V1; modificar el comportamiento de `PriceHistory`.

## Success Criteria

1. En Ajustes > Datos aparece «Actualizar precios» en la sección Precios
   cuando hay al menos un par en el universo, y sigue visible tras añadirse
   o recargarse los pares de la lista.
2. Con un par fiat con Frankfurter y otro manual sin fuente, una pulsación
   crea/actualiza la fila del fiat con la fecha del proveedor y el resumen
   informa de 1 actualizado y 1 sin fuente.
2b. Un par sin ningún precio previo y con fuente de series (Frankfurter/
   CoinAPI) recibe además el histórico desde su transacción más antigua
   hasta hoy con una única petición a la API; un par ya introducido, o con
   OpenExchangeRates, solo recibe el precio actual.
3. Si un par falla (red/clave), los demás se persisten igualmente y el
   snackbar incluye el conteo de errores y el primer mensaje abreviado.
4. Pulsar dos veces no duplica filas y no altera precios `USER` manuales
   del mismo día/par.
5. Un par con la descarga desactivada por divisa se salta aunque tenga
   fuentes relevantes disponibles.
6. Durante la pasada el botón está deshabilitado (sin doble ejecución) y al
   terminar vuelve a su estado, mostrando el resumen en snackbar (sin diálogo).
7. Compilación, tests nuevos y ktlint en verde en Docker; sin regresión en
   los tests de precios existentes.

## Out of Scope (Deferred)

- Proveedores nuevos para valores y cripto más allá de CoinAPI: fuera de esta
  V1, que se limita a las fuentes ya configuradas.
- Rellenar huecos históricos en pares que ya tienen precios desde este
  botón (sigue disponible por activo en `PriceHistory`), y pedir históricos
  a fuentes sin endpoint de series (OpenExchangeRates: una petición por día).
- Extender el universo a activos sin cuentas dinámicas ni precios previos.
- Cualquier cambio en la web (`:webui`) o en la API HTTP.
- Cambios en la descarga automática diaria (licencia, WorkManager, horario).

## Open Questions (resueltas)

1. **Universo:** unión de pares listados en Datos + pares con precios en BD
   (supuesto 1). **Decidido: sí.**
2. **Histórico:** híbrido del supuesto 2 — completo en una petición por par
   solo en la primera introducción si la fuente tiene series
   (Frankfurter/CoinAPI); solo precio actual en el resto de casos.
   **Decidido: aprobado.**
3. **Fuente por par:** automática (supuesto 3), sin selector para la pasada.
   **Decidido: automática.**
4. **Resumen:** solo snackbar con conteos y primer error abreviado, sin
   diálogo de detalle. **Decidido: snackbar.**

## Implementación

- `util/PriceUpdate.kt` — `PricePair`, `PriceUpdateOutcome`,
  `PriceUpdateSummary`, `summarize()` y `buildPriceUpdateUniverse()`, sin
  dependencias de Android, cubiertos por `PriceUpdateTest`.
- `util/PriceUpdater.kt` — la pasada: universo, elección de fuente por
  commodity, backfill de una petición y aislamiento de fallos. Un fallo
  global (consulta rota) también devuelve resumen en vez de romper la UI.
- `viewmodel/CurrencyViewModel.kt` — `updatePrices()` delega en el updater y
  `hasStoredPrices()` decide la visibilidad junto a `usedCurrencies`; no se
  observa la tabla de precios entera (un backfill la reescribe miles de veces).
- `fragment/preferences/PreferenceDataFragment.kt` — botón, snackbar
  indefinido durante la pasada, resumen final y bloqueo de doble ejecución.
- `res/xml/preferences_data.xml` — el botón vive **fuera** de la categoría
  Precios, porque el fragmento la vacía con `removeAll()` al repoblarla.
- `PrefKey.UPDATE_PRICES`, `pref_update_prices_key` y las cadenas
  (`price_update_updated` en plurales, `price_update_without_source`,
  `price_update_failed`, `price_update_nothing`, `progress_updating_prices`).
- Sin cambios de esquema, de preferencias existentes ni de la web.
