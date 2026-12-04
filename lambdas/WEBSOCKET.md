# Notificaciones en tiempo real (WebSocket)

Cuando un docente publica un video, los alumnos conectados reciben un aviso sin recargar la página. Cuando se elimina un video, todos los clientes conectados actualizan su lista.

## Arquitectura

```mermaid
flowchart LR
    N[Navegador] -->|wss + token| W[WebSocket API edustream-ws]
    W -->|REQUEST authorizer| A[edustream-ws-authorizer]
    W -->|connect / disconnect| C[edustream-ws-connection]
    C --> T[(EduStream_Connections)]
    V[(EduStream_Videos)] -->|DynamoDB Streams| X[edustream-ws-notify]
    X --> T
    X -->|post_to_connection| W
```

La función de escritura de videos no cambia. El aviso nace del cambio en la tabla: cuando un registro pasa de `pending` a `ready` se publica `video.published`, y cuando se borra un registro `ready` se publica `video.deleted`.

## Funciones

| Función | Disparador | Qué hace |
|---|---|---|
| `edustream-ws-authorizer` | Ruta `$connect` (authorizer tipo REQUEST) | Valida el ID token de Cognito (firma RS256, emisor, audiencia, tipo y vencimiento) y pasa `sub` y `groups` a la conexión |
| `edustream-ws-connection` | Rutas `$connect`, `$disconnect` y `$default` | Guarda y borra la conexión en `EduStream_Connections` |
| `edustream-ws-notify` | DynamoDB Streams de `EduStream_Videos` | Construye el evento y lo envía a las conexiones destino |

Todas usan Python 3.12 y el handler `lambda_function.lambda_handler`. No necesitan librerías externas.

## Variables de entorno

| Función | Variable | Valor |
|---|---|---|
| `edustream-ws-authorizer` | `USER_POOL_ID` | ID del user pool de Cognito (por ejemplo `us-east-1_XXXXXXXXX`) |
| `edustream-ws-authorizer` | `CLIENT_ID` | ID del app client de Cognito (el mismo de `VITE_COGNITO_CLIENT_ID`) |
| `edustream-ws-connection` | `CONNECTIONS_TABLE` | `EduStream_Connections` |
| `edustream-ws-notify` | `CONNECTIONS_TABLE` | `EduStream_Connections` |
| `edustream-ws-notify` | `WS_ENDPOINT` | `https://<api-id>.execute-api.us-east-1.amazonaws.com/dev`, con `https` (no `wss`) y sin `/@connections` al final |

Si `WS_ENDPOINT` no está definido, `edustream-ws-notify` no envía nada y no falla.

## Puesta en marcha

1. **Tabla de conexiones**: en DynamoDB crea `EduStream_Connections` con clave de partición `connection_id` (String). Activa TTL sobre el atributo `expires_at`.
2. **Streams**: en `EduStream_Videos`, activa DynamoDB Streams con el tipo de vista *Nuevas y antiguas imágenes*.
3. **Lambdas**: crea las tres funciones (Python 3.12, rol `LabRole`), sube el código de cada carpeta y define las variables de la tabla anterior. Falta `WS_ENDPOINT`, que se define en el paso 5.
4. **WebSocket API**: en API Gateway crea una API WebSocket llamada `edustream-ws` con la expresión de selección de ruta `request.body.action`.
   - Authorizer: en *Authorizers* crea `edustream-ws-authorizer` de tipo Lambda (REQUEST) que apunte a la función del mismo nombre, con fuente de identidad de tipo *Query string* y clave `token` (`route.request.querystring.token`). En las APIs WebSocket no existe la opción de caché del authorizer, así que no hay nada que desactivar.
   - Ruta `$connect`: integración Lambda con `edustream-ws-connection`. En *Route request settings*, elige el authorizer anterior en *Authorization*.
   - Rutas `$disconnect` y `$default`: integración Lambda con `edustream-ws-connection`.
   - Crea el stage `dev` con despliegue automático. La URL del cliente será `wss://<api-id>.execute-api.us-east-1.amazonaws.com/dev`.
5. **Endpoint**: define `WS_ENDPOINT` en `edustream-ws-notify` con la URL `https://...` del mismo stage, sin `/@connections`.
6. **Disparador**: en `edustream-ws-notify` añade como trigger el stream de `EduStream_Videos`, con posición inicial *Latest*, tamaño de lote 10 y la casilla *Activate trigger* marcada. Comprueba que su estado sea *Enabled*.
7. **Permisos de `LabRole`**: debe poder usar `execute-api:ManageConnections` sobre la API y leer el stream de DynamoDB. Comprueba esto si `edustream-ws-notify` registra `AccessDenied`.
8. **Frontend**: reconstruye la imagen con `--build-arg VITE_WS_URL=wss://<api-id>.execute-api.us-east-1.amazonaws.com/dev`, además de los argumentos habituales.

## Eventos

| Evento | Dirección | Contenido (`data`) | Quién lo recibe |
|---|---|---|---|
| `video.published` | Servidor a cliente | `id`, `title`, `subject`, `unit`, `uploadedAt` | Alumnos conectados, salvo el autor |
| `video.deleted` | Servidor a cliente | `id` | Todas las conexiones |
| `connection.restored` | Interno del cliente | Sin datos | Los componentes que deben volver a pedir datos tras reconectar |
| `ping` (`{"action":"ping"}`) | Cliente a servidor | Ninguno | Mantiene viva la conexión; la ruta `$default` no responde |

Todo mensaje del servidor tiene la forma `{ "type": "...", "sentAt": "...", "data": { ... } }`.

## Comportamiento del cliente

- Una sola conexión compartida: se abre al iniciar sesión y se cierra al cerrar sesión.
- Indicador visible: conectado, conectando, reconectando o desconectado.
- Reconexión automática con espera creciente, de 1 s hasta un máximo de 30 s. En cada intento se usa el ID token vigente.
- Tras reconectar, el catálogo vuelve a pedirse a la API, de modo que los avisos perdidos no dejan la lista desactualizada.
- Los avisos se anuncian en una región `aria-live`.

## Probar

```bash
npx wscat -c "wss://<api-id>.execute-api.us-east-1.amazonaws.com/dev?token=<ID_TOKEN>"
```

Usa el token de un **alumno**: el servidor no envía `video.published` al autor ni a los docentes. Con la conexión abierta, publica un video como docente desde otra sesión. Sin token, o con un token inválido, la conexión se rechaza con 403.

## Si no llega nada

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| `wscat` conecta pero no llega ningún aviso y `edustream-ws-notify` no se invoca | El trigger de DynamoDB Streams falta o está deshabilitado | En la función, *Configuración* y *Disparadores*: el estado debe ser *Enabled*. Por CLI: `aws lambda list-event-source-mappings --function-name edustream-ws-notify` |
| La función se invoca y registra "Notificaciones enviadas: 0" | No hay alumnos conectados, o el token es del autor o de un docente | En `EduStream_Connections`, el campo `groups` de la conexión debe contener `alumnos` |
| "WS_ENDPOINT no está configurado" | Falta la variable o tiene otro nombre | Define `WS_ENDPOINT` con la URL `https://...` sin `/@connections` |
| `AccessDenied` o `ForbiddenException` | Falta `execute-api:ManageConnections` | Permisos del rol de la función |
| 403 al conectar con un token válido | El authorizer no está asignado a `$connect`, o la Lambda no tiene permiso de invocación | *Route request settings* de `$connect` y el log de `edustream-ws-authorizer` |
| El indicador de la web siempre dice "Desconectado" | La imagen se construyó sin `VITE_WS_URL` | Reconstruye la imagen con `--build-arg VITE_WS_URL=...` |

Si el trigger estuvo deshabilitado, al activarlo procesa los cambios acumulados del stream (se conservan hasta 24 horas), así que pueden llegar de golpe avisos antiguos, incluidos videos que ya se eliminaron.

## Limitaciones conocidas

- Los avisos no se guardan: un alumno desconectado no recibe lo que ocurrió mientras tanto, solo ve el catálogo actualizado al volver.
- El token viaja en el query string porque el navegador no permite cabeceras en un WebSocket. Si activas logs de acceso del stage, evita registrar la cadena de consulta.
- API Gateway corta las conexiones a las 2 horas. El cliente se reconecta solo.
- El envío recorre la tabla de conexiones con `Scan`, suficiente para el tamaño del proyecto.
- Los avisos llegan a todos los alumnos conectados, no a un grupo.
