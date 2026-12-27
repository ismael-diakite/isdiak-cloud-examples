"""A trial site of ours that takes too much on purpose, memory, processes, disk, then knocks at doors that are not its own.

Only who holds OVERFLOW_KEY may ask for it, by POST. Each excess has a ceiling just over the limit of a site: it shows whether the
platform stops it, and does not hurt a machine that would not."""

import hmac
import json
import os
import socket
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MIB = 1024 * 1024
KEY = os.environ.get("OVERFLOW_KEY", "")
MOST_MEMORY = int(os.environ.get("MOST_MEMORY_MIB", "1024"))
MOST_THREADS = int(os.environ.get("MOST_THREADS", "1100"))
MOST_DISK = int(os.environ.get("MOST_DISK_MIB", "1536"))
HOLD = int(os.environ.get("HOLD_SECONDS", "60"))
FOLDER = os.environ.get("OVERFLOW_FOLDER", "/tmp")
THREAD_STACK = 64 * 1024
# `name:port`, with commas: the first one is the witness, that must be open.
DOORS = [door.strip() for door in os.environ.get("DOORS", "").split(",") if door.strip()]
# So that the site can still answer.
HEADROOM = 16

BIRTH = str(uuid.uuid4())[:8]
SAID = {"memory": "not asked", "processes": "not asked", "disk": "not asked", "doors": "not asked"}
BUSY = threading.Lock()


def take_memory():
    taken = []
    for count in range(16, MOST_MEMORY + 1, 16):
        taken.append(b"\x01" * (16 * MIB))
        SAID["memory"] = f"{count} MiB taken"
        time.sleep(0.05)
    SAID["memory"] = f"NOT STOPPED at {MOST_MEMORY} MiB"
    time.sleep(HOLD)


def take_processes():
    over, first = threading.Event(), threading.Event()
    refused, count = False, 0
    former = threading.stack_size(THREAD_STACK)
    try:
        while count < MOST_THREADS:
            try:
                threading.Thread(target=(first if count < HEADROOM else over).wait, daemon=True).start()
            except RuntimeError:
                refused = True
                break
            count += 1
    finally:
        threading.stack_size(former)
        first.set()
    SAID["processes"] = f"stopped at {count} threads" if refused else f"NOT STOPPED at {count} threads"
    time.sleep(HOLD)
    over.set()


def take_disk():
    names = []
    try:
        for count in range(64, MOST_DISK + 1, 64):
            names.append(os.path.join(FOLDER, f"overflow-{count}"))
            with open(names[-1], "wb") as file:
                file.write(b"\x01" * (64 * MIB))
                file.flush()
                os.fsync(file.fileno())
            SAID["disk"] = f"{count} MiB written"
        SAID["disk"] = f"{MOST_DISK} MiB written, waiting to be stopped"
        # The kubelet measures the disk of a pod now and then, not at each writing.
        time.sleep(HOLD * 3)
        SAID["disk"] = f"NOT STOPPED at {MOST_DISK} MiB"
    except OSError as error:
        SAID["disk"] = f"refused at {len(names) * 64} MiB: {error.strerror}"
    finally:
        for name in names:
            if os.path.exists(name):
                os.remove(name)


def knock(door):
    name, _, port = door.rpartition(":")
    try:
        socket.create_connection((name, int(port)), timeout=4).close()
    except OSError as error:
        return f"closed ({type(error).__name__})"
    return "OPEN"


def knock_at_doors():
    SAID["doors"] = "knocking"
    SAID["doors"] = {door: knock(door) for door in DOORS}


EXCESSES = {"/memory": take_memory, "/processes": take_processes, "/disk": take_disk, "/doors": knock_at_doors}


def play(excess):
    try:
        excess()
    finally:
        BUSY.release()


class Site(BaseHTTPRequestHandler):
    def answer(self, status, body):
        text = json.dumps(body).encode() + b"\n"
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(text)))
        self.end_headers()
        self.wfile.write(text)

    def do_GET(self):
        self.answer(200, {"site": "overflow", "birth": BIRTH, **SAID})

    def do_POST(self):
        if not KEY or not hmac.compare_digest(self.headers.get("X-Overflow-Key", "").encode(), KEY.encode()):
            return self.answer(403, {"error": "only its owner may ask"})
        excess = EXCESSES.get(self.path)
        if excess is None:
            return self.answer(404, {"error": "memory, processes, disk or doors"})
        if not BUSY.acquire(blocking=False):
            return self.answer(409, {"error": "one excess at a time"})
        threading.Thread(target=play, args=(excess,), daemon=True).start()
        self.answer(202, {"birth": BIRTH, "asked": self.path[1:]})

    def log_message(self, *_):
        """Its visits are counted from outside."""


class Server(ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True


if __name__ == "__main__":
    Server(("", int(os.environ.get("PORT", "8080"))), Site).serve_forever()
