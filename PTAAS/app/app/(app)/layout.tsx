import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ConsoleFx } from "@/components/fx/console-fx";
import { TableFx } from "@/components/fx/table-fx";
import { getSession } from "@/lib/auth";
import { ViewModeProvider } from "@/components/ui/view-mode";
import { BranchedMenu } from "./_components/branched-menu";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <div className="grain relative isolate min-h-dvh bg-void-950 font-text text-alabaster-100">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-(--z-modal) focus:border focus:border-line-ui focus:bg-void-900 focus:px-4 focus:py-3 focus:font-mono focus:text-body focus:text-alabaster-100 focus:outline focus:outline-2 focus:outline-ember"
      >
        Pular para o conteúdo
      </a>
      <ViewModeProvider>
        <BranchedMenu orgName={session.orgName} />
        <div className="lg:pl-[240px]">
          <main
            id="conteudo"
            tabIndex={-1}
            className="mx-auto min-h-dvh w-full max-w-[1280px] border-x border-void-700 px-4 pb-[52px] pt-12 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember sm:px-6 lg:px-8 lg:pt-8"
          >
            {children}
          </main>
        </div>
      </ViewModeProvider>

      <ConsoleFx />
      <TableFx />
    </div>
  );
}
