"""Orquestrador por IA: o modelo escolhe a próxima ação, o motor executa e verifica.

O runtime não percorre uma lista fixa de etapas. Ele entrega ao modelo o estado do
run, aceita ações estruturadas, aplica o mesmo contrato de escopo/orçamento das
etapas e fecha com E4/E5. O modelo propõe; o motor executa e julga.

Ferramentas desta primeira fatia (offline/lab):
  - `stage.run`: executa uma etapa já existente (e0, e1, e2, e3, e3b, e3c, e3d);
  - `kb.query`: consulta um subgrafo do profanus-kb;
  - `propose`: entrega um candidato com Witness para o E4;
  - `done`: encerra a exploração; E4/E5 rodam deterministicamente no fecho.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from typing import Any
from urllib.parse import urlsplit

from . import agent, scope as scope_mod
from .contract import Candidate, StageResult, Witness, redact_data, redact_text, redact_url, write_evidence
from .kb import KB
from .run_graph import RunGraph

# E4/E5 são fecho do runtime, não ferramentas de exploração.
FINAL_STAGES = ("e4", "e5")
RUNNABLE_STAGES = ("e0", "e1", "e2", "e3", "e3b", "e3c", "e3d", "e3e")
TOOLS = ("stage.run", "kb.query", "propose", "done")
_JSON = re.compile(r"\{.*\}", re.S)


class LLMMissing(RuntimeError):
    """O orquestrador por IA foi pedido sem nenhum adaptador disponível."""

SYSTEM = """És o orquestrador de um pentest autorizado. O motor executa e verifica; tu escolhes a
próxima ação. Responde APENAS com um objeto JSON:

  {"thought": "...", "tool": "stage.run", "args": {"stage": "e0"}}
  {"thought": "...", "tool": "kb.query", "args": {"q": "CVE-2021-23017", "depth": 1}}
  {"thought": "...", "tool": "propose", "args": {"title": "...", "endpoint": "...", "cwe": ["CWE-..."], "severity": "high", "witness": {"verifier": "header_absent", "request": {"method": "GET", "url": "..."}, "expect": {"header": "strict-transport-security"}, "control": {"request": {"method": "GET", "url": "..."}, "expect": {"contains": "x"}}}}}
  {"thought": "...", "tool": "done", "args": {}}

Executa as etapas listadas em "etapas_permitidas" (por omissão só `e3e`; se outras etapas
estiverem permitidas, podes usá-las). e4/e5 são fechados automaticamente pelo runtime, não os
chames. Cada etapa só se chama uma vez. Depois de executar as etapas permitidas e propor
achados reais com prova, responde done.

Verificadores aceites em witness.verifier (campos em expect): body_contains (contains),
status (status), header_absent/header_weak (header), header_value/header_regex (header+value/regex),
framing ({}), cookie_flag (cookie+flag+present), cors_reflect (origin),
location_host (host), marker_echo (marker), verbatim/context (needle), error_signature ({}),
bool_diff (min_delta). Sempre com request, expect e control com o MESMO expect e um
control.request diferente do request (ex.: parâmetro benigno).

Regras: uma ação por turno; só as etapas permitidas; não inventes resultados. O E4 reexecuta
propostas: sem request, expect e control a proposta é recusada. Quando não houver próximo
passo útil, responde done.
"""

_PROFILE_BUDGET = {
    "avulso": (12, 30),
    "quick": (12, 30),
    "standard": (16, 40),
    "deep": (24, 60),
}


def _norm_request(req: Any) -> Any:
    if not isinstance(req, dict):
        return req
    return {k: req.get(k) for k in ("method", "url", "headers", "body", "origin") if k in req}


def _norm_witness(w: Any) -> Any:
    if not isinstance(w, dict):
        return w
    out = {}
    for key in ("kind", "verifier"):
        if key in w:
            out[key] = w[key]
    if "request" in w:
        out["request"] = _norm_request(w["request"])
    if "compare" in w:
        comp = w["compare"]
        if isinstance(comp, dict):
            comp = dict(comp)
            if "request" in comp:
                comp["request"] = _norm_request(comp["request"])
            out["compare"] = comp
        else:
            out["compare"] = comp
    if "expect" in w:
        out["expect"] = w["expect"]
    control = w.get("control")
    if isinstance(control, dict):
        ctrl = {}
        if "request" in control:
            ctrl["request"] = _norm_request(control["request"])
        if "expect" in control:
            ctrl["expect"] = control["expect"]
        if "compare" in control:
            comp = control["compare"]
            if isinstance(comp, dict):
                comp = dict(comp)
                if "request" in comp:
                    comp["request"] = _norm_request(comp["request"])
                ctrl["compare"] = comp
            else:
                ctrl["compare"] = comp
        out["control"] = ctrl
    elif "control" in w:
        out["control"] = control
    return out


def _norm_cwe(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [str(c) for c in value if isinstance(c, (str, int))][:4]
    return [str(value)]


def _action_identity(tool: str, args: dict) -> dict:
    """Só os campos que a ferramenta realmente consome entram na identidade."""
    if tool == "stage.run":
        return {"stage": args.get("stage")}
    if tool == "kb.query":
        return {"q": args.get("q") or args.get("cve"), "depth": args.get("depth"),
                "max_nodes": args.get("max_nodes"), "relations": args.get("relations")}
    if tool == "propose":
        witness = args.get("witness") if isinstance(args.get("witness"), dict) else {}
        request = witness.get("request") if isinstance(witness, dict) else None
        endpoint = args.get("endpoint") or (request or {}).get("url") or ""
        return {
            "title": args.get("title") or "",
            "endpoint": endpoint,
            "cwe": _norm_cwe(args.get("cwe")),
            "payload": args.get("payload") or "",
            "severity": args.get("severity") or "medium",
            "thought": args.get("thought") or "",
            "witness": _norm_witness(witness),
        }
    return {}


def _action_id(tool: str, args: dict) -> str:
    raw = json.dumps({"tool": tool, "args": _action_identity(tool, args)},
                     sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(raw.encode("utf-8", "replace")).hexdigest()[:16]


def _deadline_expired(ctx) -> bool:
    deadline = float(ctx.state.get("deadline") or 0)
    return bool(deadline and time.time() >= deadline)


def _resumo(value: Any, limit: int = 4000) -> Any:
    """Resultado para o trace: redigido e limitado, sem perder o que é pequeno."""
    redigido = redact_data(value)
    texto = json.dumps(redigido, ensure_ascii=False, sort_keys=True, default=str)
    if len(texto) <= limit:
        return redigido
    return {"truncado": True, "preview": texto[:limit]}


def _url_scope_ok(scope: dict | None, url: str) -> bool:
    if not url:
        return False
    try:
        host = urlsplit(url).hostname or ""
    except ValueError:
        return False
    return scope_mod.host_allowed(scope, host) and scope_mod.url_allowed(scope, url)


def _request_allowed(scope: dict | None, request: Any) -> bool:
    """Pedido de testemunho/controle/comparação dentro do escopo?"""
    if not isinstance(request, dict):
        return False
    url = str(request.get("url") or "")
    if not url or not _url_scope_ok(scope, url):
        return False
    return scope_mod.method_allowed(scope, str(request.get("method") or "GET"))


def _redact_witness(w: Any) -> Any:
    """Witness sem credenciais no trace; URLs também passam por redação."""
    data = redact_data(w if isinstance(w, dict) else {})
    if not isinstance(data, dict):
        return data
    for key in ("request", "compare"):
        req = data.get(key)
        if isinstance(req, dict) and req.get("url"):
            req["url"] = redact_url(req["url"])
    control = data.get("control")
    if isinstance(control, dict):
        req = control.get("request")
        if isinstance(req, dict) and req.get("url"):
            req["url"] = redact_url(req["url"])
        exp = control.get("expect")
        if isinstance(exp, dict) and exp.get("baseline_url"):
            exp["baseline_url"] = redact_url(exp["baseline_url"])
    exp = data.get("expect")
    if isinstance(exp, dict) and exp.get("baseline_url"):
        exp["baseline_url"] = redact_url(exp["baseline_url"])
    return data


def _action_args(tool: str, args: dict) -> Any:
    """Argumentos para a trilha, sem credenciais nem URLs sensíveis."""
    if tool == "propose":
        seguro = dict(args)
        if seguro.get("title"):
            seguro["title"] = redact_text(seguro["title"])
        if seguro.get("thought"):
            seguro["thought"] = redact_text(seguro["thought"])
        if seguro.get("payload"):
            seguro["payload"] = redact_text(seguro["payload"])
        if seguro.get("endpoint"):
            seguro["endpoint"] = redact_url(seguro["endpoint"])
        if isinstance(seguro.get("witness"), dict):
            seguro["witness"] = _redact_witness(seguro["witness"])
        return redact_data(seguro)
    return redact_data(args)


def parse_action(reply: str) -> tuple[dict | None, str]:
    """Um objeto JSON por turno; ferramentas fora da lista são recusadas."""
    text = (reply or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", text).strip()
    m = _JSON.search(text)
    if not m:
        return None, "não há um objeto JSON na resposta"
    try:
        obj = json.loads(m.group(0))
    except ValueError as exc:
        return None, "JSON inválido: " + str(exc)[:80]
    if not isinstance(obj, dict):
        return None, "a resposta não é um objeto"
    tool = str(obj.get("tool") or "")
    if tool not in TOOLS:
        return None, "ferramenta desconhecida: " + (tool or "vazia")
    args = obj.get("args")
    if args is None:
        args = {}
    if not isinstance(args, dict):
        return None, "args tem de ser um objeto"
    obj["args"] = args
    return obj, ""


def _context(ctx, graph: RunGraph, allowed: list[str], results: dict[str, StageResult],
             notes: list[str]) -> str:
    lines = [
        "alvo: %s=%s" % (ctx.asset.kind, ctx.asset.value),
        "etapas permitidas: " + ", ".join(allowed),
        "etapas já executadas: " + (", ".join(results) or "nenhuma"),
        "nós no grafo do run: " + str(len(graph.to_dict().get("nodes") or [])),
    ]
    data = graph.to_dict()
    if data.get("nodes"):
        resumo = [{"id": n.get("id"), "kind": n.get("kind")} for n in data["nodes"][:20]]
        lines.append("grafo: " + json.dumps(resumo, ensure_ascii=False)[:1800])
    if notes:
        lines.append("últimas observações: " + " | ".join(notes[-4:]))
    return "\n".join(lines)


def _stage_tool(ctx, stage: str, allowed: set[str], graph: RunGraph,
                results: dict[str, StageResult], notes: list[str],
                allow_final: bool = False) -> dict[str, Any]:
    if stage not in allowed:
        return {"ok": False, "error": "etapa não permitida: " + stage}
    if stage in FINAL_STAGES:
        if not allow_final:
            return {"ok": False, "error": "etapa não executável pelo agente: " + stage}
    elif stage not in RUNNABLE_STAGES:
        return {"ok": False, "error": "etapa não executável pelo agente: " + stage}
    from .cli import _load, _store
    from .contract import dump

    try:
        res = _load(stage).run(ctx)
        res.status = "failed" if getattr(res, "errors", None) else "done"
    except Exception as exc:  # noqa: BLE001 - uma etapa que cai não mata o run
        res = StageResult(stage=stage, errors=[repr(exc)[:200]])
        res.status = "failed"
    res.seconds = round(float(getattr(res, "seconds", 0.0) or 0.0), 3)
    results[stage] = res
    ctx.state[stage] = res
    try:
        # O worker lê progress/<stage>.json para marcar a fase como concluída ao vivo.
        _store(ctx.workdir, stage, res, ctx)
        dump(os.path.join(ctx.workdir, "stage-%s.json" % stage), res)
    except Exception:  # noqa: BLE001 - progresso é otimização, não mata o run
        pass
    nid = "stage:" + stage
    graph.add_node(nid, "stage", stage=stage, status=res.status,
                   observations=len(res.observations), candidates=len(res.candidates),
                   errors=len(res.errors))
    graph.add_edge("asset:" + ctx.asset.value, "ran", nid)
    for idx, obs in enumerate(res.observations[:200]):
        oid = "obs:%s:%d" % (stage, idx)
        graph.add_node(oid, obs.kind or "observation", stage=obs.stage, tool=obs.tool,
                       target=obs.target, data=_resumo(obs.data, 1200))
        graph.add_edge(nid, "observed", oid)
    for idx, cand in enumerate(res.candidates[:200]):
        cid = "candidate:%s:%d" % (stage, idx)
        graph.add_node(cid, "candidate", title=cand.title, cve=list(cand.cve),
                       severity=cand.severity, endpoint=redact_url(cand.endpoint))
        graph.add_edge(nid, "proposed", cid)
    summary = "%s: %d observações, %d candidatos, %d erros" % (
        stage, len(res.observations), len(res.candidates), len(res.errors))
    notes.append(summary)
    return {"ok": True, "stage": stage, "status": res.status,
            "observations": len(res.observations), "candidates": len(res.candidates),
            "errors": res.errors[:2]}


def _kb_tool(kb: KB | None, args: dict) -> dict[str, Any]:
    if kb is None:
        return {"ok": False, "error": "grafo indisponível"}
    q = str(args.get("q") or args.get("cve") or "").strip()
    if not q:
        return {"ok": False, "error": "q vazia"}
    try:
        depth = int(args.get("depth") or 1)
        max_nodes = int(args.get("max_nodes") or 40)
    except (TypeError, ValueError):
        return {"ok": False, "error": "depth/max_nodes têm de ser inteiros"}
    relations = args.get("relations")
    if not isinstance(relations, list):
        relations = None
    if hasattr(kb, "subgraph"):
        sub = kb.subgraph([q], depth=depth, relations=relations, max_nodes=max_nodes)
    else:  # compatibilidade enquanto o método não existe no checkout
        sub = {"seeds": [q] if q in kb.n else [], "nodes": [], "edges": [], "truncated": False}
    out: dict[str, Any] = {"ok": True, "q": q, "subgraph": sub}
    if q.upper().startswith("CVE-"):
        row = kb.cve(q.upper())
        if row:
            out["cve"] = row
    return out


def _propose(ctx, args: dict, results: dict[str, StageResult], graph: RunGraph) -> dict[str, Any]:
    """Cria um Candidate com Witness; quem decide se presta é o E4."""
    scope = ctx.state.get("scope")
    if scope is None:
        scope = scope_mod.active()
    if not scope_mod.class_allowed(scope, "logic"):
        return {"ok": False, "error": "classe logic excluída pelo scope"}
    witness = args.get("witness")
    if not isinstance(witness, dict):
        return {"ok": False, "error": "witness tem de ser um objeto"}
    cwe_raw = args.get("cwe")
    if cwe_raw is None:
        cwe: list[str] = []
    elif isinstance(cwe_raw, str):
        cwe = [cwe_raw]
    elif isinstance(cwe_raw, list):
        cwe = [str(c) for c in cwe_raw if isinstance(c, (str, int))][:4]
    else:
        return {"ok": False, "error": "cwe tem de ser lista ou texto"}
    for key in ("request", "expect", "control", "compare"):
        valor = witness.get(key)
        if valor is not None and not isinstance(valor, dict):
            return {"ok": False, "error": "witness.%s tem de ser um objeto" % key}
    p = agent.Proposal(
        title=str(args.get("title") or ""),
        endpoint=str(args.get("endpoint") or ""),
        witness=witness,
        cwe=cwe,
        payload=str(args.get("payload") or ""),
        severity=str(args.get("severity") or "medium"),
        note=str(args.get("thought") or "")[:400],
    )
    ok, why = p.valid()
    if not ok:
        return {"ok": False, "error": "proposta inválida: " + why}
    if p.endpoint and not _url_scope_ok(scope, p.endpoint):
        return {"ok": False, "error": "endpoint fora do scope: " + p.endpoint}
    pedidos = [
        ("witness.request", p.witness.get("request")),
        ("witness.control.request", (p.witness.get("control") or {}).get("request")),
        ("witness.compare.request", (p.witness.get("compare") or {}).get("request")),
        ("witness.control.compare.request",
         ((p.witness.get("control") or {}).get("compare") or {}).get("request")),
    ]
    for nome, req in pedidos:
        if req is None:
            continue
        if not _request_allowed(scope, req):
            return {"ok": False, "error": "%s fora do scope" % nome}
    for dono in (p.witness, p.witness.get("control") or {}):
        exp = dono.get("expect") or {}
        if isinstance(exp, dict) and exp.get("baseline_url"):
            if not _request_allowed(scope, {"method": "GET", "url": str(exp["baseline_url"])}):
                return {"ok": False, "error": "baseline_url fora do scope"}
    w = p.witness
    safe_title = redact_text(p.title)
    safe_note = redact_text(p.note)
    wit = Witness(
        kind=str(w.get("kind") or "http"),
        verifier=str(w.get("verifier") or "body_contains"),
        request=dict(w.get("request") or {}),
        expect=dict(w.get("expect") or {}),
        control=dict(w.get("control") or {}),
        compare=w.get("compare") if isinstance(w.get("compare"), dict) else None,
        samples=2,
        note="proposto pelo orquestrador: " + safe_note,
    )
    cand = Candidate(stage="e3e", title=safe_title, cwe=p.cwe,
                     endpoint=p.endpoint or wit.request.get("url", ""),
                     payload=p.payload, severity=p.severity, confidence="proved",
                     reachability="proved", witness=wit, proof="witness",
                     evidence={"note": safe_note})
    res = results.get("e3e") or StageResult(stage="e3e")
    res.candidates.append(cand)
    results["e3e"] = res
    ctx.state["e3e"] = res
    pid = _action_id("propose", args)
    ev = write_evidence(ctx, "agent-proposal-%s.json" % pid,
                        json.dumps({"title": safe_title, "endpoint": redact_url(cand.endpoint),
                                    "witness": _redact_witness(p.witness), "note": safe_note},
                                   ensure_ascii=False, indent=1), stage="e3e")
    cand.evidence.update({"path": ev["path"], "response_path": ev["path"],
                          "evidence_path": ev["path"], "sha256": ev["sha256"]})
    res.evidence.append(ev)
    graph.add_node("candidate:" + pid, "candidate", title=safe_title,
                   endpoint=redact_url(cand.endpoint))
    return {"ok": True, "title": safe_title, "candidatos": len(res.candidates)}


def run_agent(ctx, stages: str, llm=None, budget: agent.Budget | None = None,
              kb: KB | None = None) -> dict[str, StageResult]:
    """Conduz o run por ações do modelo e fecha com E4/E5.

    O retorno é o mesmo dicionário de etapas que o CLI já guarda em `Run.stages`.
    Sem LLM não há fallback silencioso para o pipeline: o chamador tem de decidir.
    """
    if llm is None:
        profile = str(getattr(getattr(ctx, "limits", None), "profile", "") or "")
        llm = agent.llm_for_e3e(profile) or agent.default_llm()
    if llm is None:
        raise LLMMissing("orquestrador agent exige LLM (PROFANUS_LLM_KEY ou REFUSELESS_API_KEY)")
    allowed = [s.strip() for s in str(stages).split(",") if s.strip()]
    allowed_set = set(allowed)
    graph = RunGraph(ctx.run_id, asset=ctx.asset.value)
    graph.add_node("asset:" + ctx.asset.value, "asset", asset_kind=ctx.asset.kind,
                   value=ctx.asset.value)
    results: dict[str, StageResult] = {}
    notes: list[str] = []
    profile = str(getattr(getattr(ctx, "limits", None), "profile", "") or "").lower()
    steps, calls = _PROFILE_BUDGET.get(profile, (16, 40))
    deadline = float(ctx.state.get("deadline") or 0)
    seconds = max(60.0, deadline - time.time()) if deadline else 900.0
    b = budget or agent.Budget(steps=steps, tool_calls=calls, seconds=seconds)
    if deadline:
        restante = max(1.0, deadline - time.time())
        b = agent.Budget(steps=b.steps, tool_calls=b.tool_calls,
                         seconds=min(b.seconds, restante))
    t0 = time.monotonic()
    messages = [{"role": "system", "content": SYSTEM}]
    invalid = 0
    stopped = ""
    seen_actions: set[str] = set()

    for _step in range(max(1, b.steps)):
        if time.monotonic() - t0 > b.seconds or _deadline_expired(ctx):
            stopped = "orçamento de tempo esgotado"
            break
        messages.append({"role": "user", "content": _context(ctx, graph, allowed, results, notes)})
        try:
            reply = llm.ask(messages)
        except Exception as exc:  # noqa: BLE001 - o modelo pode cair
            stopped = "modelo falhou: " + repr(exc)[:160]
            break
        messages.append({"role": "assistant", "content": reply})
        action, why = parse_action(reply)
        if action is None:
            invalid += 1
            messages.append({"role": "user", "content": "Ação inválida: " + why})
            if invalid >= 2:
                stopped = "duas ações inválidas seguidas"
                break
            continue
        invalid = 0
        tool, args = str(action["tool"]), dict(action.get("args") or {})
        if tool == "done":
            stopped = str(args.get("reason") or "modelo concluiu")
            break
        aid = _action_id(tool, args)
        if aid in seen_actions:
            stopped = "sem progresso: ação repetida"
            break
        seen_actions.add(aid)
        if _deadline_expired(ctx):
            stopped = "janela/prazo encerrado"
            break
        try:
            if tool == "stage.run":
                out = _stage_tool(ctx, str(args.get("stage") or ""), allowed_set,
                                  graph, results, notes)
            elif tool == "kb.query":
                out = _kb_tool(kb if kb is not None else KB.get(), args)
                qid = "kb:" + str(args.get("q") or "")
                graph.add_node(qid, "kb-query", query=str(args.get("q") or ""))
                sub = out.get("subgraph") if isinstance(out, dict) else None
                if isinstance(sub, dict):
                    for node in sub.get("nodes") or []:
                        graph.add_node(str(node.get("id")), str(node.get("type") or "kb"),
                                       label=str(node.get("label") or ""))
                        graph.add_edge(qid, "returned", str(node.get("id")))
                    for edge in sub.get("edges") or []:
                        graph.add_edge(str(edge.get("s")), str(edge.get("rel")),
                                       str(edge.get("t")))
            elif tool == "propose":
                out = _propose(ctx, args, results, graph)
            else:  # pragma: no cover - parse_action já filtrou
                out = {"ok": False, "error": "ferramenta desconhecida"}
        except Exception as exc:  # noqa: BLE001 - uma ferramenta malformada não mata o run
            out = {"ok": False, "error": "falha na ferramenta: " + repr(exc)[:200]}
        graph.record_action(aid, tool, _action_args(tool, args), based_on=(),
                            status="done" if out.get("ok") else "error",
                            result=_resumo(out))
        notes.append(tool + ": " + json.dumps(out, ensure_ascii=False)[:300])
        messages.append({"role": "user", "content": "resultado: "
                         + json.dumps(out, ensure_ascii=False)[:3000]})

    if not stopped:
        stopped = "orçamento de passos esgotado"
    graph.add_node("run:stop", "stop", reason=stopped)

    # Fecho determinístico: E4 só promove o que reexecuta; E5 escreve o laudo.
    for stage in FINAL_STAGES:
        if stage not in allowed_set:
            continue
        if stage == "e4" and _deadline_expired(ctx):
            # O replay do E4 fala com o alvo; fora da janela autorizada não corre.
            graph.record_action("final:e4", "stage.run", {"stage": "e4"},
                                status="skipped", result={"error": "janela/prazo encerrado"})
            continue
        if stage == "e5":
            ctx.state.setdefault("finished", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
        aid = "final:" + stage
        if graph.has_action(aid):
            continue
        out = _stage_tool(ctx, stage, allowed_set | {stage}, graph, results, notes,
                          allow_final=True)
        graph.record_action(aid, "stage.run", {"stage": stage}, status="done",
                            result=out)
    graph.save(os.path.join(ctx.workdir, "run-graph.json"))
    with open(os.path.join(ctx.workdir, "actions.jsonl"), "w", encoding="utf-8", newline="\n") as fh:
        for action in graph.actions():
            fh.write(json.dumps(action, ensure_ascii=False, sort_keys=True) + "\n")
    ctx.state["agent_stopped"] = stopped
    ctx.state["run_graph"] = graph.to_dict()
    return results