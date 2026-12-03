/**
 * Relatório `.md` selado: o corpo (gerado aqui ou o `report.md` do motor) recebe um
 * front-matter com `run_id` e `sha256`. O hash cobre o CORPO — tudo depois da linha `---`
 * que fecha o front-matter — porque um ficheiro não pode conter o hash de si próprio.
 *
 * Verificar à mão: `tail -n +10 relatorio.md | sha256sum` (o front-matter tem 9 linhas fixas).
 * É a prova descrita no PLANO-OPERACAO: o cliente vê que ninguém alterou o `.md`, e o operador
 * prova o que entregou e quando (a mesma linha fica em `reports`).
 */
import crypto from 'node:crypto';

export const REPORT_FORMAT_VERSION = 1;
/** Linhas do front-matter, delimitadores incluídos (o corpo começa na linha seguinte). */
export const FRONT_MATTER_LINES = 9;

export type ReportSeverity = 'crit' | 'high' | 'med' | 'low';

export interface ReportFinding {
  severity: ReportSeverity;
  title: string;
  cwe: string[];
  endpoint: string;
  confidence: string;
  remediation: string | null;
}

export interface ReportCoverage {
  stage: string;
  tested: number;
  skipped: number;
  note: string | null;
}

export interface ReportSource {
  runId: string;
  orgName: string;
  asset: { kind: string; value: string };
  state: string;
  plan: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  findings: ReportFinding[];
  coverage: ReportCoverage[];
}

export interface SealedReport {
  markdown: string;
  sha256: string;
  bytes: number;
}

const SEVERITY_LABEL: Record<ReportSeverity, string> = {
  crit: 'CRÍTICA',
  high: 'ALTA',
  med: 'MÉDIA',
  low: 'BAIXA',
};

const SEVERITY_WEIGHT: Record<ReportSeverity, number> = { crit: 10, high: 5, med: 2, low: 1 };
const SEVERITY_ORDER: readonly ReportSeverity[] = ['crit', 'high', 'med', 'low'];

export type ReportSeverityCounts = Record<ReportSeverity, number>;

export function countSeverities(findings: ReadonlyArray<{ severity: ReportSeverity }>): ReportSeverityCounts {
  const counts: ReportSeverityCounts = { crit: 0, high: 0, med: 0, low: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return counts;
}

/**
 * Score de risco 0–100 (menor é melhor): crítica 10, alta 5, média 2, baixa 1, tecto 100.
 * Heurística deliberadamente simples e estável, para o diff entre runs ser comparável.
 */
export function riskScore(counts: ReportSeverityCounts): number {
  let total = 0;
  for (const sev of SEVERITY_ORDER) total += counts[sev] * SEVERITY_WEIGHT[sev];
  return Math.min(100, total);
}

export function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function iso(value: Date | null): string {
  return value ? value.toISOString().replace(/\.\d{3}Z$/, 'Z') : '—';
}

/** Uma linha, sem quebras, segura para célula de tabela. */
function inline(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').trim();
}

function code(value: string): string {
  const flat = value.replace(/[\r\n]+/g, ' ');
  return flat.includes('`') ? `\`\` ${flat} \`\`` : `\`${flat}\``;
}

/** Corpo gerado a partir da BD, quando o motor não deixou `report.md`. */
export function renderReportBody(src: ReportSource): string {
  const counts = countSeverities(src.findings);
  const score = riskScore(counts);
  const sorted = [...src.findings].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
  );

  const lines: string[] = [];
  lines.push(`# Relatório Profanus — ${inline(src.asset.value)}`, '');
  lines.push(`- Organização: ${inline(src.orgName)}`);
  lines.push(`- Alvo: ${code(`${src.asset.kind}=${src.asset.value}`)}`);
  lines.push(`- Run: ${code(src.runId)}`);
  lines.push(`- Plano: ${src.plan ? inline(src.plan) : '—'}`);
  lines.push(`- Estado: ${inline(src.state)}`);
  lines.push(`- Início: ${iso(src.startedAt)}`);
  lines.push(`- Fim: ${iso(src.finishedAt)}`, '');

  lines.push('## Resumo', '');
  lines.push(`Score de risco: **${score}/100** (menor é melhor; crítica 10, alta 5, média 2, baixa 1).`, '');
  lines.push('| severidade | achados |', '|---|---:|');
  for (const sev of SEVERITY_ORDER) lines.push(`| ${SEVERITY_LABEL[sev]} | ${counts[sev]} |`);
  lines.push(`| total | ${src.findings.length} |`, '');

  if (src.state === 'error') {
    lines.push(
      '> Run interrompido antes do fim. Este relatório é parcial: a tabela de cobertura abaixo',
      '> mostra o que foi testado e o que ficou por testar.',
      '',
    );
  }

  lines.push('## Achados', '');
  if (sorted.length === 0) {
    lines.push('Nenhum achado nas fases executadas.', '');
  }
  sorted.forEach((f, index) => {
    lines.push(`### ${index + 1}. [${SEVERITY_LABEL[f.severity]}] ${inline(f.title)}`, '');
    lines.push(`- CWE: ${f.cwe.length > 0 ? f.cwe.map(inline).join(', ') : '—'}`);
    lines.push(`- Endpoint: ${f.endpoint ? code(f.endpoint) : '—'}`);
    lines.push(`- Confiança: ${inline(f.confidence)}`);
    if (f.remediation) lines.push(`- Correção: ${inline(f.remediation)}`);
    lines.push('');
  });

  lines.push('## Cobertura', '');
  if (src.coverage.length === 0) {
    lines.push('Sem registo de cobertura.', '');
  } else {
    lines.push('| fase | testados | ignorados | nota |', '|---|---:|---:|---|');
    for (const c of src.coverage) {
      lines.push(`| ${inline(c.stage)} | ${c.tested} | ${c.skipped} | ${c.note ? inline(c.note) : ''} |`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/** Separa front-matter `---` … `---` do corpo. Sem front-matter, `frontMatter` é null. */
export function splitFrontMatter(markdown: string): {
  frontMatter: Record<string, string> | null;
  body: string;
} {
  const text = markdown.startsWith('﻿') ? markdown.slice(1) : markdown;
  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) {
    return { frontMatter: null, body: text };
  }
  const end = /\r?\n---\r?\n/.exec(text.slice(3));
  if (!end) return { frontMatter: null, body: text };
  const headerEnd = 3 + end.index;
  const header = text.slice(text.indexOf('\n') + 1, headerEnd);
  const body = text.slice(headerEnd + end[0].length);
  const fields: Record<string, string> = {};
  for (const line of header.split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line);
    if (m?.[1] !== undefined && m[2] !== undefined) fields[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return { frontMatter: fields, body };
}

/**
 * Sela o corpo: front-matter com `run_id` + `sha256` (do corpo) + data.
 * Um front-matter que já viesse no corpo (motor) é descartado antes de selar.
 */
export function sealReport(rawBody: string, meta: { runId: string; generatedAt: Date }): SealedReport {
  const { body: stripped } = splitFrontMatter(rawBody);
  const body = stripped.endsWith('\n') ? stripped : `${stripped}\n`;
  const sha256 = sha256Hex(body);
  const header = [
    '---',
    `profanus_report: ${REPORT_FORMAT_VERSION}`,
    `run_id: ${meta.runId}`,
    `sha256: ${sha256}`,
    'sha256_scope: body',
    `generated_at: ${iso(meta.generatedAt)}`,
    `verify: "tail -n +${FRONT_MATTER_LINES + 1} <arquivo>.md | sha256sum"`,
    'issuer: profanus',
    '---',
  ];
  if (header.length !== FRONT_MATTER_LINES) throw new Error('front-matter fora do formato fixo');
  const markdown = `${header.join('\n')}\n${body}`;
  return { markdown, sha256, bytes: Buffer.byteLength(markdown, 'utf8') };
}

export type ReportVerification =
  | { ok: true; runId: string; sha256: string }
  | { ok: false; reason: 'no_front_matter' | 'missing_fields' | 'hash_mismatch' };

/** Recalcula o hash do corpo e compara com o front-matter. */
export function verifySealedReport(markdown: string): ReportVerification {
  const { frontMatter, body } = splitFrontMatter(markdown);
  if (!frontMatter) return { ok: false, reason: 'no_front_matter' };
  const runId = frontMatter.run_id;
  const declared = frontMatter.sha256;
  if (!runId || !declared) return { ok: false, reason: 'missing_fields' };
  const actual = sha256Hex(body);
  if (actual !== declared.toLowerCase()) return { ok: false, reason: 'hash_mismatch' };
  return { ok: true, runId, sha256: actual };
}
