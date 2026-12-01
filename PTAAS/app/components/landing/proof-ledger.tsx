"use client";

import { memo, useEffect, useRef, type ReactNode } from "react";
import { motion, useMotionValueEvent, useTransform, type MotionValue } from "motion/react";

/**
 * O .md da prova a ser impresso pelo scroll, em três blocos alinhados com as
 * etapas: posse (TXT) → superfície (varredura das rotas) → prova (pedido,
 * resposta, hash que resolve e sela). Cada linha já ocupa o seu lugar (CLS 0)
 * e só ganha clip-path; varredura em transform; hash e selo escritos no DOM
 * por ref, sem re-render por frame. Reduced-motion: documento final.
 */

const HASH = "6f02c1a8e3b9d036";
const HEX = "0123456789abcdef";
const SPAN = {
  posse: [0.02, 0.3],
  scan: [0.36, 0.62],
  prova: [0.68, 0.84],
  hash: [0.84, 0.94],
  seal: 0.95,
} as const;

const ROUTES = [
  { path: "GET  /v1/tenants/{id}/ledger", hit: true },
  { path: "POST /v1/pix/debit", hit: true },
  { path: "POST /api/session/exchange", hit: false },
  { path: "GET  /busca?q=", hit: false },
] as const;

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Linha impressa da esquerda entre `from` e `to` do progresso. */
function Line({
  p,
  from,
  to,
  reduced,
  className = "",
  children,
}: {
  p: MotionValue<number>;
  from: number;
  to: number;
  reduced: boolean;
  className?: string;
  children: ReactNode;
}) {
  const clipPath = useTransform(p, (v) => `inset(0 ${(100 - clamp01((v - from) / (to - from)) * 100).toFixed(2)}% 0 0)`);
  return (
    <motion.p className={`ledger-line ${className}`} style={{ clipPath: reduced ? "none" : clipPath }}>
      {children}
    </motion.p>
  );
}

/** Divide [a,b] em `n` fatias iguais; devolve a fatia `i`. */
function slice([a, b]: readonly [number, number], n: number, i: number): [number, number] {
  const w = (b - a) / n;
  return [a + w * i, a + w * (i + 1)];
}

/** Texto do hash para um progresso local 0..1: trava da esquerda, o resto gira. */
function hashAt(t: number): string {
  if (t >= 1) return HASH;
  const locked = Math.floor(t * HASH.length);
  const seed = Math.floor(t * 240);
  let out = HASH.slice(0, locked);
  for (let i = locked; i < HASH.length; i++) out += HEX[(i * 7 + seed * 13 + ((seed * i) % 5)) % 16];
  return out;
}

/** Nunca re-renderiza: o texto vem do SSR (final) e depois só por ref. */
const HashText = memo(function HashText({ p, reduced }: { p: MotionValue<number>; reduced: boolean }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const write = (v: number) => {
    const el = ref.current;
    if (!el) return;
    const next = reduced ? HASH : hashAt(clamp01((v - SPAN.hash[0]) / (SPAN.hash[1] - SPAN.hash[0])));
    if (el.textContent !== next) el.textContent = next;
    el.dataset.locked = next === HASH ? "true" : "false";
  };
  useMotionValueEvent(p, "change", write);
  useEffect(() => {
    write(p.get());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);
  return (
    <span ref={ref} className="ledger-hash" data-locked="true">
      {HASH}
    </span>
  );
});

export function ProofLedger({
  p,
  step,
  reduced,
}: {
  p: MotionValue<number>;
  step: number;
  reduced: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scanY = useTransform(p, (v) => `${(clamp01((v - SPAN.scan[0]) / (SPAN.scan[1] - SPAN.scan[0])) * 100).toFixed(2)}%`);
  const scanOpacity = useTransform(p, [SPAN.scan[0] - 0.02, SPAN.scan[0], SPAN.scan[1], SPAN.scan[1] + 0.02], [0, 1, 1, 0]);

  // veredito por rota e selo: atributos no DOM quando o limiar cruza
  const write = (v: number) => {
    const root = rootRef.current;
    if (!root) return;
    const scanT = clamp01((v - SPAN.scan[0]) / (SPAN.scan[1] - SPAN.scan[0]));
    root.querySelectorAll<HTMLElement>("[data-route]").forEach((el, i) => {
      const on = reduced || scanT >= (i + 0.6) / ROUTES.length ? "true" : "false";
      if (el.dataset.scanned !== on) el.dataset.scanned = on;
    });
    const sealed = reduced || v >= SPAN.seal ? "true" : "false";
    if (root.dataset.sealed !== sealed) root.dataset.sealed = sealed;
  };
  useMotionValueEvent(p, "change", write);
  useEffect(() => {
    write(p.get());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const posse = (i: number) => slice(SPAN.posse, 3, i);
  const prova = (i: number) => slice(SPAN.prova, 3, i);

  return (
    <div
      ref={rootRef}
      className="proof-ledger font-mono text-micro text-alabaster-300"
      data-sealed={reduced ? "true" : "false"}
    >
      <section className="ledger-block" data-active={reduced || step === 0 ? "true" : "false"} aria-label="Posse">
        <Line p={p} from={posse(0)[0]} to={posse(0)[1]} reduced={reduced} className="text-alabaster-100">
          $ dig TXT _profanus.loja.exemplo.com.br
        </Line>
        <Line p={p} from={posse(1)[0]} to={posse(1)[1]} reduced={reduced}>
          &quot;profanus-verify=7f3a9c21&quot;
        </Line>
        <Line p={p} from={posse(2)[0]} to={posse(2)[1]} reduced={reduced} className="text-state-verified">
          ✓ posse confirmada · pedidos liberados
        </Line>
      </section>

      <section className="ledger-block" data-active={reduced || step === 1 ? "true" : "false"} aria-label="Superfície">
        <div className="relative overflow-hidden">
          {ROUTES.map((r) => (
            <p key={r.path} className="ledger-line ledger-route" data-route data-hit={r.hit ? "true" : "false"} data-scanned={reduced ? "true" : "false"}>
              <span className="min-w-0 truncate">{r.path}</span>
              <span className="ledger-verdict">{r.hit ? "■ achado" : "· limpo"}</span>
            </p>
          ))}
          {reduced ? null : (
            <motion.span aria-hidden="true" className="ledger-scan" style={{ y: scanY, opacity: scanOpacity }} />
          )}
        </div>
      </section>

      <section className="ledger-block" data-active={reduced || step === 2 ? "true" : "false"} aria-label="Prova">
        <Line p={p} from={prova(0)[0]} to={prova(0)[1]} reduced={reduced} className="text-alabaster-100">
          &gt; GET /v1/tenants/ten_99281a/ledger
        </Line>
        <Line p={p} from={prova(1)[0]} to={prova(1)[1]} reduced={reduced}>
          &nbsp;&nbsp;sessão de usr_01 @ ten_0011b
        </Line>
        <Line p={p} from={prova(2)[0]} to={prova(2)[1]} reduced={reduced}>
          &lt; 200 OK · &quot;balance_brl&quot;: &quot;48210.50&quot;
        </Line>
        <Line p={p} from={SPAN.prova[1] - 0.02} to={SPAN.hash[0] + 0.02} reduced={reduced} className="ledger-sealrow">
          <span>
            sha256:<HashText p={p} reduced={reduced} />…
          </span>
          <span className="ledger-seal">selado</span>
        </Line>
      </section>
    </div>
  );
}
