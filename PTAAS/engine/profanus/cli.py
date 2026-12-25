"""CLI do motor: python3 -m profanus run --asset domain=exemplo.com --stages e0,e1 --out /tmp/run1

Por omissão corre offline contra as fixtures gravadas (`engine/fixtures/offline`): nenhum
pedido sai da máquina. O ssh para o `tisme` só é usado quando pedido com `--remote tisme`.
"""
from __future__ import annotations

import time

from . import gates, netguard, sandbox, scope as scopemod, tisme
from . import witness as wtn
from .contract import (CONTRACT_VERSION, Asset, Context, Limits, Run, classify_stage, dump,
                       evidence_manifest, redact_data, to_json)

# Codigos de saida do `run` (contrato A1).
EXIT_OK, EXIT_CRASH, EXIT_USAGE, EXIT_SCOPE, EXIT_UNENFORCEABLE, EXIT_WINDOW, EXIT_STAGE_FAILED = range(7)


class WindowClosed(Exception):
    """A janela do scope nao esta aberta."""


class Unenforceable(Exception):
    """O scope nao pode ser imposto (deriva de DNS, wrapper de egress em falta)."""


def _utcnow():
    import datetime
    return datetime.datetime.now(datetime.timezone.utc)


def _unenforceable(e: BaseException) -> bool:
    if isinstance(e, Unenforceable):
        return True
    if isinstance(e, netguard.SsrfBlocked):
        # netguard anexa detalhe ("dns_drift: host resolve para ..."): o prefixo manda.
        if str(getattr(e, "reason", "")).startswith("dns_drift"):
            return True
    egress = getattr(tisme, "EgressUnavailable", None)
    return isinstance(egress, type) and isinstance(e, egress)


def _run_deadline(scope: dict | None, run_minutes: int, now: float | None = None) -> float:
    """Tecto do run: o menor entre `run_minutes` e o fim da janela autorizada."""
    base = time.time() if now is None else float(now)
    deadline = base + max(1, int(run_minutes)) * 60
    if scope is not None:
        deadline = min(deadline, scopemod.window_to_epoch(scope))
    return deadline

STAGES = "e0,e1,e2,e3,e3b,e4,e5"

_MODULE = {"e0": "e0_recon", "e1": "e1_surface", "e2": "e2_cve",
           "e3": "e3_classes", "e3b": "e3b_access", "e3c": "e3c_browser",
           "e3d": "e3d_race", "e3e": "e3e_agent",
           "e4": "e4_confirm",
           "e5": "e5_report"}

TOOLS = ("subfinder", "httpx", "katana", "ffuf", "nuclei", "dalfox", "sqlmap",
         "interactsh-client", "gau", "syft", "osv-scanner", "trufflehog", "naabu")


def _load(stage: str):
    from importlib import import_module
    if stage not in _MODULE:
        raise ValueError("etapa desconhecida: " + str(stage))
    return import_module("profanus.stages." + _MODULE[stage])


def run(asset: Asset, stages: str, out: str, remote: str = "offline", rps: float = 5.0,
        creds: dict | None = None, profile: str = "standard",
        run_minutes: int = 15, accounts: dict | None = None,
        resume: bool = False, scope: dict | None = None, scope_sha256: str = "") -> Run:
    import os
    from . import progress as live

    os.makedirs(out, exist_ok=True)
    live.set_dir(out)
    # Um run anterior pode ter caido antes do finally: nunca herdar o scope dele.
    scopemod.set_active(None)

    def _window() -> None:
        if scope is not None and not scopemod.window_open(scope, _utcnow()):
            raise WindowClosed(scope["window_from"] + " .. " + scope["window_to"])
    _window()
    ctx = Context(run_id=scope["run_id"] if scope else time.strftime("%Y%m%d-%H%M%S"), asset=asset, workdir=out,
                  limits=Limits(rps=rps, profile=profile, run_minutes=run_minutes), creds=creds or {}, remote=remote)
    # O prazo do run nunca passa do fim da janela autorizada (scope.window_to).
    ctx.state["deadline"] = _run_deadline(scope, ctx.limits.run_minutes)
    offline = remote.strip().lower() in ("", "offline", "fixtures", "local")
    if offline:
        tisme.enable_offline()
        sandbox.configure(ctx)
        ctx.state["tools"] = {t: "fixture" for t in TOOLS if tisme.have(t)}
        # F2: mesmo offline, o E3b precisa de um transporte que leve cabecalhos (as contas
        # e o laboratorio vivem em http, nao em fixture).
        ctx.state.setdefault("http_full", wtn.http_full)
    else:
        tisme.disable_offline()
        if scope is not None:
            # O scope manda: so os IPs verificados e as portas autorizadas. Sem `bind`
            # (netguard antigo) nao ha como impor, logo nao ha run real.
            if not hasattr(netguard, "bind"):
                raise Unenforceable("netguard.bind em falta")
            netguard.bind(scope["host"], list(scope["verified_ips"]), list(scope["ports"]))
        ctx.state["tools"] = {t: tisme.version(t) for t in TOOLS}
        # F0: em run real os portoes reexecutam de verdade (antes so existia no sandbox).
        ctx.state.setdefault("probe", gates.http_probe(timeout=ctx.limits.timeout))
        ctx.state.setdefault("http_full", wtn.http_full)
    # F2: o intake das contas. Sem ele o E3b diz 'nao testado, sem contas' em vez de fingir.
    if accounts:
        ctx.state["accounts_spec"] = accounts
    # F3: o browser e recurso do run, nao da etapa — o E3c injeta com ele e o E4 reexecuta
    # com ele. So se liga quando a etapa pede um browser, e so se houver um.
    if "e3c" in stages:
        from . import browser as _browser
        if _browser.available():
            ctx.state.setdefault("browser", _browser.dom)
    ctx.state["plan"] = stages
    ctx.state["contract_version"] = CONTRACT_VERSION
    # E5 (relatório) lê estas chaves; sem elas o .md sai sem datas.
    ctx.state["started"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    if scope is not None:
        ctx.state["scope"] = scope
    r = Run(run_id=ctx.run_id, asset=asset, plan=stages, scope_sha256=scope_sha256)
    # F1: uma sessao interactsh para todo o run. O E3 precisa dela para provar SSRF/CMDi,
    # o E4 para reexecutar o testemunho e exigir call-back novo. Sem ela, o scan continua.
    oast = None
    if not offline and ("e3" in stages or "e4" in stages):
        from .oast import Oast
        oast = Oast()
        if oast.start():
            ctx.state["oast"] = oast
        else:
            print("oast: indisponivel (" + "; ".join(oast.errors[-1:]) + ")")
    reuse = bool(resume)       # reaproveita o prefixo ja feito; no primeiro buraco, para
    # Browser/witness/race consultam o scope ativo para recusar verbos fora de `methods`.
    scopemod.set_active(scope)
    try:
        for s in [x.strip() for x in stages.split(",") if x.strip()]:
            _window()
            t0 = time.time()
            live.begin(s)
            # O E5 escreve o .md durante a própria etapa; "fim" é o fim da recolha.
            if s == "e5":
                ctx.state.setdefault("finished", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            res = _cached(out, s, ctx) if reuse else None
            if res is not None:
                print("resume: " + s + " reaproveitada")
            else:
                reuse = False
                raised = False
                try:
                    res = _load(s).run(ctx)
                except NotImplementedError:
                    continue
                except Exception as e:                  # uma etapa que cai não mata o run
                    if _unenforceable(e):               # ... salvo se o scope deixou de ser imposto
                        raise
                    from .contract import StageResult
                    res = StageResult(stage=s, errors=[repr(e)])
                    raised = True
                res.status = classify_stage(res, raised)
                res.seconds = round(time.time() - t0, 2)
                _store(out, s, res, ctx)
                live.finish('done' if res.status != 'failed' else 'error',
                            seconds=res.seconds, status=res.status,
                            errors=len(getattr(res, 'errors', []) or []))
            r.stages[s] = res
            ctx.state[s] = res
            dump(f"{out}/stage-{s}.json", redact_data(to_json(res)))
    finally:
        scopemod.set_active(None)
        if oast is not None:
            oast.stop()
    r.finished = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    ctx.state["finished"] = r.finished
    r.findings = ctx.state.get("e5_findings") or []
    r.metrics = ctx.state.get("metrics") or {}
    dump(f"{out}/run.json", redact_data(to_json(r)))
    dump(f"{out}/evidence.json", evidence_manifest(r.run_id, r.stages))
    return r


def _fp(ctx) -> dict:
    """Impressao digital para resume: alvo, perfil, contas, remote e parametros do scope."""
    sc = ctx.state.get("scope") or {}
    return {
        "asset": ctx.asset.kind + "=" + ctx.asset.value,
        "profile": str(getattr(ctx.limits, "profile", "")),
        "accounts": bool(ctx.state.get("accounts_spec")),
        "remote": str(getattr(ctx, "remote", "")),
        "run_id": str(sc.get("run_id") or ""),
        "scope_sha256": scopemod.sha256_hex(sc) if sc else "",
        "exclusions": list(sc.get("exclusions") or []),
        "methods": list(sc.get("methods") or []),
    }


def _stage_result_from_dict(stage: str, raw: dict):
    """Reconstroi StageResult tipado a partir de JSON (sem pickle)."""
    from .contract import Candidate, Coverage, Observation, StageResult, Verdict, Witness
    observations = [Observation(**o) for o in (raw.get("observations") or []) if isinstance(o, dict)]
    coverage = [Coverage(**c) for c in (raw.get("coverage") or []) if isinstance(c, dict)]
    candidates = []
    for c in (raw.get("candidates") or []):
        if not isinstance(c, dict):
            continue
        cd = dict(c)
        w = cd.get("witness")
        cd["witness"] = Witness(**w) if isinstance(w, dict) else None
        v = cd.get("verdict")
        cd["verdict"] = Verdict(**v) if isinstance(v, dict) else None
        candidates.append(Candidate(**cd))
    return StageResult(
        stage=str(raw.get("stage") or stage),
        observations=observations,
        candidates=candidates,
        coverage=coverage,
        errors=[str(e) for e in (raw.get("errors") or [])],
        seconds=float(raw.get("seconds") or 0.0),
        evidence=[e for e in (raw.get("evidence") or []) if isinstance(e, dict)],
        status=str(raw.get("status") or "ok"),
    )


def _open_nofollow(path: str, flags: int, mode: int = 0o600):
    import os
    return os.open(path, flags | getattr(os, "O_NOFOLLOW", 0), mode)


def _cached(out: str, stage: str, ctx):
    """O StageResult de uma etapa ja feita neste workdir (JSON seguro, sem pickle)."""
    import json
    import os
    meta = os.path.join(out, "progress", stage + ".json")
    data_path = os.path.join(out, "progress", stage + ".state.json")
    try:
        fd_m = _open_nofollow(meta, os.O_RDONLY)
        with os.fdopen(fd_m, encoding="utf-8") as f:
            if json.load(f) != _fp(ctx):
                return None
        fd_d = _open_nofollow(data_path, os.O_RDONLY)
        with os.fdopen(fd_d, encoding="utf-8") as f:
            return _stage_result_from_dict(stage, json.load(f))
    except Exception:                                # noqa: BLE001 — sem cache e so correr
        return None


def _store(out: str, stage: str, res, ctx) -> None:
    import json
    import os
    d = os.path.join(out, "progress")
    try:
        os.makedirs(d, mode=0o700, exist_ok=True)
        data_path = os.path.join(d, stage + ".state.json")
        meta_path = os.path.join(d, stage + ".json")
        fd_d = _open_nofollow(data_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd_d, "w", encoding="utf-8") as f:
            json.dump(to_json(res), f, ensure_ascii=False)
        fd_m = _open_nofollow(meta_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd_m, "w", encoding="utf-8") as f:
            json.dump(_fp(ctx), f, ensure_ascii=False)
    except Exception:                                # noqa: BLE001 — cache e optimizacao
        pass


def main(argv: list[str] | None = None) -> int:
    import argparse
    p = argparse.ArgumentParser(prog="profanus")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--scope", default="", help="scope.json v1 (obrigatorio salvo PROFANUS_ENGINE_REQUIRE_SCOPE=0)")
    r.add_argument("--run-id", default="", help="uuid; tem de ser igual a scope.run_id")
    r.add_argument("--scope-sha256", default="", help="sha256 esperado do scope canonico")
    r.add_argument("--asset", default="", help="so bench (REQUIRE_SCOPE=0): domain=exemplo.com | ip=1.2.3.4")
    r.add_argument("--stages", default=STAGES)
    r.add_argument("--out", default="")
    r.add_argument("--remote", default="", choices=["", "offline", "fixtures", "tisme"],
                   help="offline/fixtures (sem rede; com scope exige PROFANUS_ALLOW_FIXTURE_RUNS=1 e mode=fixture) "
                        "ou tisme. Omitido: PROFANUS_ENGINE_REMOTE, senao tisme com scope e offline sem")
    r.add_argument("--offline", action="store_true", help="alias de --remote offline")
    r.add_argument("--rps", type=float, default=5.0)
    r.add_argument("--profile", default="standard", choices=["quick", "standard", "deep"],
                   help="orçamento do plano de ataque (unidades por run)")
    r.add_argument("--run-minutes", type=int, default=15,
                   help="tecto do run: passado o tempo, as etapas cortam o plano")
    r.add_argument("--resume", action="store_true",
                   help="reaproveita as etapas ja feitas neste --out (prefixo)")
    r.add_argument("--accounts", default="",
                   help="intake do F2 (JSON: 2 contas, papeis, marcador e superficie)")
    b = sub.add_parser("bench", help="F4: precision/recall nos alvos rotulados")
    b.add_argument("--lab", default="", help="lab,lab2 (omissão: todos)")
    b.add_argument("--out", default="")
    b.add_argument("--real", action="store_true",
                   help="mede tambem o alvo real (Juice Shop no tisme); medicao, nao portao")
    t = sub.add_parser("doctor")
    t.add_argument("--remote", default="tisme")
    a = p.parse_args(argv)
    if a.cmd == "bench":
        import json
        import tempfile
        from . import bench as _bench
        out_dir = a.out or tempfile.mkdtemp(prefix="profanus-bench-")
        labs = [x.strip() for x in (a.lab or "").split(",") if x.strip()]
        chosen = [t for t in _bench.targets() if not labs or t.group in labs]
        res = _bench.run(chosen, out_dir)
        for row in res["targets"]:
            print("%s  tp=%s fp=%s fn=%s" % (row.get("target"), row.get("tp"),
                                            row.get("fp"), row.get("fn")))
        print(json.dumps(res["totals"], ensure_ascii=False))
        print("bench.json:", res.get("bench_json"))
        if a.real:
            real = _bench.bench_juice_shop()["row"]
            print("juice-shop  tp=%s fp=%s fn=%s (medicao, nao portao)"
                  % (real.get("tp"), real.get("fp"), real.get("fn")))
        return 0 if not res["totals"]["fp"] else 0
    if a.cmd == "doctor":
        if a.remote == "offline":
            tisme.enable_offline()
        for tool in TOOLS:
            print(tool, tisme.version(tool))
        return 0
    return _main_run(a)


def _main_run(a) -> int:
    import json
    import math
    import os
    import sys
    import tempfile
    if not math.isfinite(a.rps) or a.rps <= 0:
        print("rps invalido: tem de ser finito e > 0", file=sys.stderr)
        return EXIT_USAGE
    out_dir = a.out or tempfile.mkdtemp(prefix="profanus-run-")
    require = os.environ.get("PROFANUS_ENGINE_REQUIRE_SCOPE", "1") != "0"
    scope = None
    sha = ""
    if a.scope:
        try:
            scope = scopemod.load_scope(a.scope)
            sha = scopemod.sha256_hex(scope)
        except scopemod.ScopeInvalid as e:
            print("scope invalido: " + str(e), file=sys.stderr)
            return EXIT_SCOPE
        if a.run_id and a.run_id != scope["run_id"]:
            print("run_id difere do scope", file=sys.stderr)
            return EXIT_SCOPE
        if a.scope_sha256 and a.scope_sha256.strip().lower() != sha:
            print("scope sha256 difere: " + sha, file=sys.stderr)
            return EXIT_SCOPE
        asset = Asset(kind=scope["asset_kind"], value=scope["host"], asset_id=scope["asset_id"])
        profile, rps = scope["profile"], float(min(a.rps, scope["max_rps"]))
    elif require:
        print("--scope e obrigatorio (PROFANUS_ENGINE_REQUIRE_SCOPE=0 so para bench)", file=sys.stderr)
        return EXIT_SCOPE
    elif not a.asset:
        print("--asset ou --scope", file=sys.stderr)
        return EXIT_USAGE
    else:
        kind, _, value = a.asset.partition("=")
        if kind not in ("domain", "ip") or not value or value.startswith("-"):
            print("asset invalido: " + a.asset, file=sys.stderr)
            return EXIT_USAGE
        asset, profile, rps = Asset(kind=kind, value=value), a.profile, a.rps
    remote = "offline" if a.offline else (a.remote or os.environ.get("PROFANUS_ENGINE_REMOTE")
                                          or ("tisme" if scope else "offline"))
    if scope is not None and remote.strip().lower() in ("", "offline", "fixtures", "local"):
        if os.environ.get("PROFANUS_ALLOW_FIXTURE_RUNS") != "1" or scope["mode"] != "fixture":
            print("offline exige PROFANUS_ALLOW_FIXTURE_RUNS=1 e scope.mode=fixture", file=sys.stderr)
            return EXIT_SCOPE
    if scope is not None and not scopemod.window_open(scope, _utcnow()):
        print("janela fechada: " + scope["window_from"] + " .. " + scope["window_to"], file=sys.stderr)
        return EXIT_WINDOW
    accounts = None
    if a.accounts:
        try:
            with open(a.accounts, encoding="utf-8") as f:
                accounts = json.load(f)
        except (OSError, ValueError) as e:
            print("accounts: " + a.accounts + " ilegivel: " + str(e))
            return EXIT_USAGE
    try:
        res = run(asset, a.stages, out_dir, remote, rps, profile=profile,
                  run_minutes=a.run_minutes, accounts=accounts, resume=a.resume,
                  scope=scope, scope_sha256=sha)
    except WindowClosed as e:
        print("janela fechada: " + str(e), file=sys.stderr)
        return EXIT_WINDOW
    except Exception as e:                       # noqa: BLE001 — so o scope inimplementavel tem codigo proprio
        if _unenforceable(e):
            print("scope inimplementavel: " + (getattr(e, "reason", "") or repr(e)), file=sys.stderr)
            return EXIT_UNENFORCEABLE
        raise
    print("run", res.run_id, "stages", list(res.stages), "findings", len(res.findings))
    failed = [s for s, x in res.stages.items() if x.status == "failed"]
    if failed:
        print("etapas falhadas: " + ",".join(failed), file=sys.stderr)
        return EXIT_STAGE_FAILED
    return EXIT_OK

if __name__ == "__main__":
    raise SystemExit(main())
