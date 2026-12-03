"""E3b — as classes de acesso (F2).

Etapa propria e nao dentro do E3 por uma razao: o E3 raciocina por (endpoint, param, classe)
e gasta o orcamento em injectcao. O F2 raciocina por CONTA e por superficie declarada
(quem e admin, onde esta o /admin, qual e o login). Misturar as duas contabilidades faria
o relatorio mentir sobre o que foi testado.

Sem `--accounts` a etapa nao e um erro: ela diz, classe a classe, que nao havia com quem
testar. E a mesma honestidade do E3 quando nao ha parametros.
"""
from __future__ import annotations

import json
import time

from .. import access, access_probes, scope as scope_mod, witness
from ..contract import Coverage, CoverageRow, StageResult, write_evidence
from ..ratelimit import TokenBucket


def _rows(status: dict[str, tuple[bool, str]], executed: dict[str, int],
          failed: dict[str, int], notes: dict[str, str]) -> list[CoverageRow]:
    out: list[CoverageRow] = []
    for cls in access_probes.PROBES:
        ok, why = status.get(cls, (False, "nao correu"))
        if not ok:
            out.append(CoverageRow(cls=cls, na=why))
        else:
            out.append(CoverageRow(cls=cls, applicable=1, tested=executed.get(cls, 0),
                                   failed=failed.get(cls, 0), note=notes.get(cls, "")))
    return out


def run(ctx):
    t0 = time.time()
    res = StageResult(stage="e3b")
    spec = ctx.state.get("accounts_spec") or {}
    raw = ctx.state.get("http_full")
    timeout = ctx.limits.timeout
    sc = ctx.state.get("scope")
    classes = [c for c in access_probes.PROBES if scope_mod.class_allowed(sc, c)]
    executed: dict[str, int] = {}
    failed: dict[str, int] = {}
    notes: dict[str, str] = {}

    if not raw:
        status = {c: (False, "sem transporte HTTP neste perfil de run") for c in classes}
        ctx.state["coverage_rows"] = _merge(ctx, _rows(status, executed, failed, notes))
        return res

    bucket = TokenBucket(ctx.limits.rps)

    def http(url, timeout=20, origin=None, headers=None, method="GET", body=None):
        bucket.take()
        return raw(url, timeout=timeout, origin=origin, headers=headers, method=method,
                   body=body)

    accounts, surface = access.load(spec, http, timeout)
    ctx.state["accounts"] = accounts
    res.evidence.append(write_evidence(ctx, "e3b-accounts.json",
                                       access.evidence(accounts, surface), stage="e3b"))
    entered = [a.name for a in accounts if a.ok]
    res.coverage.append(Coverage(stage="e3b", tool="accounts", tested=len(entered),
                                 skipped=len(accounts) - len(entered),
                                 note="contas com sessao: " + (", ".join(entered) or "nenhuma")))

    status = {
        c: (access_probes.ready(c, surface, accounts) if c in classes else (False, "excluida pelo scope"))
        for c in access_probes.PROBES
    }
    deadline = float(ctx.state.get("deadline") or 0)
    for cls in classes:
        ok, why = status[cls]
        if not ok:
            notes[cls] = why
            res.observations.append(_obs(cls, why))
            continue
        if deadline and time.time() > deadline:
            status[cls] = (False, "cortado pelo prazo do run")
            notes[cls] = status[cls][1]
            continue
        t1 = time.time()
        cands = access_probes.run_class(cls, ctx, surface, accounts, http, timeout)
        executed[cls] = executed.get(cls, 0) + 1
        if cands:
            res.candidates.extend(cands)
            failed[cls] = failed.get(cls, 0) + len(cands)
            notes[cls] = "%d achado(s)" % len(cands)
        else:
            notes[cls] = "sem mordida"
        res.observations.append(_obs(cls, notes[cls], round(time.time() - t1, 2)))

    for err in ctx.state.get("access_errors") or []:
        res.errors.append(err)
    ctx.state["coverage_rows"] = _merge(ctx, _rows(status, executed, failed, notes))
    res.coverage.append(Coverage(stage="e3b", tool="probes", tested=sum(executed.values()),
                                 skipped=sum(1 for c in classes if not status[c][0]),
                                 note="%d classes testadas de %d; %d achados"
                                      % (sum(executed.values()), len(classes),
                                         sum(failed.values()))))
    res.seconds = round(time.time() - t0, 2)
    return res


def _obs(cls: str, note: str, seconds: float = 0.0) -> object:
    from ..contract import Observation
    return Observation(stage="e3b", tool="access", target=cls, kind="signal",
                       data={"cls": cls, "note": note, "seconds": seconds})


def _merge(ctx, new: list[CoverageRow]) -> list[CoverageRow]:
    from ..plan import merge_rows
    return merge_rows(ctx.state.get("coverage_rows") or [], new)
