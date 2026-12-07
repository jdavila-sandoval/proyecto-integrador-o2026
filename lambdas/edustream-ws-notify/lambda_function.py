import json
import os
import traceback
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.types import TypeDeserializer
from botocore.exceptions import BotoCoreError, ClientError

REGION = os.environ.get("AWS_REGION", "us-east-1")
CONNECTIONS_TABLE = os.environ.get("CONNECTIONS_TABLE", "EduStream_Connections")
WS_ENDPOINT = os.environ.get("WS_ENDPOINT", "").rstrip("/")

table = boto3.resource("dynamodb", region_name=REGION).Table(CONNECTIONS_TABLE)
api = (
    boto3.client("apigatewaymanagementapi", endpoint_url=WS_ENDPOINT, region_name=REGION)
    if WS_ENDPOINT
    else None
)
deserializer = TypeDeserializer()


def now_iso():
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def plain(image):
    return {key: deserializer.deserialize(value) for key, value in (image or {}).items()}


def build_message(record):
    change = record.get("dynamodb", {})
    old = plain(change.get("OldImage"))
    new = plain(change.get("NewImage"))
    kind = record.get("eventName")

    if kind == "MODIFY" and old.get("status") != "ready" and new.get("status") == "ready":
        message = {
            "type": "video.published",
            "sentAt": now_iso(),
            "data": {
                "id": new.get("video_id"),
                "title": new.get("title"),
                "subject": new.get("subject_name"),
                "unit": new.get("unit"),
                "uploadedAt": new.get("created_at"),
            },
        }
        return message, "alumnos", new.get("owner_sub")

    if kind == "REMOVE" and old.get("status") == "ready":
        message = {
            "type": "video.deleted",
            "sentAt": now_iso(),
            "data": {"id": old.get("video_id")},
        }
        return message, None, None

    return None


def load_connections():
    items = []
    kwargs = {}
    while True:
        page = table.scan(**kwargs)
        items.extend(page.get("Items", []))
        if "LastEvaluatedKey" not in page:
            return items
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def recipients(connections, group, exclude_sub):
    for item in connections:
        if group and group not in str(item.get("groups", "")).split(","):
            continue
        if exclude_sub and item.get("user_sub") == exclude_sub:
            continue
        yield item["connection_id"]


def send(connection_id, message):
    try:
        api.post_to_connection(
            ConnectionId=connection_id,
            Data=json.dumps(message).encode("utf-8"),
        )
    except ClientError as error:
        if error.response["Error"]["Code"] == "GoneException":
            try:
                table.delete_item(Key={"connection_id": connection_id})
            except (BotoCoreError, ClientError):
                traceback.print_exc()
        else:
            traceback.print_exc()
    except BotoCoreError:
        traceback.print_exc()


def lambda_handler(event, context):
    if api is None:
        print("WS_ENDPOINT no está configurado; no se envían notificaciones.")
        return {"sent": 0}

    connections = None
    sent = 0

    for record in event.get("Records", []):
        built = build_message(record)
        if built is None:
            continue
        message, group, exclude_sub = built

        try:
            if connections is None:
                connections = load_connections()
        except (BotoCoreError, ClientError):
            traceback.print_exc()
            return {"sent": sent}

        for connection_id in recipients(connections, group, exclude_sub):
            send(connection_id, message)
            sent += 1

    print("Notificaciones enviadas:", sent)
    return {"sent": sent}
