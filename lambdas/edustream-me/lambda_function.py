import json

ORIGIN = "https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com"


def resp(code, body):
    return {
        "statusCode": code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": ORIGIN,
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
        "body": json.dumps(body),
    }


def get_claims(event):
    auth = event.get("requestContext", {}).get("authorizer") or {}
    return auth.get("claims") or auth.get("jwt", {}).get("claims") or {}


def parse_groups(raw):
    if isinstance(raw, list):
        return raw
    raw = (raw or "").strip("[]")
    return [g for g in raw.replace(",", " ").split() if g]


def lambda_handler(event, context):
    if event.get("httpMethod") == "OPTIONS":
        return resp(200, {})

    claims = get_claims(event)
    if not claims.get("sub"):
        return resp(401, {"detail": "Se requiere iniciar sesión."})
    if claims.get("token_use") != "id":
        return resp(401, {"detail": "Tipo de token no válido."})
    groups = parse_groups(claims.get("cognito:groups"))
    role = "docente" if "docentes" in groups else "alumno" if "alumnos" in groups else None
    return resp(200, {
        "sub": claims["sub"],
        "email": claims.get("email"),
        "groups": groups,
        "role": role,
    })
