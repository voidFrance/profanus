"""Testes do E0. Offline: `tisme` é sempre um duplo; nenhum ssh, nenhum socket.

Cobrem as regras W06: token bucket (>= 200 ms entre chamadas a 5 req/s), timeout/erro
contido, evidência crua antes das observações, cap, dedupe, linha hostil de 1 MB e
ferramenta ausente -> Coverage(note="missing").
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

from profanus.contract import Asset, Context, Limits
from profanus.stages import e0_recon

FIX = Path(__file__).resolve().parent.parent / "fixtures" / "e0"
HTTPX = (FIX / "httpx.jsonl").read_text(encoding="utf-8")
SUBS = (FIX / "subfinder.txt").read_text(encoding="utf-8")
DNSX = (FIX / "dnsx.txt").read_text(encoding="utf-8")
TLSX = (FIX / "tlsx.txt").read_text(encoding="utf-8")
ASSET = "boca.agendapix.dev.br"


def ctx(**kw) -> Context:
    kw.setdefault("rps", 50)
    d = tempfile.mkdtemp(prefix="e0-")
    return Context(run_id="t", asset=Asset(kind="domain", value=ASSET),
                   workdir=d, limits=Limits(**kw))


def fake_tisme(httpx_out: str = HTTPX, subs: str = SUBS, dns: str = DNSX,
               sans: str = TLSX, calls: list | None = None,
               httpx_rc: int = 0, raise_httpx: bool = False):
    def _run(cmd: str, timeout: int = 600, sudo: bool = False, egress: str = "none"):
        if calls is not None:
            calls.append((time.monotonic(), cmd, timeout))
        if cmd.startswith("printf") and "httpx" in cmd:
            if raise_httpx:
                raise subprocess.TimeoutExpired(cmd, timeout)
            return httpx_rc, httpx_out
        if "subfinder" in cmd:
            return 0, subs
        if "tlsx" in cmd:
            return 0, sans
        if "dnsx" in cmd:
            return 0, dns
        return 0, ""
    return _run


class TestE0(unittest.TestCase):
    def setUp(self):
        self._have = mock.patch.object(e0_recon, "_have", lambda c, t: True)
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

    def run_stage(self, c, **kw):
        calls = kw.pop("calls", None)
        with mock.patch.object(e0_recon.tisme, "run", fake_tisme(calls=calls, **kw)):
            return e0_recon.run(c)

    def test_apex_primeiro_e_componentes(self):
        r = self.run_stage(ctx())
        hosts = [o for o in r.observations if o.kind == "host"]
        self.assertTrue(hosts)
        self.assertEqual(hosts[0].data["host"], ASSET)
        self.assertTrue(all(h.data["status"] for h in hosts))
        comps = [o for o in r.observations if o.kind == "component"]
        self.assertTrue(comps, "tecnologia tem de virar component")
        nomes = {c.data["name"] for c in comps}
        self.assertIn("Caddy", nomes)
        self.assertIn("nginx", nomes)
        self.assertTrue(all(c.data["via"] == "header" for c in comps))
        self.assertTrue(all(c.stage == "e0" and c.kind == "component" for c in comps))

    def test_cap_respeitado_e_componentes_so_dos_hosts_kept(self):
        r = self.run_stage(ctx(hosts_max=1))
        hosts = [o for o in r.observations if o.kind == "host"]
        self.assertEqual(len(hosts), 1)
        self.assertEqual(hosts[0].data["host"], ASSET)
        caps = [c for c in r.coverage if c.tool == "hosts_max"]
        self.assertEqual(len(caps), 1)
        self.assertEqual(caps[0].skipped, 3)
        # Caddy só existia em www.*, que foi cortado: não pode aparecer como componente.
        self.assertNotIn("Caddy", {c.data["name"] for c in r.observations
                                   if c.kind == "component"})

    def test_linha_corrompida_nao_rebenta(self):
        ruim = HTTPX.splitlines()[0] + "\n{isto nao e json}\n\n" + "\n".join(HTTPX.splitlines()[1:])
        r = self.run_stage(ctx(), httpx_out=ruim)
        self.assertFalse(r.errors)
        self.assertTrue([o for o in r.observations if o.kind == "host"])
        cov = [c for c in r.coverage if c.tool == "httpx"]
        self.assertEqual(cov[0].skipped, 1)

    def test_coverage_por_ferramenta_e_evidencia(self):
        c = ctx()
        r = self.run_stage(c)
        tools = {x.tool for x in r.coverage}
        self.assertTrue({"subfinder", "tlsx", "dnsx", "httpx"} <= tools)
        ev = os.path.join(c.workdir, "ev", "e0-httpx.jsonl")
        self.assertTrue(os.path.exists(ev))
        self.assertGreater(os.path.getsize(ev), 100)
        self.assertTrue(r.evidence)
        self.assertTrue(all(len(e["sha256"]) == 64 and os.path.exists(e["path"])
                            for e in r.evidence))
        self.assertEqual(r.stage, "e0")
        self.assertGreaterEqual(r.seconds, 0)

    def test_tls_cdn_e_near_expiry(self):
        r = self.run_stage(ctx())
        h = [o for o in r.observations if o.kind == "host"][0]
        self.assertEqual(h.data["cdn"], "cloudflare")
        self.assertIn("Let's Encrypt", h.data["tls"]["issuer"])
        self.assertTrue(h.data["tls"]["not_after"])
        self.assertIn("near_expiry", h.data["tls"])
        self.assertIsInstance(h.data["tls"]["near_expiry"], bool)
        self.assertTrue(h.data["ip"])

    def test_ferramenta_em_falta_nao_rebenta_e_vira_coverage(self):
        calls: list = []
        with mock.patch.object(e0_recon, "_have", lambda c, t: False):
            r = self.run_stage(ctx(), calls=calls)
        self.assertFalse(r.errors)
        self.assertEqual(calls, [], "ferramenta ausente não pode ser chamada")
        notas = {c.tool: c.note for c in r.coverage}
        for tool in ("subfinder", "tlsx", "dnsx", "httpx"):
            self.assertEqual(notas.get(tool), "missing", tool)

    def test_sem_fixture_nao_rebenta(self):
        r = self.run_stage(ctx(), httpx_out="", subs="", dns="", sans="")
        self.assertFalse(r.errors)
        self.assertEqual([o for o in r.observations if o.kind == "host"], [])
        rows = {c.tool: c.tested for c in r.coverage}
        for tool in ("subfinder", "tlsx", "dnsx", "httpx"):
            self.assertEqual(rows.get(tool), 0, tool)

    def test_dry_run_nao_executa_ferramenta(self):
        c = ctx()
        c.dry_run = True
        calls: list = []
        r = self.run_stage(c, calls=calls)
        self.assertEqual(calls, [])
        self.assertEqual(r.observations, [])
        self.assertEqual([x.tool for x in r.coverage], ["dry_run"])

    def test_ip_de_dnsx_como_fallback(self):
        line = json.dumps({"host": ASSET, "status_code": 200})
        hosts, corrupt, dups = e0_recon._parse_httpx(line + "\n", {ASSET: "203.0.113.7"})
        self.assertEqual((corrupt, dups), (0, 0))
        self.assertEqual(hosts[0].data["ip"], "203.0.113.7")

    def test_limites_invalidos_nao_sobem(self):
        c = ctx()
        c.limits.hosts_max = "invalido"      # type: ignore[assignment]
        r = self.run_stage(c)
        self.assertEqual(r.stage, "e0")
        self.assertTrue(r.errors)

    def test_rate_limit_200ms_entre_chamadas(self):
        calls: list = []
        self.run_stage(ctx(rps=5), calls=calls)
        self.assertEqual(len(calls), 4)                     # subfinder,tlsx,dnsx,httpx
        stamps = [c[0] for c in calls]
        deltas = [b - a for a, b in zip(stamps, stamps[1:])]
        self.assertTrue(deltas)
        self.assertGreaterEqual(min(deltas), 0.2,
                                f"intervalo abaixo de 200 ms: {deltas}")
        for _stamp, cmd, timeout in calls:
            self.assertIsInstance(timeout, int)
            self.assertGreater(timeout, 0)
            self.assertLessEqual(timeout, 300)
            self.assertIn("-timeout", cmd)
        httpx_cmd = next(cmd for _s, cmd, _t in calls if "httpx" in cmd)
        self.assertIn("-rl 5", httpx_cmd)
        self.assertNotIn("-X POST", " ".join(cmd for _s, cmd, _t in calls))

    def test_timeout_levantado_pelo_transporte_fica_contido(self):
        c = ctx()
        r = self.run_stage(c, raise_httpx=True)
        self.assertTrue(any("httpx timeout" in e for e in r.errors), r.errors)
        self.assertFalse([o for o in r.observations if o.kind == "host"])
        self.assertTrue(os.path.exists(os.path.join(c.workdir, "ev", "e0-httpx.jsonl")))
        self.assertEqual([x.note for x in r.coverage if x.tool == "httpx"], ["timeout"])

    def test_rc_nao_zero_com_stderr_fica_contido(self):
        c = ctx()
        r = self.run_stage(c, httpx_rc=1, httpx_out="httpx: dial tcp: i/o timeout")
        self.assertTrue(any("httpx rc=1" in e for e in r.errors), r.errors)
        ev = os.path.join(c.workdir, "ev", "e0-httpx.jsonl")
        self.assertIn("i/o timeout", open(ev, encoding="utf-8").read())
        self.assertFalse([o for o in r.observations if o.kind == "host"])

    def test_html_hostil_1mb_sem_fecho_nao_rebenta(self):
        hostile = "<html><body>" + ("A" * 1_000_000)
        line = json.dumps({
            "host": ASSET, "status_code": 200, "host_ip": "104.21.60.108",
            "title": hostile,
            "tech": ["nginx:1.24.0", hostile],
            "tls": {"not_after": "2027-01-16T16:56:28Z", "issuer_org": ["Let's Encrypt"]},
        })
        c = ctx()
        r = self.run_stage(c, httpx_out=line + "\n")
        self.assertFalse(r.errors)
        h = [o for o in r.observations if o.kind == "host"][0]
        self.assertLessEqual(len(h.data["title"]), 200)
        comps = [o for o in r.observations if o.kind == "component"]
        self.assertEqual([c.data["name"] for c in comps], ["nginx"])
        self.assertEqual(comps[0].data["version"], "1.24.0")
        ev = os.path.join(c.workdir, "ev", "e0-httpx.jsonl")
        self.assertGreaterEqual(os.path.getsize(ev), 1_000_000)

    def test_dedupe_por_host_funde_tech_e_status(self):
        l1 = json.dumps({"host": "www." + ASSET, "status_code": 301,
                         "tech": ["Caddy"], "url": "http://www." + ASSET})
        l2 = json.dumps({"host": "www." + ASSET, "status_code": 200,
                         "tech": ["Caddy", "nginx:1.24.0"], "url": "https://www." + ASSET})
        r = self.run_stage(ctx(), httpx_out=l1 + "\n" + l2 + "\n")
        hosts = [o for o in r.observations if o.kind == "host"]
        self.assertEqual(len(hosts), 1)
        self.assertEqual(hosts[0].data["status"], 200)
        self.assertEqual(hosts[0].data["tech"].count("Caddy"), 1)
        comps = [o for o in r.observations if o.kind == "component"]
        self.assertEqual(len({(c.data["name"], c.data["version"]) for c in comps}), 2)

    def test_sem_evidencia_nao_publica_observacao(self):
        with mock.patch.object(e0_recon, "write_evidence", side_effect=OSError("disco cheio")):
            r = self.run_stage(ctx())
        self.assertTrue(r.errors)
        self.assertFalse([o for o in r.observations if o.kind == "host"])
        self.assertEqual(r.evidence, [])

    def test_helpers_dns_e_tlsx(self):
        c = ctx()
        cov: list = []
        errs: list = []
        ev: list = []
        with mock.patch.object(e0_recon.tisme, "run", fake_tisme()):
            resolved = e0_recon._resolve(c, [ASSET, "www." + ASSET], None, cov, errs, ev)
            self.assertEqual(resolved[ASSET], "104.21.60.108")

            sans = e0_recon._tls_sans(c, [ASSET], None, cov, errs, ev)
            self.assertEqual(set(sans), {ASSET, "www." + ASSET, "mail." + ASSET})
            row = [x for x in cov if x.tool == "tlsx"][-1]
            self.assertEqual(row.skipped, 1)               # fora-do-escopo.test
        self.assertFalse(errs)
        self.assertTrue(all(os.path.exists(e["path"]) for e in ev))

    def test_subfinder_fora_do_escopo_e_descartado(self):
        subs = "\n".join(["www." + ASSET, "fora.test", ASSET,
                          "x." + ASSET + ".evil.test"]) + "\n"
        calls: list = []
        r = self.run_stage(ctx(), subs=subs, calls=calls)
        httpx_cmd = next(cmd for _s, cmd, _t in calls if "httpx" in cmd)
        tlsx_cmd = next(cmd for _s, cmd, _t in calls if "tlsx" in cmd)
        for cmd in (httpx_cmd, tlsx_cmd):
            self.assertNotIn("fora.test", cmd)
            self.assertNotIn("evil.test", cmd)
            self.assertIn("www." + ASSET, cmd)
        row = next(c for c in r.coverage if c.tool == "subfinder")
        self.assertEqual(row.tested, 2)          # apex + www; os dois de fora nao contam
        self.assertEqual(row.skipped, 2)
        self.assertIn("fora de escopo", row.note)

    def test_split_tech(self):
        self.assertEqual(e0_recon.split_tech("nginx:1.24.0"), ("nginx", "1.24.0"))
        self.assertEqual(e0_recon.split_tech("Caddy"), ("Caddy", ""))
        self.assertEqual(e0_recon.split_tech(""), ("", ""))


if __name__ == "__main__":
    unittest.main()
