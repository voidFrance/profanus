"""scope.json v1: validacao, forma canonica, vetor cruzado com TS, janela. Offline."""
import copy
import datetime as dt
import json
import os
import tempfile
import unittest

from profanus import scope

VECTOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vectors", "scope-v1.json")
UTC = dt.timezone.utc


def vector() -> dict:
    with open(VECTOR, encoding="utf-8") as f:
        return json.load(f)


class VectorTest(unittest.TestCase):
    def test_vector_reproduces_canonical_and_sha(self) -> None:
        v = vector()
        s = scope.validate(scope.parse(json.dumps(v["input"])))
        self.assertEqual(scope.canonical(s).decode(), v["canonical"])
        self.assertEqual(scope.sha256_hex(s), v["sha256"])
        self.assertEqual(v["sha256"], "ed25602f28a85951642ce0a79f6b2685fb344771b852c7fbda71107dc1b715b5")

    def test_vector_input_is_not_in_sorted_order(self) -> None:
        keys = list(vector()["input"])
        self.assertNotEqual(keys, sorted(keys))

    def test_canonical_is_exactly_json_dumps_rule(self) -> None:
        s = scope.validate(vector()["input"])
        self.assertEqual(scope.canonical(s),
                         json.dumps(s, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode())


class LoadTest(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)

    def write(self, text: str) -> str:
        p = os.path.join(self.dir.name, "scope.json")
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)
        return p

    def test_load_valid(self) -> None:
        s = scope.load_scope(self.write(json.dumps(vector()["input"])))
        self.assertEqual(s["host"], "exemplo.com.br")

    def test_missing_file_and_garbage(self) -> None:
        with self.assertRaises(scope.ScopeInvalid):
            scope.load_scope(os.path.join(self.dir.name, "nao-existe.json"))
        for text in ("", "{", "[]", "null", '{"v":1,"v":1}'):
            with self.assertRaises(scope.ScopeInvalid, msg=text):
                scope.load_scope(self.write(text))

    def test_invalid_utf8_file(self) -> None:
        p = os.path.join(self.dir.name, "bad.json")
        with open(p, "wb") as f:
            f.write(b"\xff\xfe")
        with self.assertRaises(scope.ScopeInvalid):
            scope.load_scope(p)

    def test_float_and_negative_zero_in_text(self) -> None:
        base = json.dumps(vector()["input"])
        for old, new in (('"max_rps": 5', '"max_rps": 5.0'), ('"max_rps": 5', '"max_rps": 5e0'),
                         ('"max_rps": 5', '"max_rps": -0'), ('"max_rps": 5', '"max_rps": NaN')):
            text = base.replace(old, new)
            self.assertNotEqual(text, base)
            with self.assertRaises(scope.ScopeInvalid, msg=new):
                scope.load_scope(self.write(text))


class ValidateTest(unittest.TestCase):
    def bad(self, **change) -> None:
        s = copy.deepcopy(vector()["input"])
        for k, v in change.items():
            if v is KeyError:
                del s[k]
            else:
                s[k] = v
        with self.assertRaises(scope.ScopeInvalid, msg=repr(change)):
            scope.validate(s)

    def test_unknown_key(self) -> None:
        self.bad(extra=1)

    def test_every_key_is_required(self) -> None:
        for k in vector()["input"]:
            self.bad(**{k: KeyError})

    def test_non_ascii_strings(self) -> None:
        self.bad(host="exemplo.com.bré")
        self.bad(exclusions=["/adémin"])
        self.bad(methods=["GET\n", "HEAD"])
        s = copy.deepcopy(vector()["input"])
        s["é"] = 1
        with self.assertRaises(scope.ScopeInvalid):
            scope.validate(s)

    def test_non_integer_numbers(self) -> None:
        self.bad(max_rps=5.0)
        self.bad(max_rps=True)
        self.bad(max_rps=0)
        self.bad(ports=[80.0, 443])
        self.bad(ports=[80, True])
        self.bad(v=1.0)
        self.bad(v=True)
        self.bad(v=2)

    def test_field_shapes(self) -> None:
        self.bad(run_id="00000000-0000-4000-8000-00000000000G")
        self.bad(run_id="00000000-0000-4000-8000-00000000000A")
        self.bad(mode="prod")
        self.bad(profile="full")
        self.bad(asset_kind="repo")
        self.bad(host="Exemplo.com.br")
        self.bad(host="exemplo.com.br.")
        self.bad(host="-a.com")
        self.bad(asset_kind="ip", host="exemplo.com.br")
        self.bad(verified_ips=["203.0.113.010"])
        self.bad(verified_ips=["203.0.113.11", "203.0.113.10"])
        self.bad(verified_ips=[])
        self.bad(ports=[443, 80])
        self.bad(ports=[80, 80])
        self.bad(ports=[0])
        self.bad(methods=["HEAD", "GET"])
        self.bad(methods=["GET", "GET"])
        self.bad(exclusions=[""])
        self.bad(window_from="2026-12-03T00:00:00+00:00")
        self.bad(window_from="2026-13-03T00:00:00Z")
        self.bad(window_from="2026-12-10T00:00:00Z")
        self.bad(issued_at="2026-12-03")
        self.bad(terms_version="2026-02-30")
        self.bad(letter_version="20261202")

    def test_fixture_may_have_no_verified_ips(self) -> None:
        s = copy.deepcopy(vector()["input"])
        s.update(mode="fixture", verified_ips=[])
        scope.validate(s)

    def test_ip_asset(self) -> None:
        s = copy.deepcopy(vector()["input"])
        s.update(asset_kind="ip", host="203.0.113.10")
        scope.validate(s)

    def test_not_an_object(self) -> None:
        for o in ([], "x", 1, None):
            with self.assertRaises(scope.ScopeInvalid):
                scope.validate(o)


class WindowTest(unittest.TestCase):
    def setUp(self) -> None:
        self.s = scope.validate(copy.deepcopy(vector()["input"]))

    def test_edges(self) -> None:
        self.assertFalse(scope.window_open(self.s, dt.datetime(2026, 12, 2, 23, 59, 59, tzinfo=UTC)))
        self.assertTrue(scope.window_open(self.s, dt.datetime(2026, 12, 3, 0, 0, 0, tzinfo=UTC)))
        self.assertTrue(scope.window_open(self.s, dt.datetime(2026, 12, 9, 23, 59, 59, tzinfo=UTC)))
        self.assertFalse(scope.window_open(self.s, dt.datetime(2026, 12, 10, 0, 0, 0, tzinfo=UTC)))

    def test_epoch_and_naive(self) -> None:
        t = dt.datetime(2026, 12, 5, tzinfo=UTC)
        self.assertTrue(scope.window_open(self.s, t.timestamp()))
        self.assertTrue(scope.window_open(self.s, t.replace(tzinfo=None)))

    def test_default_now_is_utc_clock(self) -> None:
        self.assertIsInstance(scope.window_open(self.s), bool)


if __name__ == "__main__":
    unittest.main()
