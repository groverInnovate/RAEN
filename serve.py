import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from backend.raen.api import dispatch, storage

ASSETS = {
    "/" + p.relative_to("web").as_posix()
    for p in Path("web").rglob("*")
    if p.is_file() and p.suffix in {".css", ".js", ".pbf", ".html", ".txt"}
}


class Web(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/"):
            return self.respond("")
        if self.path.split("?")[0] not in ASSETS | {"/"}:
            return self.send_error(404)
        super().do_GET()

    def do_POST(self):
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415)
        size = int(self.headers.get("Content-Length", 0))
        if not 0 < size <= 1024:
            return self.send_error(400)
        self.respond(self.rfile.read(size))

    def respond(self, body):
        status, payload = dispatch(self.command, self.path, body)
        output = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(output)


if __name__ == "__main__":
    storage()

    def web(*args):
        return Web(*args, directory=str(Path(__file__).parent / "web"))

    print("RAEN http://127.0.0.1:8787", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8787), web).serve_forever()
