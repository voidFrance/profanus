"""E4 — confirmação: só o que passa nos sete portões vira Finding."""
from __future__ import annotations

import json
import time
from dataclasses import fields

from .. import gates, progress as live, witness
from ..contract import Candidate, Context, Coverage, Finding, Observation, StageResult, write_evidence

RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}
CAP = {"dependency-only": "low", "exposed": "high"}
SHARE = ("stage", "title", "cwe", "cve", "endpoint", "payload", "confidence", "severity",
         "cvss", "reachability", "oast_token", "evidence", "gate_log", "dedup_key",
         "witness", "proof", "verdict")


def severity_from_cvss(v: float) -> str:
    if v >= 9.0:
        return "critical"
    if v >= 7.0:
        return "high"
    if v >= 4.0:
        return "medium"
    if v > 0:
        return "low"
    return "info"


def contextual(c: Candidate) -> str:
    """severidade = min(CVSS, contexto): a tela do cliente não pode mentir."""
    sev = severity_from_cvss(c.cvss) if c.cvss else (c.severity or "info")
    cap = CAP.get(c.reachability or "")
    if cap and RANK[cap] > RANK.get(sev, 4):
        return cap
    return sev


def _to_finding(c: Candidate) -> Finding:
    data = {f: getattr(c, f) for f in SHARE}
    f = Finding(**data, remediation="", references=[],
                instances=[c.endpoint] if c.endpoint else [])
    fixed = (c.evidence or {}).get("fixed_version")
    if fixed:
        f.fixed_version = str(fixed)
    refs = (c.evidence or {}).get("references")
    if isinstance(refs, list):
        f.references = [str(r) for r in refs]
    return f


def _gate_sequence(ctx: Context, c: Candidate, seen: dict) -> list[tuple[str, tuple[bool, str]]]:
    """Ordem: barato e eliminatório primeiro; o que precisa de rede por último."""
    probe = ctx.state.get("probe")
    seq: list[tuple[str, tuple[bool, str]]] = [
        ("suppress", gates.suppressed(c, ctx.state.get("suppress"))),
        ("dedup", gates.dedup(c, seen)),
        ("reachable", gates.reachable(c)),
    ]
    if c.cve:
        rows = ctx.state.get("cpe_rows")
        proved = c.confidence == "proved"
        comp = ctx.state.get("components", {}).get(c.cve[0]) if isinstance(ctx.state.get("components"), dict) else None
        ok, why = gates.cpe_range_ok(comp or {}, c.cve[0], rows)
        seq.append(("cpe_range", (True, "template provou") if (proved and rows is None) else (ok, why)))
    if c.oast_token:
        seq.append(("oast", gates.oast_confirmed(c, ctx.state.get("oast_callbacks"))))
    # F0: a prova reexecutavel. Sem testemunho, o achado vive do que os outros portoes dizem.
    has_witness = getattr(c, "witness", None) is not None
    if has_witness:
        live.step("witness", f"reexecutando prova: {c.title[:60]}")
        v = witness.verify(c.witness, ctx.state.get("http_full"),
                           timeout=int(getattr(ctx.limits, "timeout", 20) or 20),
                           oast=ctx.state.get("oast"), driver=ctx.state.get("browser"),
                           scope=ctx.state.get("scope"))
        c.verdict = v
        c.proof = "witness"
        seq.append(("witness", (v.ok, v.reason)))
    elif (getattr(c, "proof", "") or "") == "witness":
        seq.append(("witness", (False, "declara prova por testemunho mas nao traz o pedido")))
    else:
        seq.append(("witness", (True, "sem testemunho: prova por " + (c.proof or "desconhecida"))))
    if c.endpoint and c.payload and not has_witness:
        seq.append(("baseline", gates.baseline_diff(c.endpoint, c.payload, probe)))
    # Quando o witness ja reexecutou e provou 2/2 o predicado (ex. header ausente/fraco numa
    # pagina com nonce dinamico), nao se re-faz hash do corpo HTML inteiro via probe —
    # apenas se confirma que o ficheiro de evidencia existe em disco.
    seq.append(("reproduces", gates.reproduces(c, None if has_witness else probe)))
    return seq


def _candidate_cls(c: Candidate) -> str:
    """Mapeia um Candidate/Finding para o nome da classe na matriz de cobertura."""
    if c.stage == "e3c":
        return "domxss"
    if c.stage == "e3d":
        return "race"
    if c.stage == "e3e":
        return "logic"
    w = getattr(c, "witness", None)
    verifier = (getattr(w, "verifier", "") or "").lower() if w is not None else ""
    if verifier == "cookie_flag":
        return "cookies"
    if verifier == "cors_reflect":
        return "cors"
    if verifier in ("header_absent", "max_age_lt", "header_regex", "header_weak", "framing"):
        return "headers"
    if verifier == "location_host":
        return "redirect"
    title = (c.title or "").lower()
    if "cookie" in title:
        return "cookies"
    if "cors" in title:
        return "cors"
    if "open redirect" in title:
        return "redirect"
    if "xss" in title:
        return "xss"
    if "sqli" in title:
        return "sqli"
    if "ssti" in title:
        return "ssti"
    if "lfi" in title or "traversal" in title:
        return "lfi"
    if "crlf" in title:
        return "crlf"
    if "ssrf" in title:
        return "ssrf"
    if "comando" in title or "cmdi" in title:
        return "cmdi"
    if any(k in title for k in ("hsts", "csp", "x-content-type", "framing",
                                "referrer-policy", "server revela", "x-powered-by")):
        return "headers"
    return ""


def _reconcile_coverage_rows(ctx: Context, pool: list[Candidate], findings: list[Finding]) -> None:
    """Alinha `coverage_rows[].failed` com o que realmente sobreviveu ao E4."""
    rows = ctx.state.get("coverage_rows")
    if not rows:
        return
    if not findings:
        for r in rows:
            if getattr(r, "failed", 0):
                r.failed = 0
        return
    pool_by_cls: dict[str, int] = {}
    for c in pool:
        cls = _candidate_cls(c)
        if cls:
            pool_by_cls[cls] = pool_by_cls.get(cls, 0) + 1
    survived_by_cls: dict[str, int] = {}
    for f in findings:
        cls = _candidate_cls(f)
        if cls:
            survived_by_cls[cls] = survived_by_cls.get(cls, 0) + 1
    for r in rows:
        if r.cls in pool_by_cls:
            r.failed = survived_by_cls.get(r.cls, 0)


def run(ctx: Context) -> StageResult:
    t0 = time.time()
    res = StageResult(stage="e4")
    pool: list[Candidate] = []
    for name in ("e2", "e3", "e3b", "e3c", "e3d", "e3e"):
        prev = ctx.state.get(name)
        pool.extend(list(getattr(prev, "candidates", None) or []))

    live.step("gates", f"confirmando {len(pool)} candidato(s) nos 7 portões")
    seen: dict[str, str] = {}
    findings: list[Finding] = []
    dropped = 0
    oast = ctx.state.get("oast")
    if oast is not None:
        try:
            oast.refresh()
            ctx.state["oast_callbacks"] = oast.callbacks()
        except Exception as e:                       # noqa: BLE001
            res.errors.append("oast: " + repr(e)[:100])
        # o replay de um testemunho OAST espera call-back: da-se tempo ao run para o ver

    for c in pool:
        gate_log: dict[str, dict] = {}
        failed = ""
        for name, (ok, reason) in _gate_sequence(ctx, c, seen):
            gate_log[name] = {"pass": bool(ok), "reason": reason}
            if not ok:
                failed = name
                break
        c.gate_log = gate_log
        if failed:
            dropped += 1
            res.observations.append(Observation(stage="e4", tool="gates", target=c.endpoint or "-",
                                               kind="signal",
                                               data={"title": c.title, "dropped_at": failed,
                                                     "reason": gate_log[failed]["reason"]}))
            if failed == "dedup":
                idx = seen.get(c.key())
                for f in findings:
                    if f.dedup_key and f.dedup_key == idx:
                        inst = c.endpoint or c.title
                        if inst not in f.instances:
                            f.instances.append(inst)
                        break
            continue
        f = _to_finding(c)
        f.severity = contextual(c)
        f.dedup_key = f.dedup_key or c.key()
        seen[f.dedup_key] = f.dedup_key
        findings.append(f)

    findings.sort(key=lambda f: (RANK.get(f.severity, 4), -f.cvss, f.title))
    for i, f in enumerate(findings, 1):
        f.id = "F-" + str(i).zfill(2)

    gate_dump = {
        "candidates": [{"title": c.title, "endpoint": c.endpoint, "key": c.key(),
                        "gate_log": c.gate_log} for c in pool],
        "findings": [{"id": f.id, "title": f.title, "severity": f.severity,
                      "dedup_key": f.dedup_key, "gate_log": f.gate_log} for f in findings],
    }
    res.evidence.append(write_evidence(ctx, "e4-gates.json",
                                       json.dumps(gate_dump, ensure_ascii=False, indent=1),
                                       stage="e4"))

    proofs = {"witness": 0, "template": 0, "version": 0, "outros": 0}
    for f in findings:
        proofs[f.proof if f.proof in proofs else "outros"] += 1
    ctx.state["e5_findings"] = findings
    ctx.state["proof_counts"] = proofs
    _reconcile_coverage_rows(ctx, pool, findings)
    res.coverage.append(Coverage(stage="e4", tool="gates", tested=len(pool), skipped=dropped,
                                 note=(str(len(findings)) + " promovidos de " + str(len(pool))
                                       + "; provas: " + str(proofs["witness"]) + " testemunho, "
                                       + str(proofs["template"]) + " template, "
                                       + str(proofs["version"]) + " versao")))
    res.seconds = round(time.time() - t0, 3)
    return res
