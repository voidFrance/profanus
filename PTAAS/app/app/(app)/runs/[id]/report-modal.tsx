"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button, buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("`")) {
      parts.push(
        <code
          key={`c-${idx++}`}
          className="border border-[#2e2e36] bg-[#16161b] px-1.5 py-0.5 font-mono text-[0.85em] text-[#f4f4f5]"
        >
          {tok.slice(1, -1)}
        </code>,
      );
    } else {
      parts.push(
        <strong key={`b-${idx++}`} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>,
      );
    }
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function isTableSep(line: string): boolean {
  return /^\|?[\s:|-]+\|[\s:|-]+\|?$/.test(line.trim());
}

function splitCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

/** Renderizador Markdown seguro (React JSX puro, sem dangerouslySetInnerHTML). */
function MarkdownView({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";

    // Frontmatter YAML (--- ... ---)
    if (i === 0 && line.trim() === "---") {
      const end = lines.indexOf("---", 1);
      if (end > 0) {
        const yaml = lines.slice(1, end).join("\n");
        blocks.push(
          <details key={`fm-${i}`} className="mb-5 border border-[#27272d] bg-[#121216]">
            <summary className="cursor-pointer px-3.5 py-2.5 font-mono text-xs uppercase tracking-wider text-[#a1a1aa] hover:text-white">
              Metadados técnicos do run
            </summary>
            <pre className="overflow-x-auto border-t border-[#27272d] p-3.5 font-mono text-xs leading-relaxed text-[#d4d4d8]">
              {yaml}
            </pre>
          </details>,
        );
        i = end + 1;
        continue;
      }
    }

    // Bloco de código ```
    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      i += 1;
      blocks.push(
        <div key={`code-${i}`} className="my-4 overflow-hidden border border-[#27272d] bg-[#121216]">
          {lang ? (
            <div className="border-b border-[#27272d] bg-[#18181d] px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#a1a1aa]">
              {lang}
            </div>
          ) : null}
          <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-[#e4e4e7]">
            {codeLines.join("\n")}
          </pre>
        </div>,
      );
      continue;
    }

    // Tabela Markdown
    if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? "")) {
      const headers = splitCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim() !== "") {
        rows.push(splitCells(lines[i] ?? ""));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-4 overflow-x-auto border border-[#27272d] bg-[#101014]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[#18181d]">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="whitespace-nowrap border-b border-[#27272d] px-3.5 py-2.5 font-mono font-semibold uppercase tracking-wider text-[#e4e4e7]"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-b border-[#1f1f26] last:border-b-0">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3.5 py-2 align-top font-mono text-[#d4d4d8] tabular-nums">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Títulos
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      const content = renderInline(heading[2] ?? "");
      if (level === 1) {
        blocks.push(
          <h3 key={`h-${i}`} className="mb-4 mt-2 font-display text-xl font-bold uppercase tracking-tight text-white">
            {content}
          </h3>,
        );
      } else if (level === 2) {
        blocks.push(
          <h4 key={`h-${i}`} className="mb-2.5 mt-6 border-b border-[#27272d] pb-1.5 text-sm font-semibold uppercase tracking-wider text-white">
            {content}
          </h4>,
        );
      } else {
        blocks.push(
          <h5 key={`h-${i}`} className="mb-1.5 mt-4 font-mono text-xs font-semibold uppercase text-[#e4e4e7]">
            {content}
          </h5>,
        );
      }
      i += 1;
      continue;
    }

    // Linha em branco
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // Separador ---
    if (line.trim() === "---") {
      blocks.push(<hr key={`hr-${i}`} className="my-5 border-[#27272d]" />);
      i += 1;
      continue;
    }

    // Lista
    if (/^[-*]\s+/.test(line.trim())) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2.5 list-disc space-y-1.5 pl-5 text-sm text-[#e4e4e7]">
          {items.map((it, ii) => (
            <li key={ii}>{renderInline(it)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Parágrafo
    const para: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      (lines[i] ?? "").trim() !== "" &&
      !(lines[i] ?? "").trim().startsWith("#") &&
      !(lines[i] ?? "").trim().startsWith("```") &&
      !(lines[i] ?? "").trim().startsWith("- ") &&
      !((lines[i] ?? "").includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? ""))
    ) {
      para.push(lines[i] ?? "");
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-2.5 max-w-[75ch] text-sm leading-relaxed text-[#d4d4d8]">
        {renderInline(para.join(" "))}
      </p>,
    );
  }

  return <div className="space-y-1">{blocks}</div>;
}

export function ReportModalButton({
  runId,
  assetLabel,
}: {
  runId: string;
  assetLabel: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"rendered" | "raw">("rendered");
  const [loading, setLoading] = useState(false);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const loadReport = async () => {
    setOpen(true);
    if (markdown !== null) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/runs/${runId}/report?format=md`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(body?.message ?? "Relatório ainda não disponível para esta varredura.");
        return;
      }
      setMarkdown(await res.text());
    } catch {
      setError("Sem conexão ao carregar o relatório técnico.");
    } finally {
      setLoading(false);
    }
  };

  const copyMarkdown = async () => {
    if (!markdown) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const modalNode =
    mounted && open
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-modal-title"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              backgroundColor: "rgba(0, 0, 0, 0.88)",
            }}
            className="flex items-center justify-center p-3 backdrop-blur-md sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              style={{ backgroundColor: "#0c0c0e" }}
              className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-[#2f2f37] shadow-[0_24px_80px_rgba(0,0,0,0.9)]"
            >
              <header
                style={{ backgroundColor: "#111115" }}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272d] px-4 py-3.5 sm:px-6"
              >
                <div className="min-w-0">
                  <h2
                    id="report-modal-title"
                    className="truncate font-display text-base font-semibold uppercase tracking-wide text-white"
                  >
                    Relatório técnico — {assetLabel}
                  </h2>
                  <p className="font-mono text-xs text-[#a1a1aa]">
                    Markdown completo · run {runId.slice(0, 8)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div role="tablist" aria-label="Formato de exibição" className="flex border border-[#2f2f37]">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === "rendered"}
                      onClick={() => setTab("rendered")}
                      className={`px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-wider transition-colors ${
                        tab === "rendered"
                          ? "bg-[#ff2e43] text-white"
                          : "bg-[#16161b] text-[#a1a1aa] hover:text-white"
                      }`}
                    >
                      Visualizar
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === "raw"}
                      onClick={() => setTab("raw")}
                      className={`border-l border-[#2f2f37] px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-wider transition-colors ${
                        tab === "raw"
                          ? "bg-[#ff2e43] text-white"
                          : "bg-[#16161b] text-[#a1a1aa] hover:text-white"
                      }`}
                    >
                      Markdown
                    </button>
                  </div>
                  {markdown ? (
                    <>
                      <Button variant="outline" size="sm" onClick={() => void copyMarkdown()}>
                        {copied ? "Copiado ✓" : "Copiar MD"}
                      </Button>
                      <a
                        href={`/api/runs/${runId}/report?format=md`}
                        download
                        className={buttonClasses({ variant: "outline", size: "sm" })}
                      >
                        Baixar .md
                      </a>
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Fechar relatório"
                    className="flex h-8 items-center gap-1.5 border border-[#3f3f46] bg-[#16161b] px-2.5 font-mono text-[11px] uppercase text-[#e4e4e7] transition-colors hover:border-white hover:text-white"
                  >
                    <Icon name="x" className="size-3.5" />
                    Fechar
                  </button>
                </div>
              </header>

              <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
                {loading ? (
                  <p className="py-16 text-center font-mono text-xs text-[#a1a1aa]">
                    Carregando relatório técnico…
                  </p>
                ) : error ? (
                  <p role="alert" className="py-16 text-center text-sm text-[#ff5c6c]">
                    {error}
                  </p>
                ) : markdown ? (
                  tab === "raw" ? (
                    <pre className="overflow-x-auto whitespace-pre-wrap break-words border border-[#27272d] bg-[#121216] p-4 font-mono text-xs leading-relaxed text-[#e4e4e7]">
                      {markdown}
                    </pre>
                  ) : (
                    <MarkdownView source={markdown} />
                  )
                ) : null}
              </div>

              <footer
                style={{ backgroundColor: "#111115" }}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-[#27272d] px-4 py-2.5 font-mono text-xs text-[#a1a1aa] sm:px-6"
              >
                <span>Saída selada diretamente da execução do motor</span>
                <div className="flex items-center gap-4">
                  <a href={`/api/runs/${runId}/report?format=json`} download className="underline hover:text-white">
                    JSON
                  </a>
                  <a href={`/api/runs/${runId}/report?format=sarif`} download className="underline hover:text-white">
                    SARIF
                  </a>
                </div>
              </footer>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <Button variant="primary" size="md" onClick={() => void loadReport()}>
        <Icon name="terminal" className="size-4" />
        Ver relatório técnico
      </Button>
      {modalNode}
    </>
  );
}
