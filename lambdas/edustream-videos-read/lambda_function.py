import json
import os
import traceback

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

ORIGIN = "https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com"
REGION = os.environ.get("AWS_REGION", "us-east-1")
TABLE = os.environ.get("DYNAMODB_TABLE", "EduStream_Videos")
BUCKET = os.environ.get("VIDEOS_BUCKET", "edustream-videos-storage")
PLAYBACK_URL_SECONDS = 900

table = boto3.resource("dynamodb", region_name=REGION).Table(TABLE)
s3 = boto3.client("s3", region_name=REGION, config=Config(signature_version="s3v4"))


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


def fetch_video(video_id):
    return table.get_item(Key={"video_id": video_id}, ConsistentRead=True).get("Item")


def get_video(video_id, claims):
    item = fetch_video(video_id)
    if item is None:
        print("404: no existe", repr(video_id), "tabla", TABLE)
        return resp(404, {"detail": "Recurso no encontrado."})
    if item.get("status") == "pending" and item.get("owner_sub") != claims["sub"]:
        print("404: pending de otro usuario")
        return resp(404, {"detail": "Recurso no encontrado."})
    return resp(200, to_response(item, claims["sub"]))


def get_playback(video_id):
    item = fetch_video(video_id)
    if item is None:
        return resp(404, {"detail": "Recurso no encontrado."})
    if item.get("status") != "ready":
        return resp(404, {"detail": "Este recurso aún no tiene un archivo disponible."})
    try:
        url = s3.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": BUCKET,
                "Key": item["object_key"],
                "ResponseContentType": item["content_type"],
            },
            ExpiresIn=PLAYBACK_URL_SECONDS,
        )
    except (BotoCoreError, ClientError):
        return resp(503, {"detail": "No fue posible acceder al almacenamiento."})
    return resp(200, {"url": url, "expiresIn": PLAYBACK_URL_SECONDS})


def lambda_handler(event, context):
    claims = get_claims(event)
    if not claims.get("sub"):
        return resp(401, {"detail": "Se requiere iniciar sesión."})
    if claims.get("token_use") != "id":
        return resp(401, {"detail": "Tipo de token no válido."})

    params = event.get("pathParameters") or {}
    video_id = params.get("video_id") or params.get("id")
    resource = event.get("resource") or ""
    print("resource:", resource, "params:", params)

    if not video_id:
        return resp(404, {"detail": "Recurso no encontrado."})

    try:
        if resource.endswith("/playback"):
            return get_playback(video_id)
        return get_video(video_id, claims)
    except (BotoCoreError, ClientError):
        return resp(503, {"detail": "No fue posible acceder a los datos."})
    except Exception:
        traceback.print_exc()
        return resp(500, {"detail": "Error interno del servidor."})
