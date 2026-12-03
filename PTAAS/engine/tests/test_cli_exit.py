"""Codigos de saida do `profanus run` (A1): 3 scope, 4 inimplementavel, 5 janela, 6 etapa falhada.

Offline: nenhuma etapa real corre (cli._load e trocado por etapas falsas), o relogio e
`cli._utcnow`, e tisme/netguard sao substituidos por mocks. Sem rede, sem ssh.
"""
import contextlib
import copy
import datetime as dt
import io
import json
import os
import tempfile
import types
import unittest
from unittest import mock

from profanus import cli, contract, netguard, scope, tisme

VECTOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vectors", "scope-v1.json")
UTC = dt.timezone.utc
INSIDE = dt.datetime(2026, 12, 5, 12, 0, 0, tzinfo=UTC)
BEFORE = dt.datetime(2026, 12, 2, 0, 0, 0, tzinfo=UTC)
AFTER = dt.datetime(2026, 12, 11, 0, 0, 0, tzinfo=UTC)
RUN_ID = "00000000-0000-4000-8000-000000000001"


def stage_ok(ctx):
    return contract.StageResult(stage="x", coverage=[contract.Coverage(stage="x", tested=1)])


def stage_degraded(ctx):
    return contract.StageResult(stage="x", errors=["httpx: missing"])


def stage_errors_nothing(ctx):
    return contract.StageResult(stage="x", errors=["boom: timeout"])


def stage_raises(ctx):
    raise RuntimeError("quebrou")


def dns_drift(ctx):
    e = netguard.SsrfBlocked("deriva")
    e.reason = "dns_drift"
    raise e


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        with open(VECTOR, encoding="utf-8") as f:
            self.vec = json.load(f)
        self.now = INSIDE
        self.stages: dict = {}
        self.bound: list = []
        env = {"PROFANUS_ENGINE_REQUIRE_SCOPE": "1"}
        for k in ("PROFANUS_ALLOW_FIXTURE_RUNS", "PROFANUS_ENGINE_REMOTE"):
            env[k] = ""
        p = mock.patch.dict(os.environ, env)
        p.start()
        self.addCleanup(p.stop)
        os.environ.pop("PROFANUS_ALLOW_FIXTURE_RUNS")
        os.environ.pop("PROFANUS_ENGINE_REMOTE")
        for target, new, kw in (
            (cli, "_utcnow", {"side_effect": lambda: self.now}),
            (cli, "_load", {"side_effect": lambda s: types.SimpleNamespace(run=self.stages.get(s, stage_ok))}),
            (netguard, "bind", {"side_effect": lambda *a: self.bound.append(a), "create": True}),
            (tisme, "version", {"return_value": "v1"}),
            (tisme, "have", {"return_value": False}),
        ):
            m = mock.patch.object(cli if target is cli else target, new, **kw)
            m.start()
            self.addCleanup(m.stop)
        self.addCleanup(lambda: setattr(tisme, "OFFLINE", False))

    def scope_file(self, **change) -> str:
        s = copy.deepcopy(self.vec["input"])
        s.update(change)
        p = os.path.join(self.tmp.name, "scope.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump(s, f)
        return p

    def go(self, *extra: str, path: str = "", stages: str = "e0") -> tuple[int, str]:
        argv = ["run", "--scope", path or self.scope_file(), "--out", os.path.join(self.tmp.name, "out"),
                "--stages", stages, *extra]
        err = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
            code = cli.main(argv)
        return code, err.getvalue()

    def run_json(self) -> dict:
        with open(os.path.join(self.tmp.name, "out", "run.json"), encoding="utf-8") as f:
            return json.load(f)


class Exit0Test(Base):
    def test_live_run_binds_and_records_sha(self) -> None:
        code, _ = self.go("--run-id", RUN_ID, "--scope-sha256", self.vec["sha256"], "--remote", "tisme")
        self.assertEqual(code, 0)
        self.assertEqual(self.bound, [("exemplo.com.br", ["203.0.113.10"], [80, 443])])
        run = self.run_json()
        self.assertEqual(run["scope_sha256"], self.vec["sha256"])
        self.assertEqual(run["run_id"], RUN_ID)
        self.assertEqual(run["stages"]["e0"]["status"], "ok")

    def test_remote_defaults_to_tisme_with_scope(self) -> None:
        self.assertEqual(self.go()[0], 0)
        self.assertEqual(len(self.bound), 1)        # caminho real (nao offline) => bind

    def test_degraded_is_exit_0(self) -> None:
        self.stages["e0"] = stage_degraded
        self.assertEqual(self.go()[0], 0)
        self.assertEqual(self.run_json()["stages"]["e0"]["status"], "degraded")

    def test_bench_asset_without_scope(self) -> None:
        os.environ["PROFANUS_ENGINE_REQUIRE_SCOPE"] = "0"
        argv = ["run", "--asset", "domain=exemplo.pt", "--out", os.path.join(self.tmp.name, "out"),
                "--stages", "e0"]
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(cli.main(argv), 0)
        self.assertEqual(self.run_json()["scope_sha256"], "")


class Exit3Test(Base):
    def test_scope_required(self) -> None:
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(["run", "--asset", "domain=x.pt", "--out", self.tmp.name]), 3)

    def test_asset_without_scope_when_not_required_is_usage(self) -> None:
        os.environ["PROFANUS_ENGINE_REQUIRE_SCOPE"] = "0"
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(["run", "--out", self.tmp.name]), 2)

    def test_invalid_scope(self) -> None:
        self.assertEqual(self.go(path=self.scope_file(extra=1))[0], 3)
        self.assertEqual(self.go(path=self.scope_file(host="exémplo.com.br"))[0], 3)
        self.assertEqual(self.go(path=self.scope_file(max_rps=5.5))[0], 3)
        self.assertEqual(self.go(path=os.path.join(self.tmp.name, "nada.json"))[0], 3)

    def test_run_id_mismatch(self) -> None:
        code, err = self.go("--run-id", "00000000-0000-4000-8000-0000000000ff")
        self.assertEqual(code, 3)
        self.assertIn("run_id", err)

    def test_sha_mismatch(self) -> None:
        code, err = self.go("--scope-sha256", "0" * 64)
        self.assertEqual(code, 3)
        self.assertIn(self.vec["sha256"], err)

    def test_offline_needs_allow_flag(self) -> None:
        path = self.scope_file(mode="fixture")
        self.assertEqual(self.go("--remote", "offline", path=path)[0], 3)
        self.assertEqual(self.go("--offline", path=path)[0], 3)

    def test_offline_needs_fixture_mode(self) -> None:
        os.environ["PROFANUS_ALLOW_FIXTURE_RUNS"] = "1"
        self.assertEqual(self.go("--remote", "offline")[0], 3)         # mode live
        self.assertEqual(self.bound, [])

    def test_offline_allowed_for_fixture_with_flag(self) -> None:
        os.environ["PROFANUS_ALLOW_FIXTURE_RUNS"] = "1"
        code, _ = self.go("--remote", "offline", path=self.scope_file(mode="fixture"))
        self.assertEqual(code, 0)
        self.assertEqual(self.bound, [])             # offline nao liga o netguard

    def test_offline_flag_value_other_than_1_is_refused(self) -> None:
        os.environ["PROFANUS_ALLOW_FIXTURE_RUNS"] = "true"
        self.assertEqual(self.go("--remote", "offline", path=self.scope_file(mode="fixture"))[0], 3)

    def test_env_remote_offline_is_also_gated(self) -> None:
        os.environ["PROFANUS_ENGINE_REMOTE"] = "offline"
        self.assertEqual(self.go()[0], 3)


class Exit4Test(Base):
    def test_dns_drift_at_bind(self) -> None:
        def drift(*a):
            e = netguard.SsrfBlocked("deriva")
            e.reason = "dns_drift"
            raise e
        netguard.bind.side_effect = drift
        code, err = self.go()
        self.assertEqual(code, 4)
        self.assertIn("dns_drift", err)

    def test_dns_drift_inside_stage(self) -> None:
        self.stages["e0"] = dns_drift
        self.assertEqual(self.go()[0], 4)

    def test_other_ssrf_block_is_only_a_stage_error(self) -> None:
        def blocked(ctx):
            e = netguard.SsrfBlocked("privado")
            e.reason = "private_ip"
            raise e
        self.stages["e0"] = blocked
        self.assertEqual(self.go()[0], 6)

    def test_egress_unavailable_from_tisme(self) -> None:
        class EgressUnavailable(Exception):
            pass
        with mock.patch.object(tisme, "EgressUnavailable", EgressUnavailable, create=True):
            self.stages["e0"] = lambda ctx: (_ for _ in ()).throw(EgressUnavailable("sem wrapper"))
            self.assertEqual(self.go()[0], 4)
            tisme.version.side_effect = EgressUnavailable("sem wrapper")
            self.assertEqual(self.go()[0], 4)

    def test_missing_bind_fails_closed(self) -> None:
        with mock.patch.dict(netguard.__dict__):
            netguard.__dict__.pop("bind")
            self.assertFalse(hasattr(netguard, "bind"))
            self.assertEqual(self.go()[0], 4)


class Exit5Test(Base):
    def test_window_not_open_yet(self) -> None:
        self.now = BEFORE
        self.assertEqual(self.go()[0], 5)
        self.assertEqual(self.bound, [])

    def test_window_closed(self) -> None:
        self.now = AFTER
        self.assertEqual(self.go()[0], 5)

    def test_window_closes_between_stages(self) -> None:
        calls = []

        def first(ctx):
            calls.append("e0")
            self.now = AFTER                          # a janela fecha durante e0
            return stage_ok(ctx)

        def second(ctx):
            calls.append("e1")
            return stage_ok(ctx)
        self.stages.update(e0=first, e1=second)
        code, _ = self.go(stages="e0,e1")
        self.assertEqual(code, 5)
        self.assertEqual(calls, ["e0"])

    def test_window_checked_in_run_itself(self) -> None:
        s = scope.validate(copy.deepcopy(self.vec["input"]))
        self.now = AFTER
        with self.assertRaises(cli.WindowClosed):
            cli.run(contract.Asset(kind="domain", value="exemplo.com.br"), "e0",
                    os.path.join(self.tmp.name, "o"), "tisme", scope=s)


class Exit6Test(Base):
    def test_raising_stage(self) -> None:
        self.stages["e0"] = stage_raises
        code, err = self.go()
        self.assertEqual(code, 6)
        self.assertIn("e0", err)
        self.assertEqual(self.run_json()["stages"]["e0"]["status"], "failed")   # saidas escritas

    def test_errors_and_nothing_produced(self) -> None:
        self.stages["e0"] = stage_errors_nothing
        self.assertEqual(self.go()[0], 6)

    def test_one_failed_among_ok(self) -> None:
        self.stages["e1"] = stage_raises
        self.assertEqual(self.go(stages="e0,e1")[0], 6)
        stages = self.run_json()["stages"]
        self.assertEqual((stages["e0"]["status"], stages["e1"]["status"]), ("ok", "failed"))


class ClassifyTest(unittest.TestCase):
    def test_mapping(self) -> None:
        R = contract.StageResult
        self.assertEqual(contract.classify_stage(R(stage="a")), "ok")
        self.assertEqual(contract.classify_stage(R(stage="a"), raised=True), "failed")
        self.assertEqual(contract.classify_stage(R(stage="a", errors=["nuclei: command not found"])), "degraded")
        self.assertEqual(contract.classify_stage(R(stage="a", errors=["x: erro"])), "failed")
        self.assertEqual(contract.classify_stage(R(stage="a", errors=["x: erro"], coverage=[1])), "degraded")
        self.assertEqual(contract.classify_stage(R(stage="a", errors=["httpx: missing", "x: erro"])), "failed")


if __name__ == "__main__":
    unittest.main()
