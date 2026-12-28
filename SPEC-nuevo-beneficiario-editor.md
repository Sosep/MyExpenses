# SPEC: Crear beneficiarios nuevos desde el editor de transacciones/transferencias

Cambio independiente, posterior al desglose de presupuesto por rango
(`SPEC-desglose-presupuesto-rango.md`).

## Intención

En la web, el campo **Beneficiario** de los editores (transacción simple,
transferencia y partes de split) solo permite elegir entre los beneficiarios
que ya existen: si escribes un nombre nuevo, el selector lo descarta. En la
app Android se puede escribir un beneficiario nuevo y queda creado al guardar
la operación. Queremos lo mismo en la web.

## Objetivos

- Poder escribir en Beneficiario un nombre que no exista y crear la
  operación con él. El beneficiario se crea **solo como parte de guardar** la
  transacción, transferencia o split; nunca al seleccionarlo, ni si se cancela
  o se cierra el editor.
- Si el nombre ya existe (nombre exacto, recortado), se reutiliza el
  beneficiario en vez de duplicarlo.
- Funciona al crear, al editar y al copiar, en los tres editores: transacción
  simple, transferencia y partes de split (incluido el beneficiario principal
  del split).
- El beneficiario nuevo aparece en el resto de selectores y filtros sin
  recargar la página.
- Endpoint nuevo en el servidor, cubierto con test JVM y por el mock.

## No objetivos

- No se añade la gestión completa de beneficiarios (editar, borrar, IBAN,
  corto, padre): `PUT/DELETE /payees` siguen pendientes y Datos no gana
  pestaña de Beneficiarios.
- No se toca la app Android: el servidor delega en sus reglas de `db2`.
- No cambian los demás selectores (categoría, método, etiqueta): siguen
  ofreciendo solo valores existentes.

## Anti-objetivos (fracaso aunque funcione)

- Dejar beneficiarios huérfanos porque el usuario escribió un nombre y luego
  canceló el editor.
- Duplicar un beneficiario con el mismo nombre.
- Crear el beneficiario antes de tiempo (al elegir "Crear «X»") aunque luego
  no se guarde la operación.

## Enfoque

### Servidor — `POST /api/v1/payees`

- Cuerpo `{ "name": "..." }`: obligatorio; se recorta y un nombre vacío es
  `422 validation_failed` con el campo señalado.
- Semántica buscar-o-crear, como `Repository.requireParty(name)` de la app:
  `findParty(name)` por nombre exacto recortado (`KEY_PAYEE_NAME = ?`, como
  `RepositoryParty.kt`) y, si no existe, `createParty(name)`. Según el
  repositorio, la lógica vive en la app; `:webui` solo la expone.
- Respuesta `PayeeDto` (`{ "id", "name" }`): `201` con `Location` si se ha
  creado y `200` si ya existía.
- `ApiRoutesTest`: alta nueva, reutilización de un nombre existente (mismo
  id, sin duplicar), nombre vacío o solo espacios (`422`).

### SPA — campo Beneficiario

- `SearchSelect` admite un modo de texto libre que **solo** usa Beneficiario:
  mientras se escribe, si el texto no coincide exactamente con una opción de
  la lista, esta ofrece al final una opción **Crear «Nombre»** (y si no hay
  coincidencias, es la única opción). Elegirla deja el nombre **pendiente**
  en el editor (sin id todavía) y el campo muestra el nombre.
- Al guardar el formulario, antes de llamar a los endpoints de creación o
  edición: se resuelven los nombres pendientes con `POST /payees`, se
  deduplican por nombre y se usa el `id` devuelto como `payeeId` de la
  operación (o de cada parte). Cancelar o cerrar el editor no hace ninguna
  llamada.
- Si falla la creación del beneficiario, la operación no se guarda: se
  muestra el error en el editor y el nombre se conserva para reintentar.
- Nombre vacío o solo espacios equivale a "Ninguno" (`payeeId: null`).
- Tras guardar se invalida la caché de referencias (beneficiarios) para que
  el nuevo aparezca ya en listas, filtros y otros editores.
- Aplica igual al editar y al copiar: si se cambia el beneficiario por uno
  nuevo, se resuelve al guardar.
- Textos nuevos por Lingui, con el español rellenado.

## Casos límite

- Nombre que coincide con uno existente pero con espacios o distinto uso de
  mayúsculas: la comparación del servidor es por nombre recortado exacto,
  como en la app; el selector ofrece el existente cuando el texto coincide.
- El mismo nombre nuevo en varias partes de un split: una sola llamada de
  creación y el mismo id para todas.
- Copia de una transacción con beneficiario pendiente de crear (modo copia):
  igual que al crear.

## Mock y QA

- El mock implementa `POST /api/v1/payees` en memoria con la misma semántica
  buscar-o-crear y responde en `/payees` el beneficiario creado.
- QA visual con el mock en 1440×900 y 390×844, ambos temas e idiomas: crear
  transacción, transferencia y split con beneficiario nuevo; cancelar y
  comprobar que no se crea; nombre existente y comprobar que no se duplica.
- QA en el móvil: un beneficiario creado desde la web aparece en la app
  Android (misma base de datos) y la operación se ve igual que una creada en
  Android.

## Docs (mismo commit)

- `webui/API.md`: `POST /payees` con su semántica y el estado de los demás
  métodos de Beneficiarios (siguen pendientes).
- `webui/webapp/README.md` y el estado actual de `AGENTS.md`.
