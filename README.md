# EduStream

Plataforma académica para publicar y consultar material audiovisual organizado por materia. Los docentes suben y eliminan sus videos y los alumnos los consultan y reproducen, con autenticación real, almacenamiento en AWS y avisos en tiempo real.

**URL pública (producción):** <https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com>

## Integrantes

- Fabián Patricio Gaxiola Valades.
- José Ignacio Dávila Sandoval.

## Código y ramas

La versión actual (backend serverless, sitio desplegado en ECS y WebSocket) está en la rama **`feat/cloud-web-app`**:

```bash
git clone https://github.com/jdavila-sandoval/proyecto-integrador-o2026.git
cd proyecto-integrador-o2026
git checkout feat/cloud-web-app
```

La rama `feat/conectar-front-back` conserva, solo como referencia histórica, la versión anterior con el backend FastAPI en Docker sobre EC2.

Actualización de este documento: 5 de diciembre de 2026.

## Usuarios de prueba

Cuentas de Cognito creadas solo para evaluar el proyecto. Sirven para iniciar sesión en el sitio desplegado y para las pruebas E2E.

| Rol | Grupo de Cognito | Correo | Contraseña |
|---|---|---|---|
| Docente | `docentes` | docente@email.com | `#Password123#` |
| Alumno | `alumnos` | alumno@email.com | `#Password123#` |

## Estado actual

| Componente | Estado |
|---|---|
| Frontend React, TypeScript y Vite | Funcional; desplegado como contenedor Nginx en ECS y expuesto por una HTTP API |
| Autenticación con Cognito (Hosted UI, OIDC) | Funcional |
| Autorización por grupo (`docentes`, `alumnos`) | En el authorizer de API Gateway, en cada Lambda y en las rutas del frontend |
| API REST (stage `dev`) con authorizer de Cognito | Funcional, con integración Lambda proxy |
| 5 funciones Lambda de la API REST (Python) | Funcional; código en [`lambdas/`](lambdas/) |
| DynamoDB: `EduStream_Videos` y `EduStream_Subjects` | Funcional |
| Bucket S3 privado `edustream-videos-storage` (`us-east-1`) | Funcional, con CORS |
| Subida de video (URL POST prefirmada, directo desde el navegador) | Funcional |
| Reproducción (URL GET prefirmada de corta duración) | Funcional |
| Eliminación de videos propios | Funcional (Lambda y botón en el catálogo) |
| Tiempo real: WebSocket API, 3 funciones Lambda y DynamoDB Streams | Funcional; avisos a alumnos y actualización del catálogo |
| Pruebas unitarias e integración continua | 111 pruebas, cobertura total de 96,85 % y CI en verde |
| Despliegue automático del frontend (CD) | GitHub Actions construye y sube la imagen a ECR y actualiza ECS tras cada merge a `main` si pasa CI |
| Pruebas E2E con Playwright | 9 de 9 pasan contra el sitio desplegado (5 de diciembre de 2026) |

### Qué puede hacer cada rol

| Acción | Alumno | Docente |
|---|---|---|
| Iniciar sesión con Cognito | Sí | Sí |
| Ver catálogo y materias | Sí | Sí |
| Ver detalle y reproducir | Sí | Sí |
| Publicar video (metadatos + archivo) | No | Sí |
| Eliminar un video | No | Solo los que creó |
| Recibir aviso cuando se publica un video | Sí | No |

### Endpoints de la API

| Método y ruta | Función Lambda | Acceso | Descripción |
|---|---|---|---|
| `GET /me` | `edustream-me` | Usuario autenticado | Datos del usuario y su rol |
| `GET /subjects` | `edustream-subjects` | Usuario autenticado | Materias disponibles |
| `GET /videos` | `edustream-videos-list` | Usuario autenticado | Catálogo; cada elemento incluye `isOwner` |
| `GET /videos/{video_id}` | `edustream-videos-read` | Usuario autenticado | Detalle de un video |
| `GET /videos/{video_id}/playback` | `edustream-videos-read` | Usuario autenticado | URL prefirmada para reproducir |
| `POST /videos` | `edustream-videos-write` | Grupo `docentes` | Crea el registro (`status: pending`) y devuelve la subida prefirmada |
| `POST /videos/{video_id}/complete` | `edustream-videos-write` | Docente autor | Verifica el objeto en S3 y marca el video como `ready` |
| `DELETE /videos/{video_id}` | `edustream-videos-write` | Docente autor | Elimina el registro y el archivo de S3 |

Los errores de la API tienen la forma `{ "detail": "mensaje" }`. El frontend los maneja en un solo lugar (`src/services/apiClient.ts`): un 401 cierra la sesión local y lleva al inicio de sesión con un aviso, y un 403 muestra un mensaje claro sin perder el estado de la vista. El contrato completo está en [docs/api.md](docs/api.md).

### Modelo de datos

- **`EduStream_Videos`** (clave `video_id`): título, `subject_id`, nombre y código de la materia, unidad, descripción, `visibility`, `owner_sub`, `status` (`pending` o `ready`), `object_key`, `content_type`, `size_bytes` y fechas de creación y actualización.
- **`EduStream_Subjects`** (clave `subject_id`): `name` y `code` de cada materia.
- **`EduStream_Connections`** (clave `connection_id`): `user_sub`, `groups`, `connected_at` y `expires_at` (TTL). Guarda las conexiones WebSocket abiertas.
- **S3**: los archivos se guardan en `videos/{video_id}/original.mp4` (o `.webm`).

## Arquitectura

```mermaid
flowchart LR
    U[Navegador]

    subgraph SITIO[Sitio web]
        H[HTTP API edustream-web]
        A[ALB público]
        E[ECS: Nginx + React]
        H --> A --> E
    end

    subgraph DATOS[API de datos]
        R[REST API edustream-api<br/>stage dev + authorizer Cognito]
        L[5 funciones Lambda]
        R --> L
    end

    subgraph TIEMPO[Tiempo real]
        WS[WebSocket API edustream-ws<br/>authorizer Lambda]
        WL[3 funciones Lambda]
        WS --> WL
    end

    C[Cognito]
    D[(DynamoDB)]
    S[(S3 privado)]

    U -->|HTTPS| H
    U -->|login| C
    U -->|HTTPS + ID token| R
    U -->|wss + ID token| WS
    U -->|URL firmada| S
    L --> D
    L --> S
    D -->|DynamoDB Streams| WL
    WL -->|avisos| WS
```

El sitio y las dos APIs de datos son APIs distintas de API Gateway. La HTTP API solo da HTTPS al contenedor del sitio; las Lambdas atienden la REST API; la WebSocket API mantiene las conexiones de tiempo real. Los archivos de video no pasan por ninguna API: el navegador los sube y los descarga directamente de S3 con URLs prefirmadas.

Más detalle:

- [Arquitectura actual](lambdas/ARQUITECTURA.md): componentes, rutas, seguridad y dónde se configura CORS.
- [Flujos](lambdas/FLUJOS.md): login, catálogo, subida, reproducción y eliminación.
- [Funciones Lambda](lambdas/README.md): rutas, variables de entorno y permisos.
- [Tiempo real](lambdas/WEBSOCKET.md): WebSocket API, funciones, puesta en marcha y limitaciones.

## Tiempo real con WebSocket

Cuando un docente publica un video, los alumnos conectados reciben un aviso sin recargar la página, y al eliminar un video todos los catálogos abiertos se actualizan. El aviso nace del cambio en DynamoDB (DynamoDB Streams), así que las funciones de la API REST no cambian.

### Eventos

| Evento | Dirección | Contenido (`data`) | Quién lo recibe |
|---|---|---|---|
| `video.published` | Servidor a cliente | `id`, `title`, `subject`, `unit`, `uploadedAt` | Alumnos conectados, salvo el autor |
| `video.deleted` | Servidor a cliente | `id` | Todas las conexiones |
| `connection.restored` | Interno del cliente | Sin datos | Las vistas que deben volver a pedir datos tras reconectar |
| `ping` (`{"action":"ping"}`) | Cliente a servidor | Ninguno | Mantiene viva la conexión |

Todo mensaje del servidor tiene la forma `{ "type": "...", "sentAt": "...", "data": { ... } }`. Ejemplo:

```json
{"type": "video.published", "sentAt": "2026-12-04T08:23:57.398Z", "data": {"id": "87de222e-...", "title": "Prueba de WS", "subject": "Tecnologías de Desarrollo en el Cliente", "unit": "Unidad 5", "uploadedAt": "2026-12-04T07:47:02.309Z"}}
```

### Comportamiento del cliente

- Una sola conexión compartida (`src/services/realtimeService.ts`): se abre al iniciar sesión y se cierra al cerrar sesión. El ID token viaja en el query string, porque el navegador no permite cabeceras en un WebSocket.
- Indicador visible en la barra del portal: conectado, conectando, reconectando o desconectado.
- Reconexión automática con espera creciente, de 1 s hasta un máximo de 30 s. Tras reconectar, el catálogo vuelve a pedirse a la API.
- Los listeners se limpian al salir de cada vista, y los avisos se anuncian en una región `aria-live`.
- La URL de la conexión se lee de `VITE_WS_URL`. Si no está definida, el cliente no intenta conectar y el indicador muestra "Desconectado".

## Cómo ejecutar y desplegar

### Frontend en local

```bash
npm install
cp .env.example .env   # completar con los valores reales
npm run dev
```

Variables del frontend (`.env`; ninguna es secreta, pero no se versiona el archivo real):

```env
VITE_COGNITO_AUTHORITY=
VITE_COGNITO_CLIENT_ID=
VITE_COGNITO_REDIRECT_URI=
VITE_COGNITO_LOGOUT_URI=
VITE_COGNITO_DOMAIN=
VITE_API_URL=
VITE_WS_URL=
```

`VITE_API_URL` debe apuntar al stage `dev` de la REST API. `VITE_WS_URL` es la URL `wss://<api-id>.execute-api.us-east-1.amazonaws.com/dev` de la WebSocket API. La URI de redirección y la de cierre de sesión deben estar registradas en el cliente de aplicación de Cognito.

Las Lambdas y el bucket solo permiten por CORS el origen del sitio desplegado. Para probar desde `localhost:5173` contra la API real hay que cambiar temporalmente `ORIGIN` en las funciones y el CORS del bucket.

### Desplegar el frontend (hosting y despliegue automático)

**Hosting elegido y justificación:** El frontend compilado (`dist/`) se sirve con **Nginx 1.27** dentro de un contenedor en **Amazon ECS**, detrás de un ALB y expuesto por una **HTTP API de API Gateway** con HTTPS (`https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com`). Se eligió esta arquitectura para mantener todo el sistema en AWS dentro de las restricciones del entorno académico (AWS Learner Lab), controlar directamente el ruteo SPA (`try_files $uri /index.html;` en [`nginx.conf`](nginx.conf)), la compresión `gzip` y las cabeceras de caché (`no-cache` en `index.html` e `immutable` en `/assets/`).

**Despliegue automático desde `main`:** El workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) ejecuta primero el job `verify` (`npm run lint`, `npm run build` y `npm run test:coverage`). Cuando ocurre un `push`/merge a `main` y `verify` pasa en verde, se ejecuta automáticamente el job `deploy`:

1. Valida que las 7 variables `VITE_*` estén definidas en GitHub (**Settings → Secrets and variables → Actions → Variables**).
2. Autentica con AWS usando **GitHub Secrets** (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` y, en Learner Lab, `AWS_SESSION_TOKEN`).
3. Construye la imagen Docker pasando las variables `VITE_*` como `--build-arg`, la etiqueta con el SHA del commit y `latest`, y la sube al repositorio ECR `edustream-web` (`us-east-1`).
4. Ejecuta `aws ecs update-service --force-new-deployment` sobre el clúster `edustream` y servicio `edustream-web-service-hms2y9h6`, espera a `services-stable` y verifica `GET /health`.

> En AWS Learner Lab las credenciales temporales expiran al terminar cada sesión del laboratorio; antes de hacer merge a `main` conviene renovar los 3 secrets de AWS en GitHub. También es posible relanzar el workflow manualmente desde la pestaña *Actions* (`workflow_dispatch`) sobre `main`.

Si necesitas hacer un despliegue manual desde consola local o CloudShell, los pasos están en [lambdas/RECONSTRUIR-IMAGEN-ECS.md](lambdas/RECONSTRUIR-IMAGEN-ECS.md).

### Desplegar las Lambdas

Cada función está en su carpeta de [`lambdas/`](lambdas/). Se actualiza con `aws lambda update-function-code`, como indica el [README de las funciones](lambdas/README.md). Los recursos del WebSocket (tabla, stream, API y triggers) se crean a mano según [lambdas/WEBSOCKET.md](lambdas/WEBSOCKET.md). Cambiar el código de una Lambda no requiere redesplegar API Gateway.

### Prueba rápida con `curl`

```bash
API="https://<id>.execute-api.us-east-1.amazonaws.com/dev"
TOKEN="<id_token de un docente>"

curl -s "$API/me" -H "Authorization: Bearer $TOKEN"
curl -s "$API/videos" -H "Authorization: Bearer $TOKEN"
curl -i -X DELETE "$API/videos/<video_id>" -H "Authorization: Bearer $TOKEN"
```

El `DELETE` devuelve 200 si eres el autor, 403 si el video es de otro docente o si eres alumno, 404 si no existe y 401 sin token.

### Prueba rápida del WebSocket

```bash
npx wscat -c "wss://<api-id>.execute-api.us-east-1.amazonaws.com/dev?token=<id_token de un alumno>"
```

Con la conexión abierta, publica un video como docente. El alumno debe recibir un `video.published`. Sin token o con uno inválido, la conexión se rechaza.

## Pruebas

### Unitarias y calidad

```bash
npm run lint
npm run build
npm test
npm run test:coverage
```

Hay 111 pruebas unitarias con Vitest y Testing Library, con cobertura total de 96,85 %. La integración continua ejecuta estas comprobaciones en cada push y está en verde.

### Pruebas E2E con Playwright

Las pruebas E2E corren en Chromium contra el **sitio ya desplegado**, no contra un servidor local. Usan los servicios reales: Cognito para el login, la REST API `edustream-api` (stage `dev`), el WebSocket y S3. Hay 9 pruebas y las 9 pasan:

| Archivo | Qué cubre |
|---|---|
| `e2e/access.spec.ts` | Visitante enviado al login; el alumno ve el catálogo sin acciones de docente y no abre la pantalla de subida |
| `e2e/auth.spec.ts` | Credenciales inválidas muestran un error y no dan acceso; tras iniciar sesión se vuelve a la ruta protegida solicitada |
| `e2e/docente.spec.ts` | Botón de nuevo recurso, errores por campo en el formulario vacío y flujo publicar, ver en el catálogo y eliminar |
| `e2e/realtime.spec.ts` | Aviso en tiempo real al alumno cuando el docente publica |

Antes de ejecutarlas:

- Los dos [usuarios de prueba](#usuarios-de-prueba) deben existir en Cognito, cada uno en su grupo.
- `EduStream_Subjects` debe tener al menos una materia, porque la prueba de publicación elige la primera del selector.
- El sitio debe estar desplegado y accesible.

Configuración:

```bash
cp .env.e2e.example .env.e2e
```

Completa `.env.e2e` (no se versiona):

```env
E2E_BASE_URL=https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com
E2E_DOCENTE_EMAIL=docente@email.com
E2E_DOCENTE_PASSWORD=#Password123#
E2E_ALUMNO_EMAIL=alumno@email.com
E2E_ALUMNO_PASSWORD=#Password123#
```

Escribe los valores sin comillas ni comentarios en la misma línea. Las variables ya definidas en el entorno tienen prioridad sobre el archivo.

Ejecución:

```bash
npx playwright install chromium   # solo la primera vez
npm run e2e
```

Para ejecutar un solo archivo, usa un filtro sin barras invertidas, por ejemplo `npx playwright test auth`. La suite usa un solo worker y cada prueba inicia sesión por la pantalla de Cognito. Las pruebas que publican un video usan un título único y lo eliminan al terminar; la de credenciales inválidas usa un usuario inexistente para no bloquear cuentas reales. El informe HTML queda en `playwright-report/`.

Aún no hay E2E de edición de un video, porque la edición no está implementada.

### Rendimiento y accesibilidad (Lighthouse)

Medición en móvil de `/login`, con la mediana de varias corridas (antes y después de las optimizaciones):

| Métrica | Antes | Después |
|---|---|---|
| Rendimiento | 93 | 96 |
| LCP | 3,0 s | 2,8 s |
| CLS | 0 | 0 |
| TBT | 0 ms | 0 ms |
| Accesibilidad | 93 | 100 |

Optimizaciones aplicadas: fuentes sin bloqueo de renderizado, caché y compresión gzip en `nginx.conf`, carga diferida de rutas con `React.lazy`, landmark `main` en el login y mejor contraste del texto secundario (`--muted`). La medición del catálogo con sesión persistente sigue pendiente. Los informes se guardan en `docs/lighthouse/`.

## Fuera de alcance por el momento

Estos puntos no están implementados y no deben presentarse como funcionalidad completa:

- **Control de acceso por `visibility`**: el campo se guarda y se muestra, pero no restringe nada. Un video "Privado para el grupo" lo puede ver cualquier usuario autenticado.
- **Grupos e inscripciones**: no existen grupos de alumnos asignados a un docente; los avisos llegan a todos los alumnos conectados.
- **Avisos persistentes**: un alumno desconectado no recibe lo ocurrido mientras tanto; al reconectar solo ve el catálogo actualizado.
- **Duración y vistas reales**: `duration` (`00:00`) y `views` (`0`) son valores de compatibilidad, no métricas.
- **Edición** de los metadatos de un video.
- **Miniaturas y procesamiento de video**: no hay generación de miniaturas, transcodificación ni cálculo de duración.
- **Limpieza de registros `pending`**: una subida interrumpida deja un registro sin archivo que el catálogo no muestra y que no se elimina automáticamente.
- **Paginación del catálogo**: el listado recorre toda la tabla con `Scan`.
- **Subida de archivos muy grandes**: el límite es de 500 MB con un único POST prefirmado; no hay subida multiparte ni reanudación.
- **Notas privadas, comentarios y búsqueda avanzada**.
- **Alta disponibilidad del sitio**: el servicio de ECS ejecuta una sola tarea.
- **Permisos mínimos**: se usa `LabRole` por las restricciones del entorno académico; en producción se crearían roles con permisos mínimos.
- **Infraestructura como código y despliegue automático de Lambdas**: el frontend sí cuenta con despliegue automático desde `main` (GitHub Actions → ECR → ECS), pero las funciones Lambda y los recursos de AWS se gestionan manualmente.
- **Pruebas de las funciones Lambda**: las pruebas automatizadas cubren el frontend, no el código de las Lambdas.

## Seguridad y limitaciones conocidas

- La autorización ocurre en el servidor: el authorizer de Cognito valida el token y cada Lambda vuelve a comprobar el grupo y, para completar o eliminar un video, que el usuario sea el autor (`owner_sub`). Las comprobaciones del frontend solo mejoran la experiencia.
- El WebSocket se autoriza al conectar: una Lambda valida la firma, el emisor, la audiencia, el tipo y el vencimiento del ID token de Cognito. El token viaja en el query string de la URL; si se activan logs de acceso del stage, no debe registrarse la cadena de consulta.
- El bucket es privado y sin acceso público. Los archivos solo se leen o escriben con URLs prefirmadas de corta duración.
- Las contraseñas de la sección de usuarios de prueba son de cuentas creadas solo para la evaluación. No almacenar credenciales reales, tokens, llaves SSH ni contraseñas personales en Git. No usar variables `VITE_` para secretos.
- El origen del sitio está fijo en tres lugares: la constante `ORIGIN` de cada Lambda, los métodos `OPTIONS` de la API y el CORS del bucket. Si cambia el dominio hay que actualizar los tres y el registro del cliente de Cognito.
- En AWS Learner Lab, las credenciales y los recursos pueden reiniciarse al terminar la sesión. Tras reiniciar el laboratorio, comprobar que la tarea de ECS sigue activa y que el trigger de DynamoDB Streams de `edustream-ws-notify` sigue habilitado.

## Documentación adicional

- [Arquitectura actual](lambdas/ARQUITECTURA.md)
- [Flujos](lambdas/FLUJOS.md)
- [Tiempo real (WebSocket)](lambdas/WEBSOCKET.md)
- [Reconstruir la imagen del frontend en ECS](lambdas/RECONSTRUIR-IMAGEN-ECS.md)
- [Funciones Lambda](lambdas/README.md)
- [Modelo de datos](docs/modelo-datos.md)
- [API](docs/api.md)
- [Despliegue y pruebas](docs/despliegue.md)
- [Pendientes](docs/pendientes.md)

Los documentos de `docs/` se actualizaron el 5 de diciembre de 2026 al estado serverless actual.
