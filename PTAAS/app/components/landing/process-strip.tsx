"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";

function Line({ children, delay, className = "" }: { children: ReactNode; delay: number; className?: string }) {
  return (
    <motion.div
      className={`rm-final ${className}`}
      initial={{ opacity: 0, x: -6 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.45, delay, ease: [0.23, 1, 0.32, 1] }}
    >
      {children}
    </motion.div>
  );
}

function Card({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <div className="clip-corner bg-void-950 p-5 text-[13px]">
      <div className="mb-3 flex items-center justify-between text-alabaster-300">
        <span>{title}</span>
        {aside ? <span className="font-mono text-alabaster-400">{aside}</span> : null}
      </div>
      {children}
    </div>
  );
}

const COLUMNS: Array<{ bg: string; text: string; statement: string; card: ReactNode }> = [
  {
    bg: "bg-void-900",
    text: "text-alabaster-100",
    statement: "Primeiro você prova que o domínio é seu.",
    card: (
      <Card title="Posse" aside="DNS">
        <Line delay={0.1} className="font-mono text-alabaster-300">
          _profanus.loja.com.br
        </Line>
        <Line delay={0.2} className="mt-1 font-mono text-alabaster-400">
          TXT &quot;prf-verify=7c1e9a&quot;
        </Line>
        <Line delay={0.45} className="mt-3 flex items-center gap-2 text-ok">
          <span aria-hidden="true">✓</span> posse confirmada
        </Line>
      </Card>
    ),
  },
  {
    bg: "bg-void-850",
    text: "text-alabaster-100",
    statement: "Depois testamos a superfície, só em leitura.",
    card: (
      <Card title="Testes" aside="4">
        {["rotas e parâmetros", "autenticação e sessão", "acesso entre organizações", "injeção"].map((test, i) => (
          <Line key={test} delay={0.1 + i * 0.12} className="mt-1.5 flex items-center gap-2 font-mono text-alabaster-300 first:mt-0">
            <span aria-hidden="true" className={i === 2 ? "text-ember-hot" : "text-ok"}>
              {i === 2 ? "✗" : "✓"}
            </span>
            {test}
          </Line>
        ))}
      </Card>
    ),
  },
  {
    bg: "bg-void-800",
    text: "text-alabaster-100",
    statement: "Cada falha vira evidência que outra pessoa reproduz.",
    card: (
      <Card title="Evidência">
        {[
          ["GET /v1/tenants/ten_99281a/ledger", "200"],
          ["saldo de outra organização", "48210.50"],
          ["chave Pix exposta", "pix_e2e"],
        ].map(([item, value], i) => (
          <Line key={item} delay={0.1 + i * 0.14} className="mt-2 grid grid-cols-[1rem_1fr] gap-x-2 first:mt-0">
            <span className="font-mono text-alabaster-400">{i + 1}</span>
            <span className="text-alabaster-100">{item}</span>
            <span />
            <span className="font-mono text-[12px] text-ember-hot">{value}</span>
          </Line>
        ))}
      </Card>
    ),
  },
  {
    bg: "bg-ember",
    text: "text-on-ember",
    statement: "E o achado chega com a prova anexada.",
    card: (
      <Card title="F-1042" aside="crítica">
        <Line delay={0.1} className="font-medium text-alabaster-100">
          Leitura de extrato de outra organização
        </Line>
        <Line delay={0.25} className="mt-2 text-alabaster-300">
          Correção: derivar a organização da sessão, nunca da rota.
        </Line>
        <Line delay={0.4} className="mt-3 font-mono text-[12px] text-ember-hot">
          sha256 anexado ao .md
        </Line>
      </Card>
    ),
  },
];

/** Faixa de ponta a ponta: quatro paradas, cada coluna mais clara, a última em brasa. */
export function ProcessStrip() {
  return (
    <section id="como-funciona" aria-labelledby="como-title" className="border-y border-void-700/60">
      <div className="grid md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((column, i) => (
          <div key={column.statement} className={`${column.bg} flex flex-col px-6 pb-12 pt-10 sm:px-8`}>
            <div className="min-h-[4.5rem]">
              {i === 0 ? (
                <h2
                  id="como-title"
                  className="font-display text-[clamp(1.6rem,2.4vw,2.1rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-alabaster-100"
                >
                  Do domínio à prova,
                  <br />
                  em quatro paradas.
                </h2>
              ) : null}
            </div>
            <div className="mt-8">{column.card}</div>
            <p
              className={`mt-8 font-display text-[clamp(1.35rem,1.9vw,1.75rem)] font-medium leading-[1.15] tracking-[-0.03em] ${column.text}`}
            >
              {column.statement}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
