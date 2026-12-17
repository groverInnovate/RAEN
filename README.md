# RAEN

A winter shelter dispatch simulator for Delhi. A dispatcher can give a nearby bed to the first team that calls and leave the next team with nowhere to go. RAEN checks pending requests together, shows who would have to move, and lets the dispatcher reserve the plan before anyone sets out.

![An outreach worker talking with a man in Old Delhi](docs/intro.png)

The four-scene opening follows an outreach worker into a shelter, then asks you to assign the last spot at Ajmeri Gate. Both choices show their consequences. The tour does not read or change bookings. Use **Skip demo** to go straight to the shared shift, **Replay demo** to start over, or the arrow keys to step through the story.

[Delhi’s winter action plan](https://delhishelterboard.in/main/wp-content/uploads/2026/11/D-636-Winter-Action-Plan-2026-27.pdf#page=3) provides the citywide context. The exercise uses fictional calls and a fixed example based on the 16 December scenario. The shared shift may have changed during the tour.

**Training use only.** Historical occupancy, synthetic calls and illustrative locations. No live availability, verified accessibility data or real dispatches. Do not enter personal information.

## Run locally

Python 3.12 and uv are required. From the project root run

```sh
uv sync --frozen
uv run python serve.py
```

Open [the simulator](http://127.0.0.1:8787). Stop the server with Ctrl+C. No AWS credentials are needed locally. Leave RAEN_TABLE unset for SQLite.

## City replay

![Dispatch screen comparing Call 9 and Call 17](docs/dispatch.png)

1. Open the [dispatcher](http://127.0.0.1:8787/#dispatch) and [field teams](http://127.0.0.1:8787/#teams) in separate windows. Use the footer to restart on 16 December if a previous run is saved.
2. Compare **Nearest bed** and **RAEN plan**. Call 17 has no place under the first plan. Sending Call 9 another 98 metres to Fatehpuri frees a bed at Ajmeri Gate. All 18 calls now have a proposed destination.
3. Hold all 18 beds. Start Call 17’s trip in the second window. Open **Shelter desk** at Ajmeri Gate in the first window and check in Call 17. The team sees the update automatically.
4. Try a closure at another shelter, add a pickup on the map, or inspect **Activity**. Restart clears the shared simulation for every tab.

### How a shift works

The planner respects active holds, trips and check-ins. It maximizes placements, then minimizes changes to nearest-first matches, then minimizes total straight-line metres. Each changed destination costs more than the largest possible distance saving across the entire shift.

GET /api/shift reads the current plan. POST /api/shift requires the revision shown to the operator. The server recomputes the proposed reservations and commits all changes with a single conditional write. A stale request receives HTTP 409 and the latest snapshot. SQLite is used locally. The AWS path uses a consistent DynamoDB read and conditional PutItem. The entire bounded practice shift occupies one item, with at most 30 calls and 40 recent events. A larger deployment would need partitioning, conflict handling across shifts, and durable auditing.

The local server broadcasts revisions over /updates. Each tab fetches the new state. A background task checks for expired holds every two seconds. Reads and writes also enforce expiry. Starting a trip protects the place until release or check-in. Vehicle motion is illustrative. The desks are different views with shared privileges, not authenticated user roles.

### Data and assumptions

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

[template.yaml](template.yaml) defines an HTTP API, Python Lambda and DynamoDB table. The function uses GetItem and PutItem. Use AWS SAM CLI for validation and packaging when available.

```sh
uv export --no-dev --frozen --no-hashes --no-emit-project --no-header --output-file backend/requirements.txt
sam validate --lint
sam build
```

The template covers HTTP endpoints only. WebSocket broadcasts and background expiry checks run locally. The browser expects same-origin /api routes. Before internet exposure add authentication, rate limits and a same-origin web distribution. No deployment is needed for local development.

## Next milestone

Validate the workflow with outreach staff. Ask how they confirm a bed, how long they can hold it and who handles a cancelled trip. Verify entrance locations and eligibility with local partners before considering field use.

## Credits

Original narrative illustrations generated with OpenAI ImageGen. Manrope and Space Grotesk use the SIL Open Font License, with copies in web/vendor. GSAP 3.13.0 uses the [GSAP standard license](https://gsap.com/standard-license/). Animation respects reduced motion preferences.

Uses aiohttp, NetworkX, boto3, Moto, pytest and Ruff. See pyproject.toml and uv.lock. Development assistance from OpenAI Codex. Include AI tool disclosures in the hackathon writeup.
