# Flujos de EduStream

Diagramas de las operaciones principales de la aplicación.

## 1. Inicio de sesión y rol

```mermaid
sequenceDiagram
    actor Usuario
    participant Web as Sitio (React)
    participant Cog as Cognito
    participant API as API REST + authorizer
    participant Me as Lambda edustream-me

    Usuario->>Web: Abre el sitio
    Web->>Cog: Redirige al login
    Cog-->>Web: Devuelve al sitio con sesión (ID token)
    Web->>API: GET /me con Authorization: Bearer token
    API->>API: Valida el token (authorizer)
    API->>Me: Invoca con los claims
    Me-->>Web: sub, email, groups, role
    Web->>Web: Muestra opciones según el rol
```

## 2. Catálogo de recursos

```mermaid
sequenceDiagram
    participant Web as Sitio (React)
    participant API as API REST
    participant List as Lambda edustream-videos-list
    participant DB as DynamoDB

    Web->>API: GET /videos
    API->>List: Invoca con los claims
    List->>DB: Scan de EduStream_Videos
    DB-->>List: Registros
    List->>List: Excluye los pending y calcula isOwner
    List-->>Web: Lista de recursos
```

`isOwner` es `true` cuando `owner_sub` del registro coincide con el `sub` del token.

## 3. Subida de un video (docente)

```mermaid
sequenceDiagram
    actor Docente
    participant Web as Sitio (React)
    participant API as API REST
    participant W as Lambda edustream-videos-write
    participant DB as DynamoDB
    participant S3 as S3

    Docente->>Web: Completa el formulario y elige el archivo
    Web->>API: POST /videos (metadatos, tipo y tamaño)
    API->>W: Invoca
    W->>W: Valida campos, grupo docentes, mp4/webm y límite de tamaño
    W->>DB: Crea registro con status pending y owner_sub
    W->>S3: Genera URL firmada de subida (15 min)
    W-->>Web: 201 con recurso y datos de subida
    Web->>S3: POST del archivo directamente a S3
    Web->>API: POST /videos/{id}/complete
    API->>W: Invoca
    W->>S3: head_object para comprobar que existe
    W->>DB: Actualiza a ready (escritura condicional)
    W-->>Web: 200 con el recurso publicado
```

Si la subida a S3 falla o nunca se llama a `complete`, el registro se queda en `pending` y no aparece en el catálogo.

## 4. Reproducción

```mermaid
sequenceDiagram
    participant Web as Sitio (React)
    participant API as API REST
    participant R as Lambda edustream-videos-read
    participant DB as DynamoDB
    participant S3 as S3

    Web->>API: GET /videos/{id}/playback
    API->>R: Invoca
    R->>DB: Lee el registro
    R->>R: Verifica status ready
    R->>S3: Genera URL firmada de lectura (900 s)
    R-->>Web: url y expiresIn
    Web->>S3: Reproduce el video con la URL firmada
```

## 5. Eliminación (solo el autor)

```mermaid
sequenceDiagram
    actor Docente
    participant Web as Sitio (React)
    participant API as API REST
    participant W as Lambda edustream-videos-write
    participant DB as DynamoDB
    participant S3 as S3

    Docente->>Web: Pulsa eliminar y confirma
    Web->>API: DELETE /videos/{id}
    API->>W: Invoca
    W->>DB: Lee el registro
    alt No existe
        W-->>Web: 404
    else owner_sub distinto del sub del token
        W-->>Web: 403
    else Es el autor
        W->>DB: delete_item con condición owner_sub
        W->>S3: delete_object del archivo
        Note over W,S3: Si S3 falla se registra el archivo huérfano en el log
        W-->>Web: 200 con deleted true
        Web->>API: GET /videos (recarga el catálogo)
    end
```

El registro se borra antes que el archivo. Así la autorización se decide en una sola operación atómica de DynamoDB, y un fallo de S3 solo deja un archivo huérfano invisible.

## Códigos de respuesta habituales

| Código | Significado |
|---|---|
| 401 | Sin token válido, o el token no es de tipo ID |
| 403 | Sin el grupo requerido, o no eres el autor del recurso |
| 404 | El recurso no existe, o es un `pending` ajeno |
| 409 | El archivo aún no se subió, o el estado cambió |
| 422 | Datos del formulario inválidos |
| 503 | Error al acceder a DynamoDB o S3 |
| 500 | Error inesperado en la función (con cabeceras CORS) |
