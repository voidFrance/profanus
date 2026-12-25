"""Acesso ao host que tem as ferramentas (tisme) por ssh. Um sítio só para isto.

Modo offline (fixtures): `enable_offline()` troca o ssh por respostas gravadas em
`engine/fixtures/offline/`. É o modo usado nos testes e no run de demonstração; o ssh
continua a ser o caminho de produção e só corre quando explicitamente pedido.
"""
from __future__ import annotations

import os
import re
import secrets
import shlex
import subprocess

from . import netguard

HOST = "tisme"
EGRESS_BIN = "/usr/local/sbin/profanus-egress"
EGRESS_CLASSES = ("target", "passive", "none")
EGRESS_SETUP_RC = 78          # o wrapper nao conseguiu montar o cerco (nft/cgroup/uid)
PATH_PREFIX = "export PATH=$HOME/go/bin:$HOME/.local/bin:/usr/local/bin:$PATH;"
_FIXTURES = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                          "..", "fixtures", "offline"))
OFFLINE = False
_RUN_ID = ""


class EgressUnavailable(Exception):
    """O cerco de rede do tisme (profanus-egress) nao esta la ou nao arma. Fecha, nunca contorna."""


def set_run_id(run_id: str) -> None:
    """Identificador do run no wrapper (`--run`): [A-Za-z0-9._-]{1,48}."""
    global _RUN_ID
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,48}", str(run_id or "")):
        raise ValueError("run id invalido para o wrapper de egress")
    _RUN_ID = str(run_id)


def run_id() -> str:
    global _RUN_ID
    if not _RUN_ID:
        _RUN_ID = "r" + secrets.token_hex(6)
    return _RUN_ID


def _hostport(ip: str, port: int) -> str:
    return ("[%s]:%d" % (ip, port)) if ":" in ip else ("%s:%d" % (ip, port))


def wrapped(cmd: "str | list[str]", egress: str, run: str = "") -> str:
    """O comando remoto completo. `target`/`passive` passam pelo wrapper de root; cada
    elemento do argv do wrapper e `shlex.quote`d e o comando do chamador vai como UM
    argumento de `sh -c` — nada do que o alvo escreveu chega a ser sintaxe de shell.

    Sem `bind()` nao ha IPs verificados: levanta EgressUnavailable (o motor fecha).
    """
    if egress not in EGRESS_CLASSES:
        raise ValueError("egress desconhecido: %r" % (egress,))
    inner = cmd if isinstance(cmd, str) else " ".join(shlex.quote(str(a)) for a in cmd)
    if egress == "none":
        return inner
    rid = run or run_id()
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,48}", rid):
        raise ValueError("run id invalido para o wrapper de egress")
    state = netguard.bound()
    if state is None or not state["ips"]:
        raise EgressUnavailable("sem escopo vinculado: %s nao corre sem IPs verificados" % egress)
    argv = ["sudo", "-n", EGRESS_BIN, "--run", rid, "--class", egress]
    if egress == "target":
        # Sem fallback para 80/443: o wrapper so sabe impor essas portas, e um scope
        # com 8443 nao autoriza varrer 80/443 no lugar. Fecha em vez de alargar.
        scope_ports = [int(p) for p in state["ports"]]
        bad = [p for p in scope_ports if p not in (80, 443)]
        if bad:
            raise EgressUnavailable(
                "portas fora de 80/443 no escopo: %s" % ",".join(str(p) for p in bad))
        if not scope_ports:
            raise EgressUnavailable("escopo sem portas para egress target")
        ports = list(dict.fromkeys(scope_ports))
        argv += ["--allow", ",".join(_hostport(ip, p) for ip in state["ips"] for p in ports)]
    else:
        argv += ["--deny", ",".join(state["ips"])]
    argv += ["--", "env", 'PATH="$PATH"', "sh", "-c", inner]
    # `PATH="$PATH"` tem de expandir no shell remoto: so esse elemento fica sem aspas.
    parts = [a if a == 'PATH="$PATH"' else shlex.quote(a) for a in argv]
    return " ".join(parts)


def wrap(cmd: "str | list[str]", egress: str, run: str = "") -> str:
    """`wrapped` com o PATH do tisme: o que o ssh executa."""
    return PATH_PREFIX + " " + wrapped(cmd, egress, run)


def stop_cmd(run: str) -> str:
    """Pede ao wrapper que pare o scope de `run` (sessoes longas, ex. interactsh)."""
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,48}", run or ""):
        raise ValueError("run id invalido para o wrapper de egress")
    return "sudo -n %s --stop --run %s" % (EGRESS_BIN, shlex.quote(run))


def _egress_missing(rc: int, out: str) -> bool:
    low = (out or "").lower()
    if rc == EGRESS_SETUP_RC:
        return True
    if "sudo: a password is required" in low or "sudo: a terminal is required" in low:
        return True
    if "is not in the sudoers" in low or "may not run sudo" in low:
        return True
    return rc == 127 and ("profanus-egress" in low or "sudo" in low)




_SHELL_PLUMBING = frozenset({
    "printf", "echo", "command", "sh", "bash", "env", "timeout",
    "cat", "head", "tail", "awk", "sed", "grep", "sort", "uniq",
    "tr", "wc", "true", "false", "{", "(", "export",
})
_SEGMENT_SEPS = frozenset({"|", "||", "&&", ";"})
_ENV_ASSIGN_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def _tokenize_shell(texto: str) -> list[str]:
    try:
        lex = shlex.shlex(texto, posix=True, punctuation_chars=";|&")
        lex.whitespace_split = True
        return list(lex)
    except ValueError:
        return re.split(r"(\|\||&&|[|;])|\s+", texto)


def _extract_tool_name(texto: str) -> str:
    """Extrai o primeiro executavel real de um comando/pipeline, ignorando plumbing."""
    if not texto or re.match(r"^\s*command\s+-v\b", texto):
        return ""
    tokens = [t for t in _tokenize_shell(texto) if t]
    segments: list[list[str]] = []
    cur: list[str] = []
    for tok in tokens:
        if tok in _SEGMENT_SEPS:
            if cur:
                segments.append(cur)
                cur = []
        else:
            cur.append(tok)
    if cur:
        segments.append(cur)

    for seg in segments:
        i = 0
        while i < len(seg):
            tok = seg[i]
            if tok in ("{", "("):
                i += 1
                continue
            if _ENV_ASSIGN_RE.match(tok):
                i += 1
                continue
            base = tok.rsplit("/", 1)[-1]
            if base == "env":
                i += 1
                while i < len(seg) and (seg[i].startswith("-") or _ENV_ASSIGN_RE.match(seg[i])):
                    i += 1
                continue
            if base == "timeout":
                i += 1
                while i < len(seg) and seg[i].startswith("-"):
                    i += 2 if seg[i] in ("-k", "-s", "--kill-after", "--signal") else 1
                if i < len(seg):  # duracao do timeout
                    i += 1
                continue
            if base == "sudo":
                i += 1
                while i < len(seg) and seg[i].startswith("-"):
                    i += 1
                continue
            if base in _SHELL_PLUMBING:
                break
            return base
    return ""


def _note_step(cmd) -> None:
    """Diz ao progresso ao vivo qual ferramenta esta a correr agora."""
    try:
        from . import progress as live
        if isinstance(cmd, (list, tuple)):
            texto = " ".join(str(a) for a in cmd)
        else:
            texto = " ".join(str(cmd).split())
        nome = _extract_tool_name(texto)
        if not nome:
            return
        live.step(nome, texto[:120])
    except Exception:                                # noqa: BLE001 — progresso e extra
        pass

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


MAX_OUTPUT_BYTES = 8 * 1024 * 1024


def _run_bounded(argv: list[str], timeout: int) -> tuple[int, str]:
    """Executa subprocesso capturando stdout+stderr com teto de bytes (evita OOM)."""
    import threading
    proc = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    chunks: list[bytes] = []
    total = 0
    lock = threading.Lock()
    truncated = False

    def _drain(stream) -> None:
        nonlocal total, truncated
        while True:
            try:
                data = stream.read(65536)
            except ValueError:
                break
            if not data:
                break
            with lock:
                rem = MAX_OUTPUT_BYTES - total
                if rem > 0:
                    chunks.append(data[:rem])
                    total += min(len(data), rem)
                if len(data) > rem:
                    truncated = True

    t1 = threading.Thread(target=_drain, args=(proc.stdout,), daemon=True)
    t2 = threading.Thread(target=_drain, args=(proc.stderr,), daemon=True)
    t1.start(); t2.start()
    try:
        rc = proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()
        raise
    finally:
        t1.join(timeout=5)
        t2.join(timeout=5)
        for stream in (proc.stdout, proc.stderr):
            if stream is not None:
                try:
                    stream.close()
                except OSError:
                    pass
    out = b"".join(chunks).decode("utf-8", "replace")
    if truncated:
        out += "\n...[output truncado em %d bytes]" % MAX_OUTPUT_BYTES
    return rc, out


def run(cmd: "str | list[str]", timeout: int = 600, sudo: bool = False,
        egress: str = "none") -> tuple[int, str]:
    """Corre cmd no tisme. Devolve (rc, stdout+stderr). Em offline, lê a fixture.

    `egress`: "target" (so os IPs verificados, 80/443), "passive" (so 443 publico, nunca o
    alvo) ou "none" (nao toca a rede: `command -v`, ler ficheiros). target/passive correm
    dentro de profanus-egress; se ele falta -> EgressUnavailable, nunca sem cerco.
    """
    if OFFLINE:
        return _offline_run(cmd if isinstance(cmd, str) else " ".join(map(str, cmd)))
    if egress != "none" and sudo:
        raise ValueError("sudo e egress nao se combinam")
    full = wrap(cmd, egress)
    if sudo:
        full = PATH_PREFIX + " sudo -n " + wrapped(cmd, "none")
    if egress in ("target", "passive"):
        _note_step(cmd)
    rc, out = _run_bounded(["ssh", "-o", "BatchMode=yes", HOST, full], timeout=timeout)
    if egress != "none" and _egress_missing(rc, out):
        raise EgressUnavailable("profanus-egress indisponivel no tisme (rc=%d): %s"
                                % (rc, out.strip()[-160:]))
    return rc, out


def have(tool: str) -> bool:
    if OFFLINE:
        return tool in {"httpx", "subfinder", "katana", "ffuf", "nuclei", "dalfox",
                        "sqlmap", "interactsh-client", "syft", "osv-scanner",
                        "trufflehog", "naabu"}
    rc, _ = run("command -v " + shlex.quote(tool) + " >/dev/null", timeout=60)
    return rc == 0


VERSION_FLAGS: dict[str, str] = {
    "dalfox": "version",
    "ffuf": "-V",
    "gau": "--version",
    "syft": "version",
    "osv-scanner": "--version",
    "sqlmap": "--version",
    "trufflehog": "--version",
}

_ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
_CLI_ERROR_RE = re.compile(
    r"^(?:error:|usage:)"
    r"|unknown (?:shorthand )?flag"
    r"|flag provided but not defined"
    r"|unrecognized (?:option|arguments?)"
    r"|invalid option",
    re.IGNORECASE,
)


def version(tool: str) -> str:
    """Presença + versão best-effort: a presença manda, a versão é um extra.

    Muitas ferramentas (httpx, dnsx, katana, interactsh-client) têm um banner cuja
    primeira linha é vazia e imprimem códigos ANSI; outras (ffuf, dalfox, gau, syft)
    usam flags próprias em vez de `-version`. Ler a 1ª linha como sinal de presença
    desligava estágios inteiros em silêncio.
    """
    if OFFLINE:
        return "fixture" if have(tool) else "missing"
    flag = VERSION_FLAGS.get(os.path.basename(tool), "-version")
    quoted = shlex.quote(tool)
    rc, out = run(
        "command -v " + quoted + " >/dev/null && { " + quoted + " " + shlex.quote(flag) + " 2>&1 || true; }",
        timeout=60,
    )
    if rc != 0:
        return "missing"
    clean = _ANSI_RE.sub("", out or "")
    raw_lines = [ln.strip() for ln in clean.splitlines() if ln.strip()]
    had_error = any(_CLI_ERROR_RE.search(ln) for ln in raw_lines)
    lines = [ln for ln in raw_lines if not _CLI_ERROR_RE.search(ln)]
    for ln in lines:                                  # a linha que diz a versão, se houver
        if "version" in ln.lower() or re.search(r"v?\d+\.\d+", ln):
            return ln[:120]
    if had_error or not lines:
        return "present"
    return lines[0][:120]
