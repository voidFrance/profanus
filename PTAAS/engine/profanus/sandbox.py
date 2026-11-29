"""Rede determinística do modo offline: respostas gravadas em fixtures/offline/http.json.

Não é uma etapa; é a camada de transporte usada pelo CLI quando `--offline` está activo.
As etapas recebem estas funções por `ctx.state` (http, http_full, probe), nunca por import
entre etapas.
"""
from __future__ import annotations

import json
import os
import urllib.parse

from . import tisme

_CACHE: dict | None = None


def _load() -> dict:
    global _CACHE
    if _CACHE is None:
        path = os.path.join(tisme.fixtures_dir(), "http.json")
        try:
            with open(path, encoding="utf-8") as f:
                _CACHE = json.load(f)
        except OSError:
            _CACHE = {}
    return _CACHE


def _match(url: str) -> dict:
    data = _load()
    parts = urllib.parse.urlsplit(url)
    path = parts.path or "/"
    if path in data:
        return data[path]
    for key, value in data.items():
        if key.endswith("*") and path.startswith(key[:-1]):
            return value
    return {"status": 404, "headers": {}, "body": ""}


def http_text(url: str, timeout: int = 20) -> tuple[int, str]:
    """GET -> (status, corpo texto). Assinatura usada pelo E1."""
    r = _match(url)
    return int(r.get("status", 200)), str(r.get("body", ""))


def http_full(url: str, timeout: int = 20, origin: str | None = None) -> tuple[int, dict, bytes]:
    """GET -> (status, headers, corpo bytes). Assinatura usada pelo E3.

    Se `origin` for enviado, o fixture pode declarar `cors_origin` para simular
    a resposta CORS daquele endpoint.
    """
    r = _match(url)
    headers = dict(r.get("headers") or {})
    if origin and r.get("cors_origin"):
        headers["access-control-allow-origin"] = str(r["cors_origin"])
        if r.get("cors_credentials"):
            headers["access-control-allow-credentials"] = "true"
    return int(r.get("status", 200)), headers, str(r.get("body", "")).encode("utf-8")


def probe(url: str) -> tuple[int, str]:
    """Probe dos portões do E4: estável, excepto quando há reflexo de <script>."""
    status, body = http_text(url)
    query = urllib.parse.urlsplit(url).query
    if "<script>" in urllib.parse.unquote_plus(query):
        return status, body + " reflexo: <script>alert(1)</script>"
    return status, body


def configure(ctx) -> None:
    ctx.state["http"] = http_text
    ctx.state["http_full"] = http_full
    ctx.state["probe"] = probe
    ctx.state["offline"] = True
