"""Loopback-only simulation server. WebSocket messages invalidate stale views."""

import asyncio
from pathlib import Path

from aiohttp import web

from backend.raen.api import dispatch, storage
from backend.raen.shift import shift

ROOT = Path(__file__).parent / "web"


def build():
    app = web.Application(client_max_size=2048)
    peers = set()
    last = -1

    async def notify(version):
        nonlocal last
        if version <= last:
            return
        last = version
        await asyncio.gather(
            *(p.send_str(str(last)) for p in list(peers)), return_exceptions=True
        )

    async def updates(request):
        if request.headers.get("Origin") != "http://" + request.host:
            raise web.HTTPForbidden()
        ws = web.WebSocketResponse(heartbeat=20)
        await ws.prepare(request)
        peers.add(ws)
        try:
            await ws.send_str(str(last))
            async for _ in ws:
                pass
        finally:
            peers.discard(ws)
        return ws

    async def api(request):
        if request.method == "POST" and request.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType()
        status, result = await asyncio.to_thread(
            dispatch, request.method, request.path, await request.read()
        )
        if "revision" in result:
            await notify(result["revision"])
        return web.json_response(
            result, status=status, headers={"Cache-Control": "no-store"}
        )

    async def sweep():
        while True:
            await asyncio.sleep(2)
            state = await asyncio.to_thread(storage().read_shift)
            if state and any(b["status"] == "held" for b in state["bookings"].values()):
                _, result = await asyncio.to_thread(shift, storage())
                if "revision" in result:
                    await notify(result["revision"])

    async def lifespan(app):
        storage()
        task = asyncio.create_task(sweep())
        yield
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        for ws in list(peers):
            await ws.close()

    app.cleanup_ctx.append(lifespan)
    app.router.add_get("/updates", updates)
    app.router.add_route("*", "/api/{name}", api)

    async def file(request):
        path = request.path.lstrip("/") or "index.html"
        target = (ROOT / path).resolve()
        if (
            not target.is_relative_to(ROOT)
            or target.suffix
            not in {".css", ".js", ".html", ".pbf", ".txt", ".woff2", ".png"}
            or not target.is_file()
        ):
            raise web.HTTPNotFound()
        return web.FileResponse(target, headers={"Cache-Control": "no-cache"})

    app.router.add_get("/{path:.*}", file)
    return app


if __name__ == "__main__":
    web.run_app(build(), host="127.0.0.1", port=8787)
