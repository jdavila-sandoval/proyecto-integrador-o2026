# Pendientes para la entrega — EduStream

Estado al 4 de diciembre de 2026. La entrega es el domingo 6 de diciembre de 2026. Marca como hecho solo lo comprobado.

## Ya comprobado

- Autenticación con Cognito, roles y rutas protegidas.
- Catálogo, detalle, reproducción, publicación y eliminación con S3 y DynamoDB.
- Avisos en tiempo real con WebSocket.
- 111 pruebas unitarias, cobertura total de 96,85 % e integración continua en verde.
- 7 de 7 pruebas E2E pasan contra el sitio desplegado, con `.env.e2e.example` y carga de `.env.e2e`.
- Lighthouse de `/login` en móvil: rendimiento 96, LCP 2,8 s y accesibilidad 100.
- Usuarios de prueba e instrucciones de E2E en el README.

## Pendiente

| Prioridad | Tarea | Criterio de aceptación |
|---|---|---|
| 1 | Edición de metadatos de un video | Ruta `PATCH` en la API, página de edición solo para el autor y prueba E2E; o declararla fuera de alcance |
| 1 | E2E de credenciales inválidas | Se muestra un error y no se entra |
| 1 | E2E de retorno a la ruta original | Tras iniciar sesión se vuelve a la ruta protegida solicitada |
| 2 | Lighthouse del catálogo en móvil | Antes y después, con sesión persistente, tres corridas y mediana |
| 2 | Evidencia de las optimizaciones | Cabeceras de caché y compresión, peso del JS y fuentes sin bloqueo, antes y después |
| 3 | Revisar avisos de `npm audit` | Actualizar dependencias o documentar el riesgo |

## Fuera de alcance declarado

Control de acceso por `visibility`, grupos de alumnos, avisos persistentes, duración y vistas reales, miniaturas, limpieza automática de registros `pending`, paginación, alta disponibilidad, permisos mínimos por rol y despliegue automatizado. La lista completa está en el README.

## Riesgos

- Credenciales de Learner Lab vencidas: renovarlas y repetir las pruebas.
- Despliegue manual en AWS: probar el sitio y las Lambdas antes de la demo.
- Sesión del laboratorio reiniciada: revisar la tarea de ECS y el trigger de DynamoDB Streams.
