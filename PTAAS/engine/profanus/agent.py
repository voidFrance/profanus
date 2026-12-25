"""F5 — o explorador. Uma ferramenta de candidatos, nunca um juiz.

O agente recebe o que o funil ja sabe (hosts, endpoints, contas, achados e o que ficou por
testar), duas ferramentas (http e browser) e um orcamento; devolve CANDIDATOS no formato
`Witness`. Quem decide e o E4, como para o resto do motor: um candidato que nao reexecuta
cai, mesmo que o modelo o tenha escrito com toda a confianca. E por isso que este modulo
nao tem (nem pode ter) forma de promover nada: so de propor.

O laco e estreito de proposito: uma accao por turno, um objecto JSON, validado antes de
correr. Um modelo que fala demais gasta tokens; um que inventa nomes de ferramentas gasta
uma segunda tentativa e, se insistir, para.

Tres adaptadores:
  - `NodecodeRPC` — o real, sem chave: fala com o organismo local por `nodecode rpc`.
  - `OpenAIChat` — para uma maquina sem nodecode (env PROFANUS_LLM_URL/KEY/MODEL).
  - `ScriptedLLM` / `CallableLLM` — os testes, sem rede.
"""
from __future__ import annotations

import json
import os
import re
import selectors
import shutil
import subprocess
import time
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Callable

# --- orcamento -------------------------------------------------------------


@dataclass
class Budget:
    """O tecto de um run do agente. Passado o tecto, para e diz por que parou."""
    steps: int = 8              # turnos do modelo
    tool_calls: int = 24        # chamadas as ferramentas
    seconds: float = 240.0      # parede


def _now() -> float:
    return time.monotonic()


# --- propostas -------------------------------------------------------------


@dataclass
class Proposal:
    """Um candidato proposto pelo agente. A prova fica em `witness` (o mesmo formato do E4)."""
    title: str
    endpoint: str
    witness: dict[str, Any] = field(default_factory=dict)
    cwe: list[str] = field(default_factory=list)
    payload: str = ""
    severity: str = "medium"
    note: str = ""

    def valid(self) -> tuple[bool, str]:
        """Sem pedido, sem o que verificar e sem controlo, nao e uma proposta — e uma frase."""
        if not (self.title or "").strip():
            return False, "titulo vazio"
        w = self.witness or {}
        req = w.get("request") or {}
        if not str(req.get("url") or ""):
            return False, "witness.request.url vazio"
        exp = w.get("expect") or {}
        if not exp:
            return False, "witness.expect vazio (o que tem de ser verdade?)"
        ctrl = w.get("control") or {}
        creq = ctrl.get("request") or {}
        if not creq:
            return False, "falta o controlo (o pedido irmao que tem de FALHAR)"
        if ctrl.get("expect") != exp:
            return False, "expect do controlo tem de ser o do testemunho"
        if _request_sig(req) == _request_sig(creq):
            return False, "o controlo tem de ser um pedido diferente"
        verifier = str(w.get("verifier") or "body_contains")
        if verifier not in AGENT_VERIFIERS:
            return False, "verificador desconhecido: " + verifier
        if not str(self.endpoint or req.get("url") or ""):
            return False, "endpoint vazio"
        return True, ""


def _request_sig(req: dict) -> tuple:
    headers = req.get("headers") or {}
    if not isinstance(headers, dict):
        headers = {}
    frozen = tuple(sorted((str(k).lower(), str(v)) for k, v in headers.items()))
    return (
        str(req.get("method") or "GET").upper(),
        str(req.get("url") or ""),
        str(req.get("body") or ""),
        frozen,
    )


SEVERITIES = ("critical", "high", "medium", "low", "info")
# Os verificadores que o E4 sabe reexecutar. Um nome inventado pelo modelo não passa.
AGENT_VERIFIERS = frozenset({
    "header_absent", "context", "header_value", "cors_reflect", "location_host",
    "marker_echo", "header_regex", "max_age_lt", "cookie_flag", "header_weak",
    "framing", "status", "body_contains", "catchall", "verbatim", "error_signature",
    "bool_diff",
})
FAST_MODEL = "deepseek-v4.1-flash-abliterated-fast"
FAST_URL = "https://api.refuseless.com/v1/chat/completions"

# --- o protocolo -----------------------------------------------------------


class LLM:
    """Um modelo que responde texto a uma lista de mensagens (`role`/`content`)."""

    name = "llm"

    def ask(self, messages: list[dict]) -> str:          # pragma: no cover - interface
        raise NotImplementedError


def _render(messages: list[dict]) -> str:
    """Uma conversa em texto: e o que o `nodecode rpc` recebe como prompt unico."""
    return "\n\n".join(str(m.get("content") or "") for m in messages if m.get("content"))


class ScriptedLLM(LLM):
    """Respostas fixas, por ordem. Serve para testar o laco sem rede.

    Uma entrada pode ser uma string (a resposta) ou um callable(messages) -> str, para
    roteiros que dependem do que as ferramentas devolveram.
    """

    name = "scripted"

    def __init__(self, replies: list[Any]) -> None:
        self.replies = list(replies)
        self.calls = 0

    def ask(self, messages: list[dict]) -> str:
        self.calls += 1
        if not self.replies:
            raise RuntimeError("ScriptedLLM esgotado")
        nxt = self.replies.pop(0)
        return nxt(messages) if callable(nxt) else str(nxt)


class CallableLLM(LLM):
    """Um roteiro que le as mensagens (o estado das ferramentas) e decide o proximo passo."""

    name = "callable"

    def __init__(self, fn: Callable[[list[dict]], str]) -> None:
        self.fn = fn
        self.calls = 0

    def ask(self, messages: list[dict]) -> str:
        self.calls += 1
        return self.fn(messages)


class OpenAIChat(LLM):
    """Um endpoint compativel com OpenAI. Sem nodecode a mao, e este."""

    name = "openai"

    def __init__(self, url: str = "", key: str = "", model: str = "",
                 timeout: int = 120, reasoning: str = "") -> None:
        self.url = url or os.environ.get("PROFANUS_LLM_URL", "https://api.openai.com/v1/chat/completions")
        self.key = key or os.environ.get("PROFANUS_LLM_KEY", "")
        self.model = model or os.environ.get("PROFANUS_LLM_MODEL", "gpt-4o-mini")
        self.timeout = timeout
        self.reasoning = reasoning

    @staticmethod
    def available() -> bool:
        return bool(os.environ.get("PROFANUS_LLM_KEY"))

    def request_body(self, messages: list[dict]) -> dict:
        body: dict[str, Any] = {"model": self.model, "messages": messages, "temperature": 0.2}
        if self.reasoning:
            body["reasoning_effort"] = self.reasoning
        return body

    def ask(self, messages: list[dict]) -> str:
        body = json.dumps(self.request_body(messages)).encode()
        req = urllib.request.Request(self.url, data=body, method="POST", headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + self.key})
        with urllib.request.urlopen(req, timeout=self.timeout) as r:
            data = json.loads(r.read().decode("utf-8", "replace"))
        try:
            return str(data["choices"][0]["message"]["content"] or "")
        except (KeyError, IndexError, TypeError) as e:
            raise RuntimeError("resposta sem choices: " + repr(e)[:80]) from e


class RateLimited(RuntimeError):
    """A conta do modelo respondeu 429 — vale a pena esperar e repetir."""


class NodecodeRPC(LLM):
    """O organismo local, por `nodecode rpc`: um turno por pergunta, sem chave.

    O protocolo (medido, nao suposto): escreve-se UMA linha `start_turn` no stdin e leem-se
    as frames do stdout ate `turn.completed`. O texto do assistente NAO vem na frame de
    conclusao — vem nas frames `turn.assistant_message_completed`, em
    `payload.frame.event.payload.message.content`.
    """

    name = "nodecode"

    def __init__(self, model: str = "", provider: str = "", effort: str = "low",
                 timeout: int = 180, binary: str = "", retries: int = 1,
                 retry_wait: float = 10.0) -> None:
        self.model = model or os.environ.get("PROFANUS_LLM_MODEL", "")
        self.provider = provider or os.environ.get("PROFANUS_LLM_PROVIDER", "")
        self.effort = effort
        self.timeout = timeout
        self.binary = binary or shutil.which("nodecode") or ""
        # a chave gratuita do nodecode da 30 pedidos por minuto: um orcamento largo passa-o.
        # Sem esta espera, um 429 no passo 12 deitava fora o trabalho todo do run.
        self.retries = retries
        self.retry_wait = retry_wait

    @staticmethod
    def available() -> bool:
        return bool(shutil.which("nodecode"))

    def ask(self, messages: list[dict]) -> str:
        """Um turno; se a conta disser 429, espera e tenta mais uma vez."""
        try:
            return self._ask_once(messages)
        except RateLimited as e:
            if self.retries < 1:
                raise RuntimeError(str(e)) from None
            time.sleep(self.retry_wait)
            return self._ask_once(messages)

    def _ask_once(self, messages: list[dict]) -> str:
        if not self.binary:
            raise RuntimeError("sem nodecode no PATH")
        request: dict[str, Any] = {"prompt": _render(messages), "effort": self.effort}
        if self.model:
            request["model"] = self.model
        if self.provider:
            request["provider"] = self.provider
        line = json.dumps({"type": "start_turn", "request": request}, ensure_ascii=False)
        proc = subprocess.Popen([self.binary, "rpc"], stdin=subprocess.PIPE,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                text=True, bufsize=1)
        deadline = _now() + self.timeout
        out: list[str] = []
        try:
            assert proc.stdin is not None and proc.stdout is not None
            proc.stdin.write(line + "\n")
            proc.stdin.flush()
            sel = selectors.DefaultSelector()
            sel.register(proc.stdout, selectors.EVENT_READ)
            while _now() < deadline:
                if not sel.select(timeout=1.0):
                    continue
                raw = proc.stdout.readline()
                if not raw:
                    break
                if "turn.assistant_message_completed" in raw:
                    try:
                        frame = json.loads(raw)
                        msg = (frame.get("payload") or {}).get("frame", {}).get("event", {}) \
                            .get("payload", {}).get("message", {}) or {}
                        text = msg.get("content")
                        if text:
                            out.append(str(text))
                    except (ValueError, AttributeError):
                        pass
                elif "turn.completed" in raw:
                    break
                elif "turn.failed" in raw or "turn.cancelled" in raw:
                    why = raw.strip()[:160]
                    if "429" in why or "rate limit" in why.lower():
                        raise RateLimited(why)
                    raise RuntimeError(why)
        finally:
            try:
                if proc.stdin:
                    proc.stdin.close()
            except OSError:
                pass
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:      # pragma: no cover
                    proc.kill()
        if not out:
            raise RuntimeError("nodecode rpc: turno sem texto (timeout de %ss)" % self.timeout)
        return "\n".join(out)


def default_llm() -> LLM | None:
    """O melhor que existe nesta maquina: nodecode (sem chave), senao a API por env."""
    if NodecodeRPC.available():
        return NodecodeRPC()
    if OpenAIChat.available():
        return OpenAIChat()
    return None


_REASONING_EFFORTS = frozenset({"off", "low", "medium", "high", "xhigh", "max"})
_PROFILE_EFFORT = {
    "avulso": "low",
    "quick": "low",
    "standard": "medium",
    "deep": "high",
}


def reasoning_for_profile(profile: str = "") -> str:
    """Resolve reasoning_effort do Refuseless: env explícita ou mapa por perfil."""
    env_val = (os.environ.get("PROFANUS_LLM_REASONING") or "").strip().lower()
    if env_val in _REASONING_EFFORTS:
        return env_val
    return _PROFILE_EFFORT.get((profile or "").strip().lower(), "low")


def llm_for_e3e(profile: str = "") -> LLM | None:
    """O explorador de produção. Não procura nodecode e não troca de modelo.

    A chave vem de PROFANUS_LLM_KEY ou REFUSELESS_API_KEY. O id fica fixo no
    fast abliterado; reasoning_effort escala por perfil (avulso/quick=low,
    standard=medium, deep=high).
    """
    key = os.environ.get("PROFANUS_LLM_KEY") or os.environ.get("REFUSELESS_API_KEY") or ""
    if not key:
        return None
    url = os.environ.get("PROFANUS_LLM_URL") or FAST_URL
    return OpenAIChat(url=url, key=key, model=FAST_MODEL, reasoning=reasoning_for_profile(profile))


# --- o laco ----------------------------------------------------------------

SYSTEM = """Es um explorador de um motor de pentest. Nao decides nada: propos candidatos e o
motor verifica-os. Cada resposta e UM objecto JSON, nada mais:

  {"thought": "...", "tool": "http",     "args": {"method": "GET", "url": "...", "headers": {}, "body": ""}}
  {"thought": "...", "tool": "browser",  "args": {"url": "..."}}
  {"thought": "...", "tool": "propose", "args": {"title": "...", "endpoint": "...", "cwe": ["CWE-..."], "payload": "...", "severity": "high", "witness": {"request": {"method": "POST", "url": "...", "headers": {}, "body": "..."}, "expect": {"contains": "...", "status": 200}, "control": {"request": {...}, "expect": {...}}}}}
  {"thought": "...", "tool": "done",    "args": {}}

Regras: uma accao por turno; o witness tem de reexecutar sozinho (pedido exacto, o que tem
de ser verdade, e um controlo que tem de FALHAR); usa os valores que ja viste nas respostas
(tokens, ids) e nao inventes. Se nao vale a pena mais nada, responde com "done".

Exemplo de uma proposta boa (o pedido que se repete e o controlo que nao da o mesmo):

{"thought": "o /pay aceita qty negativo e credita", "tool": "propose", "args": {
  "title": "Quantidade negativa credita a conta", "endpoint": "http://alvo/pay",
  "cwe": ["CWE-1284"], "severity": "high", "payload": "token=abc&qty=-5",
  "witness": {
    "request": {"method": "POST", "url": "http://alvo/pay",
                "headers": {"Content-Type": "application/x-www-form-urlencoded"},
                "body": "token=abc&qty=-5"},
    "expect": {"contains": "\"charged\":-50", "status": 200},
    "control": {"request": {"method": "POST", "url": "http://alvo/pay",
                            "headers": {"Content-Type": "application/x-www-form-urlencoded"},
                            "body": "token=abc&qty=1"},
                "expect": {"contains": "\"charged\":-50", "status": 200}}}}}

Repara: o controlo e o MESMO pedido com um valor benigno, e o `expect` dele e o do
testemunho (tem de falhar). Um expect sobre um valor que muda a cada pedido (um saldo, um
contador) nao serve — o motor reexecuta duas vezes."""

_JSON = re.compile(r"\{.*\}", re.S)


def parse_action(reply: str) -> tuple[dict | None, str]:
    """O objecto JSON da resposta (ou a razao por que nao ha um)."""
    text = (reply or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", text).strip()
    m = _JSON.search(text)
    if not m:
        return None, "nao ha um objecto JSON na resposta"
    try:
        obj = json.loads(m.group(0))
    except ValueError as e:
        return None, "JSON invalido: " + str(e)[:80]
    if not isinstance(obj, dict):
        return None, "a resposta nao e um objecto"
    tool = str(obj.get("tool") or "")
    if tool not in ("http", "browser", "propose", "done"):
        return None, "ferramenta desconhecida: " + (tool or "(vazia)")
    args = obj.get("args")
    if args is None:
        args = {}
    if not isinstance(args, dict):
        return None, "args tem de ser um objecto"
    obj["args"] = args
    return obj, ""


def _proposal_from(args: dict) -> tuple[Proposal | None, str]:
    sev = str(args.get("severity") or "medium").lower()
    p = Proposal(title=str(args.get("title") or ""),
                 endpoint=str(args.get("endpoint") or ""),
                 witness=args.get("witness") if isinstance(args.get("witness"), dict) else {},
                 cwe=[str(c) for c in (args.get("cwe") or []) if isinstance(c, str)][:4],
                 payload=str(args.get("payload") or ""),
                 severity=sev if sev in SEVERITIES else "medium",
                 note=str(args.get("thought") or args.get("note") or "")[:400])
    ok, why = p.valid()
    return (p if ok else None), why


def explore(llm: LLM, tools: dict[str, Callable[[dict], str]], context: str,
            budget: Budget | None = None) -> tuple[list[Proposal], dict]:
    """O laco: pergunta, valida, executa, conta. Para quando o orcamento acaba ou o modelo diz done.

    Devolve (propostas, trace). O trace e a evidencia de como se chegou ali — vai para o run.
    """
    b = budget or Budget()
    t0 = _now()
    trace: dict[str, Any] = {"started": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                              "budget": {"steps": b.steps, "tool_calls": b.tool_calls,
                                         "seconds": b.seconds},
                              "steps": [], "stopped": "", "model": getattr(llm, "name", "?")}
    messages = [{"role": "system", "content": SYSTEM},
                {"role": "user", "content": "O que ja se sabe:\n" + (context or "")}]
    proposals: list[Proposal] = []
    calls = 0
    steps = 0
    retried = False
    while steps < b.steps and calls < b.tool_calls and (_now() - t0) < b.seconds:
        steps += 1
        try:
            reply = llm.ask(messages)
        except Exception as e:                            # noqa: BLE001 — o modelo pode cair
            trace["stopped"] = "o modelo falhou no passo %d: %s" % (steps, repr(e)[:120])
            break
        messages.append({"role": "assistant", "content": reply})
        action, why = parse_action(reply)
        if action is None:
            if retried:
                trace["stopped"] = "resposta invalida duas vezes: " + why
                trace["steps"].append({"step": steps, "error": why})
                break
            retried = True
            messages.append({"role": "user", "content": "Resposta invalida (%s). Responde so "
                                                        "com UM objecto JSON, como no inicio." % why})
            trace["steps"].append({"step": steps, "error": why})
            continue
        tool = str(action["tool"])
        args = action["args"]
        row: dict[str, Any] = {"step": steps, "tool": tool, "thought": str(action.get("thought") or "")[:300]}
        if tool == "done":
            trace["steps"].append(row)
            trace["stopped"] = "o modelo disse done"
            break
        if tool == "propose":
            p, bad = _proposal_from(args)
            if p is None:
                messages.append({"role": "user", "content": "Proposta incompleta: " + bad +
                                 ". Um witness precisa de request.url, expect e control."})
                row["error"] = bad
                trace["steps"].append(row)
                continue
            proposals.append(p)
            messages.append({"role": "user", "content": "proposta aceite (o motor vai verifica-la)"})
            row["title"] = p.title
            # a proposta fica no trace: sem ela, um achado derrubado no E4 nao se explica.
            row["witness"] = {k: (str(v)[:400] if not isinstance(v, dict) else v)
                               for k, v in (p.witness or {}).items()}
            trace["steps"].append(row)
            continue
        fn = tools.get(tool)
        if fn is None:
            messages.append({"role": "user", "content": "a ferramenta %s nao existe" % tool})
            row["error"] = "ferramenta ausente"
            trace["steps"].append(row)
            continue
        calls += 1
        t1 = _now()
        try:
            out = fn(args) or ""
        except Exception as e:                            # noqa: BLE001 — a ferramenta nao mata o laco
            out = "erro: " + repr(e)[:150]
        row.update({"args": {k: str(v)[:200] for k, v in args.items()}, "seconds": round(_now() - t1, 2),
                   "result": str(out)[:400]})
        trace["steps"].append(row)
        messages.append({"role": "user", "content": "resultado:\n" + str(out)[:3000]})
    else:
        if steps >= b.steps and not trace["stopped"]:
            trace["stopped"] = "orcamento de passos esgotado (%d)" % b.steps
        elif calls >= b.tool_calls and not trace["stopped"]:
            trace["stopped"] = "orcamento de chamadas esgotado (%d)" % b.tool_calls
    if not trace["stopped"] and (_now() - t0) >= b.seconds:
        trace["stopped"] = "orcamento de tempo esgotado (%.0fs)" % b.seconds
    trace["steps_used"] = steps
    trace["calls_used"] = calls
    trace["seconds_used"] = round(_now() - t0, 1)
    trace["proposals"] = len(proposals)
    return proposals, trace
