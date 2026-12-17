"""Paired replay on synthetic inputs. No external services or personal data."""

import random
import statistics
import time

from backend.raen.engine import solve


def benchmark(rounds=50, seed=42):
    rng = random.Random(seed)
    totals = [0, 0]
    durations = []
    for _ in range(rounds):
        # 20 shelters with five places each. Each call has 1–5 eligible destinations.
        times = []
        for _ in range(100):
            row = [None] * 20
            for j in rng.sample(range(20), rng.randint(1, 5)):
                row[j] = rng.randint(1, 30)
            times.append(row)
        for i, optimized in enumerate((False, True)):
            start = time.perf_counter()
            plan = solve(times, [5] * 20, optimized)
            if optimized:
                durations.append((time.perf_counter() - start) * 1000)
            totals[i] += 100 - plan.count(None)
    print(f"Seed {seed} | {rounds} synthetic rounds | {rounds * 100} requests")
    print(
        f"Nearest first: {totals[0]} | Flow: {totals[1]} | Difference: {totals[1] - totals[0]:+}"
    )
    print(
        f"Local solver p95: {statistics.quantiles(durations, n=100, method='inclusive')[94]:.1f} ms"
    )


if __name__ == "__main__":
    benchmark()
