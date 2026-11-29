"""Acesso ao host que tem as ferramentas (tisme) por ssh. Um sítio só para isto.

Modo offline (fixtures): `enable_offline()` troca o ssh por respostas gravadas em
`engine/fixtures/offline/`. É o modo usado nos testes e no run de demonstração; o ssh
continua a ser o caminho de produção e só corre quando explicitamente pedido.
"""
from __future__ import annotations

import os
import re
import shlex
import subprocess

HOST = "tisme"
PATH_PREFIX = "export PATH=$HOME/go/bin:$HOME/.local/bin:/usr/local/bin:$PATH;"
_FIXTURES = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                          "..", "fixtures", "offline"))
OFFLINE = False


def enable_offline(path: str | None = None) -> None:
    global OFFLINE, _FIXTURES
    OFFLINE = True
    if path:
        _FIXTURES = path


def disable_offline() -> None:
    global OFFLINE
    OFFLINE = False


def fixtures_dir() -> str:
    return _FIXTURES


def _fixture(name: str) -> str:
    path = os.path.join(_FIXTURES, name)
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def _offline_run(cmd: str) -> tuple[int, str]:
    """Responde às ferramentas do pipeline com as gravações do exemplo.pt."""
    if cmd.startswith("printf") and "httpx" in cmd:
        return 0, _fixture("e0-httpx.jsonl")
    if "subfinder" in cmd:
        return 0, _fixture("e0-subfinder.txt")
    if "katana" in cmd:
        return 0, _fixture("e1-katana.jsonl")
    if cmd.startswith("cat > ") or "PFEOF" in cmd:
        return 0, ""
    if "ffuf" in cmd:
        return 0, _fixture("e1-ffuf.json")
    if "nuclei" in cmd:
        return 0, _fixture("e3-nuclei.jsonl")
    if "syft" in cmd or "osv-scanner" in cmd:
        return 0, _fixture("e2-sbom.json")
    return 0, ""


def run(cmd: str, timeout: int = 600, sudo: bool = False) -> tuple[int, str]:
    """Corre cmd no tisme. Devolve (rc, stdout+stderr). Em offline, lê a fixture."""
    if OFFLINE:
        return _offline_run(cmd)
    full = PATH_PREFIX + " " + ("sudo -n " if sudo else "") + cmd
    p = subprocess.run(["ssh", "-o", "BatchMode=yes", HOST, full],
                       capture_output=True, text=True, timeout=timeout)
    return p.returncode, (p.stdout or "") + (p.stderr or "")


def have(tool: str) -> bool:
    if OFFLINE:
        return tool in {"httpx", "subfinder", "katana", "ffuf", "nuclei", "dalfox",
                        "sqlmap", "interactsh-client", "syft", "osv-scanner",
                        "trufflehog", "naabu"}
    rc, _ = run("command -v " + shlex.quote(tool) + " >/dev/null", timeout=60)
    return rc == 0


def version(tool: str) -> str:
    """Presença + versão best-effort: a presença manda, a versão é um extra.

    Muitas ferramentas (httpx, dnsx, katana, interactsh-client) têm um banner cuja
    primeira linha é vazia; outras (ffuf, dalfox) não aceitam `-version` e saem != 0.
    Ler a 1ª linha como sinal de presença desligava estágios inteiros em silêncio.
    """
    if OFFLINE:
        return "fixture" if have(tool) else "missing"
    quoted = shlex.quote(tool)
    rc, out = run("command -v " + quoted + " >/dev/null && { " + quoted + " -version 2>&1 || true; }",
                  timeout=60)
    if rc != 0:
        return "missing"
    lines = [ln.strip() for ln in (out or "").splitlines() if ln.strip()]
    for ln in lines:                                  # a linha que diz a versão, se houver
        if "version" in ln.lower() or re.search(r"v?\d+\.\d+", ln):
            return ln[:120]
    return lines[0][:120] if lines else "present"
