import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ConsoleFx } from "@/components/fx/console-fx";
import { TableFx } from "@/components/fx/table-fx";
import { getSession } from "@/lib/auth";
import { ConsoleNav } from "./_components/console-nav";
import { ConsoleStatus } from "./_components/console-status";
import { ViewModeProvider } from "@/components/ui/view-mode";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <div className="grain relative isolate min-h-dvh bg-void-950 text-alabaster-100">
      <ConsoleNav orgName={session.orgName} />

      <main
        id="conteudo"
        className="mx-auto min-h-[calc(100dvh-48px)] w-full max-w-[1280px] border-x border-void-700 px-4 pb-[52px] pt-[84px] sm:px-6 lg:px-8"
      >
        <ViewModeProvider>{children}</ViewModeProvider>
      </main>

      <ConsoleStatus orgName={session.orgName} />

      <ConsoleFx />
      <TableFx />
    </div>
  );
}
