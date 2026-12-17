"""Exercise the HTTP and WebSocket boundary using a disposable local shift."""

import asyncio

from aiohttp.test_utils import TestClient, TestServer

import serve
from backend.raen import api
from backend.raen.store import Local


def test_shared_shift(tmp_path, monkeypatch):
    store = Local(tmp_path / "test.sqlite")
    monkeypatch.setattr(api, "storage", lambda: store)
    monkeypatch.setattr(serve, "storage", lambda: store)

    async def exercise():
        async with TestClient(TestServer(serve.build())) as client:
            origin = str(client.make_url("/")).rstrip("/")
            async with client.ws_connect("/updates", origin=origin) as desk:
                await desk.receive_str(timeout=2)

                async def post(revision, action, **kwargs):
                    response = await client.post(
                        "/api/shift",
                        json={"revision": revision, "action": action, **kwargs},
                    )
                    assert response.status == 200
                    assert await desk.receive_str(timeout=2) == str(revision + 1)
                    snapshot = await (await client.get("/api/shift")).json()
                    assert snapshot["revision"] == revision + 1
                    return snapshot

                await post(0, "reserve")
                stale = await client.post(
                    "/api/shift", json={"revision": 0, "action": "reserve"}
                )
                assert stale.status == 409
                await post(1, "depart", call=16)
                arrived = await post(2, "arrive", call=16)
                assert arrived["bookings"]["16"]["status"] == "in"

    asyncio.run(exercise())
