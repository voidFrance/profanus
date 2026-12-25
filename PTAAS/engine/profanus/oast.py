"""OAST — o call-back com token unico que prova SSRF, XXE e injecao de comando.

Um SSRF cego nao devolve nada no corpo: a prova e o servidor do alvo a bater-nos a porta.
O `interactsh-client` corre no tisme (e o unico host com as ferramentas), escreve as
interaccoes em JSON Lines; aqui leem-se por ssh e procuram-se as que trazem o nosso token.

Token = subdominio unico (`pf<hex>`), nao a sessao. Assim cada unidade tem a sua prova,
e o E4 pode reexecuta-la: manda o pedido outra vez e exige que o contador SUBA. Um hit
que ja estava no ficheiro nao prova nada — so a subida prova que o alvo voltou a chamar.
"""
from __future__ import annotations

import json
import re
import secrets
import shlex
import time

from . import tisme

DOMAIN_RE = re.compile(r"[a-z0-9]{20,}\.oast\.(pro|fun|site|online|me|live)")


class Oast:
    """Sessao interactsh no tisme, com tokens por unidade e leitura incremental."""

    def __init__(self, poll: int = 2, wait_default: float = 20.0) -> None:
        self.poll = poll
        self.wait_default = wait_default
        self.domain = ""
        self.log = ""
        self.out = ""
        self.run = ""
        self._hits: list[dict] = []
        self._seen: set[str] = set()
        self.errors: list[str] = []

    # --- ciclo de vida -----------------------------------------------------
    def alive(self) -> bool:
        return bool(self.domain)

    def start(self, timeout: int = 90) -> str:
        """Sobe o cliente destacado do ssh e le o dominio que ele registou."""
        if self.domain:
            return self.domain
        if tisme.OFFLINE:
            return ""
        tag = secrets.token_hex(8)
        self.dir = "/tmp/profanus-oast-%s" % tag
        self.log = self.dir + "/oast.log"
        self.out = self.dir + "/oast.jsonl"
        self.run = "oast-" + tag[:8]
        client = "interactsh-client -json -o {out} -pi {pi}".format(out=shlex.quote(self.out),
                                                                    pi=int(self.poll))
        # O wrapper fica vivo enquanto o cliente viver (as regras de rede vao com ele);
        # `stop` pede-lhe que pare o scope e apaga o diretorio 0700.
        cmd = ("umask 077; rm -rf -- {d}; mkdir -m 0700 -p {d}; "
               "setsid nohup {wrapped} > {log} 2>&1 < /dev/null & sleep 9; "
               "grep -oE '{re}' {log} | head -1; tail -n 3 {log}").format(
                   d=shlex.quote(self.dir), log=shlex.quote(self.log),
                   wrapped=tisme.wrapped(client, "passive", run=self.run),
                   re=DOMAIN_RE.pattern)
        try:
            rc, raw = tisme.run(cmd, timeout=timeout)
        except Exception as e:                       # noqa: BLE001 — sem OAST o scan continua
            self.errors.append("start: " + repr(e)[:100])
            return ""
        m = DOMAIN_RE.search(raw or "")
        self.domain = m.group(0) if m else ""
        if not self.domain and tisme._egress_missing(rc, raw or ""):
            raise tisme.EgressUnavailable("interactsh sem profanus-egress: " + (raw or "")[-160:].strip())
        if not self.domain:
            self.errors.append("start: sem dominio no log (%s)" % ((raw or "")[-160:].strip(),))
        return self.domain

    def stop(self) -> None:
        if not self.log or tisme.OFFLINE:
            return
        cleanup = "rm -rf -- " + shlex.quote(getattr(self, "dir", "")) if getattr(self, "dir", "") else "true"
        try:
            tisme.run(tisme.stop_cmd(self.run) + " >/dev/null 2>&1; " + cleanup + " >/dev/null 2>&1; true",
                      timeout=30)
        except Exception:                            # noqa: BLE001
            pass

    def __enter__(self) -> "Oast":
        self.start()
        return self

    def __exit__(self, *exc) -> None:
        self.stop()

    # --- tokens ------------------------------------------------------------
    def token(self) -> str:
        """Um subdominio unico por unidade: `pf` + 10 hex."""
        return "pf" + secrets.token_hex(5)

    def url(self, token: str, scheme: str = "http", path: str = "/profanus") -> str:
        if not self.domain:
            return ""
        return "%s://%s.%s%s" % (scheme, token, self.domain, path)

    def host(self, token: str) -> str:
        return (token + "." + self.domain) if self.domain else ""

    # --- leitura -----------------------------------------------------------
    def _pull(self, timeout: int = 40) -> list[dict]:
        """Le o ficheiro remoto e devolve so as interaccoes novas desde a ultima leitura."""
        if not self.out or tisme.OFFLINE:
            return []
        try:
            rc, raw = tisme.run("cat %s 2>/dev/null | tail -200" % shlex.quote(self.out),
                                timeout=timeout)
        except Exception as e:                       # noqa: BLE001
            self.errors.append("pull: " + repr(e)[:100])
            return []
        fresh: list[dict] = []
        for line in (raw or "").splitlines():
            line = line.strip()
            if not line.startswith("{"):
                continue
            try:
                j = json.loads(line)
            except ValueError:
                continue
            key = "|".join(str(j.get(k, "")) for k in ("full-id", "timestamp", "protocol",
                                                        "remote-address"))
            if key in self._seen:
                continue
            self._seen.add(key)
            self._hits.append(j)
            fresh.append(j)
        return fresh

    def hits(self, token: str = "") -> list[dict]:
        self._pull()
        if not token:
            return list(self._hits)
        return [h for h in self._hits if token in str(h.get("full-id", ""))]

    def count(self, token: str) -> int:
        return len(self.hits(token))

    def wait_for(self, token: str, want: int = 1, seconds: float | None = None) -> list[dict]:
        """Espera ate `want` hits para o token; devolve o que houver no fim."""
        limit = time.monotonic() + float(seconds if seconds is not None else self.wait_default)
        hits = self.hits(token)
        while len(hits) < want and time.monotonic() < limit:
            time.sleep(self.poll)
            hits = self.hits(token)
        return hits

    def callbacks(self) -> list[dict]:
        """Todos os call-backs, no formato que o portao `oast` do E4 espera."""
        out = []
        for h in self.hits():
            out.append({"full-id": h.get("full-id"), "unique-id": h.get("unique-id"),
                        "protocol": h.get("protocol"),
                        "remote-address": h.get("remote-address"),
                        "timestamp": h.get("timestamp")})
        return out

    def refresh(self) -> None:
        """Puxa o que houver agora (o E4 chama antes do portao oast)."""
        self._pull()
