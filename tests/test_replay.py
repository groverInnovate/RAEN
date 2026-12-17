import json

from backend.raen.api import dispatch, handler
from backend.raen.replay import INDEX, REPORT, SITES, distance, replay, slots


def test_snapshot():
    assert len(INDEX) == len(REPORT["shelters"]) == 196
    assert REPORT["dates"] == [f"2026-12-{i}" for i in range(10, 17)]
    assert INDEX[98]["nights"] == [24, 22, 24, 24, 25, 24, 24]
    assert all(len(s["nights"]) == 7 for s in INDEX.values())
    assert slots(50, None) == slots(50, 66) == 0


def test_replay_invariants():
    for night in range(7):
        for closed in [[], [98], list(SITES)]:
            data = replay(night, closed)
            assert data["greedy"].count(None) >= data["optimal"].count(None)
            for key in ("greedy", "optimal"):
                plan = data[key]
                assert len(plan) == len(data["calls"])
                for j, site in enumerate(data["sites"]):
                    assert plan.count(j) <= site["slots"]
                    if site["code"] in closed:
                        assert site["slots"] == 0
                for i, j in enumerate(plan):
                    if j is not None:
                        assert (
                            distance(data["calls"][i], data["sites"][j]["point"])
                            is not None
                        )


def test_replay_lambda():
    event = {
        "rawPath": "/api/replay",
        "requestContext": {"http": {"method": "POST"}},
        "body": json.dumps({"night": 6, "closed": []}),
    }
    res = handler(event, None)
    assert res["statusCode"] == 200
    data = json.loads(res["body"])
    assert data["greedy"].count(None) == 1
    assert data["optimal"].count(None) == 0
    assert replay(6, [98])["optimal"].count(None) == 1
    assert replay(4)["sites"][4]["occupied"] == 25


def test_invalid_inputs():
    for night, closed in [
        (7, []),
        (False, []),
        (-1, []),
        (1, [999]),
        (0, {}),
        (1, [None]),
    ]:
        assert (
            dispatch(
                "POST", "/api/replay", json.dumps({"night": night, "closed": closed})
            )[0]
            == 400
        )
