"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { SeverityBadge } from "@/app/(app)/_components/status";
import { Kbd } from "@/components/ui/kbd";
import type { FindingSeverity } from "@/lib/queries/shared";
import { SEVERITY_BAR } from "./finding-meta";

export interface FindingTableRow {
  id: string;
  title: string;
  severity: FindingSeverity;
  /** Exibido só na página do achado (DESIGN.md §1.2.1); não entra na lista. */
  cwe: string[];
  assetValue: string;
  endpoint: string;
  method: string | null;
  path: string;
  confidence: string | null;
  detectedRelative: string;
  detectedTitle: string;
}

const HEAD_CELL =
  "whitespace-nowrap px-3 py-2 text-left font-mono text-[11px] font-normal uppercase tracking-[0.12em] text-alabaster-400";

// `has-[:focus-visible]` cobre a linha da tabela (o foco fica no link dentro dela);
// `focus-visible` cobre o próprio link no layout de lista.
const ROW_STATE = [
  "hover-fine:bg-void-850/60 active:bg-void-800",
  "data-[active=true]:bg-void-850/60 data-[active=true]:outline-2 data-[active=true]:-outline-offset-2 data-[active=true]:outline-ember",
  "has-[:focus-visible]:bg-void-850/60 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ember",
  "focus-visible:bg-void-850/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember",
].join(" ");

// Breakpoint `sm` (640px): abaixo disso a tabela vira lista de registros (DESIGN.md §2.8).
const TABLE_MEDIA = "(min-width: 640px)";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

/**
 * Lista de achados. ≥640px: tabela densa. <640px: lista de registros, 2 linhas
 * por achado (DESIGN.md §2.8). Linha inteira abre o achado; j/k (ou setas)
 * movem o foco visível entre linhas e Enter abre a linha ativa.
 */
export function FindingsTable({ rows }: { rows: FindingTableRow[] }) {
  const router = useRouter();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const cardRefs = useRef<Array<HTMLAnchorElement | null>>([]);

  // Se a lista mudou (filtro), a linha ativa pode ter deixado de existir.
  const current = activeIndex !== null && activeIndex < rows.length ? activeIndex : null;

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (rows.length === 0) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (isTypingTarget(event.target)) return;

      if (event.key === "Enter") {
        const target = event.target;
        const focusOutside =
          target instanceof Node &&
          target !== document.body &&
          !(containerRef.current?.contains(target) ?? false);
        if (current === null || focusOutside) return;
        const row = rows[current];
        if (!row) return;
        event.preventDefault();
        router.push(`/findings/${row.id}` as Route);
        return;
      }

      let next: number;
      if (event.key === "j" || event.key === "ArrowDown") {
        next = current === null ? 0 : Math.min(rows.length - 1, current + 1);
      } else if (event.key === "k" || event.key === "ArrowUp") {
        next = current === null ? 0 : Math.max(0, current - 1);
      } else {
        return;
      }
      event.preventDefault();
      setActiveIndex(next);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rows, current, router]);

  useEffect(() => {
    if (current === null) return;
    // Só um dos dois layouts está visível; rola o que está no DOM ativo.
    const isTable = window.matchMedia(TABLE_MEDIA).matches;
    const el = isTable ? rowRefs.current[current] : cardRefs.current[current];
    el?.scrollIntoView({ block: "nearest" });
  }, [current]);

  function openRow(event: MouseEvent<HTMLTableRowElement>, id: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest("a")) return;
    router.push(`/findings/${id}` as Route);
  }

  return (
    <div className="space-y-3">
      {/* ≥640px: tabela densa */}
      <div
        ref={containerRef}
        className="hidden max-h-[70vh] overflow-auto border border-border-hairline bg-surface-base sm:block"
      >
        <table className="w-full min-w-[920px] border-collapse text-[13px]">
          <caption className="sr-only">Lista de achados</caption>
          <thead className="sticky top-0 z-[1] bg-surface-elevated">
            <tr className="h-9 border-b border-border-hairline">
              <th scope="col" className={`${HEAD_CELL} w-[150px] pl-4`}>
                Severidade
              </th>
              <th scope="col" className={HEAD_CELL}>
                Título
              </th>
              <th scope="col" className={`${HEAD_CELL} w-[160px]`}>
                Alvo
              </th>
              <th scope="col" className={`${HEAD_CELL} w-[240px]`}>
                Endpoint
              </th>
              <th scope="col" className={`${HEAD_CELL} w-[130px]`}>
                Confiança
              </th>
              <th scope="col" className={`${HEAD_CELL} w-[120px] text-right`}>
                Detectado
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const href = `/findings/${row.id}`;
              const isActive = current === index;
              return (
                <tr
                  key={row.id}
                  ref={(el) => {
                    rowRefs.current[index] = el;
                  }}
                  data-active={isActive ? "true" : undefined}
                  aria-current={isActive ? "true" : undefined}
                  onClick={(event) => openRow(event, row.id)}
                  className={`group h-11 cursor-pointer border-b border-border-hairline last:border-b-0 ${ROW_STATE}`}
                >
                  <td className="relative py-0 pl-4 pr-3">
                    <span
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 w-[3px] ${SEVERITY_BAR[row.severity]}`}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 right-0 hidden w-[2px] bg-ember group-data-[active=true]:block group-has-[:focus-visible]:block"
                    />
                    <SeverityBadge severity={row.severity} />
                  </td>
                  <td className="max-w-[380px] px-3 py-0">
                    <Link
                      href={href as Route}
                      title={row.title}
                      className="block truncate rounded-sm text-[13px] font-medium text-alabaster-100 hover-fine:underline hover-fine:underline-offset-4 focus-visible:outline-none"
                    >
                      {row.title}
                    </Link>
                  </td>
                  <td className="max-w-[160px] px-3 py-0">
                    <span
                      className="block truncate font-mono text-[13px] text-alabaster-300"
                      title={row.assetValue}
                    >
                      {row.assetValue}
                    </span>
                  </td>
                  <td className="max-w-[240px] px-3 py-0">
                    <div className="flex min-w-0 items-center gap-2">
                      {row.method ? (
                        <span className="shrink-0 rounded-sm border border-border-hairline bg-surface-elevated px-1 py-px font-mono text-[11px] uppercase tracking-[0.06em] text-alabaster-300">
                          {row.method}
                        </span>
                      ) : null}
                      <span
                        className="truncate font-mono text-[13px] text-alabaster-300"
                        title={row.endpoint}
                      >
                        {row.path || "—"}
                      </span>
                    </div>
                  </td>
                  <td className="max-w-[130px] px-3 py-0 font-mono text-[13px] text-alabaster-300">
                    <span className="block truncate" title={row.confidence ?? undefined}>
                      {row.confidence ?? "—"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-0 text-right">
                    <time
                      className="font-mono text-[13px] tabular-nums text-alabaster-300"
                      title={row.detectedTitle}
                    >
                      {row.detectedRelative}
                    </time>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* <640px: lista de registros, 2 linhas por achado (DESIGN.md §2.8) */}
      <ul className="divide-y divide-border-hairline border border-border-hairline bg-surface-base sm:hidden">
        {rows.map((row, index) => {
          const href = `/findings/${row.id}`;
          const isActive = current === index;
          return (
            <li key={row.id} className="relative">
              <Link
                href={href as Route}
                ref={(el) => {
                  cardRefs.current[index] = el;
                }}
                data-active={isActive ? "true" : undefined}
                aria-current={isActive ? "true" : undefined}
                className={`group block px-4 py-3 ${ROW_STATE}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 w-[3px] ${SEVERITY_BAR[row.severity]}`}
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 right-0 hidden w-[2px] bg-ember group-data-[active=true]:block group-focus-visible:block"
                />
                <span className="flex min-w-0 items-center gap-2">
                  <SeverityBadge severity={row.severity} />
                  <span className="min-w-0 truncate text-[13px] font-medium text-alabaster-100">
                    {row.title}
                  </span>
                </span>
                <span className="mt-1 flex min-w-0 items-center justify-between gap-3 font-mono text-[13px] text-alabaster-300">
                  <span className="min-w-0 truncate">
                    {row.assetValue}
                    {row.path ? ` ${row.path}` : ""}
                  </span>
                  <time className="shrink-0 tabular-nums" title={row.detectedTitle}>
                    {row.detectedRelative}
                  </time>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-alabaster-400">
        <span className="inline-flex items-center gap-1.5">
          <Kbd>j</Kbd>
          <Kbd>k</Kbd>
          <span>mover</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↵</Kbd>
          <span>abrir</span>
        </span>
      </p>
    </div>
  );
}
