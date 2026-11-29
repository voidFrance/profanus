"""loadgen.py — carga controlada (urllib + threads, stdlib) contra o app local.

Mede por caso: contagem de status, p50/p95/max e a RSS do processo Next antes/depois.
"""
import concurrent.futures as cf
import os
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("BASE", "http://127.0.0.1:3100")
LABEL = sys.argv[1] if len(sys.argv) > 1 else "run"


def rss_kb():
    out = subprocess.run(["pgrep", "-f", "next-server|next dev"], capture_output=True, text=True).stdout.split()
    for pid in out:
        try:
            with open(f"/proc/{pid}/status") as fh:
                for line in fh:
                    if line.startswith("VmRSS"):
                        return int(line.split()[1])
        except OSError:
            continue
    return -1


def hit(kind, i):
    url = BASE + "/dashboard"
    data = None
    headers = {"User-Agent": "profanus-loadgen/0.1"}
    method = "GET"
    if kind == "api":
        url = BASE + "/api/auth/session"
    elif kind == "login":
        url, method = BASE + "/api/auth/login", "POST"
        data = b'{"email":"a@b.c","password":"x"}'
        headers.update({"content-type": "application/json", "origin": BASE})
    elif kind == "big":
        url, method = BASE + "/api/auth/login", "POST"
        data = b'{"email":"a@b.c","password":"' + b"a" * (10 * 1024 * 1024) + b'"}'
        headers.update({"content-type": "application/json", "origin": BASE})
    elif kind == "weird":
        for n in range(200):
            headers[f"x-r{n}"] = str(n)
    elif kind == "longurl":
        url = BASE + "/dashboard?" + "a" * 8000
    elif kind == "nohost":
        url = BASE + "/dashboard"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            r.read(1024)
            code = r.status
    except urllib.error.HTTPError as e:
        code = e.code
    except Exception as ex:  # noqa: BLE001
        code = type(ex).__name__
    return code, time.perf_counter() - t0


CASES = [("page", 40, 20), ("api", 40, 20), ("login", 40, 20),
         ("weird", 20, 10), ("longurl", 10, 5), ("nohost", 5, 2), ("big", 3, 1)]

print(f"== {LABEL}  base={BASE}  rss_antes={rss_kb()} kB")
for kind, n, par in CASES:
    with cf.ThreadPoolExecutor(max_workers=par) as pool:
        res = list(pool.map(lambda i, k=kind: hit(k, i), range(n)))
    codes = {}
    for c, _ in res:
        codes[str(c)] = codes.get(str(c), 0) + 1
    ts = sorted(t for _, t in res)
    p = lambda q: ts[min(len(ts) - 1, int(len(ts) * q))]
    print(f"[{kind} x{n} P{par}]  status={dict(sorted(codes.items()))}  "
          f"p50={p(0.5):.3f}s p95={p(0.95):.3f}s max={ts[-1]:.3f}s")
print(f"rss_depois={rss_kb()} kB")
