"""One exclusive, retry-safe claim per independent simulation round."""

import sqlite3
import time


class Local:
    def __init__(self, path):
        self.path = path
        with sqlite3.connect(path) as db:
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
