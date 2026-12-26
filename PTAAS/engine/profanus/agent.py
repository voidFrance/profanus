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
import urllib.error
import urllib.parse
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
    remediation: str = ""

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
        if verifier in ("header_absent", "header_value", "header_regex", "header_weak") and not str(exp.get("header") or "").strip():
            return False, f"verifier {verifier} exige expect.header"
        if verifier == "body_contains" and not str(exp.get("contains") or "").strip():
            return False, "verifier body_contains exige expect.contains nao vazio"
        if verifier == "marker_echo" and not str(exp.get("marker") or "").strip():
            return False, "verifier marker_echo exige expect.marker"
        if verifier in ("verbatim", "context") and not str(exp.get("needle") or "").strip():
            return False, f"verifier {verifier} exige expect.needle"
        if verifier == "location_host" and not str(exp.get("host") or "").strip():
            return False, "verifier location_host exige expect.host"
        if verifier == "cookie_flag" and not str(exp.get("cookie") or "").strip():
            return False, "verifier cookie_flag exige expect.cookie"
        if verifier == "status" and exp.get("status") is None:
            return False, "verifier status exige expect.status"
        if verifier == "cors_reflect" and not (str(exp.get("origin") or "").strip() or exp.get("wildcard_with_credentials")):
            return False, "verifier cors_reflect exige expect.origin ou wildcard_with_credentials"
        if verifier == "bool_diff":
            cmp_obj = w.get("compare")
            if not isinstance(cmp_obj, dict) or not str((cmp_obj.get("request") or {}).get("url") or ""):
                return False, "verifier bool_diff exige witness.compare.request.url"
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
ORCHESTRATOR_MODEL = "glm-5.3-flash-abliterated"
ORCHESTRATOR_REASONING = "max"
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
                 timeout: int = 120, reasoning: str = "", max_tokens: int = 0) -> None:
        self.url = url or os.environ.get("PROFANUS_LLM_URL", "https://api.openai.com/v1/chat/completions")
        self.key = key or os.environ.get("PROFANUS_LLM_KEY", "")
        self.model = model or os.environ.get("PROFANUS_LLM_MODEL", "gpt-4o-mini")
        self.timeout = timeout
        self.reasoning = reasoning
        self.max_tokens = max_tokens

    @staticmethod
    def available() -> bool:
        return bool(os.environ.get("PROFANUS_LLM_KEY"))

    def request_body(self, messages: list[dict]) -> dict:
        body: dict[str, Any] = {"model": self.model, "messages": messages, "temperature": 0.2}
        if self.reasoning:
            body["reasoning_effort"] = self.reasoning
        if self.max_tokens > 0:
            body["max_tokens"] = self.max_tokens
        return body

    def ask(self, messages: list[dict]) -> str:
        parsed = urllib.parse.urlsplit(self.url)
        host = (parsed.hostname or "").lower()
        if parsed.scheme != "https" and host not in ("127.0.0.1", "localhost", "::1"):
            raise RuntimeError("PROFANUS_LLM_URL deve usar https:// para enviar a chave")
        body = json.dumps(self.request_body(messages)).encode()
        req = urllib.request.Request(self.url, data=body, method="POST", headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + self.key})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                data = json.loads(r.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as e:
            detail = ""
            try:
                detail = e.read(300).decode("utf-8", "replace")
            except Exception:
                pass
            raise RuntimeError(f"HTTP {e.code} do LLM: {detail[:200]}") from e
        try:
            choice = data["choices"][0]
            msg = choice["message"]
            content = msg.get("content")
            if isinstance(content, list):
                content = "".join(
                    str(part.get("text") or "") if isinstance(part, dict) else str(part)
                    for part in content
                )
            text = str(content or "")
            if not text.strip():
                reason = choice.get("finish_reason") or "?"
                rc_len = len(str(msg.get("reasoning_content") or ""))
                raise RuntimeError(f"resposta vazia do LLM (finish_reason={reason}, reasoning={rc_len})")
            return text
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
    """Resolve reasoning_effort dos subagentes no Refuseless: env explícita ou low por padrão."""
    env_val = (
        os.environ.get("PROFANUS_SUBAGENT_REASONING")
        or os.environ.get("PROFANUS_LLM_REASONING")
        or ""
    ).strip().lower()
    if env_val in _REASONING_EFFORTS:
        return env_val
    return "low"


def orchestrator_reasoning() -> str:
    """Resolve reasoning_effort do orquestrador: env explícita ou max por padrão."""
    env_val = (os.environ.get("PROFANUS_ORCHESTRATOR_REASONING") or "").strip().lower()
    if env_val in _REASONING_EFFORTS:
        return env_val
    return ORCHESTRATOR_REASONING


def llm_for_orchestrator() -> LLM | None:
    """O orquestrador de produção (GLM 5.3 Flash abliterated, effort max por padrão).

    A chave vem de PROFANUS_LLM_KEY ou REFUSELESS_API_KEY. Não procura nodecode e
    mantém o modelo fixo em ORCHESTRATOR_MODEL.
    """
    key = os.environ.get("PROFANUS_LLM_KEY") or os.environ.get("REFUSELESS_API_KEY") or ""
    if not key:
        return None
    url = os.environ.get("PROFANUS_LLM_URL") or FAST_URL
    return OpenAIChat(
        url=url,
        key=key,
        model=ORCHESTRATOR_MODEL,
        timeout=120,
        reasoning=orchestrator_reasoning(),
        max_tokens=4096,
    )


def llm_for_e3e(profile: str = "") -> LLM | None:
    """Os subagentes exploradores (e3e). Não procura nodecode e não troca de modelo.

    A chave vem de PROFANUS_LLM_KEY ou REFUSELESS_API_KEY. O id fica fixo no
    deepseek-v4.1-flash-abliterated-fast; reasoning_effort escala por perfil
    (avulso/quick=low, standard=medium, deep=high).
    """
    key = os.environ.get("PROFANUS_LLM_KEY") or os.environ.get("REFUSELESS_API_KEY") or ""
    if not key:
        return None
    url = os.environ.get("PROFANUS_LLM_URL") or FAST_URL
    return OpenAIChat(
        url=url,
        key=key,
        model=FAST_MODEL,
        timeout=35,
        reasoning=reasoning_for_profile(profile),
        max_tokens=2048,
    )


# --- o laco ----------------------------------------------------------------

SYSTEM = """Es um agente de verificacao tecnica de seguranca. Cada resposta e UM unico objecto JSON, sem texto fora do JSON:

  {"thought": "...", "tool": "http",    "args": {"method": "GET", "url": "...", "headers": {}, "body": ""}}
  {"thought": "...", "tool": "browser", "args": {"url": "..."}}
  {"thought": "...", "tool": "propose", "args": {"title": "...", "endpoint": "...", "cwe": ["CWE-79"], "payload": "...", "severity": "high", "remediation": "Correcao concreta para o cliente", "witness": {"verifier": "body_contains", "request": {"method": "GET", "url": "...", "headers": {}, "body": ""}, "expect": {"contains": "...", "status": 200}, "control": {"request": {"method": "GET", "url": "...", "headers": {}, "body": ""}, "expect": {"contains": "...", "status": 200}}}}}
  {"thought": "...", "tool": "done",    "args": {}}

Verificadores aceites em witness.verifier (e campos obrigatorios em expect):
- body_contains: {"contains": "texto_exato", "status": 200} (status opcional)
- status: {"status": 200} (ou lista [200, 403])
- header_absent / header_weak: {"header": "nome-header"} (header_weak aceita "regex")
- header_value / header_regex: {"header": "nome-header", "value": "..."} ou {"header": "...", "regex": "..."}
- framing: {} (verifica ausencia de X-Frame-Options/frame-ancestors)
- cookie_flag: {"cookie": "nome", "flag": "secure", "present": false}
- cors_reflect: {"origin": "https://exemplo.invalid"} ou {"wildcard_with_credentials": true}
- location_host: {"host": "exemplo.invalid"}
- marker_echo: {"marker": "texto", "raw": true}
- verbatim / context: {"needle": "texto"} (context aceita "payload_context": "html")
- error_signature: {} (assinatura de erro de BD)
- bool_diff: {"min_delta": 20} (exige tambem witness.compare.request)

Regras:
1. Uma accao por turno. Use primeiro as rotas reais fornecidas em url_base_ativa, rotas_api_reais, rotas_paginas_reais e endpoints.
2. Respeite estritamente escopo_autorizado (hosts_permitidos, methods, exclusions) e ignore assets estaticos (/_next/image, .css, imagens).
3. O transporte HTTP NAO segue redirects automaticamente: se receber 301/302/307/308, leia o header `location` e faca o GET para a URL indicada (se estiver no host permitido).
4. Cada proposta exige `control.request` DIFERENTE de `request`, com `control.expect` IDENTICO a `expect` (que deve FALHAR no controle).
5. Priorize cves_e_sinais_e2, nao_testado e surface.*; nao repita itens listados em ja_achado e nunca invente rotas ou achados.
6. Em cada proposta, classifique com o ID CWE exato (ex.: CWE-79, CWE-89, CWE-284, CWE-639, CWE-863, CWE-352, CWE-601, CWE-918, CWE-942, CWE-1021, CWE-614, CWE-1004, CWE-1275, CWE-319, CWE-693, CWE-200) e preencha `remediation` com a correcao defensiva especifica para ajudar o cliente.
7. Quando terminar de verificar os caminhos promissores, responda com "done"."""


def system_prompt(has_browser: bool = True) -> str:
    if has_browser:
        return SYSTEM
    return "\n".join(
        line for line in SYSTEM.splitlines()
        if '"tool": "browser"' not in line
    ) + "\nNota: nao ha browser disponivel neste run; use apenas http, propose e done."


def parse_action(reply: str) -> tuple[dict | None, str]:
    """Extrai o primeiro objecto JSON valido com `tool` da resposta."""
    text = (reply or "").strip()
    if not text:
        return None, "nao ha um objecto JSON na resposta"
    decoder = json.JSONDecoder()
    first_err = ""
    found_obj: dict | None = None
    found_any_brace = False
    idx = 0
    while idx < len(text):
        pos = text.find("{", idx)
        if pos < 0:
            break
        found_any_brace = True
        try:
            obj, end = decoder.raw_decode(text, pos)
        except ValueError as e:
            if not first_err:
                first_err = str(e)[:80]
            idx = pos + 1
            continue
        if isinstance(obj, dict) and "tool" in obj:
            found_obj = obj
            break
        idx = max(pos + 1, end)
    if found_obj is None:
        if found_any_brace and first_err:
            if "Unterminated" in first_err or text.count("{") > text.count("}"):
                return None, "nao ha um objecto JSON na resposta"
            return None, "JSON invalido: " + first_err
        return None, "nao ha um objecto JSON na resposta"
    tool = str(found_obj.get("tool") or "")
    if tool not in ("http", "browser", "propose", "done"):
        return None, "ferramenta desconhecida: " + (tool or "(vazia)")
    args = found_obj.get("args")
    if args is None:
        args = {}
    if not isinstance(args, dict):
        return None, "args tem de ser um objecto"
    found_obj["args"] = args
    return found_obj, ""


def _norm_cwe_id(value: Any) -> str:
    raw = str(value or "").strip().upper()
    if raw.startswith("CWE-"):
        num = raw[4:].strip()
        return f"CWE-{num}" if num.isdigit() else ""
    return f"CWE-{raw}" if raw.isdigit() else ""


def _proposal_from(args: dict) -> tuple[Proposal | None, str]:
    sev = str(args.get("severity") or "medium").lower()
    raw_cwe = args.get("cwe")
    if isinstance(raw_cwe, (str, int)):
        cwe_items = [raw_cwe]
    elif isinstance(raw_cwe, list):
        cwe_items = raw_cwe
    else:
        cwe_items = []
    cwes: list[str] = []
    for item in cwe_items:
        norm = _norm_cwe_id(item)
        if norm and norm not in cwes:
            cwes.append(norm)
        if len(cwes) >= 4:
            break
    p = Proposal(title=str(args.get("title") or ""),
                 endpoint=str(args.get("endpoint") or ""),
                 witness=args.get("witness") if isinstance(args.get("witness"), dict) else {},
                 cwe=cwes,
                 payload=str(args.get("payload") or ""),
                 severity=sev if sev in SEVERITIES else "medium",
                 note=str(args.get("thought") or args.get("note") or "")[:400],
                 remediation=str(args.get("remediation") or "").strip()[:600])
    ok, why = p.valid()
    return (p if ok else None), why


def explore(llm: LLM, tools: dict[str, Callable[[dict], str]], context: str,
            budget: Budget | None = None, system: str = "") -> tuple[list[Proposal], dict]:
    """O laco: pergunta, valida, executa, conta. Para quando o orcamento acaba ou o modelo diz done.

    Devolve (propostas, trace). O trace e a evidencia de como se chegou ali — vai para o run.
    """
    b = budget or Budget()
    t0 = _now()
    trace: dict[str, Any] = {"started": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                              "budget": {"steps": b.steps, "tool_calls": b.tool_calls,
                                         "seconds": b.seconds},
                              "steps": [], "stopped": "", "model": getattr(llm, "name", "?")}
    sys_msg = system or system_prompt(has_browser="browser" in tools)
    messages = [{"role": "system", "content": sys_msg},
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
        retried = False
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
