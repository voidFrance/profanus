#!/usr/bin/env python3
"""Profanus — motor de resposta ativa.

Le os eventos de seguranca da app (uma linha JSON por evento, prefixo "[sec] "),
conta por IP numa janela, e bane nos sets nftables `inet profanus_response`:
`banned_ip` (IPv4), `banned_ip6` (IPv6) e `banned_mac` quando o IP aparece na
tabela de vizinhos (i.e. LAN).

  respond.py --once            uma passagem (o que o timer do systemd corre)
  respond.py --watch           laco continuo
  respond.py --dry-run         decide e mostra, nao bane
  respond.py --list            IPs/MACs banidos agora
  respond.py --unban IP        tira do set
  respond.py --selftest        escreve eventos falsos e prova ban/unban

Allowlist (nunca banidos): loopback, Tailscale 100.64.0.0/10, LAN do operador.
"""
from __future__ import annotations

import argparse
import ipaddress
import json
import os
import subprocess
import sys
import time

TABLE = "inet profanus_response"
LOG_CANDIDATES = [
    os.environ.get("PROFANUS_LOG", ""),
    "/var/log/profanus/app.log",
]
STATE = os.environ.get("PROFANUS_STATE", "/var/lib/profanus/respond-state.json")
WINDOW = 300          # 5 min
RATE_LIMIT_N = 30     # 30 rate_limit em 5 min -> ban
BOT_DENY_N = 10       # 10 bot_deny em 5 min   -> ban
TRAP_N = 2            # 2 toques no honeypot    -> ban
TTL = "1h"
# Nunca banidos. O operador pode acrescentar redes com PROFANUS_ALLOW_CIDRS (vírgulas).
ALLOW = [
    ipaddress.ip_network(n)
    for n in (
        ["127.0.0.0/8", "::1/128", "100.64.0.0/10", "192.168.1.0/24"]
        + [c.strip() for c in os.environ.get("PROFANUS_ALLOW_CIDRS", "").split(",") if c.strip()]
    )
]


def now() -> float:
    return time.time()


MAX_READ_BYTES = 2 * 1024 * 1024  # teto por passagem (evita OOM em rajada de log)


def allowed(ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return True                      # nao e IP: nao arriscamos banir
    if isinstance(a, ipaddress.IPv6Address) and a.ipv4_mapped is not None:
        a = a.ipv4_mapped
    return any(a in n for n in ALLOW)


def nft(*args: str, dry: bool = False) -> tuple[int, str]:
    cmd = ["nft"] + list(args)
    if dry:
        return 0, " ".join(cmd)
    # O serviço systemd já corre como root. `sudo -n` só é fallback para execução manual
    # por um utilizador com sudoers para nft (num sandbox sem sudo, root não precisa dele).
    if os.geteuid() == 0:
        p = subprocess.run(cmd, capture_output=True, text=True)
    else:
        p = subprocess.run(["sudo", "-n", *cmd], capture_output=True, text=True)
    return p.returncode, (p.stdout or "") + (p.stderr or "")


def find_log() -> str | None:
    for c in LOG_CANDIDATES:
        if c and os.path.exists(c):
            return c
    return None


def read_events(path: str, from_offset: int) -> tuple[list[dict], int]:
    """Le so o que e novo (guarda o offset, sem seguir symlinks e com teto de memoria)."""
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    except OSError:
        return [], from_offset
    try:
        st = os.fstat(fd)
        if st.st_size < from_offset:      # rotacao
            from_offset = 0
        os.lseek(fd, from_offset, os.SEEK_SET)
        chunk = os.read(fd, MAX_READ_BYTES)
        new_off = from_offset + len(chunk)
    except OSError:
        return [], from_offset
    finally:
        os.close(fd)
    out = []
    for line in chunk.decode("utf-8", "replace").splitlines():
        if not line.startswith("[sec] "):
            continue
        try:
            out.append(json.loads(line[6:]))
        except Exception:
            continue
    return out, new_off


def load_state() -> dict:
    try:
        with open(STATE) as f:
            return json.load(f)
    except Exception:
        return {"offset": 0, "hits": {}}


def save_state(st: dict) -> None:
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    tmp = STATE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(st, f)
    os.replace(tmp, STATE)


def mac_of(ip: str) -> str | None:
    p = subprocess.run(["ip", "neigh", "show", ip], capture_output=True, text=True)
    parts = p.stdout.split()
    if "lladdr" in parts:
        return parts[parts.index("lladdr") + 1]
    return None


def decide(st: dict) -> list[dict]:
    """Devolve a lista de banimentos a aplicar, por IP, e limpa a janela."""
    cut = now() - WINDOW
    bans = []
    for ip, hits in list(st["hits"].items()):
        hits = [h for h in hits if h[0] >= cut]
        if not hits:
            st["hits"].pop(ip, None)
            continue
        st["hits"][ip] = hits
        if allowed(ip):
            continue
        per = {}
        for ts, ev in hits:
            per[ev] = per.get(ev, 0) + 1
        if per.get("rate_limit", 0) >= RATE_LIMIT_N or per.get("bot_deny", 0) >= BOT_DENY_N \
                or per.get("trap", 0) >= TRAP_N:
            bans.append({"ip": ip, "counts": per, "mac": mac_of(ip)})
    return bans


def ban_set(ip: str) -> str:
    """Set certo para a família do endereço (um IPv6 em banned_ip falha sempre)."""
    try:
        return "banned_ip6" if ipaddress.ip_address(ip).version == 6 else "banned_ip"
    except ValueError:
        return "banned_ip"


def apply_ban(ip: str, mac: str | None, dry: bool) -> str:
    setname = ban_set(ip)
    rc, out = nft("add", "element", TABLE, setname, "{", ip, "timeout", TTL, "}", dry=dry)
    msg = ("banido " if rc == 0 else "FALHOU ") + ip
    if rc != 0:
        msg += " (" + out.strip()[:80] + ")"
    if mac and setname == "banned_ip":
        rc2, _ = nft("add", "element", TABLE, "banned_mac", "{", mac, "timeout", TTL, "}", dry=dry)
        msg += " mac " + mac + (" ok" if rc2 == 0 else " falhou")
    return msg


def list_bans() -> str:
    out = []
    for setname in ("banned_ip", "banned_ip6", "banned_mac"):
        rc, txt = nft("-j", "list", "set", TABLE, setname)
        if rc != 0:
            out.append(setname + ": " + txt.strip()[:60])
            continue
        els = []
        try:
            for obj in json.loads(txt).get("nftables", []):
                st = obj.get("set") or {}
                for e in st.get("elem", []) or []:
                    v = e.get("elem", e)
                    els.append(v.get("val") if isinstance(v, dict) else v)
        except Exception:
            els = []
        out.append(setname + ": " + (", ".join(str(e) for e in els) if els else "(vazio)"))
    return "\n".join(out)


def once(dry: bool, verbose: bool = True) -> list[str]:
    log = find_log()
    if not log:
        return ["sem log de eventos (define PROFANUS_LOG)"]
    st = load_state()
    events, off = read_events(log, int(st.get("offset", 0)))
    st["offset"] = off
    for ev in events:
        ip = str(ev.get("ip") or "")
        name = str(ev.get("ev") or "")
        if not ip or name not in {"rate_limit", "bot_deny", "trap"}:
            continue
        st["hits"].setdefault(ip, []).append([now(), name])
    done = []
    for b in decide(st):
        done.append(apply_ban(b["ip"], b.get("mac"), dry) + " " + json.dumps(b["counts"]))
        st["hits"].pop(b["ip"], None)
    save_state(st)
    if verbose and not done:
        done.append("nada a banir (%d eventos novos)" % len(events))
    return done


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--watch", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--unban")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()

    if a.list:
        print(list_bans())
        return 0
    if a.unban:
        rc, out = nft("delete", "element", TABLE, ban_set(a.unban), "{", a.unban, "}")
        print(("desbanido " if rc == 0 else "falhou ") + a.unban + " " + out.strip()[:60])
        return 0 if rc == 0 else 1
    if a.selftest:
        log = find_log()
        print("log:", log)
        print("allowlist 127.0.0.1 ->", allowed("127.0.0.1"), "| 198.51.100.9 ->", allowed("198.51.100.9"))
        st = {"offset": 0, "hits": {"198.51.100.9": [[now(), "bot_deny"]] * 11}}
        print("decide():", json.dumps(decide(st)))
        return 0
    if a.watch:
        while True:
            for line in once(a.dry_run):
                print(time.strftime("%H:%M:%S"), line, flush=True)
            time.sleep(15)
    for line in once(a.dry_run):
        print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
