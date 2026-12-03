"""F2 — as classes de acesso: cada uma morde no lab e cala-se na app curada.

O criterio de saida do plano e "1 IDOR e 1 BFLA provados num lab (2 contas), e o relatorio
a listar as instancias". O ultimo teste e o que o verifica, ponta a ponta (E3b -> E4).
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from unittest import mock

from profanus import access, access_probes, gates, witness
from profanus.contract import Asset, Context, Limits
from profanus.stages import e3b_access, e4_confirm

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lab2 import ADMIN_MARKER, Lab2  # noqa: E402


def ctx_of(spec: dict | None = None) -> Context:
    ctx = Context(run_id="lab2", asset=Asset(kind="domain", value="lab2.test"),
                  workdir=tempfile.mkdtemp(prefix="profanus-f2-"),
                  limits=Limits(timeout=10, rps=50.0), remote="tisme", state={})
    ctx.state["http_full"] = witness.http_full
    ctx.state["probe"] = gates.http_probe(timeout=10)
    if spec:
        ctx.state["accounts_spec"] = spec
    return ctx


class AccessTests(unittest.TestCase):
    def setUp(self) -> None:
        # lab em 127.0.0.1: o netguard so o deixa passar com a escotilha
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.lab = Lab2()
        self.ctx = ctx_of(self.lab.spec())
        self.accounts, self.surface = access.load(self.lab.spec(), witness.http_full, 10)

    def tearDown(self) -> None:
        self.lab.close()

    def classes(self, name: str):
        return access_probes.run_class(name, self.ctx, self.surface, self.accounts,
                                       witness.http_full, 10)

    # --- intake ----------------------------------------------------------
    def test_o_intake_entra_nas_tres_contas_e_marca_cada_uma(self) -> None:
        com_sessao = [a.name for a in self.accounts if a.ok]
        self.assertEqual(sorted(com_sessao), ["admin", "alice", "bob", "bob-api"])
        marcadas = {a.name: a.marker for a in self.accounts if a.marker}
        self.assertEqual(marcadas.get("alice"), "alice@lab.test")
        self.assertEqual(marcadas.get("bob"), "bob@lab.test")
        self.assertEqual(access.highest(self.accounts).role, "admin")
        self.assertEqual([a.name for a in access.lowest(self.accounts)],
                         ["alice", "bob", "bob-api"])
        jwt = access_probes._jwt_in(self.accounts[-1].headers)[1]
        self.assertTrue(jwt.startswith("eyJ"), "a conta de API devia trazer o token no Bearer")

    # --- as dez classes ---------------------------------------------------
    def test_idor_le_o_recurso_da_outra_conta(self) -> None:
        cands = self.classes("idor")
        # os dois sentidos (bob le alice, alice le bob): UM achado, duas instancias
        self.assertEqual(len(cands), 2, cands)
        self.assertEqual(len({c.dedup_key for c in cands}), 1)
        self.assertEqual(sorted(c.endpoint.rsplit("/", 1)[-1] for c in cands), ["1", "2"])
        for c in cands:
            self.assertIn("IDOR", c.title)
            v = witness.verify(c.witness, self.ctx.state["http_full"], timeout=10)
            self.assertTrue(v.ok, v.reason)
        self.assertIn("alice", " ".join(c.evidence.get("note", "") for c in cands))

    def test_bfla_executa_a_funcao_de_admin(self) -> None:
        cands = self.classes("bfla")
        self.assertEqual(len(cands), 1, cands)
        self.assertIn("BFLA", cands[0].title)
        self.assertIn("/admin/stats", cands[0].endpoint)
        v = witness.verify(cands[0].witness, self.ctx.state["http_full"], timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_bypass403_abre_o_admin_com_x_original_url(self) -> None:
        cands = self.classes("bypass403")
        self.assertTrue(cands, "o /admin/users devia abrir com um cabecalho")
        self.assertIn("Bypass", cands[0].title)
        v = witness.verify(cands[0].witness, self.ctx.state["http_full"], timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_jwt_forjado_abre_o_admin(self) -> None:
        cands = self.classes("jwt")
        self.assertTrue(cands, "um token forjado devia entrar")
        self.assertIn("JWT", cands[0].title)
        v = witness.verify(cands[0].witness, self.ctx.state["http_full"], timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_csrf_post_sem_token_com_origin_externo(self) -> None:
        cands = self.classes("csrf")
        self.assertTrue(cands, "o POST /api/profile devia passar sem token")
        v = witness.verify(cands[0].witness, self.ctx.state["http_full"], timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_graphql_introspeccao(self) -> None:
        cands = self.classes("graphql")
        self.assertEqual(len(cands), 1, cands)
        v = witness.verify(cands[0].witness, self.ctx.state["http_full"], timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_massassign_aceita_role(self) -> None:
        cands = self.classes("massassign")
        self.assertTrue(cands, "o campo role devia ser aceite")
        self.assertIn("persistiu", cands[0].evidence.get("note", ""))
        v = witness.verify(cands[0].witness, self.ctx.state["http_full"], timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_reset_poisoning(self) -> None:
        cands = self.classes("reset")
        self.assertEqual(len(cands), 1, cands)
        self.assertIn("evil.example", cands[0].payload)
        v = witness.verify(cands[0].witness, self.ctx.state["http_full"], timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_ratelimit_e_enum(self) -> None:
        limite = self.classes("ratelimit")
        self.assertEqual(len(limite), 1, limite)
        enum = self.classes("enum")
        self.assertEqual(len(enum), 1, enum)
        self.assertIn("not found", enum[0].evidence.get("note", "").lower())

    # --- o controlo global ------------------------------------------------
    def test_a_app_curada_nao_produz_um_unico_achado(self) -> None:
        hard = Lab2(hardened=True)
        try:
            ctx = ctx_of(hard.spec())
            res = e3b_access.run(ctx)
        finally:
            hard.close()
        titulos = [c.title for c in res.candidates]
        self.assertEqual(titulos, [], "falsos positivos no alvo curado: " + str(titulos))
        # e as classes que nao podiam morder dizem por que
        linhas = {r.cls: r for r in ctx.state["coverage_rows"]}
        self.assertIn("SameSite", linhas["csrf"].state())
        self.assertEqual(linhas["idor"].state(), "Testado")

    def test_funil_e3b_e4_prova_idor_e_bfla_e_lista_as_instancias(self) -> None:
        ctx = self.ctx
        e3b = e3b_access.run(ctx)
        ctx.state["e3b"] = e3b
        self.assertGreaterEqual(len(e3b.candidates), 5, [c.title for c in e3b.candidates])
        e4_confirm.run(ctx)
        findings = ctx.state["e5_findings"]
        titulos = {f.title for f in findings}
        self.assertTrue(any("IDOR" in t for t in titulos), sorted(titulos))
        self.assertTrue(any("BFLA" in t for t in titulos), sorted(titulos))
        for f in findings:
            self.assertTrue(f.verdict is None or f.verdict.ok, f.title + ": " + str(f.verdict))
            self.assertTrue(f.instances, "achado sem instancia: " + f.title)


if __name__ == "__main__":
    unittest.main(verbosity=2)
