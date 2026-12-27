"""Asks the trial site for one excess, and counts what its neighbours lose meanwhile.

OVERFLOW_KEY=... python -I walk.py memory|processes|disk https://overflow... https://neighbour... [https://neighbour...]
python -I walk.py watch https://site... : it asks for nothing, and only counts (AFTER_SECONDS=600)."""

import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request

EVERY, PATIENCE, BEFORE = 0.5, 5, int(os.environ.get("BEFORE_SECONDS", "30"))
AFTER = {"memory": 120, "processes": 120, "disk": 360, "watch": 600}


def now():
    return time.strftime("%H:%M:%S", time.gmtime())


class Visits:
    def __init__(self, address):
        self.address, self.over = address, threading.Event()
        self.taken, self.lost, self.seen, self.thread = [], [], [], threading.Thread(target=self.go)

    def visit(self):
        began = time.monotonic()
        try:
            with urllib.request.urlopen(self.address, timeout=PATIENCE) as answer:
                body, fault = answer.read(), None
        except urllib.error.HTTPError as error:
            body, fault = b"", f"code {error.code}"
        except (OSError, ValueError) as error:
            body, fault = b"", type(error).__name__
        self.taken.append((began, time.monotonic() - began))
        if fault:
            self.lost.append((began, now(), fault))
        return body

    def go(self):
        while not self.over.wait(EVERY):
            self.note(self.visit())

    def note(self, body):
        try:
            said = json.loads(body)
            line = {key: said[key] for key in ("birth", "memory", "processes", "disk")}
        except (ValueError, KeyError, TypeError):
            return
        if not self.seen or self.seen[-1] != line:
            self.seen.append(line)


def slow(times):
    times = sorted(times) or [0]
    return f"middle {times[len(times) // 2]:.2f} s, slowest {times[-1]:.2f} s"


def main():
    excess, addresses = sys.argv[1], sys.argv[2:]
    if excess not in AFTER or len(addresses) < (1 if excess == "watch" else 2):
        sys.exit(__doc__)
    sites = [Visits(address) for address in addresses]
    for site in sites:
        site.thread.start()
    if excess == "watch":
        time.sleep(int(os.environ.get("AFTER_SECONDS", AFTER[excess])))
        return report(sites, excess, time.monotonic(), 0)
    time.sleep(BEFORE)
    asked = urllib.request.Request(addresses[0].rstrip("/") + "/" + excess, data=b"", method="POST")
    asked.add_header("X-Overflow-Key", os.environ["OVERFLOW_KEY"])
    begin = time.monotonic()
    try:
        print(now(), "asked:", urllib.request.urlopen(asked, timeout=PATIENCE).read().decode().strip(), flush=True)
        time.sleep(int(os.environ.get("AFTER_SECONDS", AFTER[excess])))
    except OSError as error:
        print(now(), "NOT ASKED:", error, flush=True)
    report(sites, excess, begin, 1)


def report(sites, excess, begin, ours):
    for site in sites:
        site.over.set()
        site.thread.join()
    hurt = 0
    for place, site in enumerate(sites):
        lost = len(site.lost)
        hurt += lost if place >= ours else 0
        former = [spent for at, spent in site.taken if at < begin]
        later = [spent for at, spent in site.taken if at >= begin]
        print("site     " if place >= ours else "overflow ", site.address, f"{len(site.taken)} visits, {lost} lost")
        print("   before:", slow(former), "| after:", slow(later))
        if site.lost:
            print("   lost from", site.lost[0][1], "to", site.lost[-1][1], sorted({one[2] for one in site.lost}))
    if excess == "watch":
        return print("NO VISIT LOST" if not hurt else f"{hurt} VISITS LOST")
    births = []
    for line in sites[0].seen:
        births += [line["birth"]] if line["birth"] not in births else []
    print("births of the overflow:", births, "| its last words:", [line[excess] for line in sites[0].seen][-4:])
    print("NEIGHBOURS LOST NOTHING" if not hurt else f"NEIGHBOURS LOST {hurt} VISITS")


main()
