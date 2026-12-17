# RAEN

A winter shelter dispatch simulator for Delhi. It combines historical occupancy with synthetic demand. No live availability, verified accessibility data or real dispatches. Do not enter personal information.

## Run locally

Python 3.12 and uv are required. From the project root run

```sh
uv sync --frozen
uv run python serve.py
```

Open [the simulator](http://127.0.0.1:8787). Stop the server with Ctrl+C. No AWS credentials are needed locally. Leave RAEN_TABLE unset for SQLite.

## City replay

Start on 16 December. Switch from **Nearest first** (17 of 18) to **Optimized** (18 of 18). Close Yamuna Bazar to test reassignment under reduced capacity. Click a call to see its assignment. Inspect any marker or choose a shelter from the list. Switch report nights or reset to the starting state.

The [DUSIB report](https://delhishelterboard.in/occupancy-report/) covers 10–16 December 2026 in this snapshot. We matched 196 records by code and name with the [district directory](https://delhishelterboard.in/occupancy-report/index-ag2.php) on 17 December. The map uses 11 general shelters and hand-placed neighborhood anchors. The report's capacity field can differ from revised directory capacity. Neither establishes real availability. The data contains no contact fields.

The replay scales each 26 unused places to one simulation slot, capped at two per shelter. This arbitrary stress-test setting deliberately limits supply. Missing and over-capacity observations have zero slots. Costs are straight-line meters within 1.6 km. Assignments are proposals only. Each POST to /api/replay takes a zero-based night index and an array of closed numeric shelter codes. The lab and replay have independent state.

To regenerate from saved HTML, run `uv run python tools/import_delhi.py occupancy.html directory.html` at the repo root. The report rolls forward daily. A new snapshot changes the regression fixtures, so review dates, categories and missing values before replacing the included file.

MapLibre GL JS 5.6.1 is vendored with its [license](web/vendor/LICENSE.txt). Basemap data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL via [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/). Local tiles are from planet build 20261214_190122_pt at z11 (1463,853) and z12 (2926–2927,1706–1707). The map uses WebGL and needs no tile token. The Python server must be running.

## Algorithm lab

1. Choose **Optimize placements**. The default algorithm assigns the nearest eligible free space in request order. The alternative uses NetworkX minimum-cost maximum-flow to maximize placements first and then minimize total travel minutes. Each edge carries one person. Missing edges represent ineligible routes. Both plans are hypothetical.
2. Choose **Run race**. Two HTTP requests compete for one simulated place in a fresh round. SQLite serializes writes with a primary key. On AWS, a DynamoDB conditional write picks a winner and returns the existing winner on conflict. Replaying a van's claim within the same round returns the same result for 24 hours. This experiment is independent of the optimizer. It does not commit a multi-shelter plan.

## Verify

```sh
uv run python -m pytest -q
uv run ruff check tools backend tests serve.py benchmark.py
uv run python benchmark.py
```

Tests include 80 tiny graphs checked against exhaustive enumeration, 64 concurrent local claims and mocked DynamoDB behavior via Moto. The benchmark uses seed 42, 50 batches of 100 requests, 20 shelters per batch with five spaces each and 1–5 random eligible shelters per request. Both solvers see the same requests. Timing excludes network, database and cold starts. Results describe these inputs only.

## AWS path

[template.yaml](template.yaml) defines an HTTP API, Python Lambda and DynamoDB table. The function needs PutItem only. Use AWS SAM CLI for validation and packaging when available.

```sh
uv export --no-dev --frozen --no-hashes --no-emit-project --no-header --output-file backend/requirements.txt
sam validate --lint
sam build
```

The template covers the API only. The browser expects same-origin /api routes. Before internet exposure add authentication, rate limits and a same-origin web distribution. No deployment is needed for local development.

## Next milestone

Introduce a versioned shelter inventory and atomically validate and reserve an approved plan. Recompute on a stale version. Keep confirmed assignments fixed. Verify entrance locations and eligibility with local partners before considering field use.

## Credits

Uses NetworkX, boto3, Moto, pytest and Ruff. See pyproject.toml and uv.lock. Development assistance from OpenAI Codex. Include AI tool disclosures in the hackathon writeup.
