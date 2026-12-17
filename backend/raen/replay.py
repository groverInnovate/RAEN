"""Historical inputs with approximate neighborhood centers and synthetic demand."""

import json
import math
from pathlib import Path

from .engine import solve

REPORT = json.loads(Path(__file__).with_name("delhi.json").read_text())
INDEX = {s["code"]: s for s in REPORT["shelters"]}
# Longitude, latitude. Illustrative anchors only, never navigation coordinates.
SITES = {
    20: ("Malka Ganj", 77.208, 28.678),
    2: ("Roshanara Road", 77.202, 28.667),
    22: ("Mori Gate", 77.224, 28.666),
    27: ("Kashmere Gate", 77.232, 28.670),
    98: ("Yamuna Bazar", 77.244, 28.660),
    7: ("Lahori Gate", 77.216, 28.658),
    11: ("Fatehpuri", 77.224, 28.657),
    28: ("Motia Khan", 77.204, 28.649),
    25: ("Ajmeri Gate", 77.224, 28.644),
    32: ("Paharganj", 77.213, 28.641),
    54: ("Delhi Gate", 77.240, 28.641),
}
CALLS = [
    (77.218, 28.663),
    (77.227, 28.662),
    (77.208, 28.656),
    (77.215, 28.651),
    (77.210, 28.672),
    (77.220, 28.674),
    (77.234, 28.662),
    (77.201, 28.659),
    (77.228, 28.650),
    (77.234, 28.653),
    (77.206, 28.639),
    (77.214, 28.680),
    (77.192, 28.667),
    (77.238, 28.677),
    (77.248, 28.655),
    (77.220, 28.637),
    (77.229, 28.640),
    (77.199, 28.647),
]


def distance(a, b):
    # Local equirectangular approximation in meters at 28.66 N
    d = round(math.hypot((a[0] - b[0]) * 97570, (a[1] - b[1]) * 111195))
    return d if d <= 1600 else None


def slots(capacity, occupied):
    if occupied is None:
        return 0
    return min(2, max(0, capacity - occupied) // 26)


def replay(night=6, closed=()):
    if (
        type(night) is not int
        or night not in range(7)
        or not isinstance(closed, (list, tuple))
        or any(type(c) is not int or c not in SITES for c in closed)
    ):
        raise ValueError("Unknown night or site")
    sites = []
    for code, (label, x, y) in SITES.items():
        entry = INDEX[code]
        if entry["category"] != "General":
            raise ValueError("Unexpected shelter category")
        occupied = entry["nights"][night]
        sites.append(
            {
                "code": code,
                "label": label,
                "point": [x, y],
                "capacity": entry["capacity"],
                "occupied": occupied,
                "slots": 0 if code in closed else slots(entry["capacity"], occupied),
            }
        )
    costs = [[distance(call, s["point"]) for s in sites] for call in CALLS]
    capacities = [s["slots"] for s in sites]
    return {
        "dates": REPORT["dates"],
        "night": night,
        "sites": sites,
        "calls": CALLS,
        "closed": closed,
        "greedy": solve(costs, capacities, False),
        "optimal": solve(costs, capacities),
    }
