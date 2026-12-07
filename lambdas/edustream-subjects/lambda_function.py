import json
import os

import boto3
from botocore.exceptions import BotoCoreError, ClientError

ORIGIN = "https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com"
TABLE = os.environ.get("SUBJECTS_TABLE", "EduStream_Subjects")
table = boto3.resource("dynamodb").Table(TABLE)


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


def lambda_handler(event, context):
    claims = get_claims(event)
    if not claims.get("sub"):
        return resp(401, {"detail": "Se requiere iniciar sesión."})
    if claims.get("token_use") != "id":
        return resp(401, {"detail": "Tipo de token no válido."})

    try:
        response = table.scan()
        items = response.get("Items", [])
        while "LastEvaluatedKey" in response:
            response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
            items.extend(response.get("Items", []))
    except (BotoCoreError, ClientError):
        return resp(503, {"detail": "No fue posible acceder a los datos."})

    subjects = sorted(
        ({"id": i["subject_id"], "name": i["name"], "code": i["code"]} for i in items),
        key=lambda s: s["name"],
    )
    return resp(200, subjects)
