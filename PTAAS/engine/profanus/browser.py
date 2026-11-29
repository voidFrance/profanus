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

from . import tisme

BINS = ("google-chrome", "chromium", "chromium-browser", "google-chrome-stable")
REMOTE_BINS = "google-chrome chromium"
FLAGS = ("--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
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
    return [binary, *FLAGS, "--user-data-dir=" + profile_dir,
            "--virtual-time-budget=%d" % budget_ms, "--dump-dom", url]


def dom(url: str, timeout: int = 30, budget_ms: int = 3000) -> tuple[str, int, float, str]:
    """Carrega `url` num Chromium e devolve (dom, status, segundos, erro).

    status: 200 quando o browser correu e devolveu DOM, 0 quando nao correu. E um sinal do
    BROWSER, nao do alvo — o status do alvo nao existe quando quem o pede e o JavaScript.
    """
    mode = where()
    if not mode:
        return "", 0, 0.0, "sem browser (nem local nem no tisme)"
    profile_dir = tempfile.mkdtemp(prefix="profanus-chrome-")
    t0 = time.monotonic()
    try:
        if mode == "local":
            argv = _argv(local_bin(), url, budget_ms, profile_dir)
            proc = subprocess.run(argv, capture_output=True, timeout=timeout,
                                  start_new_session=True)
            out = proc.stdout.decode("utf-8", "replace")
            err = proc.stderr.decode("utf-8", "replace")[-400:]
            code = proc.returncode
        else:
            # No tisme: um `timeout` do lado de la mata o chrome mesmo que o ssh caia —
            # senao o processo fica orfao a queimar um nucleo para sempre.
            inner = " ".join(shlex.quote(a) for a in _argv(remote_bin(), url, budget_ms,
                                                           profile_dir))
            cmd = ("timeout -s KILL %d %s; rm -rf %s" % (int(timeout), inner,
                                                          shlex.quote(profile_dir)))
            rc, raw = tisme.run(cmd, timeout=timeout + 15)
            out = raw or ""
            err = ""
            code = 0 if out.strip() else 1
    except subprocess.TimeoutExpired as e:
        out = (e.stdout or b"").decode("utf-8", "replace") if isinstance(e.stdout, bytes) else ""
        err = "timeout depois de %ds" % timeout
        code = 124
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


def kill_strays(timeout: int = 20) -> int:
    """Mata chromes orfaos com o nosso prefixo de perfil. Devolve quantos matou."""
    killed = 0
    try:
        p = subprocess.run(["pkill", "-f", "profanus-chrome-"], capture_output=True, timeout=timeout)
        killed += 0 if p.returncode else 1
    except Exception:                                  # noqa: BLE001
        pass
    if where() == "tisme" and not tisme.OFFLINE:
        try:
            tisme.run("pkill -f profanus-chrome- >/dev/null 2>&1; true", timeout=timeout)
            killed += 1
        except Exception:                              # noqa: BLE001
            pass
    return killed
