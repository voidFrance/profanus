"""F4 — o corpus de não-detecção: as 33 regras, e quantas o motor já respeita.

Uma fixture executável diz: dada esta entrada, um motor correto NÃO reporta (safe=true) ou
reporta (safe=false — é uma lacuna conhecida, contada). O teste falha se o número de
violações subir acima do baseline; descer é sempre bem-vindo, e baixar o baseline é uma
mudança à mão, de propósito.
"""
from __future__ import annotations

import hashlib
import json
import os
import unittest
from types import SimpleNamespace

from profanus import gates, witness

HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.join(HERE, "corpus", "rules.json")
BASELINE = os.path.join(HERE, "corpus", "baseline.json")


def load() -> dict:
    with open(CORPUS, encoding="utf-8") as fh:
        return json.load(fh)


def baseline() -> dict:
    try:
        with open(BASELINE, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def _resp(fixture: dict) -> dict:
    r = fixture.get("response") or {}
    text = str(r.get("text") or "")
    return {"status": int(r.get("status") or 0),
            "headers": {str(k).lower(): str(v) for k, v in (r.get("headers") or {}).items()},
            "text": text, "body": text.encode("utf-8"),
            "cookies": list(r.get("cookies") or []),
            "len": len(text), "sha": hashlib.sha256(text.encode()).hexdigest()[:16],
            "elapsed": 0.0}


def _cand(fields: dict) -> SimpleNamespace:
    base = {"title": "", "endpoint": "", "payload": "", "cwe": [], "cve": [],
            "dedup_key": "", "reachability": "", "oast_token": ""}
    base.update(fields or {})
    ns = SimpleNamespace(**base)
    ns.key = lambda: ns.dedup_key or hashlib.sha256(
        (ns.title + ns.endpoint + ns.payload + ",".join(ns.cwe) + ",".join(ns.cve)).encode()
    ).hexdigest()[:16]
    return ns


def evaluate(fixture: dict) -> tuple[bool, str]:
    """(reporta, razão) do motor para esta fixture. kind=gap nunca reporta."""
    kind = fixture.get("kind")
    if kind == "gap":
        return False, "não expressa: " + str(fixture.get("note") or "")
    if kind == "verifier":
        ok, why = witness.check(str(fixture.get("verifier") or ""), fixture.get("expect") or {},
                                _resp(fixture))
        return bool(ok), str(why)
    name = str(fixture.get("gate") or "")
    if name == "baseline_diff":
        seq = list(fixture.get("probe") or [])
        n = {"i": 0}

        def probe(_url: str) -> tuple[int, str]:
            item = seq[min(n["i"], len(seq) - 1)] if seq else [0, ""]
            n["i"] += 1
            return int(item[0]), str(item[1])
        return gates.baseline_diff(str(fixture.get("url") or ""), str(fixture.get("payload") or ""), probe)
    if name == "reachable":
        return gates.reachable(_cand(fixture.get("candidate") or {}))
    if name == "cpe_range_ok":
        return gates.cpe_range_ok(fixture.get("component") or {}, str(fixture.get("cve") or ""),
                                  fixture.get("rows") or [])
    if name == "dedup":
        seen = list(fixture.get("seen") or [])
        if fixture.get("seen_candidate"):
            seen = [_cand(fixture["seen_candidate"]).key()]
        return gates.dedup(_cand(fixture.get("candidate") or {}), seen)
    if name == "oast_confirmed":
        return gates.oast_confirmed(_cand(fixture.get("candidate") or {}), fixture.get("callbacks") or [])
    if name == "suppressed":
        return gates.suppressed(_cand(fixture.get("candidate") or {}), fixture.get("suppress") or [])
    return False, "portão desconhecido: " + name


def violations() -> list[dict]:
    """As fixtures em que o motor faz o contrário do que a regra manda."""
    out = []
    for f in load().get("rules") or []:
        if f.get("kind") == "gap":
            continue
        reports, why = evaluate(f)
        expected = not bool(f.get("safe", True))
        if reports != expected:
            out.append({"id": f.get("id"), "rule": f.get("rule"), "cls": f.get("cls"),
                        "reports": reports, "expected": expected, "why": why,
                        "note": f.get("why") or f.get("note") or ""})
    return out


class CorpusTests(unittest.TestCase):
    def test_all_33_rules_are_in_the_corpus(self) -> None:
        rules = load().get("rules") or []
        self.assertEqual(len(rules), 33)
        self.assertEqual(sorted(int(r["rule"]) for r in rules), list(range(1, 34)))
        kinds = {r["kind"] for r in rules}
        self.assertTrue(kinds <= {"verifier", "gate", "gap"}, kinds)

    def test_executable_fixtures_are_more_than_a_third(self) -> None:
        rules = load().get("rules") or []
        pinned = [r for r in rules if r.get("kind") != "gap"]
        self.assertGreaterEqual(len(pinned), 11, len(pinned))

    def test_no_regression_in_non_detection(self) -> None:
        bad = violations()
        allowed = int(baseline().get("corpus_fp_allowed", 0))
        self.assertLessEqual(
            len(bad), allowed,
            "o motor passou a violar regras do corpus: " + json.dumps(bad, ensure_ascii=False))

    def test_every_gap_says_why(self) -> None:
        for r in load().get("rules") or []:
            if r.get("kind") == "gap":
                self.assertTrue(r.get("note"), "regra " + str(r.get("rule")) + " sem razão")


if __name__ == "__main__":
    unittest.main()
