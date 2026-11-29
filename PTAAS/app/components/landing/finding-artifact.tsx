"use client";

import { useEffect, useState } from "react";
import {
  buildFindingMarkdown,
  DEMO_FINDING,
  type DemoFinding,
} from "@/components/landing/finding-demo";

function useEvidenceHash(finding: DemoFinding): string | null {
  const [hash, setHash] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function compute() {
      try {
        const payload = new TextEncoder().encode(
          `${finding.request}\n\n${finding.response}`,
        );
        const digest = await crypto.subtle.digest("SHA-256", payload);
        const hex = Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");
        if (!cancelled) setHash(hex);
      } catch {
        if (!cancelled) setHash(null);
      }
    }

    void compute();
    return () => {
      cancelled = true;
    };
  }, [finding.request, finding.response]);

  return hash;
}

function EvidencePanel({ label, body }: { label: string; body: string }) {
  return (
    <div className="min-w-0 bg-void-950">
      <p className="border-b border-void-700 px-4 py-2.5 text-xs font-medium text-alabaster-300">
        {label}
      </p>
      <pre
        tabIndex={0}
        aria-label={`Evidência: ${label}`}
        className="max-h-64 overflow-auto p-4 font-mono text-[12px] leading-[1.7] text-alabaster-300"
      >
        <code>{body}</code>
      </pre>
    </div>
  );
}

/**
 * O achado de exemplo como documento: pedido e resposta reais, impacto,
 * correção e o hash calculado no navegador. É a peça central da landing.
 */
export function FindingRecord() {
  const hash = useEvidenceHash(DEMO_FINDING);

  function download() {
    if (!hash) return;
    const markdown = buildFindingMarkdown(DEMO_FINDING, hash);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${DEMO_FINDING.id}.md`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <article
      id="exemplo"
      aria-labelledby="exemplo-title"
      className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-void-700 p-5 sm:px-7">
        <div className="min-w-0">
          <p className="text-[13px] text-alabaster-400">
            Achado <span className="font-mono text-alabaster-300">{DEMO_FINDING.id}</span>
            {" em "}
            <span className="font-mono text-alabaster-300">{DEMO_FINDING.target}</span>
          </p>
          <h2
            id="exemplo-title"
            className="mt-1.5 font-display text-xl font-semibold tracking-[-0.015em] text-alabaster-100 sm:text-2xl"
          >
            {DEMO_FINDING.title}
          </h2>
          <p className="mt-1 break-all font-mono text-[12px] text-alabaster-400">
            {DEMO_FINDING.endpoint}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-sm border border-crit/40 bg-crit/10 px-2 py-1 text-xs font-medium text-crit">
          Severidade crítica
        </span>
      </header>

      <div className="grid gap-px bg-void-700 md:grid-cols-2">
        <EvidencePanel label="Pedido enviado" body={DEMO_FINDING.request} />
        <EvidencePanel label="Resposta recebida" body={DEMO_FINDING.response} />
      </div>

      <dl className="grid gap-6 border-t border-void-700 p-5 sm:px-7 md:grid-cols-2 md:gap-10">
        <div>
          <dt className="text-xs font-medium text-alabaster-400">Impacto</dt>
          <dd className="mt-1.5 text-[15px] leading-relaxed text-alabaster-100">
            {DEMO_FINDING.impact}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-alabaster-400">Correção</dt>
          <dd className="mt-1.5 text-[15px] leading-relaxed text-alabaster-100">
            {DEMO_FINDING.remediation}
          </dd>
        </div>
      </dl>

      <footer className="flex flex-wrap items-end justify-between gap-4 border-t border-void-700 bg-void-850/60 p-5 sm:px-7">
        <div className="min-w-0">
          <p className="text-xs font-medium text-alabaster-400">
            Hash SHA-256 de pedido e resposta
          </p>
          <code className="mt-1 block break-all font-mono text-[12px] leading-relaxed text-ember-hot">
            {hash ?? "calculando no navegador…"}
          </code>
          <p className="mt-1 text-xs text-alabaster-400">
            Calculado agora, nesta página. Dados do cliente substituídos.
          </p>
        </div>
        <button
          type="button"
          onClick={download}
          disabled={!hash}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-void-600 bg-void-900 px-3.5 text-[13px] font-medium text-alabaster-100 transition-colors duration-(--motion-dur-2) ease-out hover-fine:border-ember/60 disabled:cursor-wait disabled:opacity-60"
        >
          Baixar {DEMO_FINDING.id}.md
        </button>
      </footer>
    </article>
  );
}
