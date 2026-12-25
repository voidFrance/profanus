"""E4 — confirmação: só o que passa nos sete portões vira Finding."""
from __future__ import annotations

import json
import time
from dataclasses import fields
from urllib.parse import urlsplit

from .. import gates, witness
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


def _scope_gate(ctx: Context, c: Candidate) -> tuple[bool, str]:
    """Nenhum pedido do candidato pode sair do escopo antes de qualquer replay."""
    from .. import scope as scope_mod
    scope = ctx.state.get("scope")
    if scope is None:
        scope = scope_mod.active()
    if not scope:
        return True, "sem scope (modo local)"
    if c.stage == "e3e" and not scope_mod.class_allowed(scope, "logic"):
        return False, "classe logic excluída pelo scope"
    pedidos: list[tuple[str, dict]] = []
    if c.endpoint:
        try:
            host = urlsplit(c.endpoint).hostname or ""
        except ValueError:
            return False, "endpoint inválido"
        if not scope_mod.host_allowed(scope, host) or not scope_mod.url_allowed(scope, c.endpoint):
            return False, "endpoint fora do scope"
    w = getattr(c, "witness", None)
    if w is not None:
        if w.request:
            pedidos.append(("witness.request", w.request))
        control = w.control or {}
        if control.get("request"):
            pedidos.append(("witness.control.request", control["request"]))
        compare = w.compare or {}
        if compare.get("request"):
            pedidos.append(("witness.compare.request", compare["request"]))
        control_compare = control.get("compare") or {}
        if control_compare.get("request"):
            pedidos.append(("witness.control.compare.request", control_compare["request"]))
        for dono in (w.expect or {}, control.get("expect") or {}):
            if isinstance(dono, dict) and dono.get("baseline_url"):
                pedidos.append(("baseline_url", {"method": "GET", "url": str(dono["baseline_url"])}))
    for nome, req in pedidos:
        url = str(req.get("url") or "")
        try:
            host = urlsplit(url).hostname or ""
        except ValueError:
            return False, nome + " inválido"
        method = str(req.get("method") or "GET")
        if not scope_mod.host_allowed(scope, host):
            return False, nome + " fora do host do scope"
        if not scope_mod.url_allowed(scope, url):
            return False, nome + " fora das exclusões do scope"
        if not scope_mod.method_allowed(scope, method):
            return False, nome + " usa método fora do scope"
    return True, "scope aplicável"


def _gate_sequence(ctx: Context, c: Candidate, seen: dict):
    """Ordem: barato e eliminatório primeiro; o que precisa de rede por último.

    Gerador de propósito: cada portão só é avaliado quando o anterior passou.
    """
    probe = ctx.state.get("probe")
    yield "scope", _scope_gate(ctx, c)
    yield "suppress", gates.suppressed(c, ctx.state.get("suppress"))
    yield "dedup", gates.dedup(c, seen)
    yield "reachable", gates.reachable(c)
    if c.cve:
        rows = ctx.state.get("cpe_rows")
        proved = c.confidence == "proved"
        comp = ctx.state.get("components", {}).get(c.cve[0]) if isinstance(ctx.state.get("components"), dict) else None
        ok, why = gates.cpe_range_ok(comp or {}, c.cve[0], rows)
        yield "cpe_range", (True, "template provou") if (proved and rows is None) else (ok, why)
    if c.oast_token:
        yield "oast", gates.oast_confirmed(c, ctx.state.get("oast_callbacks"))
    # F0: a prova reexecutavel. Sem testemunho, o achado vive do que os outros portoes dizem.
    # O explorador (e3e) não tem esse atalho: sem pedido no ativo, não há achado.
    if getattr(c, "stage", "") == "e3e":
        from ..agent_scope import hosts_of, witness_urls_ok
        scoped, why = witness_urls_ok(getattr(c, "witness", None), hosts_of(ctx))
        if not scoped:
            yield "witness", (False, why)
            yield "reproduces", gates.reproduces(c, probe)
            return
    if getattr(c, "witness", None) is not None:
        v = witness.verify(c.witness, ctx.state.get("http_full"),
                           timeout=int(getattr(ctx.limits, "timeout", 20) or 20),
                           oast=ctx.state.get("oast"), driver=ctx.state.get("browser"))
        c.verdict = v
        c.proof = "witness"
        yield "witness", (v.ok, v.reason)
    elif (getattr(c, "proof", "") or "") == "witness":
        yield "witness", (False, "declara prova por testemunho mas nao traz o pedido")
    else:
        yield "witness", (True, "sem testemunho: prova por " + (c.proof or "desconhecida"))
    if c.endpoint and c.payload and getattr(c, "witness", None) is None:
        yield "baseline", gates.baseline_diff(c.endpoint, c.payload, probe)
    # Quando witness.verify() já reexecutou 2/2 no alvo (com controlo 0/2),
    # não refazer hash cego do HTML/redirect dinâmico (falso-negativo em SSR/Next.js).
    verdict = getattr(c, "verdict", None)
    repro_probe = None if (verdict is not None and getattr(verdict, "ok", False)) else probe
    yield "reproduces", gates.reproduces(c, repro_probe)


def run(ctx: Context) -> StageResult:
    t0 = time.time()
    res = StageResult(stage="e4")
    pool: list[Candidate] = []
    for name in ("e2", "e3", "e3b", "e3c", "e3d", "e3e"):
        prev = ctx.state.get(name)
        pool.extend(list(getattr(prev, "candidates", None) or []))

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
    res.coverage.append(Coverage(stage="e4", tool="gates", tested=len(pool), skipped=dropped,
                                 note=(str(len(findings)) + " promovidos de " + str(len(pool))
                                       + "; provas: " + str(proofs["witness"]) + " testemunho, "
                                       + str(proofs["template"]) + " template, "
                                       + str(proofs["version"]) + " versao")))
    res.seconds = round(time.time() - t0, 3)
    return res
