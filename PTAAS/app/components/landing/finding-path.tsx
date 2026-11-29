"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { buildFindingMarkdown, DEMO_FINDING } from "@/components/landing/finding-demo";
import { useEvidenceHash } from "@/components/landing/use-evidence-hash";
import { Bridge } from "@/components/landing/bridge";

const STEP_MS = 5200;

const TABS = [
  { key: "pedido", label: "Pedido", value: "GET", link: "enviado" },
  { key: "resposta", label: "Resposta", value: "200 OK", link: "revela" },
  { key: "impacto", label: "Impacto", value: "Crítico", link: "exige" },
  { key: "correcao", label: "Correção", value: "RLS", link: "" },
] as const;

function Panel({ tab }: { tab: (typeof TABS)[number]["key"] }) {
  if (tab === "pedido" || tab === "resposta") {
    const body = tab === "pedido" ? DEMO_FINDING.request : DEMO_FINDING.response;
    return (
      <pre
        tabIndex={0}
        aria-label={tab === "pedido" ? "Pedido enviado" : "Resposta recebida"}
        className="max-h-[300px] overflow-auto font-mono text-[13px] leading-[1.75] text-alabaster-300"
      >
        <code>{body}</code>
      </pre>
    );
  }
  return (
    <p className="max-w-[60ch] text-[17px] leading-relaxed text-alabaster-100">
      {tab === "impacto" ? DEMO_FINDING.impact : DEMO_FINDING.remediation}
    </p>
  );
}

/**
 * O achado como caminho: quatro abas que avançam sozinhas (barra de
 * progresso), o painel do passo e, ao lado, o encadeamento. Hash e download
 * ficam sempre visíveis.
 */
export function FindingPath() {
  const hash = useEvidenceHash(DEMO_FINDING);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [auto, setAuto] = useState(true);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setAuto(false);
  }, []);

  function download() {
    if (!hash) return;
    const blob = new Blob([buildFindingMarkdown(DEMO_FINDING, hash)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${DEMO_FINDING.id}.md`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const tab = TABS[active] ?? TABS[0];

  return (
    <section
      id="exemplo"
      ref={root}
      aria-labelledby="exemplo-title"
      className="scroll-mt-24 px-5 pb-12 pt-32 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-end lg:gap-16">
          <h2
            id="exemplo-title"
            className="font-display text-[clamp(2.6rem,6vw,5.25rem)] font-semibold leading-[0.98] tracking-[-0.05em] text-alabaster-100"
          >
            O relatório é <span className="text-ember">o produto.</span>
          </h2>
          <div>
            <p className="max-w-[48ch] text-[17px] leading-relaxed text-alabaster-300">
              Este é um achado de exemplo, com dados de cliente substituídos:{" "}
              <span className="text-alabaster-100">{DEMO_FINDING.title.toLowerCase()}</span> em{" "}
              <span className="font-mono text-[15px] text-alabaster-100">{DEMO_FINDING.target}</span>.
            </p>
            <button
              type="button"
              onClick={download}
              disabled={!hash}
              className="mt-5 inline-flex min-h-11 items-center gap-2 border-b border-alabaster-400 text-[15px] text-alabaster-100 transition-colors duration-(--motion-dur-2) ease-out hover-fine:border-ember disabled:cursor-wait disabled:opacity-60"
            >
              Baixar {DEMO_FINDING.id}.md <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        <div
          className={`mt-14 ${paused || !auto ? "path-paused" : ""}`}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={() => setPaused(false)}
        >
          <div role="tablist" aria-label="Partes do achado" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {TABS.map((item, i) => {
              const selected = i === active;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  id={`tab-${item.key}`}
                  aria-selected={selected}
                  aria-controls="finding-panel"
                  onClick={() => {
                    setActive(i);
                    setAuto(false);
                  }}
                  className={`relative overflow-hidden px-5 pb-5 pt-4 text-left transition-colors duration-(--motion-dur-3) ease-out ${
                    selected ? "bg-ember text-on-ember" : "bg-void-900 text-alabaster-300 hover-fine:bg-void-850"
                  }`}
                >
                  <span className="block text-[13px] opacity-80">{item.label}</span>
                  <span className="mt-1 block font-mono text-[15px] font-medium">{item.value}</span>
                  {selected && auto ? (
                    <span
                      key={`p-${active}`}
                      aria-hidden="true"
                      className="path-progress absolute inset-x-0 bottom-0 h-[3px] origin-left bg-on-ember/80"
                      style={{ "--path-ms": `${STEP_MS}ms` } as CSSProperties}
                      onAnimationEnd={() => setActive((current) => (current + 1) % TABS.length)}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-2 grid gap-px bg-void-700 lg:grid-cols-[1fr_20rem]">
            <div id="finding-panel" role="tabpanel" aria-labelledby={`tab-${tab.key}`} className="min-h-[300px] bg-void-900 p-6 sm:p-8">
              <p className="mb-4 text-[13px] text-alabaster-400">
                {DEMO_FINDING.id} · {tab.label}
              </p>
              <Panel tab={tab.key} />
            </div>
            <ol aria-label="Encadeamento do achado" className="bg-void-900 p-6 sm:p-8">
              {TABS.map((item, i) => (
                <li key={item.key} className="text-[14px]">
                  <span className={`flex items-center gap-3 ${i === active ? "text-alabaster-100" : "text-alabaster-400"}`}>
                    <span
                      aria-hidden="true"
                      className={`grid size-6 place-items-center font-mono text-[11px] ${i === active ? "bg-ember text-on-ember" : "bg-void-800"}`}
                    >
                      {i + 1}
                    </span>
                    {item.label}
                  </span>
                  {item.link ? (
                    <span className="my-2 ml-[0.55rem] block border-l border-void-600 py-1 pl-5 font-mono text-[12px] text-alabaster-400">
                      ↓ {item.link}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>

          <div className="mt-2 flex flex-wrap items-end justify-between gap-4 bg-void-900 p-6 sm:px-8">
            <div className="min-w-0">
              <p className="text-[13px] text-alabaster-400">Hash SHA-256 de pedido e resposta, calculado agora nesta página</p>
              <code data-testid="evidence-hash" className="mt-1 block break-all font-mono text-[13px] text-ember-hot">
                {hash ?? "calculando no navegador…"}
              </code>
            </div>
            <span className="font-mono text-[12px] text-alabaster-400">{DEMO_FINDING.discoveredAt}</span>
          </div>
        </div>
        <Bridge question="E o que chega quando não é o Profanus?" href="#comparar" />
      </div>
    </section>
  );
}
