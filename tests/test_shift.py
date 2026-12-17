from concurrent.futures import ThreadPoolExecutor

import boto3
import pytest
from moto import mock_aws

from backend.raen.shift import shift
from backend.raen.store import Dynamo, Local


def exercise(store):
    def run(rev, action, t=10, **kwargs):
        return shift(store, {"action": action, "revision": rev, **kwargs}, t)

    _, s = shift(store)
    assert [
        (i, a, b) for i, (a, b) in enumerate(zip(s["greedy"], s["optimal"])) if a != b
    ] == [(8, 8, 6), (16, None, 8)]
    assert len(run(0, "reserve")[1]["bookings"]) == 18
    assert run(0, "reset", night=6)[0] == 409
    assert run(1, "depart", call=16)[0] == 200
    with pytest.raises(ValueError):
        run(2, "toggle", code=25)
    status, s = run(2, "depart", t=610, call=8)
    assert status == 409 and list(s["bookings"]) == ["16"]
    assert run(3, "arrive", t=611, call=16)[1]["bookings"]["16"]["status"] == "in"
    assert run(4, "add", t=612, point=[77.22, 28.66])[1]["optimal"][16] == 8
    assert run(5, "reset", t=613, night=3)[1]["bookings"] == {}


def test_local(tmp_path):
    exercise(Local(tmp_path / "shift.sqlite"))


@mock_aws
def test_cloud():
    table = boto3.resource("dynamodb", region_name="ap-south-1").create_table(
        TableName="claims",
        BillingMode="PAY_PER_REQUEST",
        KeySchema=[{"AttributeName": "roundId", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "roundId", "AttributeType": "S"}],
    )
    exercise(Dynamo(table))


def test_concurrent_dispatch(tmp_path):
    store = Local(tmp_path / "shift.sqlite")
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda _: shift(store, {"action": "reserve", "revision": 0})[0],
                range(16),
            )
        )
    assert results.count(200) == 1 and results.count(409) == 15
    assert len(store.read_shift()["bookings"]) == 18


def test_closure(tmp_path):
    store = Local(tmp_path / "shift.sqlite")
    shift(store, {"action": "reserve", "revision": 0})
    _, v = shift(store, {"action": "toggle", "revision": 1, "code": 25})
    assert len(v["bookings"]) == 16
    assert 8 not in v["optimal"]
