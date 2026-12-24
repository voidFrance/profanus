"""E2 — CVE conhecida: fingerprint (E0) -> produto/CPE -> faixa de versão -> candidato.

Offline: a base de CVEs é `fixtures/offline/cve-db.json` (o papel de cpe.sqlite/osv.sqlite).
Online a base pode ser apontada por `PROFANUS_CVE_DB`; o estágio nunca fala com o alvo.
Regra do plano: produto sem CPE conhecido vira INFO, nunca uma CVE inventada.
"""
from __future__ import annotations

import json
import os
import re
import time

from ..contract import Candidate, Context, Coverage, Observation, StageResult, h, write_evidence

STAGE = "e2"


def _db_path() -> str:
    env = os.environ.get("PROFANUS_CVE_DB")
    if env:
        return env
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", "..", "fixtures", "offline", "cve-db.json"))


def _load_db() -> dict:
    try:
        with open(_db_path(), encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return {"products": {}, "aliases": {}}
    if not isinstance(data, dict):
        return {"products": {}, "aliases": {}}
    data.setdefault("products", {})
    data.setdefault("aliases", {})
    return data


def _vtuple(version: str) -> tuple[int, ...]:
    return tuple(int(x) for x in re.findall(r"\d+", version or "")[:6])


def _in_range(version: str, row: dict) -> bool:
    v = _vtuple(version)
    if not v:
        return False
    for key, op in (("versionStartIncluding", lambda a, b: a >= b),
                    ("versionStartExcluding", lambda a, b: a > b),
                    ("versionEndIncluding", lambda a, b: a <= b),
                    ("versionEndExcluding", lambda a, b: a < b)):
        if row.get(key) and not op(v, _vtuple(str(row[key]))):
            return False
    return True


def _components(ctx: Context) -> list[dict]:
    out: list[dict] = []
    prev = ctx.state.get("e0")
    for o in list(getattr(prev, "observations", []) or []):
        if o.kind != "component":
            continue
        name = str((o.data or {}).get("name") or "").strip()
        version = str((o.data or {}).get("version") or "").strip()
        if not name:
            continue
        out.append({"name": name, "version": version,
                    "host": str((o.data or {}).get("host") or o.target or ctx.asset.value),
                    "via": (o.data or {}).get("via") or "header"})
    return out


def _candidate(comp: dict, product_key: str, entry: dict, host: str) -> Candidate:
    cve = str(entry.get("cve") or "")
    title = "CVE " + cve.split("-", 1)[-1] + " em " + comp["name"] + " " + (comp["version"] or "?")
    if entry.get("title"):
        title = str(entry["title"])
    return Candidate(
        stage=STAGE, title=title, cwe=list(entry.get("cwe") or []), cve=[cve] if cve else [],
        endpoint="https://" + host + "/", payload="", confidence="version",
        severity=str(entry.get("severity") or "medium"), cvss=float(entry.get("cvss") or 0.0),
        reachability="exposed", proof="version",
        dedup_key="cve:" + cve + "|" + product_key,
        evidence={"cve": cve, "component": comp["name"], "version": comp["version"],
                  "product_key": product_key, "fixed_version": entry.get("fixed_version", ""),
                  "kev": bool(entry.get("kev")), "epss": entry.get("epss"),
                  "references": ["https://nvd.nist.gov/vuln/detail/" + cve] if cve else []},
    )


def _kb_enrich(c: Candidate) -> None:
    """O que o grafo sabe da exploração deste CVE (maturidade, ferramentas públicas) entra na
    evidência do candidato. Só acrescenta chaves: sem grafo, o candidato fica como estava."""
    from ..kb import KB

    kb = KB.get()
    cve = (c.cve or [""])[0]
    row = kb.cve(cve) if kb and cve else None
    if not row:
        return
    c.evidence["kb"] = {"maturity": row["maturity"], "kev": row["kev"], "epss": row["epss"],
                        "tools": [t for t, _ in row["tools"]], "nuclei": row["nuclei"]}


def run(ctx: Context) -> StageResult:
    t0 = time.time()
    res = StageResult(stage=STAGE)
    if str(getattr(ctx.limits, "profile", "") or "").lower() == "avulso":
        res.coverage.append(Coverage(stage=STAGE, tool="e2", note="fora deste teste"))
        res.seconds = round(time.time() - t0, 3)
        return res
    db = _load_db()
    products: dict = db.get("products") or {}
    aliases: dict = {str(k).lower(): str(v) for k, v in (db.get("aliases") or {}).items()}

    comps = _components(ctx)
    if not comps:
        res.coverage.append(Coverage(stage=STAGE, tool="e0",
                                     note="sem componentes do E0: nada a correlacionar"))
        res.seconds = round(time.time() - t0, 3)
        return res

    rows: list[dict] = []
    by_cve: dict[str, dict] = {}
    for key, product in products.items():
        for entry in product.get("entries") or []:
            for rng in entry.get("ranges") or [{}]:
                row = {"cve": entry.get("cve"), "product_key": key}
                row.update(rng)
                rows.append(row)

    matched = 0
    unmatched = 0
    for comp in comps:
        key = aliases.get(comp["name"].lower(), comp["name"].lower())
        product = products.get(key)
        if not product:
            unmatched += 1
            res.observations.append(Observation(
                stage=STAGE, tool="cpe", target=comp["host"], kind="signal",
                data={"info": "componente sem CPE", "name": comp["name"],
                      "version": comp["version"]}))
            continue
        for entry in product.get("entries") or []:
            ranges = entry.get("ranges") or []
            if ranges and not any(_in_range(comp["version"], r) for r in ranges):
                continue
            c = _candidate(comp, key, entry, comp["host"])
            _kb_enrich(c)
            res.candidates.append(c)
            by_cve[c.cve[0]] = {"name": comp["name"], "version": comp["version"],
                                "cpe": product.get("cpe", ""), "product_key": key,
                                "host": comp["host"]}
            matched += 1

    payload = {
        "asset": ctx.asset.value,
        "db": os.path.basename(_db_path()),
        "components": comps,
        "rows": rows,
        "matches": [
            {"title": c.title, "cve": c.cve, "cvss": c.cvss, "severity": c.severity,
             "fixed_version": c.evidence.get("fixed_version"), "reachability": c.reachability}
            for c in res.candidates
        ],
    }
    entry = write_evidence(ctx, "e2-cve.json", json.dumps(payload, ensure_ascii=False, indent=1),
                           stage=STAGE)
    res.evidence.append(entry)
    for c in res.candidates:
        c.evidence["evidence_path"] = entry["path"]
        c.evidence["sha256"] = entry["sha256"]

    ctx.state["cpe_rows"] = rows
    ctx.state["components"] = by_cve

    res.coverage.append(Coverage(stage=STAGE, tool="cpe-match", tested=len(comps),
                                 skipped=unmatched,
                                 note=str(matched) + " correspondências; " + str(len(rows)) + " faixas"))
    for key in sorted({str(p.get("product_key") or k) for k, p in products.items()}):
        res.coverage.append(Coverage(stage=STAGE, tool="cve:" + key, tested=0,
                                     note="base local " + os.path.basename(_db_path())))
    res.seconds = round(time.time() - t0, 3)
    return res
