import base64
import hashlib
import hmac
import json
import os
import time
import urllib.request

REGION = os.environ.get("AWS_REGION", "us-east-1")
USER_POOL_ID = os.environ["USER_POOL_ID"]
CLIENT_ID = os.environ["CLIENT_ID"]
ISSUER = f"https://cognito-idp.{REGION}.amazonaws.com/{USER_POOL_ID}"
JWKS_URL = f"{ISSUER}/.well-known/jwks.json"
SHA256_DIGEST_INFO = bytes.fromhex("3031300d060960864801650304020105000420")

_keys = {}


class InvalidToken(Exception):
    pass


def b64url_decode(value):
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def load_keys():
    with urllib.request.urlopen(JWKS_URL, timeout=5) as response:
        data = json.load(response)
    _keys.clear()
    for key in data.get("keys", []):
        if key.get("kty") == "RSA":
            _keys[key["kid"]] = (
                int.from_bytes(b64url_decode(key["n"]), "big"),
                int.from_bytes(b64url_decode(key["e"]), "big"),
            )


def verify_rs256(signing_input, signature, key):
    n, e = key
    size = (n.bit_length() + 7) // 8
    if len(signature) != size:
        return False
    value = int.from_bytes(signature, "big")
    if value >= n:
        return False
    encoded = pow(value, e, n).to_bytes(size, "big")
    suffix = SHA256_DIGEST_INFO + hashlib.sha256(signing_input).digest()
    expected = b"\x00\x01" + b"\xff" * (size - len(suffix) - 3) + b"\x00" + suffix
    return hmac.compare_digest(encoded, expected)


def verify_token(token):
    parts = token.split(".")
    if len(parts) != 3:
        raise InvalidToken("Formato de token no válido.")

    try:
        header = json.loads(b64url_decode(parts[0]))
        claims = json.loads(b64url_decode(parts[1]))
        signature = b64url_decode(parts[2])
    except ValueError:
        raise InvalidToken("Token ilegible.")

    if not isinstance(header, dict) or not isinstance(claims, dict):
        raise InvalidToken("Token ilegible.")
    if header.get("alg") != "RS256":
        raise InvalidToken("Algoritmo no permitido.")

    kid = header.get("kid")
    if kid not in _keys:
        load_keys()
    key = _keys.get(kid)
    if key is None:
        raise InvalidToken("Llave desconocida.")

    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    if not verify_rs256(signing_input, signature, key):
        raise InvalidToken("Firma no válida.")

    if claims.get("iss") != ISSUER:
        raise InvalidToken("Emisor no válido.")
    if claims.get("token_use") != "id":
        raise InvalidToken("Tipo de token no válido.")
    if claims.get("aud") != CLIENT_ID:
        raise InvalidToken("Audiencia no válida.")
    exp = claims.get("exp")
    if not isinstance(exp, (int, float)) or exp <= time.time():
        raise InvalidToken("Token vencido.")
    if not claims.get("sub"):
        raise InvalidToken("Token sin usuario.")
    return claims


def policy(effect, resource, principal="anonymous", context=None):
    result = {
        "principalId": principal,
        "policyDocument": {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Action": "execute-api:Invoke",
                    "Effect": effect,
                    "Resource": resource,
                }
            ],
        },
    }
    if context:
        result["context"] = context
    return result


def lambda_handler(event, context):
    resource = event["methodArn"]
    token = (event.get("queryStringParameters") or {}).get("token")
    if not token:
        return policy("Deny", resource)

    try:
        claims = verify_token(token)
    except (InvalidToken, OSError, ValueError) as error:
        print("Conexión rechazada:", error)
        return policy("Deny", resource)

    groups = claims.get("cognito:groups") or []
    return policy(
        "Allow",
        resource,
        claims["sub"],
        {"sub": claims["sub"], "groups": ",".join(groups) or "none"},
    )
