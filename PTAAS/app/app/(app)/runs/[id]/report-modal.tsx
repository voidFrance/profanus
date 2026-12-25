"use client";

import { useEffect, useState, type ReactNode } from "react";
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
          className="border border-void-700 bg-void-950 px-1 py-0.5 font-mono text-[0.85em] text-alabaster-100"
        >
          {tok.slice(1, -1)}
        </code>,
      );
    } else {
      parts.push(
        <strong key={`b-${idx++}`} className="font-semibold text-alabaster-100">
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
          <details key={`fm-${i}`} className="mb-4 border border-void-700 bg-void-950">
            <summary className="cursor-pointer px-3 py-2 font-mono text-micro uppercase text-alabaster-400 hover-fine:text-alabaster-100">
              Metadados técnicos do run
            </summary>
            <pre className="overflow-x-auto border-t border-void-700 p-3 font-mono text-micro text-alabaster-300">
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
        <div key={`code-${i}`} className="my-3 overflow-hidden border border-void-700 bg-void-950">
          {lang ? (
            <div className="border-b border-void-700 px-3 py-1 font-mono text-micro uppercase text-alabaster-400">
              {lang}
            </div>
          ) : null}
          <pre className="overflow-x-auto p-3 font-mono text-micro leading-relaxed text-alabaster-200">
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
        <div key={`tbl-${i}`} className="my-3 overflow-x-auto border border-void-700">
          <table className="w-full border-collapse text-left text-micro">
            <thead className="bg-void-950">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="border-b border-void-700 px-3 py-2 font-mono font-medium uppercase text-alabaster-300"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-b border-void-800 last:border-b-0">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 align-top font-mono text-alabaster-200 tabular-nums">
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
          <h3 key={`h-${i}`} className="mb-3 mt-2 font-display text-h3 uppercase text-alabaster-100">
            {content}
          </h3>,
        );
      } else if (level === 2) {
        blocks.push(
          <h4 key={`h-${i}`} className="mb-2 mt-5 border-b border-void-700 pb-1 text-body font-semibold text-alabaster-100">
            {content}
          </h4>,
        );
      } else {
        blocks.push(
          <h5 key={`h-${i}`} className="mb-1.5 mt-4 font-mono text-micro font-semibold uppercase text-alabaster-200">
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
      blocks.push(<hr key={`hr-${i}`} className="my-4 border-void-700" />);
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
        <ul key={`ul-${i}`} className="my-2 list-disc space-y-1 pl-5 text-body text-alabaster-200">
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
      <p key={`p-${i}`} className="my-2 text-body leading-relaxed text-alabaster-300">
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
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"rendered" | "raw">("rendered");
  const [loading, setLoading] = useState(false);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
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

  return (
    <>
      <Button variant="primary" size="md" onClick={() => void loadReport()}>
        <Icon name="terminal" className="size-4" />
        Ver relatório técnico
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-void-600 bg-void-900">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-void-700 bg-void-950 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h2 id="report-modal-title" className="truncate font-display text-body font-semibold uppercase text-alabaster-100">
                  Relatório técnico — {assetLabel}
                </h2>
                <p className="font-mono text-micro text-alabaster-400">
                  Markdown completo · run {runId.slice(0, 8)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div role="tablist" aria-label="Formato de exibição" className="flex border border-void-700">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "rendered"}
                    onClick={() => setTab("rendered")}
                    className={`px-2.5 py-1 font-mono text-micro uppercase ${
                      tab === "rendered" ? "bg-ember text-alabaster-100" : "text-alabaster-400 hover-fine:text-alabaster-100"
                    }`}
                  >
                    Visualizar
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "raw"}
                    onClick={() => setTab("raw")}
                    className={`border-l border-void-700 px-2.5 py-1 font-mono text-micro uppercase ${
                      tab === "raw" ? "bg-ember text-alabaster-100" : "text-alabaster-400 hover-fine:text-alabaster-100"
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
                <Button variant="outline" size="sm" onClick={() => setOpen(false)} aria-label="Fechar relatório">
                  Fechar
                </Button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              {loading ? (
                <p className="py-12 text-center font-mono text-micro text-alabaster-400">
                  Carregando relatório técnico…
                </p>
              ) : error ? (
                <p role="alert" className="py-12 text-center text-body text-crit">
                  {error}
                </p>
              ) : markdown ? (
                tab === "raw" ? (
                  <pre className="overflow-x-auto whitespace-pre-wrap break-words border border-void-700 bg-void-950 p-4 font-mono text-micro leading-relaxed text-alabaster-200">
                    {markdown}
                  </pre>
                ) : (
                  <MarkdownView source={markdown} />
                )
              ) : null}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-void-700 bg-void-950 px-4 py-2.5 font-mono text-micro text-alabaster-400 sm:px-5">
              <span>Saída selada diretamente da execução do motor</span>
              <div className="flex items-center gap-3">
                <a href={`/api/runs/${runId}/report?format=json`} download className="underline hover-fine:text-alabaster-100">
                  JSON
                </a>
                <a href={`/api/runs/${runId}/report?format=sarif`} download className="underline hover-fine:text-alabaster-100">
                  SARIF
                </a>
              </div>
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}
