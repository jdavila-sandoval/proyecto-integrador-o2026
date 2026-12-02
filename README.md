# EduStream

Plataforma académica para publicar y consultar material audiovisual organizado por materia. Los docentes suben y eliminan sus videos y los alumnos los consultan y reproducen, con autenticación real y almacenamiento en AWS.

## Integrantes

- Fabián Patricio Gaxiola Valades.
- José Ignacio Dávila Sandoval.

## Código y ramas

La versión actual (backend serverless y sitio desplegado en ECS) está en la rama **`feat/cloud-web-app`**:

```bash
git clone https://github.com/jdavila-sandoval/proyecto-integrador-o2026.git
cd proyecto-integrador-o2026
git checkout feat/cloud-web-app
```

La rama `feat/conectar-front-back` conserva, solo como referencia histórica, la versión anterior con el backend FastAPI en Docker sobre EC2.

Actualización de este documento: 2 de diciembre de 2026.

## Estado actual

| Componente | Estado |
|---|---|
| Frontend React, TypeScript y Vite | Funcional; desplegado como contenedor Nginx en ECS y expuesto por una HTTP API |
| Autenticación con Cognito (Hosted UI, OIDC) | Funcional |
| Autorización por grupo (`docentes`, `alumnos`) | En el authorizer de API Gateway, en cada Lambda y en las rutas del frontend |
| API REST (stage `dev`) con authorizer de Cognito | Funcional, con integración Lambda proxy |
| 5 funciones Lambda (Python) | Funcional; código en [`lambdas/`](lambdas/) |
| DynamoDB: `EduStream_Videos` y `EduStream_Subjects` | Funcional |
| Bucket S3 privado `edustream-videos-storage` (`us-east-1`) | Funcional, con CORS |
| Subida de video (URL POST prefirmada, directo desde el navegador) | Funcional |
| Reproducción (URL GET prefirmada de corta duración) | Funcional |
| Eliminación de videos propios | Implementada (Lambda y botón en el catálogo) |

### Qué puede hacer cada rol

| Acción | Alumno | Docente |
|---|---|---|
| Iniciar sesión con Cognito | Sí | Sí |
| Ver catálogo y materias | Sí | Sí |
| Ver detalle y reproducir | Sí | Sí |
| Publicar video (metadatos + archivo) | No | Sí |
| Eliminar un video | No | Solo los que creó |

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

### Modelo de datos

- **`EduStream_Videos`** (clave `video_id`): título, `subject_id`, nombre y código de la materia, unidad, descripción, `visibility`, `owner_sub`, `status` (`pending` o `ready`), `object_key`, `content_type`, `size_bytes` y fechas de creación y actualización.
- **`EduStream_Subjects`** (clave `subject_id`): `name` y `code` de cada materia.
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

    C[Cognito]
    D[(DynamoDB)]
    S[(S3 privado)]

    U -->|HTTPS| H
    U -->|login| C
    U -->|HTTPS + ID token| R
    U -->|URL firmada| S
    L --> D
    L --> S
```

El sitio y la API de datos son dos APIs distintas de API Gateway. La HTTP API solo da HTTPS al contenedor del sitio; las Lambdas atienden la REST API. Los archivos de video no pasan por la API: el navegador los sube y los descarga directamente de S3 con URLs prefirmadas.

Más detalle:

- [Arquitectura actual](lambdas/ARQUITECTURA.md): componentes, rutas, seguridad y dónde se configura CORS.
- [Flujos](lambdas/FLUJOS.md): login, catálogo, subida, reproducción y eliminación.
- [Funciones Lambda](lambdas/README.md): rutas, variables de entorno y permisos.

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
```

`VITE_API_URL` debe apuntar al stage `dev` de la REST API. La URI de redirección y la de cierre de sesión deben estar registradas en el cliente de aplicación de Cognito.

Las Lambdas y el bucket solo permiten por CORS el origen del sitio desplegado. Para probar desde `localhost:5173` contra la API real hay que cambiar temporalmente `ORIGIN` en las funciones y el CORS del bucket.

### Desplegar el frontend

El JavaScript compilado, con la URL de la API y los datos de Cognito, va dentro de la imagen del contenedor. Para publicar un cambio hay que reconstruir la imagen, subirla a ECR y redesplegar el servicio de ECS. Los pasos completos están en [lambdas/RECONSTRUIR-IMAGEN-ECS.md](lambdas/RECONSTRUIR-IMAGEN-ECS.md).

### Desplegar las Lambdas

Cada función está en su carpeta de [`lambdas/`](lambdas/). Se actualiza con `aws lambda update-function-code`, como indica el [README de las funciones](lambdas/README.md). Cambiar el código de una Lambda no requiere redesplegar API Gateway.

### Prueba rápida con `curl`

```bash
API="https://<id>.execute-api.us-east-1.amazonaws.com/dev"
TOKEN="<id_token de un docente>"

curl -s "$API/me" -H "Authorization: Bearer $TOKEN"
curl -s "$API/videos" -H "Authorization: Bearer $TOKEN"
curl -i -X DELETE "$API/videos/<video_id>" -H "Authorization: Bearer $TOKEN"
```

El `DELETE` devuelve 200 si eres el autor, 403 si el video es de otro docente o si eres alumno, 404 si no existe y 401 sin token.

## Fuera de alcance por el momento

Estos puntos no están implementados y no deben presentarse como funcionalidad completa:

- **Control de acceso por `visibility`**: el campo se guarda y se muestra, pero no restringe nada. Un video "Privado para el grupo" lo puede ver cualquier usuario autenticado.
- **Duración y vistas reales**: `duration` (`00:00`) y `views` (`0`) son valores de compatibilidad, no métricas.
- **Edición** de los metadatos de un video.
- **Miniaturas y procesamiento de video**: no hay generación de miniaturas, transcodificación ni cálculo de duración.
- **Limpieza de registros `pending`**: una subida interrumpida deja un registro sin archivo que el catálogo no muestra y que no se elimina automáticamente.
- **Paginación del catálogo**: el listado recorre toda la tabla con `Scan`.
- **Subida de archivos muy grandes**: el límite es de 500 MB con un único POST prefirmado; no hay subida multiparte ni reanudación.
- **Notas privadas, comentarios y búsqueda avanzada**.
- **Alta disponibilidad del sitio**: el servicio de ECS ejecuta una sola tarea.
- **Permisos mínimos**: se usa `LabRole` por las restricciones del entorno académico; en producción se crearían roles con permisos mínimos.
- **Despliegue automatizado**: no hay CI/CD ni infraestructura como código; el despliegue es manual.
- **Pruebas automatizadas** del frontend y de las funciones Lambda.

## Seguridad y limitaciones conocidas

- La autorización ocurre en el servidor: el authorizer de Cognito valida el token y cada Lambda vuelve a comprobar el grupo y, para completar o eliminar un video, que el usuario sea el autor (`owner_sub`). Las comprobaciones del frontend solo mejoran la experiencia.
- El bucket es privado y sin acceso público. Los archivos solo se leen o escriben con URLs prefirmadas de corta duración.
- No almacenar credenciales, tokens, llaves SSH ni contraseñas en Git. No usar variables `VITE_` para secretos.
- El origen del sitio está fijo en tres lugares: la constante `ORIGIN` de cada Lambda, los métodos `OPTIONS` de la API y el CORS del bucket. Si cambia el dominio hay que actualizar los tres y el registro del cliente de Cognito.
- En AWS Learner Lab, las credenciales y los recursos pueden reiniciarse al terminar la sesión. Tras reiniciar el laboratorio, comprobar que la tarea de ECS sigue activa.

## Documentación adicional

- [Arquitectura actual](lambdas/ARQUITECTURA.md)
- [Flujos](lambdas/FLUJOS.md)
- [Reconstruir la imagen del frontend en ECS](lambdas/RECONSTRUIR-IMAGEN-ECS.md)
- [Funciones Lambda](lambdas/README.md)
- [Modelo de datos](docs/modelo-datos.md)
- [API](docs/api.md)
- [Despliegue y pruebas](docs/despliegue.md)
- [Pendientes](docs/pendientes.md)

Los documentos de `docs/` conservan el estado del 9 de noviembre de 2026 (entrega intermedia) y aún describen el backend en EC2; deben actualizarse.
