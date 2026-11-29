#!/usr/bin/env python3
"""Converte o report.json do motor no payload assinado que o /api/internal/run-callback espera."""
import json, sys, uuid

run_dir, org_id, run_id, out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
rep = json.load(open(run_dir + "/report.json"))
findings = rep.get("findings") or []
items = []
for f in findings:
    ev = f.get("evidence") or {}
    path = ev.get("response_path") or ev.get("evidence_path") or (run_dir + "/ev/")
    items.append({
        "severity": f.get("severity") or "info",
        "cwe": [c for c in (f.get("cwe") or []) if isinstance(c, str)][:10],
        "cve": [c for c in (f.get("cve") or []) if isinstance(c, str)][:10],
        "endpoint": (f.get("endpoint") or "")[:2000],
        "confidence": f.get("confidence") or "proved",
        "title": (f.get("title") or "achado")[:480],
        "evidencePath": str(path)[:1000],
    })

payload = {
    "runId": run_id,
    "orgId": org_id,
    "stage": "e5",
    "state": "done",
    "counters": {"findings": len(items), "assets": 1},
    "findings": items,
}
json.dump(payload, open(out, "w"), ensure_ascii=False)
print(payload["runId"], len(items))
