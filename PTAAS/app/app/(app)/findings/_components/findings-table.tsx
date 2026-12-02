"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { SeverityBadge } from "@/app/(app)/_components/status";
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
  "whitespace-nowrap px-3 py-2 text-left font-mono text-micro font-normal uppercase text-alabaster-400";

// `has-[:focus-visible]` cobre a linha da tabela (o foco fica no link dentro dela);
// `focus-visible` cobre o próprio link no layout de lista.
const ROW_STATE = [
  "hover-fine:bg-void-850/60 active:bg-void-800",
  "has-[:focus-visible]:bg-void-850/60 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ember",
  "focus-visible:bg-void-850/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot",
].join(" ");

/**
 * Lista de achados. ≥640px: tabela densa. <640px: lista de registros, 2 linhas
 * por achado (DESIGN.md §2.8). Linha inteira abre o achado.
 */
export function FindingsTable({ rows }: { rows: FindingTableRow[] }) {
  const router = useRouter();
  function openRow(event: MouseEvent<HTMLTableRowElement>, id: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest("a")) return;
    router.push(`/findings/${id}` as Route);
  }

  return (
    <div className="space-y-3">
      {/* ≥640px: tabela densa */}
      <div
        className="hidden max-h-[70vh] overflow-auto border border-void-700 bg-surface-base sm:block"
      >
        <table className="w-full min-w-[920px] border-collapse text-body">
          <caption className="sr-only">Lista de achados</caption>
          <thead className="sticky top-0 z-[1] bg-void-900">
            <tr className="h-9 border-b border-void-700">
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
              {rows.map((row) => {
              const href = `/findings/${row.id}`;
              return (
                <tr
                  key={row.id}
                  onClick={(event) => openRow(event, row.id)}
                  className={`group h-11 cursor-pointer border-b border-void-700 last:border-b-0 ${ROW_STATE}`}
                >
                  <td className="relative py-0 pl-4 pr-3">
                    <span
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 w-[3px] ${SEVERITY_BAR[row.severity]}`}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 right-0 hidden w-[2px] bg-ember group-has-[:focus-visible]:block"
                    />
                    <SeverityBadge severity={row.severity} />
                  </td>
                  <td className="max-w-[380px] px-3 py-0">
                    <Link
                      href={href as Route}
                      title={row.title}
                      className="block truncate text-body font-medium text-alabaster-100 hover-fine:underline hover-fine:underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
                    >
                      {row.title}
                    </Link>
                  </td>
                  <td className="max-w-[160px] px-3 py-0">
                    <span
                      className="block truncate font-mono text-body text-alabaster-300"
                      title={row.assetValue}
                    >
                      {row.assetValue}
                    </span>
                  </td>
                  <td className="max-w-[240px] px-3 py-0">
                    <div className="flex min-w-0 items-center gap-2">
                      {row.method ? (
                        <span className="shrink-0 border border-void-700 bg-void-900 px-1 py-px font-mono text-micro uppercase text-alabaster-300">
                          {row.method}
                        </span>
                      ) : null}
                      <span
                        className="truncate font-mono text-body text-alabaster-300"
                        title={row.endpoint}
                      >
                        {row.path || "—"}
                      </span>
                    </div>
                  </td>
                  <td className="max-w-[130px] px-3 py-0 font-mono text-body text-alabaster-300">
                    <span className="block truncate" title={row.confidence ?? undefined}>
                      {row.confidence ?? "—"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-0 text-right">
                    <time
                      className="font-mono text-body tabular-nums text-alabaster-300"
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
      <ul className="divide-y divide-void-700 border border-void-700 bg-surface-base sm:hidden">
        {rows.map((row) => {
          const href = `/findings/${row.id}`;
          return (
            <li key={row.id} className="relative">
              <Link
                href={href as Route}
                className={`group block px-4 py-3 ${ROW_STATE}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 w-[3px] ${SEVERITY_BAR[row.severity]}`}
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 right-0 hidden w-[2px] bg-ember group-focus-visible:block"
                />
                <span className="flex min-w-0 items-center gap-2">
                  <SeverityBadge severity={row.severity} />
                  <span className="min-w-0 truncate text-body font-medium text-alabaster-100">
                    {row.title}
                  </span>
                </span>
                <span className="mt-1 flex min-w-0 items-center justify-between gap-3 font-mono text-body text-alabaster-300">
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

    </div>
  );
}
