"use client";

import { useEffect, useState, type ReactNode } from "react";

export interface CodeBlockProps {
  title: string;
  language?: "http" | "json" | "text" | "diff";
  code: string;
  meta?: string;
  highlight?: string[];
  maxHeight?: number;
}

type CopyState = "idle" | "ok" | "fail";

interface Segment {
  text: string;
  cls: string;
}

const JSON_TOKEN =
  /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}\[\],:])|(\s+)|([\s\S])/g;

const HTTP_METHOD = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)(\s+)(\S+)(\s+)?(HTTP\/[\d.]+)?(.*)$/;
const HTTP_STATUS = /^(HTTP\/[\d.]+)(\s+)(\d{3})(.*)$/;
const HTTP_HEADER = /^([A-Za-z0-9-]+)(:)(\s*)(.*)$/;
const JSON_LIKE = /^\s*[{\["]/;

function tokenizeJson(line: string): Segment[] {
  const out: Segment[] = [];
  for (const match of line.matchAll(JSON_TOKEN)) {
    const [, str, colon, num, lit, punct, ws = "", other = ""] = match;
    if (str !== undefined) {
      if (colon !== undefined) {
        out.push({ text: str, cls: "text-alabaster-100" });
        out.push({ text: colon, cls: "text-alabaster-400" });
      } else {
        out.push({ text: str, cls: "text-state-verified/80" });
      }
    } else if (num !== undefined) {
      out.push({ text: num, cls: "text-sev-medium" });
    } else if (lit !== undefined) {
      out.push({ text: lit, cls: "text-sev-low" });
    } else if (punct !== undefined) {
      out.push({ text: punct, cls: "text-alabaster-400" });
    } else {
      out.push({ text: ws || other, cls: "text-alabaster-300" });
    }
  }
  return out;
}

function statusClass(code: string): string {
  const head = code.charAt(0);
  if (head === "2") return "text-state-verified";
  if (head === "3") return "text-sev-low";
  if (head === "4") return "text-sev-medium";
  if (head === "5") return "text-sev-critical";
  return "text-alabaster-300";
}

function tokenizeHttp(line: string, index: number): Segment[] {
  if (JSON_LIKE.test(line)) return tokenizeJson(line);

  if (index === 0) {
    const method = HTTP_METHOD.exec(line);
    if (method) {
      const [, verb = "", sp1 = "", path = "", sp2, protocol, rest = ""] = method;
      return [
        { text: verb, cls: "text-ember-hot" },
        { text: sp1, cls: "text-alabaster-300" },
        { text: path, cls: "text-alabaster-100" },
        { text: sp2 ?? "", cls: "text-alabaster-300" },
        { text: protocol ?? "", cls: "text-alabaster-400" },
        { text: rest, cls: "text-alabaster-400" },
      ];
    }
  }

  const status = HTTP_STATUS.exec(line);
  if (status) {
    const [, protocol = "", sp = "", code = "", rest = ""] = status;
    return [
      { text: protocol, cls: "text-alabaster-400" },
      { text: sp, cls: "text-alabaster-300" },
      { text: code, cls: statusClass(code) },
      { text: rest, cls: "text-alabaster-300" },
    ];
  }

  const header = HTTP_HEADER.exec(line);
  if (header) {
    const [, name = "", colon = "", sp = "", value = ""] = header;
    return [
      { text: name, cls: "text-alabaster-400" },
      { text: colon, cls: "text-alabaster-400" },
      { text: sp, cls: "text-alabaster-300" },
      { text: value, cls: "text-alabaster-100" },
    ];
  }

  return [{ text: line, cls: "text-alabaster-300" }];
}

function tokenize(language: string, line: string, index: number): Segment[] {
  if (language === "json") return tokenizeJson(line);
  if (language === "http") return tokenizeHttp(line, index);
  return [{ text: line, cls: "text-alabaster-300" }];
}

function renderSegments(segments: Segment[]): ReactNode[] {
  return segments.map((segment, i) => (
    <span key={i} className={segment.cls}>
      {segment.text}
    </span>
  ));
}

function rowClass(language: string, line: string, isProof: boolean): string {
  if (language === "diff") {
    if (line.startsWith("+")) return "bg-diff-add/10 text-diff-add";
    if (line.startsWith("-")) return "bg-diff-del/10 text-diff-del";
  }
  if (isProof) {
    return "bg-ember/[0.08] shadow-[inset_2px_0_0_var(--color-ember)] text-alabaster-100";
  }
  return "";
}

export function CodeBlock({
  title,
  language = "text",
  code,
  meta,
  highlight = [],
  maxHeight = 360,
}: CodeBlockProps) {
  const [copyState, setCopyState] = useState<CopyState>("idle");

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = setTimeout(() => setCopyState("idle"), 1600);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("ok");
    } catch {
      setCopyState("fail");
    }
  }

  const lines = code.replace(/\n$/, "").split("\n");
  const activeHighlights = highlight.filter((h) => h.length > 0);

  const copyLabel =
    copyState === "ok" ? "Copiado" : copyState === "fail" ? "Falhou" : "Copiar";

  return (
    <div className="overflow-hidden rounded-lg border border-border-hairline bg-surface-base">
      <div className="flex h-9 items-center justify-between gap-3 border-b border-border-hairline bg-surface-elevated px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-[1px] bg-ember" />
          <span className="truncate font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-300">
            {title}
          </span>
          <span className="shrink-0 rounded-sm border border-border-hairline px-1.5 py-px font-mono text-[10px] uppercase tracking-[0.08em] text-alabaster-400">
            {language}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {meta ? (
            <span className="font-mono text-[10.5px] tabular-nums text-alabaster-400">{meta}</span>
          ) : null}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-6 items-center gap-1 rounded-sm border border-border-hairline px-2 font-mono text-[10.5px] text-alabaster-300 hover-fine:border-border-strong hover-fine:text-alabaster-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember"
          >
            {copyState === "ok" ? (
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M2.5 6.5l2.25 2.25 4.75-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
            <span aria-live="polite">{copyLabel}</span>
          </button>
        </div>
      </div>

      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-[1] w-8 bg-[linear-gradient(to_left,var(--color-surface-base),transparent)]"
        />
        <pre
          tabIndex={0}
          aria-label={`${title}, ${language}`}
          className="m-0 overflow-auto py-2 pr-2 [scrollbar-color:var(--color-void-600)_transparent] [scrollbar-width:thin] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-sm [&::-webkit-scrollbar-thumb]:bg-void-600 [&::-webkit-scrollbar-track]:bg-transparent"
          style={{ maxHeight }}
        >
        <code className="block w-max min-w-full">
          {lines.map((line, i) => {
            const isProof = activeHighlights.some((h) => line.includes(h));
            return (
              <span
                key={i}
                className={[
                  "grid min-w-full grid-cols-[3rem_1fr]",
                  rowClass(language, line, isProof),
                ].join(" ")}
              >
                <span
                  aria-hidden="true"
                  className="select-none pr-3 text-right font-mono text-[11px] tabular-nums text-alabaster-400/60"
                >
                  {i + 1}
                </span>
                <span className="whitespace-pre font-mono text-[12px] leading-[1.75]">
                  {renderSegments(tokenize(language, line, i))}
                </span>
              </span>
            );
          })}
        </code>
        </pre>
      </div>
    </div>
  );
}
