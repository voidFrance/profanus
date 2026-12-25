import "../(app)/workspace.css";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { isAdminUser } from "@/lib/admin";
import { isAdminIpAllowed, resolveAdminClientIp } from "@/lib/admin-ip";
import { getSession } from "@/lib/auth";
import { AdminConsole } from "./_components/admin-console";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Painel de operação",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const reqHeaders = await headers();
  if (!isAdminIpAllowed(resolveAdminClientIp(reqHeaders))) {
    notFound();
  }
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  if (!(await isAdminUser(session.userId))) {
    notFound();
  }

  return (
    <div className="pf-workspace relative isolate min-h-dvh bg-void-950 font-text text-alabaster-100">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-(--z-modal) focus:border focus:border-line-ui focus:bg-void-900 focus:px-4 focus:py-3 focus:font-mono focus:text-body focus:text-alabaster-100 focus:outline focus:outline-2 focus:outline-ember"
      >
        Pular para o conteúdo
      </a>
      <main
        id="conteudo"
        tabIndex={-1}
        className="mx-auto min-h-dvh w-full min-w-0 max-w-[1280px] px-5 py-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember sm:px-6 sm:py-8 lg:px-8"
      >
        <AdminConsole />
      </main>
    </div>
  );
}
