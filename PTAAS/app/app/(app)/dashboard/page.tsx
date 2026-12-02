import type { Route } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { normalizeRunState } from "@/lib/queries/shared";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { PrimaryLink } from "@/app/(app)/_components/actions";
import { ModeOnly, ViewModeSwitch } from "@/components/ui/view-mode";
import { loadDashboard } from "./data";
import { getFindingSeverityCounts } from "@/lib/queries/findings";
import { CeoView } from "./_components/ceo-view";
import { DevView } from "./_components/dev-view";
import { Onboarding } from "./_components/onboarding";
import { ThreatFeed, ThreatFeedSkeleton } from "@/app/(app)/_components/threat-feed";

export const metadata = { title: "Painel" };

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [data, counts] = await Promise.all([
    loadDashboard(session.orgId),
    getFindingSeverityCounts(session.orgId),
  ]);
  const runningNow =
    data.lastRun && normalizeRunState(data.lastRun.state) === "running" ? 1 : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Painel"
        description="A superfície monitorada e o que precisa de atenção agora."
        action={
          <>
            <ViewModeSwitch />
            <PrimaryLink href={"/assets?novo=1" as Route}>Novo alvo</PrimaryLink>
          </>
        }
      />

      {data.assetsTotal === 0 ? (
        <Onboarding />
      ) : (
        <>
          <ModeOnly mode="dev">
            <DevView data={data} runningNow={runningNow} targets={data.assets.slice(0, 8)} />
          </ModeOnly>
          <ModeOnly mode="ceo">
            <CeoView data={data} counts={counts} />
          </ModeOnly>
          {/* Abaixo de 1880px a calha direita não existe: o feed fecha o painel. */}
          <div className="frame frame-square mt-5 p-4 min-[1880px]:hidden">
            <Suspense fallback={<ThreatFeedSkeleton />}>
              <ThreatFeed layout="panel" />
            </Suspense>
          </div>
        </>
      )}
    </div>
  );
}
