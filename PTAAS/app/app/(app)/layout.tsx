import "./workspace.css";
import type { Route } from "next";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ConsoleFx } from "@/components/fx/console-fx";
import { TableFx } from "@/components/fx/table-fx";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/auth";
import { hasCurrentConsent } from "@/lib/consent";
import { getCreditBalance } from "@/lib/queries/credits";
import { ViewModeProvider } from "@/components/ui/view-mode";
import { BranchedMenu } from "./_components/branched-menu";
import { ThreatFeed, ThreatFeedSkeleton } from "./_components/threat-feed";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  // Termos novos (ou conta anterior à 0009): o console só abre depois do aceite.
  const consented = await withTenant(session.orgId, (tx) => hasCurrentConsent(tx, session.userId));
  if (!consented) {
    redirect("/termos?aceite=1" as Route);
  }
  // Falha do saldo não derruba o console: o menu mostra "Saldo indisponível".
  const balance = await getCreditBalance(session.orgId).catch(() => null);

  return (
    <div className="pf-workspace relative isolate min-h-dvh bg-void-950 font-text text-alabaster-100">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-(--z-modal) focus:border focus:border-line-ui focus:bg-void-900 focus:px-4 focus:py-3 focus:font-mono focus:text-body focus:text-alabaster-100 focus:outline focus:outline-2 focus:outline-ember"
      >
        Pular para o conteúdo
      </a>
      <ViewModeProvider>
        <BranchedMenu orgName={session.orgName} balance={balance} />
        <div className="lg:pl-[240px] min-[1880px]:flex">
          <main
            id="conteudo"
            tabIndex={-1}
            className="mx-auto min-h-dvh w-full min-w-0 max-w-[1280px] px-5 pb-[52px] pt-12 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember sm:px-6 lg:px-8 lg:pt-8"
          >
            {children}
          </main>
          {/* Calha direita das telas largas: leitura de ameaças, fora do fluxo do conteúdo. */}
          <aside
            aria-label="Inteligência de ameaças"
            className="sticky top-0 hidden h-dvh w-[360px] shrink-0 overflow-y-auto px-6 pb-8 pt-8 min-[1880px]:block"
          >
            <Suspense fallback={<ThreatFeedSkeleton />}>
              <ThreatFeed layout="rail" />
            </Suspense>
          </aside>
        </div>
      </ViewModeProvider>

      <ConsoleFx />
      <TableFx />
    </div>
  );
}
