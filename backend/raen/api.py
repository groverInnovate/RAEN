import json
import os
import re
from functools import cache

from .engine import scenario
from .replay import replay
from .shift import shift
from .store import Dynamo, Local


@cache
def storage():
    if os.getenv("RAEN_TABLE"):
        import boto3

        return Dynamo(boto3.resource("dynamodb").Table(os.environ["RAEN_TABLE"]))
    if os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        raise RuntimeError("Missing RAEN_TABLE")
    return Local("raen.sqlite")


def dispatch(method, path, body=""):
    if path == "/api/shift" and method in ("GET", "POST"):
        try:
            cmd = json.loads(body) if method == "POST" else None
            if method == "POST" and not isinstance(cmd, dict):
                raise ValueError()
            return shift(storage(), cmd)
        except ValueError as exc:
            return 400, {"error": str(exc) or "Invalid shift request."}
        except (KeyError, TypeError):
            return 400, {"error": "Invalid shift request."}
    if (method, path) == ("GET", "/api/scenario"):
        return 200, {**scenario(), "store": type(storage()).__name__}
    if (method, path) == ("POST", "/api/replay"):
        try:
            payload = json.loads(body)
            return 200, replay(payload["night"], payload["closed"])
        except (ValueError, TypeError, KeyError):
            return 400, {"error": "Invalid replay settings"}
    if (method, path) == ("POST", "/api/claim"):
        try:
            data = json.loads(body)
            round_id, van = data["round"], data["van"]
            if not re.fullmatch("[0-9a-f]{32}", round_id) or van not in ("01", "02"):
                raise ValueError
        except (ValueError, TypeError, KeyError):
            return 400, {"error": "Invalid simulation claim"}
        owner = storage().claim(round_id, van)
        return 200, {"winner": owner, "accepted": owner == van}
    return 404, {"error": "Unknown route"}


def handler(event, context):
    status, data = dispatch(
        event["requestContext"]["http"]["method"],
        event["rawPath"],
        event.get("body") or "",
    )
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json", "Cache-Control": "no-store"},
        "body": json.dumps(data),
    }
