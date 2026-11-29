"use client";

import { BtnIcon, Button } from "@/components/ui/button";

export interface FindingDownloadData {
  id: string;
  title: string;
  severity: string;
  assetValue: string;
  runId: string;
  endpoint: string;
  cwe: string[];
  cve: string[];
  confidence: string;
  discoveredAt: string;
  request: string | null;
  response: string | null;
  impact: string | null;
  remediation: string | null;
  evidencePath: string;
}

function toMarkdown(finding: FindingDownloadData): string {
  return [
    `# [${finding.severity.toUpperCase()}] ${finding.id} — ${finding.title}`,
    "",
    `- **Alvo:** \`${finding.assetValue}\``,
    `- **Run:** \`${finding.runId}\``,
    `- **Endpoint:** \`${finding.endpoint}\``,
    `- **CWE:** ${finding.cwe.join(", ") || "—"}`,
    `- **CVE:** ${finding.cve.join(", ") || "—"}`,
    `- **Confiança:** ${finding.confidence}`,
    `- **Detetado em:** ${finding.discoveredAt}`,
    "",
    "## Evidência — Request",
    "```http",
    finding.request ?? "não capturado",
    "```",
    "",
    "## Evidência — Response",
    "```http",
    finding.response ?? "não capturado",
    "```",
    "",
    "## Impacto",
    finding.impact ?? "—",
    "",
    "## Correção",
    finding.remediation ?? "—",
    "",
    "## Ficheiro de evidência",
    `\`${finding.evidencePath}\``,
    "",
  ].join("\n");
}

export function DownloadFinding({ finding }: { finding: FindingDownloadData }) {
  const handleDownload = () => {
    const blob = new Blob([toMarkdown(finding)], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${finding.id}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Button variant="outline" size="md" onClick={handleDownload}>
      <BtnIcon name="download" />
      Descarregar .md
    </Button>
  );
}
