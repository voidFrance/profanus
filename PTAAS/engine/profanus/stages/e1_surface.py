"""E1 — superfície: endpoints e parâmetros a partir dos hosts descobertos em E0.

Regras (W06):
- só leitura: katana/hakrawler e ffuf recebem `-X GET`/crawl GET; robots, sitemap e
  specs são obtidos por GET. Nenhum método de escrita é enviado ao alvo.
- um único TokenBucket governa o ritmo (>= 1/rps) tanto para o HTTP local como para as
  chamadas ao tisme; não há `sleep` fora do bucket.
- `tisme.run` é sempre chamado através de `_tool`, com `timeout=` explícito; timeouts e
  erros de transporte são contidos e viram `StageResult.errors`.
- a resposta crua (katana, robots/sitemap/specs e ffuf) é escrita em
  `ctx.evidence_path(...)` antes de qualquer `Observation(kind="endpoint")`.
- ferramenta ausente -> `Coverage(note="missing")`; katana em falta cai para hakrawler.

Paridade de ferramentas usadas por E1 (com fixture / sem fixture / ausente):
| ferramenta | com fixture                     | sem fixture                 | ausente                    |
|------------|---------------------------------|-----------------------------|----------------------------|
| katana     | endpoints JSONL + evidência     | 0 endpoints, Coverage       | Coverage note="missing",   |
|            |                                 |                             | fallback hakrawler         |
| hakrawler  | URLs em texto + evidência       | 0 endpoints, Coverage       | Coverage note="missing"    |
|            |                                 |                             | (só quando katana falta)   |
| ffuf       | resultados JSON + evidência     | 0 endpoints, Coverage       | Coverage note="missing"    |
| GET local  | robots/sitemap/spec parseados   | 0 endpoints, falha contida  | não aplicável              |
"""
from __future__ import annotations

import html as html_mod
import json
import os
import re
import secrets
import shlex
import subprocess
import threading
import time
from urllib.parse import parse_qsl, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request

from .. import netguard, scope as scope_mod, tisme
from ..contract import Context, Coverage, Observation, StageResult, write_evidence

STAGE = "e1"

STATIC_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".ico", ".css",
              ".js", ".js.map", ".map", ".woff", ".woff2", ".ttf", ".eot", ".mp4", ".webm",
              ".mp3", ".ogg", ".wasm", ".webmanifest", ".pdf")

SPEC_PATHS = ("/.well-known/openapi.json", "/openapi.json", "/swagger.json", "/api-docs",
              "/v3/api-docs")
METHODS = ("get", "post", "put", "patch", "delete", "head", "options")

UA = "profanus-engine/0.1 (+https://profanus.io)"
TIMEOUT_GET = 15
MAX_ENDPOINTS = 2000
MAX_HOSTS = 3
MAX_BODY = 2_000_000
MAX_LINE = 4_000_000
MAX_PER_SOURCE = 5000
MAX_RAW = 8_000_000

TIMEOUT_CRAWL = 280
TIMEOUT_FFUF = 280
TIMEOUT_UPLOAD = 60

_HOST_OK = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9.\-]{0,251}[A-Za-z0-9])?$")


from ..ratelimit import TokenBucket  # noqa: F401 — reexportado para os testes


def _have(ctx: Context, tool: str) -> bool:
    tools = ctx.state.get("tools")
    if isinstance(tools, dict) and tool in tools:
        return str(tools.get(tool) or "") not in ("", "missing")
    try:
        return bool(tisme.have(tool))
    except Exception:                       # noqa: BLE001
        return False


def _tool(bucket: TokenBucket | None, cmd: str, timeout: int,
          egress: str = "none") -> tuple[int, str]:
    if bucket is not None:
        bucket.take()
    try:
        rc, out = tisme.run(cmd, timeout=max(1, int(timeout)), egress=egress)
    except subprocess.TimeoutExpired:
        return 124, ""
    except tisme.EgressUnavailable:
        raise                               # sem cerco de rede o motor fecha, não degrada
    except Exception as e:                  # noqa: BLE001 — contenção deliberada
        return 125, "tool error: " + repr(e)[:160]
    return int(rc), out or ""


def _wordlist_path() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", "..", "fixtures", "wordlist-dirs.txt"))


_REMOTE_DIRS: dict[str, str] = {}


def _remote_dir() -> str:
    """Diretorio por run no tisme: token aleatorio, nunca um caminho fixo em /tmp."""
    rid = re.sub(r"[^A-Za-z0-9._-]+", "_", tisme.run_id())[:48] or "run"
    if rid not in _REMOTE_DIRS:
        _REMOTE_DIRS[rid] = "/tmp/pf-%s-%s" % (rid, secrets.token_hex(16))
    return _REMOTE_DIRS[rid]


def _remote_wordlist() -> str:
    return _remote_dir() + "/dirs.txt"


def _remote_ffuf_out() -> str:
    return _remote_dir() + "/ffuf.json"


def _wordlist_upload_cmd(payload: str) -> str:
    return ("umask 077; mkdir -p " + shlex.quote(_remote_dir())
            + "; cat > " + shlex.quote(_remote_wordlist()) + " <<'PFEOF'\n"
            + payload + "\nPFEOF")


def _upload_wordlist(bucket: TokenBucket | None, payload: str) -> int:
    """Cria o diretorio do run com umask 077 e escreve a wordlist la dentro.

    Corre na classe `target` de proposito: o ffuf corre como prof-scan e tem de ler
    a wordlist e escrever o JSON no mesmo diretorio. Em `none` os ficheiros ficariam
    do utilizador de login e o cerco nao os abriria.
    """
    rc, _ = _tool(bucket, _wordlist_upload_cmd(payload), TIMEOUT_UPLOAD, egress="target")
    return rc


def _is_static(url: str) -> bool:
    try:
        path = urlsplit(url).path.lower()
    except ValueError:
        return False
    return path.endswith(STATIC_EXT)


def _norm(url: str) -> str:
    """Normaliza: host minúsculo, sem porta default, sem // no caminho, sem fragmento."""
    try:
        s = urlsplit(url)
        scheme = s.scheme.lower()
        host = (s.hostname or "").lower()
        try:
            port = s.port
        except ValueError:
            port = None
        netloc = host
        if port is not None and not ((scheme == "https" and port == 443)
                                     or (scheme == "http" and port == 80)):
            netloc = host + ":" + str(port)
        path = "/" + "/".join(p for p in s.path.split("/") if p)
        if s.path.endswith("/") and path != "/":
            path += "/"
        return urlunsplit((scheme, netloc, path, s.query, ""))
    except Exception:                       # noqa: BLE001 — URL estranha fica como veio
        return url


def _endpoint(url: str, method: str, source: str, status: int = 0) -> Observation:
    u = _norm(url)
    params = sorted({k for k, _ in parse_qsl(urlsplit(u).query, keep_blank_values=True)})
    return Observation(stage=STAGE, tool=source, target=u, kind="endpoint",
                       data={"url": u, "method": (method or "GET").upper(),
                             "params": params, "source": source, "status": status})


def _safe_name(base: str) -> str:
    try:
        host = urlsplit(base).hostname or base
    except ValueError:
        host = base
    return re.sub(r"[^A-Za-z0-9._-]+", "_", host)[:80]


def _valid_host(value: object) -> str:
    s = str(value or "").strip().lower().rstrip(".")
    if "://" in s:
        try:
            s = (urlsplit(s).hostname or "").lower()
        except ValueError:
            return ""
    s = s.strip("/")
    if not s or len(s) > 253 or not _HOST_OK.match(s):
        return ""
    return s


def _in_scope_url(url: str, base: str, apex: str) -> bool:
    try:
        host = (urlsplit(url).hostname or "").lower()
        base_host = (urlsplit(base).hostname or "").lower()
    except ValueError:
        return False
    if not host:
        return False
    if host == base_host:
        return True
    return bool(apex) and (host == apex or host.endswith("." + apex))


class _SameHostRedirect(HTTPRedirectHandler):
    """Segue redirects só dentro do mesmo host e nunca desce de https para http."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        try:
            old = urlsplit(req.full_url)
            new = urlsplit(newurl)
        except ValueError:
            return None
        if (old.hostname or "").lower() != (new.hostname or "").lower():
            return None
        if old.scheme == "https" and new.scheme != "https":
            return None
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _http_get(url: str, timeout: int = 20) -> tuple[int, str]:
    """GET pelo netguard (IP fixado) e pelo seguidor unico de redirects (<=3 saltos, cada um
    revalidado). Alvo interno, DNS fora do escopo, salto recusado ou https->http: (0, "")."""
    sc = scope_mod.active()
    if not scope_mod.method_allowed(sc, "GET") or not scope_mod.url_allowed(sc, url):
        return 0, ""
    try:
        status, _hdrs, payload, final = netguard.fetch_following(
            url, timeout=timeout, headers={"User-Agent": UA}, max_bytes=MAX_BODY)
    except netguard.SsrfBlocked:
        return 0, ""
    except Exception:                       # noqa: BLE001 — timeout/DNS/TLS ficam contidos
        return 0, ""
    if not scope_mod.url_allowed(sc, final):
        return 0, ""
    if urlsplit(url).scheme == "https" and urlsplit(final).scheme != "https":
        return 0, ""                        # nunca desce de https para http
    return int(status), payload[:MAX_BODY].decode("utf-8", "replace")


def _get_paced(url: str, timeout: int, bucket: TokenBucket | None,
               http=None) -> tuple[int, str]:
    if bucket is not None:
        bucket.take()
    get = http or _http_get
    try:
        status, body = get(url, timeout)
    except Exception:                       # noqa: BLE001
        return 0, ""
    if isinstance(body, bytes):
        body = body.decode("utf-8", "replace")
    elif not isinstance(body, str):
        body = str(body)
    try:
        code = int(status or 0)
    except (TypeError, ValueError):
        code = 0
    return code, body[:MAX_BODY]


def _hosts(ctx: Context) -> tuple[list[str], bool]:
    """Bases https por host com status 200; cai no apex quando E0 não correu."""
    bases: list[str] = []

    def _data(obs: Observation) -> dict:
        return obs.data if isinstance(obs.data, dict) else {}

    def _status(obs: Observation) -> int:
        try:
            return int(_data(obs).get("status") or 0)
        except (TypeError, ValueError):
            return 0

    e0 = ctx.state.get("e0")
    obs = getattr(e0, "observations", []) or []
    hosts = [o for o in obs if getattr(o, "kind", "") == "host"]
    apex = _valid_host(ctx.asset.value)
    hosts.sort(key=lambda o: (
        _valid_host(_data(o).get("host") or o.target) != apex,
        _status(o) != 200,
        str(_data(o).get("host") or o.target or ""),
    ))
    for o in hosts:
        if _status(o) != 200:
            continue
        host = _valid_host(_data(o).get("host") or o.target)
        if not host:
            continue
        base = "https://" + host
        if base not in bases:
            bases.append(base)
    if not bases:
        apex = _valid_host(ctx.asset.value) or str(ctx.asset.value or "").strip().strip("/")
        if apex:
            bases = ["https://" + apex]
    return bases[:MAX_HOSTS], bool(hosts)


def _katana_cmd(ctx: Context, base: str) -> str:
    return ("katana -u " + shlex.quote(base) + " -silent -j -d 3 -jc -timeout "
            + str(max(1, int(ctx.limits.timeout))) + " -rl "
            + str(max(1, int(ctx.limits.rps))) + " -duc")


def _from_katana(ctx: Context, base: str, bucket: TokenBucket | None = None,
                 evidence: list[dict] | None = None) -> tuple[list[Observation], list[str], int]:
    rc, raw = _tool(bucket, _katana_cmd(ctx, base), TIMEOUT_CRAWL, egress="target")
    raw = raw[:MAX_RAW]
    if evidence is not None:
        evidence.append(write_evidence(
            ctx, "e1-katana-" + _safe_name(base) + ".jsonl", raw, stage=STAGE))
    if rc == 124:
        return [], [f"katana timeout após {TIMEOUT_CRAWL}s"], 0
    if rc == 125:
        return [], ["katana: " + raw.strip()[:160]], 0
    if rc != 0 and not raw.strip().startswith("{"):
        if rc == 127 or "command not found" in raw:
            return [], ["katana missing"], 0
        return [], [f"katana rc={rc}: {raw.strip()[-160:]}"], 0

    apex = _valid_host(ctx.asset.value)
    out: list[Observation] = []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        if len(line) > MAX_LINE or not line.startswith("{"):
            continue
        try:
            j = json.loads(line)
        except (ValueError, TypeError):
            continue
        if not isinstance(j, dict):
            continue
        req = j.get("request") if isinstance(j.get("request"), dict) else {}
        url = str(req.get("endpoint") or "")
        if not url.startswith("http"):
            continue
        if not _in_scope_url(url, base, apex):
            continue
        try:
            status = int((j.get("response") or {}).get("status_code") or 0)
        except (TypeError, ValueError, AttributeError):
            status = 0
        out.append(_endpoint(url, str(req.get("method") or "GET"), "katana", status))
        if len(out) >= MAX_PER_SOURCE:
            break
    errs = [] if rc == 0 else [f"katana rc={rc}: {raw.strip()[-160:]}"]
    return out, errs, len(raw.splitlines())


def _hakrawler_cmd(base: str) -> str:
    return "hakrawler -url " + shlex.quote(base) + " -depth 3 -plain"


def _from_hakrawler(ctx: Context, base: str, bucket: TokenBucket | None = None,
                    evidence: list[dict] | None = None) -> tuple[list[Observation], list[str], int]:
    rc, raw = _tool(bucket, _hakrawler_cmd(base), TIMEOUT_CRAWL, egress="target")
    raw = raw[:MAX_RAW]
    if evidence is not None:
        evidence.append(write_evidence(
            ctx, "e1-hakrawler-" + _safe_name(base) + ".txt", raw, stage=STAGE))
    if rc == 124:
        return [], [f"hakrawler timeout após {TIMEOUT_CRAWL}s"], 0
    if rc == 125:
        return [], ["hakrawler: " + raw.strip()[:160]], 0
    if rc != 0:
        if rc == 127 or "command not found" in raw:
            return [], ["hakrawler missing"], 0
        return [], [f"hakrawler rc={rc}: {raw.strip()[-160:]}"], 0

    apex = _valid_host(ctx.asset.value)
    out: list[Observation] = []
    for line in raw.splitlines():
        url = line.strip()
        if not url.startswith("http"):
            continue
        if not _in_scope_url(url, base, apex):
            continue
        out.append(_endpoint(url, "GET", "hakrawler"))
        if len(out) >= MAX_PER_SOURCE:
            break
    errs = [] if rc == 0 else [f"hakrawler rc={rc}: {raw.strip()[-160:]}"]
    return out, errs, len(raw.splitlines())


def _parse_robots(base: str, status: int, body: str) -> list[Observation]:
    if int(status or 0) != 200 or not body:
        return []
    out: list[Observation] = []
    seen: set[str] = set()
    for line in body.splitlines()[:MAX_PER_SOURCE]:
        low = line.strip().lower()
        if not low.startswith(("disallow:", "allow:")):
            continue
        path = line.split(":", 1)[1].strip()
        if not path.startswith("/") or path.startswith("//") or path in seen:
            continue
        seen.add(path)
        out.append(_endpoint(base + path, "GET", "robots"))
        if len(out) >= MAX_PER_SOURCE:
            break
    return out


def _parse_sitemap(base: str, status: int, body: str) -> list[Observation]:
    if int(status or 0) != 200 or not body:
        return []
    base_host = (urlsplit(base).hostname or "").lower()
    out: list[Observation] = []
    seen: set[str] = set()
    for chunk in body.replace("<", "\n<").splitlines()[:MAX_PER_SOURCE * 4]:
        c = chunk.strip()
        if not c.startswith("<loc>"):
            continue
        loc = html_mod.unescape(c[5:].split("<")[0].strip())
        if not loc.startswith("http") or loc in seen:
            continue
        try:
            host = (urlsplit(loc).hostname or "").lower()
        except ValueError:
            continue
        if host != base_host:                # sitemap não alarga o escopo autorizado
            continue
        seen.add(loc)
        out.append(_endpoint(loc, "GET", "sitemap"))
        if len(out) >= MAX_PER_SOURCE:
            break
    return out


def _as_list(value: object) -> list:
    return value if isinstance(value, list) else []


def _parse_spec_body(base: str, body: str) -> list[Observation]:
    if not body or not body.lstrip().startswith("{"):
        return []
    try:
        spec = json.loads(body)
    except (ValueError, TypeError):
        return []
    if not isinstance(spec, dict):
        return []
    paths = spec.get("paths")
    if not isinstance(paths, dict):
        return []
    out: list[Observation] = []
    for path, ops in list(paths.items())[:MAX_PER_SOURCE]:
        if not isinstance(path, str) or not path.startswith("/") or path.startswith("//"):
            continue
        if not isinstance(ops, dict):
            continue
        shared = [p for p in _as_list(ops.get("parameters")) if isinstance(p, dict)]
        for method in METHODS:
            op = ops.get(method)
            if not isinstance(op, dict):
                continue
            query = set()
            own = [p for p in _as_list(op.get("parameters")) if isinstance(p, dict)]
            for prm in shared + own:
                name = prm.get("name")
                if prm.get("in") == "query" and isinstance(name, str) and name:
                    query.add(name)
            obs = _endpoint(base + path, method.upper(), "openapi")
            obs.data["params"] = sorted(set(obs.data["params"]) | query)
            out.append(obs)
            if len(out) >= MAX_PER_SOURCE:
                return out
    return out


def _from_robots(base: str, timeout: int, http=None,
                 bucket: TokenBucket | None = None) -> list[Observation]:
    """Wrapper de leitura direta (usado nos testes e por quem não tem run)."""
    s1, b1 = _get_paced(base + "/robots.txt", timeout, bucket, http)
    s2, b2 = _get_paced(base + "/sitemap.xml", timeout, bucket, http)
    return _parse_robots(base, s1, b1) + _parse_sitemap(base, s2, b2)


def _from_spec(base: str, timeout: int, http=None,
               bucket: TokenBucket | None = None) -> list[Observation]:
    for path in SPEC_PATHS:
        status, body = _get_paced(base + path, timeout, bucket, http)
        if status != 200:
            continue
        out = _parse_spec_body(base, body)
        if out:
            return out
    return []


def _discover_http(ctx: Context, base: str, bucket: TokenBucket | None, http,
                   evidence: list[dict], errs: list[str]) -> list[Observation]:
    """GET robots, sitemap e os 5 caminhos de spec; grava o cru antes de interpretar."""
    urls = [base + "/robots.txt", base + "/sitemap.xml"] + [base + p for p in SPEC_PATHS]
    records: list[dict] = []
    failures = 0
    for url in urls:
        status, body = _get_paced(url, ctx.limits.timeout, bucket, http)
        if status == 0:
            failures += 1
        records.append({"url": url, "status": status, "bytes": len(body), "body": body})
    payload = "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in records)
    evidence.append(write_evidence(
        ctx, "e1-http-" + _safe_name(base) + ".jsonl", payload, stage=STAGE))
    if failures:
        errs.append(f"http: {failures} pedidos sem resposta em {base}")

    out = _parse_robots(base, records[0]["status"], records[0]["body"])
    out += _parse_sitemap(base, records[1]["status"], records[1]["body"])
    for rec in records[2:]:                 # primeira spec JSON com paths vence
        if rec["status"] != 200 or not rec["body"].lstrip().startswith("{"):
            continue
        got = _parse_spec_body(base, rec["body"])
        if got:
            out += got
            break
    return out


def _ffuf_cmd(ctx: Context, base: str) -> str:
    """ffuf explicitamente GET, com auto-calibração, rate e timeout de pedido.

    Wordlist e saida vivem no diretorio aleatorio do run (umask 077), nunca em
    /tmp/pf-dirs.txt ou /tmp/pf-ffuf.json partilhados por todos os runs.
    """
    out = _remote_ffuf_out()
    return ("ffuf -u " + shlex.quote(base.rstrip("/") + "/FUZZ")
            + " -w " + shlex.quote(_remote_wordlist())
            + " -mc 200,204,301,302,401,403 -ac -X GET -timeout "
            + str(max(1, int(ctx.limits.timeout))) + " -rate "
            + str(max(1, int(ctx.limits.rps))) + " -of json -o "
            + shlex.quote(out) + " >/dev/null 2>&1; cat "
            + shlex.quote(out))


def _from_ffuf(ctx: Context, base: str, bucket: TokenBucket | None = None,
               evidence: list[dict] | None = None) -> tuple[list[Observation], int, str, str]:
    if not _have(ctx, "ffuf"):
        return [], 0, "", "missing"
    try:
        with open(_wordlist_path(), encoding="utf-8") as f:
            words = [w.strip() for w in f if w.strip() and w.strip() != "PFEOF"]
    except OSError:
        return [], 0, "", "sem wordlist"
    if not words:
        return [], 0, "", "wordlist vazia"

    payload = "\n".join(words)
    rc = _upload_wordlist(bucket, payload)
    if rc != 0:
        return [], len(words), "", f"wordlist rc={rc}"

    rc, raw = _tool(bucket, _ffuf_cmd(ctx, base), TIMEOUT_FFUF, egress="target")
    raw = raw[:MAX_RAW]
    if evidence is not None:
        evidence.append(write_evidence(
            ctx, "e1-ffuf-" + _safe_name(base) + ".json", raw, stage=STAGE))
    if rc == 124:
        return [], len(words), raw, "timeout"
    if rc == 125:
        return [], len(words), raw, "erro de execução"
    if rc == 127 or "command not found" in raw:
        return [], len(words), raw, "missing"
    if not raw.strip():
        return [], len(words), raw, ""          # rc=0 sem saída: zero resultados, não erro
    if not raw.strip().startswith("{"):
        return [], len(words), raw, f"rc={rc}"

    try:
        data = json.loads(raw)
    except (ValueError, TypeError):
        return [], len(words), raw, "json inválido"

    apex = _valid_host(ctx.asset.value)
    out: list[Observation] = []
    for r in (data.get("results") if isinstance(data, dict) else None) or []:
        if not isinstance(r, dict):
            continue
        url = str(r.get("url") or "")
        if not url:
            inp = r.get("input")
            fuzz = str(inp.get("FUZZ") or "") if isinstance(inp, dict) else ""
            url = base.rstrip("/") + "/" + fuzz.lstrip("/") if fuzz else ""
        if not url.startswith("http"):
            continue
        if not _in_scope_url(url, base, apex):
            continue
        try:
            status = int(r.get("status") or 0)
        except (TypeError, ValueError):
            status = 0
        out.append(_endpoint(url, "GET", "ffuf", status))
        if len(out) >= MAX_PER_SOURCE:
            break
    return out, len(words), raw, ("" if rc == 0 else f"rc={rc}")


def _cov_missing(res: StageResult, tool: str) -> None:
    if not any(c.tool == tool and c.note == "missing" for c in res.coverage):
        res.coverage.append(Coverage(stage=STAGE, tool=tool, tested=0, note="missing"))


def _merge_endpoint(cur: Observation, new: Observation) -> None:
    a, b = cur.data, new.data
    a["params"] = sorted(set(a.get("params") or []) | set(b.get("params") or []))
    if not a.get("status") and b.get("status"):
        a["status"] = b["status"]
    if a.get("status") != 200 and b.get("status") == 200:
        a["status"] = 200
    sources = {s for s in (str(a.get("source") or "") + "+"
                           + str(b.get("source") or "")).split("+") if s}
    a["source"] = "+".join(sorted(sources))


GAU_CAP = {"quick": 40, "standard": 200, "deep": 800}


def _gau_cmd(ctx: Context, base: str) -> str:
    host = _valid_host(base) or base
    return ("gau --subs " + shlex.quote(host) + " --threads 5 --timeout 20 2>/dev/null")


def _from_gau(ctx: Context, base: str, bucket: TokenBucket | None = None,
              evidence: list[dict] | None = None) -> tuple[list[Observation], list[str], int]:
    """Historico (wayback/commoncrawl/otx): traz os parametros que o crawl de hoje nao tem.

    Um site sem um unico `?param` e um site sem superficie de injectcao — e e quase sempre
    mentira: os parametros existem no historico. Gau e o que transforma "0 params" em trabalho.
    """
    rc, raw = _tool(bucket, _gau_cmd(ctx, base), TIMEOUT_CRAWL, egress="passive")
    raw = raw[:MAX_RAW]
    if evidence is not None:
        evidence.append(write_evidence(
            ctx, "e1-gau-" + _safe_name(base) + ".txt", raw, stage=STAGE))
    if rc == 124:
        return [], [f"gau timeout apos {TIMEOUT_CRAWL}s"], 0
    if rc == 127 or "command not found" in raw:
        return [], ["gau missing"], 0
    apex = _valid_host(ctx.asset.value)
    cap = GAU_CAP.get(str(getattr(ctx.limits, "profile", "") or "standard"), 200)
    seen: set[str] = set()
    out: list[Observation] = []
    lines = 0
    for line in raw.splitlines():
        line = line.strip()
        if not line or "=" not in line:
            continue
        if not line.startswith("http"):
            continue
        lines += 1
        url = _norm(line)
        if not _in_scope_url(url, base, apex):
            continue
        if not urlsplit(url).query:
            continue
        key = urlsplit(url).path + "?" + urlsplit(url).query
        if key in seen:
            continue
        seen.add(key)
        out.append(_endpoint(url, "GET", "gau", 0))
        if len(out) >= cap:
            break
    errs = [] if rc == 0 else ["gau rc=" + str(rc) + ": " + raw.strip()[-160:]]
    return out, errs, lines


GUESS_NOTE = "adivinhados por diferenca de resposta"


def _from_guess(ctx: Context, base: str, seen: list[Observation], bucket: TokenBucket | None,
                http, timeout: int, deadline: float,
                evidence: list[dict] | None = None) -> list[Observation]:
    """Parametros adivinhados (params.py) nos endpoints que o crawl deixou sem query.

    So no perfil deep: cada endpoint custa ~65 pedidos. O que ficar cortado pelo prazo sai
    na cobertura, nao em silencio.
    """
    from .. import params as guess_mod
    profile = str(getattr(ctx.limits, "profile", "standard") or "standard")
    mine = [o for o in seen if str(o.data.get("url") or "").startswith(base)]
    targets = guess_mod.targets(mine, profile)
    out: list[Observation] = []
    if not targets:
        return out

    def fetch(url: str) -> tuple[int, str]:
        return _get_paced(url, timeout, bucket, http)

    found: list[dict] = []
    for url in targets:
        if deadline and time.time() > deadline:
            found.append({"url": url, "cut": "prazo do run"})
            break
        names, detail = guess_mod.discover(url, fetch, deadline=deadline)
        found.append(detail)
        if not names:
            continue
        obs = _endpoint(url, "GET", "guess", int(detail.get("base", {}).get("status") or 0))
        obs.data["params"] = names
        out.append(obs)
    if evidence is not None and found:
        evidence.append(write_evidence(
            ctx, "e1-guess-" + _safe_name(base) + ".json",
            json.dumps(found, ensure_ascii=False, indent=1)[:200_000], stage=STAGE))
    return out


def _from_spa(ctx: Context, base: str, seen: list[Observation], bucket: TokenBucket | None,
              http, timeout: int, deadline: float,
              evidence: list[dict] | None = None) -> list[Observation]:
    """O crawl que o katana nao faz: o DOM final e o bundle de uma SPA.

    Numa SPA o HTML e um `<div id="root">`: as rotas e as chamadas nascem no JavaScript.
    So no perfil deep e so com um browser (cada pagina custa um chrome). A `source` diz de
    onde veio — `spa-dom` (um href que o JS montou) ou `spa-bundle` (um caminho que o
    bundle chama) — porque as duas provas nao valem o mesmo.
    """
    from .. import browser, spa
    profile = str(getattr(ctx.limits, "profile", "standard") or "standard")
    if profile != "deep" or not browser.available():
        return []
    if deadline and time.time() > deadline:
        return []
    out: list[Observation] = []
    try:
        ends, ev = spa.endpoints(base, fetch=lambda u: _get_paced(u, timeout, bucket, http))
    except Exception as e:                              # noqa: BLE001 — sem browser e sem SPA
        ctx.state.setdefault("spa_errors", []).append(repr(e)[:120])
        return []
    known = {str(o.data.get("url") or "") for o in seen}
    for e in ends:
        url = str(e.get("url") or "")
        if not url or url in known:
            continue
        known.add(url)
        out.append(_endpoint(url, "GET", str(e.get("source") or "spa-dom")))
    if evidence is not None:
        evidence.append(write_evidence(ctx, "e1-spa-" + _safe_name(base) + ".json",
                                       json.dumps(ev, ensure_ascii=False, indent=1)[:400_000]))
    return out


def _collect(ctx: Context, res: StageResult, bucket: TokenBucket) -> None:
    sc = ctx.state.get("scope")
    if sc is not None and not scope_mod.method_allowed(sc, "GET"):
        res.coverage.append(Coverage(stage=STAGE, tool="scope",
                                     note="GET fora dos metodos autorizados"))
        return
    bases, e0_ran = _hosts(ctx)
    if not e0_ran:
        res.coverage.append(Coverage(stage=STAGE, tool="e0",
                                     note="sem E0 no contexto: usei só o apex"))
    http = ctx.state.get("http")
    collected: list[Observation] = []
    deadline = float(ctx.state.get("deadline") or 0)

    for base in bases:
        if deadline and time.time() > deadline:
            res.coverage.append(Coverage(stage=STAGE, tool="deadline",
                                         note="prazo do run/janela de autorizacao"))
            break
        try:
            kat: list[Observation] = []
            kerr: list[str] = []
            lines = 0
            have_katana = _have(ctx, "katana")
            if have_katana:
                kat, kerr, lines = _from_katana(ctx, base, bucket, res.evidence)
            missing = (not have_katana) or any(e.endswith(" missing") for e in kerr)
            if missing:
                _cov_missing(res, "katana")
                if _have(ctx, "hakrawler"):
                    kat, kerr, lines = _from_hakrawler(ctx, base, bucket, res.evidence)
                    res.coverage.append(Coverage(stage=STAGE, tool="hakrawler",
                                                 tested=len(kat), note="fallback " + base))
                else:
                    _cov_missing(res, "hakrawler")
            else:
                res.coverage.append(Coverage(stage=STAGE, tool="katana", tested=len(kat),
                                             skipped=max(0, lines - len(kat)),
                                             note="crawl " + base))
            res.errors += [e for e in kerr if not e.endswith(" missing")]
            collected += kat

            # F1: o historico da os parametros que o crawl de hoje nao ve
            if _have(ctx, "gau"):
                hist, herr, hlines = _from_gau(ctx, base, bucket, res.evidence)
                res.coverage.append(Coverage(stage=STAGE, tool="gau", tested=len(hist),
                                             skipped=max(0, hlines - len(hist)),
                                             note="historico com parametros: " + base))
                res.errors += [e for e in herr if not e.endswith(" missing")]
                collected += hist
            else:
                _cov_missing(res, "gau")

            # F1: crawl e historico esgotados, resta adivinhar — com delta que repete.
            deadline = float(ctx.state.get("deadline") or 0)
            guessed = _from_guess(ctx, base, collected, bucket, http, TIMEOUT_GET, deadline,
                                  res.evidence)
            if guessed:
                res.coverage.append(Coverage(
                    stage=STAGE, tool="guess", tested=len(guessed),
                    note="%d endpoints sem query ganharam parametros (%s)"
                         % (len(guessed), GUESS_NOTE)))
            collected += guessed

            spied = _from_spa(ctx, base, collected, bucket, http, TIMEOUT_GET, deadline,
                              res.evidence)
            if spied:
                res.coverage.append(Coverage(
                    stage=STAGE, tool="spa", tested=len(spied),
                    note="%d endpoints que so existem no JavaScript (dom final + bundle)"
                         % len(spied)))
                collected += spied

            extra = _discover_http(ctx, base, bucket, http, res.evidence, res.errors)
            collected += extra
            res.coverage.append(Coverage(stage=STAGE, tool="robots/sitemap/openapi",
                                         tested=len(extra), note=base))

            if _have(ctx, "ffuf"):
                fuz, words, _raw, note = _from_ffuf(ctx, base, bucket, res.evidence)
                if note == "missing":
                    _cov_missing(res, "ffuf")
                elif note:
                    res.coverage.append(Coverage(
                        stage=STAGE, tool="ffuf", tested=words if fuz else 0,
                        note=(f"{len(fuz)} resultados; " if fuz else "") + note))
                    res.errors.append("ffuf: " + note + " em " + base)
                else:
                    res.coverage.append(Coverage(stage=STAGE, tool="ffuf", tested=words,
                                                 note=f"{len(fuz)} resultados em {base}"))
                collected += fuz
            else:
                _cov_missing(res, "ffuf")
        except Exception as e:              # noqa: BLE001 — um host não derruba os outros
            res.errors.append(f"{base}: {repr(e)[:160]}")

    _finalize(ctx, res, collected)


def _finalize(ctx: Context, res: StageResult, collected: list[Observation]) -> None:
    merged: dict[tuple[str, str], Observation] = {}
    static_seen: set[str] = set()
    for obs in collected:
        url = str(obs.data.get("url") or "")
        key = (url, str(obs.data.get("method") or "GET"))
        if _is_static(url):
            static_seen.add(url)
            continue
        cur = merged.get(key)
        if cur is None:
            merged[key] = obs
        else:
            _merge_endpoint(cur, obs)

    endpoints = list(merged.values())
    static_skipped = len(static_seen)
    if len(endpoints) > MAX_ENDPOINTS:
        res.coverage.append(Coverage(stage=STAGE, tool="cap", tested=len(endpoints),
                                     skipped=len(endpoints) - MAX_ENDPOINTS,
                                     note="cortado em " + str(MAX_ENDPOINTS)))
        endpoints = endpoints[:MAX_ENDPOINTS]
    if static_skipped:
        res.coverage.append(Coverage(stage=STAGE, tool="filter", skipped=static_skipped,
                                     note="estáticos filtrados"))

    payload = "".join(json.dumps(e.data, ensure_ascii=False) + "\n" for e in endpoints)
    try:
        res.evidence.append(write_evidence(ctx, "e1-endpoints.jsonl", payload, stage=STAGE))
    except Exception as e:                  # noqa: BLE001 — sem evidência não há endpoint
        res.errors.append("evidência e1-endpoints: " + repr(e)[:160])
        return
    res.observations = endpoints


def run(ctx: Context) -> StageResult:
    t0 = time.time()
    res = StageResult(stage=STAGE)
    if ctx.dry_run:
        res.coverage.append(Coverage(stage=STAGE, tool="dry_run", tested=0,
                                     note="nenhuma ferramenta executada"))
        res.seconds = round(time.time() - t0, 2)
        return res
    try:
        _collect(ctx, res, TokenBucket(ctx.limits.rps))
    except Exception as e:                  # noqa: BLE001 — nunca sobe
        res.errors.append("e1: " + repr(e)[:200])
    res.seconds = round(time.time() - t0, 2)
    return res
