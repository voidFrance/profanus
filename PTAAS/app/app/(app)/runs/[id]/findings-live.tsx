"use client"

import Link from "next/link";
import type { Route } from "next";
import { AnimatedList } from "@/components/vendor/animated-list";
import { Icon } from "@/components/ui/icon";
import { SeverityBadge } from "@/app/(app)/_components/status";
import type { RunFindingItem } from "@/lib/queries/runs";
import type { FindingSeverity } from "@/lib/queries/shared";

const SEVERITY_BAR: Record<FindingSeverity, string> = {
  crit: "bg-sev-critical",
  high: "bg-sev-high",
  med: "bg-sev-medium",
  low: "bg-sev-low",
};

/** Achados do run, cada um entra uma vez, em sequência. */
export function FindingsLive({ findings }: { findings: RunFindingItem[] }) {
  return (
    <AnimatedList as="ul" className="divide-y divide-void-700 frame">
      {findings.map((finding) => (
        <Link
          key={finding.id}
          href={`/findings/${finding.id}` as Route}
          className="group flex items-center gap-3 px-4 py-2.5 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot"
        >
          <span
            aria-hidden="true"
            className={`h-8 w-[3px] shrink-0 ${SEVERITY_BAR[finding.severity]}`}
          />
          <SeverityBadge severity={finding.severity} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-medium text-alabaster-100">
              {finding.title}
            </span>
            <span className="block truncate font-mono text-micro text-alabaster-400">
              {finding.endpoint}
            </span>
          </span>
          <Icon
            name="arrow-right"
            className="size-3.5 shrink-0 text-alabaster-400 transition-transform duration-(--motion-dur-2) ease-smooth group-hover-fine:translate-x-0.5"
          />
        </Link>
      ))}
    </AnimatedList>
  );
}
