"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { SectionShell } from "@/components/landing/section-shell";
import { Frame } from "@/components/hud/frame";
import { Scramble, TypeLines } from "@/components/landing/motion-kit";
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

/** Selo "prova selada": quadrado cheio + legenda (cantos retos, traço 1.5). */
function SealedCheck() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 text-ok" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square">
      <path d="M3 8.5l3.2 3.2L13 4.8" />
    </svg>
  );
}

function EvidencePanel({
  label,
  body,
  highlight,
  start = 0,
  className = "",
}: {
  label: string;
  body: string;
  highlight?: ReadonlyArray<string>;
  start?: number;
  className?: string;
}) {
  return (
    <div className={`min-w-0 bg-void-950 ${className}`}>
      <p className="flex items-center gap-2 border-b border-void-700 px-4 py-2 font-mono text-micro font-medium uppercase text-alabaster-400">
        <span aria-hidden="true" className="size-1.5 bg-ember" />
        {label}
      </p>
      <pre
        tabIndex={0}
        aria-label={`Evidência: ${label}`}
        className="max-h-64 overflow-auto p-4 font-mono text-micro normal-case leading-[1.7] tracking-normal text-alabaster-300"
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
    <SectionShell id="exemplo" titleId="exemplo-title" className="border-t border-void-700">
      <h2
        id="exemplo-title"
        data-reveal
        style={{ "--d": 1 } as CSSProperties}
        className="max-w-3xl text-balance font-display text-h2 font-bold uppercase text-alabaster-100"
      >
        Um achado de exemplo.
        <span className="block text-ember-text">O relatório é o produto.</span>
      </h2>
      <p
        data-reveal
        style={{ "--d": 2 } as CSSProperties}
        className="mt-5 max-w-2xl text-pretty text-body text-alabaster-300"
      >
        Sem parágrafo redigido à mão. Cada achado chega com o pedido, a
        resposta, o impacto e a correção — mais um hash que sela a prova.
        Este é o arquivo que entra no ticket.
      </p>

      <div className="mt-8" data-reveal style={{ "--d": 3 } as CSSProperties}>
        <Frame variant="accent" crosshairs header={`${DEMO_FINDING.id.replace("-", "_").toUpperCase()}.md · SHA-256`} meta={DEMO_FINDING.discoveredAt}>
          <article>
            <header className="flex flex-wrap items-start justify-between gap-4 p-4 sm:p-8">
              <div className="min-w-0">
                <p className="font-mono text-micro font-medium uppercase text-alabaster-400">
                  {DEMO_FINDING.id} · {DEMO_FINDING.target}
                </p>
                <h3 className="mt-2 font-mono text-h3 text-alabaster-100">{DEMO_FINDING.title}</h3>
                <p className="mt-2 break-all font-mono text-micro text-alabaster-400">{DEMO_FINDING.endpoint}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 border border-crit px-2 py-1 font-mono text-micro font-medium uppercase text-crit">
                <span aria-hidden="true" className="size-1.5 bg-crit" />
                crítica
              </span>
            </header>

            <div className="grid gap-px border-y border-void-700 bg-void-700 md:grid-cols-12">
              <EvidencePanel
                className="md:col-span-8"
                label="Pedido"
                body={DEMO_FINDING.request}
                highlight={["ten_99281a/ledger"]}
              />
              <EvidencePanel
                className="md:col-span-4"
                label="Resposta"
                body={DEMO_FINDING.response}
                highlight={['"balance_brl"', '"pix_e2e"']}
                start={320}
              />
            </div>

            <div className="p-4 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="truncate font-mono text-micro font-medium text-alabaster-100">{DEMO_FINDING.id}.md</span>
                  <span className="border border-void-700 px-1.5 py-0.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                    markdown
                  </span>
                </div>
                <button
                  type="button"
                  onClick={download}
                  disabled={!hash}
                  className="inline-flex h-11 shrink-0 items-center justify-center border border-line-ui px-4 font-mono text-micro font-medium uppercase text-alabaster-100 transition-colors duration-140 ease-smooth hover-fine:border-alabaster-400 hover-fine:bg-void-800 active:translate-y-px disabled:cursor-not-allowed disabled:border-void-700 disabled:bg-void-850 disabled:text-alabaster-400 sm:h-9"
                >
                  {hash ? "Baixar .md" : "Calculando hash_"}
                </button>
              </div>

              <dl className="mt-5 grid gap-5 md:grid-cols-2 md:gap-8">
                <div>
                  <dt className="font-mono text-micro font-medium uppercase text-alabaster-400">Impacto</dt>
                  <dd className="mt-2 text-body text-alabaster-300">{DEMO_FINDING.impact}</dd>
                </div>
                <div>
                  <dt className="font-mono text-micro font-medium uppercase text-alabaster-400">Correção</dt>
                  <dd className="mt-2 text-body text-alabaster-300">{DEMO_FINDING.remediation}</dd>
                </div>
              </dl>

              <div className="mt-5 border-t border-void-700 pt-4">
                <p className="flex items-center gap-2 font-mono text-micro font-medium uppercase text-alabaster-400">
                  Prova · sha256
                  {hash ? (
                    <span className="inline-flex items-center gap-1 text-ok">
                      <SealedCheck />
                      selada
                    </span>
                  ) : null}
                </p>
                <code className="mt-2 block break-all border-l-2 border-ember bg-ember-wash px-3 py-2 font-mono text-micro normal-case tracking-normal text-ember-text">
                  {hash ? <Scramble text={hash} duration={1.6} /> : "calculando no navegador…"}
                </code>
                <p className="mt-2 font-mono text-micro text-alabaster-400">
                  calculado sobre pedido + resposta · dados do cliente substituídos
                </p>
              </div>
            </div>
          </article>
        </Frame>
      </div>
    </SectionShell>
  );
}
