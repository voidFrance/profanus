"""Redacao de segredos e shell quoting: curl, relatorio (md/json/sarif) e testemunhos."""
from __future__ import annotations

import json
import os
import shlex
import tempfile
import types
import unittest

from profanus import access, access_probes, witness
from profanus.contract import (Asset, Context, Finding, Limits, Verdict, Witness, curl_of,
                               redact_headers, redact_set_cookie)
from profanus.stages import e5_report

SECRET = "s3cr3t-valor"
COOKIE = "sid=sessao-secreta; Path=/; HttpOnly"


class RedactTests(unittest.TestCase):
    def test_cobre_as_chaves_em_form_e_json(self) -> None:
        keys = ("password", "passwd", "pwd", "pass", "senha", "token", "secret",
                "api_key", "authorization", "cookie")
        for key in keys:
            with self.subTest(key=key):
                form = access.redact("%s=%s&x=1" % (key, SECRET))
                self.assertNotIn(SECRET, form)
                self.assertIn(key + "=***", form)
                body = access.redact(json.dumps({key: SECRET}))
                self.assertNotIn(SECRET, body)
                self.assertEqual(json.loads(body)[key], "***")

    def test_authorization_com_espaco_nao_deixa_o_token(self) -> None:
        out = access.redact("authorization=Bearer " + SECRET)
        self.assertNotIn(SECRET, out)
        self.assertNotIn("Bearer", out)

    def test_url_com_userinfo_e_parametros_sensiveis(self) -> None:
        out = access.redact("https://user:pass@example.test/path?token=%s&x=1" % SECRET)
        self.assertNotIn("pass@", out)
        self.assertNotIn(SECRET, out)
        self.assertIn("user:***@example.test", out)
        self.assertIn("token=***", out)

    def test_set_cookie_guarda_nome_e_flags_sem_valor(self) -> None:
        out = redact_set_cookie("sid=abc; Path=/; HttpOnly; SameSite=Lax")
        self.assertEqual(out, "sid=***; Path=/; HttpOnly; SameSite=Lax")
        headers = redact_headers({"Set-Cookie": "sid=abc; Path=/; Secure"})
        self.assertEqual(headers["Set-Cookie"], "sid=***; Path=/; Secure")

    def test_evidence_redige_login_url_e_superficie(self) -> None:
        acct = access.Account(
            name="alice",
            login={"method": "POST", "url": "https://u:p@lab.test/login?token=" + SECRET,
                   "body": "username=alice&password=" + SECRET})
        surf = access.Surface(login=["https://lab.test/login?api_key=" + SECRET],
                              idor=["https://lab.test/api/{id}?secret=" + SECRET])
        text = access.evidence([acct], surf)
        self.assertNotIn(SECRET, text)
        self.assertNotIn("u:p@", text)
        self.assertIn("token=***", text)
        self.assertIn("api_key=***", text)


class CurlTests(unittest.TestCase):
    def test_headers_sensiveis_e_corpo_sao_redigidos(self) -> None:
        cmd = curl_of({
            "method": "POST",
            "url": "https://u:p@lab.test/x?token=" + SECRET,
            "headers": {"Cookie": "sid=" + SECRET, "Authorization": "Bearer " + SECRET,
                        "Set-Cookie": COOKIE, "X-Test": "ok"},
            "body": "username=alice&password=" + SECRET,
        })
        self.assertNotIn(SECRET, cmd)
        self.assertNotIn("u:p@", cmd)
        self.assertIn("-H 'Cookie: ***'", cmd)
        self.assertIn("-H 'Authorization: ***'", cmd)
        self.assertIn("Set-Cookie: sid=***; Path=/; HttpOnly", cmd)
        self.assertIn("-H 'X-Test: ok'", cmd)
        self.assertIn("password=***", cmd)

    def test_metodo_e_url_sao_shell_safe(self) -> None:
        cmd = curl_of({"method": "GET; touch /tmp/pwn", "url": "https://lab.test/a?x=1"})
        argv = shlex.split(cmd.split(" | ")[0])
        self.assertIn("GET; TOUCH /TMP/PWN", argv)   # um so argumento do -X
        self.assertNotIn("touch", argv)
        cmd2 = curl_of({"method": "GET", "url": "https://lab.test/'; touch /tmp/pwn; echo '"})
        argv2 = shlex.split(cmd2.split(" | ")[0])
        self.assertTrue(any("touch /tmp/pwn" in a and " " in a for a in argv2))
        self.assertNotIn("touch", argv2)


def _finding() -> Finding:
    return Finding(
        stage="e3b", title="IDOR/BOLA — uma conta le o recurso de outra",
        cwe=["CWE-639"], endpoint="https://u:p@lab.test/api?token=" + SECRET,
        payload=COOKIE, severity="high", cvss=8.0, reachability="proved",
        confidence="proved",
        evidence={
            "request": {"method": "GET", "url": "https://lab.test/api?token=" + SECRET,
                        "headers": {"Cookie": "sid=" + SECRET,
                                    "Authorization": "Bearer " + SECRET,
                                    "Set-Cookie": COOKIE}},
            "headers": {"set-cookie": COOKIE},
            "note": "resposta com authorization=Bearer " + SECRET,
        },
        witness=Witness(
            kind="http", verifier="body_contains",
            request={"method": "GET", "url": "https://lab.test/api?token=" + SECRET,
                     "headers": {"Cookie": "sid=" + SECRET}},
            expect={"contains": "alice@lab.test"},
            control={"request": {"method": "GET", "url": "https://lab.test/api/2",
                                 "headers": {"Cookie": "sid=" + SECRET}},
                     "expect": {"contains": "alice@lab.test"}}),
        verdict=Verdict(ok=True, verifier="body_contains",
                        reason="header presente: set-cookie=" + COOKIE),
        id="F-01", instances=["https://lab.test/api?token=" + SECRET],
    )


class ReportTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp()
        self.ctx = types.SimpleNamespace(
            run_id="r1", asset=Asset(kind="domain", value="lab.test"), workdir=self.tmp,
            limits=Limits(), state={"e5_findings": [_finding()]})

    def test_md_json_sarif_nao_expoem_segredos(self) -> None:
        e5_report.run(self.ctx)
        for name in ("report.md", "report.json", "report.sarif"):
            with self.subTest(name=name):
                with open(os.path.join(self.tmp, name), encoding="utf-8") as fh:
                    text = fh.read()
                self.assertNotIn(SECRET, text)
                self.assertNotIn("sessao-secreta", text)
                self.assertNotIn("u:p@", text)
                self.assertNotIn("Bearer", text)
        with open(os.path.join(self.tmp, "report.json"), encoding="utf-8") as fh:
            data = json.load(fh)
        payload = data["findings"][0]["payload"]
        self.assertEqual(payload, "sid=***; Path=/; HttpOnly")
        request = data["findings"][0]["witness"]["request"]
        self.assertEqual(request["headers"]["Cookie"], "***")

    def test_repro_fallback_e_shell_safe(self) -> None:
        f = _finding()
        f.witness = None
        f.endpoint = "https://lab.test/'; touch /tmp/pwn; echo '"
        f.payload = "q='$(id)'"
        cmd = e5_report._repro(f)
        argv = shlex.split(cmd.split(" | ")[0])
        self.assertNotIn("touch", argv)
        self.assertTrue(any("touch /tmp/pwn" in a for a in argv))


class AccessProbeTests(unittest.TestCase):
    def _ctx(self) -> access.Context:
        return Context(run_id="t", asset=Asset(kind="domain", value="lab.test"),
                       workdir=tempfile.mkdtemp(prefix="profanus-redact-"),
                       limits=Limits(timeout=5, rps=50.0), state={})

    def test_witness_e_evidencia_nao_guardam_cookie_de_sessao(self) -> None:
        alice = access.Account(name="alice", role="user", ident="1", marker="alice@lab.test",
                               ok=True, headers={"Cookie": "sid=alice-secret"})
        bob = access.Account(name="bob", role="user", ident="2", marker="bob@lab.test",
                             ok=True, headers={"Cookie": "sid=bob-secret"})
        surf = access.Surface(base="http://lab.test",
                              idor=["http://lab.test/api/users/{id}"])

        def http(url, timeout=20, origin=None, headers=None, method="GET", body=None):
            who = "alice@lab.test" if url.endswith("/1") else "bob@lab.test"
            return 200, {}, (who + " token=" + SECRET).encode()

        ctx = self._ctx()
        ctx.state["http_full"] = http
        cands = access_probes.run_class("idor", ctx, surf, [alice, bob], http, 5)
        self.assertTrue(cands)
        cand = cands[0]
        cookie = cand.witness.request["headers"]["Cookie"]
        self.assertNotIn("sid=", cookie)
        self.assertIn("***", cookie)
        control_cookie = cand.witness.control["request"]["headers"]["Cookie"]
        self.assertNotIn("sid=", control_cookie)
        with open(cand.evidence["path"], encoding="utf-8") as fh:
            evidence_text = fh.read()
        self.assertNotIn("sid=", evidence_text)
        self.assertNotIn(SECRET, evidence_text)
        # O replay do E4 usa o transporte com vault: o placeholder nao quebra a prova.
        verdict = witness.verify(cand.witness, ctx.state["http_full"], timeout=5)
        self.assertTrue(verdict.ok, verdict.reason)


if __name__ == "__main__":
    unittest.main(verbosity=2)