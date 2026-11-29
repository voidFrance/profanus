import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";
import { getSession } from "@/lib/auth";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { OwnershipBadge, RunStatus } from "@/app/(app)/_components/status";
import { DetailFx } from "@/components/fx/detail-fx";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import { KIND_LABEL } from "../labels";
import { AssetActions } from "./asset-actions";
import { getAssetDetail } from "./data";

export const metadata: Metadata = { title: "Alvo" };

export default async function AssetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const detail = await getAssetDetail(session.orgId, id);
  if (!detail) notFound();

  const { asset, runs, findingsCount, critCount } = detail;
  const verifiedAtLabel = asset.verifiedAt ? formatDetected(asset.verifiedAt) : null;
  const kindLabel = KIND_LABEL[asset.kind] ?? asset.kind;

  return (
    <div className="fx-stagger space-y-6">
      <PageHeader
        back={{ href: "/assets", label: "Alvos" }}
        title={<span className="break-all font-mono text-[24px] sm:text-[26px]">{asset.value}</span>}
        description={`${kindLabel} · registado em ${formatDetected(asset.createdAt)}`}
      />

      <dl
        aria-label="Dados do alvo"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border-hairline bg-border-hairline sm:grid-cols-4"
      >
        <div className="bg-surface-elevated px-4 py-3.5">
          <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">Tipo</dt>
          <dd className="mt-1.5 text-sm text-alabaster-100">{kindLabel}</dd>
        </div>
        <div className="bg-surface-elevated px-4 py-3.5">
          <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">Posse</dt>
          <dd className="mt-1.5">
            <OwnershipBadge verified={asset.verifiedAt !== null} />
          </dd>
        </div>
        <div className="bg-surface-elevated px-4 py-3.5">
          <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">Verificado em</dt>
          <dd className="mt-1.5 font-mono text-xs tabular-nums text-alabaster-200">
            {verifiedAtLabel ?? "—"}
          </dd>
        </div>
        <div className="bg-surface-elevated px-4 py-3.5">
          <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">Achados</dt>
          <dd className="mt-1.5 font-mono text-xs tabular-nums">
            <span className="text-alabaster-100">{findingsCount}</span>
            {critCount > 0 ? (
              <span className="text-sev-critical"> · {critCount} críticos</span>
            ) : null}
          </dd>
        </div>
      </dl>

      <AssetActions
        assetId={asset.id}
        value={asset.value}
        verifyToken={asset.verifyToken}
        verifiedAtLabel={verifiedAtLabel}
      />

      <section
        aria-labelledby="asset-runs-title"
        className="overflow-hidden rounded-lg border border-border-hairline bg-surface-elevated"
      >
        <header className="flex items-center justify-between gap-4 border-b border-border-hairline px-4 py-3">
          <h2 id="asset-runs-title" className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
            Varreduras
          </h2>
          <span className="font-mono text-[10.5px] tabular-nums text-alabaster-400">{runs.length}</span>
        </header>

        {runs.length === 0 ? (
          <p className="px-4 py-8 text-sm text-alabaster-400">
            Sem varreduras registadas para este alvo.
          </p>
        ) : (
          <DataTable aria-label="Varreduras do alvo" minWidth={680}>
            <DataThead>
              <DataTr>
                <DataTh>Estado</DataTh>
                <DataTh>Início</DataTh>
                <DataTh>Duração</DataTh>
                <DataTh>Achados</DataTh>
                <DataTh>
                  <span className="sr-only">Ação</span>
                </DataTh>
              </DataTr>
            </DataThead>
            <DataTbody>
              {runs.map((run) => (
                <DataTr key={run.id}>
                  <DataTd>
                    <RunStatus state={run.state} />
                  </DataTd>
                  <DataTd className="whitespace-nowrap font-mono text-xs text-alabaster-300 tabular-nums">
                    {formatDetected(run.startedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap font-mono text-xs text-alabaster-300 tabular-nums">
                    {formatDuration(run.startedAt, run.finishedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap font-mono text-xs tabular-nums">
                    <span className="text-alabaster-100">{run.findingsCount}</span>
                    {run.critCount > 0 ? (
                      <span className="text-alabaster-400">
                        <span aria-hidden="true"> · </span>
                        <span className="text-sev-critical">{run.critCount} críticos</span>
                      </span>
                    ) : null}
                  </DataTd>
                  <DataTd className="text-right">
                    <ArrowLink href={`/runs/${run.id}` as Route} className="active:scale-[0.98]">
                      Abrir
                    </ArrowLink>
                  </DataTd>
                </DataTr>
              ))}
            </DataTbody>
          </DataTable>
        )}
      </section>

      <DetailFx />
    </div>
  );
}
