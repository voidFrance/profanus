"""O ritmo do scan, num sitio so.

O E1 e o E3 batem no mesmo alvo; se cada um tiver o seu ritmo, o cliente leva com o dobro
dos pedidos. Um `TokenBucket` partilhado (por etapa) mantem a promessa de `--rps`.
"""
from __future__ import annotations

import threading
import time


class TokenBucket:
    """Um token por `1/rps` segundos, com margem de 5 ms."""

    def __init__(self, rps: float):
        try:
            rate = float(rps)
        except (TypeError, ValueError):
            rate = 5.0
        self.rps = rate if rate > 0 else 5.0
        self._tokens = 1.0
        self._last = time.monotonic()
        self._lock = threading.Lock()

    def take(self) -> float:
        with self._lock:
            now = time.monotonic()
            self._tokens = min(1.0, self._tokens + (now - self._last) * self.rps)
            self._last = now
            if self._tokens >= 1.0:
                self._tokens -= 1.0
                return 0.0
            wait = (1.0 - self._tokens) / self.rps
            time.sleep(wait + 0.005)
            self._last = time.monotonic()
            self._tokens = 0.0
            return wait
