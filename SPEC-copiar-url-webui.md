# Spec: Copiar URL del servidor web al portapapeles — V1

## Objective
Facilitar el acceso al servidor web desde el navegador: cuando el servidor está
en marcha, añadir una fila **Copiar URL** en `Web User Interface`, justo debajo
de la fila actual de inicio/parada y justo encima de la preferencia de
contraseña. Al pulsarla se copia el enlace completo (`http(s)://IP:puerto`) al
portapapeles para pegarlo en el navegador.

## Current Behavior
- En `PreferenceActivity > Web User Interface`, `preferences_web_ui.xml` tiene
  este orden:
  1. `PrefKey.UI_WEB` (`Start`/`Stop`): arranca el servidor si está parado y lo
     detiene si está en marcha; con el servidor activo su `summary` es la URL
     (`http://IP:9000` o `https://...`).
  2. Contraseña (`SimplePasswordPreference`).
  3. `https`.
  4. Ayuda.
- La URL también aparece en la notificación en primer plano, que tiene acción
  `Stop`.

## New Behavior
- Se añade una **nueva preferencia** entre `PrefKey.UI_WEB` y la contraseña,
  solo visible cuando el servidor está activo (`serverAddress != null` /
  `serverIsRunning`). Cuando el servidor está parado, la fila desaparece.
- La fila nueva:
  - Título: `Copiar URL` / `Copy URL`.
  - `summary`: texto de ayuda localizado, p. ej. `Copia el enlace al
    portapapeles` / `Copies the link to the clipboard`.
  - Al pulsarla copia `serverAddress` al portapapeles mediante el
    `copyToClipboard` de `BaseActivity` y **no** detiene el servidor.
  - Feedback: en Android 13+ lo muestra el sistema; en versiones anteriores se
    mantiene el snackbar `Texto copiado: <url>`.
  - Si no hay IP activa y la dirección no empieza por `http://`/`https://`
    (`Listening on port …`), no se copia texto inválido: se muestra un aviso y
    el servidor sigue funcionando.
- La fila existente `PrefKey.UI_WEB` **no cambia**: sigue titulada
  `Start`/`Stop`, sigue mostrando la URL en su `summary` y su toque sigue
  arrancando o deteniendo el servidor como hasta ahora.
- La acción `Stop` de la notificación no cambia.
- Textos nuevos en `values/strings.xml` y `values-es/strings.xml` (y fallback
  inglés para el resto de locales).

## Tech Stack
Kotlin, AndroidX Preference (`PreferenceFragmentCompat`), `BaseActivity.copyToClipboard`
(`ClipboardManager`), recurso dinámico `:webui`.

## Commands
- Compilar app: `docker compose run --rm android-build :myExpenses:compileExternDebugKotlin`
- Tests app: `docker compose run --rm android-build :myExpenses:testExternDebugUnitTest`
- Lint: `docker compose run --rm android-build :myExpenses:ktlintCheck`
- APK release: `BUILD_VARIANT=release docker compose run --rm android-build`

## Project Structure
- `myExpenses/src/main/java/org/totschnig/myexpenses/fragment/preferences/PreferencesWebUiFragment.kt`
- `myExpenses/src/main/java/org/totschnig/myexpenses/activity/BaseActivity.kt` (`copyToClipboard`)
- `myExpenses/src/main/res/xml/preferences_web_ui.xml`
- `myExpenses/src/main/res/values/strings.xml`, `values-es/strings.xml`
- Tests de `:myExpenses` (helper puro si se extrae) y documentación `AGENTS.md`

## Code Style
Mantener el patrón actual de `PreferencesWebUiFragment` con `repeatOnLifecycle`,
`requirePreference<Preference>` y `preferenceActivity`; extraer a una función
pura pequeña la comprobación de URL copiable (`http://` / `https://`) si
facilita el test. Copy visible con recursos string; no hardcodear textos.

## Testing Strategy
- Test unitario del helper puro que distingue una URL copiable (`http://…` /
  `https://…`) de texto no copiable.
- Verificación manual en dispositivo/emulador con la APK release:
  1. Servidor parado: la fila `Copiar URL` no aparece; `Start` arranca como
     siempre.
  2. Servidor en marcha: `Start/Stop` sigue deteniendo el servidor; debajo
     aparece `Copiar URL`, encima de `Contraseña`.
  3. Pulsar `Copiar URL` copia exactamente la URL y el servidor sigue activo.
  4. Pegar la URL en el navegador abre la interfaz web.
  5. Android antiguo muestra snackbar; Android 13+ muestra confirmación del
     sistema.
  6. ES/EN y tema claro/oscuro sin regresiones.

## Boundaries
- Always: reutilizar `copyToClipboard`; conservar intacta la fila `Start/Stop`
  y la notificación; añadir strings ES/EN; ejecutar tests/lint y actualizar
  `AGENTS.md`.
- Ask first: cambiar la notificación, cambiar la fila `Start/Stop` o cambiar el
  formato de la URL.
- Never: detener el servidor al copiar; copiar una URL falsa/incompleta;
  exponer la contraseña en logs o en el portapapeles.

## Success Criteria
- Con el servidor activo aparece la nueva fila `Copiar URL` entre `Start/Stop`
  y la contraseña; con el servidor parado está oculta.
- Pulsar `Copiar URL` copia el enlace completo y el servidor permanece activo;
  la fila `Start/Stop` existente sigue funcionando igual que antes.
- Al pegar el enlace copiado en el navegador se abre la interfaz web.
- Compilación, tests y lint pasan; textos en ES/EN correctos.

## Out of Scope (Deferred)
- Copiar desde la notificación o abrir directamente el navegador al pulsarla.
- Códigos QR o compartir el enlace.
- Cambios en el servidor web o en la API.

## Open Questions
- Ninguna. Se añade la fila nueva sin modificar la existente.
