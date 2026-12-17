import random
from concurrent.futures import ThreadPoolExecutor
from itertools import product

import boto3
from moto import mock_aws

from backend.raen.api import dispatch
from backend.raen.engine import scenario, solve
from backend.raen.store import Dynamo, Local


def test_chain():
    assert scenario()["greedy"] == [0, 1, None]
    assert scenario()["optimal"] == [1, 2, 0]


def test_against_exhaustive_search():
    rng = random.Random(42)
    for _ in range(80):
        times = [
            [rng.choice([None, None, 1, 3, 7]) for _ in range(3)] for _ in range(4)
        ]
        capacities = [rng.randrange(3) for _ in range(3)]

        def valid(plan, times=times, capacities=capacities):
            return all(
                plan.count(j) <= cap for j, cap in enumerate(capacities)
            ) and all(j is None or times[i][j] is not None for i, j in enumerate(plan))

        def score(plan, times=times):
            return plan.count(None), sum(
                times[i][j] for i, j in enumerate(plan) if j is not None
            )

        plan = solve(times, capacities)
        assert valid(plan)
        assert score(plan) == min(
            score(p) for p in product([None, 0, 1, 2], repeat=4) if valid(p)
        )


def test_race(tmp_path):
    store = Local(tmp_path / "race.sqlite")
    with ThreadPoolExecutor(max_workers=16) as pool:
        winners = list(pool.map(lambda i: store.claim("a", str(i)), range(64)))
    assert len(set(winners)) == 1
    assert store.claim("a", winners[0]) == winners[0]
    assert store.claim("b", "new") == "new"


@mock_aws
def test_dynamo():
    table = boto3.resource("dynamodb", region_name="ap-south-1").create_table(
        TableName="claims",
        BillingMode="PAY_PER_REQUEST",
        KeySchema=[{"AttributeName": "roundId", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "roundId", "AttributeType": "S"}],
    )
    store = Dynamo(table)
    assert (
        store.claim("a", "01")
        == store.claim("a", "02")
        == store.claim("a", "01")
        == "01"
    )
    table.put_item(Item={"roundId": "b", "expires": 0, "van": "01"})
    assert store.claim("b", "02") == "02"


def test_validation():
    for payload in ["invalid", "null", "{}", '{"round":1,"van":"01"}']:
        assert dispatch("POST", "/api/claim", payload)[0] == 400
