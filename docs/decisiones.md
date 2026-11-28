# Registro de decisiones técnicas — EduStream

**Última actualización:** 28 de noviembre de 2026  
**Autores:** José Ignacio Dávila Sandoval — Fabián Patricio Gaxiola Valades  

Este documento sustituye y consolida el registro de pendientes de la entrega intermedia, detallando las justificaciones arquitectónicas, alternativas evaluadas y la evolución del proyecto hasta su despliegue final en producción.

---

## 1. Resumen de evolución: Qué cambió desde la entrega intermedia

En la entrega intermedia, el proyecto contaba con un prototipo funcional basado en datos simulados (`json-server` / mocks), una interfaz web inicial y esquemas de datos preliminares. Para la **entrega final**, la plataforma evolucionó hacia una solución nativa en la nube, 100% desplegada y operativa en **Amazon Web Services (AWS)**:

| Componente | Estado en entrega intermedia | Estado final implementado |
|---|---|---|
| **Autenticación** | Simulada mediante almacenamiento local (`localStorage`) | Autenticación real OIDC / OAuth 2.0 con **Amazon Cognito** (Hosted UI con flujo PKCE y tokens JWT). |
| **Control de acceso** | Guardias visuales sin validación | Grupos de Cognito (`docentes` y `alumnos`) con validación de firmas criptográficas JWKS en FastAPI y guardias de rol en React. |
| **Persistencia** | Simulación con archivo `db.json` | Tablas NoSQL en **Amazon DynamoDB** (`EduStream_Videos` y `EduStream_Subjects`) en modo bajo demanda (`PAY_PER_REQUEST`). |
| **Almacenamiento de archivos** | Subidas locales simuladas en disco (`mock-uploads/`) | **Amazon S3** con arquitectura desacoplada: subida directa multipart mediante URLs prefirmadas POST y streaming seguro con URLs prefirmadas GET. |
| **Ciclo de vida de subida** | Creación inmediata sin control de fallos | Patrón transaccional en dos fases con **TTL de DynamoDB**: registros `pending` expiran automáticamente a las 2 horas si no se confirman. |
| **Gestión de recursos** | Sin eliminación | Endpoint `DELETE /videos/{video_id}` con validación estricta de autor (`owner_sub`), borrando tanto el archivo en S3 como el registro en DynamoDB. |
| **Infraestructura** | Ejecución exclusivamente en `localhost` | Frontend en S3 estático, backend en contenedor Docker sobre EC2, y ambos expuestos mediante endpoints HTTPS seguros en **Amazon API Gateway**. |
| **Resiliencia** | N/A | Scripts automatizados en PowerShell y Bash para resincronizar IP pública en API Gateway y Security Groups ante reinicios de AWS Learner Lab. |

---

## 2. Decisiones de arquitectura y alternativas consideradas

### 2.1. Persistencia: Amazon DynamoDB vs. Bases de Datos Relacionales (Amazon RDS)
- **Decisión:** Utilizar **Amazon DynamoDB** como base de datos NoSQL principal.
- **Justificación:**
  - **Eficiencia de costos y recursos:** DynamoDB opera bajo el modelo On-Demand (`PAY_PER_REQUEST`), ideal para el entorno restringido de AWS Learner Lab (créditos limitados y sesiones efímeras), evitando el costo constante de una instancia RDS.
  - **Patrones de acceso directos por clave:** Las consultas principales de EduStream (búsqueda por `video_id`, catálogo de materias por `subject_id`) se resuelven de forma óptima mediante operaciones de clave primaria (`GetItem`, `PutItem`, `UpdateItem`).
  - **Soporte nativo de Time-To-Live (TTL):** Permite resolver el problema de subidas huérfanas sin requerir cron jobs, workers auxiliares ni consumo de cómputo adicional.
- **Alternativas descartadas:**
  - *Amazon RDS (PostgreSQL/MySQL):* Requería aprovisionar instancias dedicadas, configurar subredes de base de datos y gestionar migraciones, lo cual excedía el presupuesto del laboratorio y aportaba complejidad innecesaria a un modelo de datos con bajo nivel de relaciones relacionales profundas.

---

### 2.2. Manejo de archivos pesados: Carga directa a S3 mediante URLs prefirmadas vs. Subida a través del backend en EC2
- **Decisión:** Implementar subida y descarga directa entre el navegador del usuario y **Amazon S3** usando **URLs prefirmadas** (`boto3.generate_presigned_post` y `generate_presigned_url`).
- **Justificación:**
  - **No saturar el cómputo:** Los archivos de video pueden pesar hasta 500 MB. Si el backend en EC2 (`t3.micro`) recibiera el flujo binario para luego retransmitirlo a S3, la memoria RAM y el ancho de banda del contenedor colapsarían rápidamente ante múltiples peticiones simultáneas.
  - **Seguridad sin exponer el bucket:** El bucket de almacenamiento de videos se mantiene 100% privado (sin lectura pública anónima). Las URLs temporales expiran en lapsos breves (900s para subida, 300s para reproducción), garantizando que solo usuarios autorizados accedan al contenido.
  - **Experiencia de usuario (UX):** Permite reportar el progreso real de subida en el navegador mediante eventos `onUploadProgress` de Axios/Fetch.
- **Alternativas descartadas:**
  - *Multipart upload mediado por el backend:* Transmitir trozos binarios por FastAPI duplica el costo de transferencia de datos y genera cuellos de botella en la CPU de la máquina virtual.

---

### 2.3. Autenticación y Autorización: Amazon Cognito vs. Autenticación propia (JWT local con bcrypt)
- **Decisión:** Adoptar **Amazon Cognito User Pools** con interfaz administrada (**Hosted UI**) bajo el protocolo OAuth 2.0 / OIDC con flujo Authorization Code + PKCE.
- **Justificación:**
  - **Estándares de seguridad de nivel industrial:** Delegar la gestión de contraseñas, políticas de complejidad, almacenamiento seguro y renovación de sesiones a un servicio gestionado de AWS con certificación de seguridad.
  - **Gestión centralizada de grupos:** Permite mapear directamente los roles institucionales (`docentes` y `alumnos`) en los claims del token JWT emitido (`cognito:groups`), facilitando la validación en el middleware del backend y en los guardias de rutas de React.
  - **Desacoplamiento:** El backend no almacena hashes de contraseñas en bases de datos; únicamente valida firmas criptográficas públicas mediante el conjunto JWKS (`/.well-known/jwks.json`) de Cognito.
- **Alternativas descartadas:**
  - *Autenticación propia con FastAPI-Users / base de datos local:* Implicaba implementar lógica de hashing, tokens de refresco, recuperación de contraseña y mitigación contra ataques de fuerza bruta, incrementando la superficie de riesgo en el proyecto.

---

### 2.4. Exposición y Enrutamiento: Amazon API Gateway (HTTP API) vs. CloudFront / Exposición directa
- **Decisión:** Emplear **Amazon API Gateway (HTTP API)** como proxy inverso HTTPS tanto para el frontend (apuntando al bucket S3 estático) como para la API REST del backend (apuntando al contenedor EC2).
- **Justificación:**
  - **Restricción de AWS Learner Lab:** Las cuentas de laboratorio estudiantil tienen bloqueada la creación de distribuciones de Amazon CloudFront (`AccessDenied`).
  - **Requisito estricto de HTTPS para Amazon Cognito:** El App Client de Cognito rechaza URLs de redirección (Callback URLs) que utilicen HTTP plano (a excepción de `localhost`). API Gateway proporciona certificados TLS administrados de forma gratuita y sin configuración manual.
  - **Aislamiento de la instancia:** La IP pública de EC2 no requiere ser expuesta directamente en los clientes; API Gateway gestiona la terminación TLS y canaliza las peticiones HTTP al puerto 8000.
- **Alternativas descartadas:**
  - *Amazon CloudFront:* No disponible por restricciones de permisos en la cuenta del laboratorio.
  - *Application Load Balancer (ALB):* Costo elevado por hora dentro del presupuesto limitado de créditos del laboratorio.

---

### 2.5. Gestión de infraestructura ante sesiones efímeras (AWS Learner Lab)
- **Decisión:** Crear scripts de automatización y recuperación (`scripts/actualizar-entorno.ps1` y `scripts/actualizar-entorno.sh`).
- **Justificación:**
  - En AWS Learner Lab, las sesiones expiran cada 4 horas. Al reiniciar el laboratorio o la instancia EC2, AWS asigna una nueva dirección IP pública a la máquina virtual, lo que rompe la integración en API Gateway y los Security Groups.
  - Los scripts utilizan AWS CLI para consultar la nueva IP pública de la instancia, actualizar automáticamente la integración HTTP de API Gateway (`target: http://<nueva-ip>:8000/{proxy}`) y asegurar las reglas de entrada del Security Group, restaurando la disponibilidad de la plataforma en menos de 30 segundos.

---

## 3. Alcance final y elementos diferidos al roadmap

Para garantizar la estabilidad y calidad de entrega en el plazo del curso, se delimitaron formalmente las siguientes funcionalidades para futuras iteraciones:

1. **Transcodificación asíncrona de video (AWS Lambda / AWS Elemental MediaConvert):**
   - *Motivo de diferimiento:* En esta etapa, el almacenamiento y reproducción directa de formatos universales (.mp4 y .webm) satisface el 100% de los casos de uso académicos previstos. Integrar pipelines de transcodificación adaptativa HLS/DASH requería permisos de IAM adicionales restringidos en el laboratorio.
2. **Índice Secundario Global (`SubjectIndex` en DynamoDB):**
   - *Motivo de diferimiento:* Dado el volumen actual de datos de prueba, las consultas filtradas en memoria o mediante FilterExpression operan en tiempos inferiores a 15 ms. Se diseñó conceptualmente el GSI (PK: `subject_id`, SK: `created_at`) para ser aprovisionado ante un crecimiento en la escala de videos.
3. **Módulo de comentarios y notas de estudio:**
   - *Motivo de diferimiento:* Se priorizó garantizar la seguridad integral, la resiliencia en la nube y el ciclo de vida completo de carga, confirmación y borrado en dos fases antes de agregar módulos sociales secundarios.
