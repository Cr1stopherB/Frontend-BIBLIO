# BITACORA_OPENCODE.md

> Bitácora de continuidad del frontend **BiblioNexus**.
> Última actualización: **2026-11-30**.

## 1. Estado inicial encontrado

- Proyecto **React 19 + TypeScript + Vite 8**.
- Autenticación con **AWS Cognito** vía `react-oidc-context` (`src/main.tsx`).
- No usa una librería de rutas (React Router, etc.). La navegación se resuelve con estado (`activeTab`), `window.history.pushState` y el evento `popstate`.
- Los estilos son objetos inline centralizados en `src/theme.ts` (tema oscuro slate/indigo). No se agregó ninguna librería CSS nueva.
- **No existía** `BITACORA_OPENCODE.md` antes de este turno.
- Se encontró trabajo previo sin commitear para estas vistas (`src/pages/SimularCompra.tsx`, `src/pages/LogsCompras.tsx`, cambios en `src/App.tsx`, `src/config.ts`, `src/theme.ts` y `vercel.json`). Se revisó, se completó y se ajustó sin duplicar componentes ni reescribir las vistas existentes.

## 2. Archivos creados / modificados

| Archivo | Estado | Propósito |
| --- | --- | --- |
| `src/pages/SimularCompra.tsx` | Creado | Formulario para publicar una compra de prueba en Kafka a través del BFF. |
| `src/pages/LogsCompras.tsx` | Creado | Consulta y tabla dinámica de los registros de compras en DynamoDB. |
| `src/App.tsx` | Modificado | Nuevas rutas/vistas, enlaces en el sidebar y montaje de los componentes. |
| `src/theme.ts` | Creado (extraído) | Estilos compartidos que antes vivían dentro de `App.tsx`, más estilos de las vistas de compras. |
| `src/config.ts` | Modificado | URL base única del BFF reutilizada por catálogo y compras. |
| `vercel.json` | Creado | Rewrite SPA para que `/simular-compra` y `/logs-compras` funcionen al recargar en producción. |
| `BITACORA_OPENCODE.md` | Creado | Este documento de continuidad. |

### Detalle de cambios en `src/App.tsx`

- Se agregó el tipo `View = "catalogo" | "agregar" | "simular-compra" | "logs-compras"`.
- Se agregaron `VIEW_PATHS`, `VIEW_TITLES` y `viewFromPath()`.
- `navigate(view)` actualiza el estado y la URL con `pushState`.
- Se escucha `popstate` para que los botones atrás/adelante del navegador funcionen.
- En el sidebar se agregó la sección **Compras** con:
  - **Simular Compra** → `/simular-compra`
  - **Logs DynamoDB** → `/logs-compras`
- El botón **Actualizar** del catálogo ahora solo aparece en la vista Catálogo.
- Se mantuvo intacta la lógica existente de catálogo, agregar libro, health check, informe y roles de Cognito.

## 3. Rutas y vistas

| Ruta | Vista | Componente |
| --- | --- | --- |
| `/simular-compra` | Simular Compra | `src/pages/SimularCompra.tsx` |
| `/logs-compras` | Logs DynamoDB | `src/pages/LogsCompras.tsx` |

Ambas rutas se pueden abrir directamente en desarrollo (Vite hace fallback a `index.html`) y en Vercel gracias a `vercel.json`:

```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```

## 4. Endpoints del BFF consumidos

### Configuración de la URL base

`src/config.ts`:

```ts
const ENV_BASE_URL =
  import.meta.env.VITE_URL_BASE_BFF ??
  import.meta.env.VITE_API_URL;

export const API_BASE_URL =
  ENV_BASE_URL ?? "https://7vndo5ubd6.execute-api.us-east-1.amazonaws.com";
```

- Se reutiliza `VITE_API_URL`, la misma variable que ya usaba el catálogo.
- `VITE_URL_BASE_BFF` queda como alias opcional.
- Si no hay `.env`, se usa la URL por defecto que ya tenía `App.tsx`.
- **Nota de continuidad:** el antiguo `src/config.ts` apuntaba a `https://jsmyy5o0id...`, distinto de la URL que usaba `App.tsx` (`https://7vndo5ubd6...`). Se unificó en esta última. Confirmar con backend cuál es la correcta si hubiera cambiado.

Todas las llamadas usan `fetch` y los mismos headers del resto de la app:

```ts
{
  "Content-Type": "application/json",
  "x-api-secret": "HolaMundo123",
  "Authorization": "Bearer <id_token o access_token>" // solo si hay sesión
}
```

### `POST /api/compras/test`

Consumido por **Simular Compra**:

```http
POST ${API_BASE_URL}/api/compras/test
Content-Type: application/json

{
  "compraId": "CMP-1733000000000",
  "producto": "Clean Code",
  "usuario": "cristopher",
  "monto": 25000
}
```

- `compraId` se autogenera como `"CMP-" + Date.now()` y es editable (botón **Regenerar**).
- `usuario` inicia con `"cristopher"`.
- `monto` se valida como número mayor a 0 antes de enviar.
- El libro/producto tiene sugerencias con `<datalist>`: Clean Code, Spring Boot en Acción, Arquitectura Cloud Native, El Quijote, Cien Años de Soledad y Design Patterns.
- Respuesta exitosa (cualquier `2xx`): notificación **“Evento enviado a Kafka correctamente.”**
- Error HTTP o de red: notificación roja con el detalle devuelto por el BFF.
- Tras el éxito se limpian producto y monto, y se genera un nuevo `compraId`.

### `GET /api/compras/logs`

Consumido por **Logs DynamoDB** al montar y con el botón **Actualizar Logs**:

```http
GET ${API_BASE_URL}/api/compras/logs
```

- La vista tolera respuestas como arreglo directo o envueltas en `logs`, `items`, `Items`, `data`, `registros`, `records`, `result`, `results`, `compras` o `body`.
- Aplana un nivel objetos anidados habituales (`evento`, `payload`, `body`, `data`, `detalle`, `registro`), incluido el caso en que vengan como string JSON.
- Las columnas se generan dinámicamente con la unión de campos de todos los registros; se priorizan `compraId`, `id`, `producto`, `usuario`, `monto` y fechas.
- Los registros se ordenan del más reciente al más antiguo cuando existe un campo de fecha/timestamp reconocible (`fecha`, `timestamp`, `createdAt`, `created_at`, `date`, etc.).
- Fechas y montos se formatean con `es-CL`.
- Estados manejados:
  - Carga: **“Cargando logs desde DynamoDB...”**
  - Vacío: **“No hay registros en DynamoDB todavía...”**
  - Error: alerta roja con el detalle y opción de reintentar con **Actualizar Logs**.

## 5. Cómo probar en local

1. Instalar dependencias:

   ```bash
   npm install
   ```

2. (Opcional) Crear `.env.local` en la raíz si se quiere apuntar a otro BFF:

   ```env
   VITE_API_URL=https://<tu-bff>.execute-api.us-east-1.amazonaws.com
   # o bien:
   # VITE_URL_BASE_BFF=https://<tu-bff>.execute-api.us-east-1.amazonaws.com
   ```

3. Levantar el frontend:

   ```bash
   npm run dev
   ```

4. Abrir `http://localhost:5173`, iniciar sesión con Cognito y usar el sidebar:
   - **Compras → Simular Compra**: completar libro, usuario, monto e ID; enviar y verificar la notificación verde.
   - **Compras → Logs DynamoDB**: la tabla carga automáticamente; usar **Actualizar Logs** después de enviar una compra.

5. También se puede entrar directo a:
   - `http://localhost:5173/simular-compra`
   - `http://localhost:5173/logs-compras`

6. Pruebas manuales del BFF (sin token de Cognito; si el endpoint exige `Authorization`, hacerlo desde la app):

   ```bash
   curl -X POST "$BFF/api/compras/test" \
     -H "Content-Type: application/json" \
     -H "x-api-secret: HolaMundo123" \
     -d '{"compraId":"CMP-1733000000000","producto":"Clean Code","usuario":"cristopher","monto":25000}'

   curl "$BFF/api/compras/logs" \
     -H "x-api-secret: HolaMundo123"
   ```

7. Build de producción:

   ```bash
   npm run build
   npm run preview
   ```

## 6. Verificación realizada en este turno

- `npm run build` → **OK** (`tsc -b` + `vite build`).
- `npm run lint` → **sin errores**; quedan 2 advertencias `react(set-state-in-effect)` preexistentes en `App.tsx` y `LogsCompras.tsx` (carga inicial de datos en efectos, patrón ya usado por el proyecto).
- `npm run preview` + `curl` a `/simular-compra` y `/logs-compras` → **HTTP 200 `text/html`**, confirmando el fallback SPA.

## 7. Pendientes / notas para el siguiente turno

- Confirmar el contrato real de `GET /api/compras/logs` con el BFF. El adaptador es tolerante, pero si DynamoDB devuelve otro formato habría que ajustar `normalizarLogs()`.
- No se implementó paginación, límite ni filtros de logs; si la tabla crece, conviene agregar `limit`/`nextToken`.
- No hay pruebas automatizadas para estas vistas.
- Si el BFF exige token de Cognito para `GET /api/compras/logs`, la app ya lo envía cuando hay sesión; para `curl` habría que agregar el header `Authorization`.
- Las variables `VITE_*` se incrustan en el build: si se cambia la URL del BFF en Vercel, hay que redeployar.
- Verificar CORS del API Gateway para los orígenes de desarrollo y producción.
- El botón **Actualizar** del catálogo se ocultó en las vistas de compras para no mezclar acciones; la lógica del catálogo no se modificó.

## 8. Ajuste de layout (2026-11-30)

Cambios exclusivamente visuales, sin tocar lógica, rutas, llamadas a API ni componentes funcionales:

- `src/index.css` se reescribió con el reset global (`*, *::before, *::after` → `box-sizing: border-box`) y fondo oscuro `#0b1120` para `html`, `body` y `#root` (`margin: 0`, `padding: 0`, `width: 100%`, `min-height: 100vh`).
- `src/main.tsx` ahora importa `./index.css` (antes el CSS existente no se estaba cargando, por eso el navegador aplicaba el margen blanco por defecto de `body`).
- `src/theme.ts`:
  - `main`: `flex: 1`, `minWidth: 0`, `width: 100%`, `maxWidth: 1400`, `padding: 32px`, `boxSizing: border-box`.
  - `shell`: `width: 100%`.
  - `topbar`: `width: 100%`.
  - `card`: `width: 100%` y `boxSizing: border-box`.
  - `tableScroll`: `width/maxWidth: 100%` y scroll horizontal interno.
- `src/pages/SimularCompra.tsx`: se quitó el `maxWidth: 760` de la tarjeta para que use el ancho del contenedor principal.
- Verificación: `npm run build` OK y `npm run lint` sin errores (mismas 2 advertencias preexistentes).

### Ajuste fino del mismo día

- `src/theme.ts`: nuevo estilo `loginCard` (`width: 100%`, `maxWidth: 420`, `margin: 0`) y `center` con `width: 100%`, `padding: 24` y `boxSizing: border-box` para centrar vertical y horizontalmente las vistas de autenticación.
- `src/App.tsx`: las tarjetas de carga de sesión, error de autenticación e **Iniciar sesión** usan `{ ...s.card, ...s.loginCard }`.
- `src/App.tsx`: se eliminó el `maxWidth: 600` de la tarjeta **Registrar un Nuevo Libro**.
- La tarjeta de **Simular Compra** ya no tenía límite de ancho, por lo que ambos formularios ocupan el 100% del contenedor principal y se alinean con el encabezado y el panel de administrador.
- Las tablas de **Catálogo** y **Logs DynamoDB** conservan su ancho completo y el fondo oscuro global sin bordes blancos.
