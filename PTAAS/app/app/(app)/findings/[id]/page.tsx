import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SeverityBadge } from "@/app/(app)/_components/status";
import { SignalStrip, type SignalCell } from "@/app/(app)/findings/_components/signal-strip";
import {
  VerificationChain,
  parseGateLog,
} from "@/app/(app)/findings/_components/verification-chain";
import {
  SEVERITY_TEXT,
  confidenceLabel,
  openDuration,
  parseEndpoint,
} from "@/app/(app)/findings/_components/finding-meta";
import { DetailFx } from "@/components/fx/detail-fx";
import { CodeBlock } from "@/components/ui/code-block";
import { ModeOnly, ViewModeSwitch } from "@/components/ui/view-mode";
import { getSession } from "@/lib/auth";
import { getFindingDetail } from "@/lib/queries/findings";
import { formatBytes, formatDetected, shortId } from "@/lib/queries/format";
import { SEVERITY_LABEL } from "@/lib/queries/shared";
import { DownloadFinding } from "./download-finding";

export const metadata: Metadata = { title: "Achado" };

const SENSITIVE_LINE = /(authorization|cookie|token|secret|senha|password|api[_-]?key)/i;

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

/** Número vindo do detalhe estruturado; `null` quando não existe ou não é numérico. */
function detailNumber(detail: Record<string, unknown>, key: string): number | null {
  const value = detail[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function decimal(value: number, digits: number): string {
  return value.toFixed(digits).replace(".", ",");
}

/** Linhas da resposta que contêm chaves sensíveis, para realce na prova. */
function sensitiveLines(text: string | null): string[] {
  if (!text) return [];
  return text.split("\n").filter((line) => SENSITIVE_LINE.test(line));
}

function Panel({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={`rounded-[8px] border border-border-hairline bg-surface-elevated p-5 ${className}`}
    >
      <h2 className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
        {title}
      </h2>
      <div className="mt-2.5 text-[14px] leading-relaxed text-alabaster-300">{children}</div>
    </section>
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
  const confidence = confidenceLabel(finding.confidence);
  const { method, path } = parseEndpoint(finding.endpoint);
  const request = textFromDetail(finding.detail, ["request", "http_request", "requestRaw"]);
  const response = textFromDetail(finding.detail, ["response", "http_response", "responseRaw"]);
  const now = Date.now();

  const cvss = detailNumber(finding.detail, "cvss");
  const epss = detailNumber(finding.detail, "epss");
  const kev = finding.detail.kev === true || finding.detail.kev === "true";
  const gates = parseGateLog(finding.detail.gate_log);

  const signalCells: SignalCell[] = [
    {
      label: "Severidade",
      value: <SeverityBadge severity={finding.severity} />,
    },
  ];
  if (cwe.length > 0) signalCells.push({ label: "CWE", value: cwe.join(", ") });
  if (cve.length > 0) signalCells.push({ label: "CVE", value: cve.join(", ") });
  if (confidence) signalCells.push({ label: "Confiança", value: confidence });
  if (cvss !== null) signalCells.push({ label: "CVSS", value: decimal(cvss, 1) });
  if (epss !== null) {
    const percent = epss <= 1 ? epss * 100 : epss;
    signalCells.push({ label: "EPSS", value: `${decimal(percent, 1)}%` });
  }
  if (kev) {
    signalCells.push({
      label: "KEV",
      value: <span className="text-sev-critical">explorada</span>,
    });
  }

  const impact = finding.impact ?? "O motor não registou impacto para este achado.";
  const remediation = finding.remediation ?? "O motor não registou correção para este achado.";
  const detailJson = JSON.stringify(finding.detail, null, 2);

  return (
    <div className="fx-stagger space-y-6">
      <header className="space-y-3">
        <nav
          aria-label="Caminho"
          className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-alabaster-400"
        >
          <Link
            href="/findings"
            className="transition-colors duration-(--motion-dur-2) hover-fine:text-alabaster-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember"
          >
            Achados
          </Link>
          <span aria-hidden="true">/</span>
          <span className="normal-case tracking-normal text-alabaster-300" title={finding.id}>
            {shortId(finding.id)}
          </span>
        </nav>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2.5">
            <SeverityBadge severity={finding.severity} />
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-alabaster-100 sm:text-[28px] sm:leading-tight">
              {finding.title}
            </h1>
            <p className="break-all font-mono text-[11.5px] tabular-nums text-alabaster-400">
              <span className="text-alabaster-300">{asset.value}</span>
              <span aria-hidden="true"> · </span>
              {method ? <span className="text-alabaster-300">{method} </span> : null}
              <span className="text-alabaster-300">{path || "—"}</span>
              <span aria-hidden="true"> · </span>
              detetado {formatDetected(finding.discoveredAt)}
              <span aria-hidden="true"> · </span>
              run{" "}
              <Link
                href={`/runs/${run.id}`}
                title={run.id}
                className="text-alabaster-300 transition-colors duration-(--motion-dur-2) hover-fine:text-alabaster-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember"
              >
                {shortId(run.id)}
              </Link>
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link
              href={`/runs/${run.id}`}
              className="inline-flex h-8 items-center rounded-[6px] border border-border-hairline bg-surface-elevated px-3 text-[13px] font-medium text-alabaster-100 transition-colors duration-(--motion-dur-2) hover-fine:border-border-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember"
            >
              Ver varredura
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
                confidence: confidence ?? finding.confidence,
                discoveredAt: formatDetected(finding.discoveredAt),
                request,
                response,
                impact: finding.impact,
                remediation: finding.remediation,
                evidencePath: finding.evidencePath,
              }}
            />
            <ViewModeSwitch />
          </div>
        </div>
      </header>

      <SignalStrip cells={signalCells} />

      <ModeOnly mode="ceo">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4">
            <section
              aria-label="Resumo executivo"
              className="rounded-[8px] border border-border-hairline bg-surface-elevated p-6"
            >
              <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
                Severidade
              </p>
              <p
                className={`mt-2 text-[44px] font-semibold leading-none tracking-tight tabular-nums ${SEVERITY_TEXT[finding.severity]}`}
              >
                {SEVERITY_LABEL[finding.severity]}
              </p>
              <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-alabaster-100">
                {impact}
              </p>
            </section>
            <Panel title="Correção">
              <p className="max-w-2xl">{remediation}</p>
            </Panel>
          </div>

          <dl className="self-start divide-y divide-border-hairline overflow-hidden rounded-[8px] border border-border-hairline bg-surface-elevated">
            <div className="px-5 py-4">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                Alvo afetado
              </dt>
              <dd className="mt-1 break-all font-mono text-[13px] text-alabaster-100">
                {asset.value}
              </dd>
            </div>
            <div className="px-5 py-4">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                Estado
              </dt>
              <dd className="mt-1 text-[14px] text-alabaster-100">
                Confirmado com prova reproduzível
              </dd>
            </div>
            <div className="px-5 py-4">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                Tempo em aberto
              </dt>
              <dd className="mt-1 font-mono text-[13px] tabular-nums text-alabaster-100">
                {openDuration(finding.discoveredAt, now)}
              </dd>
            </div>
          </dl>
        </div>
      </ModeOnly>

      <ModeOnly mode="dev">
        <div className="space-y-6">
          <section aria-labelledby="description-title" className="space-y-2">
            <h2
              id="description-title"
              className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
            >
              Descrição
            </h2>
            <p className="max-w-3xl text-[14px] leading-relaxed text-alabaster-300">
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
            <div className="grid gap-3 lg:grid-cols-2">
              {request ? (
                <CodeBlock
                  title="Pedido"
                  language="http"
                  code={request}
                  highlight={path ? [path] : []}
                />
              ) : (
                <div className="rounded-[8px] border border-border-hairline bg-surface-base px-4 py-8 text-[13px] text-alabaster-400">
                  Pedido não capturado no detalhe estruturado.
                </div>
              )}
              {response ? (
                <CodeBlock
                  title="Resposta"
                  language="http"
                  code={response}
                  highlight={sensitiveLines(response)}
                />
              ) : (
                <div className="rounded-[8px] border border-border-hairline bg-surface-base px-4 py-8 text-[13px] text-alabaster-400">
                  Resposta não capturada no detalhe estruturado.
                </div>
              )}
            </div>
          </section>

          <div className="grid gap-3 lg:grid-cols-2">
            <Panel title="Impacto">
              <p>{impact}</p>
            </Panel>
            <Panel title="Correção">
              <p>{remediation}</p>
            </Panel>
          </div>

          {gates ? (
            <section aria-labelledby="chain-title" className="space-y-3">
              <h2
                id="chain-title"
                className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
              >
                Cadeia de verificação
              </h2>
              <div className="rounded-[8px] border border-border-hairline bg-surface-elevated p-5">
                <VerificationChain gates={gates} />
              </div>
            </section>
          ) : null}

          <section aria-labelledby="files-title" className="space-y-3">
            <h2
              id="files-title"
              className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
            >
              Ficheiros de evidência
            </h2>
            <div className="rounded-[8px] border border-border-hairline bg-surface-elevated px-5 py-3">
              {evidence.length === 0 ? (
                <p className="break-all py-1.5 font-mono text-[11px] text-alabaster-300">
                  {finding.evidencePath || "Sem ficheiro indexado."}
                </p>
              ) : (
                <ul className="divide-y divide-border-hairline">
                  {evidence.map((file) => (
                    <li key={file.path} className="py-2.5">
                      <p className="break-all font-mono text-[11px] text-alabaster-300">
                        {file.path}
                      </p>
                      <p className="mt-0.5 break-all font-mono text-[10px] tabular-nums text-alabaster-400">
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
          </section>

          <details className="group overflow-hidden rounded-[8px] border border-border-hairline bg-surface-elevated">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 transition-colors duration-(--motion-dur-2) hover-fine:text-alabaster-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember [&::-webkit-details-marker]:hidden">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-300">
                Inspector
                <span className="ml-2 normal-case tracking-normal text-alabaster-400">
                  finding.detail
                </span>
              </span>
              <span
                aria-hidden="true"
                className="inline-block text-alabaster-400 transition-transform duration-(--motion-dur-2) group-open:rotate-180"
              >
                ▾
              </span>
            </summary>
            <div className="border-t border-border-hairline p-3">
              <CodeBlock title="detail.json" language="json" code={detailJson} maxHeight={520} />
            </div>
          </details>
        </div>
      </ModeOnly>

      <DetailFx />
    </div>
  );
}
