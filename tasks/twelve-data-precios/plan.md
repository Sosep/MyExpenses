# Plan: precios de fondos y valores con Twelve Data (delta)

Spec: `SPEC-precios-twelve-data.md` (aprobada). Base: `SPEC-actualizar-precios-datos.md`.

## Enfoque

Un proveedor más dentro del sistema que ya existe, sin tocar el botón de Datos
ni el esquema. El trabajo está en `ExchangeRateService` (ramas y conversión),
en la configuración de la clave y en el filtro por tipo de activo.

## Orden y dependencias

```
T1 interfaz/DTO ─┬─> T2 getRate ─┬─> T3 espaciado ─> T4 serie ─┬─> T7 tests
                 │              │                              │
                 └─> T5 clave ──┴──────────────────────────────┴─> T8 docs
T6 relevancia no-FIAT (independiente, toca handler/updater)
```

Sin T1 no compila nada; T2–T4 son secuenciales (misma rama del servicio);
T5 y T6 se pueden hacer después de T1 en cualquier orden; T7 y T8 al final.

## Tareas

### T1. Interfaz Retrofit y DTOs
- Interfaz `TwelveData` (`eod`, `time_series`) con `isin`/`symbol` opcionales,
  `apikey` obligatorio; DTOs `@Keep` con campos anulables (los errores llegan
  sin `close`/`currency`).
- `NetworkModule.provideTwelveData` + nuevo argumento en `provideExchangeRateService`.
- **Aceptación:** compila y el servicio recibe la dependencia.
- **Verify:** `:myExpenses:compileExternDebugKotlin`.
- **Files:** `retrofit/TwelveData.kt`, `di/NetworkModule.kt`, `retrofit/ExchangeRateService.kt`.

### T2. `getRate` con ISIN y conversión
- Objeto `TwelveData : SourceWithApiKey` (`prefKey`, `host`, `extractError` con
  `message`).
- Elegir `isin`/`symbol` por patrón de ISIN; si `currency != symbol`, multiplicar
  por Frankfurter (extraer un helper de la rama Frankfurter existente).
- `status:"error"` → `IOException(message)`; sin clave → `MissingApiKeyException`.
- **Aceptación:** mismo currency → `close`; distinto → `close × fx`; error → sin escritura.
- **Verify:** tests de T7.
- **Files:** `retrofit/ExchangeRateService.kt`.

### T3. Espaciado y 429
- `withTwelveDataSlot`: un `Mutex` y 7,5 s mínimos entre llamadas (8 créditos/min).
- `HttpException` 429 → esperar `Retry-After` (o 60 s) y reintentar una vez.
- **Aceptación:** dos llamadas seguidas no se solapan; el 429 no deja el par a medias.
- **Files:** `retrofit/ExchangeRateService.kt`.

### T4. `getTimeSeries` con conversión y sin filas parciales
- Pedir la serie diaria, ordenar por fecha y convertir cada `close` con el FX de
  su fecha; arrastre del último día disponible dentro del rango.
- Sólo con fuentes con series: `hasTimeSeriesRequest = true`.
- **Aceptación:** serie convertida; si una fecha no tiene FX ni arrastre, se
  lanza excepción y no se devuelve lista parcial.
- **Files:** `retrofit/ExchangeRateService.kt`.

### T5. Clave y preferencias
- `PrefKey.TWELVE_DATA_API_KEY`, `keys.xml`, `EditTextPreference` oculto,
  resumen del host y visibilidad en `PreferenceDataFragment`
  (incluir TwelveData en los arrays de OpenExchangeRates/CoinAPI).
- `BuildConfig.TWELVE_DATA_API_KEY` para el alive-test.
- **Aceptación:** aparece en la lista de fuentes; la clave sólo se muestra si
  está seleccionada; guardarla y cambiarla funciona.
- **Files:** `preference/PrefKey.kt`, `res/values/keys.xml`,
  `res/xml/preferences_data.xml`, `fragment/preferences/PreferenceDataFragment.kt`,
  `build.gradle`.

### T6. Relevancia por tipo de activo
- `relevantSources(commodity)` no ofrece Twelve Data para `CommodityType.FIAT`.
- La preferencia por commodity (`automaticExchangeRateDownload_<code>`) deja de
  aplicarse si apunta a Twelve Data y el activo es FIAT.
- **Aceptación:** FIAT no la ofrece; `SECURITY`/`CRYPTO`/`COMMODITY` sí.
- **Files:** `util/ExchangeRateHandler.kt`, `util/PriceUpdater.kt`.

### T7. Tests
- Falsos de `TwelveData` y `Frankfurter` capturando argumentos.
- Casos: ISIN→`isin`, ticker→`symbol`; mismo currency; conversión; serie con
  arrastre; hueco sin FX; `status:"error"`; sin lista parcial.
- **Verify:** `:myExpenses:testExternDebugUnitTest --tests "*TwelveData*"`.
- **Files:** `src/test/.../retrofit/TwelveDataPricingTest.kt`.

### T8. Documentación y verificación
- `AGENTS.md` (estado actual), spec marcada como implementada.
- `compileExternDebugKotlin`, tests nuevos, `ktlintCheck` (regenerar baseline
  si el desplazamiento lo exige) y build de release.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| La divisa de cotización no está en Frankfurter | Fallo explícito del par; nunca se guarda sin convertir |
| `status:"error"` con HTTP 200 | Comprobar `status`, no el código HTTP |
| Cupo 8/min | 7,5 s entre llamadas; pasada de 10 activos ≈ 75 s con snackbar indefinido |
| `ExchangeRateApi.values` alimenta el selector de fuentes | Verificar que `configuredSources` sigue en Frankfurter por defecto |
| Un ticker ambiguo resuelve a otro listado | Fuera de alcance V1; se documenta el mapeo como V2 |
| OER sigue con su mensaje engañoso si se elige para el fondo | Fuera de alcance; delta aparte |

## Verificación final

1. Compilación y tests en Docker.
2. QA en dispositivo con clave real: `IE00BD0NCM55` descarga precio e
   histórico; un activo sin cotización falla sin escribir; una divisa FIAT no
   ofrece Twelve Data; precio `USER` del mismo día intacto; doble pasada no
   duplica.
