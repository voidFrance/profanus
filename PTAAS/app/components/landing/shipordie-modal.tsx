"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import SplitFlapText from "@/components/fx/split-flap/SplitFlapText";
import { SpecularEdge } from "@/components/fx/specular-edge";
import { Icon } from "@/components/ui/icon";

const STORAGE_KEY = "profanus:shipordie-modal:v2";
const COUPON = "SHIPORDIE";

export function ShipOrDieModal() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY) === "1") return;
    } catch {
      // sessionStorage pode estar indisponível em modo restrito
    }
    const timer = window.setTimeout(() => setOpen(true), 350);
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

  if (!mounted) return null;

  return createPortal(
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
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            backgroundColor: "rgba(0, 0, 0, 0.84)",
          }}
          className="flex items-center justify-center p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ type: "spring", stiffness: 360, damping: 30, mass: 0.85 }}
            style={{ backgroundColor: "#0c0c0e" }}
            className="relative w-full max-w-lg overflow-hidden border border-[#ff2e43]/70 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.85)] sm:p-8"
          >
            {/* Luz sutil de topo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#ff2e43] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 left-1/2 h-40 w-80 -translate-x-1/2 rounded-full bg-[#ff2e43]/20 blur-3xl"
            />

            <button
              type="button"
              onClick={dismiss}
              aria-label="Fechar aviso do cupom"
              className="absolute right-3 top-3 z-20 flex size-8 items-center justify-center border border-[#2a2a30] bg-[#16161a] text-[#a1a1aa] transition-colors hover:border-white hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff2e43] sm:right-4 sm:top-4 sm:size-9"
            >
              <Icon name="x" className="size-4" />
            </button>

            <div className="relative z-10 flex flex-col items-center pt-5 text-center sm:pt-0">
              <span className="inline-flex items-center gap-2 border border-[#ff2e43]/60 bg-[#ff2e43]/15 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-white">
                <span aria-hidden="true" className="size-1.5 animate-pulse bg-[#ff2e43]" />
                Válido até amanhã · 26/12
              </span>

              <h2
                id="shipordie-title"
                className="mt-5 font-display text-[1.75rem] font-bold uppercase leading-tight text-white sm:text-[2.1rem]"
              >
                25% OFF em todos os planos
              </h2>

              <p
                id="shipordie-desc"
                className="mt-2 max-w-[40ch] text-sm leading-relaxed text-[#d4d4d8]"
              >
                Aplique o cupom no checkout Pix e rode seu pentest com prova real por achado antes que o código expire.
              </p>

              {/* Placar mecânico SplitFlapText (React Bits) */}
              <div
                className="mt-6 flex w-full justify-center overflow-x-auto border border-[#27272a] bg-[#121215] px-3 py-4"
                aria-label={`Cupom ${COUPON}`}
              >
                <SplitFlapText
                  text={COUPON}
                  padTo={9}
                  flipDuration={0.28}
                  stagger={0.045}
                  flipsPerChar={3}
                  charset="alpha"
                  tileColor="#1d1d22"
                  textColor="#ffffff"
                  tileRadius={4}
                  gap={4}
                  glare={0.22}
                  fontSize="clamp(1.2rem, 4.8vw, 1.9rem)"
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
                  className="relative flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 overflow-hidden border border-[#ff2e43] bg-[#ff2e43] px-4 py-3 font-mono text-xs font-semibold uppercase tracking-wide text-white transition-colors hover:bg-[#ff4255] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff2e43] sm:w-auto sm:flex-1"
                >
                  <SpecularEdge intensity={0.85} idleIntensity={0.3} />
                  <Icon name={copied ? "check" : "copy"} className="relative z-10 size-4" />
                  <span className="relative z-10">{copied ? "Cupom copiado" : `Copiar ${COUPON}`}</span>
                </motion.button>

                <Link
                  href="/precos"
                  onClick={dismiss}
                  className="flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 border border-[#3f3f46] bg-[#16161a] px-4 py-3 font-mono text-xs font-medium uppercase tracking-wide text-white transition-colors hover:border-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff2e43] sm:w-auto sm:flex-1"
                >
                  Ver planos
                  <Icon name="arrow-right" className="size-4" />
                </Link>
              </div>

              <button
                type="button"
                onClick={dismiss}
                className="mt-4 font-mono text-xs text-[#a1a1aa] underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                Continuar sem usar agora
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
