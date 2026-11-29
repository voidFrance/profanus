import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { SeverityBadge } from "@/app/(app)/_components/status";
import { DetailFx } from "@/components/fx/detail-fx";
import { getSession } from "@/lib/auth";
import {
  formatBytes,
  formatDetected,
  shortId,
} from "@/lib/queries/format";
import { getFindingDetail } from "@/lib/queries/findings";
import { DownloadFinding } from "./download-finding";

export const metadata: Metadata = { title: "Achado" };

function confidenceLabel(raw: string): string {
  const value = raw.toLowerCase();
  if (value === "proved") return "alta (provada)";
  if (value === "version") return "média (versão)";
  if (value === "info") return "informativa";
  return raw;
}

function textFromDetail(detail: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = detail[key];
    if (typeof value === "string" && value.trim().length > 0) return value;
  }
  return null;
}

function cleanList(values: string[]): string[] {
  return values.filter((value) => value.trim().length > 0 && value !== "N/A");
}

function EvidencePanel({ label, body }: { label: string; body: string | null }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-[10px] border border-void-700 bg-void-900">
      <div className="flex items-center justify-between gap-3 border-b border-void-700 px-4 py-2.5">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
          {label}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-alabaster-400">
          HTTP
        </span>
      </div>
      {body ? (
        <pre className="max-h-80 overflow-auto bg-void-950 p-4 font-mono text-[11.5px] leading-[1.7] text-alabaster-300">
          <code>{body}</code>
        </pre>
      ) : (
        <p className="bg-void-950 px-4 py-8 text-xs text-alabaster-400">
          Não capturado no detalhe estruturado.
        </p>
      )}
    </div>
  );
}

export default async function FindingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const detail = await getFindingDetail(session.orgId, id);
  if (!detail) notFound();

  const { finding, asset, run, evidence } = detail;
  const cwe = cleanList(finding.cwe);
  const cve = cleanList(finding.cve);
  const request =
    textFromDetail(finding.detail, ["request", "http_request", "requestRaw"]) ?? null;
  const response =
    textFromDetail(finding.detail, ["response", "http_response", "responseRaw"]) ?? null;

  return (
    <div className="fx-stagger space-y-6">
      <PageHeader
        back={{ href: "/findings", label: "Achados" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <SeverityBadge severity={finding.severity} />
            <span>{finding.title}</span>
          </span>
        }
        meta={
          <>
            {asset.value}
            <span aria-hidden="true"> · </span>
            detetado {formatDetected(finding.discoveredAt)}
            <span aria-hidden="true"> · </span>
            confiança {confidenceLabel(finding.confidence)}
          </>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/runs/${run.id}`}
              className="inline-flex h-10 items-center rounded-md border border-void-600 bg-void-900 px-4 text-sm font-medium text-alabaster-100 transition-[background-color,border-color,color,scale] duration-(--motion-dur-1) ease-out active:scale-[0.98] hover-fine:bg-void-850"
            >
              Ver run
            </Link>
            <DownloadFinding
              finding={{
                id: finding.id,
                title: finding.title,
                severity: finding.severity,
                assetValue: asset.value,
                runId: run.id,
                endpoint: finding.endpoint,
                cwe,
                cve,
                confidence: confidenceLabel(finding.confidence),
                discoveredAt: formatDetected(finding.discoveredAt),
                request,
                response,
                impact: finding.impact,
                remediation: finding.remediation,
                evidencePath: finding.evidencePath,
              }}
            />
          </div>
        }
      />

      <section
        aria-labelledby="endpoint-title"
        className="rounded-[10px] border border-void-700 bg-void-900 px-5 py-3.5"
      >
        <h2
          id="endpoint-title"
          className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
        >
          Endpoint
        </h2>
        <p className="mt-1 break-all font-mono text-sm text-alabaster-100">
          {finding.endpoint || "—"}
        </p>
      </section>

      <section aria-labelledby="description-title">
        <h2
          id="description-title"
          className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
        >
          Descrição
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-alabaster-300">
          {finding.description ??
            "O motor não registou descrição para este achado. A prova abaixo é a fonte primária."}
        </p>
      </section>

      <section aria-labelledby="evidence-title" className="space-y-3">
        <h2
          id="evidence-title"
          className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
        >
          Evidência
        </h2>
        <div className="fx-stagger grid gap-3 lg:grid-cols-2">
          <EvidencePanel label="Pedido" body={request} />
          <EvidencePanel label="Resposta" body={response} />
        </div>
      </section>

      <section aria-label="Impacto e correção" className="fx-stagger grid gap-3 lg:grid-cols-2">
        <article className="rounded-[10px] border border-void-700 bg-void-900 p-5">
          <h2 className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
            Impacto
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-alabaster-300">
            {finding.impact ?? "O motor não registou impacto para este achado."}
          </p>
        </article>
        <article className="rounded-[10px] border border-void-700 bg-void-900 p-5">
          <h2 className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
            Correção
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-alabaster-300">
            {finding.remediation ?? "O motor não registou correção para este achado."}
          </p>
        </article>
      </section>

      <details className="group overflow-hidden rounded-[10px] border border-void-700 bg-void-900">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-void-850/40 [&::-webkit-details-marker]:hidden">
          <span className="text-sm font-medium text-alabaster-100">Detalhe técnico</span>
          <span
            aria-hidden="true"
            className="inline-block text-alabaster-400 transition-transform duration-(--motion-dur-2) group-open:rotate-180"
          >
            ▾
          </span>
        </summary>

        <div className="fx-open border-t border-void-700 px-5 py-5">
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                CWE
              </dt>
              <dd className="mt-1 font-mono text-xs text-alabaster-300">
                {cwe.join(", ") || "—"}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                CVE
              </dt>
              <dd className="mt-1 font-mono text-xs text-alabaster-300">
                {cve.join(", ") || "—"}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                Run
              </dt>
              <dd className="mt-1 font-mono text-xs text-alabaster-300">
                <Link
                  href={`/runs/${run.id}`}
                  className="tabular-nums transition-colors hover-fine:text-alabaster-100"
                  title={run.id}
                >
                  {shortId(run.id)}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                Detetado
              </dt>
              <dd className="mt-1 font-mono text-xs text-alabaster-300">
                {formatDetected(finding.discoveredAt)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t border-void-700 pt-4">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
              Ficheiros de evidência
            </h3>
            {evidence.length === 0 ? (
              <p className="mt-2 break-all font-mono text-[11px] text-alabaster-300">
                {finding.evidencePath || "Sem ficheiro indexado."}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-void-700/70">
                {evidence.map((file) => (
                  <li key={file.path} className="py-2.5">
                    <p className="break-all font-mono text-[11px] text-alabaster-300">
                      {file.path}
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[10px] text-alabaster-400">
                      {file.sha256}
                      <span aria-hidden="true"> · </span>
                      {formatBytes(file.bytes)}
                      {file.mime ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          {file.mime}
                        </>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </details>

      <DetailFx />
    </div>
  );
}
