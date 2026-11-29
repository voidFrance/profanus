"""Login com JavaScript e TOTP: o codigo certo e a pagina a correr."""
from __future__ import annotations

import os
import sys
import unittest

from profanus import browser, login, witness

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lab5 import MARKER, PW, SECRET, USER, Lab5  # noqa: E402


class TotpTests(unittest.TestCase):
    def test_vectores_do_rfc6238(self) -> None:
        # a seed do RFC e "12345678901234567890" (ASCII), aqui em base32
        seed = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
        self.assertEqual(login.totp(seed, at=59), "287082")
        self.assertEqual(login.totp(seed, at=1111111109), "081804")
        self.assertEqual(login.totp(seed, at=2000000000), "279037")

    def test_o_codigo_muda_a_cada_30_segundos(self) -> None:
        a = login.totp(SECRET, at=1000)
        self.assertEqual(a, login.totp(SECRET, at=1010))
        self.assertNotEqual(a, login.totp(SECRET, at=1040))

    def test_o_fragmento_leva_o_codigo(self) -> None:
        frag = login.login_fragment("alice", "pw", SECRET, at=1000)
        self.assertIn("u=alice", frag)
        self.assertIn("t=" + login.totp(SECRET, at=1000), frag)


class LoginBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.lab = Lab5(require_totp=True)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.lab.close()

    def test_o_browser_entra_com_totp_e_o_controlo_nao(self) -> None:
        if not browser.available():
            self.skipTest("sem browser nesta maquina")
        ok, dom, w = login.browser_login(self.lab.base + "/login", USER, PW, MARKER,
                                         totp_secret=SECRET)
        self.assertTrue(ok, dom[:200])
        self.assertIn(MARKER, dom)
        v = witness.verify(w, None, timeout=30, driver=browser.dom)
        self.assertTrue(v.ok, v.reason)
        self.assertIn("0/2", v.reason)

    def test_sem_o_segundo_fator_nao_entra(self) -> None:
        if not browser.available():
            self.skipTest("sem browser nesta maquina")
        ok, dom, w = login.browser_login(self.lab.base + "/login", USER, PW, MARKER,
                                         totp_secret="")
        self.assertFalse(ok, dom[:200])
        self.assertNotIn(MARKER, dom)


if __name__ == "__main__":
    unittest.main(verbosity=2)
