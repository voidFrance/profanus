import { StatusStrip } from "@/components/hud/status-strip";
import { SysClock } from "@/components/hud/sys-clock";

/** Barra de estado fixa: organização, hora do sistema, atalhos e resposta do servidor. */
export function ConsoleStatus({ orgName }: { orgName: string }) {
  return (
    <footer
      aria-label="Estado do console"
      className="fixed inset-x-0 bottom-0 z-40 flex h-7 items-center gap-5 overflow-hidden whitespace-nowrap border-t border-void-700 bg-void-900 px-4 text-micro font-mono font-medium uppercase text-alabaster-400 tabular-nums sm:px-6"
    >
      <span className="min-w-0 max-w-40 truncate" title={orgName}>
        {orgName}
      </span>
      <span className="hidden shrink-0 items-center gap-2 sm:flex">
        SIS_HORA <SysClock /> UTC
      </span>
      <span className="ml-auto hidden shrink-0 min-[1024px]:inline">? atalhos</span>
      <span className="ml-auto min-w-0 shrink-0 min-[1024px]:ml-0">
        <StatusStrip />
      </span>
    </footer>
  );
}
