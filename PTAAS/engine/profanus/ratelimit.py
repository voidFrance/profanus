"""O ritmo do scan, num sitio so.

O E1 e o E3 batem no mesmo alvo; se cada um tiver o seu ritmo, o cliente leva com o dobro
dos pedidos. Um `TokenBucket` partilhado (por etapa) mantem a promessa de `--rps`.
"""
from __future__ import annotations

import math
import threading
import time


class TokenBucket:
    """Um token por `1/rps` segundos, com margem de 5 ms."""

    def __init__(self, rps: float, max_rps: float | None = None):
        fallback = 5.0
        if max_rps is not None:
            try:
                cap = float(max_rps)
                if math.isfinite(cap) and cap > 0:
                    fallback = min(fallback, cap)
            except (TypeError, ValueError):
                pass
        try:
            rate = float(rps)
        except (TypeError, ValueError):
            rate = fallback
        if not math.isfinite(rate) or rate <= 0:
            rate = fallback
        if max_rps is not None and math.isfinite(float(max_rps)) and float(max_rps) > 0:
            rate = min(rate, float(max_rps))
        self.rps = rate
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
