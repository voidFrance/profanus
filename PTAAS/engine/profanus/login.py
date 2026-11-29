"""Login com JavaScript e TOTP — entrar onde o `urllib` nao entra.

Duas coisas que um login de gente faz e um POST de robot nao:

1. **o formulario e JavaScript.** A pagina le o que lhe derem, monta o POST e so depois
   mostra a area privada. Um `curl` ao /login so ve o formulario. Aqui o browser corre a
   pagina, e a prova e o DOM final: contem o marcador da conta?
2. **o segundo fator.** Com `totp_secret` (base32, como o Google Authenticator), o codigo
   TOTP gera-se aqui — HMAC-SHA1, 30 s, 6 digitos, stdlib pura, sem dependencia nenhuma.

O testemunho e `kind="browser"` com o verifier de sempre, e o controlo e a mesma pagina
sem credenciais (que tem de NAO mostrar o marcador). O E4 ja reexecuta testemunhos de
browser com o `driver` do run (F3).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import struct
import time
import urllib.parse

from . import browser
from .contract import Witness


def _b32(secret: str) -> bytes:
    s = (secret or "").strip().replace(" ", "").upper()
    s += "=" * (-len(s) % 8)
    return base64.b32decode(s)


def totp(secret: str, at: float | None = None, digits: int = 6, period: int = 30) -> str:
    """O codigo de 6 digitos do instante `at` (por omissao, agora). RFC 6238."""
    counter = int((at if at is not None else time.time()) // period)
    mac = hmac.new(_b32(secret), struct.pack(">Q", counter), hashlib.sha1).digest()
    off = mac[-1] & 0x0F
    code = (struct.unpack(">I", mac[off:off + 4])[0] & 0x7FFFFFFF) % (10 ** digits)
    return str(code).zfill(digits)


def login_fragment(user: str, password: str, totp_secret: str = "", at: float | None = None) -> str:
    """O fragmento que a pagina de login do alvo le: `#u=..&p=..&t=..` (o codigo se houver)."""
    q = {"u": user, "p": password}
    if totp_secret:
        q["t"] = totp(totp_secret, at)
    return "#" + urllib.parse.urlencode(q)


def login_url(url: str, user: str, password: str, totp_secret: str = "",
              at: float | None = None) -> str:
    base = url.split("#", 1)[0]
    return base + login_fragment(user, password, totp_secret, at)


def _template(url: str, user: str, password: str) -> str:
    """O URL do login com `{totp}` literal no lugar do codigo (o `urlencode` fugia-o)."""
    base = url.split("#", 1)[0]
    return (base + "#u=" + urllib.parse.quote(user, safe="")
            + "&p=" + urllib.parse.quote(password, safe="") + "&t={totp}")


def browser_login(url: str, user: str, password: str, marker: str,
                  totp_secret: str = "", samples: int = 2) -> tuple[bool, str, Witness]:
    """Entra pelo browser e devolve (ok, dom, testemunho).

    `ok` so e verdade quando o DOM final contem o marcador — a mesma regra do resto do motor:
    sem marcador nao ha prova de que se entrou. O controlo e a pagina sem credenciais.
    """
    dom, status, _secs, err = browser.dom(login_url(url, user, password, totp_secret))
    ok = bool(status) and marker in (dom or "")
    # O codigo TOTP NAO vai cozido no testemunho: um codigo dura 30 s e um servidor a serio
    # recusa-o repetido. O testemunho leva `{totp}` e o segredo, e quem o reexecuta gera um
    # codigo novo de cada vez — senao o replay prova o contrario do que o achado diz.
    exp: dict = {"contains": marker, "status": 200}
    if totp_secret:
        exp["totp_secret"] = totp_secret
    w = Witness(kind="browser", verifier="body_contains",
                request={"method": "GET", "url": _template(url, user, password)
                         if totp_secret else login_url(url, user, password)},
                expect=exp,
                control={"request": {"method": "GET", "url": url.split("#", 1)[0]},
                         "expect": {"contains": marker, "status": 200}},
                samples=samples,
                note="login pelo browser" + (" com TOTP" if totp_secret else ""))
    return ok, (dom if ok else (err or "sem marcador no DOM")), w
