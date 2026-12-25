"""Swedish speech to text over HTTP, for the apps on the same private network. No sign-in: never publish it.

POST /transcribe {"audio": base64, "names": [...]} -> {"text": "..."}
POST /live       the same, for a memo that is still being recorded: quicker and rougher. 503 = busy, ask again later
GET  /health
One thing at a time, in processes of their own (transcribe.py). Nothing said is logged or saved.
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
TIMEOUT = 240
LIVE_TIMEOUT = 20
"""How long the live model stays loaded after it was last asked."""
LIVE_IDLE = 20
SCRIPT = os.path.join(HERE, "transcribe.py")
one_at_a_time = threading.Lock()


class Live:
    """The process that keeps the small model loaded while someone speaks. Only touched with the lock held."""

    def __init__(self) -> None:
        self.process: subprocess.Popen | None = None
        self.used = 0.0

    def ask(self, job: dict) -> dict | None:
        """The answer, or None when the process died or took too long."""
        if self.process is None or self.process.poll() is not None:
            self.stop()
            self.process = subprocess.Popen([sys.executable, SCRIPT, "live"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        process = self.process
        too_long = threading.Timer(LIVE_TIMEOUT, process.kill)
        too_long.start()
        try:
            process.stdin.write(json.dumps(job).encode() + b"\n")
            process.stdin.flush()
            line = process.stdout.readline()
        except OSError:
            line = b""
        finally:
            too_long.cancel()
        self.used = time.monotonic()
        if line:
            return json.loads(line)
        self.stop()
        return None

    def stop(self) -> None:
        if self.process is None:
            return
        self.process.kill()
        self.process.wait()
        for pipe in (self.process.stdin, self.process.stdout):
            try:
                pipe.close()
            except OSError:  # what was not sent yet has nowhere to go
                pass
        self.process = None

    def stop_when_idle(self) -> None:
        while True:
            time.sleep(5)
            with one_at_a_time:
                if self.process is not None and time.monotonic() - self.used > LIVE_IDLE:
                    self.stop()


live = Live()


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
        if self.path not in ("/transcribe", "/live"):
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
        if self.path == "/live":
            return self.live(job)
        with one_at_a_time:
            # Both models at once do not fit in the container's memory.
            live.stop()
            started = time.monotonic()
            try:
                run = subprocess.run([sys.executable, SCRIPT], input=body, capture_output=True, timeout=TIMEOUT)
            except subprocess.TimeoutExpired:
                return self.reply(500, {"error": "took too long"})
            print(f"memo: exit {run.returncode}, {time.monotonic() - started:.1f} s", flush=True)
        if run.returncode == 0:
            return self.reply(200, json.loads(run.stdout))
        # -9 is most often the container's memory limit.
        print(run.stderr.decode(errors="replace")[-2000:], flush=True)
        self.reply(422 if run.returncode == 3 else 500, {"error": "could not transcribe"})

    def live(self, job: dict) -> None:
        # Never waits in line: by then the speaker has said more, and asks again with that.
        if not one_at_a_time.acquire(blocking=False):
            return self.reply(503, {"error": "busy"})
        try:
            started = time.monotonic()
            answer = live.ask(job)
            print(f"live: {'ok' if answer else 'failed'}, {time.monotonic() - started:.1f} s", flush=True)
        finally:
            one_at_a_time.release()
        if answer is None:
            return self.reply(500, {"error": "could not transcribe"})
        self.reply(422 if "error" in answer else 200, answer)

    def log_message(self, *_: object) -> None:
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "9000"))
    threading.Thread(target=live.stop_when_idle, daemon=True).start()
    print(f"transcribe: listening on :{port}", flush=True)
    ThreadingHTTPServer(("", port), Handler).serve_forever()
