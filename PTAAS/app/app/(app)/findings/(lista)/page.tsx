import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { PrimaryLink } from "@/app/(app)/_components/actions";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { FindingsTable, type FindingTableRow } from "@/app/(app)/findings/_components/findings-table";
import {
  confidenceLabel,
  parseEndpoint,
  relativeAge,
} from "@/app/(app)/findings/_components/finding-meta";
import { getSession } from "@/lib/auth";
import { formatDetected } from "@/lib/queries/format";
import {
  getFindingSeverityCounts,
  listFindings,
  type FindingListItem,
} from "@/lib/queries/findings";
import {
  SEVERITY_LABEL,
  SEVERITY_ORDER,
  type FindingSeverity,
} from "@/lib/queries/shared";

export const metadata: Metadata = { title: "Achados" };

const SEVERITY_ALIASES: Record<string, FindingSeverity> = {
  crit: "crit",
  critical: "crit",
  high: "high",
  med: "med",
  medium: "med",
  low: "low",
  info: "low",
};

type FilterKey = "todas" | "prioritarios" | FindingSeverity;

function parseFilter(raw: string | string[] | undefined): FilterKey {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase();
  if (!value) return "todas";
  if (value === "prioritarios") return "prioritarios";
  return SEVERITY_ALIASES[value] ?? "todas";
}

function filterHref(filter: FilterKey): Route {
  return (filter === "todas" ? "/findings" : `/findings?severidade=${filter}`) as Route;
}

function matchesFilter(finding: FindingListItem, filter: FilterKey): boolean {
  if (filter === "todas") return true;
  if (filter === "prioritarios") return finding.severity === "crit" || finding.severity === "high";
  return finding.severity === filter;
}

function toRow(finding: FindingListItem, now: number): FindingTableRow {
  const { method, path } = parseEndpoint(finding.endpoint);
  return {
    id: finding.id,
    title: finding.title,
    severity: finding.severity,
    cwe: finding.cwe,
    assetValue: finding.assetValue,
    endpoint: finding.endpoint,
    method,
    path,
    confidence: confidenceLabel(finding.confidence),
    detectedRelative: relativeAge(finding.discoveredAt, now),
    detectedTitle: formatDetected(finding.discoveredAt),
  };
}

export default async function FindingsPage({
  searchParams,
}: {
  searchParams: Promise<{ severidade?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const filter = parseFilter(params.severidade);
  const page = await listFindings(session.orgId, { limit: 100 });
  const all = page.findings;

  // Contagens vêm da base (todas as linhas), não só das carregadas.
  const counts = await getFindingSeverityCounts(session.orgId);

  const tabs: { key: FilterKey; label: string; count: number }[] = [
    { key: "todas", label: "Todas", count: counts.total },
    { key: "prioritarios", label: "Prioritários", count: counts.crit + counts.high },
    ...SEVERITY_ORDER.map((severity) => ({
      key: severity,
      label: SEVERITY_LABEL[severity],
      count: counts[severity],
    })),
  ];

  const now = Date.now();
  const visible = all.filter((finding) => matchesFilter(finding, filter));
  const rows = visible.map((finding) => toRow(finding, now));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Achados"
        description="Confirmados com prova. A severidade define a ordem de correção."
        action={<RefreshButton label="Atualizar lista de achados" />}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav
          aria-label="Filtrar achados por severidade"
          className="flex max-w-full flex-wrap items-center gap-1 rounded-[8px] border border-border-hairline bg-surface-elevated p-1"
        >
          {tabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <Link
                key={tab.key}
                href={filterHref(tab.key)}
                aria-current={active ? "page" : undefined}
                className={[
                  "inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-[4px] px-2.5 text-[13px] font-medium",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember",
                  active
                    ? "bg-surface-interactive text-alabaster-100"
                    : "text-alabaster-300 hover-fine:bg-surface-subtle hover-fine:text-alabaster-100",
                ].join(" ")}
              >
                {tab.label}
                <span
                  className={[
                    "font-mono text-[11px] tabular-nums",
                    active ? "text-alabaster-300" : "text-alabaster-400",
                  ].join(" ")}
                >
                  {tab.count}
                </span>
              </Link>
            );
          })}
        </nav>
        <p className="font-mono text-[11px] tabular-nums text-alabaster-400">
          {visible.length} {visible.length === 1 ? "achado" : "achados"}
        </p>
      </div>

      {all.length === 0 ? (
        <EmptyState
          title="Sem achados registados"
          description="Uma varredura concluída sem diferenças entre o comportamento observado e o esperado não produz achados. Veja os alvos para iniciar uma nova varredura."
          action={<PrimaryLink href="/assets">Ver alvos</PrimaryLink>}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Nenhum achado neste filtro"
          description="O filtro atual não tem achados. Limpe o filtro para ver a lista completa."
          action={<PrimaryLink href="/findings">Limpar filtro</PrimaryLink>}
        />
      ) : (
        <FindingsTable rows={rows} />
      )}

      {page.nextCursor !== null ? (
        <p className="font-mono text-[11px] text-alabaster-400">
          Mostrando os primeiros 100 achados. Contagens e filtros aplicam-se a esta amostra.
        </p>
      ) : null}
    </div>
  );
}
