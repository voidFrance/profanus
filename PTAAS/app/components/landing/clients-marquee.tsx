"use client";

import { CLIENTS, type Client } from "@/components/landing/clients";
import { SplitWords } from "@/components/landing/motion-kit";

/**
 * "Quem acreditou primeiro": faixa pequena com os logos das empresas que
 * abriram a superfície ao Profanus. Carrossel infinito (CSS transform) que
 * pausa no hover; em cada logo, no hover: cor (crossfade de opacidade), um
 * anel vetorial em brasa que se desenha à volta e um selo ✓ de verificado.
 * Reduced-motion: fileira parada. Cópias repetidas ficam aria-hidden.
 */

function ClientTile({ client, hidden }: { client: Client; hidden: boolean }) {
  return (
    <li className="client-tile shrink-0" aria-hidden={hidden || undefined}>
      <a
        href={client.url}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={hidden ? -1 : undefined}
        className="lg-pane group flex items-center gap-3 rounded-sm border border-border-hairline py-2 pl-2 pr-5 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
        aria-label={`${client.name}, ${client.about} (abre o site)`}
      >
        <span aria-hidden="true" className="lg-sheen" />
        <span className="relative block size-11 shrink-0">
          {/* logo: versão apagada por baixo, versão a cores por cima */}
          <img
            src={client.logo}
            alt=""
            width={44}
            height={44}
            loading="lazy"
            decoding="async"
            className="absolute inset-[3px] size-[38px] rounded-[10px] object-cover opacity-55 grayscale"
          />
          <img
            src={client.logo}
            alt=""
            width={44}
            height={44}
            loading="lazy"
            decoding="async"
            className="client-color absolute inset-[3px] size-[38px] rounded-[10px] object-cover"
          />
          {/* anel vetorial que se desenha no hover */}
          <svg aria-hidden="true" viewBox="0 0 44 44" className="client-ring absolute inset-0 size-11">
            <rect x="1" y="1" width="42" height="42" rx="12" pathLength={1} fill="none" stroke="var(--color-ember)" strokeWidth="1.5" />
          </svg>
          {/* selo de verificado */}
          <svg aria-hidden="true" viewBox="0 0 16 16" className="client-badge absolute -bottom-1 -right-1 size-[18px]">
            <circle cx="8" cy="8" r="7.2" fill="var(--color-state-verified)" stroke="var(--color-void-950)" strokeWidth="1.6" />
            <path d="M5 8.2l2 2l4 -4.4" pathLength={1} fill="none" stroke="var(--color-void-950)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="client-name flex flex-col leading-tight">
          <span className="text-[14px] font-medium text-alabaster-300 underline-offset-4 transition-colors duration-(--motion-dur-2) group-hover:text-alabaster-100 group-hover-fine:underline group-hover-fine:decoration-1">
            {client.name}
            <span aria-hidden="true" className="ml-1.5 text-ember">↗</span>
          </span>
          <span className="text-[11.5px] text-alabaster-400">{client.about}</span>
        </span>
      </a>
    </li>
  );
}

export function ClientsMarquee() {
  // 3 cópias para a faixa nunca ficar com buraco em ecrãs largos
  const loops = [0, 1, 2];
  return (
    <section
      aria-labelledby="clients-title"
      className="relative border-y border-void-700/60 px-5 py-14 sm:px-6"
    >
      <div className="mx-auto grid max-w-[1180px] items-center gap-8 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-12">
        <div>
          <h2 id="clients-title" className="type-display text-[1.6rem] leading-[1.05] text-alabaster-100">
            <SplitWords
              segments={[
                { text: "Quem acreditou primeiro." },
                { text: "E abriu a superfície para nós.", className: "type-whisper text-ember-hot" },
              ]}
              lineBreaks
            />
          </h2>
          <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-alabaster-400">
            Empresas que autorizaram as primeiras varreduras do Profanus e receberam cada achado com prova.
          </p>
        </div>

        <div className="relative">
          <div aria-hidden="true" className="clients-light">
            <span />
            <span />
            <span />
          </div>
        <div className="clients-viewport relative z-10 overflow-hidden py-6">
          <div className="clients-track flex w-max gap-4">
            {loops.map((loop) => (
              <ul
                key={loop}
                aria-label={loop === 0 ? "Empresas" : undefined}
                aria-hidden={loop === 0 ? undefined : true}
                className="flex shrink-0 gap-4"
              >
                {CLIENTS.map((client) => (
                  <ClientTile key={`${loop}-${client.name}`} client={client} hidden={loop !== 0} />
                ))}
              </ul>
            ))}
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
