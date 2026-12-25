"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Frame } from "@/components/hud/frame";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUtc } from "@/lib/queries/format";
import {
  filterAdminOrgs,
  formatInt,
  type AdminOrgItem,
} from "../_lib/format";

export interface OrgsTableProps {
  orgs: AdminOrgItem[];
  totalCount: number | null;
  loading: boolean;
  refreshing?: boolean | undefined;
  loadingMore?: boolean | undefined;
  hasMore: boolean;
  error: { status: number | null; message: string } | null;
  selectedOrgId: string;
  onSelectOrg: (org: AdminOrgItem) => void;
  onLoadMore: () => void | Promise<void>;
  onRetry: () => void | Promise<void>;
}

const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;

const STATE_DOT: Record<string, string> = {
  done: "bg-state-verified",
  running: "bg-ember-hot",
  pending: "bg-sev-medium",
  error: "bg-sev-critical",
  failed: "bg-sev-critical",
};

function shortId(id: string): string {
  return id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

export function OrgsTable({
  orgs,
  totalCount,
  loading,
  refreshing = false,
  loadingMore = false,
  hasMore,
  error,
  selectedOrgId,
  onSelectOrg,
  onLoadMore,
  onRetry,
}: OrgsTableProps) {
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredOrgs = useMemo(() => filterAdminOrgs(orgs, query), [orgs, query]);
  const hasFilter = query.trim().length > 0;
  const normalizedSelectedId = selectedOrgId.trim().toLowerCase();

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1500);
    } catch {
      // Clipboard may be unavailable outside secure contexts.
    }
  }

  let frameMeta: ReactNode;
  if (loading && orgs.length === 0) {
    frameMeta = "CARREGANDO...";
  } else if (hasFilter) {
    frameMeta = `${formatInt(filteredOrgs.length)} DE ${formatInt(orgs.length)} FILTRADAS`;
  } else if (totalCount !== null && totalCount > orgs.length) {
    frameMeta = `${formatInt(orgs.length)} DE ${formatInt(totalCount)} CARREGADAS`;
  } else {
    frameMeta = `${formatInt(orgs.length)} ${orgs.length === 1 ? "ORG" : "ORGS"}`;
  }

  let body: ReactNode;
  if (loading && orgs.length === 0) {
    body = (
      <div role="status" aria-live="polite" aria-busy="true" className="overflow-x-auto">
        <span className="sr-only">Carregando lista de organizações.</span>
        <div aria-hidden="true" style={{ minWidth: 680 }}>
          <div className="flex gap-4 border-b border-void-700 bg-void-850 px-4 py-2.5">
            <Skeleton className="h-2.5 flex-[2]" />
            <Skeleton className="h-2.5 flex-1" />
            <Skeleton className="h-2.5 w-20" />
            <Skeleton className="h-2.5 flex-1" />
            <Skeleton className="h-2.5 w-24" />
          </div>
          {SKELETON_ROWS.map((row) => (
            <div
              key={row}
              className="flex h-14 items-center gap-4 border-b border-void-700 px-4 last:border-b-0"
            >
              <div className="flex-[2] space-y-1.5">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-2.5 w-52" />
              </div>
              <Skeleton className="h-3 flex-1" />
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-3 flex-1" />
              <Skeleton className="h-7 w-24" />
            </div>
          ))}
        </div>
      </div>
    );
  } else if (error !== null && orgs.length === 0) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="hud-micro text-ember-text">FALHA AO CARREGAR ORGANIZAÇÕES</p>
          <p className="font-text text-body text-alabaster-300">{error.message}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void onRetry()}>
          Tentar novamente
        </Button>
      </div>
    );
  } else if (orgs.length === 0) {
    body = (
      <div className="p-6 text-center">
        <p className="font-mono text-micro uppercase text-alabaster-400">
          Nenhuma organização cadastrada.
        </p>
      </div>
    );
  } else {
    body = (
      <>
        <div className="flex flex-col gap-3 border-b border-void-700 bg-void-950/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative flex min-w-0 flex-1 items-center sm:max-w-md">
            <span className="sr-only">Filtrar organizações</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filtrar por nome, slug ou UUID..."
              autoComplete="off"
              spellCheck={false}
              className="h-9 w-full min-w-0 rounded-none border border-line-ui bg-void-900 px-3 font-mono text-micro text-text-primary placeholder:text-text-meta transition-colors duration-(--motion-dur-1) ease-out hover-fine:border-text-meta focus-visible:border-ember-hot focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
            />
          </label>
          <div className="flex items-center gap-3 font-mono text-micro text-alabaster-400">
            {hasFilter ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="cursor-pointer uppercase text-alabaster-300 underline decoration-void-600 underline-offset-4 transition-colors duration-(--motion-dur-1) hover-fine:text-alabaster-100 hover-fine:decoration-ember focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
              >
                Limpar filtro
              </button>
            ) : null}
            <span className="tabular-nums">
              {refreshing ? "atualizando..." : "clique para ajustar créditos"}
            </span>
          </div>
        </div>

        {error !== null ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-void-700 bg-void-950 px-4 py-2.5"
          >
            <p className="font-mono text-micro text-ember-text">{error.message}</p>
            <Button variant="outline" size="sm" onClick={() => void onRetry()}>
              Tentar novamente
            </Button>
          </div>
        ) : null}

        {filteredOrgs.length === 0 ? (
          <div className="p-6 text-center">
            <p className="font-mono text-micro uppercase text-alabaster-400">
              Nenhuma organização encontrada para &ldquo;{query.trim()}&rdquo;.
            </p>
            {hasMore ? (
              <p className="mt-2 font-text text-micro text-text-meta">
                Carregue mais páginas abaixo para buscar nas organizações mais antigas.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full border-collapse text-left text-body tabular-nums text-alabaster-100"
              style={{ minWidth: 680 }}
            >
              <thead className="bg-void-850">
                <tr className="h-9 border-b border-void-700">
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 font-mono text-micro font-medium uppercase text-alabaster-400"
                  >
                    Organização
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 text-right font-mono text-micro font-medium uppercase text-alabaster-400"
                  >
                    Saldo
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 text-right font-mono text-micro font-medium uppercase text-alabaster-400"
                  >
                    Runs 30d
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 font-mono text-micro font-medium uppercase text-alabaster-400"
                  >
                    Último run
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 text-right font-mono text-micro font-medium uppercase text-alabaster-400"
                  >
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-void-700">
                {filteredOrgs.map((org) => {
                  const selected = org.id.toLowerCase() === normalizedSelectedId;
                  const stateDot = org.lastRun
                    ? (STATE_DOT[org.lastRun.state] ?? "bg-alabaster-400")
                    : null;

                  return (
                    <tr
                      key={org.id}
                      className={[
                        "transition-colors duration-(--motion-dur-1) ease-out",
                        selected
                          ? "bg-ember-wash shadow-[inset_2px_0_0_var(--color-ember)]"
                          : "hover-fine:bg-void-850",
                      ].join(" ")}
                    >
                      <td className="max-w-[320px] px-4 py-3 align-middle">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate font-text text-body font-medium text-alabaster-100">
                            {org.name}
                          </span>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-micro text-alabaster-400">
                            <span className="truncate">{org.slug}</span>
                            <span aria-hidden="true" className="text-void-600">
                              ·
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyId(org.id)}
                              title={`Copiar UUID: ${org.id}`}
                              className="cursor-pointer transition-colors duration-(--motion-dur-1) hover-fine:text-alabaster-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
                            >
                              {copiedId === org.id ? "copiado" : shortId(org.id)}
                            </button>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-right align-middle font-mono">
                        <span
                          className={
                            org.balance > 0
                              ? "font-semibold text-alabaster-100"
                              : "text-alabaster-400"
                          }
                        >
                          {formatInt(org.balance)}
                        </span>
                        <span className="ml-1.5 text-micro text-text-meta">
                          créditos
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-right align-middle font-mono text-alabaster-300">
                        {formatInt(org.runs30d)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 align-middle font-mono text-micro">
                        {org.lastRun ? (
                          <span className="inline-flex items-center gap-2 text-alabaster-300">
                            <span
                              aria-hidden="true"
                              className={`size-1.5 shrink-0 ${stateDot}`}
                            />
                            <span className="uppercase">{org.lastRun.state}</span>
                            <span className="text-text-meta">
                              <time dateTime={org.lastRun.at}>
                                {formatUtc(org.lastRun.at)}
                              </time>
                            </span>
                          </span>
                        ) : (
                          <span className="text-text-meta">sem runs</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-right align-middle">
                        <Button
                          variant={selected ? "primary" : "outline"}
                          size="sm"
                          onClick={() => onSelectOrg(org)}
                          aria-pressed={selected}
                        >
                          {selected ? "Selecionada" : "Ajustar crédito"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {hasMore ? (
          <div className="flex items-center justify-between gap-3 border-t border-void-700 bg-void-950/60 px-4 py-3">
            <span className="font-mono text-micro tabular-nums text-alabaster-400">
              {formatInt(orgs.length)} organizações carregadas
              {totalCount !== null ? ` de ${formatInt(totalCount)}` : ""}
            </span>
            <Button
              variant="outline"
              size="sm"
              loading={loadingMore}
              onClick={() => void onLoadMore()}
            >
              Carregar mais
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <section aria-labelledby="admin-orgs-heading">
      <Frame
        variant="flush"
        header={<span id="admin-orgs-heading">/04  ORGANIZAÇÕES</span>}
        meta={frameMeta}
      >
        {body}
      </Frame>
    </section>
  );
}
