import json
import random
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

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

# Lifecycle cycle for edge2: overloaded -> crashed -> restarting -> healthy -> repeat.
CYCLE_EDGE = "edge2"
CYCLE_STEPS = [
    ("overloaded", 10),
    ("crashed", 7),
    ("restarting", 6),
    ("healthy", 10),
]
CYCLE_TOTAL = sum(duration for _, duration in CYCLE_STEPS)

MAX_LOGS = 300
_logs_lock = threading.Lock()
_logs = deque(maxlen=MAX_LOGS)
_next_log_id = 1
_last_emit_ts = 0
_last_cycle_phase = None
_last_cycle_number = -1
_cycle_last_report_ts = BOOT_TS


def _append_log(edge_id, level, msg, ts=None, fields=None):
    global _next_log_id
    entry = {
        "id": f"log-{_next_log_id}",
        "edge_id": edge_id,
        "level": level,
        "msg": msg,
        "ts": int(time.time()) if ts is None else ts,
    }
    if fields:
        entry["fields"] = fields
    _next_log_id += 1
    _logs.appendleft(entry)


def seed_logs():
    with _logs_lock:
        initial = [
            ("edge7", "INFO", "edge status updated", BOOT_TS - 320, {"alive": True}),
            ("edge7", "DEBUG", "report accepted", BOOT_TS - 245, {"queue_len": 34, "cpu_util": 0.41}),
            ("edge7", "WARN", "edge status updated", BOOT_TS - 230, {"alive": False, "reason": "lwt offline"}),
            ("edge7", "ERROR", "heartbeat timeout exceeded", BOOT_TS - 228, {"last_seen_sec": 228}),
            ("edge6", "INFO", "edge status updated", BOOT_TS - 120, {"alive": True}),
            ("edge6", "WARN", "report rejected", BOOT_TS - 90, {"reason": "missing field", "field": "ts"}),
            ("edge5", "INFO", "edge status updated", BOOT_TS - 110, {"alive": True}),
            ("edge5", "DEBUG", "report accepted", BOOT_TS - 40, {"queue_len": 11, "cpu_util": 0.16}),
            ("edge4", "INFO", "edge status updated", BOOT_TS - 105, {"alive": True}),
            ("edge4", "DEBUG", "report accepted", BOOT_TS - 35, {"queue_len": 22, "cpu_util": 0.28}),
            ("edge3", "INFO", "edge status updated", BOOT_TS - 100, {"alive": True}),
            ("edge3", "WARN", "queue load above busy threshold", BOOT_TS - 25, {"queue_len": 68, "threshold": 60}),
            ("edge2", "INFO", "edge status updated", BOOT_TS - 95, {"alive": True}),
            ("edge2", "WARN", "queue overloaded", BOOT_TS - 60, {"queue_len": 96, "threshold": 80}),
            ("edge2", "ERROR", "node crashed after overload", BOOT_TS - 52, {"reason": "oom_kill", "queue_len": 98, "cpu_util": 0.99}),
            ("edge2", "WARN", "node restarting", BOOT_TS - 46, {"attempt": 1}),
            ("edge2", "INFO", "node back online after restart", BOOT_TS - 40, {"restarts": 1}),
            ("edge2", "WARN", "queue overloaded", BOOT_TS - 20, {"queue_len": 84, "threshold": 80}),
            ("edge1", "INFO", "edge status updated", BOOT_TS - 90, {"alive": True}),
            ("edge1", "WARN", "queue overloaded", BOOT_TS - 15, {"queue_len": 90, "threshold": 80}),
            ("edge1", "ERROR", "chunk deadline missed", BOOT_TS - 10, {"clip_id": "ipl_final_01", "chunk": 14, "bitrate_kbps": 4000}),
        ]
        for edge_id, level, msg, ts, fields in initial:
            _append_log(edge_id, level, msg, ts=ts, fields=fields)


def _get_cycle_phase(now):
    elapsed = max(0, now - BOOT_TS)
    cycle_num = elapsed // CYCLE_TOTAL
    offset = elapsed % CYCLE_TOTAL
    acc = 0
    for phase, duration in CYCLE_STEPS:
        if offset < acc + duration:
            return phase, cycle_num, offset - acc, duration
        acc += duration
    return "healthy", cycle_num, 0, 10


def _apply_cycle_edge(edge_id, url, now):
    global _last_cycle_phase, _last_cycle_number, _cycle_last_report_ts

    phase, cycle_num, step_elapsed, step_dur = _get_cycle_phase(now)
    restarts = 1 + cycle_num + (1 if phase == "healthy" else 0)

    if phase != _last_cycle_phase or cycle_num != _last_cycle_number:
        with _logs_lock:
            if phase == "overloaded":
                _append_log(
                    edge_id,
                    "WARN",
                    "queue overloaded",
                    ts=now,
                    fields={"queue_len": 94, "cpu_util": 0.96, "threshold": 80},
                )
            elif phase == "crashed":
                _append_log(
                    edge_id,
                    "ERROR",
                    "node crashed after overload",
                    ts=now,
                    fields={"reason": "oom_kill", "queue_len": 98, "cpu_util": 0.99},
                )
            elif phase == "restarting":
                _append_log(
                    edge_id,
                    "WARN",
                    "node restarting",
                    ts=now,
                    fields={"attempt": restarts},
                )
            elif phase == "healthy":
                _append_log(
                    edge_id,
                    "INFO",
                    "node back online after restart",
                    ts=now,
                    fields={"restarts": restarts, "queue_len": 18},
                )
        _last_cycle_phase = phase
        _last_cycle_number = cycle_num

    if phase == "overloaded":
        q = min(100, 86 + int((step_elapsed / max(1, step_dur)) * 13))
        cpu = round(min(0.99, 0.87 + (step_elapsed / max(1, step_dur)) * 0.12), 2)
        _cycle_last_report_ts = now
        return {
            "url": url,
            "alive": True,
            "phase": "overloaded",
            "restarts": restarts,
            "report": {
                "edge_id": edge_id,
                "queue_len": q,
                "cpu_util": cpu,
                "ts": now,
            },
        }
    if phase == "crashed":
        return {
            "url": url,
            "alive": False,
            "phase": "crashed",
            "restarts": restarts,
            "report": {
                "edge_id": edge_id,
                "queue_len": 98,
                "cpu_util": 0.99,
                "ts": _cycle_last_report_ts,
            },
        }
    if phase == "restarting":
        return {
            "url": url,
            "alive": False,
            "phase": "restarting",
            "restarts": restarts,
            "report": {
                "edge_id": edge_id,
                "queue_len": 0,
                "cpu_util": round(0.10 + random.uniform(0.0, 0.15), 2),
                "ts": now,
            },
        }
    # healthy recovery ramp back toward load
    q = max(8, min(55, 16 + step_elapsed * 3 + random.randint(-2, 2)))
    cpu = round(max(0.10, min(0.62, 0.18 + step_elapsed * 0.03 + random.uniform(-0.02, 0.02))), 2)
    _cycle_last_report_ts = now
    return {
        "url": url,
        "alive": True,
        "phase": "healthy",
        "restarts": restarts,
        "report": {
            "edge_id": edge_id,
            "queue_len": q,
            "cpu_util": cpu,
            "ts": now,
        },
    }


def _maybe_emit_live_logs(state, now):
    global _last_emit_ts
    with _logs_lock:
        if now - _last_emit_ts < 2:
            return
        _last_emit_ts = now

        live_edges = [
            (edge_id, info["report"])
            for edge_id, info in state.items()
            if info["alive"] and info["report"] is not None
        ]
        if not live_edges:
            return

        edge_id, report = random.choice(live_edges)
        q = report["queue_len"]
        cpu = report["cpu_util"]
        if q > 80:
            _append_log(
                edge_id,
                "WARN",
                "queue overloaded",
                ts=now,
                fields={"queue_len": q, "cpu_util": cpu, "threshold": 80},
            )
        elif q > 60:
            _append_log(
                edge_id,
                "INFO",
                "queue load busy",
                ts=now,
                fields={"queue_len": q, "cpu_util": cpu},
            )
        else:
            _append_log(
                edge_id,
                "DEBUG",
                "report accepted",
                ts=now,
                fields={"queue_len": q, "cpu_util": cpu},
            )


def build_state():
    now = int(time.time())
    state = {}
    for edge_id, url, alive, base_q, base_cpu in EDGES:
        if edge_id == CYCLE_EDGE:
            state[edge_id] = _apply_cycle_edge(edge_id, url, now)
            continue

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
    _maybe_emit_live_logs(state, now)
    return state


def query_logs(params):
    edge_filter = params.get("edge_id", [""])[0].strip()
    level_filter = params.get("level", [""])[0].strip().upper()
    raw_limit = params.get("limit", ["200"])[0].strip()
    try:
        limit = max(1, min(MAX_LOGS, int(raw_limit)))
    except ValueError:
        limit = 200

    with _logs_lock:
        result = []
        for entry in _logs:
            if edge_filter and entry["edge_id"] != edge_filter:
                continue
            if level_filter and entry["level"].upper() != level_filter:
                continue
            result.append(entry)
            if len(result) >= limit:
                break
    return result


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            body = json.dumps({"status": "ok", "service": "mock-controller"}).encode()
            self.send_response(200)
        elif parsed.path == "/state":
            body = json.dumps(build_state()).encode()
            self.send_response(200)
        elif parsed.path == "/logs":
            params = parse_qs(parsed.query)
            body = json.dumps(query_logs(params)).encode()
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
    seed_logs()
    server = ThreadingHTTPServer(("127.0.0.1", 8100), Handler)
    print(
        "Mock controller listening on http://127.0.0.1:8100 with 7 edges (edge2 cycles overload -> crashed -> restarting -> healthy)",
        flush=True,
    )
    server.serve_forever()
