# Amigo Invisible - Secret Santa App

Aplicación web estática para organizar intercambios de regalos tipo "amigo invisible" en eventos de diciembre. Soporta múltiples eventos independientes y simultáneos.

## Stack técnico

- **Frontend:** HTML + CSS + JavaScript vanilla (módulos ES, sin bundler)
- **UI:** Bootstrap 5 (CDN) + Bootstrap Icons (CDN)
- **Estilos:** `/css/styles.css` (sin estilos inline)
- **Backend:** Supabase (Auth, Postgres, Storage, RLS, RPC)
- **Hosting:** GitHub Pages

## Estructura de archivos

```
/├── index.html              # Redirección compatible al inicio
├── register.html           # Redirección compatible al registro
├── join.html               # Redirección compatible a Mis eventos
├── profile.html            # Redirección compatible al perfil
├── create-event.html       # Redirección compatible a Crear evento
├── event.html              # Redirección compatible al detalle
├── wishlist.html           # Redirección compatible a la wishlist
├── index/
│   ├── index.html
│   ├── index.js
│   └── index.css
├── register/
│   ├── index.html
│   ├── register.js
│   └── register.css
├── join/
│   ├── index.html
│   ├── join.js
│   └── join.css
├── profile/
│   ├── index.html
│   ├── profile.js
│   └── profile.css
├── create-event/
│   ├── index.html
│   ├── create-event.js
│   └── create-event.css
├── event/
│   ├── index.html
│   ├── event.js
│   └── event.css
├── wishlist/
│   ├── index.html
│   ├── wishlist.js
│   └── wishlist.css
├── css/
│   └── styles.css          # Estilos compartidos importados por cada página
├── js/
│   ├── config.js           # Config Supabase (URL + ANON_KEY)
│   ├── supabase-client.js  # Cliente Supabase
│   ├── auth.js             # Login/registro/logout/perfil
│   ├── events.js           # Eventos (crear, unirse, listar, detalle)
│   ├── wishlist.js         # Wishlist CRUD
│   ├── draw.js             # Sorteo + reveal
│   └── ui.js               # Toasts, helpers
├── sql/
│   └── schema.sql          # Schema SQL completo
├── .gitignore
└── README.md
```

## 1. Crear el proyecto en Supabase

1. Ve a [supabase.com](https://supabase.com) y crea una cuenta.
2. Crea un nuevo proyecto.
3. En el Editor SQL, ejecuta el contenido de `sql/schema.sql`.
4. Ve a Configuración > API y copia:
   - **Project URL** → `SUPABASE_URL`
   - **Project API Key** (anon/public) → `SUPABASE_ANON_KEY`

## 2. Configurar `config.js`

Edita `/js/config.js` y reemplaza los valores:

```javascript
export const SUPABASE_URL = 'https://tu-proyecto.supabase.co';
export const SUPABASE_ANON_KEY = 'tu-anon-key-aquí';
```

⚠️ **Nunca expongas la `SERVICE_ROLE_KEY` en el frontend.** Solo se usa la `ANON_KEY`.

## 3. Ejecutar `schema.sql`

1. En el panel de Supabase, ve a **SQL Editor**.
2. Copia todo el contenido de `sql/schema.sql`.
3. Haz clic en **Run**.

Esto creará tablas, índices, RLS, triggers, funciones RPC y buckets de Storage.

## 4. Desplegar en GitHub Pages

1. Sube este repositorio a GitHub.
2. Ve a **Settings > Pages**.
3. En **Build and deployment > Source**, selecciona **Deploy from a branch**.
4. Elige la rama `main` y la carpeta `/ (root)`.
5. Haz clic en **Save**.
6. Tu sitio estará disponible en `https://tu-usuario.github.io/amigo-invisible-2026/`.

Opcional: Agrega `config.js` a `.gitignore` si no quieres subir credenciales al repositorio.

## 5. Flujo de prueba (3 usuarios)

### Usuario A (creador)
1. Regístrate en `/register/` (email, password, nombre, apellido).
2. Inicia sesión.
3. Crea un evento en `/create-event/`.
4. Copia el código del evento generado.

### Usuario B
1. Regístrate con otro email.
2. Inicia sesión.
3. En `/join/`, usa "Unirme con código" e ingresa el código de A.
4. Carga 2-3 items en su wishlist en `/profile/`.

### Usuario C (opcional)
1. Repite los pasos de Usuario B.

### Sorteo
1. Usuario A vuelve al detalle del evento en `/event/?id=<uuid>`.
2. Hace clic en "Ejecutar sorteo".
3. Todos los participantes ven "Le regalás a X" con enlace a la wishlist del receiver.
4. Nadie ve quién le regala a sí mismo.

### Reveal
1. Configura el `event_datetime` en el pasado para probar el reveal.
2. Todos ven el panel "Quién le regaló a quién".

## Reglas de seguridad implementadas

- **RLS activado** en todas las tablas.
- **Profiles:** Solo visible para miembros de eventos compartidos o el propio perfil.
- **Events:** Solo miembros pueden ver; solo creador puede editar/eliminar.
- **Event members:** Solo el propio usuario puede insertarse; creador puede eliminar miembros.
- **Wishlist:** Dueño ve todo; giver ve la wishlist de su receiver.
- **Assignments:** Giver ve su assignment; receiver ve quién le regala solo después de `event_datetime`.
- **Assignments INSERT/UPDATE/DELETE:** Bloqueado desde cliente, solo vía RPC `SECURITY DEFINER`.

## Diseño para el agente diseñador

### Paleta de colores

```css
--ai-primary: #dc2626;       /* Rojo principal */
--ai-primary-dark: #b91c1c;  /* Rojo oscuro */
--ai-secondary: #15803d;     /* Verde principal */
--ai-secondary-dark: #14532d;/* Verde oscuro */
--ai-accent: #f59e0b;        /* Ámbar */
--ai-bg: #f8fafc;            /* Fondo claro */
--ai-card-bg: #ffffff;       /* Fondo de tarjetas */
--ai-text: #0f172a;          /* Texto principal */
--ai-text-muted: #64748b;    /* Texto secundario */
--ai-border: #e2e8f0;        /* Bordes */
```

### Componentes clave

- **Cards de eventos:** `.card-event` con header, body y footer.
- **Badge de código:** `.event-code-badge` - código destacado y copiable.
- **Panel de asignación:** `.assignment-panel` - muestra a quién le toca regalar.
- **Panel de reveal:** `.reveal-panel` con tabla de asignaciones.
- **Miembros:** `.member-card` con avatar y nombre.
- **Wishlist items:** `.wishlist-item-card` con imagen, nombre, descripción y valor.
- **Toasts:** Notificaciones de éxito/error en esquina superior derecha.
- **Skeleton:** Cargas con efecto shimmer.

### Páginas para diseñar

1. **Inicio (`/index/`):** Hero con gradiente rojo, formulario de login, enlace a registro.
2. **Login:** Formulario con email y contraseña, validación HTML5.
3. **Recuperar contraseña / Magic Link:** Usar el flujo nativo de Supabase Auth (`resetPasswordForEmail`).
4. **Dashboard (`/join/`):** Lista de eventos, botón unirse con código, botón crear evento.
5. **Perfil (`/profile/`):** Editar nombre, apellido, alias, avatar, gestionar wishlist.

### Cómo editar estilos

Todos los estilos personalizados están en `/css/styles.css`. Usa las variables CSS definidas en `:root` para mantener consistencia. No uses estilos inline (`style="..."`).

### Iconos

Se usan Bootstrap Icons (`bi-*`). Ejemplos: `bi-gift`, `bi-person`, `bi-calendar`, `bi-shuffle`, `bi-lock-unlock`, `bi-box-arrow-right`.

## Auditoría de seguridad

**Fecha:** 2026-11-06. Detalle completo en `SECURITY.md`.

| Severidad | Hallazgo | Estado |
|---|---|---|
| 🔴 Crítica | `public.reveal_event()` devuelve **todas** las asignaciones a cualquier usuario autenticado (rompe el secreto del sorteo). | Pendiente |
| 🔴 Crítica | `js/config.js` via la clave de API de Supabase **commiteada** en el historial. | Pendiente (rotar clave + limpiar historial git) |
| 🟠 Alta | `/event/` muestra el **revelado completo** a todos los miembros, no solo al creador. | Pendiente |
| 🟠 Alta | Bucket `wishlist-images`: lectura pública y escritura sin restricción de carpeta. | Pendiente |
| 🟡 Media | `escapeHtml` no escapa comillas (`"`/`'`). | Pendiente |
| 🟡 Media | `schema.sql` repite definiciones de funciones RPC por revisiones anteriores. | Mantenimiento |
| 🔵 Baja | `shares_event_with()` enumerable para usuarios autenticados. | Opcional |

### Pendientes prioritarias

1. Corregir `public.reveal_event()` (membresía + rol + ventana de tiempo).
2. Rotar la clave de Supabase y retirar `js/config.js` del control de versiones.
3. Revisar políticas de Storage (`wishlist-images`).
4. Alinear `/event/` con el rol del creador vs. miembro.

> El `.gitignore` ya incluye `js/config.js`, pero el archivo **está versionado** (aparece en `git ls-files`); por eso el paso 2 es obligatorio.

### Reveal (actualización por la auditoría)

1. Configura el `event_datetime` en el pasado para probar el reveal.
2. **Pendiente:** el revelado se mostrará solo al creador; los miembros verán su propia asignación. Ver `SECURITY.md`.
