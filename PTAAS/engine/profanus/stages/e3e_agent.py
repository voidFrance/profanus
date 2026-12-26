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

BUDGET = {"avulso": agent.Budget(steps=10, tool_calls=18, seconds=90),
          "quick": agent.Budget(steps=10, tool_calls=18, seconds=90),
          "standard": agent.Budget(steps=12, tool_calls=24, seconds=120),
          "deep": agent.Budget(steps=16, tool_calls=32, seconds=180)}
MAX_ENDPOINTS = 60

_NOISE_EXT = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico", ".woff", ".woff2", ".ttf", ".css", ".webmanifest")
_ROUTE_RE = re.compile(
    r"""(?:href|src|action)=["']([^"'#]+)["']"""
    r"""|["'`](/api/[a-zA-Z0-9_./{}:-]+)["'`]"""
    r"""|["'](/(?:login|register|signup|admin|dashboard|onboarding|checkout|debug|preview|exemplo|graphql|docs|swagger|openapi|termos|privacidade)[a-zA-Z0-9_./{}:-]*)["']"""
)
_JS_RE = re.compile(r"""(?:src=["']|["'])((?:/_next/static/|/assets/|/static/)[^"'\s>\\]+\.js(?:\?[^"'\s>\\]*)?)""")
_FORM_RE = re.compile(r"""<form[^>]*>.*?</form>""", re.I | re.S)
_ATTR_RE = re.compile(r"""(action|method|name)=["']([^"']*)["']""", re.I)
_VISIBLE_HEADERS = (
    "location", "content-type", "server", "x-powered-by",
    "strict-transport-security", "content-security-policy",
    "content-security-policy-report-only", "x-frame-options",
    "x-content-type-options", "referrer-policy", "permissions-policy",
    "cross-origin-opener-policy", "cross-origin-embedder-policy",
    "cross-origin-resource-policy", "access-control-allow-origin",
    "access-control-allow-credentials", "access-control-allow-methods",
    "access-control-allow-headers", "www-authenticate", "cache-control",
    "x-matched-path", "x-vercel-cache", "x-redirect-by", "via",
)


def _is_noise_url(url: str) -> bool:
    low = url.lower()
    if "/_next/image" in low or "/_next/opengraph-image" in low:
        return True
    path = urllib.parse.urlsplit(low).path
    return path.endswith(_NOISE_EXT)


def _safe_headers(headers: dict | None) -> dict[str, str]:
    out: dict[str, str] = {}
    for k, v in (headers or {}).items():
        kl = str(k).lower()
        if kl in ("set-cookie", "authorization", "cookie"):
            continue
        if kl in _VISIBLE_HEADERS or kl.startswith(("x-", "access-control-", "content-security-")):
            out[kl] = agent_scope.redact(str(v))[:600]
    return out


def _fetch_follow(url: str, allowed: set[str], http, timeout: int, bucket: TokenBucket, max_hops: int = 5) -> tuple[str, dict, list[str]]:
    """Executa GET via witness.fetch seguindo ate max_hops redirects dentro do escopo."""
    cur = url
    chain: list[str] = []
    last: dict = {"status": 0, "headers": {}, "cookies": [], "text": "", "len": 0}
    for _ in range(max_hops + 1):
        ok, _ = agent_scope.url_allowed(cur, allowed)
        if not ok:
            break
        bucket.take()
        r = witness.fetch({"method": "GET", "url": cur}, http, timeout)
        last = r
        st = int(r.get("status") or 0)
        chain.append(f"{st} {cur}")
        if st in (301, 302, 303, 307, 308):
            loc = str((r.get("headers") or {}).get("location") or "").strip()
            if not loc:
                break
            nxt = urllib.parse.urljoin(cur, loc)
            ok_nxt, _ = agent_scope.url_allowed(nxt, allowed)
            if not ok_nxt or nxt == cur:
                break
            cur = nxt
            continue
        break
    return cur, last, chain


def _fast_seed_surface(ctx, http, timeout: int, bucket: TokenBucket) -> dict:
    """Coleta leve usando witness.fetch + redirects em escopo para alimentar os subagentes IA."""
    target = ctx.asset.value.strip().rstrip(".")
    allowed = agent_scope.hosts_of(ctx)
    if ctx.asset.kind == "ip":
        bases = [f"http://{target}/", f"https://{target}/"]
    elif target.lower().startswith("www."):
        bases = [f"https://{target}/", f"https://{target[4:]}/"]
    else:
        bases = [f"https://{target}/", f"https://www.{target}/"]

    live_base = ""
    home_headers: dict[str, str] = {}
    home_cookies: str = ""
    home_body = ""
    home_status = 0
    redirect_chain: list[str] = []
    for b in bases:
        final_url, r, chain = _fetch_follow(b, allowed, http, min(timeout, 8), bucket)
        st = int(r.get("status") or 0)
        if 200 <= st < 500:
            parsed = urllib.parse.urlsplit(final_url)
            if parsed.scheme and parsed.netloc:
                live_base = f"{parsed.scheme}://{parsed.netloc}"
            home_headers = _safe_headers(r.get("headers"))
            home_cookies = agent_scope.format_cookie_flags(r.get("cookies"))
            home_body = str(r.get("text") or "")[:450_000]
            home_status = st
            redirect_chain = chain
            if 200 <= st < 400:
                break

    if not live_base:
        parsed = urllib.parse.urlsplit(bases[0])
        live_base = f"{parsed.scheme}://{parsed.netloc}"

    api_routes: set[str] = set()
    page_routes: set[str] = set()
    forms: list[str] = []
    js_urls: list[str] = []
    base_netloc = urllib.parse.urlsplit(live_base).netloc

    def _scan_text(txt: str) -> None:
        for m in _ROUTE_RE.finditer(txt):
            cand = m.group(1) or m.group(2) or m.group(3) or ""
            if not cand or cand.startswith(("data:", "javascript:", "mailto:", "tel:")) or "${" in cand:
                continue
            cand = cand.replace("\\/", "/")
            full = urllib.parse.urljoin(live_base + "/", cand)
            if urllib.parse.urlsplit(full).netloc != base_netloc:
                continue
            if _is_noise_url(full):
                continue
            p = urllib.parse.urlsplit(full).path
            if not p or "${" in p or "$" in p or "{" in p and "}" not in p:
                continue
            if p.startswith("/api/"):
                api_routes.add(p)
            elif p.startswith("/_next/"):
                if p.endswith(".js") and full not in js_urls:
                    js_urls.append(full)
            elif len(p) <= 120:
                page_routes.add(p)
        for jm in _JS_RE.finditer(txt):
            jcand = jm.group(1).replace("\\/", "/")
            jfull = urllib.parse.urljoin(live_base + "/", jcand)
            if urllib.parse.urlsplit(jfull).netloc == base_netloc and jfull not in js_urls:
                js_urls.append(jfull)
        if "<form" in txt.lower():
            for fm in _FORM_RE.finditer(txt):
                attrs = _ATTR_RE.findall(fm.group(0))
                act = next((v for k, v in attrs if k.lower() == "action"), "")
                met = next((v.upper() for k, v in attrs if k.lower() == "method"), "GET")
                names = [v for k, v in attrs if k.lower() == "name"][:8]
                desc = f"{met} {act or '/'} inputs={','.join(names)}"
                if desc not in forms and len(forms) < 12:
                    forms.append(desc)

    _scan_text(home_body)

    # Le robots.txt e sitemap.xml
    for extra_path in ("/robots.txt", "/sitemap.xml"):
        _, r, _ = _fetch_follow(live_base + extra_path, allowed, http, min(timeout, 6), bucket, max_hops=2)
        if int(r.get("status") or 0) == 200:
            txt = str(r.get("text") or "")[:60_000]
            _scan_text(txt)
            for lm in re.findall(r"https?://[^\s<>\"']+", txt):
                if urllib.parse.urlsplit(lm).netloc == base_netloc and not _is_noise_url(lm):
                    p = urllib.parse.urlsplit(lm).path
                    (api_routes if p.startswith("/api/") else page_routes).add(p)
            for dm in re.findall(r"(?im)^(?:disallow|allow):\s*(/[^\s#]+)", txt):
                if not _is_noise_url(dm):
                    (api_routes if dm.startswith("/api/") else page_routes).add(dm)

    # Inspeciona ate 6 paginas-chave descobertas (ex: /login, /onboarding, /exemplo) para capturar JS e forms
    key_pages = [p for p in sorted(page_routes) if p not in ("/", "/termos", "/privacidade", "/sitemap.xml")][:6]
    for p in key_pages:
        _, r, _ = _fetch_follow(live_base + p, allowed, http, min(timeout, 6), bucket, max_hops=2)
        if 200 <= int(r.get("status") or 0) < 400:
            _scan_text(str(r.get("text") or "")[:250_000])

    # Inspeciona ate 30 JS bundles em paralelo para extrair rotas /api/*
    def _fetch_js(jurl: str) -> str:
        ok_j, _ = agent_scope.url_allowed(jurl, allowed)
        if not ok_j:
            return ""
        bucket.take()
        rj = witness.fetch({"method": "GET", "url": jurl}, http, min(timeout, 6))
        return str(rj.get("text") or "")[:300_000] if int(rj.get("status") or 0) == 200 else ""

    with ThreadPoolExecutor(max_workers=6) as pool:
        for body_txt in pool.map(_fetch_js, js_urls[:30]):
            if body_txt:
                _scan_text(body_txt)

    return {
        "live_base": live_base,
        "home_status": home_status,
        "redirect_chain": redirect_chain,
        "home_headers": home_headers,
        "home_cookies": home_cookies,
        "forms": forms,
        "api_routes": sorted(api_routes)[:40],
        "page_routes": sorted(page_routes)[:40],
        "js_count": len(js_urls),
    }


SUBAGENTS: list[tuple[str, str]] = [
    (
        "recon_surface",
        "SUBAGENTE RECON (foco: CWE-200, CWE-215, CWE-425, CWE-538, CWE-548): Mapeie rotas reais (/api/*, /admin, /onboarding, "
        "/debug, /preview, /graphql, /.well-known, docs). Ignore imagens (/_next/image, .webp, .css) e respeite escopo_autorizado "
        "(methods/exclusions). Proponha exposicao real de dados, debug/dev ativo ou arquivo sensivel com CWE exata, `remediation` "
        "defensiva para o cliente e witness valido (expect == control.expect).",
    ),
    (
        "injection_xss_ssrf",
        "SUBAGENTE INJECAO (foco: CWE-79, CWE-78, CWE-77, CWE-89, CWE-94, CWE-502, CWE-918, CWE-601, CWE-22, CWE-98, CWE-434, CWE-1336, CWE-93, CWE-20): "
        "Nos endpoints reais (/api/*, query params, forms) dentro de escopo_autorizado, teste XSS refletido, SQLi, SSRF, open redirect, "
        "path traversal/LFI, upload perigoso e SSTI. Priorize parametros nao listados em ja_achado. Ao provar diferenca real entre "
        "payload e controle, chame tool='propose' com CWE exata, `remediation` especifica e witness completo (expect == control.expect).",
    ),
    (
        "api_auth_logic",
        "SUBAGENTE API & LOGICA (foco: CWE-306, CWE-284, CWE-285, CWE-287, CWE-288, CWE-639, CWE-862, CWE-863, CWE-352, CWE-915, CWE-307, CWE-204, CWE-942, CWE-1478): "
        "Audite endpoints de API (/api/*, /api/dev/*, /api/onboarding/*) dentro de escopo_autorizado: ausencia de auth (CWE-306), "
        "falha/bypass de autorizacao (CWE-862/CWE-863/CWE-288), enumeracao, CORS com credenciais, IDOR e validacao de tipo persistido. "
        "Respeite surface.* e contas; prove cada achado com CWE exata, `remediation` defensiva e request + expect + control (expect == control.expect).",
    ),
    (
        "headers_misconfig",
        "SUBAGENTE HEADERS & CONFIG (foco: CWE-693, CWE-319, CWE-1021, CWE-436, CWE-614, CWE-1004, CWE-1275, CWE-200): "
        "Verifique os headers reais recebidos (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, "
        "Permissions-Policy), flags de cookies (Secure/HttpOnly/SameSite) e arquivos /.env, /.git/config, /swagger.json, "
        "/openapi.json (se nao estiverem em exclusions). Emita tool='propose' apenas para falhas reais com CWE exata, "
        "`remediation` especifica e witness valido.",
    ),
]


def _scope_line(ctx) -> str:
    from .. import scope as scope_mod
    scope = ctx.state.get("scope")
    if scope is None:
        scope = scope_mod.active()
    if not isinstance(scope, dict) or not scope:
        return "metodos=GET,HEAD (padrao); exclusions=nenhuma"
    parts = []
    methods = scope.get("methods")
    if isinstance(methods, list) and methods:
        parts.append("methods=" + ",".join(str(m) for m in methods))
    exclusions = scope.get("exclusions")
    if isinstance(exclusions, list) and exclusions:
        parts.append("exclusions=" + ",".join(str(x) for x in exclusions[:12]))
    if scope.get("max_rps") is not None:
        parts.append("max_rps=%s" % scope["max_rps"])
    wf, wt = scope.get("window_from"), scope.get("window_to")
    if wf or wt:
        parts.append("janela=%s..%s" % (wf or "?", wt or "?"))
    return "; ".join(parts) or "-"


def context_of(ctx, include_target: bool = True) -> str:
    """Contexto estruturado e redigido para os subagentes: escopo, superficie, sinais e lacunas."""
    lines: list[str] = []
    if include_target:
        lines.append("alvo: %s=%s" % (ctx.asset.kind, ctx.asset.value))
    lines.append("escopo_autorizado: " + _scope_line(ctx))
    e0 = ctx.state.get("e0")
    hosts = [str(o.data.get("host")) for o in getattr(e0, "observations", None) or []
             if o.kind == "host" and o.data.get("host")]
    if hosts:
        lines.append("hosts: " + ", ".join(sorted(set(hosts))[:8]))
    comps = []
    for o in getattr(e0, "observations", None) or []:
        if o.kind == "component":
            name = str(o.data.get("name") or o.data.get("product") or "")
            ver = str(o.data.get("version") or "")
            if name:
                comps.append(f"{name} {ver}".strip())
    if comps:
        lines.append("componentes_e_tecnologias: " + ", ".join(sorted(set(comps))[:12]))
    e2 = ctx.state.get("e2")
    e2_signals = []
    for c in getattr(e2, "candidates", None) or []:
        cves = ",".join(list(c.cve)[:2])
        ep = agent_scope.redact(str(c.endpoint or ""))[:80]
        e2_signals.append(f"{agent_scope.redact(c.title)[:60]}{f' ({cves})' if cves else ''} @ {ep}")
    if e2_signals:
        lines.append("cves_e_sinais_e2 (%d): %s" % (len(e2_signals), "; ".join(e2_signals[:8])))
    e1 = ctx.state.get("e1")
    ep_rows: list[str] = []
    seen_urls: set[str] = set()
    for o in getattr(e1, "observations", None) or []:
        if o.kind != "endpoint":
            continue
        url = agent_scope.redact(str(o.data.get("url") or ""))
        if not url or url in seen_urls or _is_noise_url(url):
            continue
        seen_urls.add(url)
        params = [str(p) for p in (o.data.get("params") or [])][:6]
        status = o.data.get("status")
        ep_rows.append(url + ("  [%s]" % ",".join(params) if params else "")
                       + ("  status %s" % status if status else ""))
    ep_rows.sort(key=lambda s: (0 if "[" in s else 1, 0 if "/api/" in s else 1, s))
    seen = ep_rows[:MAX_ENDPOINTS]
    if seen:
        lines.append("endpoints (ate %d):\n  " % MAX_ENDPOINTS + "\n  ".join(seen))
    accounts = ctx.state.get("accounts") or []
    if accounts:
        lines.append("contas: " + ", ".join("%s(%s%s)" % (a.name, a.role, "" if a.ok else ",sem sessao")
                                            for a in accounts[:6]))
    spec = ctx.state.get("accounts_spec") or {}
    surf = spec.get("surface") or {}
    if isinstance(surf, dict) and surf:
        for key in ("idor", "admin", "post", "race", "graphql", "reset"):
            if surf.get(key):
                lines.append("surface.%s: %s" % (key, agent_scope.redact(json.dumps(surf[key], ensure_ascii=False)[:300])))
    # o que ja se achou (para nao repetir) e o que ficou por testar (para atacar)
    achados: list[str] = []
    cwe_counts: dict[str, int] = {}
    for name in ("e3", "e3b", "e3c", "e3d", "e3e"):
        prev = ctx.state.get(name)
        for c in getattr(prev, "candidates", None) or []:
            achados.append("%s @ %s" % (agent_scope.redact(c.title)[:60], agent_scope.redact(c.endpoint)[:80]))
            for cid in getattr(c, "cwe", None) or []:
                key_c = str(cid).upper()
                if key_c.startswith("CWE-"):
                    cwe_counts[key_c] = cwe_counts.get(key_c, 0) + 1
    if achados:
        lines.append("ja_achado (%d, nao repetir): " % len(achados) + "; ".join(achados[:10]))
    if cwe_counts:
        top_cwes = sorted(cwe_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:10]
        lines.append("foco_cwes: " + ", ".join(f"{k}={v}" for k, v in top_cwes))
    nao: list[str] = []
    for row in ctx.state.get("coverage_rows") or []:
        if str(getattr(row, "na", "") or "").strip():
            nao.append("%s (%s)" % (row.cls, agent_scope.redact(str(row.na))[:60]))
    if nao:
        lines.append("nao_testado: " + "; ".join(nao[:12]))
    return "\n".join(lines)


def _tools(ctx, http, timeout: int, bucket: TokenBucket) -> dict:
    """Ferramentas do explorador (http, e browser apenas quando disponivel neste run)."""
    allowed = agent_scope.hosts_of(ctx)

    def do_http(args: dict) -> str:
        prepared, why = agent_scope.prepare_http(args or {}, allowed)
        if prepared is None:
            return "recusado: " + why
        bucket.take()
        r = witness.fetch(prepared, http, timeout)
        if not r.get("status"):
            return "sem resposta (%s)" % (r.get("error") or "timeout")
        lines = ["status %s, %s bytes, %.2fs" % (r["status"], r.get("len"), float(r.get("elapsed") or 0.0))]
        hdrs = _safe_headers(r.get("headers"))
        if hdrs:
            lines.append("headers:")
            for k, v in sorted(hdrs.items()):
                lines.append(f"  {k}: {v}")
        cookies = agent_scope.format_cookie_flags(r.get("cookies"))
        if cookies:
            lines.append(cookies)
        body = (r.get("text") or "")[:2500]
        if body:
            lines.append("body:")
            lines.append(body)
        return agent_scope.redact("\n".join(lines))

    tools: dict = {"http": do_http}
    if ctx.state.get("browser") is not None:
        def do_browser(args: dict) -> str:
            driver = ctx.state.get("browser")
            url = str((args or {}).get("url") or "")
            ok, why = agent_scope.url_allowed(url, allowed)
            if not ok:
                return "recusado: " + why
            dom, status, secs, err = driver(url, timeout=max(20, timeout))
            if not status:
                return "sem resposta do browser (%s)" % (err or "timeout")
            return agent_scope.redact("status %s em %.1fs\n%s" % (status, secs, (dom or "")[:2500]))
        tools["browser"] = do_browser

    return tools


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
    cwes = p.cwe or ["CWE-840"]
    rem = agent_scope.redact(p.remediation or "")[:600].strip()
    if not rem and cwes:
        try:
            from .. import cwe_catalog
            from ..kb import KB
            kb = KB.get()
            raw_fix = (kb.fix(cwes[0]) if kb else "") or cwe_catalog.fix(cwes[0])
            rem = agent_scope.redact(raw_fix or "")[:600].strip()
        except Exception:  # noqa: BLE001 - KB/catálogo é enriquecimento opcional
            pass
    ev_meta = dict(ev, response_path=ev.get("path"), evidence_path=ev.get("path"),
                   note="trace %s; %s" % (trace_tag, (p.note or "")[:300]),
                   agent=True)
    if rem:
        ev_meta["remediation"] = rem
    host = urllib.parse.urlsplit(str(request.get("url") or p.endpoint)).netloc
    return Candidate(
        stage="e3e", title=p.title, cwe=cwes, endpoint=p.endpoint,
        payload=p.payload, severity=p.severity, confidence="proved", reachability="proved",
        evidence=ev_meta,
        witness=wit, proof="witness",
        dedup_key=hashlib.sha256(("e3e|" + host + "|" + str(p.endpoint or "") + "|" + p.title).encode()).hexdigest()[:16])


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
    allowed_list = sorted(agent_scope.hosts_of(ctx))
    base_context_lines = [
        f"alvo: {ctx.asset.kind}={ctx.asset.value}",
        f"hosts_permitidos: {', '.join(allowed_list)}",
        f"url_base_ativa: {seed['live_base']} (HTTP {seed['home_status']})",
        f"redirects_seed: {' -> '.join(seed['redirect_chain']) if seed['redirect_chain'] else '-'}",
        f"headers_home: {json.dumps(seed['home_headers'], ensure_ascii=False)[:2200]}",
        f"cookies_home: {seed['home_cookies'] or 'nenhum'}",
        f"forms_encontrados ({len(seed['forms'])}): " + ("; ".join(seed["forms"]) or "nenhum"),
        f"rotas_api_reais ({len(seed['api_routes'])}): " + (", ".join(seed["api_routes"]) or "nenhuma encontrada ainda"),
        f"rotas_paginas_reais ({len(seed['page_routes'])}): " + (", ".join(seed["page_routes"]) or "nenhuma encontrada ainda"),
        f"js_bundles_vistos: {seed['js_count']}",
        f"modelo: {agent.FAST_MODEL} | reasoning_effort: {getattr(llm, 'reasoning', 'low')}",
        f"orcamento_subagente: passos={budget.steps}, chamadas_http={budget.tool_calls}, segundos={int(budget.seconds)}",
        "IMPORTANTE: comece direto em url_base_ativa (ex.: " + seed['live_base'] + "). Ignore /_next/image e assets estaticos. Respeite escopo_autorizado e nao repita itens de ja_achado. Use tool='propose' com verifier valido + request + expect + control (control.expect IDENTICO a expect e control.request diferente).",
    ]
    extra_ctx = context_of(ctx, include_target=False)
    if extra_ctx:
        base_context_lines.append(extra_ctx)
    base_context = "\n".join(base_context_lines)
    ctx.state["e3e_context"] = base_context

    tools = _tools(ctx, http, timeout, bucket)
    sys_msg = agent.system_prompt(has_browser="browser" in tools)

    def _run_subagent(name: str, directive: str) -> tuple[str, list[agent.Proposal], dict]:
        sub_ctx = f"MISSAO ({name}): {directive}\n\n{base_context}"
        props, tr = agent.explore(llm, tools, sub_ctx, budget, system=sys_msg)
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
    # Roda os 4 subagentes em paralelo com deepseek-v4.1-flash-abliterated-fast.
    with ThreadPoolExecutor(max_workers=len(SUBAGENTS)) as pool:
        futs = {pool.submit(_run_subagent, name, directive): name for name, directive in SUBAGENTS}
        for fut in as_completed(futs):
            sub_name = futs[fut]
            try:
                name, props, tr = fut.result()
                sub_traces.append(tr)
                for p in props:
                    all_proposals.append((name, p))
            except Exception as exc:
                sub_traces.append({"subagent": sub_name, "error": f"{type(exc).__name__}: {exc}", "steps_used": 0, "calls_used": 0, "seconds_used": 0})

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
            "home_status": seed["home_status"],
            "redirect_chain": seed["redirect_chain"],
            "api_routes": len(seed["api_routes"]),
            "api_sample": seed["api_routes"][:15],
            "page_routes": len(seed["page_routes"]),
            "page_sample": seed["page_routes"][:15],
            "forms": len(seed["forms"]),
            "js_count": seed["js_count"],
        },
        "subagents": sub_traces,
        "steps_used": total_steps,
        "calls_used": total_calls,
        "seconds_used": round(time.time() - t0, 2),
        "proposals": len(kept),
        "stopped": f"{len(sub_traces)} subagentes concluídos",
    }
    ev = write_evidence(ctx, "e3e-trace-%s.json" % tag,
                        json.dumps(agent_scope.redact_data(trace), ensure_ascii=False, indent=1)[:400_000], stage="e3e")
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
    effort = getattr(llm, "reasoning", "low")
    note = "4 subagentes (%s, effort=%s): %d passos, %d chamadas, %d rotas /api, %d proposta(s) em %.1fs" % (
        agent.FAST_MODEL, effort, total_steps, total_calls, len(seed["api_routes"]), len(kept), trace["seconds_used"])
    res.coverage.append(Coverage(stage="e3e", tool="multi-agent", tested=len(sub_traces), note=note))
    ctx.state["coverage_rows"] = plan.merge_rows(ctx.state.get("coverage_rows") or [],
                                                 _rows(note, tested=len(sub_traces), failed=len(kept)))
    ctx.state["e3e_trace"] = trace
    res.seconds = round(time.time() - t0, 2)
    return res
