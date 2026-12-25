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

STAGES = "e0,e1,e2,e3,e3b,e4,e5"
EXIT_USAGE = 2

_MODULE = {"e0": "e0_recon", "e1": "e1_surface", "e2": "e2_cve",
           "e3": "e3_classes", "e3b": "e3b_access", "e3c": "e3c_browser",
           "e3d": "e3d_race", "e3e": "e3e_agent",
           "e4": "e4_confirm",
           "e5": "e5_report"}

TOOLS = ("subfinder", "httpx", "katana", "ffuf", "nuclei", "dalfox", "sqlmap",
         "interactsh-client", "gau", "syft", "osv-scanner", "trufflehog", "naabu")


def _load(stage: str):
    from importlib import import_module
    return import_module("profanus.stages." + _MODULE.get(stage, stage))


def run(asset: Asset, stages: str, out: str, remote: str = "offline", rps: float = 5.0,
        creds: dict | None = None, profile: str = "standard",
        run_minutes: int = 15, accounts: dict | None = None,
        resume: bool = False, orchestrator: str = "", llm=None) -> Run:
    import os
    if orchestrator == "agent" and resume:
        raise ValueError("--resume ainda nao e suportado com --orchestrator agent")
    os.makedirs(out, exist_ok=True)
    ctx = Context(run_id=time.strftime("%Y%m%d-%H%M%S"), asset=asset, workdir=out,
                  limits=Limits(rps=rps, profile=profile, run_minutes=run_minutes), creds=creds or {}, remote=remote)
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
        ctx.state["tools"] = {t: tisme.version(t) for t in TOOLS}
        # F0: em run real os portoes reexecutam de verdade (antes so existia no sandbox).
        ctx.state.setdefault("probe", gates.http_probe(timeout=ctx.limits.timeout))
        ctx.state.setdefault("http_full", wtn.http_full)
        # tecto do run inteiro: as etapas cortam o plano quando o tempo acaba (cobertura honesta)
        ctx.state["deadline"] = time.time() + max(1, int(ctx.limits.run_minutes)) * 60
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
    reuse = bool(resume)       # reaproveita o prefixo ja feito; no primeiro buraco, para
    try:
        if orchestrator == "agent":
            from .orchestrator import run_agent
            agent_results = run_agent(ctx, stages=stages, llm=llm)
            for s, res in agent_results.items():
                r.stages[s] = res
                ctx.state[s] = res
                dump(f"{out}/stage-{s}.json", res)
        else:
            for s in [x.strip() for x in stages.split(",") if x.strip()]:
                t0 = time.time()
                # O E5 escreve o .md durante a própria etapa; "fim" é o fim da recolha.
                if s == "e5":
                    ctx.state.setdefault("finished", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
                res = _cached(out, s, ctx) if reuse else None
                if res is not None:
                    print("resume: " + s + " reaproveitada")
                else:
                    reuse = False
                    try:
                        res = _load(s).run(ctx)
                    except NotImplementedError:
                        continue
                    except Exception as e:                  # uma etapa que cai não mata o run
                        from .contract import StageResult
                        res = StageResult(stage=s, errors=[repr(e)])
                    res.seconds = round(time.time() - t0, 2)
                    _store(out, s, res, ctx)
                r.stages[s] = res
                ctx.state[s] = res
                dump(f"{out}/stage-{s}.json", res)
    finally:
        if oast is not None:
            oast.stop()
    r.finished = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    ctx.state["finished"] = r.finished
    r.findings = ctx.state.get("e5_findings") or []
    r.metrics = ctx.state.get("metrics") or {}
    dump(f"{out}/run.json", r)
    dump(f"{out}/evidence.json", evidence_manifest(r.run_id, r.stages))
    return r


def _fp(ctx) -> dict:
    """O que torna um resultado reaproveitavel: o alvo, o perfil e se havia contas.

    O PLANO nao entra: acrescentar uma etapa ao run nao muda o que as anteriores fizeram —
    e era isso que tornava inutil retomar depois de estender o plano.
    """
    return {"asset": ctx.asset.kind + "=" + ctx.asset.value,
            "profile": str(getattr(ctx.limits, "profile", "")),
            "accounts": bool(ctx.state.get("accounts_spec"))}


def _cached(out: str, stage: str, ctx):
    """O StageResult de uma etapa ja feita neste workdir, ou None.

    Pickle e nao JSON porque o E4 precisa dos objectos (Candidate, Witness) e nao de dicts;
    o `stage-eN.json` continua a ser o dump legivel. A impressao digital (asset + plano)
    impede reaproveitar um run que nao e este.
    """
    import json
    import os
    import pickle
    meta = os.path.join(out, "progress", stage + ".json")
    try:
        with open(meta, encoding="utf-8") as f:
            if json.load(f) != _fp(ctx):
                return None
        with open(os.path.join(out, "progress", stage + ".pkl"), "rb") as f:
            return pickle.load(f)                    # noqa: S301 — ficheiro do proprio run
    except Exception:                                # noqa: BLE001 — sem cache e so correr
        return None


def _store(out: str, stage: str, res, ctx) -> None:
    import json
    import os
    import pickle
    d = os.path.join(out, "progress")
    try:
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, stage + ".pkl"), "wb") as f:
            pickle.dump(res, f)
        with open(os.path.join(d, stage + ".json"), "w", encoding="utf-8") as f:
            json.dump(_fp(ctx), f)
    except Exception:                                # noqa: BLE001 — cache e optimizacao
        pass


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
    r.add_argument("--profile", default="standard", choices=["quick", "standard", "deep", "avulso"],
                   help="orçamento do plano de ataque (unidades por run)")
    r.add_argument("--run-minutes", type=int, default=15,
                   help="tecto do run: passado o tempo, as etapas cortam o plano")
    r.add_argument("--resume", action="store_true",
                   help="reaproveita as etapas ja feitas neste --out (prefixo)")
    r.add_argument("--orchestrator", default="", choices=["", "agent"],
                   help="agent: a IA Refuseless escolhe as etapas; vazio: pipeline fixo")
    r.add_argument("--accounts", default="",
                   help="intake do F2 (JSON: 2 contas, papeis, marcador e superficie)")
    b = sub.add_parser("bench", help="F4: precision/recall nos alvos rotulados")
    b.add_argument("--lab", default="", help="lab,lab2 (omissão: todos)")
    b.add_argument("--out", default="/tmp/profanus-bench")
    b.add_argument("--real", action="store_true",
                   help="mede tambem o alvo real (Juice Shop no tisme); medicao, nao portao")
    t = sub.add_parser("doctor")
    t.add_argument("--remote", default="tisme")
    a = p.parse_args(argv)
    if a.cmd == "bench":
        import json
        from . import bench as _bench
        labs = [x.strip() for x in (a.lab or "").split(",") if x.strip()]
        chosen = [t for t in _bench.targets() if not labs or t.group in labs]
        res = _bench.run(chosen, a.out)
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
    kind, _, value = a.asset.partition("=")
    remote = "offline" if a.offline else a.remote
    accounts = None
    if a.accounts:
        import json
        try:
            with open(a.accounts, encoding="utf-8") as f:
                accounts = json.load(f)
        except (OSError, ValueError) as e:
            print("accounts: " + a.accounts + " ilegivel: " + str(e))
            return 2
    if a.orchestrator == "agent" and a.resume:
        print("--resume nao e suportado com --orchestrator agent", file=__import__("sys").stderr)
        return EXIT_USAGE
    from .orchestrator import LLMMissing
    try:
        res = run(Asset(kind=kind, value=value), a.stages, a.out, remote, a.rps, profile=a.profile,
                  run_minutes=a.run_minutes, accounts=accounts, resume=a.resume,
                  orchestrator=a.orchestrator)
    except LLMMissing as e:
        print(str(e), file=__import__("sys").stderr)
        return EXIT_USAGE
    print("run", res.run_id, "stages", list(res.stages), "findings", len(res.findings))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
