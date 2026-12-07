# Funciones Lambda de EduStream

Cada carpeta contiene una función de AWS Lambda (Python) detrás de la API REST `edustream-api` (stage `dev`). Todas usan integración Lambda proxy y el authorizer de Cognito.

| Función | Rutas | Quién puede usarla |
|---|---|---|
| `edustream-videos-list` | `GET /videos` | Usuario autenticado |
| `edustream-videos-read` | `GET /videos/{video_id}`, `GET /videos/{video_id}/playback` | Usuario autenticado |
| `edustream-videos-write` | `POST /videos`, `POST /videos/{video_id}/complete`, `DELETE /videos/{video_id}` | Grupo `docentes`; completar y eliminar, solo el autor |
| `edustream-me` | `GET /me` | Usuario autenticado |
| `edustream-subjects` | `GET /subjects` | Usuario autenticado |

## Variables de entorno

| Variable | Valor por defecto | Usada por |
|---|---|---|
| `DYNAMODB_TABLE` | `EduStream_Videos` | list, read, write |
| `SUBJECTS_TABLE` | `EduStream_Subjects` | subjects, write |
| `VIDEOS_BUCKET` | `edustream-videos-storage` | read, write |
| `MAX_UPLOAD_BYTES` | 500 MB | write |

## Permisos necesarios (LabRole)

- DynamoDB: `GetItem`, `PutItem`, `UpdateItem`, `DeleteItem` y `Scan` sobre las dos tablas.
- S3: `PutObject`, `GetObject` y `DeleteObject` sobre el bucket de videos.

## CORS

El origen del frontend (`https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com`) está fijo en la constante `ORIGIN` de cada función. También debe coincidir con los métodos `OPTIONS` de API Gateway y con el CORS del bucket S3.

## Desplegar un cambio

```bash
cd lambdas/edustream-videos-write
zip -r ../write.zip .
aws lambda update-function-code \
  --function-name edustream-videos-write \
  --zip-file fileb://../write.zip \
  --region us-east-1
```

Cambiar el código de una Lambda no requiere redesplegar API Gateway. Eso solo hace falta al cambiar rutas, métodos o integraciones. El handler de cada función es `lambda_function.lambda_handler`; verifica que coincida con la configuración en AWS.
