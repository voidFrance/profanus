"""E3 - classes de falha com PROVA: cabecalhos/TLS/CORS/cookies, reflexao, open redirect, nuclei.

Cada candidato leva um `Witness`: o pedido exacto, o que tem de ser verdade na resposta e
o pedido de controlo que tem de nao o ser. O E4 reexecuta-o; o relatorio mostra-o.
O E3 ja nao testa tres URLs: executa o plano do E1.5 (endpoint x param x classe).
"""
from __future__ import annotations

import hashlib
import json
import re
import shlex
import time
import urllib.parse

from .. import netguard, plan, probes, progress as live, scope as scope_mod, tisme
from ..ratelimit import TokenBucket
from ..witness import _cookies_of
from ..contract import (AttackUnit, Candidate, Context, Coverage, Observation, StageResult,
                        Witness, write_evidence)

UA = "Profanus/0.1 (verificacao autorizada)"
TAGS = "cves,xss,sqli,ssrf,lfi,redirect,takeover,exposure,headers,tls,jwt"
SEV = {"critical", "high", "medium", "low", "info"}
EVIL = "https://evil.example"
MARKER = "zqx"


def _get(url, origin=None, timeout=20, http=None):
    if http is not None:
        # Transporte injetado (teste/duplo) pode levantar: a etapa nunca deixa escapar.
        try:
            return http(url, timeout=timeout, origin=origin)
        except netguard.SsrfBlocked:
            raise
        except Exception:
            return 0, {}, b""
    hdrs = {"User-Agent": UA}
    if origin:
        hdrs["Origin"] = origin
    try:
        status, resp_headers, payload = netguard.open_pinned(
            url, timeout=timeout, headers=hdrs, method="GET")
        return status, {str(k).lower(): str(v) for k, v in resp_headers.items()}, payload[:65536]
    except netguard.SsrfBlocked:
        # Fora do escopo/deriva de DNS nao pode virar 'status 0' e o run seguir.
        raise
    except Exception:
        return 0, {}, b""


def _w(url, verifier, expect, control=None, note="", origin=None):
    request = {"method": "GET", "url": url}
    if origin:
        request["origin"] = origin
        request["headers"] = {"Origin": origin}
    return Witness(kind="http", verifier=verifier, request=request, expect=expect,
                   control=control, samples=2, note=note)


def _cand(title, cwe, severity, url, payload, evidence, witness=None, proof="witness"):
    return Candidate(stage="e3", title=title, cwe=cwe, endpoint=url, payload=payload,
                     severity=severity, confidence="proved", reachability="exposed",
                     evidence=evidence, witness=witness, proof=proof,
                     # dedup pela CAUSA (titulo/CWE), nao pela URL: 5 hosts com o mesmo problema
                     # sao um achado com 5 instancias, nao cinco achados.
                     dedup_key=hashlib.sha256(title.encode()).hexdigest()[:16])


def _with_param(url, name, value):
    """Substitui (ou acrescenta) um parametro na query, sem duplicar."""
    try:
        parts = urllib.parse.urlsplit(url)
        q = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True)]
        if any(k == name for k, _ in q):
            q = [(k, value if k == name else v) for k, v in q]
        else:
            q.append((name, value))
        return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path,
                                        urllib.parse.urlencode(q), parts.fragment))
    except Exception:                       # noqa: BLE001
        return url


def _headers_checks(url, status, hdrs, evpath=None):
    low = dict((k.lower(), v) for k, v in hdrs.items())
    out = []
    if status == 0:
        return out
    ev = {"request": {"method": "GET", "url": url}, "status": status,
          "headers": low, "response_path": evpath}

    hsts = low.get("strict-transport-security", "")
    if url.startswith("https"):
        m = re.search("max-age=([0-9]+)", hsts or "")
        if not hsts:
            out.append(_cand("HSTS ausente", ["CWE-319"], "medium", url, "", ev,
                             _w(url, "header_absent", {"header": "strict-transport-security"},
                                note="HSTS ausente em 2 amostras")))
        elif not m or int(m.group(1)) < 15552000:
            out.append(_cand("HSTS com max-age curto", ["CWE-319"], "low", url, hsts, ev,
                             _w(url, "max_age_lt",
                                {"header": "strict-transport-security", "lt": 15552000},
                                note="max-age < 15552000 em 2 amostras")))

    csp = low.get("content-security-policy", "")
    if not csp:
        out.append(_cand("CSP ausente", ["CWE-693"], "medium", url, "", ev,
                         _w(url, "header_absent", {"header": "content-security-policy"},
                            note="CSP ausente em 2 amostras")))
    elif "unsafe-inline" in csp or "unsafe-eval" in csp:
        out.append(_cand("CSP com unsafe-inline/unsafe-eval", ["CWE-693"], "low", url, csp, ev,
                         _w(url, "header_regex",
                            {"header": "content-security-policy", "regex": "unsafe-(inline|eval)"},
                            note="CSP com unsafe-* em 2 amostras")))

    if not low.get("x-content-type-options", "").lower().startswith("nosniff"):
        out.append(_cand("X-Content-Type-Options ausente", ["CWE-436"], "low", url, "", ev,
                         _w(url, "header_weak",
                            {"header": "x-content-type-options", "regex": "^(?!nosniff)"},
                            note="sem nosniff em 2 amostras")))
    if not (low.get("x-frame-options") or "frame-ancestors" in csp):
        out.append(_cand("Protecao anti-framing ausente", ["CWE-1021"], "medium", url, "", ev,
                         _w(url, "framing", {}, note="sem XFO nem frame-ancestors em 2 amostras")))
    if not low.get("referrer-policy"):
        out.append(_cand("Referrer-Policy ausente", ["CWE-200"], "low", url, "", ev,
                         _w(url, "header_absent", {"header": "referrer-policy"},
                            note="Referrer-Policy ausente em 2 amostras")))

    for c in _cookies_of(low):      # um Set-Cookie por entrada: o Expires tem virgula
        name = c.split("=", 1)[0].strip()
        if "secure" not in c.lower():
            out.append(_cand("Cookie sem Secure: " + name, ["CWE-614"], "low", url, c, ev,
                             _w(url, "cookie_flag",
                                {"cookie": name, "flag": "secure", "present": False},
                                note="cookie de sessao sem Secure em 2 amostras")))
        if "httponly" not in c.lower():
            out.append(_cand("Cookie sem HttpOnly: " + name, ["CWE-1004"], "low", url, c, ev,
                             _w(url, "cookie_flag",
                                {"cookie": name, "flag": "httponly", "present": False},
                                note="cookie de sessao sem HttpOnly em 2 amostras")))
        if "samesite" not in c.lower():
            out.append(_cand("Cookie sem SameSite: " + name, ["CWE-1275"], "low", url, c, ev,
                             _w(url, "cookie_flag",
                                {"cookie": name, "flag": "samesite", "present": False},
                                note="cookie de sessao sem SameSite em 2 amostras")))

    srv = low.get("server", "")
    if re.search("[0-9]+[.][0-9]+", srv or ""):
        out.append(_cand("Server revela versao", ["CWE-200"], "low", url, srv, ev,
                         _w(url, "header_regex",
                            {"header": "server", "regex": "[0-9]+[.][0-9]+"},
                            note="banner com versao em 2 amostras")))
    if low.get("x-powered-by"):
        out.append(_cand("X-Powered-By revela stack", ["CWE-200"], "low", url, low["x-powered-by"], ev,
                         _w(url, "header_regex", {"header": "x-powered-by", "regex": "."},
                            note="X-Powered-By presente em 2 amostras")))
    return out


def _cors_check(url, evpath=None, http=None):
    out = []
    evil = EVIL
    st, hdrs, _ = _get(url, origin=evil, http=http)
    low = dict((k.lower(), v) for k, v in hdrs.items())
    acao = low.get("access-control-allow-origin", "")
    acac = low.get("access-control-allow-credentials", "").lower()
    ev = {"request": {"url": url, "origin": evil}, "acao": acao, "acac": acac,
          "response_path": evpath}
    # controlo: a origem do proprio alvo nao pode ser reflectida como se fosse de terceiros
    control = {"request": {"method": "GET", "url": url, "headers": {"Origin": "https://" + _host(url)},
                           "origin": "https://" + _host(url)},
               "expect": {"origin": evil}}
    witness = _w(url, "cors_reflect", {"origin": evil, "wildcard_with_credentials": True},
                 control=control, note="ACAO reflecte origem arbitraria", origin=evil)
    if acao == "*" and acac == "true":
        out.append(_cand("CORS: origem curinga com credenciais", ["CWE-942"], "medium",
                         url, evil, ev, witness))
    elif acao == evil:
        out.append(_cand("CORS reflete qualquer origem", ["CWE-942"], "medium", url, evil, ev,
                         _w(url, "cors_reflect", {"origin": evil}, control=control,
                            note="ACAO == origem atacante; controlo com a origem do alvo",
                            origin=evil)))
    return out


def _host(url):
    try:
        return urllib.parse.urlsplit(url).hostname or ""
    except ValueError:
        return ""


def _cwes(cls):
    raw = cls.get("cwe-id")
    if raw is None:
        return []
    items = raw if isinstance(raw, list) else [raw]
    out = []
    for c in items:
        s = str(c).strip()
        if not s:
            continue
        out.append("CWE-" + s[4:] if s.upper().startswith("CWE-") else "CWE-" + s)
    return out


def _nuclei(ctx, urls, cov, evidence=None, deadline=0.0, scope=None):
    out = []
    if not tisme.have("nuclei"):
        cov.append(Coverage(stage="e3", tool="nuclei", note="missing"))
        return out
    # Sem scope vinculado (bench/testes) nao ha cerco de egress: nao corre nuclei.
    if netguard.bound() is None and not tisme.OFFLINE:
        cov.append(Coverage(stage="e3", tool="nuclei", skipped=len(urls),
                            note="sem escopo vinculado para egress"))
        return out
    # Os templates do nuclei misturam verbos; sem autorizacao explicita de todos,
    # a etapa nao corre para nao emitir metodo fora do scope.
    if scope is not None and scope_mod.allowed_methods(scope) != set(scope_mod.HTTP_METHODS):
        cov.append(Coverage(stage="e3", tool="nuclei", skipped=len(urls),
                            note="methods do scope nao cobrem todos os verbos dos templates"))
        return out
    tags = TAGS
    if scope is not None:
        allowed = scope_mod.allowed_classes(scope)
        if allowed is not None:
            tags = ",".join(t for t in TAGS.split(",") if t in allowed)
            if not tags:
                cov.append(Coverage(stage="e3", tool="nuclei", skipped=len(urls),
                                    note="nenhuma tag autorizada pelos methods"))
                return out
    for url in urls[:2]:
        if deadline and time.time() > deadline:
            break
        cmd = ("nuclei -u %s -json -severity critical,high,medium -tags %s "
               "-rl %d -timeout 20 -retries 1 -silent"
               % (shlex.quote(url), tags, max(1, int(ctx.limits.rps))))
        remaining = 420 if not deadline else max(1, min(420, int(deadline - time.time())))
        rc, raw = tisme.run(cmd, timeout=remaining, egress="target")
        name = "e3-nuclei-" + url.split("//")[-1].replace("/", "_") + ".jsonl"
        ev = write_evidence(ctx, name, raw, stage="e3")
        if evidence is not None:
            evidence.append(ev)
        n = 0
        for line in raw.splitlines():
            line = line.strip()
            if not line.startswith("{"):
                continue
            try:
                j = json.loads(line)
            except Exception:
                continue
            info = j.get("info") or {}
            cls = info.get("classification") or {}
            sev = str(info.get("severity", "medium")).lower()
            if sev not in SEV:
                sev = "medium"
            matched = str(j.get("matched-at") or j.get("host") or url)
            tpl = str(j.get("template-id", ""))
            out.append(Candidate(stage="e3", title=str(info.get("name", tpl or "achado")),
                                 cwe=_cwes(cls), cve=cls.get("cve-id") or [],
                                 endpoint=matched, payload=str(j.get("matcher-name") or ""),
                                 severity=sev, confidence="proved", reachability="proved",
                                 proof="template",
                                 evidence={"evidence_path": ev["path"], "sha256": ev["sha256"],
                                           "template": tpl},
                                 dedup_key=tpl + "|" + matched))
            n += 1
        cov.append(Coverage(stage="e3", tool="nuclei", tested=n, note=url))
    return out


# --- unidades do plano: reflexao e open redirect ---------------------------

def _exec_reflect(ctx, unit, http, res, executed, timeout):
    """Um pedido por parametro: o marcador volta? e volta cru? E o filtro do 'kxss'."""
    executed["reflect"] = executed.get("reflect", 0) + 1
    marker = "<" + MARKER + hashlib.sha256(unit.key().encode()).hexdigest()[:8] + ">"
    probe = _with_param(unit.endpoint, unit.param, marker)
    st, hdrs, body = _get(probe, timeout=timeout, http=http)
    text = (body or b"").decode("utf-8", "replace") if isinstance(body, (bytes, bytearray)) else str(body or "")
    escaped = marker.replace("<", "&lt;").replace(">", "&gt;")
    reflected = marker in text          # o literal voltou: candidato a execucao
    raw = reflected
    if not reflected and escaped in text:
        reflected, raw = True, False   # voltou, mas codificado: nao executa
    res.observations.append(Observation(
        stage="e3", tool="reflect", target=probe, kind="signal",
        data={"param": unit.param, "cls": "reflect", "reflected": bool(reflected),
              "raw": bool(raw), "dead": st in (404, 410), "status": st, "marker": marker,
              "context": _context_of(text, marker)}))
    return {"reflected": bool(reflected), "raw": bool(raw), "dead": st in (404, 410)}


def _context_of(text, marker):
    if marker not in text:
        return ""
    i = text.find(marker)
    before = text[max(0, i - 20):i].lower()
    after = text[i + len(marker):i + len(marker) + 20].lower()
    if "<script" in before:
        return "script"
    if "href=" in before or "src=" in before:
        return "attr-url"
    if "=" in before and ("'" in before or '"' in before):
        return "attr"
    return "html"


def _exec_redirect(ctx, unit, http, res, executed, timeout):
    """Open redirect: o Location aponta para um host nosso? O controlo mostra que nao por si."""
    executed["redirect"] = executed.get("redirect", 0) + 1
    payload = EVIL + "/profanus"
    probe = _with_param(unit.endpoint, unit.param, payload)
    control_url = _with_param(unit.endpoint, unit.param, "https://" + _host(unit.endpoint) + "/")
    control = {"request": {"method": "GET", "url": control_url},
               "expect": {"host": "evil.example"}}
    witness = Witness(kind="http", verifier="location_host",
                      request={"method": "GET", "url": probe},
                      expect={"host": "evil.example"}, control=control, samples=2,
                      note="open redirect via " + unit.param)
    st, hdrs, body = _get(probe, timeout=timeout, http=http)
    loc = ""
    for k, v in (hdrs or {}).items():
        if str(k).lower() == "location":
            loc = str(v)
            break
    try:
        loc_host = (urllib.parse.urlsplit(loc).hostname or "").lower()
    except ValueError:
        loc_host = ""
    if loc_host != "evil.example":
        return []
    snap = write_evidence(ctx, "e3-redirect-" + hashlib.sha256(unit.key().encode()).hexdigest()[:12] + ".json",
                          json.dumps({"url": probe, "status": st, "location": loc}, indent=1),
                          stage="e3")
    res.evidence.append(snap)
    ev = {"request": {"method": "GET", "url": probe}, "status": st, "location": loc,
          "response_path": snap["path"]}
    return [_cand("Open redirect: " + unit.param, ["CWE-601"], "medium", unit.endpoint,
                  payload, ev, witness)]


def run(ctx):
    t0 = time.time()
    res = StageResult(stage="e3")
    hosts = []
    e0 = ctx.state.get("e0")
    if e0 is not None:
        hosts = [o.data.get("host") for o in e0.observations if o.kind == "host"]
    http = ctx.state.get("http_full")
    timeout = ctx.limits.timeout
    # F1: o E3 passa a ter ritmo e tecto de tempo. Sem isto, 600 pedidos a um alvo lento
    # eram 15 minutos e o `--rps` era uma promessa que so o E1 cumpria.
    if http is not None:
        bucket = TokenBucket(ctx.limits.rps)
        _raw = http

        # `**kw` de proposito: sem ele o wrapper engolia `headers` e um alvo que exige sessao
        # (DVWA, qualquer app autenticada) respondia com o login e nenhuma sonda mordia —
        # medido a 29/11: 82 unidades, 0 candidatos, com o alvo a devolver o erro de SQL a mao.
        def http(url, timeout=20, origin=None, **kw):      # noqa: F811 — o transporte com ritmo
            bucket.take()
            return _raw(url, timeout=timeout, origin=origin, **kw)
    deadline = float(ctx.state.get("deadline") or 0)
    urls: list[str] = []
    for h in [x for x in hosts if x][:3] or [ctx.asset.value]:
        # F1: o esquema nao se adivinha. Um http-only atras de https da status 0 e o scan
        # inteiro passa a "sem achados" em silencio (medido em testphp.vulnweb.com).
        live_url = ""
        for scheme in ("https", "http"):
            cand = scheme + "://" + h
            if _get(cand, timeout=timeout, http=http)[0]:
                live_url = cand
                break
        urls.append(live_url or ("https://" + h))

    sc = ctx.state.get("scope")
    urls = scope_mod.filter_urls(sc, urls)
    if sc is not None and not scope_mod.method_allowed(sc, "GET"):
        # Sem GET nao ha checagem de cabecalho/CORS/cookie nem nuclei (templates GET).
        urls = []

    e1 = ctx.state.get("e1")
    endpoints = [o for o in getattr(e1, "observations", []) or [] if o.kind == "endpoint"]
    units = plan.build(ctx, urls, endpoints)
    param_units = [u for u in units if u.param and u.cls != "headers"]

    executed: dict[str, int] = {}
    failed: dict[str, int] = {}
    notes: dict[str, str] = {}

    # 1) classes que saem do mesmo GET (cabecalhos, CORS, cookies)
    live.step("headers", f"verificando cabeçalhos, CORS e cookies em {len(urls)} alvo(s)")
    from ..contract import redact_data as _redact_data, redact_url as _redact_url
    for url in urls:
        st, hdrs, body = _get(url, timeout=timeout, http=http)
        safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", url.split("//")[-1])[:120]
        snap = write_evidence(
            ctx, "e3-http-" + safe_name + ".json",
            json.dumps(_redact_data({"url": _redact_url(url), "status": st, "headers": hdrs}),
                       indent=1), stage="e3")
        res.evidence.append(snap)
        heads = _headers_checks(url, st, hdrs, snap["path"])
        cors = _cors_check(url, snap["path"], http)
        res.candidates.extend(heads)
        res.candidates.extend(cors)
        executed["headers"] = executed.get("headers", 0) + 1
        executed["cors"] = executed.get("cors", 0) + 1
        executed["cookies"] = executed.get("cookies", 0) + 1
        failed["cookies"] = failed.get("cookies", 0) + sum(1 for c in heads if "Cookie" in c.title)
        failed["headers"] = failed.get("headers", 0) + sum(1 for c in heads if "Cookie" not in c.title)
        failed["cors"] = failed.get("cors", 0) + len(cors)
        res.observations.append(Observation(stage="e3", tool="urllib", target=url, kind="signal",
                                            data={"status": st, "bytes": len(body or b"")}))

    # 2) o plano: reflexao (sinal) e open redirect (classe com prova)
    if param_units:
        plan_ev = write_evidence(
            ctx, "e3-plan.jsonl",
            "".join(json.dumps({"cls": u.cls, "endpoint": u.endpoint, "param": u.param,
                                "score": u.score, "budget": u.budget}, ensure_ascii=False) + "\n"
                    for u in param_units), stage="e3")
        res.evidence.append(plan_ev)
        reflected = dead = 0
        oast = ctx.state.get("oast")
        cut = 0
        for idx, unit in enumerate(param_units):
            if deadline and time.time() > deadline:
                cut = len(param_units) - idx
                break
            live.step(unit.cls, f"{unit.cls} em {unit.param} ({idx + 1}/{len(param_units)})")
            try:
                if unit.cls == "reflect":
                    r = _exec_reflect(ctx, unit, http, res, executed, timeout)
                    reflected += 1 if (r["reflected"] and not r["dead"]) else 0
                    dead += 1 if r["dead"] else 0
                elif unit.cls == "redirect":
                    cands = _exec_redirect(ctx, unit, http, res, executed, timeout)
                    res.candidates.extend(cands)
                    if cands:
                        failed["redirect"] = failed.get("redirect", 0) + len(cands)
                else:
                    # F1: a sonda da classe (xss, sqli, ssti, lfi, crlf, ssrf, cmdi)
                    cands = probes.run_unit(ctx, unit, http, timeout, oast)
                    executed[unit.cls] = executed.get(unit.cls, 0) + 1
                    if cands:
                        res.candidates.extend(cands)
                        failed[unit.cls] = failed.get(unit.cls, 0) + len(cands)
                        if not notes.get(unit.cls):
                            notes[unit.cls] = "%s: %d" % (unit.param, len(cands))
            except Exception as e:              # noqa: BLE001 — uma unidade nao derruba o plano
                res.errors.append("%s %s: %s" % (unit.cls, unit.param, repr(e)[:120]))
        notes["reflect"] = str(reflected) + " params ecoam o marcador sem escape"
        if dead:
            notes["reflect"] += "; %d em endpoints mortos (404)" % dead

    res.coverage.append(Coverage(stage="e3", tool="urllib", tested=len(urls),
                                 note="cabecalhos/cors/cookies; %d endpoints com parametros"
                                      % sum(1 for o in endpoints if o.data.get("params"))))
    if param_units:
        res.coverage.append(Coverage(stage="e3", tool="plan",
                                     tested=max(0, len(param_units) - cut),
                                     skipped=max(0, len(units) - len(param_units) + cut),
                                     note="%d endpoints na superficie; %d unidades%s" %
                                          (len(endpoints), len(units),
                                           ("; %d cortadas pelo prazo do run" % cut) if cut else "")))
    ctx.state["coverage_rows"] = plan.rows(units, executed, failed, notes)
    ctx.state["e3_witnesses"] = sum(1 for c in res.candidates if c.witness is not None)

    try:
        live.step("nuclei", f"executando templates em {len(urls)} alvo(s)")
        res.candidates.extend(_nuclei(ctx, urls, res.coverage, res.evidence, deadline, sc))
    except Exception as e:
        if isinstance(e, tisme.EgressUnavailable):
            raise
        res.errors.append("nuclei: " + repr(e))
    res.seconds = round(time.time() - t0, 2)
    return res
