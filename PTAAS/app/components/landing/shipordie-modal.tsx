"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import SplitFlapText from "@/components/fx/split-flap/SplitFlapText";
import { SpecularEdge } from "@/components/fx/specular-edge";
import { Icon } from "@/components/ui/icon";

const STORAGE_KEY = "profanus:shipordie-modal:v1";
const COUPON = "SHIPORDIE";

export function ShipOrDieModal() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY) === "1") return;
    } catch {
      // sessionStorage pode estar indisponível em modo restrito
    }
    const timer = window.setTimeout(() => setOpen(true), 450);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const dismiss = () => {
    setOpen(false);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignore
    }
  };

  const copyCoupon = async () => {
    try {
      await navigator.clipboard.writeText(COUPON);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="shipordie-title"
          aria-describedby="shipordie-desc"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 320, damping: 28, mass: 0.9 }}
            className="relative w-full max-w-lg overflow-hidden border border-ember/60 bg-void-950 p-6 shadow-2xl sm:p-8"
          >
            {/* Luz sutil de topo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ember to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-ember/15 blur-3xl"
            />

            <button
              type="button"
              onClick={dismiss}
              aria-label="Fechar aviso do cupom"
              className="absolute right-4 top-4 flex size-9 items-center justify-center border border-void-700 bg-void-900/80 text-alabaster-400 transition-colors hover-fine:border-alabaster-400 hover-fine:text-alabaster-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember"
            >
              <Icon name="x" className="size-4" />
            </button>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex flex-col items-center text-center"
            >
              <span className="inline-flex items-center gap-2 border border-ember/50 bg-ember-wash px-3 py-1 font-mono text-micro uppercase tracking-wider text-alabaster-100">
                <span aria-hidden="true" className="size-1.5 animate-pulse bg-ember" />
                Válido até amanhã · 26/12
              </span>

              <h2
                id="shipordie-title"
                className="mt-5 font-display text-h2 font-bold uppercase leading-tight text-alabaster-100"
              >
                25% OFF em todos os planos
              </h2>

              <p
                id="shipordie-desc"
                className="mt-2 max-w-[38ch] text-body text-alabaster-300"
              >
                Aplique o cupom no checkout Pix e rode seu pentest com prova real por achado antes que o código expire.
              </p>

              {/* Placar mecânico SplitFlapText (React Bits) */}
              <div
                className="mt-6 flex w-full justify-center overflow-x-auto border border-void-700 bg-void-900/90 px-3 py-4"
                aria-label={`Cupom ${COUPON}`}
              >
                <SplitFlapText
                  text={COUPON}
                  flipDuration={0.34}
                  stagger={0.06}
                  flipsPerChar={5}
                  charset="alpha"
                  tileColor="#111113"
                  textColor="#f5f5f4"
                  tileRadius={4}
                  gap={4}
                  fontSize="clamp(1.25rem, 4.6vw, 2rem)"
                  align="center"
                  intro
                  loop={false}
                />
              </div>

              <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => void copyCoupon()}
                  className="relative flex h-11 flex-1 items-center justify-center gap-2 overflow-hidden border border-ember bg-ember px-4 font-mono text-micro font-semibold uppercase tracking-wide text-alabaster-100 transition-colors hover-fine:bg-ember-hot focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
                >
                  <SpecularEdge intensity={0.9} idleIntensity={0.35} />
                  <Icon name={copied ? "check" : "copy"} className="relative z-10 size-4" />
                  <span className="relative z-10">{copied ? "Cupom copiado" : `Copiar ${COUPON}`}</span>
                </motion.button>

                <Link
                  href="/precos"
                  onClick={dismiss}
                  className="flex h-11 flex-1 items-center justify-center gap-2 border border-line-ui bg-void-900 px-4 font-mono text-micro font-medium uppercase tracking-wide text-alabaster-100 transition-colors hover-fine:border-alabaster-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
                >
                  Ver planos
                  <Icon name="arrow-right" className="size-4" />
                </Link>
              </div>

              <button
                type="button"
                onClick={dismiss}
                className="mt-4 font-mono text-micro text-alabaster-400 underline-offset-4 transition-colors hover-fine:text-alabaster-100 hover-fine:underline"
              >
                Continuar sem usar agora
              </button>
            </motion.div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
