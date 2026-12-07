import base64
import json
import os
import traceback
import unicodedata
from datetime import datetime, timezone
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

ORIGIN = "https://wnzgo4a0wi.execute-api.us-east-1.amazonaws.com"
REGION = os.environ.get("AWS_REGION", "us-east-1")
BUCKET = os.environ.get("VIDEOS_BUCKET", "edustream-videos-storage")
VIDEOS_TABLE = os.environ.get("DYNAMODB_TABLE", "EduStream_Videos")
SUBJECTS_TABLE = os.environ.get("SUBJECTS_TABLE", "EduStream_Subjects")
MAX_UPLOAD_BYTES = int(os.environ.get("MAX_UPLOAD_BYTES", 500 * 1024 * 1024))
UPLOAD_URL_SECONDS = 900
EXTENSIONS = {"video/mp4": "mp4", "video/webm": "webm"}

dynamodb = boto3.resource("dynamodb", region_name=REGION)
videos_table = dynamodb.Table(VIDEOS_TABLE)
subjects_table = dynamodb.Table(SUBJECTS_TABLE)
s3 = boto3.client("s3", region_name=REGION, config=Config(signature_version="s3v4"))


class ApiError(Exception):
    def __init__(self, code, detail):
        self.code = code
        self.detail = detail


def resp(code, body):
    return {
        "statusCode": code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": ORIGIN,
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
            "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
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


def now_iso():
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def normalize_title(value):
    normalized = unicodedata.normalize("NFD", value.lower().strip())
    return "".join(c for c in normalized if unicodedata.category(c) != "Mn")


def to_response(item):
    return {
        "id": item["video_id"],
        "title": item["title"],
        "subject": item["subject_name"],
        "code": item["code"],
        "unit": item["unit"],
        "description": item["description"],
        "visibility": item["visibility"],
        "duration": "00:00",
        "uploadedAt": item["created_at"],
        "views": 0,
        "thumbnailClass": item.get("thumbnail_class", "thumb-blue"),
        "status": item.get("status", "metadata_only"),
    }


def parse_body(event):
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    try:
        data = json.loads(raw)
    except ValueError:
        raise ApiError(422, "El cuerpo de la petición no es un JSON válido.")
    if not isinstance(data, dict):
        raise ApiError(422, "El cuerpo de la petición no es válido.")
    return data


def text_field(data, name, max_len):
    value = data.get(name)
    if not isinstance(value, str) or not value.strip():
        raise ApiError(422, f"El campo '{name}' es obligatorio.")
    value = value.strip()
    if len(value) > max_len:
        raise ApiError(422, f"El campo '{name}' supera {max_len} caracteres.")
    return value


def validate_video(data):
    visibility = data.get("visibility", "campus")
    if visibility not in ("campus", "group"):
        raise ApiError(422, "La visibilidad no es válida.")
    content_type = data.get("content_type")
    if content_type not in EXTENSIONS:
        raise ApiError(422, "El tipo de archivo no es válido.")
    size = data.get("size_bytes")
    if isinstance(size, bool) or not isinstance(size, int) or not 0 < size <= MAX_UPLOAD_BYTES:
        raise ApiError(422, "El tamaño del archivo no es válido.")
    return {
        "title": text_field(data, "title", 200),
        "subject_id": text_field(data, "subject_id", 100),
        "unit": text_field(data, "unit", 100),
        "description": text_field(data, "description", 5000),
        "visibility": visibility,
        "content_type": content_type,
        "size_bytes": size,
    }


def create_video(event, claims):
    data = validate_video(parse_body(event))

    try:
        subject = subjects_table.get_item(
            Key={"subject_id": data["subject_id"]}
        ).get("Item")
    except (BotoCoreError, ClientError):
        raise ApiError(503, "No fue posible acceder a los datos.")
    if subject is None:
        raise ApiError(422, "La materia seleccionada no existe.")

    video_id = str(uuid4())
    object_key = f"videos/{video_id}/original.{EXTENSIONS[data['content_type']]}"

    try:
        upload = s3.generate_presigned_post(
            Bucket=BUCKET,
            Key=object_key,
            Fields={"Content-Type": data["content_type"]},
            Conditions=[
                {"Content-Type": data["content_type"]},
                ["content-length-range", 1, MAX_UPLOAD_BYTES],
            ],
            ExpiresIn=UPLOAD_URL_SECONDS,
        )
    except (BotoCoreError, ClientError):
        raise ApiError(503, "No fue posible acceder al almacenamiento.")

    now = now_iso()
    item = {
        "video_id": video_id,
        "title": data["title"],
        "title_normalized": normalize_title(data["title"]),
        "subject_id": data["subject_id"],
        "subject_name": subject["name"],
        "code": subject["code"],
        "unit": data["unit"],
        "description": data["description"],
        "visibility": data["visibility"],
        "created_at": now,
        "updated_at": now,
        "thumbnail_class": "thumb-blue",
        "owner_sub": claims["sub"],
        "status": "pending",
        "object_key": object_key,
        "content_type": data["content_type"],
        "size_bytes": data["size_bytes"],
    }

    try:
        videos_table.put_item(
            Item=item, ConditionExpression="attribute_not_exists(video_id)"
        )
    except (BotoCoreError, ClientError):
        raise ApiError(503, "No fue posible acceder a los datos.")

    print("Recurso creado:", video_id)
    return resp(201, {**to_response(item), "upload": upload})


def complete_upload(video_id, claims):
    try:
        item = videos_table.get_item(
            Key={"video_id": video_id}, ConsistentRead=True
        ).get("Item")
    except (BotoCoreError, ClientError):
        raise ApiError(503, "No fue posible acceder a los datos.")

    if item is None:
        raise ApiError(404, "Recurso no encontrado.")
    if item.get("owner_sub") != claims["sub"]:
        raise ApiError(403, "No eres el autor de este recurso.")
    if item.get("status") == "ready":
        return resp(200, to_response(item))
    if item.get("status") != "pending":
        raise ApiError(409, "Este recurso no admite archivo.")

    try:
        head = s3.head_object(Bucket=BUCKET, Key=item["object_key"])
    except ClientError as error:
        if error.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            raise ApiError(409, "El archivo aún no se ha subido.")
        raise ApiError(503, "No fue posible acceder al almacenamiento.")
    except BotoCoreError:
        raise ApiError(503, "No fue posible acceder al almacenamiento.")

    try:
        updated = videos_table.update_item(
            Key={"video_id": video_id},
            UpdateExpression="SET #s = :ready, size_bytes = :size, updated_at = :now",
            ConditionExpression="#s = :pending",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={
                ":ready": "ready",
                ":pending": "pending",
                ":size": head["ContentLength"],
                ":now": now_iso(),
            },
            ReturnValues="ALL_NEW",
        )["Attributes"]
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise ApiError(409, "El estado cambió.")
        raise ApiError(503, "No fue posible acceder a los datos.")
    except BotoCoreError:
        raise ApiError(503, "No fue posible acceder a los datos.")

    return resp(200, to_response(updated))


def delete_video(video_id, claims):
    try:
        item = videos_table.get_item(
            Key={"video_id": video_id}, ConsistentRead=True
        ).get("Item")
    except (BotoCoreError, ClientError):
        raise ApiError(503, "No fue posible acceder a los datos.")

    if item is None:
        raise ApiError(404, "Recurso no encontrado.")
    if item.get("owner_sub") != claims["sub"]:
        raise ApiError(403, "No eres el autor de este recurso.")

    try:
        videos_table.delete_item(
            Key={"video_id": video_id},
            ConditionExpression="owner_sub = :sub",
            ExpressionAttributeValues={":sub": claims["sub"]},
        )
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise ApiError(403, "No eres el autor de este recurso.")
        raise ApiError(503, "No fue posible acceder a los datos.")
    except BotoCoreError:
        raise ApiError(503, "No fue posible acceder a los datos.")

    key = item.get("object_key")
    if key:
        try:
            s3.delete_object(Bucket=BUCKET, Key=key)
        except (BotoCoreError, ClientError):
            print("Archivo huérfano en S3:", key)

    print("Recurso eliminado:", video_id)
    return resp(200, {"id": video_id, "deleted": True})


def lambda_handler(event, context):
    claims = get_claims(event)
    if not claims.get("sub"):
        return resp(401, {"detail": "Se requiere iniciar sesión."})
    if claims.get("token_use") != "id":
        return resp(401, {"detail": "Tipo de token no válido."})
    if "docentes" not in parse_groups(claims.get("cognito:groups")):
        return resp(403, {"detail": "No tienes permiso para realizar esta acción."})

    resource = event.get("resource") or ""
    params = event.get("pathParameters") or {}
    video_id = params.get("video_id") or params.get("id")
    print("resource:", resource, "params:", params)

    try:
        if event.get("httpMethod") == "DELETE" and video_id:
            return delete_video(video_id, claims)
        if resource.endswith("/complete") and video_id:
            return complete_upload(video_id, claims)
        if resource.endswith("/videos"):
            return create_video(event, claims)
    except ApiError as error:
        return resp(error.code, {"detail": error.detail})
    except Exception:
        traceback.print_exc()
        return resp(500, {"detail": "Error interno del servidor."})
    return resp(404, {"detail": "Recurso no encontrado."})
