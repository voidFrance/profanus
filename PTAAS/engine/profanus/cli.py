"""CLI do motor: python3 -m profanus run --asset domain=exemplo.com --stages e0,e1 --out /tmp/run1

Por omissão corre offline contra as fixtures gravadas (`engine/fixtures/offline`): nenhum
pedido sai da máquina. O ssh para o `tisme` só é usado quando pedido com `--remote tisme`.
"""
from __future__ import annotations

import time

from . import gates, sandbox, tisme
from . import witness as wtn
from .contract import (CONTRACT_VERSION, Asset, Context, Limits, Run, dump,
                       evidence_manifest)

STAGES = "e0,e1,e2,e3,e4,e5"

_MODULE = {"e0": "e0_recon", "e1": "e1_surface", "e2": "e2_cve",
           "e3": "e3_classes", "e4": "e4_confirm", "e5": "e5_report"}

TOOLS = ("subfinder", "httpx", "katana", "ffuf", "nuclei", "dalfox", "sqlmap",
         "interactsh-client", "syft", "osv-scanner", "trufflehog", "naabu")


def _load(stage: str):
    from importlib import import_module
    return import_module("profanus.stages." + _MODULE.get(stage, stage))


def run(asset: Asset, stages: str, out: str, remote: str = "offline", rps: float = 5.0,
        creds: dict | None = None, profile: str = "standard") -> Run:
    import os
    os.makedirs(out, exist_ok=True)
    ctx = Context(run_id=time.strftime("%Y%m%d-%H%M%S"), asset=asset, workdir=out,
                  limits=Limits(rps=rps, profile=profile), creds=creds or {}, remote=remote)
    offline = remote.strip().lower() in ("", "offline", "fixtures", "local")
    if offline:
        tisme.enable_offline()
        sandbox.configure(ctx)
        ctx.state["tools"] = {t: "fixture" for t in TOOLS if tisme.have(t)}
    else:
        tisme.disable_offline()
        ctx.state["tools"] = {t: tisme.version(t) for t in TOOLS}
        # F0: em run real os portoes reexecutam de verdade (antes so existia no sandbox).
        ctx.state.setdefault("probe", gates.http_probe(timeout=ctx.limits.timeout))
        ctx.state.setdefault("http_full", wtn.http_full)
    ctx.state["plan"] = stages
    ctx.state["contract_version"] = CONTRACT_VERSION
    # E5 (relatório) lê estas chaves; sem elas o .md sai sem datas.
    ctx.state["started"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    r = Run(run_id=ctx.run_id, asset=asset, plan=stages)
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
    try:
        for s in [x.strip() for x in stages.split(",") if x.strip()]:
            t0 = time.time()
            # O E5 escreve o .md durante a própria etapa; "fim" é o fim da recolha.
            if s == "e5":
                ctx.state.setdefault("finished", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            try:
                res = _load(s).run(ctx)
            except NotImplementedError:
                continue
            except Exception as e:                      # uma etapa que cai não mata o run
                from .contract import StageResult
                res = StageResult(stage=s, errors=[repr(e)])
            res.seconds = round(time.time() - t0, 2)
            r.stages[s] = res
            ctx.state[s] = res
            dump(f"{out}/stage-{s}.json", res)
    finally:
        if oast is not None:
            oast.stop()
    r.finished = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    ctx.state["finished"] = r.finished
    r.findings = ctx.state.get("e5_findings") or []
    dump(f"{out}/run.json", r)
    dump(f"{out}/evidence.json", evidence_manifest(r.run_id, r.stages))
    return r


def main(argv: list[str] | None = None) -> int:
    import argparse
    p = argparse.ArgumentParser(prog="profanus")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--asset", required=True, help="domain=exemplo.com | ip=1.2.3.4 | repo=org/name")
    r.add_argument("--stages", default=STAGES)
    r.add_argument("--out", default="/tmp/profanus-run")
    r.add_argument("--remote", default="offline", choices=["offline", "fixtures", "tisme"],
                   help="offline/fixtures (omissão, sem rede) ou tisme (ssh, explícito)")
    r.add_argument("--offline", action="store_true", help="alias de --remote offline")
    r.add_argument("--rps", type=float, default=5.0)
    r.add_argument("--profile", default="standard", choices=["quick", "standard", "deep"],
                   help="orçamento do plano de ataque (unidades por run)")
    t = sub.add_parser("doctor")
    t.add_argument("--remote", default="tisme")
    a = p.parse_args(argv)
    if a.cmd == "doctor":
        if a.remote == "offline":
            tisme.enable_offline()
        for tool in TOOLS:
            print(tool, tisme.version(tool))
        return 0
    kind, _, value = a.asset.partition("=")
    remote = "offline" if a.offline else a.remote
    res = run(Asset(kind=kind, value=value), a.stages, a.out, remote, a.rps, profile=a.profile)
    print("run", res.run_id, "stages", list(res.stages), "findings", len(res.findings))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
