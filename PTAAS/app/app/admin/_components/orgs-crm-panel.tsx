"use client";

import { useMemo, useState } from "react";
import { Frame } from "@/components/hud/frame";
import { Badge, type BadgeSeverity } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  buildOrgsCsv,
  deriveOrgHealth,
  filterAndSortOrgs,
  formatInt,
  formatRelativeAge,
  formatShortDate,
  matchesOrgSegment,
  type AdminOrgListItem,
  type OrgCrmSegment,
  type OrgCrmSort,
  type OrgHealthStatus,
} from "../_lib/format";

export interface OrgsCrmPanelProps {
  orgs: AdminOrgListItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  activeQueueOrgIds: ReadonlySet<string>;
  onLoadMore: () => void;
  onRetry: () => void;
  onOpenOrg: (org: AdminOrgListItem) => void;
  onAdjustCredits: (org: AdminOrgListItem) => void;
}

const SEGMENTS: readonly { key: OrgCrmSegment; label: string }[] = [
  { key: "all", label: "TODAS" },
  { key: "running", label: "EM FILA" },
  { key: "active", label: "ATIVAS 30D" },
  { key: "zero_balance", label: "SEM SALDO" },
  { key: "new", label: "NOVAS 7D" },
  { key: "dormant", label: "DORMENTES" },
];

const SORT_OPTIONS: readonly { value: OrgCrmSort; label: string }[] = [
  { value: "newest", label: "Mais recentes" },
  { value: "balance_desc", label: "Maior saldo" },
  { value: "balance_asc", label: "Menor saldo" },
  { value: "runs_desc", label: "Mais runs (30d)" },
  { value: "name_asc", label: "Nome (A–Z)" },
  { value: "oldest", label: "Mais antigas" },
];

const HEALTH_META: Record<
  OrgHealthStatus,
  { label: string; severity: BadgeSeverity }
> = {
  running: { label: "EM FILA", severity: "warn" },
  active: { label: "ATIVA", severity: "ok" },
  zero_balance: { label: "SEM SALDO", severity: "crit" },
  new: { label: "NOVA", severity: "info" },
  dormant: { label: "DORMENTE", severity: "low" },
};

function shortUuid(id: string): string {
  return id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

export function OrgsCrmPanel({
  orgs,
  loading,
  loadingMore,
  hasMore,
  error,
  activeQueueOrgIds,
  onLoadMore,
  onRetry,
  onOpenOrg,
  onAdjustCredits,
}: OrgsCrmPanelProps) {
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<OrgCrmSegment>("all");
  const [sort, setSort] = useState<OrgCrmSort>("newest");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const segmentCounts = useMemo(() => {
    const counts: Record<OrgCrmSegment, number> = {
      all: orgs.length,
      running: 0,
      active: 0,
      zero_balance: 0,
      new: 0,
      dormant: 0,
    };
    const nowMs = Date.now();
    for (const org of orgs) {
      if (matchesOrgSegment(org, "running", activeQueueOrgIds, nowMs)) counts.running += 1;
      if (matchesOrgSegment(org, "active", activeQueueOrgIds, nowMs)) counts.active += 1;
      if (matchesOrgSegment(org, "zero_balance", activeQueueOrgIds, nowMs)) counts.zero_balance += 1;
      if (matchesOrgSegment(org, "new", activeQueueOrgIds, nowMs)) counts.new += 1;
      if (matchesOrgSegment(org, "dormant", activeQueueOrgIds, nowMs)) counts.dormant += 1;
    }
    return counts;
  }, [orgs, activeQueueOrgIds]);

  const filtered = useMemo(
    () => filterAndSortOrgs(orgs, { query, segment, sort, activeQueueOrgIds }),
    [orgs, query, segment, sort, activeQueueOrgIds],
  );

  const totalBalance = useMemo(
    () => filtered.reduce((acc, org) => acc + org.balance, 0),
    [filtered],
  );

  async function handleCopyUuid(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // clipboard indisponível
    }
  }

  function handleExportCsv() {
    const csv = buildOrgsCsv(filtered, activeQueueOrgIds);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `profanus-clientes-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="admin-crm-heading">
      <Frame
        variant="flush"
        header={<span id="admin-crm-heading">/02  CARTEIRA DE CLIENTES</span>}
        meta={
          loading && orgs.length === 0
            ? "CARREGANDO..."
            : `${formatInt(filtered.length)} DE ${formatInt(orgs.length)} · ${formatInt(totalBalance)} CRÉD.`
        }
      >
        {/* Barra de busca, ordenação e exportação */}
        <div className="space-y-3 border-b border-void-700 bg-void-950/60 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <label htmlFor="admin-crm-search" className="sr-only">
                Buscar organização por nome, slug ou UUID
              </label>
              <input
                id="admin-crm-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por nome, slug ou UUID..."
                className="h-10 w-full rounded-none border border-line-ui bg-void-900 px-3 font-mono text-body text-alabaster-100 placeholder:text-text-meta transition-colors duration-(--motion-dur-1) ease-out hover-fine:border-text-meta focus-visible:border-ember-hot focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
              />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <label htmlFor="admin-crm-sort" className="sr-only">
                Ordenar organizações
              </label>
              <select
                id="admin-crm-sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as OrgCrmSort)}
                className="h-10 rounded-none border border-line-ui bg-void-900 px-3 font-mono text-micro font-medium uppercase text-alabaster-100 focus-visible:border-ember-hot focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    ORDEM: {opt.label}
                  </option>
                ))}
              </select>

              <Button
                variant="outline"
                size="md"
                disabled={filtered.length === 0}
                onClick={handleExportCsv}
              >
                Exportar CSV
              </Button>
            </div>
          </div>

          {/* Filtros de segmento CRM */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Segmentos de clientes">
            {SEGMENTS.map((seg) => {
              const active = segment === seg.key;
              const count = segmentCounts[seg.key];
              return (
                <button
                  key={seg.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSegment(seg.key)}
                  className={[
                    "inline-flex h-8 cursor-pointer items-center gap-2 border px-2.5 font-mono text-micro font-medium uppercase tabular-nums transition-colors duration-(--motion-dur-1) ease-out",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot",
                    active
                      ? "border-ember bg-ember-wash text-alabaster-100"
                      : "border-void-700 bg-void-900 text-alabaster-400 hover-fine:border-line-ui hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  <span>{seg.label}</span>
                  <span
                    className={
                      active
                        ? "text-ember-text"
                        : count > 0 && seg.key === "running"
                          ? "text-state-running"
                          : "text-text-meta"
                    }
                  >
                    {formatInt(count)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Estados */}
        {error ? (
          <div className="flex flex-col items-start gap-3 p-6">
            <p className="font-mono text-micro uppercase text-ember-text">
              ERRO AO CARREGAR CARTEIRA
            </p>
            <p className="text-body text-alabaster-300">{error}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              Tentar novamente
            </Button>
          </div>
        ) : loading && orgs.length === 0 ? (
          <div className="divide-y divide-void-700">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-32" />
                </div>
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="font-mono text-micro uppercase text-alabaster-400">
              NENHUM CLIENTE ENCONTRADO
            </p>
            <p className="mt-1 text-body text-text-meta">
              Ajuste a busca ou limpe o filtro de segmento para ver toda a carteira.
            </p>
            {(query || segment !== "all") ? (
              <div className="mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setSegment("all");
                  }}
                >
                  Limpar filtros
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left tabular-nums">
                <thead className="border-b border-void-700 bg-void-850">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                      CLIENTE
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                      STATUS
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-mono text-micro font-medium uppercase text-alabaster-400">
                      SALDO
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-mono text-micro font-medium uppercase text-alabaster-400">
                      RUNS 30D
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                      ÚLTIMO RUN
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                      CADASTRO
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-mono text-micro font-medium uppercase text-alabaster-400">
                      AÇÕES
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-void-700">
                  {filtered.map((org) => {
                    const health = deriveOrgHealth(org, activeQueueOrgIds);
                    const meta = HEALTH_META[health];
                    return (
                      <tr
                        key={org.id}
                        className="group transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850"
                      >
                        <td className="px-4 py-3">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenOrg(org)}
                              className="cursor-pointer truncate text-left font-text text-body font-semibold text-alabaster-100 transition-colors hover-fine:text-ember-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
                            >
                              {org.name}
                            </button>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-micro text-text-meta">
                              <span className="truncate">{org.slug}</span>
                              <span aria-hidden="true" className="text-void-600">·</span>
                              <button
                                type="button"
                                onClick={() => void handleCopyUuid(org.id)}
                                title={`Copiar UUID: ${org.id}`}
                                className="cursor-pointer transition-colors hover-fine:text-alabaster-100"
                              >
                                {copiedId === org.id ? "COPIADO" : shortUuid(org.id)}
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge severity={meta.severity}>{meta.label}</Badge>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-body font-semibold whitespace-nowrap">
                          <span
                            className={
                              org.balance <= 0
                                ? "text-ember-text"
                                : "text-alabaster-100"
                            }
                          >
                            {formatInt(org.balance)}
                          </span>
                          <span className="ml-1 text-micro font-normal text-text-meta">
                            créd.
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-body whitespace-nowrap text-alabaster-100">
                          {formatInt(org.runs30d)}
                        </td>
                        <td className="px-3 py-3 font-mono text-micro whitespace-nowrap">
                          {org.lastRun ? (
                            <div className="flex flex-col">
                              <span className="uppercase text-alabaster-300">
                                {org.lastRun.state}
                              </span>
                              <span className="text-text-meta">
                                {formatRelativeAge(org.lastRun.at)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-text-meta">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-micro whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="text-alabaster-300">
                              {formatShortDate(org.createdAt)}
                            </span>
                            <span className="text-text-meta">
                              {formatRelativeAge(org.createdAt)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onOpenOrg(org)}
                            >
                              Ficha
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onAdjustCredits(org)}
                            >
                              Créditos
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-void-700 md:hidden">
              {filtered.map((org) => {
                const health = deriveOrgHealth(org, activeQueueOrgIds);
                const meta = HEALTH_META[health];
                return (
                  <li key={org.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenOrg(org)}
                          className="cursor-pointer truncate text-left font-text text-body font-semibold text-alabaster-100"
                        >
                          {org.name}
                        </button>
                        <p className="truncate font-mono text-micro text-text-meta">
                          {org.slug} · {shortUuid(org.id)}
                        </p>
                      </div>
                      <Badge severity={meta.severity}>{meta.label}</Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2 border border-void-700 bg-void-950/60 p-2.5 font-mono text-micro tabular-nums">
                      <div>
                        <p className="text-text-meta">SALDO</p>
                        <p className={`mt-0.5 font-semibold ${org.balance <= 0 ? "text-ember-text" : "text-alabaster-100"}`}>
                          {formatInt(org.balance)}
                        </p>
                      </div>
                      <div>
                        <p className="text-text-meta">RUNS 30D</p>
                        <p className="mt-0.5 font-semibold text-alabaster-100">
                          {formatInt(org.runs30d)}
                        </p>
                      </div>
                      <div>
                        <p className="text-text-meta">ÚLTIMO</p>
                        <p className="mt-0.5 text-alabaster-300">
                          {org.lastRun ? formatRelativeAge(org.lastRun.at) : "—"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => onOpenOrg(org)}
                      >
                        Abrir ficha
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1"
                        onClick={() => onAdjustCredits(org)}
                      >
                        Ajustar créditos
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {hasMore ? (
          <div className="flex items-center justify-between border-t border-void-700 bg-void-950/40 px-4 py-3">
            <span className="font-mono text-micro text-text-meta">
              Exibindo {formatInt(orgs.length)} clientes carregados.
            </span>
            <Button
              variant="outline"
              size="sm"
              loading={loadingMore}
              onClick={onLoadMore}
            >
              Carregar mais
            </Button>
          </div>
        ) : null}
      </Frame>
    </section>
  );
}
