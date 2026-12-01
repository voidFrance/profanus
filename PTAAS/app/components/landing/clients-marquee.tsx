import { CLIENTS, type Client } from "@/components/landing/clients";
import { SectionShell } from "@/components/landing/section-shell";
import { Reveal } from "@/components/landing/motion-primitives";

/**
 * "Quem acreditou primeiro": grade estática de células com bordas
 * partilhadas (5 → 5 colunas ≥1024, 3 <1024, 2 <640). Logos em a300
 * monocromático; cor só no hover/foco.
 */

function ClientCell({ client, className }: { client: Client; className: string }) {
  return (
    <li className={`bg-void-950 ${className}`}>
      <a
        href={client.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${client.name}, ${client.about} (abre o site)`}
        className="group flex h-full min-h-28 flex-col justify-between gap-4 p-4 outline-offset-[-2px] transition-colors duration-140 ease-smooth hover-fine:bg-void-850"
      >
        <span className="relative block size-11 shrink-0">
          <img
            src={client.logo}
            alt=""
            width={44}
            height={44}
            loading="lazy"
            decoding="async"
            className="size-11 object-cover opacity-70 grayscale transition-[filter,opacity] duration-140 ease-smooth group-hover-fine:opacity-100 group-hover-fine:grayscale-0 group-focus-visible:opacity-100 group-focus-visible:grayscale-0"
          />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate font-mono text-body font-semibold text-alabaster-300 transition-colors duration-140 ease-smooth group-hover-fine:text-alabaster-100">
            {client.name}
            <span aria-hidden="true" className="ml-1.5 inline-block text-ember-text transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]">
              ↗
            </span>
          </span>
          <span className="text-micro text-alabaster-400">{client.about}</span>
        </span>
      </a>
    </li>
  );
}

export function ClientsMarquee() {
  return (
    <SectionShell titleId="clients-title" index="02" label="Quem acreditou primeiro" className="border-t border-void-700">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-8">
        <Reveal>
          <h2 id="clients-title" className="font-display text-h2 font-bold uppercase text-alabaster-100">
            Quem acreditou primeiro.
            <span className="block text-ember-text">E abriu a superfície para nós.</span>
          </h2>
          <p className="mt-3 max-w-xs text-body text-alabaster-400">
            Empresas que autorizaram as primeiras varreduras do Profanus e receberam cada achado com prova.
          </p>
        </Reveal>
      </div>
      <ul
        aria-label="Empresas"
        className="mt-8 grid grid-cols-2 gap-px border border-void-700 bg-void-700 md:grid-cols-3 lg:grid-cols-5"
      >
        {CLIENTS.map((client, i) => (
          <ClientCell
            key={client.name}
            client={client}
            className={i === CLIENTS.length - 1 ? "col-span-2 md:col-span-2 lg:col-span-1" : ""}
          />
        ))}
      </ul>
    </SectionShell>
  );
}
