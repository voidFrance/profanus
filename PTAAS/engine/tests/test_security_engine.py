"""Security regression tests for the Python engine (area E).

Run from PTAAS/engine:
  python3 -m unittest tests.test_security_engine
"""
import os
import tempfile
import types
import unittest
from unittest import mock

from profanus import contract, login, scope, witness
from profanus.contract import Asset, Finding, Limits
from profanus.stages import e5_report


def _scope(**change):
    sc = {"host": "alvo.test", "methods": ["GET"], "exclusions": ["/admin"],
          "ports": [443], "verified_ips": ["203.0.113.7"]}
    sc.update(change)
    return sc


class ScopeExclusionProofs(unittest.TestCase):
    def test_security_witness_fetch_honours_scope_exclusions(self):
        """A path excluded by the scope must not be requested by witness.fetch."""
        sc = _scope()
        called = []

        def fake(url, **kw):
            called.append(url)
            return 200, {}, b"ok"

        # control: an allowed path is fetched
        r_ok = witness.fetch({"method": "GET", "url": "https://alvo.test/public"}, fake, scope=sc)
        self.assertEqual(r_ok["status"], 200)
        self.assertEqual(called, ["https://alvo.test/public"])
        called.clear()

        r = witness.fetch({"method": "GET", "url": "https://alvo.test/admin"}, fake, scope=sc)
        self.assertEqual(r["status"], 0)
        self.assertIn("excluida", r.get("error", ""))
        self.assertEqual(called, [], "excluded path /admin was requested")

        r_host = witness.fetch({"method": "GET", "url": "https://evil.test/public"}, fake, scope=sc)
        self.assertEqual(r_host["status"], 0)
        self.assertEqual(called, [], "out-of-scope host was requested")

    def test_security_scope_exclusion_not_bypassed_by_dot_segment(self):
        """A dot-segment or encoded path that resolves to an excluded prefix must stay excluded."""
        sc = _scope()
        # control: the literal path and a normal allowed path
        self.assertFalse(scope.url_allowed(sc, "https://alvo.test/admin"))
        self.assertTrue(scope.url_allowed(sc, "https://alvo.test/public"))
        for bypass in (
            "https://alvo.test/public/../admin",
            "https://alvo.test/%61dmin",
            "https://alvo.test/%2561dmin",
            "https://alvo.test/public/..%2fadmin",
            "https://alvo.test/..;/admin",
        ):
            self.assertFalse(scope.url_allowed(sc, bypass), bypass + " escaped /admin exclusion")


class LoginCredentialLeakProofs(unittest.TestCase):
    def _report(self, password, totp_secret=""):
        with mock.patch.object(login.browser, "dom",
                               return_value=("<html>MARK</html>", 200, 0.1, "")):
            ok, _dom, w = login.browser_login("https://alvo.test/login", "alice", password,
                                              "MARK", totp_secret=totp_secret)
        self.assertTrue(ok)
        tmp = tempfile.TemporaryDirectory(prefix="profanus-sec-")
        self.addCleanup(tmp.cleanup)
        f = Finding(stage="e3b", title="Login browser", cwe=["CWE-639"],
                    endpoint="https://alvo.test/x", payload="", severity="high",
                    confidence="proved", reachability="proved", evidence={}, witness=w,
                    proof="witness", id="F-01")
        ctx = types.SimpleNamespace(run_id="r1", asset=Asset(kind="domain", value="alvo.test"),
                                    workdir=tmp.name, limits=Limits(),
                                    state={"e5_findings": [f]})
        e5_report.run(ctx)
        out = {}
        for n in ("report.md", "report.json", "report.sarif"):
            with open(os.path.join(tmp.name, n), encoding="utf-8") as fh:
                out[n] = fh.read()
        return out

    def test_security_login_password_not_in_report(self):
        # Sem caracteres que o urlencode esconda: o fragmento #p= vai literal no URL.
        pw = "Sup3rSecretPw"
        reports = self._report(pw)
        # control: report was generated and query credentials are redacted by the same cleaner
        self.assertIn("Login browser", reports["report.md"])
        self.assertNotIn(pw, contract.redact_url("https://alvo.test/x?password=" + pw))
        for name, text in reports.items():
            self.assertNotIn(pw, text, name + " leaks the login password")

    def test_security_totp_secret_not_in_report_json(self):
        secret = "JBSWY3DPEHPK3PXP"
        reports = self._report("pw-ok", totp_secret=secret)
        self.assertIn("Login browser", reports["report.json"])
        self.assertNotIn(secret, reports["report.json"],
                         "report.json leaks the TOTP secret")


if __name__ == "__main__":
    unittest.main()
