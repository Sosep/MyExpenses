# Todo: precios de fondos y valores con Twelve Data

Spec: `SPEC-precios-twelve-data.md` · Plan: `tasks/twelve-data-precios/plan.md`

- [x] T1. Interfaz Retrofit `TwelveData` y DTOs; `NetworkModule` y constructor del servicio
- [x] T2. `getRate` con ISIN/symbol, conversión con Frankfurter y `status:"error"`
- [x] T3. Espaciado (7,5 s) y reintento único en 429
- [x] T4. `getTimeSeries` convertida con arrastre y sin filas parciales
- [x] T5. Clave en preferencias, visibilidad y `BuildConfig` del alive-test
- [x] T6. Relevancia: Twelve Data sólo para activos no FIAT
- [x] T7. Tests con falsos de `TwelveData` y `Frankfurter` (9 casos)
- [x] T8. Docs (`AGENTS.md`, spec implementada) y verificación completa
