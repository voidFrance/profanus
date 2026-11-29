"use client";

import { useEffect, useState } from "react";
import { Reveal } from "@/components/landing/motion-primitives";
import { Scramble, SplitWords, TypeLines } from "@/components/landing/motion-kit";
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

/** Selo "prova selada": line-md `check-all` (MIT, via ThinkUI), SMIL puro. */
function SealedCheck() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 text-ok">
      <path
        fill="none"
        stroke="currentColor"
        strokeDasharray="24"
        strokeDashoffset="24"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M2 13.5l4 4l10.75 -10.75"
      >
        <animate fill="freeze" attributeName="stroke-dashoffset" begin="0.2s" dur="0.5s" values="24;0" />
      </path>
      <path
        fill="none"
        stroke="currentColor"
        strokeDasharray="24"
        strokeDashoffset="24"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M7.5 13.5l4 4l10.75 -10.75"
      >
        <animate fill="freeze" attributeName="stroke-dashoffset" begin="0.7s" dur="0.3s" to="0" />
      </path>
    </svg>
  );
}

function EvidencePanel({
  label,
  body,
  highlight,
  start = 0,
}: {
  label: string;
  body: string;
  highlight?: ReadonlyArray<string>;
  start?: number;
}) {
  return (
    <div className="min-w-0 bg-void-950">
      <p className="flex items-center gap-2 border-b border-void-700 px-4 py-2.5 font-mono text-[9px] uppercase tracking-[0.16em] text-alabaster-400">
        <span aria-hidden="true" className="size-1 rounded-full bg-ember" />
        {label}
      </p>
      <pre
        tabIndex={0}
        aria-label={`Evidência: ${label}`}
        className="max-h-64 overflow-auto p-4 font-mono text-[11px] leading-[1.7] text-alabaster-300"
      >
        <TypeLines body={body} {...(highlight ? { highlight } : {})} start={start} />
      </pre>
    </div>
  );
}

/**
 * Prova: um achado completo (pedido, resposta) e o artefacto `.md` com
 * impacto, correção e hash. Sem códigos de fase, CWE ou CVSS na interface.
 */
export function FindingArtifact() {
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
    <section
      id="exemplo"
      aria-labelledby="exemplo-title"
      className="landing-section relative border-t border-void-700/60 px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            id="exemplo-title"
            className="max-w-3xl text-balance text-h2 font-semibold text-alabaster-100"
          >
            <SplitWords
              segments={[
                { text: "Um achado real." },
                {
                  text: "O relatório é o produto.",
                  className: "font-serif font-semibold italic text-ember-hot",
                },
              ]}
            />
          </h2>
          <p className="mt-5 max-w-2xl text-pretty text-base leading-relaxed text-alabaster-300">
            Sem parágrafo redigido à mão. Cada achado chega com o pedido, a
            resposta, o impacto e a correção — mais um hash que sela a prova.
            Este é o arquivo que entra no ticket.
          </p>
        </Reveal>

        <Reveal delay={0.12} className="mt-10">
          <article className="overflow-hidden rounded-lg border border-void-700 bg-void-900 shadow-[0_40px_120px_-40px_color-mix(in_srgb,var(--color-ember)_28%,transparent)]">
            <header className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-7">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-alabaster-400">
                  {DEMO_FINDING.id} · {DEMO_FINDING.target}
                </p>
                <h3 className="mt-2 text-xl font-semibold tracking-[-0.01em] text-alabaster-100">
                  {DEMO_FINDING.title}
                </h3>
                <p className="mt-1.5 break-all font-mono text-[11px] text-alabaster-400">
                  {DEMO_FINDING.endpoint}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-sm border border-crit/40 bg-crit/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-crit">
                crítica
              </span>
            </header>

            <div className="grid gap-px border-y border-void-700 bg-void-700 md:grid-cols-2">
              <EvidencePanel
                label="Pedido"
                body={DEMO_FINDING.request}
                highlight={["ten_99281a/ledger"]}
              />
              <EvidencePanel
                label="Resposta"
                body={DEMO_FINDING.response}
                highlight={['"balance_brl"', '"pix_e2e"']}
                start={320}
              />
            </div>

            <div className="bg-void-850/50 p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="font-mono text-xs text-alabaster-100">
                    {DEMO_FINDING.id}.md
                  </span>
                  <span className="rounded-sm border border-void-700 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-alabaster-400">
                    markdown
                  </span>
                </div>
                <button
                  type="button"
                  onClick={download}
                  disabled={!hash}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-md border border-ember/40 bg-ember/10 px-3.5 text-xs font-medium text-ember-hot sm:h-9 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-ember/20 disabled:cursor-wait disabled:opacity-60"
                >
                  Descarregar .md
                </button>
              </div>

              <dl className="mt-5 grid gap-5 md:grid-cols-2 md:gap-8">
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-alabaster-400">
                    Impacto
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-alabaster-300">
                    {DEMO_FINDING.impact}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-alabaster-400">
                    Correção
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-alabaster-300">
                    {DEMO_FINDING.remediation}
                  </dd>
                </div>
              </dl>

              <div className="mt-5 border-t border-void-700 pt-4">
                <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-alabaster-400">
                  Prova · sha256
                  {hash ? (
                    <span className="inline-flex items-center gap-1 text-ok">
                      <SealedCheck />
                      selada
                    </span>
                  ) : null}
                </p>
                <code className="mt-1.5 block break-all font-mono text-[10.5px] leading-relaxed text-ember-hot">
                  {hash ? <Scramble text={hash} duration={1.6} /> : "a calcular no browser…"}
                </code>
                <p className="mt-1.5 font-mono text-[9px] text-alabaster-400">
                  calculado sobre pedido + resposta · dados do cliente substituídos
                </p>
              </div>
            </div>
          </article>
        </Reveal>
      </div>
    </section>
  );
}
