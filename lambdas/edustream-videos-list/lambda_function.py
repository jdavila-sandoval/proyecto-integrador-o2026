import json
import os
import traceback

import boto3
from botocore.exceptions import BotoCoreError, ClientError

ORIGIN = "https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com"
TABLE = os.environ.get("DYNAMODB_TABLE", "EduStream_Videos")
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


def to_response(item, sub):
    return {
        "id": item["video_id"],
        "title": item.get("title", ""),
        "subject": item.get("subject_name", ""),
        "code": item.get("code", ""),
        "unit": item.get("unit", ""),
        "description": item.get("description", ""),
        "visibility": item.get("visibility", "campus"),
        "duration": "00:00",
        "uploadedAt": item.get("created_at", ""),
        "views": 0,
        "thumbnailClass": item.get("thumbnail_class", "thumb-blue"),
        "status": item.get("status", "metadata_only"),
        "isOwner": item.get("owner_sub") == sub,
    }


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
        sub = claims["sub"]
        body = [to_response(i, sub) for i in items if i.get("status") != "pending"]
    except (BotoCoreError, ClientError):
        return resp(503, {"detail": "No fue posible acceder a los datos."})
    except Exception:
        traceback.print_exc()
        return resp(500, {"detail": "Error interno del servidor."})

    return resp(200, body)
