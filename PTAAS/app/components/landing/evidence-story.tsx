"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { buildFindingMarkdown, DEMO_FINDING } from "@/components/landing/finding-demo";

/**
 * Um achado, do pedido à correção — com os dados de demonstração de
 * `finding-demo.ts` (fictícios e rotulados). Seis estágios numa lista de
 * separadores (setas, Home, End); nunca avança sozinho. O SHA-256 é
 * calculado no browser sobre pedido + resposta e sela o `.md` descarregado.
 * Todo o texto técnico é renderizado como texto (sem HTML injectado).
 */

function useEvidenceHash(): string | null {
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const payload = new TextEncoder().encode(`${DEMO_FINDING.request}\n\n${DEMO_FINDING.response}`);
    crypto.subtle
      .digest("SHA-256", payload)
      .then((digest) => {
        if (cancelled) return;
        setHash(Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(""));
      })
      .catch(() => {
        if (!cancelled) setHash(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return hash;
}

function Code({ label, body, mark }: { label: string; body: string; mark: readonly string[] }) {
  const lines = body.split("\n");
  return (
    <figure className="overflow-hidden rounded-lg border border-border bg-bg">
      <figcaption className="border-b border-border px-4 py-2.5 text-[12.5px] text-fg-3">{label}</figcaption>
      <pre tabIndex={0} aria-label={label} className="max-h-[320px] overflow-auto py-3 font-mono text-[12.5px] leading-[1.75]">
        {lines.map((line, i) => {
          const hit = mark.some((m) => line.includes(m));
          return (
            <span
              key={i}
              className={`block border-l-2 px-4 ${hit ? "border-ember bg-ember/10 text-fg" : "border-transparent text-fg-2"}`}
            >
              {line || " "}
            </span>
          );
        })}
      </pre>
    </figure>
  );
}

export function EvidenceStory() {
  const hash = useEvidenceHash();
  const [index, setIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const base = useId();

  const download = () => {
    if (!hash) return;
    const blob = new Blob([buildFindingMarkdown(DEMO_FINDING, hash)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${DEMO_FINDING.id}.md`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const steps = [
    {
      tab: "Pedido",
      title: "O pedido enviado",
      lead: "O motor pede o extrato de um tenant que não é o da sessão, trocando só o identificador na rota.",
      body: <Code label="Pedido HTTP" body={DEMO_FINDING.request} mark={["ten_99281a"]} />,
    },
    {
      tab: "Resposta",
      title: "A resposta observada",
      lead: "200 OK com o saldo e chaves Pix do outro tenant. As linhas marcadas são a evidência.",
      body: <Code label="Resposta HTTP" body={DEMO_FINDING.response} mark={['"balance_brl"', '"pix_e2e"', "ten_99281a"]} />,
    },
    {
      tab: "Problema",
      title: DEMO_FINDING.title,
      lead: "A API usa o tenant_id do caminho e não o confronta com a sessão autenticada.",
      body: (
        <dl className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
          <div className="bg-bg px-4 py-3.5">
            <dt className="text-[12.5px] text-fg-3">Severidade</dt>
            <dd className="mt-1 flex items-center gap-2 text-[14px] font-medium text-sev-critical">
              <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3">
                <path d="M6 1l5 9.5H1z" fill="currentColor" />
              </svg>
              Crítica
            </dd>
          </div>
          <div className="bg-bg px-4 py-3.5 sm:col-span-2">
            <dt className="text-[12.5px] text-fg-3">Endpoint</dt>
            <dd className="mt-1 break-all font-mono text-[13px] text-fg">{DEMO_FINDING.endpoint}</dd>
          </div>
          <div className="bg-bg px-4 py-3.5 sm:col-span-3">
            <dt className="text-[12.5px] text-fg-3">Alvo e momento</dt>
            <dd className="mt-1 break-all font-mono text-[13px] text-fg">
              {DEMO_FINDING.target}, {DEMO_FINDING.discoveredAt}
            </dd>
          </div>
        </dl>
      ),
    },
    {
      tab: "Impacto",
      title: "O que um atacante consegue",
      lead: null,
      body: <p className="max-w-2xl text-[16px] leading-relaxed text-fg">{DEMO_FINDING.impact}</p>,
    },
    {
      tab: "Correção",
      title: "Como corrigir",
      lead: null,
      body: <p className="max-w-2xl text-[16px] leading-relaxed text-fg">{DEMO_FINDING.remediation}</p>,
    },
    {
      tab: "Integridade",
      title: "A prova selada",
      lead: "SHA-256 do pedido e da resposta, calculado agora no seu navegador. Se uma linha da evidência mudar, o hash muda.",
      body: (
        <div className="rounded-lg border border-border bg-bg p-4 sm:p-5">
          <p className="text-[12.5px] text-fg-3">sha256</p>
          <p className="mt-1.5 break-all font-mono text-[13px] leading-relaxed text-fg" aria-live="polite">
            {hash ?? "calculando…"}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={download}
              disabled={!hash}
              className="btn btn-outline inline-flex h-10 items-center rounded-md border border-border-strong px-4 text-[13.5px] font-medium text-fg transition-colors duration-(--motion-dur-2) hover-fine:border-fg-3 disabled:cursor-wait disabled:opacity-60"
            >
              Baixar {DEMO_FINDING.id}.md
            </button>
            <p className="text-[13px] text-fg-3">O mesmo formato que a varredura entrega.</p>
          </div>
        </div>
      ),
    },
  ] as const;

  const last = steps.length - 1;
  const focusTab = (i: number) => {
    setIndex(i);
    tabRefs.current[i]?.focus();
  };
  const onKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const keys: Record<string, number> = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowRight: index === last ? 0 : index + 1,
      ArrowUp: index === 0 ? last : index - 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    focusTab(next);
  };

  const step = steps[index] ?? steps[0];

  return (
    <section id="exemplo" aria-labelledby="exemplo-title" className="section-pad relative border-t border-border">
      <div className="wrap">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2 id="exemplo-title" className="section-title">
              Um achado, do pedido à correção.
            </h2>
            <p className="section-lead">
              Nada de parágrafo genérico: o relatório traz o que foi enviado, o que voltou e o que
              fazer. Percorra os estágios de um achado de exemplo.
            </p>
          </div>
          <span className="tag-demo self-start sm:self-auto">Demonstração, dados fictícios</span>
        </div>

        <div className="mt-10 grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
          <div
            role="tablist"
            aria-label="Estágios do achado"
            aria-orientation="vertical"
            className="scroll-row -mx-4 flex gap-1 px-4 lg:mx-0 lg:flex-col lg:px-0"
          >
            {steps.map((s, i) => {
              const selected = i === index;
              return (
                <button
                  key={s.tab}
                  ref={(node: HTMLButtonElement | null) => {
                    tabRefs.current[i] = node;
                  }}
                  id={`${base}-tab-${i}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${base}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setIndex(i)}
                  onKeyDown={onKey}
                  className={[
                    "story-tab flex h-11 shrink-0 items-center gap-3 rounded-lg px-3.5 text-left text-[14px] font-medium transition-colors duration-(--motion-dur-2)",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                    selected ? "bg-surface-3 text-fg" : "text-fg-3 hover-fine:bg-surface hover-fine:text-fg",
                  ].join(" ")}
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-6 place-items-center rounded-full border font-mono text-[11px] ${selected ? "border-ember bg-ember text-on-ember" : "border-border-strong"}`}
                  >
                    {i + 1}
                  </span>
                  {s.tab}
                </button>
              );
            })}
          </div>

          <div
            id={`${base}-panel`}
            role="tabpanel"
            aria-labelledby={`${base}-tab-${index}`}
            className="min-w-0 rounded-xl border border-border bg-surface p-5 sm:p-7"
          >
            <div key={index} className="story-panel">
              <p className="font-mono text-[12px] text-fg-3">
                {DEMO_FINDING.id}, estágio {index + 1} de {steps.length}
              </p>
              <h3 className="mt-2 text-[22px] font-semibold leading-tight tracking-[-0.015em] text-fg">{step.title}</h3>
              {step.lead ? <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-fg-2">{step.lead}</p> : null}
              <div className="mt-6">{step.body}</div>
            </div>
            <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => setIndex(Math.max(0, index - 1))}
                disabled={index === 0}
                className="h-10 rounded-md px-3 text-[13.5px] font-medium text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg disabled:invisible"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setIndex(Math.min(last, index + 1))}
                disabled={index === last}
                className="h-10 rounded-md px-3 text-[13.5px] font-medium text-fg transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 disabled:invisible"
              >
                Próximo: {steps[Math.min(last, index + 1)]?.tab}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
