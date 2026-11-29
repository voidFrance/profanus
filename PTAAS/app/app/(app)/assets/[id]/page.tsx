import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";
import { getSession } from "@/lib/auth";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { RunStatus } from "@/app/(app)/_components/status";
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

  const { asset, runs } = detail;
  const verifiedAtLabel = asset.verifiedAt ? formatDetected(asset.verifiedAt) : null;

  return (
    <div className="fx-stagger space-y-6">
      <PageHeader
        back={{ href: "/assets", label: "Alvos" }}
        title={asset.value}
        description={`${KIND_LABEL[asset.kind] ?? asset.kind} · registado em ${formatDetected(asset.createdAt)}`}
      />

      <AssetActions
        assetId={asset.id}
        value={asset.value}
        verifyToken={asset.verifyToken}
        verifiedAtLabel={verifiedAtLabel}
      />

      <section
        aria-labelledby="asset-runs-title"
        className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900"
      >
        <header className="flex items-center justify-between gap-4 border-b border-void-700 px-5 py-3.5">
          <h2 id="asset-runs-title" className="text-sm font-medium text-alabaster-100">
            Varreduras
          </h2>
          <span className="font-mono text-[10.5px] text-alabaster-400 tabular-nums">
            {runs.length}
          </span>
        </header>

        {runs.length === 0 ? (
          <p className="px-5 py-8 text-sm text-alabaster-400">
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
                  <DataTd className="whitespace-nowrap text-xs text-alabaster-300 tabular-nums">
                    {formatDetected(run.startedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap text-xs text-alabaster-300 tabular-nums">
                    {formatDuration(run.startedAt, run.finishedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap text-xs tabular-nums">
                    <span className="text-alabaster-100">{run.findingsCount}</span>
                    {run.critCount > 0 ? (
                      <span className="text-alabaster-400">
                        <span aria-hidden="true"> · </span>
                        <span className="text-crit">{run.critCount} críticos</span>
                      </span>
                    ) : null}
                  </DataTd>
                  <DataTd className="text-right">
                    <ArrowLink
                      href={`/runs/${run.id}` as Route}
                      className="active:scale-[0.98]"
                    >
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
