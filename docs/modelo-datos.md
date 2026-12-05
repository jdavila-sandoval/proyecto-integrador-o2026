# Modelo de datos — EduStream

Actualizado el 4 de diciembre de 2026.

## Tablas

| Tabla | Clave primaria | Uso |
|---|---|---|
| `EduStream_Videos` | `video_id` (String) | Metadatos de videos |
| `EduStream_Subjects` | `subject_id` (String) | Materias |
| `EduStream_Connections` | `connection_id` (String) | Conexiones WebSocket abiertas, con TTL en `expires_at` |

DynamoDB no tiene columnas fijas: las Lambdas validan los atributos al escribir.

## EduStream_Videos

| Atributo | Descripción |
|---|---|
| `video_id` | UUID generado por la Lambda |
| `title` y `title_normalized` | Título visible y versión sin acentos, en minúsculas |
| `subject_id`, `subject_name`, `code` | Materia, copiados de `EduStream_Subjects` al crear |
| `unit` y `description` | Unidad y descripción |
| `visibility` | `campus` o `group`; solo metadato, no restringe el acceso |
| `owner_sub` | `sub` de Cognito del docente autor |
| `status` | `pending` al crear y `ready` cuando el archivo está verificado en S3 |
| `object_key` | Ruta del archivo en S3, `videos/{video_id}/original.mp4` o `.webm` |
| `content_type` y `size_bytes` | Tipo y tamaño del archivo; `size_bytes` es numérico y se actualiza con el tamaño real al completar |
| `created_at` y `updated_at` | Fechas UTC en ISO 8601 |
| `thumbnail_class` | Clase visual de compatibilidad con el cliente |

## EduStream_Subjects

Atributos `subject_id`, `name` y `code`. Al crear un video, la Lambda rechaza con 422 un `subject_id` que no exista.

## EduStream_Connections

Atributos `connection_id`, `user_sub`, `groups`, `connected_at` y `expires_at` (TTL). Guarda las conexiones del WebSocket para enviar avisos.

## Archivos en S3

Bucket privado `edustream-videos-storage`. Los archivos solo se leen y escriben con URLs prefirmadas de corta duración.

## Respuesta de la API

| Almacenado | Respuesta |
|---|---|
| `video_id` | `id` |
| `subject_name` | `subject` |
| `created_at` | `uploadedAt` |
| `thumbnail_class` | `thumbnailClass` |
| `status` | `status` |

Se agregan `duration` (`00:00`) y `views` (`0`) como valores fijos de compatibilidad.

## Patrones de acceso y límites

- Detalle por ID: `GetItem` por `video_id`.
- Catálogo: `Scan` sin paginar. Es aceptable para un conjunto académico pequeño.
- `SubjectIndex` (GSI por `subject_id` y `created_at`) estaba previsto para consultar por materia, pero las Lambdas actuales no lo usan.
- Un registro `pending` sin archivo, por una subida interrumpida, no se limpia automáticamente.
- No se guardan secretos en las tablas.
