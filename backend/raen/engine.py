"""All travel times and available places are scenario inputs, in minutes and people."""

import networkx as nx

SHELTERS = [
    {"name": "Kashmere Gate", "type": "Step-free access"},
    {"name": "Mori Gate", "type": "General shelter"},
    {"name": "Civil Lines", "type": "General shelter"},
]
REQUESTS = [
    {"name": "Chandni Chowk", "need": "Standard access", "times": [4, 6, None]},
    {"name": "Tis Hazari", "need": "Standard access", "times": [None, 3, 5]},
    {"name": "ISBT entrance", "need": "Step-free required", "times": [5, None, None]},
]


def solve(times, capacities, optimized=True):
    """None edges are ineligible. Maximize placements before minimizing minutes."""
    result = [None] * len(times)
    if not optimized:
        free = list(capacities)
        for i, row in enumerate(times):
            best = min(
                (
                    (cost, j)
                    for j, cost in enumerate(row)
                    if cost is not None and free[j]
                ),
                default=None,
            )
            if best:
                _, j = best
                result[i] = j
                free[j] -= 1
        return result

    graph = nx.DiGraph()
    graph.add_nodes_from(["start", "end"])
    for j, capacity in enumerate(capacities):
        graph.add_edge(("bed", j), "end", capacity=capacity, weight=0)
    for i, row in enumerate(times):
        graph.add_edge("start", i, capacity=1, weight=0)
        for j, cost in enumerate(row):
            if cost is not None:
                graph.add_edge(i, ("bed", j), capacity=1, weight=cost)
    flow = nx.max_flow_min_cost(graph, "start", "end")
    for i in range(len(times)):
        result[i] = next((j for (_, j), amount in flow[i].items() if amount), None)
    return result


def scenario():
    times = [r["times"] for r in REQUESTS]
    return {
        "requests": REQUESTS,
        "shelters": SHELTERS,
        "greedy": solve(times, [1] * 3, False),
        "optimal": solve(times, [1] * 3),
    }
