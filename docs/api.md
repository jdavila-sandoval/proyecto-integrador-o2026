# API — EduStream

Actualizado el 4 de diciembre de 2026.

## Alcance

REST API Regional `edustream-api` (id `i08xd81pvb`, stage `dev`, `us-east-1`) con integración Lambda proxy y authorizer de Cognito. Sustituye al backend FastAPI en EC2 con VPC Link y ALB interno, que solo se conserva en la rama histórica `feat/conectar-front-back`.

URL base (sin barra final):

```text
https://i08xd81pvb.execute-api.us-east-1.amazonaws.com/dev
```

## Autenticación

Toda ruta exige la cabecera `Authorization: Bearer <ID token de Cognito>`. Debe ser el ID token (`token_use = id`), no el access token. Los roles salen del claim `cognito:groups` (`docentes` o `alumnos`). Sin token válido, API Gateway responde 401.

## Endpoints

| Método y ruta | Función | Acceso |
|---|---|---|
| `GET /me` | `edustream-me` | Usuario autenticado |
| `GET /subjects` | `edustream-subjects` | Usuario autenticado |
| `GET /videos` | `edustream-videos-list` | Usuario autenticado |
| `GET /videos/{video_id}` | `edustream-videos-read` | Usuario autenticado |
| `GET /videos/{video_id}/playback` | `edustream-videos-read` | Usuario autenticado |
| `POST /videos` | `edustream-videos-write` | Grupo `docentes` |
| `POST /videos/{video_id}/complete` | `edustream-videos-write` | Docente autor |
| `DELETE /videos/{video_id}` | `edustream-videos-write` | Docente autor |

Cada ruta tiene además un `OPTIONS` de tipo `MOCK` para el preflight de CORS.

## Publicar un video

1. `POST /videos` con los metadatos. Crea el registro con `status: pending` y devuelve una subida prefirmada.
2. El navegador sube el archivo directamente a S3 con esa subida (formulario POST, válida 15 minutos).
3. `POST /videos/{video_id}/complete` verifica que el objeto exista en S3 y marca el video como `ready`.

Cuerpo de `POST /videos`:

| Campo | Regla |
|---|---|
| `title` | Obligatorio, hasta 200 caracteres |
| `subject_id` | Obligatorio, hasta 100 caracteres; debe existir en `EduStream_Subjects` |
| `unit` | Obligatorio, hasta 100 caracteres |
| `description` | Obligatorio, hasta 5000 caracteres |
| `visibility` | `campus` o `group`; `campus` si se omite |
| `content_type` | `video/mp4` o `video/webm` |
| `size_bytes` | Entero entre 1 y 524 288 000 (500 MB) |

Los textos se recortan y no admiten cadenas vacías. La respuesta es `201` con el recurso y el objeto `upload` de la subida prefirmada.

## Forma del recurso

`id`, `title`, `subject`, `code`, `unit`, `description`, `visibility`, `duration`, `uploadedAt` (ISO 8601 UTC), `views`, `thumbnailClass` y `status` (`pending` o `ready`). `duration` (`00:00`) y `views` (`0`) son valores de compatibilidad, no mediciones. En el listado cada elemento incluye además `isOwner`.

## Errores

Todos tienen la forma `{ "detail": "mensaje" }`.

| Código | Cuándo |
|---|---|
| 401 | Sin token, token vencido o que no es un ID token |
| 403 | Usuario sin grupo `docentes`, o docente que no es autor del video |
| 404 | El video no existe |
| 409 | El archivo aún no se subió, el estado cambió o el video no admite archivo |
| 422 | Cuerpo inválido, materia inexistente, tipo o tamaño de archivo no permitido |
| 500 | Error interno de la función |
| 503 | Falla al acceder a DynamoDB o S3 |

## CORS

Solo se permite el origen del sitio desplegado, fijo en la constante `ORIGIN` de cada Lambda, en los `OPTIONS` de la API y en el CORS del bucket S3. Las respuestas anuncian `GET,POST,DELETE,OPTIONS`.

## Límites conocidos

- No existe edición de metadatos (`PATCH` o `PUT`).
- `GET /videos` usa `Scan` sin paginar ni filtrar por materia.
- `visibility` se guarda pero no restringe el acceso.
- Una subida interrumpida deja un registro `pending` sin archivo.

Más detalle: [lambdas/ARQUITECTURA.md](../lambdas/ARQUITECTURA.md), [lambdas/FLUJOS.md](../lambdas/FLUJOS.md) y [lambdas/README.md](../lambdas/README.md).
