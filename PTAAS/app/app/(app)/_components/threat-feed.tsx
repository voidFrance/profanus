import type { CSSProperties } from "react";
import { latestKev, type KevEntry } from "@/lib/kev";
import { cn } from "@/lib/utils";

const CATALOG_URL = "https://www.cisa.gov/known-exploited-vulnerabilities-catalog";
const LIMIT = 8;

const linkCls =
  "transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:text-alabaster-100 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-ember-hot";

/** "2026-11-30" → hoje / ontem / há N d, contado em dias UTC (o catálogo só tem a data). */
function addedAgo(iso: string, now: number) {
  const day = 86_400_000;
  const days = Math.max(0, Math.floor(now / day) - Math.floor(Date.parse(`${iso}T00:00:00Z`) / day));
  return days === 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} d`;
}

type Layout = "rail" | "panel";

function Row({ entry, index, now, layout }: { entry: KevEntry; index: number; now: number; layout: Layout }) {
  return (
    <li
      style={{ "--i": index } as CSSProperties}
      className={cn(
        "threat-row grid gap-x-4 gap-y-1 py-3 font-mono text-micro tracking-normal",
        layout === "rail"
          ? "grid-cols-[minmax(0,1fr)_auto]"
          : "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[11rem_minmax(0,1fr)_auto_4.5rem] sm:items-baseline",
      )}
    >
      <a
        href={`https://nvd.nist.gov/vuln/detail/${entry.cve}`}
        target="_blank"
        rel="noopener noreferrer"
        className={cn("font-medium tabular-nums text-alabaster-100", linkCls)}
      >
        {entry.cve}
      </a>
      <time
        dateTime={entry.added}
        className={cn("text-right tabular-nums text-alabaster-400", layout === "panel" && "sm:order-last")}
      >
        {addedAgo(entry.added, now)}
      </time>
      <span className="col-span-2 truncate text-alabaster-300 sm:col-span-1" title={`${entry.vendor} ${entry.product}`}>
        {entry.vendor} · {entry.product}
      </span>
      <span className={cn("col-span-2 flex flex-wrap gap-x-3", layout === "panel" && "sm:col-span-1 sm:justify-end")}>
        {entry.ransomware ? <span className="text-sev-critical">ransomware</span> : null}
        {entry.cwes.length > 0 ? (
          entry.cwes.map((cwe) => (
            <a
              key={cwe}
              href={`https://cwe.mitre.org/data/definitions/${cwe.slice(4)}.html`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn("tabular-nums text-ember-text", linkCls)}
            >
              {cwe}
            </a>
          ))
        ) : (
          <span className="text-alabaster-400">sem CWE</span>
        )}
      </span>
    </li>
  );
}

function Header({ id, version }: { id: string; version: string | null }) {
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-h3 font-semibold text-alabaster-100">
        Exploração ativa
      </h2>
      <p className="flex items-center gap-2 font-mono text-micro tracking-normal text-alabaster-400">
        <span aria-hidden="true" className="threat-live size-1.5 bg-ember" />
        {version ? `CISA KEV ${version}` : "CISA KEV"}
      </p>
    </header>
  );
}

/**
 * Últimos CVEs com exploração confirmada (catálogo KEV da CISA), como leitura de fundo:
 * as linhas imprimem em sequência e um traço de varredura desce a lista a cada 12 s.
 * "rail" ocupa a calha direita das telas largas; "panel" fecha o painel nas outras.
 */
export async function ThreatFeed({ layout, className }: { layout: Layout; className?: string }) {
  const kev = await latestKev(LIMIT);
  const now = Date.now();

  return (
    <section aria-labelledby={`threat-title-${layout}`} className={cn("flex flex-col gap-3", className)}>
      <Header id={`threat-title-${layout}`} version={kev?.version ?? null} />
      <p className="text-pretty text-body text-alabaster-400">
        Falhas que entraram por último no catálogo de vulnerabilidades exploradas em ataques reais.
      </p>
      {kev && kev.latest.length > 0 ? (
        <div className="threat-list relative overflow-hidden border-t border-void-700">
          <ol className="divide-y divide-void-700">
            {kev.latest.map((entry, index) => (
              <Row key={entry.cve} entry={entry} index={index} now={now} layout={layout} />
            ))}
          </ol>
          <span aria-hidden="true" className="threat-sweep pointer-events-none absolute inset-0" />
        </div>
      ) : (
        <p className="border-t border-void-700 pt-3 text-body text-alabaster-400">
          A CISA não respondeu agora. A próxima visita tenta de novo.
        </p>
      )}
      <p className="font-mono text-micro tracking-normal text-alabaster-400">
        {kev ? `${kev.total.toLocaleString("pt-BR")} CVEs no catálogo · ` : ""}
        <a href={CATALOG_URL} target="_blank" rel="noopener noreferrer" className={cn("underline decoration-void-700 underline-offset-4", linkCls)}>
          Abrir catálogo
        </a>
      </p>
    </section>
  );
}

/** Reserva o espaço do feed enquanto a CISA responde (até 8 s), sem segurar a página. */
export function ThreatFeedSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col gap-3", className)}>
      <span className="skeleton h-5 w-40" />
      <span className="skeleton h-4 w-full" />
      <div className="divide-y divide-void-700 border-t border-void-700">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="space-y-2 py-3">
            <span className="skeleton block h-3 w-32" />
            <span className="skeleton block h-3 w-48" />
          </div>
        ))}
      </div>
    </div>
  );
}
