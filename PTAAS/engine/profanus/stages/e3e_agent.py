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

from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
import re
import time
import urllib.parse

from .. import agent, agent_scope, plan, witness
from ..contract import Candidate, Coverage, CoverageRow, Observation, StageResult, Witness, write_evidence
from ..ratelimit import TokenBucket

import secrets

BUDGET = {"avulso": agent.Budget(steps=6, tool_calls=14, seconds=75),
          "quick": agent.Budget(steps=6, tool_calls=14, seconds=75),
          "standard": agent.Budget(steps=8, tool_calls=20, seconds=120),
          "deep": agent.Budget(steps=12, tool_calls=30, seconds=180)}
MAX_ENDPOINTS = 60

_NOISE_EXT = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico", ".woff", ".woff2", ".ttf", ".css")
_ROUTE_RE = re.compile(r"""(?:href|src|action)=["']([^"'#]+)["']|["'](/api/[a-zA-Z0-9_./{}-]+)["']|["'](/(?:login|register|signup|admin|dashboard|onboarding|checkout|debug|preview|graphql|docs|swagger|openapi)[a-zA-Z0-9_./{}-]*)["']""")
_JS_RE = re.compile(r"""src=["']([^"']+\.js(?:\?[^"']*)?)["']""")


def _is_noise_url(url: str) -> bool:
    low = url.lower()
    if "/_next/image" in low or "/_next/opengraph-image" in low:
        return True
    path = urllib.parse.urlsplit(low).path
    return path.endswith(_NOISE_EXT)


def _fast_seed_surface(ctx, http, timeout: int, bucket: TokenBucket) -> dict:
    """Coleta leve em paralelo (<8s) para alimentar os subagentes IA com rotas REAIS."""
    target = ctx.asset.value.strip()
    if ctx.asset.kind == "ip":
        bases = [f"http://{target}", f"https://{target}"]
    else:
        bases = [f"https://{target}", f"https://www.{target}" if not target.startswith("www.") else f"https://{target}"]

    live_base = ""
    home_headers: dict[str, str] = {}
    home_body = ""
    home_status = 0
    for b in bases:
        try:
            bucket.take()
            r = http("GET", b + "/", {}, "", min(timeout, 8))
            st = int(r.get("status") or 0)
            if 200 <= st < 400:
                live_base = str(r.get("url") or b).rstrip("/")
                parsed = urllib.parse.urlsplit(live_base)
                live_base = f"{parsed.scheme}://{parsed.netloc}"
                home_headers = {str(k).lower(): str(v) for k, v in (r.get("headers") or {}).items()}
                home_body = str(r.get("body") or "")[:200_000]
                home_status = st
                break
        except Exception:
            continue

    if not live_base:
        live_base = bases[0]

    api_routes: set[str] = set()
    page_routes: set[str] = set()
    js_urls: list[str] = []

    def _scan_text(txt: str) -> None:
        for m in _ROUTE_RE.finditer(txt):
            cand = m.group(1) or m.group(2) or m.group(3) or ""
            if not cand or cand.startswith("data:") or cand.startswith("javascript:") or cand.startswith("mailto:"):
                continue
            full = urllib.parse.urljoin(live_base + "/", cand)
            if urllib.parse.urlsplit(full).netloc != urllib.parse.urlsplit(live_base).netloc:
                continue
            if _is_noise_url(full):
                continue
            p = urllib.parse.urlsplit(full).path
            if p.startswith("/api/"):
                api_routes.add(p)
            elif len(p) <= 120:
                page_routes.add(p)

    _scan_text(home_body)
    for jm in _JS_RE.finditer(home_body):
        jfull = urllib.parse.urljoin(live_base + "/", jm.group(1))
        if urllib.parse.urlsplit(jfull).netloc == urllib.parse.urlsplit(live_base).netloc:
            if jfull not in js_urls:
                js_urls.append(jfull)

    # Lê robots.txt, sitemap.xml e até 4 JS bundles principais para achar rotas /api/*
    for extra_path in ("/robots.txt", "/sitemap.xml"):
        try:
            r = http("GET", live_base + extra_path, {}, "", min(timeout, 6))
            if int(r.get("status") or 0) == 200:
                txt = str(r.get("body") or "")[:60_000]
                _scan_text(txt)
                for lm in re.findall(r"https?://[^\s<>\"]+", txt):
                    if urllib.parse.urlsplit(lm).netloc == urllib.parse.urlsplit(live_base).netloc and not _is_noise_url(lm):
                        p = urllib.parse.urlsplit(lm).path
                        (api_routes if p.startswith("/api/") else page_routes).add(p)
        except Exception:
            pass

    for jurl in js_urls[:4]:
        try:
            r = http("GET", jurl, {}, "", min(timeout, 6))
            if int(r.get("status") or 0) == 200:
                _scan_text(str(r.get("body") or "")[:180_000])
        except Exception:
            pass

    return {
        "live_base": live_base,
        "home_status": home_status,
        "home_headers": home_headers,
        "api_routes": sorted(api_routes)[:30],
        "page_routes": sorted(page_routes)[:30],
        "js_count": len(js_urls),
    }


SUBAGENTS: list[tuple[str, str]] = [
    (
        "recon_surface",
        "SUBAGENTE RECON: Mapeie rotas reais (/api/*, /admin, /onboarding, /debug, /preview, /graphql, /.well-known, docs). "
        "Ignore imagens (/_next/image, .webp, .css). Teste endpoints promissores e proponha imediatamente qualquer exposicao "
        "real de dados, rota de debug/dev ativa ou arquivo sensivel com witness completo.",
    ),
    (
        "injection_xss_ssrf",
        "SUBAGENTE INJECAO: Nos endpoints reais (/api/*, query params, forms), teste XSS refletido, SQLi, SSRF, open redirect, "
        "path traversal/LFI e SSTI. Assim que provar diferenca real entre payload e controle, chame tool='propose' com witness completo.",
    ),
    (
        "api_auth_logic",
        "SUBAGENTE API & LOGICA: Audite endpoints de API (/api/*, /api/dev/*, /api/onboarding/*), auth, enumeracao, bypass, "
        "CORS com credenciais e vazamento de dados sem sessao. Prove cada achado com request + expect + control em tool='propose'.",
    ),
    (
        "headers_misconfig",
        "SUBAGENTE HEADERS & CONFIG: Verifique imediatamente os headers reais recebidos (CSP, HSTS, X-Frame-Options, "
        "X-Content-Type-Options, Referrer-Policy, Permissions-Policy), flags de cookies (Secure/HttpOnly/SameSite) e arquivos "
        "/.env, /.git/config, /swagger.json, /openapi.json. Emita tool='propose' com witness de cada falha real.",
    ),
]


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
    http = ctx.state.get("http_full")
    timeout = ctx.limits.timeout
    profile = str(getattr(ctx.limits, "profile", "standard") or "standard").lower()
    llm = ctx.state["llm"] if "llm" in ctx.state else agent.llm_for_e3e(profile)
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
    budget = BUDGET.get(profile, BUDGET["standard"])
    deadline = float(ctx.state.get("deadline") or 0)
    if deadline:
        left = max(10.0, deadline - time.time())
        budget = agent.Budget(steps=budget.steps, tool_calls=budget.tool_calls,
                              seconds=min(budget.seconds, left))

    seed = _fast_seed_surface(ctx, http, timeout, bucket)
    base_context_lines = [
        f"alvo: {ctx.asset.kind}={ctx.asset.value}",
        f"url_base_ativa: {seed['live_base']} (HTTP {seed['home_status']})",
        f"headers_home: {json.dumps(seed['home_headers'], ensure_ascii=False)[:1800]}",
        f"rotas_api_reais ({len(seed['api_routes'])}): " + (", ".join(seed["api_routes"]) or "nenhuma encontrada ainda"),
        f"rotas_paginas_reais ({len(seed['page_routes'])}): " + (", ".join(seed["page_routes"]) or "nenhuma encontrada ainda"),
        f"js_bundles_vistos: {seed['js_count']}",
        f"modelo: {agent.FAST_MODEL} | reasoning_effort: low",
        "IMPORTANTE: ignore /_next/image e assets estaticos. Use tool='propose' assim que confirmar qualquer falha real com request+expect+control.",
    ]
    extra_ctx = context_of(ctx)
    if extra_ctx:
        base_context_lines.append(extra_ctx)
    base_context = "\n".join(base_context_lines)
    ctx.state["e3e_context"] = base_context

    tools = _tools(ctx, http, timeout, bucket)

    def _run_subagent(name: str, directive: str) -> tuple[str, list[agent.Proposal], dict]:
        sub_ctx = f"MISSAO ({name}): {directive}\n\n{base_context}"
        props, tr = agent.explore(llm, tools, sub_ctx, budget)
        tr["subagent"] = name
        tr.pop("context", None)
        for step in tr.get("steps") or []:
            step.pop("result", None)
            args = step.get("args")
            if isinstance(args, dict):
                if "body" in args:
                    args["body"] = "[omitted]"
                if "headers" in args:
                    args["headers"] = "[omitted]"
        return name, props, tr

    all_proposals: list[tuple[str, agent.Proposal]] = []
    sub_traces: list[dict] = []
    # Roda os 4 subagentes em paralelo com deepseek fast abliterated (effort=low).
    with ThreadPoolExecutor(max_workers=len(SUBAGENTS)) as pool:
        futs = [pool.submit(_run_subagent, name, directive) for name, directive in SUBAGENTS]
        for fut in as_completed(futs):
            try:
                name, props, tr = fut.result()
                sub_traces.append(tr)
                for p in props:
                    all_proposals.append((name, p))
            except Exception as exc:
                sub_traces.append({"subagent": "unknown", "error": f"{type(exc).__name__}: {exc}", "steps_used": 0, "calls_used": 0, "seconds_used": 0})

    tag = hashlib.sha256((ctx.run_id + str(time.time())).encode()).hexdigest()[:12]
    allowed = agent_scope.hosts_of(ctx)
    seen_dedup: set[str] = set()
    kept: list[tuple[str, agent.Proposal]] = []
    for sub_name, p in all_proposals:
        ok, why = agent_scope.witness_urls_ok(p.witness, allowed)
        if not ok:
            res.observations.append(Observation(stage="e3e", tool=f"scope:{sub_name}", target=p.endpoint,
                                               kind="signal", data={"title": p.title, "dropped": why}))
            continue
        dk = f"{p.endpoint}|{p.title}".lower()
        if dk in seen_dedup:
            continue
        seen_dedup.add(dk)
        kept.append((sub_name, p))

    total_steps = sum(int(t.get("steps_used") or 0) for t in sub_traces)
    total_calls = sum(int(t.get("calls_used") or 0) for t in sub_traces)
    trace = {
        "mode": "multi-agent-parallel",
        "model": agent.FAST_MODEL,
        "reasoning_effort": getattr(llm, "reasoning", "low"),
        "seed": {
            "live_base": seed["live_base"],
            "api_routes": len(seed["api_routes"]),
            "page_routes": len(seed["page_routes"]),
        },
        "subagents": sub_traces,
        "steps_used": total_steps,
        "calls_used": total_calls,
        "seconds_used": round(time.time() - t0, 2),
        "proposals": len(kept),
        "stopped": f"{len(sub_traces)} subagentes concluídos",
    }
    ev = write_evidence(ctx, "e3e-trace-%s.json" % tag,
                        json.dumps(trace, ensure_ascii=False, indent=1)[:400_000], stage="e3e")
    res.evidence.append(dict(ev, response_path=ev.get("path"), evidence_path=ev.get("path")))
    for sub_name, p in kept:
        cand = _candidate(p, ev, tag)
        cand.evidence["subagent"] = sub_name
        res.candidates.append(cand)
    res.observations.append(Observation(stage="e3e", tool=f"multi-agent:{getattr(llm, 'name', 'llm')}",
                                        target=ctx.asset.value, kind="signal",
                                        data={"subagents": len(sub_traces),
                                              "steps": total_steps,
                                              "calls": total_calls,
                                              "seconds": trace["seconds_used"],
                                              "api_routes": len(seed["api_routes"]),
                                              "proposals": len(kept)}))
    note = "4 subagentes (%s, effort=low): %d passos, %d chamadas, %d rotas /api, %d proposta(s) em %.1fs" % (
        agent.FAST_MODEL, total_steps, total_calls, len(seed["api_routes"]), len(kept), trace["seconds_used"])
    res.coverage.append(Coverage(stage="e3e", tool="multi-agent", tested=len(sub_traces), note=note))
    ctx.state["coverage_rows"] = plan.merge_rows(ctx.state.get("coverage_rows") or [],
                                                 _rows(note, tested=len(sub_traces), failed=len(kept)))
    ctx.state["e3e_trace"] = trace
    res.seconds = round(time.time() - t0, 2)
    return res
