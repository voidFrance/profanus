"use client";

import Link from "next/link";
import { useState } from "react";

const PLANS = [
  {
    code: "essencial",
    name: "Essencial",
    price: "1.900",
    pitch: "Uma superfície pequena e conhecida, verificada toda semana.",
    stats: [
      ["Alvos", "5"],
      ["Varredura", "semanal"],
    ],
    tags: ["Evidência por 90 dias", "Relatório .md por varredura"],
    cta: "Falar com vendas",
  },
  {
    code: "continuo",
    name: "Contínuo",
    price: "4.900",
    pitch: "Para quem publica todo dia: a verificação acompanha o deploy.",
    stats: [
      ["Alvos", "25"],
      ["Varredura", "diária"],
    ],
    tags: ["Evidência por 180 dias", "Alerta imediato em crítico"],
    cta: "Começar",
  },
  {
    code: "operado",
    name: "Operado",
    price: "9.800",
    pitch: "Uma pessoa do nosso time revisa os críticos e acompanha a correção.",
    stats: [
      ["Alvos", "100"],
      ["Varredura", "a cada 6 h"],
    ],
    tags: ["Evidência por 365 dias", "Bloqueio ativo no seu edge"],
    cta: "Falar com vendas",
  },
] as const;

/** Planos: nomes grandes à esquerda; o escolhido abre o detalhe ao lado. */
export function Plans() {
  const [selected, setSelected] = useState(1);
  const plan = PLANS[selected] ?? PLANS[1];

  return (
    <section id="planos" aria-labelledby="planos-title" className="landing-section border-t border-void-700/60 px-5 sm:px-6">
      <div className="mx-auto max-w-[1180px]">
        <h2
          id="planos-title"
          className="font-display text-[clamp(2.4rem,5.4vw,4.5rem)] font-semibold leading-[1] tracking-[-0.05em] text-alabaster-100"
        >
          Escolha um plano.
          <br />
          <span className="text-alabaster-400">Todo preço está aqui.</span>
        </h2>

        <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-12">
          <div role="radiogroup" aria-label="Planos" className="flex flex-col gap-1">
            {PLANS.map((item, i) => {
              const active = i === selected;
              return (
                <button
                  key={item.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelected(i)}
                  className={`flex items-center gap-5 px-5 py-5 text-left transition-colors duration-(--motion-dur-2) ease-out ${
                    active ? "bg-void-900" : "hover-fine:bg-void-900/60"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-12 shrink-0 place-items-center text-[20px] font-semibold ${active ? "bg-ember text-on-ember" : "bg-void-850 text-ember"}`}
                  >
                    {item.name.charAt(0)}
                  </span>
                  <span>
                    <span
                      className={`block font-display text-[clamp(1.9rem,3.4vw,2.9rem)] font-semibold leading-none tracking-[-0.04em] ${active ? "text-alabaster-100" : "text-alabaster-400"}`}
                    >
                      {item.name}
                    </span>
                    <span className="mt-2 block font-mono text-[14px] text-alabaster-300">
                      <span className="text-ember">R$</span>
                      {item.price} por mês
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div key={plan.code} className="swap-char-in w-full">
            <div className="grid grid-cols-2 gap-2">
              {plan.stats.map(([label, value]) => (
                <div key={label} className="bg-void-900 p-5">
                  <span className="text-[14px] text-alabaster-400">{label}</span>
                  <span className="mt-2 block font-display text-[clamp(2.4rem,4.6vw,3.75rem)] font-semibold leading-none tracking-[-0.05em] text-alabaster-100">
                    {value}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-display text-[clamp(2.6rem,5vw,4rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums text-alabaster-100">
                <span className="text-ember">R$</span>
                {plan.price}
              </span>
              <span className="text-[14px] text-alabaster-400">por mês, sem impostos</span>
            </p>
            <p className="mt-4 max-w-[46ch] text-[17px] leading-relaxed text-alabaster-100">{plan.pitch}</p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {plan.tags.map((tag) => (
                <li key={tag} className="border border-void-600 px-3 py-2 text-[14px] text-alabaster-300">
                  {tag}
                </li>
              ))}
            </ul>
            <Link
              href="/registro"
              className="clip-slant mt-8 inline-flex h-12 items-center bg-alabaster-100 px-9 text-[15px] font-medium text-void-950 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-ember hover-fine:text-on-ember"
            >
              {plan.cta}
            </Link>
          </div>
        </div>

        <p className="mt-8 text-[13px] text-alabaster-400">
          Valores em reais, por mês, sem impostos. O contrato define os alvos, a janela de resposta e o SLA.
        </p>
      </div>
    </section>
  );
}
