# Despliegue y pruebas — EduStream

Actualizado el 5 de diciembre de 2026.

## Alcance

Cómo ejecutar, probar y desplegar la versión actual: frontend en ECS, API REST con Lambdas y WebSocket. El procedimiento anterior (FastAPI en Docker sobre EC2) ya no aplica y solo existe en la rama `feat/conectar-front-back`.

Los comandos usan Bash. En PowerShell, escríbelos en una línea o adapta los continuadores.

## Requisitos

- Node.js y npm.
- Git, Docker y AWS CLI.
- Credenciales vigentes de AWS Learner Lab, guardadas fuera del repositorio.
- Usuarios de prueba de Cognito: un docente y un alumno (ver el README).

## Frontend en local

```bash
npm install
cp .env.example .env
npm run dev
```

Completa `.env` con los valores `VITE_*` descritos en el README. Las Lambdas y el bucket solo permiten por CORS el origen del sitio desplegado; para usar la API real desde `localhost:5173` hay que cambiar temporalmente `ORIGIN` y el CORS del bucket.

## Pruebas

| Comando | Qué hace |
|---|---|
| `npm run lint` | ESLint |
| `npm run build` | Comprobación de tipos y compilación con Vite |
| `npm test` | Pruebas unitarias con Vitest |
| `npm run test:coverage` | Pruebas unitarias con informe de cobertura |
| `npm run e2e` | Pruebas de extremo a extremo con Playwright |

Estado al 5 de diciembre de 2026: 111 pruebas unitarias pasan, con cobertura total de 96,85 %, y la integración continua está en verde. Las 9 pruebas E2E pasan en una ejecución completa contra el sitio desplegado.

Las E2E usan cuentas reales de Cognito, la REST API, el WebSocket y S3. Se configuran con `.env.e2e` (copia de `.env.e2e.example`) o con variables de entorno `E2E_BASE_URL`, `E2E_DOCENTE_EMAIL`, `E2E_DOCENTE_PASSWORD`, `E2E_ALUMNO_EMAIL` y `E2E_ALUMNO_PASSWORD`. Los pasos completos, los datos previos y los usuarios de prueba están en el README.

## Lighthouse

Los informes se guardan en `docs/lighthouse/`. Se mide en móvil, tres veces por vista, y se usa la mediana.

| Vista | Métrica | Antes | Después |
|---|---|---|---|
| `/login` | Rendimiento | 93 | 96 |
| `/login` | LCP | 3,0 s | 2,8 s |
| `/login` | Accesibilidad | 93 | 100 |
| `/login` | CLS y TBT | 0 y 0 ms | 0 y 0 ms |

La medición del catálogo con sesión persistente sigue pendiente.

## Desplegar el frontend

El JavaScript compilado va dentro de la imagen del contenedor. Para publicar un cambio, reconstruye la imagen, súbela a ECR y redespliega el servicio de ECS, según [lambdas/RECONSTRUIR-IMAGEN-ECS.md](../lambdas/RECONSTRUIR-IMAGEN-ECS.md). Tras desplegar, comprueba con `curl` que el CSS y el JS servidos son los nuevos.

## Desplegar las Lambdas

```bash
cd lambdas/edustream-videos-write
zip -r ../write.zip .
aws lambda update-function-code \
  --function-name edustream-videos-write \
  --zip-file fileb://../write.zip \
  --region us-east-1
```

Cambiar el código de una Lambda no requiere redesplegar API Gateway; añadir rutas o métodos sí. Los recursos del WebSocket se describen en [lambdas/WEBSOCKET.md](../lambdas/WEBSOCKET.md).

## Después de reiniciar el laboratorio

1. Confirma que la tarea de ECS sigue activa.
2. Confirma que el trigger de DynamoDB Streams de `edustream-ws-notify` sigue habilitado.
3. Inicia sesión como docente y como alumno, y abre el catálogo.

## Diagnóstico

| Síntoma | Revisar |
|---|---|
| 401 en todas las llamadas | Token vencido o enviado el access token en vez del ID token |
| 403 al publicar o eliminar | El usuario no está en `docentes` o no es el autor |
| Error de CORS en el navegador | `ORIGIN` de las Lambdas, `OPTIONS` de la API y CORS del bucket |
| El cambio de frontend no se ve | Imagen de ECR y servicio de ECS sin redesplegar, o caché del navegador |
| Sin avisos en tiempo real | Trigger de Streams deshabilitado o `VITE_WS_URL` vacía |
| `409` al completar la subida | El archivo no llegó a S3; repetir la subida |
| `ExpiredToken` en la CLI | Renovar credenciales del laboratorio |
| `No tests found` al filtrar E2E en Windows | Usar `npx playwright test auth` o rutas con `/`, no con `\` |

## Evidencias

Guarda capturas, informes de Lighthouse y resultados de pruebas con fecha y entorno. No incluyas credenciales, tokens ni datos sensibles.
