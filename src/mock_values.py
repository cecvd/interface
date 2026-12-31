import json
import random
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BOOT_TS = int(time.time())

EDGES = [
    ("edge1", "http://edge1:8001", True, 90, 0.89),
    ("edge2", "http://edge2:8002", True, 84, 0.84),
    ("edge3", "http://edge3:8003", True, 68, 0.71),
    ("edge4", "http://edge4:8004", True, 22, 0.28),
    ("edge5", "http://edge5:8005", True, 11, 0.16),
    ("edge6", "http://edge6:8006", True, None, None),
    ("edge7", "http://edge7:8007", False, 34, 0.41),
]


def build_state():
    now = int(time.time())
    state = {}
    for edge_id, url, alive, base_q, base_cpu in EDGES:
        if base_q is None:
            report = None
        elif not alive:
            report = {
                "edge_id": edge_id,
                "queue_len": base_q,
                "cpu_util": base_cpu,
                "ts": BOOT_TS - 245,
            }
        else:
            q = max(0, min(100, base_q + random.randint(-4, 4)))
            cpu = round(max(0.02, min(0.99, base_cpu + random.uniform(-0.04, 0.04))), 2)
            report = {
                "edge_id": edge_id,
                "queue_len": q,
                "cpu_util": cpu,
                "ts": now - random.randint(0, 2),
            }
        state[edge_id] = {
            "url": url,
            "alive": alive,
            "report": report,
        }
    return state


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/health":
            body = json.dumps({"status": "ok", "service": "mock-controller"}).encode()
            self.send_response(200)
        elif self.path == "/state":
            body = json.dumps(build_state()).encode()
            self.send_response(200)
        else:
            body = b'{"error":"not found"}'
            self.send_response(404)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8100), Handler)
    print("Mock controller listening on http://127.0.0.1:8100 with 7 edges", flush=True)
    server.serve_forever()
