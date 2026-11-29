"use client";

import { useEffect, useState } from "react";
import type { DemoFinding } from "@/components/landing/finding-demo";

/** SHA-256 (hex) de pedido + resposta, calculado no navegador de quem lê. */
export function useEvidenceHash(finding: DemoFinding): string | null {
  const [hash, setHash] = useState<string | null>(null);

  useEffect(() => {
    // Sem contexto seguro (http fora de localhost) não há crypto.subtle.
    if (!globalThis.crypto?.subtle) return;
    let cancelled = false;
    const payload = new TextEncoder().encode(`${finding.request}\n\n${finding.response}`);
    crypto.subtle
      .digest("SHA-256", payload)
      .then((digest) => {
        if (cancelled) return;
        setHash(
          Array.from(new Uint8Array(digest))
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join(""),
        );
      })
      .catch(() => {
        if (!cancelled) setHash(null);
      });
    return () => {
      cancelled = true;
    };
  }, [finding.request, finding.response]);

  return hash;
}
