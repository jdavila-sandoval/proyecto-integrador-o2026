# Reconstruir y desplegar la imagen del frontend en ECS

El sitio se sirve desde un contenedor Nginx en ECS. El JavaScript compilado, con las URLs de las APIs y los datos de Cognito incrustados, vive dentro de la imagen. Un cambio en el frontend solo llega al sitio si se reconstruye la imagen y se redespliega el servicio.

| Dato | Valor |
|---|---|
| Región | `us-east-1` |
| Repositorio ECR | `edustream-web` |
| Clúster ECS | `edustream` |
| Servicio ECS | `edustream-web-service-hms2y9h6` |
| Definición de tarea | `edustream-web:1` (imagen con la etiqueta `:latest`) |
| Dockerfile | Raíz del repositorio (build en Node 20, ejecución en Nginx 1.27) |

## Requisitos

- AWS CloudShell, o una máquina con Docker, AWS CLI y credenciales vigentes (en Learner Lab expiran al terminar la sesión).
- El repositorio clonado en la rama que quieres desplegar.
- Los siete valores `VITE_*`. Se encuentran en tu `.env` local o en `.env.example`, en la consola de Cognito y en la de API Gateway.

## Variables de compilación

Vite incrusta estas variables en el JavaScript al compilar. No son secretos, pero deben ser correctas, porque no se pueden cambiar sin reconstruir la imagen.

| Variable | Qué es |
|---|---|
| `VITE_API_URL` | URL de la API de datos con el stage: `https://i08xd81pvb.execute-api.us-east-1.amazonaws.com/dev` |
| `VITE_WS_URL` | URL de la WebSocket API con el stage: `wss://<api-id>.execute-api.us-east-1.amazonaws.com/dev` |
| `VITE_COGNITO_AUTHORITY` | Autoridad (issuer) del user pool |
| `VITE_COGNITO_CLIENT_ID` | ID del app client de Cognito |
| `VITE_COGNITO_REDIRECT_URI` | URL a la que Cognito devuelve al usuario, `https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com/auth/callback`; debe estar registrada en el app client |
| `VITE_COGNITO_LOGOUT_URI` | URL a la que se vuelve al cerrar sesión; también registrada en el app client |
| `VITE_COGNITO_DOMAIN` | Dominio del login de Cognito |

## Pasos

### 1. Clonar y entrar a la rama

```bash
git clone https://github.com/jdavila-sandoval/proyecto-integrador-o2026.git
cd proyecto-integrador-o2026
git checkout feat/cloud-web-app
```

### 2. Definir variables de trabajo

```bash
export REGION=us-east-1
export ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
export REPO=edustream-web
export REGISTRY=$ACCOUNT.dkr.ecr.$REGION.amazonaws.com
export TAG=$(git rev-parse --short HEAD)
```

El número de cuenta se obtiene de las credenciales activas, así que no hace falta escribirlo. La etiqueta con el hash del commit permite volver a una versión anterior.

### 3. Comprobar que compila

```bash
npm ci
npm run build
```

Si falla por tipos o importaciones, corrígelo antes de construir la imagen.

### 4. Construir la imagen

```bash
docker build -t $REPO:$TAG \
  --build-arg VITE_API_URL=... \
  --build-arg VITE_WS_URL=... \
  --build-arg VITE_COGNITO_AUTHORITY=... \
  --build-arg VITE_COGNITO_CLIENT_ID=... \
  --build-arg VITE_COGNITO_REDIRECT_URI=... \
  --build-arg VITE_COGNITO_LOGOUT_URI=... \
  --build-arg VITE_COGNITO_DOMAIN=... .
```

### 5. Subir la imagen a ECR

```bash
aws ecr get-login-password --region $REGION | \
  docker login --username AWS --password-stdin $REGISTRY

docker tag $REPO:$TAG $REGISTRY/$REPO:$TAG
docker tag $REPO:$TAG $REGISTRY/$REPO:latest

docker push $REGISTRY/$REPO:$TAG
docker push $REGISTRY/$REPO:latest
```

### 6. Redesplegar el servicio

La definición de tarea usa `:latest`, por lo que basta con forzar un despliegue nuevo:

```bash
aws ecs update-service \
  --cluster edustream \
  --service edustream-web-service-hms2y9h6 \
  --force-new-deployment \
  --region $REGION

aws ecs wait services-stable \
  --cluster edustream \
  --services edustream-web-service-hms2y9h6 \
  --region $REGION
```

Con una sola tarea, el sitio puede dejar de responder unos segundos durante el relevo. Evita hacerlo durante una demostración.

### 7. Verificar

```bash
curl -s https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'
```

El nombre del archivo debe ser distinto al anterior. Después abre el sitio con la caché desactivada (Ctrl+Shift+R), inicia sesión y comprueba que el indicador de la barra del portal diga "Conectado".

## Volver a una versión anterior

Vuelve a etiquetar como `latest` una imagen anterior y redespliega:

```bash
aws ecr describe-images --repository-name $REPO --region $REGION \
  --query 'sort_by(imageDetails,&imagePushedAt)[].{tags:imageTags,pushed:imagePushedAt}'

MANIFEST=$(aws ecr batch-get-image --repository-name $REPO --region $REGION \
  --image-ids imageTag=<TAG_ANTERIOR> --query 'images[0].imageManifest' --output text)

aws ecr put-image --repository-name $REPO --region $REGION \
  --image-tag latest --image-manifest "$MANIFEST"

aws ecs update-service --cluster edustream \
  --service edustream-web-service-hms2y9h6 --force-new-deployment --region $REGION
```

Esto solo funciona con imágenes que se hayan subido con etiqueta de commit, como en el paso 5.

## Problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| El sitio muestra el bundle antiguo | Caché del navegador, o el servicio no terminó de relevar | Ctrl+Shift+R; revisa `describe-services` |
| "Falta configurar VITE_API_URL" | Se construyó sin `--build-arg` | Reconstruye pasando las siete variables |
| El indicador siempre dice "Desconectado" | Se construyó sin `VITE_WS_URL` | Reconstruye pasando `--build-arg VITE_WS_URL=wss://...` |
| El indicador dice "Reconectando..." sin parar | El authorizer rechaza el token, o el trigger o la API no están bien configurados | Revisa el log de `edustream-ws-authorizer` y [WEBSOCKET.md](WEBSOCKET.md) |
| Error CORS en el navegador | La URL del sitio no coincide con el origen permitido | Revisa `ORIGIN` en las Lambdas, los `OPTIONS` y el CORS del bucket |
| Login falla o `redirect_mismatch` en Cognito | `REDIRECT_URI` o `LOGOUT_URI` no registrados en Cognito | Regístralos en *Applications*, *App clients*, *Login pages* del app client y reconstruye |
| 503 de la HTTP API durante el despliegue | La tarea nueva aún no está sana | Espera a `services-stable` |
| `docker login` o `push` fallan | Credenciales de Learner Lab caducadas | Reinicia la sesión y repite el login a ECR |
| `denied: requested access to the resource is denied` | Repositorio o cuenta incorrectos | Verifica `$REGISTRY` y `$REPO` |

## Notas del repositorio

- El servicio `edustream-web` no debe reducirse a 0 tareas ni eliminarse al limpiar los recursos del backend antiguo.
