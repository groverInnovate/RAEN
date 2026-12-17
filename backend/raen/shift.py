"""A bounded, versioned dispatch shift. All changes apply to one snapshot."""

import time
from copy import deepcopy

from .engine import solve
from .replay import CALLS, SITES, distance, replay


def initial(night=6):
    return {
        "revision": 0,
        "night": night,
        "closed": [],
        "extra": [],
        "bookings": {},
        "events": [],
    }


def plan(state):
    scene = replay(state["night"], state["closed"])
    calls = CALLS + state["extra"]
    sites = scene["sites"]
    costs = [[distance(p, s["point"]) for s in sites] for p in calls]
    fixed = {int(k): v["site"] for k, v in state["bookings"].items()}
    free = [s["slots"] - list(fixed.values()).count(j) for j, s in enumerate(sites)]
    pending = [i for i in range(len(calls)) if i not in fixed]
    rows = [costs[i] for i in pending]
    first = solve(rows, free, False)
    # One changed destination outweighs every possible distance saving.
    penalty = 1600 * len(calls) + 1
    weighted = [
        [None if d is None else d + penalty * (j != old) for j, d in enumerate(row)]
        for old, row in zip(first, rows)
    ]
    best = solve(weighted, free)

    def merge(values):
        combined = fixed | dict(zip(pending, values))
        return [combined[i] for i in range(len(calls))]

    return {
        **scene,
        **state,
        "calls": calls,
        "costs": costs,
        "greedy": merge(first),
        "optimal": merge(best),
    }


def event(s, now, message):
    s["events"] = ([{"at": now, "text": message}] + s["events"])[:40]


def transition(s, cmd, now):
    action = cmd.get("action")
    if action == "reset":
        night = cmd["night"]
        replay(night)
        s.update({**initial(night), "revision": s["revision"]})
        return
    if action == "add":
        x, y = cmd["point"]
        if (
            type(x) not in (float, int)
            or type(y) not in (float, int)
            or not (77.17 <= x <= 77.27 and 28.618 <= y <= 28.705)
            or len(s["extra"]) >= 12
        ):
            raise ValueError(
                "Choose a point in central Delhi. A shift accepts up to 12 extra calls."
            )
        s["extra"].append([x, y])
        event(s, now, f"Call {len(CALLS) + len(s['extra'])} added")
        return
    view = plan(s)
    books = s["bookings"]
    if action == "reserve":
        new = {
            str(i): {"site": j, "status": "held", "until": now + 600}
            for i, j in enumerate(view["optimal"])
            if j is not None and str(i) not in books
        }
        if not new:
            raise ValueError("No new beds to hold.")
        books.update(new)
        event(s, now, f"Dispatcher held {len(new)} beds for 10 minutes")
        return
    if action == "toggle":
        code = cmd["code"]
        if type(code) is not int or code not in SITES:
            raise ValueError()
        j = list(SITES).index(code)
        name = view["sites"][j]["label"]
        if code in s["closed"]:
            s["closed"].remove(code)
            event(s, now, f"{name} reopened")
        else:
            affected = [k for k, b in books.items() if b["site"] == j]
            if any(books[k]["status"] != "held" for k in affected):
                raise ValueError(
                    "A team is on the way or someone has checked in. This simulation protects those placements."
                )
            for k in affected:
                del books[k]
            s["closed"].append(code)
            event(s, now, f"{name} closed. Released {len(affected)} holds.")
        return
    i = cmd.get("call")
    if type(i) is not int or str(i) not in books:
        raise ValueError("That hold is no longer active.")
    b = books[str(i)]
    name = view["sites"][b["site"]]["label"]
    if action == "depart" and b["status"] == "held":
        b.update(status="travel", until=None, started=now)
        event(s, now, f"Team {i + 1} left for {name}")
    elif action == "arrive" and b["status"] == "travel":
        b["status"] = "in"
        event(s, now, f"{name} checked in Call {i + 1}")
    elif action == "release" and b["status"] in ("held", "travel"):
        del books[str(i)]
        event(s, now, f"Team {i + 1} released its bed at {name}")
    else:
        raise ValueError("That action is unavailable.")


def shift(store, cmd=None, now=None):
    now = int(time.time()) if now is None else now
    for _ in range(5):
        state = deepcopy(store.read_shift() or initial())
        rev = state["revision"]
        expired = [
            k
            for k, b in state["bookings"].items()
            if b["status"] == "held" and b["until"] <= now
        ]
        if expired:
            for k in expired:
                del state["bookings"][k]
            event(state, now, f"{len(expired)} holds expired")
        elif cmd is None:
            return 200, {**plan(state), "now": now}
        elif type(cmd.get("revision")) is not int or cmd["revision"] != rev:
            return 409, {
                **plan(state),
                "now": now,
                "error": "The shift changed. Review the updated plan before trying again.",
            }
        else:
            transition(state, cmd, now)
        state["revision"] += 1
        if store.save_shift(state, rev):
            if expired and cmd is not None:
                continue
            return 200, {**plan(state), "now": now}
    return 503, {"error": "Shift busy. Please refresh."}
