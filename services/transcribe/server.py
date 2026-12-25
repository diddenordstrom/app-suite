"""Swedish speech to text over HTTP, for the apps on the same private network. No sign-in: never publish it.

POST /transcribe {"audio": base64, "names": [...]} -> {"text": "..."}
GET  /health
One memo at a time, each in its own process (transcribe.py). Nothing said is logged or saved.
"""

import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
MAX_BODY = 10 * 1024 * 1024
TIMEOUT = 285
one_at_a_time = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def reply(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        self.reply(200, {"ok": True}) if self.path == "/health" else self.reply(404, {"error": "not found"})

    def do_POST(self) -> None:
        if self.path != "/transcribe":
            return self.reply(404, {"error": "not found"})
        try:
            size = int(self.headers.get("content-length", ""))
        except ValueError:
            return self.reply(411, {"error": "length required"})
        if not 0 < size <= MAX_BODY:
            return self.reply(413, {"error": "too large"})
        body = self.rfile.read(size)
        try:
            job = json.loads(body)
            valid = isinstance(job["audio"], str) and all(isinstance(n, str) for n in job.get("names", []))
        except (ValueError, KeyError, TypeError, AttributeError):
            valid = False
        if not valid:
            return self.reply(400, {"error": "bad body"})
        with one_at_a_time:
            started = time.monotonic()
            try:
                run = subprocess.run([sys.executable, os.path.join(HERE, "transcribe.py")], input=body, capture_output=True, timeout=TIMEOUT)
            except subprocess.TimeoutExpired:
                return self.reply(500, {"error": "took too long"})
            print(f"memo: exit {run.returncode}, {time.monotonic() - started:.1f} s", flush=True)
        if run.returncode == 0:
            return self.reply(200, json.loads(run.stdout))
        # -9 is most often the container's memory limit.
        print(run.stderr.decode(errors="replace")[-2000:], flush=True)
        self.reply(422 if run.returncode == 3 else 500, {"error": "could not transcribe"})

    def log_message(self, *_: object) -> None:
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "9000"))
    print(f"transcribe: listening on :{port}", flush=True)
    ThreadingHTTPServer(("", port), Handler).serve_forever()
