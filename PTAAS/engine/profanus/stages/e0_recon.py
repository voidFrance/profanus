"""E0 — recon passivo: subdomínios -> hosts -> tecnologia. Só observações, nenhum achado.

Regras (W06):
- só leitura: subfinder/dnsx/tlsx não escrevem no alvo e o httpx faz GET. Nenhum
  POST/PUT/PATCH/DELETE é enviado.
- todo o tráfego passa por um único TokenBucket (>= 1/rps entre chamadas), não há `sleep`
  espalhado.
- `tisme.run` é sempre chamado com `timeout=` explícito e através de `_tool`, que contém
  `TimeoutExpired`/`OSError` e devolve rc próprio em vez de subir exceção.
- a saída crua de cada ferramenta é escrita em `ctx.evidence_path(...)` antes de ser
  interpretada; sem evidência não há observação.
- ferramenta ausente -> `Coverage(note="missing")`.

Paridade de ferramentas usadas por E0 (com fixture / sem fixture / ausente):
| ferramenta | com fixture                     | sem fixture                  | ausente                    |
|------------|---------------------------------|------------------------------|----------------------------|
| subfinder  | nomes -> alvos                  | Coverage tested=0            | Coverage note="missing"    |
| tlsx       | SANs em escopo -> alvos         | Coverage tested=0            | Coverage note="missing"    |
| dnsx       | host -> IP (fallback do httpx)  | Coverage tested=0            | Coverage note="missing"    |
| httpx      | hosts + componentes + JSONL cru | 0 hosts, Coverage tested=0   | Coverage note="missing"    |

`naabu` (port scan) fica de fora de propósito: o W06 limita E0/E1 a leitura
(GET/HEAD/OPTIONS) e 5 req/s, e um top-100 connect scan não cabe nessa regra.
"""
from __future__ import annotations

import json
import re
import shlex
import subprocess
import threading
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit

from .. import scope as scope_mod, tisme
from ..contract import Context, Coverage, Observation, StageResult, write_evidence

STAGE = "e0"

MAX_TARGETS = 1000
MAX_TECH_PER_HOST = 64
MAX_TECH_LEN = 120
MAX_LINE = 8_000_000
MAX_RAW = 8_000_000
NEAR_EXPIRY_DAYS = 30

TIMEOUT_SUBFINDER = 60
TIMEOUT_TLSX = 60
TIMEOUT_DNSX = 60
TIMEOUT_HTTPX = 300

_VER_COLON = re.compile(r"^(?P<name>[^:]{1,40}?):(?P<ver>\d[\w.\-+]*)$")
_VER_TRAIL = re.compile(r"^(?P<name>[A-Za-z][\w .+/\-]{0,39}?)\s+(?P<ver>\d+(?:\.\d+)+[\w.\-+]*)$")
_HOSTNAME = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9.\-]{0,251}[A-Za-z0-9])?$")
_DNSX_RESP = re.compile(r"^(?P<host>[A-Za-z0-9._\-]+)\s+\[(?P<ips>[^\]]*)\]")


class TokenBucket:
    """Ritmo único do estágio: um token por `1/rps` segundos, com margem de 5 ms.

    A primeira chamada é imediata; as seguintes esperam o token. Não é usado `sleep`
    fora daqui. `rps<=0` cai para 5 (o default do contrato).
    """

    def __init__(self, rps: float):
        try:
            rate = float(rps)
        except (TypeError, ValueError):
            rate = 5.0
        self.rps = rate if rate > 0 else 5.0
        self._tokens = 1.0
        self._last = time.monotonic()
        self._lock = threading.Lock()

    def take(self) -> float:
        with self._lock:
            now = time.monotonic()
            self._tokens = min(1.0, self._tokens + (now - self._last) * self.rps)
            self._last = now
            if self._tokens >= 1.0:
                self._tokens -= 1.0
                return 0.0
            wait = (1.0 - self._tokens) / self.rps
            time.sleep(wait + 0.005)
            self._last = time.monotonic()
            self._tokens = 0.0
            return wait + 0.005


def _have(ctx: Context, tool: str) -> bool:
    """Ferramenta disponível: usa o mapa do CLI quando existe, senão pergunta ao tisme."""
    tools = ctx.state.get("tools")
    if isinstance(tools, dict) and tool in tools:
        return str(tools.get(tool) or "") not in ("", "missing")
    try:
        return bool(tisme.have(tool))
    except Exception:                       # ssh em baixo não pode matar o estágio
        return False


def _tool(bucket: TokenBucket | None, cmd: str, timeout: int,
          egress: str = "none") -> tuple[int, str]:
    """Uma chamada ao tisme, sempre com timeout e nunca a subir exceção."""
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
    return int(rc), (out or "")[:MAX_RAW]


def split_tech(entry: str) -> tuple[str, str]:
    """'Nginx:1.21.6' ou 'nginx 1.21.6' -> ('nginx', '1.21.6'); 'Caddy' -> ('Caddy', '')."""
    s = (entry or "").strip()
    if not s:
        return "", ""
    m = _VER_COLON.match(s) or _VER_TRAIL.match(s)
    if m:
        name = m.group("name").strip()
        if name:
            return name, m.group("ver").strip()
    return s, ""


def _valid_host(value: object) -> str:
    s = str(value or "").strip().lower().rstrip(".")
    if not s or len(s) > 253:
        return ""
    if "://" in s:
        try:
            s = (urlsplit(s).hostname or "").lower()
        except ValueError:
            return ""
    if s.count(":") == 1:                    # host:port -> host
        s = s.rsplit(":", 1)[0]
    if not s or not _HOSTNAME.match(s):
        return ""
    return s


def _in_scope(host: str, apex: str) -> bool:
    if not apex:
        return True
    return host == apex or host.endswith("." + apex)


def _issuer(tls: dict) -> str:
    """Nome legível da CA: a organização, quando existe, senão o CN."""
    org = tls.get("issuer_org")
    if isinstance(org, list) and org:
        return ", ".join(str(o) for o in org if o)
    cn = str(tls.get("issuer_cn") or "")
    if cn:
        return cn
    dn = str(tls.get("issuer_dn") or "")
    for part in dn.split(","):
        part = part.strip()
        if part.startswith("O="):
            return part[2:]
    return dn


def _first_ip(d: dict) -> str:
    ip = str(d.get("host_ip") or "").strip()
    if ip:
        return ip
    a = d.get("a")
    if isinstance(a, list) and a and isinstance(a[0], str):
        return a[0]
    return ""


def _near_expiry(not_after: object) -> bool:
    try:
        dt = datetime.fromisoformat(str(not_after).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return (dt - datetime.now(timezone.utc)).total_seconds() <= NEAR_EXPIRY_DAYS * 86400
    except (TypeError, ValueError):
        return False


def _tls_info(raw: object) -> dict:
    tls = raw if isinstance(raw, dict) else {}
    not_after = str(tls.get("not_after") or "")
    return {
        "issuer": _issuer(tls),
        "not_after": not_after,
        "near_expiry": _near_expiry(not_after),
        "version": str(tls.get("tls_version") or ""),
        "wildcard": bool(tls.get("wildcard_certificate")),
    }


def _clean_tech(raw: object) -> list[str]:
    out: list[str] = []
    if not isinstance(raw, list):
        return out
    for item in raw:
        s = str(item).strip()
        if not s or len(s) > MAX_TECH_LEN:
            continue
        out.append(s)
        if len(out) >= MAX_TECH_PER_HOST:
            break
    return out


def _dedupe(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        if item and item not in seen:
            seen.add(item)
            out.append(item)
    return out


def _subdomains(ctx: Context, bucket: TokenBucket, cov: list[Coverage],
                errs: list[str], evidence: list[dict]) -> list[str]:
    if ctx.dry_run or ctx.asset.kind != "domain":
        cov.append(Coverage(stage=STAGE, tool="subfinder", tested=0, note="skipped: not a domain"))
        return []
    if not _have(ctx, "subfinder"):
        cov.append(Coverage(stage=STAGE, tool="subfinder", tested=0, note="missing"))
        return []

    cmd = ("subfinder -d " + shlex.quote(ctx.asset.value) + " -all -silent -timeout "
           + str(max(1, int(ctx.limits.timeout))))
    rc, out = _tool(bucket, cmd, TIMEOUT_SUBFINDER, egress="passive")
    evidence.append(write_evidence(ctx, "e0-subfinder.txt", out, stage=STAGE))
    if rc == 124:
        errs.append(f"subfinder timeout após {TIMEOUT_SUBFINDER}s")
        cov.append(Coverage(stage=STAGE, tool="subfinder", tested=0, note="timeout"))
        return []
    if rc == 125:
        errs.append("subfinder: " + out.strip()[:200])
        cov.append(Coverage(stage=STAGE, tool="subfinder", tested=0, note="erro de execução"))
        return []
    if rc != 0:
        errs.append(f"subfinder rc={rc}: {out.strip()[-200:]}")

    names: list[str] = []
    truncated = skipped = 0
    apex = _valid_host(ctx.asset.value) or ctx.asset.value.strip().lower()
    for line in out.splitlines():
        s = line.strip().lower().rstrip(".")
        host = _valid_host(s)
        if not host or " " in s:
            continue
        # subfinder e passivo e devolve nomes de fontes de terceiros: so o apex e
        # subdominios dele sao do ativo autorizado; o resto nao vira alvo nem observacao.
        if not _in_scope(host, apex):
            skipped += 1
            continue
        if host in names:
            continue
        if len(names) >= MAX_TARGETS:
            truncated += 1
            continue
        names.append(host)
    note = "passivo"
    if skipped:
        note += f"; {skipped} fora de escopo"
    if truncated:
        note += f"; {truncated} cortados"
    cov.append(Coverage(stage=STAGE, tool="subfinder", tested=len(names),
                        skipped=skipped + truncated, note=note))
    return names


def _tls_sans(ctx: Context, targets: list[str], bucket: TokenBucket, cov: list[Coverage],
              errs: list[str], evidence: list[dict]) -> list[str]:
    if not targets:
        cov.append(Coverage(stage=STAGE, tool="tlsx", tested=0, note="sem alvos"))
        return []
    if not _have(ctx, "tlsx"):
        cov.append(Coverage(stage=STAGE, tool="tlsx", tested=0, note="missing"))
        return []

    feed = "\n".join(targets) + "\n"
    cmd = ("printf '%s' " + shlex.quote(feed) + " | tlsx -san -silent -timeout "
           + str(max(1, int(ctx.limits.timeout))))
    rc, out = _tool(bucket, cmd, TIMEOUT_TLSX, egress="target")
    evidence.append(write_evidence(ctx, "e0-tlsx.txt", out, stage=STAGE))
    if rc == 124:
        errs.append(f"tlsx timeout após {TIMEOUT_TLSX}s")
        cov.append(Coverage(stage=STAGE, tool="tlsx", tested=0, note="timeout"))
        return []
    if rc == 125:
        errs.append("tlsx: " + out.strip()[:200])
        cov.append(Coverage(stage=STAGE, tool="tlsx", tested=0, note="erro de execução"))
        return []
    if rc != 0:
        errs.append(f"tlsx rc={rc}: {out.strip()[-200:]}")

    apex = _valid_host(ctx.asset.value)
    sans: list[str] = []
    skipped = truncated = 0
    for line in out.splitlines():
        s = line.strip().lower().rstrip(".")
        if s.startswith("*."):
            s = s[2:]
        host = _valid_host(s)
        if not host:
            continue
        if not _in_scope(host, apex):
            skipped += 1
            continue
        if host in sans:
            continue
        if len(sans) >= MAX_TARGETS:
            truncated += 1
            continue
        sans.append(host)
    note = "SANs em escopo" + (f"; {truncated} cortados" if truncated else "")
    cov.append(Coverage(stage=STAGE, tool="tlsx", tested=len(sans),
                        skipped=skipped + truncated, note=note))
    return sans


def _resolve(ctx: Context, targets: list[str], bucket: TokenBucket, cov: list[Coverage],
             errs: list[str], evidence: list[dict]) -> dict[str, str]:
    if not targets:
        cov.append(Coverage(stage=STAGE, tool="dnsx", tested=0, note="sem alvos"))
        return {}
    if not _have(ctx, "dnsx"):
        cov.append(Coverage(stage=STAGE, tool="dnsx", tested=0, note="missing"))
        return {}

    feed = "\n".join(targets) + "\n"
    cmd = ("printf '%s' " + shlex.quote(feed) + " | dnsx -a -resp -silent -timeout "
           + str(max(1, int(ctx.limits.timeout))))
    rc, out = _tool(bucket, cmd, TIMEOUT_DNSX, egress="passive")
    evidence.append(write_evidence(ctx, "e0-dnsx.txt", out, stage=STAGE))
    if rc == 124:
        errs.append(f"dnsx timeout após {TIMEOUT_DNSX}s")
        cov.append(Coverage(stage=STAGE, tool="dnsx", tested=0, note="timeout"))
        return {}
    if rc == 125:
        errs.append("dnsx: " + out.strip()[:200])
        cov.append(Coverage(stage=STAGE, tool="dnsx", tested=0, note="erro de execução"))
        return {}
    if rc != 0:
        errs.append(f"dnsx rc={rc}: {out.strip()[-200:]}")

    resolved: dict[str, str] = {}
    for line in out.splitlines():
        s = line.strip()
        m = _DNSX_RESP.match(s)
        if m:
            host = _valid_host(m.group("host"))
            ips = m.group("ips")
        else:
            parts = s.split()
            host = _valid_host(parts[0]) if parts else ""
            ips = parts[1] if len(parts) > 1 else ""
        if not host:
            continue
        ip = next((p.strip() for p in re.split(r"[,\s]+", ips) if p.strip()), "")
        if ip and host not in resolved:
            resolved[host] = ip
    cov.append(Coverage(stage=STAGE, tool="dnsx", tested=len(resolved), note="A records"))
    return resolved


def _merge_host(cur: Observation, new: Observation) -> None:
    a, b = cur.data, new.data
    if b.get("status") == 200 or not a.get("status"):
        a["status"] = b.get("status") or a.get("status")
    for key in ("ip", "title", "cdn", "webserver"):
        if not a.get(key):
            a[key] = b.get(key, "")
    if b.get("tls", {}).get("not_after") and not a.get("tls", {}).get("not_after"):
        a["tls"] = b["tls"]
    tech = a.setdefault("tech", [])
    for entry in b.get("tech", []):
        if entry not in tech:
            tech.append(entry)


def _parse_httpx(out: str, resolved: dict[str, str]) -> tuple[list[Observation], int, int]:
    by_host: dict[str, Observation] = {}
    order: list[str] = []
    corrupt = dups = 0
    for raw_line in out.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if len(line) > MAX_LINE or not line.startswith("{"):
            corrupt += 1
            continue
        try:
            d = json.loads(line)
        except (ValueError, TypeError):
            corrupt += 1
            continue
        if not isinstance(d, dict):
            corrupt += 1
            continue
        host = _valid_host(d.get("host") or d.get("input") or "")
        if not host:
            corrupt += 1
            continue
        try:
            status = int(d.get("status_code") or 0)
        except (TypeError, ValueError):
            status = 0
        obs = Observation(
            stage=STAGE, tool="httpx", target=host, kind="host",
            data={
                "host": host,
                "ip": _first_ip(d) or resolved.get(host, ""),
                "ports": [],
                "status": status,
                "title": str(d.get("title") or "")[:200],
                "tech": _clean_tech(d.get("tech")),
                "cdn": str(d.get("cdn_name") or "")[:80],
                "tls": _tls_info(d.get("tls")),
                "webserver": str(d.get("webserver") or "")[:80],
            },
        )
        if host in by_host:
            dups += 1
            _merge_host(by_host[host], obs)
        else:
            by_host[host] = obs
            order.append(host)
    return [by_host[h] for h in order], corrupt, dups


def _httpx(ctx: Context, targets: list[str], resolved: dict[str, str], bucket: TokenBucket,
           cov: list[Coverage], errs: list[str], evidence: list[dict]) -> list[Observation]:
    if not targets:
        cov.append(Coverage(stage=STAGE, tool="httpx", tested=0, note="sem alvos"))
        return []
    if not _have(ctx, "httpx"):
        cov.append(Coverage(stage=STAGE, tool="httpx", tested=0, note="missing"))
        return []

    feed = "\n".join(targets) + "\n"
    cmd = (
        "printf '%s' " + shlex.quote(feed) + " | httpx -silent -json -status-code -title "
        "-tech-detect -cdn -tls-grab -timeout " + str(max(1, int(ctx.limits.timeout)))
        + " -rl " + str(max(1, int(ctx.limits.rps)))
    )
    rc, out = _tool(bucket, cmd, TIMEOUT_HTTPX, egress="target")
    evidence.append(write_evidence(ctx, "e0-httpx.jsonl", out, stage=STAGE))

    if rc == 124:
        errs.append(f"httpx timeout após {TIMEOUT_HTTPX}s")
        cov.append(Coverage(stage=STAGE, tool="httpx", tested=0, note="timeout"))
        return []
    if rc == 125:
        errs.append("httpx: " + out.strip()[:200])
        cov.append(Coverage(stage=STAGE, tool="httpx", tested=0, note="erro de execução"))
        return []
    if rc != 0:
        errs.append(f"httpx rc={rc}: {out.strip()[-200:]}")

    hosts, corrupt, dups = _parse_httpx(out, resolved)
    note = "jsonl"
    if dups:
        note += f"; {dups} duplicados fundidos"
    if corrupt:
        note += f"; {corrupt} linhas ilegiveis"
    cov.append(Coverage(stage=STAGE, tool="httpx", tested=len(hosts), skipped=corrupt, note=note))
    return hosts


def _components(hosts: list[Observation]) -> list[Observation]:
    """Componentes só dos hosts que sobreviveram ao cap; dedupe por nome+versão."""
    seen: set[tuple[str, str]] = set()
    out: list[Observation] = []
    for obs in hosts:
        host = obs.data.get("host", "")
        for entry in obs.data.get("tech", []):
            name, version = split_tech(entry)
            if not name:
                continue
            name = name[:80]
            key = (name.lower(), version)
            if key in seen:
                continue
            seen.add(key)
            out.append(Observation(
                stage=STAGE, tool="httpx", target=host, kind="component",
                data={"name": name, "version": version, "via": "header",
                      "ecosystem": "", "host": host},
            ))
    return out


def run(ctx: Context) -> StageResult:
    t0 = time.time()
    cov: list[Coverage] = []
    if ctx.dry_run:
        cov.append(Coverage(stage=STAGE, tool="dry_run", tested=0,
                            note="nenhuma ferramenta executada"))
        return StageResult(stage=STAGE, coverage=cov, seconds=round(time.time() - t0, 2))
    sc = ctx.state.get("scope")
    if sc is not None and not scope_mod.method_allowed(sc, "GET"):
        cov.append(Coverage(stage=STAGE, tool="scope",
                            note="GET fora dos metodos autorizados"))
        return StageResult(stage=STAGE, coverage=cov, seconds=round(time.time() - t0, 2))
    errs: list[str] = []
    evidence: list[dict] = []
    hosts: list[Observation] = []
    kept: list[Observation] = []
    components: list[Observation] = []
    deadline = float(ctx.state.get("deadline") or 0)

    def _cut() -> StageResult:
        cov.append(Coverage(stage=STAGE, tool="deadline",
                            note="prazo do run/janela de autorizacao"))
        return StageResult(stage=STAGE, observations=kept + components, coverage=cov,
                           errors=errs, seconds=round(time.time() - t0, 2),
                           evidence=evidence)

    try:
        bucket = TokenBucket(ctx.limits.rps)
        apex = _valid_host(ctx.asset.value) or ctx.asset.value.strip().lower()
        if deadline and time.time() > deadline:
            return _cut()
        subs = _subdomains(ctx, bucket, cov, errs, evidence)
        targets = _dedupe(([apex] if apex else []) + subs)
        if len(targets) > MAX_TARGETS:
            cov.append(Coverage(stage=STAGE, tool="targets_max", tested=MAX_TARGETS,
                                skipped=len(targets) - MAX_TARGETS,
                                note=f"cortado em {MAX_TARGETS}"))
            targets = targets[:MAX_TARGETS]

        if deadline and time.time() > deadline:
            return _cut()
        sans = _tls_sans(ctx, targets, bucket, cov, errs, evidence)
        if sans:
            merged = _dedupe(targets + sans)
            if len(merged) > MAX_TARGETS:
                cov.append(Coverage(stage=STAGE, tool="targets_max", tested=MAX_TARGETS,
                                    skipped=len(merged) - MAX_TARGETS,
                                    note=f"cortado em {MAX_TARGETS} (SANs)"))
                merged = merged[:MAX_TARGETS]
            targets = merged

        if deadline and time.time() > deadline:
            return _cut()
        resolved = _resolve(ctx, targets, bucket, cov, errs, evidence)
        if deadline and time.time() > deadline:
            return _cut()
        hosts = _httpx(ctx, targets, resolved, bucket, cov, errs, evidence)

        hosts.sort(key=lambda o: (0 if o.data.get("host") == apex else 1,
                                  0 if o.data.get("status") == 200 else 1,
                                  o.data.get("host", "")))
        cap = max(0, int(ctx.limits.hosts_max))
        cut = max(0, len(hosts) - cap)
        kept = hosts[:cap]
        if cut:
            cov.append(Coverage(stage=STAGE, tool="hosts_max", tested=len(kept), skipped=cut,
                                note=f"cortado em {cap}"))
        components = _components(kept)
    except Exception as e:                  # noqa: BLE001 — nunca sobe
        errs.append("e0: " + repr(e)[:200])

    return StageResult(stage=STAGE, observations=kept + components, coverage=cov,
                       errors=errs, seconds=round(time.time() - t0, 2), evidence=evidence)
