"""Progresso ao vivo de uma etapa: um JSON por etapa, reescrito enquanto ela corre.

O motor escreve em ``<out>/progress/<etapa>.live.json`` (o ``<etapa>.json`` ao lado
 e a chave da cache de resume: nao lhe toca); o app (que corre no mesmo host, como
``profanus``) le esses ficheiros para mostrar a varredura a acontecer, em vez de uma tela
parada ate o fim. Nada aqui pode falhar o run: erro de escrita e ignorado.
"""
from __future__ import annotations

import json
import os
import threading
import time

MAX_STEPS = 80

_LOCK = threading.Lock()
_DIR: "str | None" = None
_STAGE: "str | None" = None
_STEPS: "list[dict]" = []
_STARTED = 0.0


def _iso(ts: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts))


def _path() -> "str | None":
    if _DIR is None or _STAGE is None:
        return None
    return os.path.join(_DIR, "progress", "%s.live.json" % _STAGE)


def _write(state: str, extra: "dict | None" = None) -> None:
    p = _path()
    if p is None:
        return
    body = {
        "stage": _STAGE,
        "state": state,
        "started_at": _iso(_STARTED) if _STARTED else None,
        "updated_at": _iso(time.time()),
        "seconds": round(time.time() - _STARTED, 1) if _STARTED else 0,
        "steps": list(_STEPS[-MAX_STEPS:]),
    }
    if extra:
        body.update(extra)
    try:
        import tempfile
        d = os.path.dirname(p)
        os.makedirs(d, mode=0o700, exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix=".live-", suffix=".tmp", dir=d)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(body, f, ensure_ascii=False)
        os.replace(tmp, p)      # o leitor nunca ve um ficheiro pela metade
    except OSError:
        pass


def set_dir(out: str) -> None:
    global _DIR
    with _LOCK:
        _DIR = out


def begin(stage: str) -> None:
    """Marca o inicio de uma etapa (uma etapa nova zera os passos da anterior)."""
    global _STAGE, _STEPS, _STARTED
    with _LOCK:
        _STAGE = stage
        _STEPS = []
        _STARTED = time.time()
        _write("running")


def step(name: str, detail: str = "") -> None:
    """Registra que ferramenta esta a correr agora (chamado por tisme.run)."""
    if _STAGE is None:
        return
    with _LOCK:
        _STEPS.append({"step": str(name)[:40], "detail": str(detail)[:160],
                       "at": _iso(time.time())})
        _write("running")


def finish(state: str = "done", **extra) -> None:
    global _STAGE
    with _LOCK:
        payload = {"finished_at": _iso(time.time())}
        payload.update(extra)
        _write(state, payload)
        _STAGE = None
