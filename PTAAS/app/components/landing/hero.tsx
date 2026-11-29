"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GuardianHalo } from "@/components/guardian/guardian-halo";
import { GuardianSprite } from "@/components/guardian/guardian-sprite";
import { openGuardian } from "@/components/guardian/guardian";

const FACTS = [
  { title: "Posse antes de tudo", body: "Registro DNS TXT ou arquivo em /.well-known. Sem posse, nenhum pedido sai." },
  { title: "Somente leitura", body: "Testes com taxa limitada; nada que precise de efeito colateral." },
  { title: "Prova selada", body: "Pedido, resposta, impacto e correção, com hash SHA‑256." },
] as const;

/**
 * Herói: a promessa em display largo à esquerda; à direita o Guardião (atlas
 * do dono, pose "apresentar") a apontar para o título, num halo de varredura
 * com uma coluna de luz vermelha. É o único momento orquestrado da página:
 * o halo desenha-se e o Guardião acende uma vez.
 *
 * Enquanto o palco está à vista, marca <html data-guardian-hero="visible">
 * para o lançador flutuante esperar fora do ecrã, e pausa o halo quando sai.
 */
export function Hero() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);
  const [hover, setHover] = useState(false);

  useEffect(() => {
    const el = stageRef.current;
    const root = document.documentElement;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting);
        setInView(visible);
        root.dataset.guardianHero = visible ? "visible" : "hidden";
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete root.dataset.guardianHero;
    };
  }, []);

  return (
    <section id="inicio" aria-labelledby="hero-title" className="hero relative isolate overflow-hidden">
      <div aria-hidden="true" className="hero-grid grid-marks pointer-events-none absolute inset-0 -z-10" />

      <div className="wrap grid items-end gap-6 pb-14 pt-28 sm:pt-32 lg:grid-cols-[1.12fr_1fr] lg:gap-4 lg:pb-20 lg:pt-36">
        <div className="relative z-10 lg:pb-10">
          <h1
            id="hero-title"
            className="type-wide text-balance text-[length:clamp(2.35rem,5.3vw,4.85rem)] text-fg"
          >
            <span className="block">Pentest que</span>
            <span className="block">prova cada</span>
            <span className="block">achado.</span>
          </h1>
          <p className="mt-6 max-w-[34rem] text-pretty text-[16.5px] leading-relaxed text-fg-2 sm:text-[17px]">
            Testes autorizados à superfície HTTP dos seus domínios e IPs públicos. Cada achado chega
            com o pedido, a resposta, o impacto, a correção e um hash que sela a evidência.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/registro"
              className="btn btn-primary glare inline-flex h-12 items-center rounded-md border border-ember bg-ember px-6 text-[15px] font-medium text-on-ember transition-transform duration-(--motion-dur-hover) hover-fine:-translate-y-px active:translate-y-0"
            >
              Pedir varredura
            </Link>
            <Link
              href="/#exemplo"
              className="btn btn-outline inline-flex h-12 items-center rounded-md border border-border-strong px-5 text-[15px] font-medium text-fg transition-colors duration-(--motion-dur-2) hover-fine:border-fg-3"
            >
              Ver um achado de exemplo
            </Link>
          </div>
        </div>

        <div
          ref={stageRef}
          data-paused={inView ? "false" : "true"}
          className="hero-stage relative mx-auto h-[300px] w-full max-w-[460px] sm:h-[380px] lg:h-[520px] lg:max-w-none"
        >
          <div aria-hidden="true" className="light-column hero-column pointer-events-none absolute -top-40 bottom-0 left-1/2 w-[240px] -translate-x-1/2 sm:w-[300px]" />
          <GuardianHalo className="hero-halo pointer-events-none absolute left-1/2 -translate-x-1/2" />
          <div aria-hidden="true" className="hero-floor pointer-events-none absolute inset-x-0 bottom-0" />
          <button
            type="button"
            onClick={openGuardian}
            onPointerEnter={() => setHover(true)}
            onPointerLeave={() => setHover(false)}
            onFocus={() => setHover(true)}
            onBlur={() => setHover(false)}
            aria-label="Abrir a ajuda do Guardião"
            className="hero-guardian group absolute bottom-0 left-1/2 -translate-x-1/2 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          >
            <span className="hero-guardian-scale block">
              <GuardianSprite size={440} pose="apresentar" expression={hover ? "alerta" : "neutro"} />
            </span>
            <span className="absolute -bottom-3 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 py-1.5 text-[12.5px] font-medium text-fg-2 transition-colors duration-(--motion-dur-2) group-hover:border-ember/60 group-hover:text-fg sm:block">
              Pergunte ao Guardião
            </span>
          </button>
        </div>
      </div>

      <div className="wrap pb-16 lg:pb-20">
        <ul className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
          {FACTS.map((fact) => (
            <li key={fact.title} className="bg-surface px-5 py-4">
              <p className="text-[14px] font-semibold text-fg">{fact.title}</p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-fg-3">{fact.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
