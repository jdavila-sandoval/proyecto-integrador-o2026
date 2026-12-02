# Arquitectura actual de EduStream

Documento de referencia de lo que está desplegado en AWS (región `us-east-1`).

## Diagrama general

```mermaid
flowchart LR
    U[Navegador]

    subgraph SITIO[Sitio web]
        H[HTTP API edustream-web<br/>wnzgo4a0wi]
        A[ALB público<br/>edustream-web-alb]
        E[ECS servicio edustream-web<br/>Nginx + React]
        H -->|HTTP_PROXY| A --> E
    end

    subgraph DATOS[API de datos]
        R[REST API edustream-api<br/>i08xd81pvb, stage dev]
        Z[Authorizer Cognito]
        L1[edustream-videos-list]
        L2[edustream-videos-read]
        L3[edustream-videos-write]
        L4[edustream-me]
        L5[edustream-subjects]
        R --> Z
        R --> L1 & L2 & L3 & L4 & L5
    end

    C[Cognito<br/>grupos docentes / alumnos]
    D[(DynamoDB<br/>EduStream_Videos<br/>EduStream_Subjects)]
    S[(S3<br/>edustream-videos-storage)]

    U -->|HTTPS| H
    U -->|login| C
    U -->|HTTPS + ID token| R
    U -->|URL firmada| S
    L1 & L2 & L3 & L5 --> D
    L2 & L3 --> S
```

## Componentes

| Componente | Recurso | Función |
|---|---|---|
| HTTP API | `edustream-web` (`wnzgo4a0wi`) | Da HTTPS al sitio y reenvía todo al ALB público |
| Balanceador público | `edustream-web-alb` y target group `edustream-tg-web` | Reparte tráfico hacia el contenedor del sitio |
| ECS | Clúster `edustream`, servicio `edustream-web-service-hms2y9h6` | Ejecuta el contenedor `web` (Nginx 1.27, puerto 80) |
| ECR | Repositorio `edustream-web`, etiqueta `latest` | Imagen del frontend compilado con Vite |
| REST API | `edustream-api` (`i08xd81pvb`), stage `dev` | Rutas de datos con integración Lambda proxy |
| Cognito | User pool con grupos `docentes` y `alumnos` | Login y roles; el ID token incluye los grupos |
| Lambda | 5 funciones en Python | Lógica de negocio |
| DynamoDB | `EduStream_Videos` (clave `video_id`), `EduStream_Subjects` (clave `subject_id`) | Metadatos |
| S3 | `edustream-videos-storage` | Archivos de video (bucket privado) |

## Rutas de la API de datos

| Ruta | Función | Acceso |
|---|---|---|
| `GET /videos` | `edustream-videos-list` | Usuario autenticado |
| `GET /videos/{video_id}` | `edustream-videos-read` | Usuario autenticado |
| `GET /videos/{video_id}/playback` | `edustream-videos-read` | Usuario autenticado |
| `POST /videos` | `edustream-videos-write` | Grupo `docentes` |
| `POST /videos/{video_id}/complete` | `edustream-videos-write` | Docente, solo el autor |
| `DELETE /videos/{video_id}` | `edustream-videos-write` | Docente, solo el autor |
| `GET /me` | `edustream-me` | Usuario autenticado |
| `GET /subjects` | `edustream-subjects` | Usuario autenticado |

Cada ruta tiene además un método `OPTIONS` de tipo `MOCK` para el preflight de CORS.

## Seguridad

1. **API Gateway**: el authorizer de Cognito valida el token antes de invocar la Lambda. Sin token válido, responde 401.
2. **Lambda**: cada función vuelve a comprobar `sub` y `token_use = id`. Las de escritura exigen el grupo `docentes`, y completar o eliminar exige además que `owner_sub` coincida con el `sub` del token.
3. **S3**: el bucket es privado. Subir y reproducir solo es posible con URLs firmadas de corta duración (15 minutos).
4. **Interfaz**: el botón de eliminar solo aparece si la API devuelve `isOwner = true`. Es una comodidad, no una protección.

## Dónde está configurado el origen CORS

El origen del frontend (`https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com`) debe coincidir en tres sitios:

1. La constante `ORIGIN` de cada Lambda.
2. Los métodos `OPTIONS` y las Gateway responses de la REST API.
3. La configuración CORS del bucket S3.

Si cambia el dominio del sitio, hay que actualizar los tres, además del `REDIRECT_URI` de Cognito y el valor de `VITE_COGNITO_*` al reconstruir la imagen.

## Límites conocidos

- `visibility` no restringe el acceso.
- Duración y vistas son valores fijos.
- El listado usa `Scan` sin paginar.
- Una subida fallida deja un registro `pending` que se limpia a mano.
- Solo hay una tarea ECS, sin redundancia.
- Despliegue manual, sin CI/CD ni infraestructura como código.
