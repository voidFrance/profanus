"""Escopo em execucao: verbos HTTP, exclusoes, prazo, corrida e browser.

`methods` sao verbos HTTP (o app grava GET/HEAD por omissao), nao classes. `exclusions`
sao strings livres: casam com uma classe conhecida ou com um caminho/URL.
"""
from __future__ import annotations

import copy
import datetime as dt
import json
import os
import tempfile
import types
import unittest
from unittest import mock

from profanus import browser, cli, netguard, plan, race, scope, tisme, witness
from profanus.contract import Asset, Context, Limits, Observation, Witness
from profanus.stages import e3d_race

HERE = os.path.dirname(os.path.abspath(__file__))
VECTOR = os.path.join(HERE, "vectors", "scope-v1.json")
UTC = dt.timezone.utc


def base_scope(**change) -> dict:
    with open(VECTOR, encoding="utf-8") as f:
        s = copy.deepcopy(json.load(f)["input"])
    s.update(change)
    return s


def ep(url: str, params: list[str]) -> Observation:
    return Observation(stage="e1", tool="t", target=url, kind="endpoint",
                       data={"url": url, "params": params, "source": "t"})


class MethodValidationTests(unittest.TestCase):
    def test_verbos_http_validos(self) -> None:
        methods = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
        s = base_scope(methods=methods)
        self.assertEqual(scope.validate(s)["methods"], methods)

    def test_vazio_e_o_default_get_head(self) -> None:
        s = base_scope(methods=[])
        scope.validate(s)
        self.assertEqual(scope.allowed_methods(s), {"GET", "HEAD"})
        self.assertIsNone(scope.allowed_classes(s))
        self.assertTrue(scope.method_allowed(s, "GET"))
        self.assertFalse(scope.method_allowed(s, "POST"))
        self.assertTrue(scope.class_allowed(s, "xss"))

    def test_so_classes_nao_restringe_verbos(self) -> None:
        s = base_scope(methods=["sqli", "xss"])
        scope.validate(s)
        self.assertEqual(scope.allowed_classes(s), {"sqli", "xss"})
        self.assertEqual(scope.allowed_methods(s), set(scope.HTTP_METHODS))
        self.assertTrue(scope.class_allowed(s, "xss"))
        self.assertFalse(scope.class_allowed(s, "idor"))
        self.assertTrue(scope.method_allowed(s, "POST"))

    def test_so_verbos_nao_restringe_classes(self) -> None:
        s = base_scope(methods=["GET", "HEAD"])
        scope.validate(s)
        self.assertIsNone(scope.allowed_classes(s))
        self.assertEqual(scope.allowed_methods(s), {"GET", "HEAD"})
        self.assertTrue(scope.class_allowed(s, "xss"))
        self.assertTrue(scope.class_allowed(s, "idor"))
        self.assertFalse(scope.method_allowed(s, "POST"))

    def test_misto_restringe_os_dois(self) -> None:
        s = base_scope(methods=["GET", "xss"])
        scope.validate(s)
        self.assertEqual(scope.allowed_methods(s), {"GET"})
        self.assertEqual(scope.allowed_classes(s), {"xss"})
        self.assertTrue(scope.class_allowed(s, "xss"))
        self.assertFalse(scope.class_allowed(s, "sqli"))
        self.assertFalse(scope.method_allowed(s, "POST"))

    def test_rejeita_token_desconhecido_minuscula_e_duplicata(self) -> None:
        for methods in (["XSS"], ["rce"], ["get"], ["GET", "GET"], ["POST", "GET"]):
            s = base_scope(methods=methods)
            with self.assertRaises(scope.ScopeInvalid, msg=repr(methods)):
                scope.validate(s)

    def test_sem_scope_nao_restringe_verbo_bench(self) -> None:
        self.assertTrue(scope.method_allowed(None, "POST"))


class ExclusionTests(unittest.TestCase):
    def test_classe_conhecida_e_exata(self) -> None:
        s = base_scope(exclusions=["xss"])
        self.assertFalse(scope.class_allowed(s, "xss"))
        self.assertTrue(scope.class_allowed(s, "domxss"))
        self.assertTrue(scope.class_allowed(s, "reflect"))
        self.assertTrue(scope.class_allowed(s, "sqli"))

    def test_caminho_e_prefixo(self) -> None:
        for excl in ("/admin", "admin"):
            s = base_scope(exclusions=[excl])
            self.assertFalse(scope.url_allowed(s, "https://a.test/admin"))
            self.assertFalse(scope.url_allowed(s, "https://a.test/admin/users?x=1"))
            self.assertTrue(scope.url_allowed(s, "https://a.test/administrator"))
            self.assertTrue(scope.url_allowed(s, "https://a.test/public"))

    def test_url_completa(self) -> None:
        s = base_scope(exclusions=["https://a.test/privado"])
        self.assertFalse(scope.url_allowed(s, "https://a.test/privado/x"))
        self.assertTrue(scope.url_allowed(s, "https://b.test/privado/x"))

    def test_host_do_scope_e_subdominio(self) -> None:
        self.assertTrue(scope.host_matches("alvo.test", "alvo.test"))
        self.assertTrue(scope.host_matches("alvo.test", "www.alvo.test"))
        self.assertFalse(scope.host_matches("alvo.test", "alvo.test.evil.com"))
        self.assertFalse(scope.host_matches("203.0.113.7", "www.203.0.113.7"))


class PlanTests(unittest.TestCase):
    def ctx(self, sc: dict) -> types.SimpleNamespace:
        return types.SimpleNamespace(limits=Limits(profile="standard"), state={"scope": sc})

    def test_methods_nao_filtram_classes(self) -> None:
        sc = base_scope(methods=["GET"])
        units = plan.build(self.ctx(sc), ["https://a.test"], [ep("https://a.test/p?q=1", ["q"])])
        classes = {u.cls for u in units}
        self.assertIn("xss", classes)
        self.assertIn("sqli", classes)
        self.assertIn("headers", classes)

    def test_sem_get_nao_ha_unidades_ativas(self) -> None:
        sc = base_scope(methods=["POST"])
        self.assertEqual(plan.build(self.ctx(sc), ["https://a.test"],
                                    [ep("https://a.test/p?q=1", ["q"])]), [])

    def test_methods_com_classes_vira_allowlist_de_classes(self) -> None:
        sc = base_scope(methods=["sqli", "xss"])
        units = plan.build(self.ctx(sc), ["https://a.test"], [ep("https://a.test/p?q=1", ["q"])])
        self.assertEqual({u.cls for u in units}, {"sqli", "xss"})
        self.assertTrue(all(u.cls != "reflect" for u in units))

    def test_exclusao_de_classe(self) -> None:
        sc = base_scope(exclusions=["xss"])
        units = plan.build(self.ctx(sc), ["https://a.test"], [ep("https://a.test/p?q=1", ["q"])])
        classes = {u.cls for u in units}
        self.assertNotIn("xss", classes)
        self.assertIn("reflect", classes)          # exclusao e exata, nao a familia
        self.assertIn("sqli", classes)

    def test_exclusao_de_caminho(self) -> None:
        sc = base_scope(exclusions=["/admin"])
        units = plan.build(self.ctx(sc), ["https://a.test", "https://a.test/admin"], [
            ep("https://a.test/p?q=1", ["q"]),
            ep("https://a.test/admin/users?q=1", ["q"]),
        ])
        urls = {u.endpoint for u in units}
        self.assertIn("https://a.test/p?q=1", urls)
        self.assertNotIn("https://a.test/admin/users?q=1", urls)
        self.assertNotIn("https://a.test/admin", urls)


class CliTests(unittest.TestCase):
    def test_dns_drift_com_detalhe_e_inimplementavel(self) -> None:
        e = netguard.SsrfBlocked("dns_drift: alvo.test resolve para 198.51.100.9")
        self.assertTrue(cli._unenforceable(e))

    def test_deadline_e_o_menor_entre_run_minutes_e_window_to(self) -> None:
        now = dt.datetime.now(UTC)
        sc = base_scope(
            window_from=(now - dt.timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            window_to=(now + dt.timedelta(seconds=90)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )
        deadline = cli._run_deadline(sc, 15, now=now.timestamp())
        self.assertLessEqual(deadline, now.timestamp() + 90)
        self.assertGreater(deadline, now.timestamp() + 80)
        self.assertEqual(cli._run_deadline(sc, 1, now=now.timestamp()),
                         now.timestamp() + 60)


class RaceTests(unittest.TestCase):
    def test_n_fica_entre_2_e_50(self) -> None:
        self.assertEqual(e3d_race._n(1), 2)
        self.assertEqual(e3d_race._n(1000), 50)
        self.assertEqual(e3d_race._n("x"), 8)
        self.assertEqual(race.Burst("http://a.test/", n=99).n, 50)
        self.assertEqual(race.Burst("http://a.test/", n=1).n, 2)

    def test_race_conecta_no_ip_fixado(self) -> None:
        sc = base_scope(host="alvo.test", methods=["GET"], ports=[443],
                        verified_ips=["203.0.113.7"])
        netguard.bind("alvo.test", ["203.0.113.7"], [443])
        self.addCleanup(netguard.unbind)
        sock = mock.MagicMock()
        with mock.patch.object(race.netguard, "assert_public_url", return_value="203.0.113.7"), \
                mock.patch.object(race, "_connect", return_value=sock) as connect, \
                mock.patch.object(race, "_read", return_value={}):
            race.rtt("https://alvo.test/", scope=sc)
        connect.assert_called_once_with(True, "alvo.test", 443, 8.0, "203.0.113.7")

    def test_e3d_rejeita_host_verbo_e_caminho_fora_do_scope(self) -> None:
        sc = base_scope(methods=["GET"], exclusions=["/admin"])
        ctx = Context(run_id="r", asset=Asset(kind="domain", value="exemplo.com.br"),
                      workdir=tempfile.mkdtemp(prefix="profanus-sec-"),
                      limits=Limits(), state={"scope": sc})
        base = "https://exemplo.com.br"
        with mock.patch.object(e3d_race.witness, "fetch") as fetch:
            with self.assertRaises(netguard.SsrfBlocked):
                e3d_race.probe(ctx, base, {"url": "https://evil.test/hit", "method": "GET",
                                           "state": base + "/state"}, lambda *a, **k: None, 5)
            with self.assertRaises(scope.MethodNotAllowed):
                e3d_race.probe(ctx, base, {"url": base + "/hit",
                                           "state": base + "/state"}, lambda *a, **k: None, 5)
            with self.assertRaises(netguard.SsrfBlocked):
                e3d_race.probe(ctx, base, {"url": base + "/admin/hit", "method": "GET",
                                           "state": base + "/state"}, lambda *a, **k: None, 5)
        fetch.assert_not_called()


class BrowserWitnessTests(unittest.TestCase):
    def test_browser_remoto_recusa_file_e_opcao(self) -> None:
        for url in ("file:///etc/passwd", "-https://alvo.test/"):
            with mock.patch.object(browser, "where", return_value="tisme"), \
                    mock.patch.object(browser, "remote_bin", return_value="/usr/bin/chromium"), \
                    mock.patch.object(tisme, "run") as run, \
                    mock.patch("subprocess.run"):
                with self.assertRaises(browser.BrowserUnavailable):
                    browser.dom(url)
            run.assert_not_called()

    def test_browser_remoto_recusa_verbo_fora_do_scope(self) -> None:
        sc = base_scope(methods=["POST"])
        with mock.patch.object(browser, "where", return_value="tisme"), \
                mock.patch.object(browser, "remote_bin", return_value="/usr/bin/chromium"), \
                mock.patch.object(browser.netguard, "assert_public_url") as pinned, \
                mock.patch("subprocess.run"):
            with self.assertRaises(browser.BrowserUnavailable):
                browser.dom("https://exemplo.com.br/", scope=sc)
        pinned.assert_not_called()

    def test_local_file_so_sem_bind(self) -> None:
        netguard.bind("alvo.test", ["203.0.113.7"], [80, 443])
        self.addCleanup(netguard.unbind)
        with mock.patch("shutil.which", return_value="/usr/bin/bwrap"):
            with self.assertRaises(browser.BrowserUnavailable):
                browser.local_argv("/usr/bin/chromium", "file:///tmp/x.html", 1000, "/tmp/p")

    def test_witness_fetch_recusa_verbo(self) -> None:
        sc = base_scope(methods=["GET"])
        called = []

        def fake(url, **kw):
            called.append(url)
            return 200, {}, b"ok"

        r = witness.fetch({"method": "POST", "url": "https://a.test/"}, fake, scope=sc)
        self.assertEqual(r["status"], 0)
        self.assertIn("metodo", r["error"])
        self.assertEqual(called, [])

    def test_witness_browser_recusa_file_e_verbo_e_caminho(self) -> None:
        sc = base_scope(methods=["GET"], exclusions=["/admin"])
        for url, scope_arg in (("file:///etc/passwd", None),
                               ("https://exemplo.com.br/admin", sc),
                               ("https://exemplo.com.br/", base_scope(methods=["POST"]))):
            called = []

            def driver(target, **kw):
                called.append(target)
                return "<html>ok</html>", 200, 0.1, ""

            w = Witness(kind="browser", verifier="body_contains",
                        request={"method": "GET", "url": url},
                        expect={"contains": "ok"}, samples=1)
            verdict = witness.verify(w, driver=driver, scope=scope_arg)
            self.assertFalse(verdict.ok, url)
            self.assertEqual(called, [], url)


if __name__ == "__main__":
    unittest.main(verbosity=2)