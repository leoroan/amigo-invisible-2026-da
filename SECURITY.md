# Auditoría de seguridad — Amigo Invisible

- **Fecha:** 2026-11-06
- **Rango:** Código fuente (`js/*.js`, `sql/schema.sql`, vistas HTML)
- **Metodología:** revisión estática del frontend y del backend Supabase (RLS, RPCs, Storage).

> ⚠️ Este repositorio es un juego de "amigo invisible": el secreto de **quién le regala a quién** es lo más sensible. Todos los hallazgos están orientados a proteger ese secreto y a eliminar credenciales expuestas.

## Resumen de hallazgos

| Severidad | ID | Hallazgo | Estado |
|---|---|---|---|
| 🔴 Crítico | SEC-01 | `public.reveal_event()` expone **todas** las asignaciones de un evento a cualquier usuario autenticado. | Pendiente |
| 🔴 Crítico | SEC-02 | `js/config.js` contenía la clave de API de Supabase **commiteada** en el historial de git. | Pendiente (rotar clave + limpiar historial) |
| 🟠 Alta | SEC-03 | `event.html` muestra el revelado completo a **todos** los miembros, no solo al creador. | Pendiente |
| 🟠 Alta | SEC-04 | Bucket `wishlist-images`: `wishlist_image_public_read` (lectura pública) + `wishlist_image_authenticated_upload` sin restricción de carpeta. | Pendiente |
| 🟡 Media | SEC-05 | `escapeHtml` no escapa comillas (`"`/`'`). | Pendiente |
| 🟡 Media | SEC-06 | `schema.sql` repite definiciones de funciones RPC por revisiones anteriores. | Mantenimiento |
| 🔵 Baja | SEC-07 | `shares_event_with()` expuesta a autenticados (enumeración de pertenencia). | Opcional |

## Detalle por hallazgo

### SEC-01 — Reveal expone todas las asignaciones (crítico)

**Ubicación:** `sql/schema.sql` → `public.reveal_event()`, y `js/draw.js` + `js/events.js` → `getMyAssignment()` / `revealEvent()`.

**Descripción:** La función `reveal_event()` está declarada `SECURITY DEFINER` y autorizada para `authenticated`. Devuelve el listado completo `giver → receiver` de un evento sin validar que el llamador sea miembro ni filtrar por quién corresponde.

**Impacto:** Cualquier usuario registrado (incluso uno que no pertenece al evento, o que solo conoce el `id`) puede llamar a `reveal_event(event_id)` y ver quién le regala a quién a **todos** los participantes. Rompe el secreto del sorteo.

**Corrección:**
- Restringir: `auth.uid()` debe ser miembro del evento, o `created_by` para ver todo.
- El creador ve el listado completo; los miembros solo ven su propia asignación (usando `get_my_assignment`).
- Solo ejecutar una vez transcurrido `event_datetime`.

Pseudocódigo:
```sql
if auth.uid() is null → error;
if !miembro y auth.uid() <> created_by → error "No tenés acceso";
if now() < event_datetime → error "Aún no ocurrió";
if creador → retornar todas las asignaciones;
else → retornar solo (giver_id = auth.uid() or receiver_id = auth.uid());
```

Luego adaptar `event.html` para que el creador vea la tabla completa y los miembros solo su propia asignación.

### SEC-02 — Clave de Supabase versionada (crítico)

**Ubicación:** `js/config.js` (líneas 1–2).

**Descripción:** El archivo `config.js` cargó `SUPABASE_URL` y `SUPABASE_ANON_KEY` (valor real) y está **rastreado** por git, a pesar de que `.gitignore` ya incluye la regla `js/config.js`.

**Impacto:** Cualquier persona con acceso al repositorio (o a su historial) posee una clave válida para el proyecto Supabase.

**Corrección:**
1. Rotar la clave en Supabase (Configuración > API).
2. Quitar `js/config.js` del control de versiones: `git rm --cached js/config.js`.
3. Limpiar el historial (reescribir commits) o crear un repositorio limpio.
4. Usar variables de entorno en el despliegue; **nunca** commitear `config.js`.

### SEC-03 — Reveal completo a todos los miembros (alta)

**Ubicación:** `js/event.html` → `setupDrawUI()` / `fetchReveal()`.

**Descripción:** Cuando `event_datetime` ya pasó, `event.html` muestra el panel de revelado y carga `fetchReveal(eventId)`, que internamente invoca a `reveal_event()` (ver SEC-01). Por lo tanto, **todos** los miembros del evento ven quién le regala a quién.

**Impacto:** El secreto del sorteo se difunde a todos los participantes una vez pasada la fecha del encuentro.



### SEC-04 — Storage `wishlist-images` poco seguro (alta)

**Ubicación:** `sql/schema.sql` → líneas 523–532.

**Descripción:**
- `wishlist_image_public_read` (lectura a `public`): cualquier actor no autenticado puede descargar cualquier archivo del bucket `wishlist-images`.
- `wishlist_image_authenticated_upload` solo valida `bucket_id = 'wishlist-images'`, sin verificar `auth.uid() = foldername(name)[1]`. Cualquier usuario autenticado puede escribir en cualquier ruta del bucket.

**Impacto:** Si alguien obtiene las URLs de las imágenes (por un error de RLS o un dump), puede descargarlos sin autenticación. Además, un usuario malintencionado puede subir archivos arbitrarios a ubicaciones no propias del propio usuario.

**Corrección:**
- Remover/quitar `wishlist_image_public_read`, o restringir `select` a `authenticated`.
- Añadir a `wishlist_image_authenticated_upload` la validación `auth.uid()::text = (storage.foldername(name))[1]` (igual que `avatar_authenticated_upload`).

### SEC-05 — `escapeHtml` no escapa comillas (media)

**Ubicación:** `js/ui.js` y `js/wishlist.js` (función `escapeHtml`).

**Descripción:** Construye HTML con `textContent → innerHTML`; escapa `&`, `<`, `>` pero **no** `"` ni `'`. En contextos de atributo puede permitir inyección de atributos/etiquetas.

**Impacto:** Actualmente no es explotable en las plantillas existentes porque `<`/`>` se escapan. Es una base frágil: si en el futuro se inserta una cadena sin escapar `<`/`>` en un atributo, se abre la vía a XSS.

**Corrección:** Subir comillas en `escapeHtml`:
```javascript
div.textContent = String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
```

### SEC-06 — Funciones RPC duplicadas (media)

**Ubicación:** `sql/schema.sql` (secciones 6 y 8).

**Descripción:** El archivo tiene múltiples definiciones `create or replace function` para `create_event`, `join_event`, `cancel_draw`, `get_my_assignment`, `reveal_event`, `run_draw`. Como comparten nombre y firma, la última reemplaza a las anteriores, pero el archivo está "mezclado" por revisiones sucesivas.

**Impacto:** Riesgo de incoherencia si el schema se aplica parcialmente, dificultad de mantenimiento y auditoría.

**Corrección:** Unificar cada función en una sola definición (la última y más reciente) y eliminar las versiones obsoletas.

### SEC-07 — `shares_event_with()` enumerable (baja)

**Ubicación:** `sql/schema.sql` → `public.shares_event_with()`.

**Descripción:** Función `SECURITY DEFINER, stable, language sql` autorizada para `authenticated`. Permite saber si dos usuarios comparten un evento.

**Impacto:** Permite enumerar pertenencia entre usuarios (quién es "amigo de quién" a nivel de eventos). Bajo riesgo, pero se puede omitir si no se usa en el frontend.

**Corrección (opcional):** restringir el uso o eliminarla si no se consume en el cliente.


## Prioridad inmediata

1. **SEC-01:** Corregir `reveal_event()` (seguridad del juego). 
2. **SEC-02:** Rotar clave de Supabase y retirar `js/config.js` del control de versiones. 
3. **SEC-04:** Revisar políticas de Storage (`wishlist-images`). 
4. **SEC-03:** Alinear `event.html` con el comportamiento corregido. 

## Nota sobre el repositorio

El `.gitignore` ya incluye `js/config.js`, pero el archivo **está versionado** (aparece en `git ls-files`). El paso 2 de SEC-02 es obligatorio: sin limpiar el historial, la clave sigue expuesta.

## Correcciones pendientes aplicadas en este repo

- ✅ Se creó este informe (`SECURITY.md`) y se añadió una sección al `README.md` con los hallazgos.
- ⏳ Faltan correcciones en `sql/schema.sql` (`reveal_event`, políticas de Storage) y en `js/event.html` (restricción por rol).
- ⏳ Faltan acciones operativas: rotar la clave de Supabase y limpiar el historial de `js/config.js`.

**Corrección:** Reutilizar el acceso al RPC corregido de SEC-01; el creador ve la tabla completa, los demás solo su propia asignación.