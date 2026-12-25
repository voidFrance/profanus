"""Egress do tisme: o argv remoto, o fecho sem wrapper e o ruleset do wrapper (offline).

Nada aqui chama ssh nem a rede: `subprocess.run` e substituido, e o wrapper corre so em
`--render` (puro).
"""
from __future__ import annotations

import ast
import os
import shlex
import stat
import subprocess
import tempfile
import unittest
from unittest import mock

from profanus import netguard, tisme
from profanus.stages import e0_recon, e1_surface

HERE = os.path.dirname(os.path.abspath(__file__))
DEPLOY = os.path.normpath(os.path.join(HERE, "..", "..", "deploy", "tisme"))
WRAPPER = os.path.join(DEPLOY, "profanus-egress")
IP4, IP6 = "203.0.113.7", "2001:4860::1"


def _read(path: str) -> str:
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def _tokens(remote: str) -> list[str]:
    """O que o shell do tisme veria: o argv do `sudo`, depois do prefixo de PATH."""
    assert remote.startswith(tisme.PATH_PREFIX)
    return shlex.split(remote[len(tisme.PATH_PREFIX):])


class WrapTest(unittest.TestCase):
    def setUp(self) -> None:
        tisme.set_run_id("run-1")
        netguard.bind("alvo.test", [IP4, IP6], [80, 443])
        self.addCleanup(netguard.unbind)

    def test_target_argv(self) -> None:
        tok = _tokens(tisme.wrap("httpx -silent", "target"))
        self.assertEqual(tok[:9], ["sudo", "-n", "/usr/local/sbin/profanus-egress", "--run",
                                   "run-1", "--class", "target", "--allow",
                                   "203.0.113.7:80,203.0.113.7:443,"
                                   "[2001:4860::1]:80,[2001:4860::1]:443"])
        self.assertEqual(tok[9:], ["--", "env", "PATH=$PATH", "sh", "-c", "httpx -silent"])

    def test_passive_argv(self) -> None:
        tok = _tokens(tisme.wrap("subfinder -d alvo.test", "passive"))
        self.assertEqual(tok[:9], ["sudo", "-n", "/usr/local/sbin/profanus-egress", "--run",
                                   "run-1", "--class", "passive", "--deny",
                                   "203.0.113.7,2001:4860::1"])

    def test_ativo_com_porta_80_e_443_apenas(self) -> None:
        netguard.bind("alvo.test", [IP4], [80, 443])
        tok = _tokens(tisme.wrap("x", "target"))
        self.assertEqual(tok[tok.index("--allow") + 1],
                         "203.0.113.7:80,203.0.113.7:443")

    def test_porta_fora_de_80_443_nao_cai_em_fallback(self) -> None:
        """Scope com 8443 nao autoriza varrer 80/443: fecha em vez de alargar."""
        for ports in ([8443], [443, 8443], [80, 8080]):
            netguard.bind("alvo.test", [IP4], ports)
            with self.assertRaises(tisme.EgressUnavailable, msg=str(ports)):
                tisme.wrap("x", "target")

    def test_scope_sem_portas_fecha(self) -> None:
        netguard.bind("alvo.test", [IP4], [])
        with self.assertRaises(tisme.EgressUnavailable):
            tisme.wrap("x", "target")

    def test_ativo_com_aspas_e_ponto_e_virgula_nao_vira_sintaxe(self) -> None:
        asset = ";rm -rf /"
        cmd = "subfinder -d " + shlex.quote(asset) + " -silent"
        remote = tisme.wrap(cmd, "target")
        tok = _tokens(remote)
        self.assertEqual(tok[-1], cmd)
        self.assertEqual(shlex.split(tok[-1])[2], asset)
        self.assertNotIn(";rm", tok)                  # nunca e um argumento do wrapper
        # argv em lista: cada elemento passa por shlex.quote
        listed = _tokens(tisme.wrap(["subfinder", "-d", asset], "target"))[-1]
        self.assertEqual(shlex.split(listed), ["subfinder", "-d", asset])

    def test_o_shell_real_nao_executa_o_ativo(self) -> None:
        """`sh -c` a sério, com um `sudo` de mentira que so imprime o argv."""
        with tempfile.TemporaryDirectory() as d:
            marker = os.path.join(d, "PWNED")
            stub = os.path.join(d, "sudo")
            with open(stub, "w") as fh:
                fh.write('#!/bin/sh\nprintf "%s\\n" "$@"\n')
            os.chmod(stub, os.stat(stub).st_mode | stat.S_IXUSR)
            asset = "x.test;touch " + marker + ";"
            cmd = "subfinder -d " + shlex.quote(asset)
            remote = tisme.wrap(cmd, "passive")
            env = dict(os.environ, PATH=d + os.pathsep + os.environ.get("PATH", ""))
            out = subprocess.run(["sh", "-c", remote], env=env, capture_output=True,
                                 text=True, timeout=20).stdout
            self.assertFalse(os.path.exists(marker), "o ativo foi executado como shell")
            self.assertIn(cmd, out.splitlines())

    def test_sem_escopo_fecha(self) -> None:
        netguard.unbind()
        for cls in ("target", "passive"):
            with self.assertRaises(tisme.EgressUnavailable):
                tisme.wrap("httpx", cls)
        self.assertIn("command -v", tisme.wrap("command -v httpx", "none"))

    def test_classe_desconhecida(self) -> None:
        with self.assertRaises(ValueError):
            tisme.wrap("x", "tudo")
        with self.assertRaises(ValueError):
            tisme.set_run_id("a b;c")


class RunTest(unittest.TestCase):
    def setUp(self) -> None:
        tisme.set_run_id("run-2")
        netguard.bind("alvo.test", [IP4], [80, 443])
        self.addCleanup(netguard.unbind)

    def proc(self, rc: int, out: str = "", err: str = ""):
        import io

        def _fake(argv, **_kw):
            p = mock.Mock()
            p.stdout = io.BytesIO(out.encode("utf-8"))
            p.stderr = io.BytesIO(err.encode("utf-8"))
            p.returncode = rc
            p.wait.return_value = rc
            return p

        return mock.patch("subprocess.Popen", side_effect=_fake)

    def test_wrapper_em_falta_levanta_e_nao_repete_sem_cerco(self) -> None:
        for rc, out in ((127, "sudo: /usr/local/sbin/profanus-egress: command not found"),
                        (1, "sudo: a password is required"),
                        (1, "sudo: a terminal is required to read the password"),
                        (78, "profanus-egress: falta nft"),
                        (1, "tisme is not in the sudoers file")):
            with self.proc(rc, err=out) as run:
                with self.assertRaises(tisme.EgressUnavailable, msg=out):
                    tisme.run("httpx", egress="target")
            self.assertEqual(run.call_count, 1)       # uma tentativa, so a embrulhada
            self.assertIn("profanus-egress", run.call_args.args[0][-1])

    def test_ferramenta_em_falta_dentro_do_cerco_nao_e_egress(self) -> None:
        with self.proc(127, err="sh: 1: nuclei: not found"):
            self.assertEqual(tisme.run("nuclei", egress="target")[0], 127)

    def test_sem_escopo_nem_chama_ssh(self) -> None:
        netguard.unbind()
        with self.proc(0) as run:
            with self.assertRaises(tisme.EgressUnavailable):
                tisme.run("httpx", egress="target")
        run.assert_not_called()

    def test_none_corre_sem_wrapper(self) -> None:
        with self.proc(0, out="/usr/bin/httpx\n") as run:
            self.assertEqual(tisme.run("command -v httpx"), (0, "/usr/bin/httpx\n"))
        self.assertNotIn("profanus-egress", run.call_args.args[0][-1])

    def test_offline_fica_como_estava(self) -> None:
        netguard.unbind()
        tisme.enable_offline()
        self.addCleanup(tisme.disable_offline)
        with self.proc(0) as run:
            rc, _ = tisme.run("httpx -json", egress="target")
        run.assert_not_called()
        self.assertEqual(rc, 0)


class ClassificationTest(unittest.TestCase):
    """Cada chamada ao tisme dos estagios declara a sua classe (lista do scout)."""

    def classes(self, module) -> list[str]:
        tree = ast.parse(_read(module.__file__))
        found = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "_tool":
                kw = {k.arg: ast.unparse(k.value) for k in node.keywords}
                found.append(kw.get("egress", "'none'").strip("'\""))
        return found

    def test_e0(self) -> None:
        got = self.classes(e0_recon)
        self.assertEqual(sorted(got), ["passive", "passive", "target", "target"])

    def test_e1(self) -> None:
        got = self.classes(e1_surface)
        # o upload da wordlist tambem corre no cerco target: o ffuf (prof-scan) tem de
        # ler/escrever no diretorio 077 do run.
        self.assertEqual(sorted(got), ["passive", "target", "target", "target", "target"])

    def test_sem_cerco_o_estagio_nao_engole_a_excecao(self) -> None:
        for mod in (e0_recon, e1_surface):
            with mock.patch.object(mod.tisme, "run", side_effect=tisme.EgressUnavailable("x")):
                with self.assertRaises(tisme.EgressUnavailable):
                    mod._tool(None, "httpx", 5, egress="target")


def render(*args: str, resolvers: "str | None" = None) -> subprocess.CompletedProcess:
    """Rende o ruleset. Por omissao aponta a lista de resolvers para um ficheiro que nao
    existe: o render fica igual em qualquer host (o golden nao depende do /etc do dia).
    """
    env = dict(os.environ)
    env["PROFANUS_EGRESS_RESOLVERS"] = resolvers or "/nonexistent/egress-resolvers"
    return subprocess.run(["sh", WRAPPER, "--render", *args], capture_output=True, text=True,
                          timeout=20, env=env)


GOLDEN_TARGET = """\
add chain inet profanus_egress run_r1
add rule inet profanus_egress run_r1 ip daddr 127.0.0.53 udp dport 53 accept
add rule inet profanus_egress run_r1 ip daddr 127.0.0.53 tcp dport 53 accept
add rule inet profanus_egress run_r1 ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.0.0.0/24, 192.168.0.0/16, 198.18.0.0/15, 224.0.0.0/4, 240.0.0.0/4 } drop
add rule inet profanus_egress run_r1 ip6 daddr { ::/128, ::1/128, ::ffff:0:0/96, 64:ff9b::/96, 100::/64, 2001::/32, 2002::/16, fc00::/7, fe80::/10, ff00::/8 } drop
add rule inet profanus_egress run_r1 ip daddr 203.0.113.7 tcp dport 80 accept
add rule inet profanus_egress run_r1 ip daddr 203.0.113.7 tcp dport 443 accept
add rule inet profanus_egress run_r1 ip6 daddr 2001:4860::1 tcp dport 443 accept
add rule inet profanus_egress run_r1 counter drop
insert rule inet profanus_egress output socket cgroupv2 level 2 "profanus.slice/profanus-r1.scope" jump run_r1 comment "profanus-run-r1"
"""

GOLDEN_PASSIVE = """\
add chain inet profanus_egress run_r_d2
add rule inet profanus_egress run_r_d2 ip daddr 127.0.0.53 udp dport 53 accept
add rule inet profanus_egress run_r_d2 ip daddr 127.0.0.53 tcp dport 53 accept
add rule inet profanus_egress run_r_d2 ip daddr { 203.0.113.7, 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.0.0.0/24, 192.0.2.0/24, 192.168.0.0/16, 198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24, 224.0.0.0/4, 240.0.0.0/4 } drop
add rule inet profanus_egress run_r_d2 ip6 daddr { 2001:4860::1, ::/128, ::1/128, ::ffff:0:0/96, 64:ff9b::/96, 100::/64, 2001::/32, 2001:db8::/32, 2002::/16, fc00::/7, fe80::/10, ff00::/8 } drop
add rule inet profanus_egress run_r_d2 tcp dport 443 accept
add rule inet profanus_egress run_r_d2 counter drop
insert rule inet profanus_egress output socket cgroupv2 level 2 "profanus.slice/profanus-r.2.scope" jump run_r_d2 comment "profanus-run-r.2"
"""


class WrapperRenderTest(unittest.TestCase):
    def test_golden_target(self) -> None:
        p = render("--run", "r1", "--class", "target", "--allow",
                   "203.0.113.7:80,203.0.113.7:443,[2001:4860::1]:443,203.0.113.7:80")
        self.assertEqual((p.returncode, p.stdout), (0, GOLDEN_TARGET), p.stderr)

    def test_golden_passive(self) -> None:
        p = render("--run", "r.2", "--class", "passive", "--deny", "203.0.113.7,2001:4860::1")
        self.assertEqual((p.returncode, p.stdout), (0, GOLDEN_PASSIVE), p.stderr)

    def test_args_invalidos_sao_recusados(self) -> None:
        bad = [
            ("r1", "target", "--allow", "203.0.113.7:8080"),
            ("r1", "target", "--allow", "203.0.113.7:80;id"),
            ("r1", "target", "--allow", "203.0.113.7"),
            ("r1", "target", "--allow", "300.1.1.1:80"),
            ("r1", "target", "--allow", "01.2.3.4:80"),
            ("r1", "target", "--allow", "2001:4860::1:80"),
            ("r1", "target", "--allow", "[1::2::3]:80"),
            ("r1", "target", "--allow", "[2001:4860::zz]:80"),
            ("r1", "target", "--allow", "$(id):80"),
            ("r1", "target", "--allow", "203.0.113.7:80", "--deny", "1.2.3.4"),
            ("r1", "target"),
            ("../x", "target", "--allow", "203.0.113.7:80"),
            ("r1", "passive", "--deny", "10.0.0.0/8"),
            ("r1", "passive", "--deny", "nao-ip"),
            ("r1", "passive", "--allow", "203.0.113.7:80"),
            ("r1", "root", "--allow", "203.0.113.7:80"),
        ]
        for rid, cls, *rest in bad:
            p = render("--run", rid, "--class", cls, *rest)
            self.assertEqual(p.returncode, 64, (rid, cls, rest, p.stdout, p.stderr))
            self.assertEqual(p.stdout, "")

    def test_resolvers_do_host_entram_no_ruleset(self) -> None:
        """Sem os resolvers do host o DNS das ferramentas morre (tisme, 08/12/2026):
        o cerco so deixava 127.0.0.53 e o resolv.conf apontava 1.1.1.1/8.8.8.8."""
        import tempfile

        f = tempfile.NamedTemporaryFile("w", suffix=".resolvers", delete=False)
        with f:
            f.write("1.1.1.1\n2606:4700:4700::1111\n1.1.1.1\n")
            caminho = f.name
        try:
            p = render("--run", "r1", "--class", "passive", "--deny", "203.0.113.7",
                       resolvers=caminho)
        finally:
            os.unlink(caminho)
        self.assertEqual(p.returncode, 0, p.stderr)
        linhas = p.stdout.splitlines()
        v4 = [l for l in linhas if " ip daddr 1.1.1.1 udp dport 53 " in l
              or " ip daddr 1.1.1.1 tcp dport 53 " in l]
        v6 = [l for l in linhas if " ip6 daddr 2606:4700:4700::1111 " in l]
        self.assertEqual(len(v4), 2, "1.1.1.1 tem de render udp e tcp, e so uma vez:\n" + p.stdout)
        self.assertEqual(len(v6), 2, "resolver IPv6 tem de render ip6 udp e tcp:\n" + p.stdout)
        self.assertTrue(any("127.0.0.53" in l for l in linhas), p.stdout)

    def test_exige_root_fora_do_render(self) -> None:
        if os.geteuid() == 0:
            self.skipTest("a correr como root")
        p = subprocess.run(["sh", WRAPPER, "--run", "r1", "--class", "passive", "--", "true"],
                           capture_output=True, text=True, timeout=20)
        self.assertEqual(p.returncode, 78, p.stderr)

    def test_sudoers_so_deixa_o_binario(self) -> None:
        text = _read(os.path.join(DEPLOY, "profanus-egress.sudoers"))
        rules = [ln for ln in text.splitlines() if "NOPASSWD" in ln]
        self.assertEqual(len(rules), 1)
        self.assertTrue(rules[0].endswith("NOPASSWD: /usr/local/sbin/profanus-egress"), rules)

    def test_base_nft_tem_o_default_deny(self) -> None:
        text = _read(os.path.join(DEPLOY, "profanus.nft"))
        self.assertIn("table inet profanus_egress", text)
        self.assertIn('meta skuid { "prof-scan", "prof-passive" } counter drop', text)

    def test_wrapper_e_sh_posix(self) -> None:
        p = subprocess.run(["sh", "-n", WRAPPER], capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stderr)


if __name__ == "__main__":
    unittest.main()
