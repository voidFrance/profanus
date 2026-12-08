import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { Route } from "next";
import { getSession } from "@/lib/auth";
import { getCreditSummary } from "@/lib/queries/credits";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { OwnershipBadge, RunStatus } from "@/app/(app)/_components/status";
import { StatusMark } from "@/components/ui/status-mark";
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
import { AssetDelete } from "./asset-delete";
import { AuthorizationPanel } from "./authorization-panel";
import { PainelRunStart } from "./painel-run-start";
import { getAssetDetail, ownershipStatusOf } from "./data";

export const metadata: Metadata = { title: "Alvo" };

export default async function AssetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const [detail, creditSummary] = await Promise.all([
    getAssetDetail(session.orgId, id),
    getCreditSummary(session.orgId).catch(() => ({
      balance: 0,
      transactions: [],
      packages: [],
      costs: [],
    })),
  ]);
  if (!detail) notFound();

  const costMap = new Map(creditSummary.costs.map((c) => [c.key, c.credits]));
  const profileCosts = {
    quick: costMap.get("run.quick") ?? 5,
    standard: costMap.get("run.standard") ?? 15,
    deep: costMap.get("run.deep") ?? 40,
  };

  const { asset, runs, findingsCount, critCount } = detail;
  const ownershipStatus = ownershipStatusOf(asset);
  const verifiedAtLabel = asset.verifiedAt ? formatDetected(asset.verifiedAt) : null;
  const kindLabel = KIND_LABEL[asset.kind] ?? asset.kind;

  return (
    <div className="fx-stagger space-y-6">
      <PageHeader
        back={{ href: "/assets", label: "Alvos" }}
        title={<span className="break-all font-mono text-h2">{asset.value}</span>}
        description={`${kindLabel} · cadastrado em ${formatDetected(asset.createdAt)}`}
      />

      <dl
        aria-label="Dados do alvo"
        className="grid grid-cols-2 gap-px overflow-hidden border border-void-700 bg-void-700 sm:grid-cols-4"
      >
        <div className="bg-void-900 px-4 py-3.5">
          <dt className="font-mono text-micro uppercase text-alabaster-400">Tipo</dt>
          <dd className="mt-1.5 text-body text-alabaster-100">{kindLabel}</dd>
        </div>
        <div className="bg-void-900 px-4 py-3.5">
          <dt className="font-mono text-micro uppercase text-alabaster-400">Posse</dt>
          <dd className="mt-1.5">
            {ownershipStatus === "expired" ? (
              <StatusMark kind="error">Prova de posse vencida</StatusMark>
            ) : (
              <OwnershipBadge verified={ownershipStatus === "verified"} />
            )}
          </dd>
        </div>
        <div className="bg-void-900 px-4 py-3.5">
          <dt className="font-mono text-micro uppercase text-alabaster-400">Verificado em</dt>
          <dd className="mt-1.5 font-mono text-micro tabular-nums text-alabaster-100">
            {verifiedAtLabel ?? "—"}
          </dd>
        </div>
        <div className="bg-void-900 px-4 py-3.5">
          <dt className="font-mono text-micro uppercase text-alabaster-400">Achados</dt>
          <dd className="mt-1.5 font-mono text-micro tabular-nums">
            <span className="text-alabaster-100">{findingsCount}</span>
            {critCount > 0 ? (
              <span className="text-sev-critical">
                {" · "}
                {critCount} {critCount === 1 ? "crítico" : "críticos"}
              </span>
            ) : null}
          </dd>
        </div>
      </dl>

      {ownershipStatus !== "verified" ? (
        <div id="asset-verify-section">
          <AssetActions
            assetId={asset.id}
            kind={asset.kind}
            value={asset.value}
            verifyToken={asset.verifyToken}
            verifiedAtLabel={verifiedAtLabel}
            ownershipStatus={ownershipStatus}
          />
        </div>
      ) : null}

      <AuthorizationPanel orgId={session.orgId} assetId={asset.id} />

      <PainelRunStart
        assetId={asset.id}
        costs={profileCosts}
        balance={creditSummary.balance}
      />

      <section
        aria-labelledby="asset-runs-title"
        className="frame"
      >
        <header className="flex items-center justify-between gap-4 border-b border-void-700 px-4 py-3">
          <h2 id="asset-runs-title" className="text-body font-medium text-alabaster-100">
            Varreduras
          </h2>
          <span className="font-mono text-micro tabular-nums text-alabaster-400">{runs.length}</span>
        </header>

        {runs.length === 0 ? (
          <p className="px-4 py-8 text-body text-alabaster-400">
            Sem varreduras registradas para este alvo.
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
                  <DataTd className="whitespace-nowrap font-mono text-micro text-alabaster-300 tabular-nums">
                    {formatDetected(run.startedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap font-mono text-micro text-alabaster-300 tabular-nums">
                    {formatDuration(run.startedAt, run.finishedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap font-mono text-micro tabular-nums">
                    <span className="text-alabaster-100">{run.findingsCount}</span>
                    {run.critCount > 0 ? (
                      <span className="text-sev-critical">
                        <span aria-hidden="true"> · </span>
                        {run.critCount} {run.critCount === 1 ? "crítico" : "críticos"}
                      </span>
                    ) : null}
                  </DataTd>
                  <DataTd className="text-right">
                    <ArrowLink href={`/runs/${run.id}` as Route} className="-my-2 px-2 py-2 active:scale-[0.98]">
                      Abrir
                    </ArrowLink>
                  </DataTd>
                </DataTr>
              ))}
            </DataTbody>
          </DataTable>
        )}
      </section>

      <section aria-labelledby="asset-danger-title" className="frame px-4 py-4">
        <h2 id="asset-danger-title" className="text-body font-medium text-alabaster-100">
          Remover alvo
        </h2>
        <p className="mt-1 text-body text-alabaster-300">
          Apaga o domínio e tudo o que depende dele neste espaço: prova de posse, autorizações,
          varreduras, achados e laudos.
        </p>
        <AssetDelete assetId={asset.id} value={asset.value} />
      </section>

      <DetailFx />
    </div>
  );
}
