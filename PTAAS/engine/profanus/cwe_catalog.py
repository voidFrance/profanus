"""Catálogo local autoritativo da MITRE CWE 5.1 (985 fraquezas, Top 25 2023–2026 e OWASP).

Carrega `data/cwe_5_1.json` sob demanda em memória (< 1 MB), sem depender do
`graph.json` pesado do `profanus-kb`. Serve como fonte primária para CWEs recém-
lançadas (ex.: CWE-1478) e como fallback de remediação/tags para qualquer achado.
"""
from __future__ import annotations

import json
import os
from typing import Any

_CACHE: dict[str, Any] | None = None
_DATA_PATH = os.path.join(os.path.dirname(__file__), "data", "cwe_5_1.json")


def normalize(value: Any) -> str:
    raw = str(value or "").strip().upper()
    if raw.startswith("CWE-"):
        num = raw[4:].strip()
        return f"CWE-{num}" if num.isdigit() else ""
    return f"CWE-{raw}" if raw.isdigit() else ""


def load() -> dict[str, Any]:
    global _CACHE
    if _CACHE is not None:
        return _CACHE
    try:
        with open(_DATA_PATH, encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict) and isinstance(data.get("cwes"), dict):
            _CACHE = data
            return _CACHE
    except (OSError, ValueError):
        pass
    _CACHE = {"version": "", "date": "", "total": 0, "top25_2026": [], "key_views": [], "cwes": {}}
    return _CACHE


def meta() -> dict[str, Any]:
    d = load()
    return {
        "version": d.get("version", ""),
        "date": d.get("date", ""),
        "total": d.get("total", 0),
        "top25_2026": list(d.get("top25_2026") or []),
    }


def get(cwe_id: Any) -> dict[str, Any] | None:
    cid = normalize(cwe_id)
    if not cid:
        return None
    row = (load().get("cwes") or {}).get(cid)
    return dict(row) if isinstance(row, dict) else None


def fix(cwe_id: Any) -> str:
    row = get(cwe_id)
    if not row:
        return ""
    mitigs = row.get("mitigation") or []
    if mitigs:
        return str(mitigs[0])
    desc = str(row.get("description") or "").strip()
    if desc:
        return f"{row.get('name', row['id'])}: {desc}"
    return ""


def top25_2026() -> list[str]:
    return list(load().get("top25_2026") or [])
