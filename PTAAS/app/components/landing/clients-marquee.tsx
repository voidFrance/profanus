import { CLIENTS } from "@/components/landing/clients";

/**
 * Organizações que autorizaram as primeiras varreduras (lista e autorização
 * de uso de marca em `clients.ts`, mantidas pelo dono do projecto).
 *
 * Faixa parada, sem carrossel: logos a cinzento que ganham cor no hover/foco.
 * Em mobile a fila rola na horizontal dentro do próprio contentor.
 */
export function ClientsMarquee() {
  return (
    <section id="clientes" aria-labelledby="clientes-title" className="border-y border-border bg-surface/40">
      <div className="wrap flex flex-col gap-5 py-8 lg:flex-row lg:items-center lg:gap-10">
        <h2 id="clientes-title" className="shrink-0 text-[14px] leading-snug text-fg-3 lg:max-w-[15rem]">
          Organizações que autorizaram as primeiras varreduras
        </h2>
        <ul className="scroll-row -mx-4 flex gap-2 px-4 lg:mx-0 lg:flex-1 lg:flex-wrap lg:justify-between lg:px-0">
          {CLIENTS.map((client) => (
            <li key={client.name} className="shrink-0">
              <a
                href={client.url}
                target="_blank"
                rel="noopener noreferrer"
                title={client.about}
                className="client-chip group relative flex h-12 items-center gap-2.5 rounded-lg px-2.5 pr-3.5 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <img
                  src={client.logo}
                  alt=""
                  width={28}
                  height={28}
                  loading="lazy"
                  decoding="async"
                  className="client-logo size-7 rounded-md object-cover"
                />
                <span className="text-[14px] font-medium text-fg-2 transition-colors duration-(--motion-dur-2) group-hover:text-fg">
                  {client.name}
                </span>
                <span className="sr-only">, {client.about} (abre o site em nova aba)</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
