import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ConsoleFx } from "@/components/fx/console-fx";
import { TableFx } from "@/components/fx/table-fx";
import { Guardian } from "@/components/guardian/guardian";
import { getSession } from "@/lib/auth";
import { ConsoleNav } from "./_components/console-nav";
import { ViewModeProvider } from "@/components/ui/view-mode";

/**
 * Casca do console: barra lateral (>=1024px) ou barra superior, conteúdo com
 * largura máxima de leitura, e o Guardião acoplado ao rodapé da barra lateral
 * (flutuante abaixo de 1024px). A sessão continua a ser exigida aqui.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <div className="relative isolate min-h-dvh bg-bg text-fg">
      {/* Luz de topo, parada: profundidade sem competir com o conteúdo. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(60%_100%_at_60%_0%,color-mix(in_srgb,var(--color-ember)_6%,transparent),transparent_70%)]"
      />

      <ConsoleNav orgName={session.orgName} />

      <main id="conteudo" className="px-4 pb-28 pt-[96px] sm:px-6 lg:pb-20 lg:pl-[288px] lg:pr-10 lg:pt-10">
        <div className="mx-auto w-full max-w-[1180px]">
          <ViewModeProvider>{children}</ViewModeProvider>
        </div>
      </main>

      <Guardian layout="console" />
      <ConsoleFx />
      <TableFx />
    </div>
  );
}
