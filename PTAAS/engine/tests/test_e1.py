"""Testes do E1. Offline: `tisme` e HTTP são duplos; nenhum ssh, nenhum socket.

Cobrem as regras W06: token bucket (>= 200 ms a 5 req/s), timeout/erro contido,
evidência crua antes dos endpoints, HTML hostil de 1 MB sem `</html>`, ferramenta
ausente -> Coverage(note="missing"), fallback hakrawler e filtro de estáticos.
"""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from profanus.contract import Asset, Context, Limits, Observation, StageResult
from profanus.stages import e1_surface as e1

FIX = Path(__file__).resolve().parent.parent / "fixtures" / "e1"
KATANA = (FIX / "katana.jsonl").read_text(encoding="utf-8")
FFUF = (FIX / "ffuf.json").read_text(encoding="utf-8")
OPENAPI = (FIX / "openapi.json").read_text(encoding="utf-8")
ROBOTS = (FIX / "robots.txt").read_text(encoding="utf-8")
SITEMAP = (FIX / "sitemap.xml").read_text(encoding="utf-8")


def _ctx(tmp: str, hosts: list[Observation] | None = None, **kw) -> Context:
    kw.setdefault("rps", 50)
    kw.setdefault("timeout", 5)
    c = Context(run_id="t1", asset=Asset(kind="domain", value="exemplo.test"),
                workdir=tmp, limits=Limits(**kw))
    if hosts is not None:
        c.state["e0"] = StageResult(stage="e0", observations=hosts)
    return c


def _host(name: str = "alvo.test", status: int = 200) -> Observation:
    return Observation(stage="e0", tool="httpx", target=name, kind="host",
                       data={"host": name, "status": status})


def fake_tisme(katana: str = KATANA, ffuf: str = FFUF, calls: list | None = None,
               katana_raise: bool = False, katana_rc: int = 0,
               hakrawler: str = "") -> object:
    def _run(cmd: str, timeout: int = 600, sudo: bool = False, egress: str = "none"):
        if calls is not None:
            calls.append((time.monotonic(), cmd, timeout))
        if cmd.startswith("katana"):
            if katana_raise:
                raise subprocess.TimeoutExpired(cmd, timeout)
            return katana_rc, katana
        if cmd.startswith("hakrawler"):
            return 0, hakrawler
        if cmd.startswith("ffuf"):
            return 0, ffuf
        if cmd.startswith("cat > ") or "PFEOF" in cmd:
            return 0, ""
        return 0, ""
    return _run


def fake_http(openapi: bool = False, hostile: str | None = None,
              robots: str = ROBOTS, sitemap: str = SITEMAP):
    def _get(url: str, timeout: int = 20):
        if hostile is not None:
            return 200, hostile
        if url.endswith("/robots.txt"):
            return (200, robots) if robots else (404, "")
        if url.endswith("/sitemap.xml"):
            return (200, sitemap) if sitemap else (404, "")
        if openapi and url.endswith("/.well-known/openapi.json"):
            return 200, OPENAPI
        return 404, ""
    return _get


class Base(unittest.TestCase):
    def setUp(self):
        self._have = mock.patch.object(e1, "_have", lambda c, t: True)
        self._have.start()
        self.addCleanup(self._have.stop)
        # Prova ativa de offline: qualquer socket ou subprocesso rebenta o teste.
        self._net = mock.patch("socket.socket",
                               side_effect=AssertionError("rede proibida nos testes"))
        self._net.start()
        self.addCleanup(self._net.stop)
        self._proc = mock.patch("subprocess.run",
                                side_effect=AssertionError("subprocesso proibido nos testes"))
        self._proc.start()
        self.addCleanup(self._proc.stop)

    def run_stage(self, c, http=None, calls=None, **kw):
        with mock.patch.object(e1.tisme, "run", fake_tisme(calls=calls, **kw)), \
                mock.patch.object(e1, "_http_get", side_effect=http or fake_http()):
            return e1.run(c)


class TestHelpers(Base):
    def test_norm_kills_double_slash(self):
        self.assertEqual(e1._norm("https://A.Test//robots.txt"), "https://a.test/robots.txt")
        self.assertEqual(e1._norm("https://a.test/a//b?x=1#f"), "https://a.test/a/b?x=1")
        self.assertEqual(e1._norm("https://a.test:443/x"), "https://a.test/x")

    def test_params_from_query(self):
        obs = e1._endpoint("https://a.test/x?b=2&a=1", "get", "t")
        self.assertEqual(obs.data["params"], ["a", "b"])
        self.assertEqual(obs.data["method"], "GET")
        self.assertEqual(obs.stage, "e1")

    def test_static_detected(self):
        self.assertTrue(e1._is_static("https://a.test/app.js"))
        self.assertTrue(e1._is_static("https://a.test/app.js.map"))
        self.assertTrue(e1._is_static("https://a.test/a/b.woff2"))
        self.assertTrue(e1._is_static("https://a.test/logo.svg"))
        self.assertFalse(e1._is_static("https://a.test/api/v1"))
        self.assertFalse(e1._is_static("https://a.test/backup.zip"))

    def test_redirect_so_mesmo_host_e_sem_downgrade(self):
        handler = e1._SameHostRedirect()
        req = e1.Request("https://a.test/x")
        self.assertIsNone(handler.redirect_request(
            req, None, 302, "Found", {}, "https://outro.test/y"))
        self.assertIsNone(handler.redirect_request(
            req, None, 302, "Found", {}, "http://a.test/y"))
        novo = handler.redirect_request(req, None, 302, "Found", {}, "https://a.test/y")
        self.assertIsNotNone(novo)
        self.assertTrue(novo.full_url.startswith("https://a.test/"))

    def test_wordlist_exists(self):
        with open(e1._wordlist_path(), encoding="utf-8") as f:
            words = [w.strip() for w in f if w.strip()]
        self.assertGreaterEqual(len(words), 30)
        for w in ("/api", "/graphql", "/.git/HEAD", "/.env"):
            self.assertIn(w, words)

    def test_ffuf_usa_diretorio_por_run_com_umask_077(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1.tisme, "run_id", return_value="run-teste"):
            e1._REMOTE_DIRS.pop("run-teste", None)
            c = _ctx(tmp)
            directory = e1._remote_dir()
            ffuf_cmd = e1._ffuf_cmd(c, "https://alvo.test")
            upload = e1._wordlist_upload_cmd("/api")
        self.assertTrue(directory.startswith("/tmp/pf-run-teste-"), directory)
        self.assertGreater(len(directory.rsplit("-", 1)[-1]), 16)   # token aleatorio
        self.assertNotIn("/tmp/pf-dirs.txt", ffuf_cmd)
        self.assertNotIn("/tmp/pf-ffuf.json", ffuf_cmd)
        self.assertIn(directory + "/dirs.txt", ffuf_cmd)
        self.assertIn(directory + "/ffuf.json", ffuf_cmd)
        self.assertIn("umask 077", upload)
        self.assertIn("mkdir -p " + directory, upload)
        self.assertIn(directory + "/dirs.txt", upload)

    def test_diretorio_remoto_muda_com_o_run(self):
        with mock.patch.object(e1.tisme, "run_id", return_value="run-a"):
            e1._REMOTE_DIRS.pop("run-a", None)
            a = e1._remote_dir()
        with mock.patch.object(e1.tisme, "run_id", return_value="run-b"):
            e1._REMOTE_DIRS.pop("run-b", None)
            b = e1._remote_dir()
        self.assertNotEqual(a, b)

    def test_katana_parses_fixture_e_grava_evidencia(self):
        with tempfile.TemporaryDirectory() as tmp:
            ev: list = []
            with mock.patch.object(e1.tisme, "run", fake_tisme()):
                obs, errs, lines = e1._from_katana(_ctx(tmp), "https://alvo.test", None, ev)
            self.assertEqual(errs, [])
            self.assertEqual(lines, 3)
            urls = [o.data["url"] for o in obs]
            self.assertIn("https://alvo.test/api/items?limit=10&page=2", urls)
            self.assertIn("https://alvo.test/assets/app.js", urls)   # filtro é no fim
            api = next(o for o in obs if "api/items" in o.data["url"])
            self.assertEqual(api.data["params"], ["limit", "page"])
            self.assertEqual(api.data["status"], 200)
            self.assertTrue(all(o.kind == "endpoint" and o.stage == "e1" for o in obs))
            self.assertTrue(ev)
            self.assertIn("api/items", open(ev[0]["path"], encoding="utf-8").read())

    def test_katana_linha_quebrada_nao_rebenta(self):
        raw = 'not json\n{"request":{"endpoint":"https://a.test/ok","method":"GET"}}\n{"requ\n'
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1.tisme, "run", return_value=(0, raw)):
            obs, _, _ = e1._from_katana(_ctx(tmp), "https://a.test")
        self.assertEqual([o.data["url"] for o in obs], ["https://a.test/ok"])

    def test_katana_timeout_fica_contido_e_com_evidencia(self):
        with tempfile.TemporaryDirectory() as tmp:
            ev: list = []
            with mock.patch.object(e1.tisme, "run", fake_tisme(katana_raise=True)):
                obs, errs, _ = e1._from_katana(_ctx(tmp), "https://a.test", None, ev)
            self.assertEqual(obs, [])
            self.assertTrue(any("timeout" in e for e in errs))
            self.assertTrue(os.path.exists(ev[0]["path"]))

    def test_katana_rc_nao_zero(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1.tisme, "run",
                                  return_value=(1, "katana: context deadline exceeded")):
            obs, errs, _ = e1._from_katana(_ctx(tmp), "https://a.test")
        self.assertEqual(obs, [])
        self.assertTrue(any("rc=1" in e for e in errs), errs)

    def test_spec_metodos_e_params_de_path_e_query(self):
        def get(url, timeout=20):
            return (200, OPENAPI) if url.endswith("/.well-known/openapi.json") else (404, "")

        with mock.patch.object(e1, "_http_get", side_effect=get):
            obs = e1._from_spec("https://alvo.test", 5)
        pairs = {(o.data["method"], o.data["url"]) for o in obs}
        self.assertIn(("GET", "https://alvo.test/api/items/{id}"), pairs)
        self.assertIn(("DELETE", "https://alvo.test/api/items/{id}"), pairs)
        self.assertIn(("POST", "https://alvo.test/login"), pairs)
        self.assertNotIn("https://alvo.test//evil", {o.data["url"] for o in obs})
        get_obs = next(o for o in obs if o.data["url"].endswith("/api/items/{id}")
                       and o.data["method"] == "GET")
        self.assertEqual(get_obs.data["params"], ["q", "token"])
        self.assertNotIn("x", [p for o in obs for p in o.data["params"]])

    def test_robots_e_sitemap(self):
        with mock.patch.object(e1, "_http_get", side_effect=fake_http()):
            obs = e1._from_robots("https://alvo.test", 5)
        urls = [o.data["url"] for o in obs]
        self.assertEqual(urls.count("https://alvo.test/private"), 1)
        self.assertIn("https://alvo.test/public", urls)
        self.assertIn("https://alvo.test/from-sitemap", urls)
        self.assertIn("https://alvo.test/logo.svg", urls)      # filtrado no fim
        self.assertNotIn("https://fora.test/outro", urls)


class TestRun(Base):
    def test_full_run_dedup_coverage_e_evidencia(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), http=fake_http(openapi=True))
            urls = [o.data["url"] for o in res.observations]
            pairs = [(o.data["url"], o.data["method"]) for o in res.observations]
            self.assertEqual(len(pairs), len(set(pairs)))
            self.assertIn("https://alvo.test/private", urls)
            self.assertIn("https://alvo.test/robots.txt", urls)   # //robots.txt normalizado
            self.assertIn("https://alvo.test/admin", urls)
            self.assertIn("https://alvo.test/graphql", urls)      # reconstruído de input.FUZZ
            self.assertIn("https://alvo.test/api/items/{id}", urls)
            self.assertNotIn("https://alvo.test/assets/app.js", urls)
            self.assertNotIn("https://alvo.test/logo.svg", urls)
            self.assertNotIn("https://fora.test/outro", urls)
            tools = {c.tool for c in res.coverage}
            self.assertTrue({"katana", "ffuf", "robots/sitemap/openapi", "filter"} <= tools)
            filt = next(c for c in res.coverage if c.tool == "filter")
            self.assertGreaterEqual(filt.skipped, 2)              # app.js + logo.svg
            for name in ("e1-katana-alvo.test.jsonl", "e1-ffuf-alvo.test.json",
                         "e1-http-alvo.test.jsonl", "e1-endpoints.jsonl"):
                path = os.path.join(tmp, "ev", name)
                self.assertTrue(os.path.exists(path), name)
            ev = open(os.path.join(tmp, "ev", "e1-endpoints.jsonl"), encoding="utf-8")
            self.assertEqual(len([ln for ln in ev if ln.strip()]), len(res.observations))
            self.assertTrue(all(len(e["sha256"]) == 64 for e in res.evidence))
            self.assertEqual(res.stage, "e1")
            self.assertGreaterEqual(res.seconds, 0)

    def test_dry_run_nao_executa_ferramenta(self):
        with tempfile.TemporaryDirectory() as tmp:
            c = _ctx(tmp, [_host()])
            c.dry_run = True
            calls: list = []
            res = self.run_stage(c, calls=calls)
        self.assertEqual(calls, [])
        self.assertEqual(res.observations, [])
        self.assertEqual([x.tool for x in res.coverage], ["dry_run"])

    def test_sem_fixture_katana_e_ffuf_nao_rebenta(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), katana="", ffuf="",
                                 http=fake_http(robots="", sitemap=""))
        self.assertFalse(res.errors, res.errors)
        self.assertEqual(res.observations, [])
        rows = {c.tool: c.tested for c in res.coverage}
        self.assertEqual(rows.get("katana"), 0)
        ffuf = next(c for c in res.coverage if c.tool == "ffuf")
        self.assertTrue(ffuf.note.startswith("0 resultados"), ffuf.note)

    def test_rate_limit_200ms_entre_chamadas(self):
        calls: list = []
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()], rps=5), http=fake_http(robots="", sitemap=""),
                                 calls=calls)
        self.assertTrue(res.observations)
        self.assertEqual(len(calls), 4)                    # katana, gau, upload, ffuf
        stamps = [c[0] for c in calls]
        deltas = [b - a for a, b in zip(stamps, stamps[1:])]
        self.assertGreaterEqual(min(deltas), 0.2, f"intervalo abaixo de 200 ms: {deltas}")
        for _stamp, _cmd, timeout in calls:
            self.assertIsInstance(timeout, int)
            self.assertGreater(timeout, 0)
            self.assertLessEqual(timeout, 300)
        ffuf_cmd = next(cmd for _s, cmd, _t in calls if cmd.startswith("ffuf"))
        for flag in ("-X GET", "-ac", "-mc 200,204,301,302,401,403", "-rate 5", "-timeout 5"):
            self.assertIn(flag, ffuf_cmd)
        self.assertNotIn("-X POST", " ".join(cmd for _s, cmd, _t in calls))

    def test_timeout_katana_nao_impede_ffuf(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), http=fake_http(robots="", sitemap=""),
                                 katana_raise=True)
        self.assertTrue(any("katana timeout" in e for e in res.errors), res.errors)
        self.assertIn("https://alvo.test/admin", [o.data["url"] for o in res.observations])

    def test_rc_katana_fica_contido(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), http=fake_http(robots="", sitemap=""),
                                 katana_rc=1, katana="katana: context deadline exceeded\n")
        self.assertTrue(any("katana rc=1" in e for e in res.errors), res.errors)
        self.assertIn("https://alvo.test/admin", [o.data["url"] for o in res.observations])

    def test_html_hostil_1mb_sem_fecho_e_contido(self):
        hostile = "<html><body>" + ("A" * 1_000_000)
        self.assertNotIn("</html>", hostile)
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), katana="", ffuf="{}",
                                 http=fake_http(hostile=hostile))
            self.assertEqual(res.observations, [])
            self.assertFalse(res.errors, res.errors)
            ev = os.path.join(tmp, "ev", "e1-http-alvo.test.jsonl")
            self.assertGreaterEqual(os.path.getsize(ev), 1_000_000)

    def test_sem_evidencia_nao_publica_endpoint(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1, "write_evidence", side_effect=OSError("disco cheio")), \
                mock.patch.object(e1.tisme, "run", fake_tisme()), \
                mock.patch.object(e1, "_http_get", side_effect=fake_http()):
            res = e1.run(_ctx(tmp, [_host()]))
        self.assertEqual(res.observations, [])
        self.assertTrue(res.errors)

    def test_ferramentas_em_falta_viram_coverage(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1, "_have", lambda c, t: False):
            res = self.run_stage(_ctx(tmp, [_host()]))
        self.assertEqual([c.note for c in res.coverage if c.tool == "katana"], ["missing"])
        self.assertEqual([c.note for c in res.coverage if c.tool == "hakrawler"], ["missing"])
        self.assertEqual([c.note for c in res.coverage if c.tool == "ffuf"], ["missing"])
        self.assertFalse(res.errors, res.errors)
        self.assertIn("https://alvo.test/private", [o.data["url"] for o in res.observations])

    def test_fallback_hakrawler(self):
        raw = "https://alvo.test/from-hak\nhttps://alvo.test/a.png\nhttps://fora.test/x\n"
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1, "_have", lambda c, t: t == "hakrawler"):
            res = self.run_stage(_ctx(tmp, [_host()]), http=fake_http(robots="", sitemap=""),
                                 katana="", hakrawler=raw)
        tools = {c.tool for c in res.coverage}
        self.assertTrue({"katana", "hakrawler"} <= tools)
        self.assertEqual([c.note for c in res.coverage if c.tool == "katana"], ["missing"])
        self.assertIn("https://alvo.test/from-hak", [o.data["url"] for o in res.observations])
        self.assertNotIn("https://alvo.test/a.png", [o.data["url"] for o in res.observations])

    def test_cap_respeitado(self):
        lines = "".join('{"request":{"endpoint":"https://alvo.test/e%d","method":"GET"}}\n' % i
                        for i in range(10))
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1, "MAX_ENDPOINTS", 3):
            res = self.run_stage(_ctx(tmp, [_host()]), katana=lines, ffuf="{}",
                                 http=fake_http(robots="", sitemap=""))
        self.assertEqual(len(res.observations), 3)
        self.assertTrue(any(c.skipped for c in res.coverage if c.tool == "cap"))

    def test_dedupe_funde_status_e_source(self):
        katana = ('{"request":{"endpoint":"https://alvo.test/same?b=2","method":"GET"},'
                  '"response":{"status_code":404}}\n')
        ffuf = json.dumps({"results": [{"url": "https://alvo.test/same?b=2", "status": 200}]})
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), katana=katana, ffuf=ffuf,
                                 http=fake_http(robots="", sitemap=""))
        same = [o for o in res.observations if o.data["url"] == "https://alvo.test/same?b=2"]
        self.assertEqual(len(same), 1)
        self.assertEqual(same[0].data["params"], ["b"])
        self.assertEqual(same[0].data["status"], 200)
        self.assertEqual(same[0].data["source"], "ffuf+katana")

    def test_spec_funde_params_no_mesmo_endpoint(self):
        katana = ('{"request":{"endpoint":"https://alvo.test/api/items/{id}","method":"GET"},'
                  '"response":{"status_code":404}}\n')
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), katana=katana, ffuf="{}",
                                 http=fake_http(openapi=True, robots="", sitemap=""))
        got = [o for o in res.observations
               if o.data["url"] == "https://alvo.test/api/items/{id}"
               and o.data["method"] == "GET"]
        self.assertEqual(len(got), 1)
        self.assertEqual(got[0].data["params"], ["q", "token"])

    def test_escopo_do_crawl_e_do_ffuf(self):
        katana = ('{"request":{"endpoint":"https://alvo.test/ok","method":"GET"}}\n'
                  '{"request":{"endpoint":"https://fora.test/mau","method":"GET"}}\n')
        ffuf = json.dumps({"results": [{"url": "https://fora.test/ffuf", "status": 200}]})
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, [_host()]), katana=katana, ffuf=ffuf,
                                 http=fake_http(robots="", sitemap=""))
        urls = [o.data["url"] for o in res.observations]
        self.assertIn("https://alvo.test/ok", urls)
        self.assertNotIn("https://fora.test/mau", urls)
        self.assertNotIn("https://fora.test/ffuf", urls)

    def test_e0_corrompido_nao_sobe(self):
        with tempfile.TemporaryDirectory() as tmp:
            c = _ctx(tmp, None)
            c.state["e0"] = StageResult(stage="e0", observations=[
                Observation(stage="e0", tool="x", target="a.test", kind="host",
                            data={"host": "a.test", "status": "invalido"}),
                Observation(stage="e0", tool="x", target="b.test", kind="host", data=None),
            ])
            res = self.run_stage(c, katana="", ffuf="{}",
                                 http=fake_http(robots="", sitemap=""))
        self.assertEqual(res.stage, "e1")
        self.assertFalse(res.errors, res.errors)
        self.assertEqual(res.observations, [])

    def test_sem_e0_cai_no_apex(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = self.run_stage(_ctx(tmp, None), katana="", ffuf="{}",
                                 http=fake_http(openapi=False))
        self.assertTrue(any(c.tool == "e0" for c in res.coverage))
        self.assertTrue(res.observations)
        self.assertTrue(all("exemplo.test" in o.data["url"] for o in res.observations))

    def test_wordlist_ausente_e_reportada(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(e1, "_wordlist_path", return_value="/nao/existe.txt"):
            res = self.run_stage(_ctx(tmp, [_host()]), http=fake_http(robots="", sitemap=""))
        self.assertEqual([c.note for c in res.coverage if c.tool == "ffuf"], ["sem wordlist"])
        self.assertTrue(any("sem wordlist" in e for e in res.errors), res.errors)


if __name__ == "__main__":
    unittest.main()
