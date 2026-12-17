import "../../(app)/workspace.css";
import { buttonClasses } from "@/components/ui/button";
import type { Metadata } from "next";
import { SeverityBadge, RunStatus } from "@/app/(app)/_components/status";
import { Table, Tbody, Td, Th, Thead, Tr } from "@/components/ui/table";
import { verifyPortalToken } from "@/lib/portal-token";
import { formatUtc, shortId } from "@/lib/queries/format";
import { getPortalRevokedBefore, getPortalView } from "@/lib/queries/portal";
import { isUuid, SEVERITY_ORDER, type FindingSeverity } from "@/lib/queries/shared";

/**
 * Portal do cliente por link mágico: sem login. O token (HMAC de org + exp, revogável)
 * abre o contexto RLS da org; só runs com relatório selado aparecem.
 * O token é credencial: não vai para log (lib/security-log.ts) nem para Referer
 * (Referrer-Policy: no-referrer no middleware e aqui).
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Relatório",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  crit: "Crítica",
  high: "Alta",
  med: "Média",
  low: "Baixa",
};

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function InvalidLink() {
  return (
    <main className="pf-report mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-5 py-12">
      <p className="pf-report-brand">Profanus · Portal do cliente</p>
      <h1 className="text-2xl font-semibold text-text">Link inválido, expirado ou revogado.</h1>
      <p className="text-sm text-text-dim">
        Peça um novo link a quem enviou o relatório. Os links valem 30 dias.
      </p>
    </main>
  );
}

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const query = await searchParams;

  const auth = await verifyPortalToken(token, { revokedBefore: getPortalRevokedBefore });
  if (!auth.ok) return <InvalidLink />;

  const requested = first(query.run);
  const view = await getPortalView(auth.orgId, requested && isUuid(requested) ? requested : null);
  if (!view) return <InvalidLink />;

  const base = `/p/${token}`;
  const sel = view.selected;

  return (
    <main className="pf-report mx-auto max-w-5xl space-y-8 px-5 py-8 md:px-8 md:py-[52px]">
      <header className="space-y-3">
        <p className="pf-report-brand">
          Profanus · relatório para {view.orgName}
        </p>
        {sel ? (
          <h1 className="text-3xl font-semibold text-text">{sel.asset.value}</h1>
        ) : (
          <h1 className="text-3xl font-semibold text-text">Ainda não há relatórios entregues.</h1>
        )}
        <p className="text-sm text-text-dim tabular-nums">
          Link válido até {formatUtc(new Date(auth.exp * 1000))}
        </p>
      </header>

      {sel ? (
        <>
          <section aria-labelledby="resumo" className="border border-void-700 bg-void-900 p-5 md:p-8">
            <h2 id="resumo" className="sr-only">
              Resumo
            </h2>
            <dl className="grid grid-cols-2 gap-5 text-sm tabular-nums sm:grid-cols-4">
              <div>
                <dt className="text-text-dim">Score de risco</dt>
                <dd className="mt-2 text-3xl font-semibold tracking-tight text-text">
                  {sel.score}
                  <span className="text-sm text-text-dim">/100</span>
                </dd>
              </div>
              <div>
                <dt className="text-text-dim">Estado</dt>
                <dd className="mt-2">
                  <RunStatus state={sel.state} />
                </dd>
              </div>
              <div>
                <dt className="text-text-dim">Achados</dt>
                <dd className="mt-2 text-3xl font-semibold tracking-tight text-text">{sel.findings.length}</dd>
              </div>
              <div>
                <dt className="text-text-dim">Entrega</dt>
                <dd className="mt-2 text-text">
                  {sel.lastSent
                    ? `enviado em ${formatUtc(sel.lastSent)}`
                    : sel.lastAttempt
                      ? `e-mail falhou em ${formatUtc(sel.lastAttempt.at)}; link entregue à mão`
                      : "—"}
                </dd>
              </div>
            </dl>
            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-void-700 pt-5 text-sm tabular-nums text-text-dim">
              {SEVERITY_ORDER.map((sev) => (
                <li key={sev}>
                  {SEVERITY_LABEL[sev]}: <span className="text-text">{sel.counts[sev]}</span>
                </li>
              ))}
            </ul>
            {sel.state === "error" ? (
              <p className="mt-4 text-sm text-text-dim">
                A varredura foi interrompida. O relatório parcial inclui a tabela de cobertura.
              </p>
            ) : null}
          </section>

          <section aria-labelledby="achados" className="space-y-3">
            <h2 id="achados" className="text-lg font-semibold text-text">
              Achados
            </h2>
            {sel.findings.length === 0 ? (
              <p className="text-sm text-text-dim">Nenhum achado nas fases executadas.</p>
            ) : (
              <Table>
                <Thead>
                  <Tr>
                    <Th>Severidade</Th>
                    <Th>Título</Th>
                    <Th>CWE</Th>
                    <Th>Endpoint</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {sel.findings.map((f) => (
                    <Tr key={f.id}>
                      <Td>
                        <SeverityBadge severity={f.severity} />
                      </Td>
                      <Td className="font-sans text-sm">{f.title}</Td>
                      <Td>{f.cwe.length > 0 ? f.cwe.join(", ") : "—"}</Td>
                      <Td className="max-w-xs truncate" title={f.endpoint}>
                        {f.endpoint || "—"}
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            )}
          </section>

          <section aria-labelledby="relatorio" className="space-y-4 rounded-card border border-void-700 bg-void-900 p-5 md:p-8">
            <h2 id="relatorio" className="text-lg font-semibold text-text">
              Relatório em Markdown
            </h2>
            <p className="font-mono text-xs text-text-dim tabular-nums">
              run {sel.runId} · selado em {formatUtc(sel.report.createdAt)} · {sel.report.bytes} bytes
            </p>
            <p className="break-all font-mono text-xs text-text">sha256 {sel.report.sha256}</p>
            <a
              href={`${base}/report?run=${sel.runId}`}
              rel="noreferrer"
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              Baixar relatório (.md)
            </a>
            <p className="text-xs text-text-dim">
              Para verificar a integridade, compare o hash acima com o resultado de{" "}
              <code className="font-mono">tail -n +10 arquivo.md | sha256sum</code>.
            </p>
          </section>

          {view.runs.length > 1 ? (
            <section aria-labelledby="historico" className="space-y-3">
              <h2 id="historico" className="text-lg font-semibold text-text">
                Entregas anteriores
              </h2>
              <ul className="space-y-1 font-mono text-xs tabular-nums">
                {view.runs.map((ref) => (
                  <li key={ref.runId}>
                    <a
                      href={`${base}?run=${ref.runId}`}
                      rel="noreferrer"
                      aria-current={ref.runId === sel.runId ? "page" : undefined}
                      className={
                        ref.runId === sel.runId
                          ? "text-ember-hot"
                          : "text-text-dim transition-colors hover:text-text"
                      }
                    >
                      {formatUtc(ref.reportCreatedAt)} · {ref.assetValue} · run {shortId(ref.runId)}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
