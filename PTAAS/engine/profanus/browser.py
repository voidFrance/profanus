"""Browser — o Chromium headless que transforma JavaScript em prova.

O F1 prova XSS refletido no HTML que o servidor manda. O DOM XSS nao esta no HTML: o
servidor manda a mesma pagina e e o JavaScript do cliente que pega em location.hash e o
escreve num sink. Nenhum pedido HTTP muda; so um browser muda. Por isso a prova aqui nao
e um pedido, e um CALL-BACK: o payload injetado executa e chama o OAST.

O chrome corre de preferencia NO TISME (16 nucleos, 32GB) e nao no portatil de 8GB: um
Chromium headless esquecido come um nucleo para sempre (lancao ja medida nesta maquina).
Cada chamada leva o seu `--user-data-dir` e mata o que criou — o processo, o grupo, e a
pasta. Um browser que fica vivo depois de uma sonda e um bug, nao um detalhe.
"""
from __future__ import annotations

import os
import shlex
import shutil
import subprocess
import tempfile
import time
from urllib.parse import urlsplit

from . import netguard, scope as scope_mod, tisme

BINS = ("google-chrome", "chromium", "chromium-browser", "google-chrome-stable")
REMOTE_BINS = "google-chrome chromium"
FLAGS = ("--headless=new", "--disable-gpu", "--disable-dev-shm-usage",
         "--disable-extensions", "--no-first-run", "--no-default-browser-check",
         "--disable-background-networking", "--disable-sync", "--mute-audio",
         "--run-all-compositor-stages-before-draw")

_CACHE: dict[str, str] = {}


def local_bin() -> str:
    """O primeiro chromium do PATH (string vazia se nao houver)."""
    if "local" not in _CACHE:
        _CACHE["local"] = next((p for name in BINS if (p := shutil.which(name))), "")
    return _CACHE["local"]


def remote_bin() -> str:
    """O chrome do tisme, por ssh (uma vez por processo; o resultado fica em cache)."""
    if "remote" not in _CACHE:
        found = ""
        if not tisme.OFFLINE:
            try:
                rc, raw = tisme.run("for b in %s; do command -v $b && break; done" % REMOTE_BINS,
                                    timeout=25)
                found = (raw or "").strip().splitlines()[0].strip() if raw else ""
            except Exception:                          # noqa: BLE001 — sem browser e resposta
                found = ""
        _CACHE["remote"] = found
    return _CACHE["remote"]


def where() -> str:
    """Onde este run vai correr o browser: 'local', 'tisme' ou '' (nenhum)."""
    mode = (os.environ.get("PROFANUS_CHROME") or "").strip().lower()
    if mode == "local":
        return "local" if local_bin() else ""
    if mode in ("tisme", "ssh", "remote"):
        return "tisme" if remote_bin() else ""
    if local_bin():
        return "local"
    return "tisme" if remote_bin() else ""


def available() -> bool:
    return bool(where())


def _argv(binary: str, url: str, budget_ms: int, profile_dir: str) -> list[str]:
    if url.startswith("-"):
        # Sem isto o chromium le a URL como opcao (injecao de argumentos).
        raise BrowserUnavailable("URL de browser nao pode comecar por '-': " + url[:80])
    return [binary, *FLAGS, "--user-data-dir=" + profile_dir,
            "--virtual-time-budget=%d" % budget_ms, "--dump-dom", url]


def _remote_url(url: str, scope: dict | None = None) -> str:
    """O browser no tisme so navega http(s) dentro do escopo vinculado."""
    if url.startswith("-"):
        raise BrowserUnavailable("URL de browser nao pode comecar por '-': " + url[:80])
    try:
        parts = urlsplit(url)
        port = parts.port or (443 if (parts.scheme or "").lower() == "https" else 80)
    except ValueError as exc:
        raise BrowserUnavailable("URL de browser invalida: " + url[:80]) from exc
    if (parts.scheme or "").lower() not in ("http", "https") or not parts.hostname:
        raise BrowserUnavailable("browser remoto so http/https: " + url[:80])
    sc = scope if scope is not None else scope_mod.active()
    if not scope_mod.method_allowed(sc, "GET"):
        raise BrowserUnavailable("metodo GET fora do scope")
    host = (parts.hostname or "").lower()
    if sc is not None:
        if not scope_mod.host_allowed(sc, host):
            raise BrowserUnavailable("host fora do escopo: " + host)
        if sc.get("ports") and port not in sc["ports"]:
            raise BrowserUnavailable("porta fora do escopo: %d" % port)
        if not scope_mod.url_allowed(sc, url):
            raise BrowserUnavailable("url excluida pelo escopo: " + url[:80])
    bound = netguard.bound()
    if bound is not None:
        if not scope_mod.host_matches(str(bound.get("host") or ""), host):
            raise BrowserUnavailable("host fora do escopo: " + host)
        if bound.get("ports") and port not in bound["ports"]:
            raise BrowserUnavailable("porta fora do escopo: %d" % port)
    # Ponto unico de rede: valida (e, com bind, fixa o IP) antes de o chrome navegar.
    netguard.assert_public_url(url)
    return url


class BrowserUnavailable(Exception):
    """O sandbox ou o isolamento de rede do browser nao esta disponivel: o estagio falha.

    Nunca ha fallback para um chromium sem sandbox nem para um chromium com rede aberta.
    """


def _bwrap_prefix(profile_dir: str, share_net: bool, fixture_dir: str = "",
                  binary: str = "") -> list[str]:
    """Isolamento do chromium local: binds minimos de runtime (sem `--ro-bind / /`),
    sem rede propria (salvo `share_net`, so para o laboratorio em loopback), uid nao-root."""
    bwrap = shutil.which("bwrap")
    if not bwrap:
        raise BrowserUnavailable("bwrap indisponivel: sem isolamento nao ha browser local")
    argv = [bwrap, "--unshare-user", "--uid", "1000", "--gid", "1000", "--unshare-pid",
            "--unshare-ipc", "--unshare-uts", "--die-with-parent",
            "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp"]
    # Binds minimos de sistema para o Chromium arrancar sem expor o home/etc do host.
    for path in ("/usr", "/lib", "/lib64", "/bin", "/sbin", "/etc/ssl",
                 "/etc/ca-certificates", "/etc/fonts", "/etc/alternatives",
                 "/etc/resolv.conf", "/etc/hosts", "/etc/nsswitch.conf", "/etc/ld.so.cache"):
        if os.path.exists(path):
            argv += ["--ro-bind", path, path]
    if binary:
        bdir = os.path.dirname(os.path.realpath(binary))
        if bdir and not any(bdir == p or bdir.startswith(p + "/")
                            for p in ("/usr", "/lib", "/lib64", "/bin", "/sbin")):
            argv += ["--ro-bind", bdir, bdir]
    if fixture_dir:                                    # o /tmp novo esconderia as fixtures
        argv += ["--ro-bind", fixture_dir, fixture_dir]
    argv += ["--bind", profile_dir, profile_dir, "--setenv", "HOME", profile_dir]
    if not share_net:
        argv.insert(1, "--unshare-net")
    return argv


def local_argv(binary: str, url: str, budget_ms: int, profile_dir: str,
               scope: dict | None = None) -> list[str]:
    """argv do chromium local: dentro de `bwrap --unshare-net`, so contra file:/data:.

    O unico http(s) local e o laboratorio em loopback, e so SEM escopo vinculado (bench e
    testes; num run com escopo nao ha chromium local); qualquer outro URL e recusado.
    `file:`/`data:` so existem sem escopo ativo nem bind.
    """
    if url.startswith("-"):
        raise BrowserUnavailable("URL de browser nao pode comecar por '-': " + url[:80])
    parts = urlsplit(url)
    scheme = (parts.scheme or "").lower()
    sc = scope if scope is not None else scope_mod.active()
    if scheme in ("http", "https") and not scope_mod.method_allowed(sc, "GET"):
        raise BrowserUnavailable("metodo GET fora do scope")
    if sc is not None and not scope_mod.url_allowed(sc, url):
        raise BrowserUnavailable("url excluida pelo escopo: " + url[:80])
    bound = netguard.bound() is not None
    has_scope = bound or (sc is not None)
    fixture_dir = ""
    if scheme in ("file", "data"):
        if has_scope:
            raise BrowserUnavailable("file:/data: so sem escopo ativo: " + url[:80])
        share = False
        if scheme == "file":
            fixture_dir = os.path.dirname(parts.path) or ""
            if not os.path.isdir(fixture_dir):
                fixture_dir = ""
    elif (scheme in ("http", "https") and not has_scope
          and (parts.hostname or "") in ("127.0.0.1", "localhost", "::1")):
        share = True
    else:
        raise BrowserUnavailable("chromium local so corre contra file:/data: (ou o lab em "
                                 "loopback sem escopo): " + url[:80])
    return _bwrap_prefix(profile_dir, share, fixture_dir, binary) + _argv(binary, url, budget_ms, profile_dir)


def dom(url: str, timeout: int = 30, budget_ms: int = 3000,
        scope: dict | None = None) -> tuple[str, int, float, str]:
    """Carrega `url` num Chromium e devolve (dom, status, segundos, erro).

    status: 200 quando o browser correu e devolveu DOM, 0 quando nao correu. E um sinal do
    BROWSER, nao do alvo — o status do alvo nao existe quando quem o pede e o JavaScript.
    """
    sc = scope if scope is not None else scope_mod.active()
    mode = where()
    if not mode:
        return "", 0, 0.0, "sem browser (nem local nem no tisme)"
    profile_dir = tempfile.mkdtemp(prefix="profanus-chrome-")
    t0 = time.monotonic()
    try:
        if mode == "local":
            argv = local_argv(local_bin(), url, budget_ms, profile_dir, sc)
            proc = subprocess.run(argv, capture_output=True, timeout=timeout,
                                  start_new_session=True)
            out = proc.stdout.decode("utf-8", "replace")
            err = proc.stderr.decode("utf-8", "replace")[-400:]
            code = proc.returncode
        else:
            # No tisme: um `timeout` do lado de la mata o chrome mesmo que o ssh caia —
            # senao o processo fica orfao a queimar um nucleo para sempre.
            _remote_url(url, sc)
            cmd = ("umask 077; d=$(mktemp -d /tmp/profanus-chrome-XXXXXX); "
                   "trap 'rm -rf -- \"$d\"' EXIT; "
                   "timeout -s KILL %d %s --user-data-dir=\"$d\" --virtual-time-budget=%d --dump-dom %s"
                   % (int(timeout),
                      " ".join(shlex.quote(a) for a in (remote_bin(), *FLAGS)),
                      int(budget_ms),
                      shlex.quote(url)))
            rc, raw = tisme.run(cmd, timeout=timeout + 15, egress="target")
            out = raw or ""
            err = ""
            code = 0 if out.strip() else 1
    except subprocess.TimeoutExpired as e:
        out = (e.stdout or b"").decode("utf-8", "replace") if isinstance(e.stdout, bytes) else ""
        err = "timeout depois de %ds" % timeout
        code = 124
    except (BrowserUnavailable, tisme.EgressUnavailable):
        raise                                          # sem sandbox/cerco o estagio falha
    except Exception as e:                             # noqa: BLE001
        out, err, code = "", repr(e)[:160], 1
    finally:
        # O chrome deixa filhos (zygote, gpu) que sobrevivem ao pai: matam-se pelo perfil,
        # que so este run usou. Sem isto, cada sonda deixa um nucleo a arder.
        try:
            subprocess.run(["pkill", "-f", profile_dir], capture_output=True, timeout=15)
        except Exception:                              # noqa: BLE001
            pass
        shutil.rmtree(profile_dir, ignore_errors=True)
    secs = round(time.monotonic() - t0, 2)
    ok = bool(out.strip()) and "<html" in out.lower()
    return out, (200 if ok else 0), secs, ("" if ok else (err or "sem DOM (codigo %s)" % code))


def kill_strays(timeout: int = 20, prefix: str = "") -> int:
    """Mata chromes orfaos com o prefixo especificado (ex.: do proprio run)."""
    pat = prefix.strip() or "profanus-chrome-"
    killed = 0
    try:
        p = subprocess.run(["pkill", "-f", pat], capture_output=True, timeout=timeout)
        killed += 0 if p.returncode else 1
    except Exception:                                  # noqa: BLE001
        pass
    if prefix and where() == "tisme" and not tisme.OFFLINE:
        try:
            tisme.run("pkill -f " + shlex.quote(pat) + " >/dev/null 2>&1; true", timeout=timeout)
            killed += 1
        except Exception:                              # noqa: BLE001
            pass
    return killed
