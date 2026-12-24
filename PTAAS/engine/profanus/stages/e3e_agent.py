"""E3e — o explorador (F5). A etapa que nao sabe nada e por isso pode ver o que falta.

O E3 ataca (endpoint, param, classe) da matriz; o E3b ataca contas; o E3c o browser; o E3d
as corridas. Todos fazem o que o plano lhes diz. O E3e faz o contrario: recebe o que ficou
por testar e ENCADEIA — o passo 2 que so existe depois de ler o passo 1, o campo que so faz
sentido com o token da quota, o fluxo de negocio que a matriz nao tem onde testar.

O que ele devolve sao CANDIDATOS com testemunho. Quem decide e o E4: se o pedido nao
reexecutar, o achado cai — inclusive quando o modelo o escreveu com confianca. E o plano
(§4.8): "nao como juiz, como explorador".

Sem LLM (`ctx.state["llm"]` ausente e sem nodecode/API na maquina) a etapa nao inventa:
diz "sem LLM configurado" na cobertura e o run segue.

Opt-in: nao esta no STAGES de omissao (um agente custa tempo e tokens).
"""
from __future__ import annotations

import hashlib
import json
import time
import urllib.parse

from .. import agent, agent_scope, plan, witness
from ..contract import Candidate, Coverage, CoverageRow, Observation, StageResult, Witness, write_evidence
from ..ratelimit import TokenBucket

import secrets

BUDGET = {"quick": agent.Budget(steps=4, tool_calls=8, seconds=90),
          "standard": agent.Budget(steps=8, tool_calls=24, seconds=240),
          "deep": agent.Budget(steps=14, tool_calls=48, seconds=480)}
MAX_ENDPOINTS = 60


def context_of(ctx) -> str:
    """O grafo que o agente recebe — curto de proposito: o que se sabe, o que se achou, o que falta."""
    lines: list[str] = ["alvo: %s=%s" % (ctx.asset.kind, ctx.asset.value)]
    e0 = ctx.state.get("e0")
    hosts = [str(o.data.get("host")) for o in getattr(e0, "observations", None) or []
             if o.kind == "host"]
    if hosts:
        lines.append("hosts: " + ", ".join(hosts[:5]))
    e1 = ctx.state.get("e1")
    seen: list[str] = []
    for o in getattr(e1, "observations", None) or []:
        if o.kind != "endpoint":
            continue
        url = str(o.data.get("url") or "")
        if not url or url in seen:
            continue
        params = [str(p) for p in (o.data.get("params") or [])][:6]
        status = o.data.get("status")
        seen.append(url + ("  [%s]" % ",".join(params) if params else "")
                    + ("  status %s" % status if status else ""))
        if len(seen) >= MAX_ENDPOINTS:
            break
    if seen:
        lines.append("endpoints (ate %d):\n  " % MAX_ENDPOINTS + "\n  ".join(seen))
    accounts = ctx.state.get("accounts") or []
    if accounts:
        lines.append("contas: " + ", ".join("%s(%s%s)" % (a.name, a.role, "" if a.ok else ",sem sessao")
                                            for a in accounts[:6]))
    spec = ctx.state.get("accounts_spec") or {}
    surf = spec.get("surface") or {}
    if surf:
        for key in ("idor", "admin", "post", "race", "graphql", "reset"):
            if surf.get(key):
                lines.append("surface.%s: %s" % (key, json.dumps(surf[key])[:300]))
    # o que ja se achou (para nao repetir) e o que ficou por testar (para atacar)
    achados: list[str] = []
    for name in ("e3", "e3b", "e3c", "e3d"):
        prev = ctx.state.get(name)
        for c in getattr(prev, "candidates", None) or []:
            achados.append("%s @ %s" % (c.title, c.endpoint))
    if achados:
        lines.append("ja achado (%d): " % len(achados) + "; ".join(achados[:10]))
    nao: list[str] = []
    for row in ctx.state.get("coverage_rows") or []:
        if str(getattr(row, "na", "") or "").strip():
            nao.append("%s (%s)" % (row.cls, row.na))
    if nao:
        lines.append("nao testado: " + "; ".join(nao[:12]))
    return "\n".join(lines)


def _tools(ctx, http, timeout: int, bucket: TokenBucket) -> dict:
    """As duas ferramentas do plano: um terminal (http) e um browser. Nada mais.

    O host, o método e os cabeçalhos de sessão são do motor. O modelo não os escolhe.
    """
    allowed = agent_scope.hosts_of(ctx)

    def do_http(args: dict) -> str:
        prepared, why = agent_scope.prepare_http(args or {}, allowed)
        if prepared is None:
            return "recusado: " + why
        bucket.take()
        r = witness.fetch(prepared, http, timeout)
        if not r.get("status"):
            return "sem resposta (%s)" % (r.get("error") or "timeout")
        head = "status %s, %s bytes\n" % (r["status"], r.get("len"))
        return agent_scope.redact(head + (r.get("text") or "")[:2500])

    def do_browser(args: dict) -> str:
        driver = ctx.state.get("browser")
        if driver is None:
            return "sem browser neste run"
        url = str((args or {}).get("url") or "")
        ok, why = agent_scope.url_allowed(url, allowed)
        if not ok:
            return "recusado: " + why
        dom, status, secs, err = driver(url, timeout=max(20, timeout))
        if not status:
            return "sem resposta do browser (%s)" % (err or "timeout")
        return agent_scope.redact("status %s em %.1fs\n%s" % (status, secs, (dom or "")[:2500]))

    return {"http": do_http, "browser": do_browser}


def _rows(note: str, tested: int = 0, failed: int = 0, na: str = "") -> list[CoverageRow]:
    return [CoverageRow(cls="logic", applicable=1, tested=tested, failed=failed, note=note, na=na)]


def _candidate(p: agent.Proposal, ev: dict, trace_tag: str) -> Candidate:
    w = p.witness or {}
    kind = "browser" if str(w.get("kind") or "").lower() == "browser" else "http"
    request = dict(w.get("request") or {})
    expect = dict(w.get("expect") or {})
    control = w.get("control") or None
    wit = Witness(kind=kind,
                  verifier=str(w.get("verifier") or "body_contains"),
                  request=request,
                  expect=expect,
                  control={"request": dict((control or {}).get("request") or {}),
                           "expect": dict((control or {}).get("expect") or {})} if control else None,
                  compare=w.get("compare"),
                  samples=2,
                  note="proposto pelo explorador (F5): " + (p.note or "")[:200])
    host = urllib.parse.urlsplit(str(request.get("url") or p.endpoint)).netloc
    return Candidate(
        stage="e3e", title=p.title, cwe=p.cwe or ["CWE-840"], endpoint=p.endpoint,
        payload=p.payload, severity=p.severity, confidence="proved", reachability="proved",
        evidence=dict(ev, response_path=ev.get("path"), evidence_path=ev.get("path"),
                      note="trace %s; %s" % (trace_tag, (p.note or "")[:300]),
                      agent=True),
        witness=wit, proof="witness",
        dedup_key=hashlib.sha256(("e3e|" + host + "|" + p.title).encode()).hexdigest()[:16])


def run(ctx):
    t0 = time.time()
    res = StageResult(stage="e3e")
    if str(getattr(ctx.limits, "profile", "") or "").lower() == "avulso":
        res.coverage.append(Coverage(stage="e3e", tool="agent", tested=0, note="fora deste teste"))
        ctx.state["coverage_rows"] = plan.merge_rows(ctx.state.get("coverage_rows") or [],
                                                     _rows("", na="fora deste teste"))
        res.seconds = round(time.time() - t0, 2)
        return res
    http = ctx.state.get("http_full")
    timeout = ctx.limits.timeout
    # `"llm" in state` com valor None e uma decisao explicita: "nao ha modelo". Sem a chave,
    # procura-se um (nodecode sem chave, ou a API por env).
    # Produção não herda o nodecode da máquina: ou o teste passou um modelo, ou é o fast.
    llm = ctx.state["llm"] if "llm" in ctx.state else agent.llm_for_e3e()
    if llm is None:
        res.coverage.append(Coverage(stage="e3e", tool="agent", tested=0,
                                     note="sem LLM configurado (PROFANUS_LLM_KEY ou REFUSELESS_API_KEY)"))
        ctx.state["coverage_rows"] = plan.merge_rows(ctx.state.get("coverage_rows") or [],
                                                     _rows("", na="sem LLM configurado"))
        return res
    if not http:
        ctx.state["coverage_rows"] = plan.merge_rows(ctx.state.get("coverage_rows") or [],
                                                     _rows("sem transporte HTTP neste run"))
        return res

    bucket = TokenBucket(ctx.limits.rps)
    profile = str(getattr(ctx.limits, "profile", "standard") or "standard").lower()
    budget = BUDGET.get(profile, BUDGET["standard"])
    deadline = float(ctx.state.get("deadline") or 0)
    if deadline:
        left = max(5.0, deadline - time.time())
        budget = agent.Budget(steps=budget.steps, tool_calls=budget.tool_calls,
                              seconds=min(budget.seconds, left))

    contexts = context_of(ctx)
    ctx.state["e3e_context"] = contexts
    tools = _tools(ctx, http, timeout, bucket)
    proposals, trace = agent.explore(llm, tools, contexts, budget)

    tag = hashlib.sha256((ctx.run_id + str(time.time())).encode()).hexdigest()[:12]
    allowed = agent_scope.hosts_of(ctx)
    for step in trace.get("steps") or []:
        step.pop("result", None)
        args = step.get("args")
        if isinstance(args, dict):
            if "body" in args:
                args["body"] = "[omitted]"
            if "headers" in args:
                args["headers"] = "[omitted]"
    kept: list[agent.Proposal] = []
    for p in proposals:
        ok, why = agent_scope.witness_urls_ok(p.witness, allowed)
        if not ok:
            res.observations.append(Observation(stage="e3e", tool="scope", target=p.endpoint,
                                               kind="signal", data={"title": p.title, "dropped": why}))
            continue
        kept.append(p)
    trace["proposals"] = len(kept)
    trace.pop("context", None)
    ev = write_evidence(ctx, "e3e-trace-%s.json" % tag,
                        json.dumps(trace, ensure_ascii=False, indent=1)[:400_000], stage="e3e")
    res.evidence.append(dict(ev, response_path=ev.get("path"), evidence_path=ev.get("path")))
    for p in kept:
        res.candidates.append(_candidate(p, ev, tag))
    res.observations.append(Observation(stage="e3e", tool=getattr(llm, "name", "llm"),
                                        target=ctx.asset.value, kind="signal",
                                        data={"steps": trace.get("steps_used"),
                                              "calls": trace.get("calls_used"),
                                              "seconds": trace.get("seconds_used"),
                                              "stopped": trace.get("stopped"),
                                              "proposals": len(proposals)}))
    note = "%s: %d passos, %d chamadas, %.1fs; %d proposta(s); parou: %s" % (
        getattr(llm, "name", "llm"), trace.get("steps_used", 0), trace.get("calls_used", 0),
        float(trace.get("seconds_used") or 0), len(proposals), trace.get("stopped") or "-")
    res.coverage.append(Coverage(stage="e3e", tool=getattr(llm, "name", "llm"),
                                 tested=1, note=note))
    ctx.state["coverage_rows"] = plan.merge_rows(ctx.state.get("coverage_rows") or [],
                                                 _rows(note, tested=1, failed=len(proposals)))
    ctx.state["e3e_trace"] = trace
    res.seconds = round(time.time() - t0, 2)
    return res
