"""E2 — CVE conhecida: fingerprint (E0) -> produto/CPE -> faixa de versão -> candidato.

Offline: a base de CVEs é `fixtures/offline/cve-db.json` (o papel de cpe.sqlite/osv.sqlite).
Online a base pode ser apontada por `PROFANUS_CVE_DB`; o estágio nunca fala com o alvo.
Quando o grafo `profanus-kb` está disponível, os ranges OSV/NVD dele são a fonte
principal e a base local serve de complemento. Regra do plano: produto sem CPE
conhecido ou CVE sem faixa vira INFO/não verificável, nunca uma CVE inventada.
"""
from __future__ import annotations

import json
import os
import time
from collections import defaultdict

from .. import progress as live
from ..contract import Candidate, Context, Coverage, Observation, StageResult, write_evidence
from ..kb import KB, version_in_range, version_tuple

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


def _in_range(version: str, row: dict) -> bool:
    return version_in_range(version, row)


def _components(ctx: Context) -> list[dict]:
    out: list[dict] = []
    vistos: set[tuple[str, str, str]] = set()
    # O E0 guarda os componentes de httpx. Um coletor nuclei que produza
    # `kind=component` entra pelo mesmo contrato, sem E2 conhecer a ferramenta.
    for etapa in ("e0", "e1"):
        prev = ctx.state.get(etapa)
        for o in list(getattr(prev, "observations", []) or []):
            if o.kind != "component":
                continue
            name = str((o.data or {}).get("name") or "").strip()
            version = str((o.data or {}).get("version") or "").strip()
            if not name:
                continue
            host = str((o.data or {}).get("host") or o.target or ctx.asset.value)
            chave = (name.lower(), version, host)
            if chave in vistos:
                continue
            vistos.add(chave)
            out.append({"name": name, "version": version, "host": host,
                        "via": (o.data or {}).get("via") or o.tool or "header"})
    return out


def _numero(valor) -> float:
    try:
        return float(valor or 0.0)
    except (TypeError, ValueError):
        return 0.0


def _severidade(entry: dict) -> str:
    sev = str(entry.get("severity") or "").lower()
    if sev in ("critical", "high", "medium", "low", "info"):
        return sev
    cvss = _numero(entry.get("cvss"))
    if cvss >= 9.0:
        return "critical"
    if cvss >= 7.0:
        return "high"
    if cvss >= 4.0:
        return "medium"
    if cvss > 0:
        return "low"
    return "medium"


def _fixed_version(ranges: list[dict]) -> str:
    for row in ranges:
        if row.get("fixed"):
            return str(row["fixed"])
    return ""


def _entry_do_no(node: dict, ranges: list[dict]) -> dict:
    cwe = node.get("cwe") or []
    if isinstance(cwe, str):
        cwe = [cwe]
    return {
        "cve": node.get("id"),
        "title": node.get("label") or "",
        "from_kb": True,
        "cwe": list(cwe),
        "severity": node.get("severity"),
        "cvss": node.get("cvss"),
        "kev": bool(node.get("kev")),
        "epss": node.get("epss"),
        "fixed_version": _fixed_version(ranges),
        "version_source": node.get("version_source") or "",
        "version_checked_at": node.get("version_checked_at") or "",
        "ranges": ranges,
    }


def _candidate(comp: dict, product_key: str, entry: dict, host: str) -> Candidate:
    cve = str(entry.get("cve") or "")
    title = "CVE " + cve.split("-", 1)[-1] + " em " + comp["name"] + " " + (comp["version"] or "?")
    if entry.get("from_kb"):
        title = "versão desatualizada: " + comp["name"] + " " + (comp["version"] or "?") + " — " + cve
    elif entry.get("title"):
        title = str(entry["title"])
    evidencia = {
        "cve": cve, "component": comp["name"], "version": comp["version"],
        "product_key": product_key, "fixed_version": entry.get("fixed_version", ""),
        "kev": bool(entry.get("kev")), "epss": entry.get("epss"),
        "advisory_title": entry.get("title", ""),
        "version_status": "versao_desatualizada",
        "version_source": entry.get("version_source", ""),
        "version_checked_at": entry.get("version_checked_at", ""),
        "version_ranges": list(entry.get("ranges") or []),
        "version_ranges_todas": list(entry.get("all_ranges") or entry.get("ranges") or []),
        "references": ["https://nvd.nist.gov/vuln/detail/" + cve] if cve else [],
    }
    return Candidate(
        stage=STAGE, title=title, cwe=list(entry.get("cwe") or []), cve=[cve] if cve else [],
        endpoint="https://" + host + "/", payload="", confidence="version",
        severity=_severidade(entry), cvss=_numero(entry.get("cvss")), reachability="exposed",
        proof="version", dedup_key="cve:" + cve + "|" + product_key,
        evidence=evidencia,
    )


def _kb_enrich(c: Candidate) -> None:
    """O que o grafo sabe da exploração deste CVE entra na evidência.

    Só acrescenta chaves: sem grafo, o candidato fica como estava. As faixas de
    versão já colocadas pelo E2 são preservadas.
    """
    from ..kb import KB

    kb = KB.get()
    cve = (c.cve or [""])[0]
    row = kb.cve(cve) if kb and cve else None
    if not row:
        return
    base = dict(c.evidence.get("kb") or {})
    base.update({"maturity": row["maturity"], "kev": row["kev"], "epss": row["epss"],
                 "tools": [t for t, _ in row["tools"]], "nuclei": row["nuclei"]})
    if row.get("version_source"):
        base["version_source"] = row["version_source"]
    if row.get("version_checked_at"):
        base["version_checked_at"] = row["version_checked_at"]
    c.evidence["kb"] = base


def _observacao_estado(res: StageResult, comp: dict, status: str, cves: list[str]) -> None:
    """Um sinal agregado por estado, sem mil observações para mil CVEs."""
    if not cves:
        return
    texto = {
        "fora_da_faixa": "versão fora da faixa afetada",
        "nao_verificavel": "não verificável: CVE sem faixa de versão para este componente",
    }.get(status, status)
    res.observations.append(Observation(
        stage=STAGE, tool="kb-versoes", target=comp["host"], kind="signal",
        data={"info": texto, "status": status, "name": comp["name"],
              "version": comp["version"], "total": len(cves),
              "cves": sorted(cves)[:20]}))


def run(ctx: Context) -> StageResult:
    t0 = time.time()
    res = StageResult(stage=STAGE)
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
    vistos: set[tuple[str, str]] = set()
    kb = KB.get()

    # A base local continua exposta ao E4 mesmo quando o grafo é a fonte principal.
    for chave, produto in products.items():
        for item in produto.get("entries") or []:
            for faixa in item.get("ranges") or [{}]:
                linha = {"cve": item.get("cve"), "product_key": chave}
                linha.update(faixa)
                rows.append(linha)

    # 1) Grafo: faixa OSV/NVD por produto. Três estados, e só o primeiro acusa.
    contagem = {"afetado": 0, "fora_da_faixa": 0, "nao_verificavel": 0}
    if kb is not None:
        live.step("cve-db", f"consultando grafo de CVEs para {len(comps)} componente(s)")
        for comp in comps:
            key = aliases.get(comp["name"].lower(), comp["name"].lower())
            estados: dict[str, list[str]] = defaultdict(list)
            for cve in kb.cves_for_component(comp["name"], (key,)):
                estado, faixas = kb.version_state(cve, comp["name"], comp["version"], (key,))
                estados[estado].append(cve)
                if estado != "afetado":
                    continue
                if (cve, key) in vistos:
                    continue
                entry = _entry_do_no(kb.n[cve], faixas)
                entry["all_ranges"] = kb.ranges_for_component(cve, comp["name"], (key,))
                c = _candidate(comp, key, entry, comp["host"])
                _kb_enrich(c)
                res.candidates.append(c)
                vistos.add((cve, key))
                for faixa in faixas:
                    row = {"cve": cve, "product_key": key}
                    row.update(faixa)
                    rows.append(row)
                by_cve[cve] = {"name": comp["name"], "version": comp["version"],
                               "cpe": (kb.n[cve].get("cpe") or [""])[0],
                               "product_key": key, "host": comp["host"]}
            for estado in ("fora_da_faixa", "nao_verificavel"):
                contagem[estado] += len(estados[estado])
                _observacao_estado(res, comp, estado, estados[estado])
            contagem["afetado"] += len(estados["afetado"])
    else:
        res.coverage.append(Coverage(stage=STAGE, tool="kb-versoes", tested=0,
                                     note="grafo indisponível: faixas OSV/NVD não consultadas"))

    # 2) Base local: mantém o modo offline e o complemento curado do motor.
    live.step("cpe-match", f"correlacionando {len(comps)} componente(s) na base de CVEs")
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
            cve = str(entry.get("cve") or "")
            if (cve, key) in vistos:
                continue
            ranges = list(entry.get("ranges") or [])
            if not ranges or not version_tuple(comp["version"]):
                _observacao_estado(res, comp, "nao_verificavel", [cve] if cve else [])
                continue
            if not any(_in_range(comp["version"], r) for r in ranges):
                _observacao_estado(res, comp, "fora_da_faixa", [cve] if cve else [])
                continue
            c = _candidate(comp, key, entry, comp["host"])
            _kb_enrich(c)
            res.candidates.append(c)
            vistos.add((cve, key))
            by_cve[cve] = {"name": comp["name"], "version": comp["version"],
                           "cpe": product.get("cpe", ""), "product_key": key,
                           "host": comp["host"]}
            matched += 1

    payload = {
        "asset": ctx.asset.value,
        "db": os.path.basename(_db_path()),
        "kb": {"disponivel": kb is not None, **contagem},
        "components": comps,
        "rows": rows,
        "matches": [
            {"title": c.title, "cve": c.cve, "cvss": c.cvss, "severity": c.severity,
             "fixed_version": c.evidence.get("fixed_version"),
             "version_status": c.evidence.get("version_status"),
             "version_source": c.evidence.get("version_source"),
             "reachability": c.reachability}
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
                                 note=str(matched) + " correspondências na base local; "
                                      + str(len(rows)) + " faixas (grafo + base local)"))
    if kb is not None:
        res.coverage.append(Coverage(
            stage=STAGE, tool="kb-versoes", tested=sum(contagem.values()),
            skipped=contagem["nao_verificavel"],
            note="%d com versão desatualizada; %d fora da faixa; %d não verificáveis"
                 % (contagem["afetado"], contagem["fora_da_faixa"],
                    contagem["nao_verificavel"])))
    for key in sorted({str(p.get("product_key") or k) for k, p in products.items()}):
        res.coverage.append(Coverage(stage=STAGE, tool="cve:" + key, tested=0,
                                     note="base local " + os.path.basename(_db_path())))
    res.seconds = round(time.time() - t0, 3)
    return res