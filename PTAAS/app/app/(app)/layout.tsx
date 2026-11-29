import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ConsoleFx } from "@/components/fx/console-fx";
import { TableFx } from "@/components/fx/table-fx";
import { getSession } from "@/lib/auth";
import { ConsoleNav } from "./_components/console-nav";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <div className="relative isolate min-h-dvh bg-void-950 text-alabaster-100">
      <ConsoleNav orgName={session.orgName} />

      <main
        id="conteudo"
        className="mx-auto w-full max-w-[1180px] px-4 pb-20 pt-[100px] sm:px-6"
      >
        {children}
      </main>

      <ConsoleFx />
      <TableFx />
    </div>
  );
}
