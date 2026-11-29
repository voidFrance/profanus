import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ConsoleFx } from "@/components/fx/console-fx";
import { TableFx } from "@/components/fx/table-fx";
import { getSession } from "@/lib/auth";
import { ConsoleNav } from "./_components/console-nav";
import { ViewModeProvider } from "@/components/ui/view-mode";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <div className="relative isolate min-h-dvh bg-void-950 text-alabaster-100">
      {/* Luz de topo, parada: dá profundidade ao void sem competir com o conteúdo. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[520px]"
        style={{
          background:
            "radial-gradient(70% 100% at 50% 0%, color-mix(in srgb, var(--color-ember) 5%, transparent), transparent 70%)",
        }}
      />

      {/* Calor a subir da base: mesma luz física do topo, sem loop. */}
      <div
        aria-hidden="true"
        className="surface-heat pointer-events-none fixed inset-x-0 bottom-0 -z-10 h-[420px]"
      />

      <ConsoleNav orgName={session.orgName} />

      <main
        id="conteudo"
        className="mx-auto w-full max-w-[1180px] px-4 pb-20 pt-[100px] sm:px-6"
      >
        <ViewModeProvider>{children}</ViewModeProvider>
      </main>

      <ConsoleFx />
      <TableFx />
    </div>
  );
}
