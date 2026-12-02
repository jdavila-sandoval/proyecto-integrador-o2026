# EduStream

Repositorio audiovisual universitario. Los docentes publican videos y los alumnos los consultan y reproducen. Aplicación web desplegada en AWS.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Frontend | React, TypeScript, Vite; servido con Nginx en contenedor |
| API | Amazon API Gateway (REST, stage `dev`) |
| Backend | FastAPI en Docker sobre EC2 |
| Base de datos | Amazon DynamoDB |
| Almacenamiento | Amazon S3, bucket privado `edustream-videos-storage` (`us-east-1`) |
| Autenticación | Amazon Cognito, grupos `docentes` y `alumnos` |
| Despliegue web | Amazon ECR, ECS, Application Load Balancer y API Gateway HTTP (HTTPS) |

## Arquitectura

```mermaid
flowchart LR
    U[Usuario<br/>navegador] -->|HTTPS| WAPI[API Gateway HTTP<br/>URL pública del frontend]
    WAPI -->|HTTP| ALB[ALB edustream-web-alb<br/>sg-web-alb]
    ALB --> ECS[ECS: contenedor Nginx<br/>React/Vite<br/>sg-web-task]
    ECR[(ECR<br/>edustream-web)] -. imagen .-> ECS

    U -->|Login OAuth| COG[Cognito<br/>docentes / alumnos]
    U -->|HTTPS + token| API[API Gateway REST<br/>stage dev]
    API --> EC2[EC2: FastAPI en Docker]
    EC2 --> DDB[(DynamoDB<br/>metadatos)]
    EC2 -->|URL prefirmada| S3[(S3 privado<br/>edustream-videos-storage)]
    U -->|PUT/POST directo<br/>URL prefirmada| S3
    U -->|GET video<br/>URL prefirmada| S3
```

El frontend se publica con una URL HTTPS de API Gateway HTTP que reenvía al ALB. CloudFront no estuvo disponible, porque el rol `voclabs` del Learner Lab no tiene permiso `cloudfront:CreateDistribution`.

## Flujos

### Autenticación

```mermaid
sequenceDiagram
    actor U as Usuario
    participant F as Frontend React
    participant C as Cognito
    participant A as API Gateway
    participant B as FastAPI
    U->>F: Abre la aplicación
    F->>C: Redirige al login
    C-->>F: Retorna con código y tokens
    F->>A: GET /me (token)
    A->>B: Reenvía petición
    B-->>F: Datos del usuario y grupo
    F-->>U: Vista según grupo (docente o alumno)
```

### Publicación de un video (docente)

```mermaid
sequenceDiagram
    actor D as Docente
    participant F as Frontend
    participant B as API / FastAPI
    participant DB as DynamoDB
    participant S as S3
    D->>F: Completa metadatos y elige archivo
    F->>B: Crea el video (metadatos)
    B->>DB: Registro con estado pending
    B-->>F: URL prefirmada de subida
    F->>S: Sube el archivo directamente
    S-->>F: Confirmación
    F->>B: Finaliza la subida
    B->>DB: Estado cambia a publicado
    B-->>F: Video disponible
```

### Reproducción

```mermaid
sequenceDiagram
    actor U as Usuario
    participant F as Frontend
    participant B as API / FastAPI
    participant S as S3
    U->>F: Abre un video del catálogo
    F->>B: Solicita la reproducción (token)
    B->>S: Genera URL prefirmada temporal
    B-->>F: URL prefirmada
    F->>S: GET del video
    S-->>U: Stream en el reproductor
```

## Despliegue del frontend

```mermaid
flowchart LR
    DEV[Código<br/>feat/conectar-front-back] --> BUILD[docker build<br/>--build-arg VITE_*]
    BUILD --> ECR[(ECR<br/>edustream-web:latest)]
    ECR --> ECS[ECS<br/>force-new-deployment]
    ECS --> TG[Target group<br/>edustream-tg-web]
    TG --> ALB[ALB] --> HTTP[API Gateway HTTP<br/>HTTPS]
```

### Variables de compilación

Vite incorpora los valores en el momento del `build`. Hay que pasarlos todos como `--build-arg`, porque el `Dockerfile` declara un `ARG`/`ENV` para cada uno. Un `ARG` sin valor queda vacío y anula el contenido de `.env.local`.

| Variable | Contenido |
|---|---|
| `VITE_COGNITO_AUTHORITY` | Autoridad del user pool |
| `VITE_COGNITO_CLIENT_ID` | Cliente de la aplicación |
| `VITE_COGNITO_DOMAIN` | Dominio de Cognito |
| `VITE_COGNITO_REDIRECT_URI` | URL pública del frontend |
| `VITE_COGNITO_LOGOUT_URI` | URL pública del frontend |
| `VITE_API_URL` | `https://i08xd81pvb.execute-api.us-east-1.amazonaws.com/dev` |

### Comandos

```bash
ACCOUNT_ID=
REGION=us-east-1
REPO=$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/edustream-web
WEB=[https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com](https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com)
API=[https://i08xd81pvb.execute-api.us-east-1.amazonaws.com/dev](https://i08xd81pvb.execute-api.us-east-1.amazonaws.com/dev)

set -a; source .env.local; set +a

sudo docker build --no-cache --platform linux/amd64 -t $REPO:latest \
  --build-arg VITE_COGNITO_AUTHORITY="$VITE_COGNITO_AUTHORITY" \
  --build-arg VITE_COGNITO_CLIENT_ID="$VITE_COGNITO_CLIENT_ID" \
  --build-arg VITE_COGNITO_DOMAIN="$VITE_COGNITO_DOMAIN" \
  --build-arg VITE_COGNITO_REDIRECT_URI="$WEB" \
  --build-arg VITE_COGNITO_LOGOUT_URI="$WEB" \
  --build-arg VITE_API_URL="$API" .

aws ecr get-login-password --region $REGION | sudo docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com
sudo docker push $REPO:latest
aws ecs update-service --cluster <cluster> --service <servicio> --force-new-deployment --region $REGION
```

### Red y seguridad

| Recurso | Regla |
|---|---|
| `sg-web-alb` | Entrada TCP 80 desde `0.0.0.0/0`, necesaria para que API Gateway alcance el ALB |
| `sg-web-task` | Entrada TCP 80 solo desde `sg-web-alb` |
| Target group `edustream-tg-web` | Health check HTTP en `/` |
| Bucket S3 | Privado; CORS permite el origen del frontend |
| Cognito | URL de retorno y de cierre de sesión incluyen la URL pública |

### Rutas del API HTTP del frontend

| Ruta | Integración |
|---|---|
| `GET /` | `http://<DNS-del-ALB>/` |
| `GET /{proxy+}` | `http://<DNS-del-ALB>/{proxy}` (sin `+` en la URL) |

Nginx devuelve `index.html` en las rutas internas con `try_files $uri /index.html;`.

## Ejecución local

```bash
npm ci
npm run dev
```

Crea `.env.local` con las variables `VITE_*` de la tabla anterior, usando `http://localhost:5173` como URI de retorno. Las URL locales deben estar registradas también en Cognito.

## Permisos por rol

| Acción | Docente | Alumno |
|---|---|---|
| Ver catálogo | Sí | Sí |
| Reproducir videos | Sí | Sí |
| Publicar videos | Sí | No |

## Pruebas realizadas

- Catálogo, alta de metadatos, subida directa a S3, finalización y reproducción con URL prefirmada, probados por API.
- Publicación y reproducción desde React.
- Imagen del frontend compilada, subida a ECR y servida detrás del ALB.

## Limitaciones conocidas

- `visibility` se guarda, pero no restringe el acceso a los videos.
- Una subida fallida puede dejar registros en estado `pending`.
- La duración y las vistas son valores fijos, no datos reales.
- El ALB acepta tráfico público en el puerto 80, aceptable en el entorno de laboratorio.
- La URL del frontend usa API Gateway porque CloudFront estaba bloqueado.

## Operación en AWS Learner Lab

Al reiniciar el laboratorio, verifica que `LabRole` esté asignado a la instancia EC2, que `VIDEOS_BUCKET` apunte a `edustream-videos-storage`, y que las reglas de IP de API Gateway no bloqueen el acceso. Las credenciales y las IP públicas pueden cambiar.

## Repositorio

Rama con los últimos cambios: `feat/conectar-front-back`.

## Autores

Fabian Gaxiola
Jose Davila