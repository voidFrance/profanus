"""SPA — o crawl que o katana nao faz, e a superficie que so existe no cliente.

O E1 le HTML: numa SPA o HTML e um `<div id="root">` e o resto e JavaScript. Ha duas
superficies que o crawl de HTML perde, e nenhuma precisa de Playwright:

1. as ROTAS que o DOM final contem. O `--dump-dom` do chrome ja corre o JS e devolve a
   arvore montada: os `href` que aparecem la dentro sao ligacoes que o servidor nunca viu.
2. as CHAMADAS que o bundle faz. O `fetch('/api/items?page=1')` vive no `.js`, nao na
   pagina: descarrega-se o bundle (com o transporte do motor) e leem-se os caminhos.

O que nao se faz aqui: observar o XHR em tempo real. Isso exigiria CDP, e para a superficie
(nomes de caminho e parametros) a analise estatica do bundle chega — e nao deixa um chrome
aberto a espera. O que a analise estatica NAO prova e que a chamada acontece; por isso a
fonte vai marcada `spa-*` na evidencia, e o E3 testa-a como testa qualquer outra.
"""
from __future__ import annotations

import re
import urllib.parse

from . import browser

# caminhos que um bundle chama literalmente: fetch("/api/x"), axios.get('/rest/y'), url:"/z"
CALL = re.compile(r"""(?ix)
    (?:fetch|axios\.(?:get|post|put|patch|delete)|\$\.(?:get|post|ajax)|open\(\s*['"]\w+['"]\s*,|
       url\s*:|api\s*:|endpoint\s*:)\s*[,(]?\s*['"]([/][^'"\s<>]{1,200})['"]
""")


# ruido: ficheiros estaticos e caminhos de framework
def _interesting(path: str) -> bool:
    if len(path) < 2 or path.startswith("//"):
        return False
    if re.search(r"\.(js|css|png|jpe?g|svg|woff2?|ico|map|gif|webp)(\?|$)", path, re.I):
        return False
    return True


def api_paths(js: str) -> list[str]:
    """Os caminhos de API que o bundle chama (deduplicados, sem estaticos)."""
    out: list[str] = []
    for m in CALL.finditer(js or ""):
        p = m.group(1).strip()
        if _interesting(p) and p not in out:
            out.append(p)
    return out


def routes(dom: str, base: str) -> list[str]:
    """Os `href` do DOM final, resolvidos contra a base, do mesmo host."""
    host = urllib.parse.urlsplit(base).netloc
    out: list[str] = []
    for m in re.finditer(r"(?i)href\s*=\s*[\"']([^\"'#][^\"']*)[\"']", dom or ""):
        url = urllib.parse.urljoin(base, m.group(1).strip())
        if urllib.parse.urlsplit(url).netloc != host:
            continue
        if not _interesting(urllib.parse.urlsplit(url).path):
            continue
        if url not in out:
            out.append(url)
    return out


def bundles(dom: str, base: str, scope: dict | None = None) -> list[str]:
    """Os `.js` que a pagina carrega, restritos ao mesmo host (e escopo quando ativo)."""
    from . import scope as scope_mod
    sc = scope if scope is not None else scope_mod.active()
    base_host = (urllib.parse.urlsplit(base).hostname or "").lower().rstrip(".")
    out: list[str] = []
    for m in re.finditer(r"(?i)src\s*=\s*[\"']([^\"']+\.js[^\"']*)[\"']", dom or ""):
        url = urllib.parse.urljoin(base, m.group(1).strip())
        parts = urllib.parse.urlsplit(url)
        if parts.scheme.lower() not in ("http", "https"):
            continue
        host = (parts.hostname or "").lower().rstrip(".")
        if not host or (sc is None and host != base_host):
            continue
        if sc is not None and (not scope_mod.host_allowed(sc, host) or not scope_mod.url_allowed(sc, url)):
            continue
        if url not in out:
            out.append(url)
    return out


def endpoints(url: str, fetch=None, max_bundles: int = 3) -> tuple[list[dict], dict]:
    """Carrega `url` num browser e devolve (endpoints, evidencia).

    Cada endpoint: {"url", "params", "source"}. `source` diz de onde veio — `spa-dom`
    (um href do DOM final) ou `spa-bundle` (um caminho que o JS chama) — porque as duas
    provas nao valem o mesmo e o relatorio nao as deve confundir.
    """
    dom, status, secs, err = browser.dom(url)
    ev: dict = {"url": url, "status": status, "seconds": secs, "error": err,
                "dom_bytes": len(dom or ""), "bundles": [], "api": []}
    out: list[dict] = []
    seen: set[str] = set()

    def add(target: str, source: str) -> None:
        if target in seen:
            return
        seen.add(target)
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(target).query,
                                        keep_blank_values=True))
        out.append({"url": target, "params": list(q), "source": source})

    for target in routes(dom, url):
        add(target, "spa-dom")
    js_urls = bundles(dom, url)[:max_bundles]
    if fetch is not None:
        for js in js_urls:
            try:
                _st, body = fetch(js)
                text = body.decode("utf-8", "replace") if isinstance(body, bytes) else str(body)
            except Exception as e:                     # noqa: BLE001 — bundle ilegivel
                ev["bundles"].append({"url": js, "error": repr(e)[:80]})
                continue
            found = api_paths(text)
            ev["bundles"].append({"url": js, "bytes": len(text), "api": found})
            for p in found:
                add(urllib.parse.urljoin(url, p), "spa-bundle")
                ev["api"].append(p)
    return out, ev
