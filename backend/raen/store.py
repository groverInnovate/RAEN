"""One exclusive, retry-safe claim per independent simulation round."""

import json
import sqlite3
import time


class Local:
    def __init__(self, path):
        self.path = path
        with sqlite3.connect(path) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS shift (id INTEGER PRIMARY KEY, revision INTEGER, data TEXT)"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS claims (round TEXT PRIMARY KEY, van TEXT NOT NULL, expires INTEGER NOT NULL)"
            )

    def claim(self, round_id, van):
        now = int(time.time())
        with sqlite3.connect(self.path, timeout=10) as db:
            db.execute("DELETE FROM claims WHERE expires <= ?", (now,))
            db.execute(
                "INSERT OR IGNORE INTO claims VALUES (?,?,?)",
                (round_id, van, now + 86400),
            )
            return db.execute(
                "SELECT van FROM claims WHERE round=?", (round_id,)
            ).fetchone()[0]

    def read_shift(self):
        with sqlite3.connect(self.path) as db:
            row = db.execute("SELECT data FROM shift WHERE id=1").fetchone()
            return json.loads(row[0]) if row else None

    def save_shift(self, state, rev):
        with sqlite3.connect(self.path) as db:
            payload = json.dumps(state)
            if rev == 0:
                return (
                    db.execute(
                        "INSERT OR IGNORE INTO shift VALUES(1,1,?)", (payload,)
                    ).rowcount
                    == 1
                )
            return (
                db.execute(
                    "UPDATE shift SET revision=?,data=? WHERE id=1 AND revision=?",
                    (rev + 1, payload, rev),
                ).rowcount
                == 1
            )


class Dynamo:
    def __init__(self, table):
        self.table = table

    def claim(self, round_id, van):
        now = int(time.time())
        try:
            self.table.put_item(
                Item={"roundId": round_id, "van": van, "expires": now + 86400},
                ConditionExpression="attribute_not_exists(roundId) OR expires <= :now",
                ExpressionAttributeValues={":now": now},
                ReturnValuesOnConditionCheckFailure="ALL_OLD",
            )
        except (
            self.table.meta.client.exceptions.ConditionalCheckFailedException
        ) as error:
            return error.response["Item"]["van"]["S"]
        return van

    def read_shift(self):
        item = self.table.get_item(Key={"roundId": "shift"}, ConsistentRead=True).get(
            "Item"
        )
        return json.loads(item["data"]) if item else None

    def save_shift(self, state, rev):
        try:
            self.table.put_item(
                Item={
                    "roundId": "shift",
                    "revision": rev + 1,
                    "data": json.dumps(state),
                },
                ConditionExpression="attribute_not_exists(roundId)"
                if rev == 0
                else "revision = :previous",
                **({"ExpressionAttributeValues": {":previous": rev}} if rev else {}),
            )
            return True
        except self.table.meta.client.exceptions.ConditionalCheckFailedException:
            return False
