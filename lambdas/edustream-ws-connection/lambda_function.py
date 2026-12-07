import os
import time
import traceback
from datetime import datetime, timezone

import boto3
from botocore.exceptions import BotoCoreError, ClientError

REGION = os.environ.get("AWS_REGION", "us-east-1")
CONNECTIONS_TABLE = os.environ.get("CONNECTIONS_TABLE", "EduStream_Connections")
CONNECTION_TTL_SECONDS = 3 * 60 * 60

table = boto3.resource("dynamodb", region_name=REGION).Table(CONNECTIONS_TABLE)


def now_iso():
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def lambda_handler(event, context):
    request = event.get("requestContext", {})
    route = request.get("routeKey")
    connection_id = request.get("connectionId")

    try:
        if route == "$connect":
            auth = request.get("authorizer") or {}
            table.put_item(
                Item={
                    "connection_id": connection_id,
                    "user_sub": auth.get("sub", ""),
                    "groups": auth.get("groups", ""),
                    "connected_at": now_iso(),
                    "expires_at": int(time.time()) + CONNECTION_TTL_SECONDS,
                }
            )
            print("Conectado:", connection_id)
        elif route == "$disconnect":
            table.delete_item(Key={"connection_id": connection_id})
            print("Desconectado:", connection_id)
    except (BotoCoreError, ClientError):
        traceback.print_exc()
        return {"statusCode": 500}

    return {"statusCode": 200}
