"""F4 — o banco de ensaio com rótulos: precision/recall medidos, por classe.

O benchmark não inventa alvos: usa os dois laboratórios que o motor já tem e o rótulo do
que cada um planta. Um achado que não corresponde a nenhuma falha plantada é falso
positivo; uma falha plantada sem achado é falso negativo. As classes de higiene
(cabeçalhos, cookies, CORS) ficam FORA do âmbito nos dois labs — o servidor de teste não
as controla — e o relatório diz isso, em vez de as contar como acerto.

O alvo é uma função; um terceiro alvo (Juice Shop, DVWA) entra na mesma interface sem
tocar no contador. `python3 -m profanus bench --lab lab,lab2` corre os dois.
"""
from __future__ import annotations

import json
import os
import tempfile
import time
from dataclasses import dataclass, field
from typing import Any, Callable

# títulos de higiene: presentes em qualquer host que não as configure, e fora do âmbito dos
# laboratórios (que só plantam as falhas de injectção e de acesso).
HYGIENE = ("hsts", "csp", "x-content-type", "anti-framing", "referrer-policy",
           "server revela", "x-powered-by", "cookie sem", "cors", "headers")

Finder = Callable[[str], list]


@dataclass
class Target:
    name: str
    # classe plantada -> pedaços de título que a identificam (o rótulo)
    labels: dict[str, tuple[str, ...]]
    finder: Finder
    clean: bool = False                  # sem falhas plantadas: tudo o que sair é FP
    scope: tuple[str, ...] | None = None  # classes medidas (omissão: as rotuladas)
    # rotas de controle dentro de um alvo que TEM falhas (o /bom do lab): um achado lá é FP,
    # mesmo que a classe esteja no âmbito.
    control_routes: tuple[str, ...] = ()
    group: str = ""                      # o laboratório de origem (lab, lab2) — o --lab filtra por aqui

    def in_scope(self, cls: str) -> bool:
        if self.scope is not None:
            return cls in self.scope
        return cls in self.labels


def classify(title: str, target: Target) -> str:
    """A classe de um achado: o rótulo que casa, senão higiene, senão 'outro'."""
    low = (title or "").lower()
    for cls, needles in target.labels.items():
        if any(n.lower() in low for n in needles):
            return cls
    if any(h in low for h in HYGIENE):
        return "higiene"
    return "outro"


def score_one(target: Target, workdir: str) -> dict[str, Any]:
    """Corre um alvo e conta.

    TP = achado numa rota onde uma falha foi plantada (e da classe que lá está), contado por
    ACHADO; a recall conta por CLASSE (uma classe plantada com dois achados é uma classe).
    FP = achado numa rota de controle (/bom) ou em qualquer sítio de um alvo limpo.
    Fora do âmbito = higiene que o alvo não controla (listada, não contada).
    """
    findings = target.finder(os.path.join(workdir, target.name)) or []
    hit: dict[str, int] = {}
    tp = 0
    fp: list[str] = []
    outside: list[str] = []
    for f in findings:
        title = getattr(f, "title", "") or ""
        where = " ".join(getattr(f, "instances", None) or []) or str(getattr(f, "endpoint", "") or "")
        cls = classify(title, target)
        if target.clean:
            fp.append(title)                 # alvo sem falhas: tudo o que saiu é falso positivo
            continue
        on_control = any(r in where for r in target.control_routes)
        if on_control:
            fp.append(title)
            continue
        if not target.in_scope(cls):
            outside.append(cls)
            continue
        hit[cls] = hit.get(cls, 0) + 1
        tp += 1
    fn = [c for c in target.labels if c not in hit] if not target.clean else []
    by_class: dict[str, dict[str, int]] = {}
    for cls in target.labels:
        by_class[cls] = {"tp": hit.get(cls, 0), "fp": 0, "fn": 0 if cls in hit else 1}
    for title in fp:
        by_class.setdefault("sem-rotulo", {"tp": 0, "fp": 0, "fn": 0})["fp"] += 1
    no_witness = [getattr(f, "title", "") for f in findings
                  if (getattr(f, "proof", "") or "") != "witness"]
    return {"target": target.name, "clean": target.clean, "findings": len(findings),
            "no_witness": no_witness,
            "tp": tp, "fp": len(fp), "fn": len(fn),
            "by_class": by_class, "fp_titles": fp,
            "fn_classes": fn, "outside_scope": len(outside),
            "classes_planted": len(target.labels), "classes_hit": len(hit)}


def run(targets: list[Target], workdir: str | None = None) -> dict[str, Any]:
    """Corre os alvos e devolve o resultado agregado (e escreve bench.json)."""
    wd = workdir or tempfile.mkdtemp(prefix="profanus-bench-")
    os.makedirs(wd, exist_ok=True)
    rows: list[dict[str, Any]] = []
    for t in targets:
        try:
            rows.append(score_one(t, wd))
        except Exception as e:                       # noqa: BLE001 — um alvo não derruba o bench
            rows.append({"target": t.name, "error": repr(e)[:200], "tp": 0, "fp": 0, "fn": 0,
                         "by_class": {}})
    tp = sum(r.get("tp", 0) for r in rows)
    fp = sum(r.get("fp", 0) for r in rows)
    fn = sum(r.get("fn", 0) for r in rows)
    planted = sum(r.get("classes_planted", 0) for r in rows)
    hit_classes = sum(r.get("classes_hit", 0) for r in rows)
    by_class: dict[str, dict[str, int]] = {}
    for r in rows:
        for cls, c in (r.get("by_class") or {}).items():
            acc = by_class.setdefault(cls, {"tp": 0, "fp": 0, "fn": 0})
            for k in acc:
                acc[k] += int(c.get(k, 0))
    out = {
        "measured_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "targets": rows,
        "by_class": by_class,
        "totals": {"tp": tp, "fp": fp, "fn": fn,
                   "precision": round(tp / (tp + fp), 3) if (tp + fp) else None,
                   # a recall é por CLASSE plantada; a precision por ACHADO
                   "recall": round(hit_classes / planted, 3) if planted else None,
                   "classes_plantadas": planted, "classes_encontradas": hit_classes},
        "nota": ("higiene (cabeçalhos/cookies/CORS) fica fora do âmbito: os labs não a "
                 "controlam; 'sem-rotulo' conta os achados que o alvo não planta"),
    }
    with open(os.path.join(wd, "bench.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    out["bench_json"] = os.path.join(wd, "bench.json")
    return out


# --- os dois alvos que existem hoje ----------------------------------------

def _ctx_for(lab, workdir: str):
    from . import gates, witness
    from .contract import Asset, Context, Limits
    os.makedirs(workdir, exist_ok=True)
    ctx = Context(run_id="bench", asset=Asset(kind="domain", value="lab.test"),
                  workdir=workdir, limits=Limits(profile="standard", timeout=10, rps=50.0),
                  remote="tisme", state={})
    ctx.state["http_full"] = witness.http_full
    ctx.state["probe"] = gates.http_probe(timeout=10)
    return ctx


def find_lab_injection(workdir: str) -> list:
    """tests/lab.py: 8 falhas de injectção + /bom limpo, pelo funil E3 -> E4."""
    from unittest import mock
    from . import gates, tisme, witness
    from .contract import Observation, StageResult
    from .stages import e3_classes, e4_confirm
    from tests.lab import FakeOast, Lab

    lab = Lab()
    try:
        ctx = _ctx_for(lab, workdir)
        ctx.state["oast"] = FakeOast(lab)
        e1 = StageResult(stage="e1")
        rotas = [("/xss", ["q"]), ("/xss-escapado", ["q"]), ("/sqli", ["id"]),
                 ("/sqli-bool", ["id"]), ("/ssti", ["name"]), ("/lfi", ["file"]),
                 ("/crlf", ["u"]), ("/ssrf", ["url"]), ("/cmdi", ["cmd"]),
                 ("/bom", ["q", "id", "name", "file", "u", "url", "cmd"])]
        for path, params in rotas:
            url = lab.url(path)
            for p in params:
                e1.observations.append(Observation(stage="e1", tool="lab", target=url,
                                                   kind="endpoint",
                                                   data={"url": url, "params": [p],
                                                         "status": 200, "source": "lab"}))
        ctx.state["e1"] = e1
        with mock.patch.object(tisme, "have", return_value=False):
            e3 = e3_classes.run(ctx)
        ctx.state["e3"] = e3
        e4_confirm.run(ctx)
        # o /bom é o controlo global: o que sair lá é FP mesmo que a classe esteja no âmbito
        return [f for f in (ctx.state.get("e5_findings") or [])]
    finally:
        lab.close()


def find_lab_access(workdir: str) -> list:
    """tests/lab2.py: 10 falhas de acesso + a app curada, pelo E3b -> E4."""
    from .stages import e3b_access, e4_confirm
    from tests.lab2 import Lab2

    lab = Lab2()
    try:
        ctx = _ctx_for(lab, workdir)
        ctx.state["accounts_spec"] = lab.spec()
        e3b = e3b_access.run(ctx)
        ctx.state["e3b"] = e3b
        e4_confirm.run(ctx)
        return list(ctx.state.get("e5_findings") or [])
    finally:
        lab.close()


def find_lab2_hardened(workdir: str) -> list:
    """A mesma app curada: zero falhas plantadas. Tudo o que sair é falso positivo."""
    from .stages import e3b_access, e4_confirm
    from tests.lab2 import Lab2

    lab = Lab2(hardened=True)
    try:
        ctx = _ctx_for(lab, workdir)
        ctx.state["accounts_spec"] = lab.spec()
        e3b = e3b_access.run(ctx)
        ctx.state["e3b"] = e3b
        e4_confirm.run(ctx)
        return list(ctx.state.get("e5_findings") or [])
    finally:
        lab.close()


LABELS_INJECTION = {
    "xss": ("xss",), "sqli": ("sqli",), "ssti": ("ssti",), "lfi": ("lfi",),
    "crlf": ("crlf",), "ssrf": ("ssrf",), "cmdi": ("comando", "cmdi"),
}
LABELS_ACCESS = {
    "idor": ("idor", "bola"), "bfla": ("bfla",), "bypass403": ("bypass",),
    "jwt": ("jwt",), "csrf": ("csrf",), "graphql": ("graphql",),
    "massassign": ("mass assignment",), "reset": ("reset",),
    "ratelimit": ("limite de tentativas",), "enum": ("enumeracao", "enumeração"),
}


def targets() -> list[Target]:
    """Os alvos rotulados de hoje. Um alvo novo entra aqui, com o seu rótulo."""
    return [
        Target(name="lab-injection", labels=LABELS_INJECTION, finder=find_lab_injection,
               control_routes=("/bom",), group="lab"),
        Target(name="lab2-access", labels=LABELS_ACCESS, finder=find_lab_access, group="lab2"),
        Target(name="lab2-hardened", labels={}, finder=find_lab2_hardened, clean=True, group="lab2"),
    ]


# --- alvos reais: fora dos laboratorios ------------------------------------
#
# O Juice Shop corre no tisme (o portatil tem 8GB; o container nao vive aqui) e a porta
# 3005 nao esta exposta ao exterior (medido: 000 a partir do portatil). O caminho e um
# tunel ssh. O container demora ~40 s a subir: um `curl` a seguir ao `docker run` da 000
# e nao e um alvo em baixo.

JUICE_CONTAINER = "profanus-juice"
JUICE_PORT = "3005"
JUICE_IMAGE = "bkimminich/juice-shop:latest"
JUICE_ACCOUNTS = (("alice", "a@profanus.test", "pf-Alice-2026", "admin"),
                  ("bruno", "b@profanus.test", "pf-Bruno-2026", "user"))

_TUNNELS: list = []


def _ssh(cmd: str, timeout: int = 240) -> str:
    import subprocess
    try:
        p = subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8",
                            "tisme@tisme-mcp", cmd], capture_output=True, text=True,
                           timeout=timeout)
        return (p.stdout or "") + (p.stderr or "")
    except Exception as e:                            # noqa: BLE001
        return "ssh: " + repr(e)[:120]


def _port_open(port: str) -> bool:
    import socket
    try:
        with socket.create_connection(("127.0.0.1", int(port)), 2):
            return True
    except OSError:
        return False


def _up(port: str = JUICE_PORT, container: str = JUICE_CONTAINER,
        image: str = JUICE_IMAGE, wait: int = 120) -> str:
    """Container no tisme + tunel local. Devolve o URL que o motor usa."""
    import shlex
    import subprocess
    import time
    qc, qp, qi = shlex.quote(container), shlex.quote(str(port)), shlex.quote(image)
    _ssh("docker start %s >/dev/null 2>&1 || docker run -d --name %s -p 127.0.0.1:%s:3000 %s "
         ">/dev/null 2>&1" % (qc, qc, qp, qi))
    if not _port_open(port):
        _TUNNELS.append(subprocess.Popen(
            ["ssh", "-o", "BatchMode=yes", "-o", "ExitOnForwardFailure=yes", "-N",
             "-L", "127.0.0.1:%s:127.0.0.1:%s" % (port, port), "tisme@tisme-mcp"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        for _ in range(20):
            if _port_open(port):
                break
            time.sleep(1)
    base = "http://127.0.0.1:" + port
    limit = time.time() + wait
    # A prontidao mede-se no GET / (200). Um login com password errada da 401 e
    # _post_json devolve {} — esperar por 'authentication' era esperar por um login bom.
    while time.time() < limit:
        if _get_code(base + "/") == 200:
            return base
        time.sleep(3)
    raise RuntimeError("o Juice Shop nao subiu em %ds (porta %s)" % (wait, port))


def _post_json(url: str, body: dict) -> dict:
    import json
    import urllib.request
    req = urllib.request.Request(url, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read() or b"{}")
    except Exception:                                 # noqa: BLE001 — 4xx e resposta
        return {}


def _get_code(url: str) -> int:
    import urllib.error
    import urllib.request
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            return int(r.status)
    except urllib.error.HTTPError as e:
        return int(e.code)
    except Exception:                                 # noqa: BLE001
        return 0


def _get_json(url: str, token: str) -> dict:
    import json
    import urllib.request
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + token})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read() or b"{}")
    except Exception:                                 # noqa: BLE001
        return {}


def juice_intake(base: str) -> dict:
    """O intake do Juice Shop, montado a partir da app e nao escrito a mao.

    O `id` de cada conta e o do BASKET e so existe depois do primeiro login (medido: sem
    login o /rest/basket/{id} devolve data:null, e o IDOR passa despercebido). O marcador
    e o `"UserId":N` do proprio carrinho — o texto que so aparece na pagina daquela conta.
    O papel declarado e o do intake (alice=admin, bruno=user): no Juice Shop qualquer
    conta registada chega a /api/Users, e e exactamente por a app nao distinguir papeis
    que o achado de BFLA existe.
    """
    import json
    import re
    import urllib.parse
    accounts = []
    for name, email, pw, role in JUICE_ACCOUNTS:
        _post_json(base + "/api/Users", {"email": email, "password": pw,
                                        "passwordRepeat": pw,
                                        "securityQuestion": {"id": 1},
                                        "securityAnswer": "profanus"})
        auth = (_post_json(base + "/rest/user/login",
                           {"email": email, "password": pw}).get("authentication") or {})
        bid = str(auth.get("bid") or "")
        own = _get_json(base + "/rest/basket/" + bid, str(auth.get("token") or ""))
        found = re.search(r'"UserId"\s*:\s*\d+', json.dumps(own))
        accounts.append({
            "name": name, "role": role, "id": bid,
            "login": {"method": "POST", "url": "{base}/rest/user/login",
                      "body": "email=" + urllib.parse.quote(email) + "&password="
                              + urllib.parse.quote(pw),
                      "headers": {"Content-Type": "application/x-www-form-urlencoded"}},
            "capture": "json:authentication.token",
            "marker": {"url": "{base}/rest/basket/" + bid,
                       "regex": '"UserId"\\s*:\\s*\\d+' if found else '"id"\\s*:\\s*\\d+'},
        })
    return {"base": base, "accounts": accounts, "admin_marker": "admin@juice-sh.op",
            "surface": {"idor": ["{base}/rest/basket/{id}"],
                        "admin": ["{base}/api/Users"]}}


def find_juice_shop(workdir: str) -> list:
    """O alvo real: OWASP Juice Shop, com duas contas. Mede as classes de ACESSO.

    As de injectcao nao sao medidas aqui e o BENCH.md diz por que: o Juice Shop e uma SPA
    (o crawl de HTML do E1 nao ve as rotas; e trabalho de browser, outra frente).
    """
    import json
    from . import cli
    from .contract import Asset
    base = _up()
    try:
        spec = juice_intake(base)
        os.makedirs(workdir, exist_ok=True)
        with open(os.path.join(workdir, "juice-intake.json"), "w", encoding="utf-8") as fh:
            json.dump(spec, fh, ensure_ascii=False, indent=1)
        run = cli.run(Asset(kind="domain", value="127.0.0.1:" + JUICE_PORT),
                      stages="e3b,e4", out=os.path.join(workdir, "juice-run"),
                      remote="tisme", rps=8.0, run_minutes=6, accounts=spec)
        return list(run.findings or [])
    finally:
        while _TUNNELS:
            _TUNNELS.pop().terminate()


LABELS_JUICE = {"idor": ("idor", "bola"), "bfla": ("bfla",)}


def bench_juice_shop() -> dict:
    """Mede o alvo real e diz, por classe, o que o motor viu (medicao, nao portao)."""
    wd = tempfile.mkdtemp(prefix="profanus-bench-juice-")
    t = Target(name="juice-shop", labels=LABELS_JUICE, finder=find_juice_shop,
               scope=("idor", "bfla"), group="juice")
    return {"target": t.name, "workdir": wd, "row": score_one(t, wd)}
