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
    <div className="grain relative isolate min-h-dvh bg-void-950 text-alabaster-100">
      <BranchedMenu orgName={session.orgName} />

      <div className="lg:pl-[240px]">
        <main
          id="conteudo"
          className="mx-auto min-h-dvh w-full max-w-[1280px] border-x border-void-700 px-4 pb-[52px] pt-12 sm:px-6 lg:px-8 lg:pt-8"
        >
          <ViewModeProvider>{children}</ViewModeProvider>
        </main>
      </div>

      <ConsoleFx />
      <TableFx />
    </div>
  );
}
