"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GuardianHead } from "./guardian-sprite";
import type { GuardianExpression, GuardianPose } from "./guardian-runtime";
import {
  GUARDIAN_DISCLOSURE,
  guardianContextFor,
  type GuardianAnswer,
  type GuardianContext,
} from "./guardian-content";

/**
 * Guardião — assistente de ajuda contextual (lançador + painel não modal).
 *
 * Honestidade: não há backend de assistente. O painel mostra texto escrito à
 * mão para a rota actual (e, na landing, para a secção visível) e diz isso.
 * Não existe estado de "a carregar" porque não há pedido nenhum.
 *
 * Disposição:
 *  - `public`: lançador flutuante em baixo à direita; painel por cima dele;
 *    em mobile o painel é uma folha que ocupa a largura.
 *  - `console`: em >=1024px o lançador é um cartão no rodapé da barra lateral
 *    e o painel abre ao lado dela; abaixo disso o lançador some e o Guardião
 *    vive na barra superior do console (`GuardianTopbarButton`), com o painel
 *    a abrir por baixo dela — nunca flutua por cima de tabelas.
 *
 * Teclado: o lançador é um botão com aria-expanded; ao abrir, o foco vai para
 * o título do painel; Escape fecha e devolve o foco ao lançador.
 * Minimizar recolhe o lançador numa aba na margem (persistido no browser).
 */

export const GUARDIAN_OPEN_EVENT = "profanus:guardian-open";

/** Abre o painel do Guardião a partir de qualquer ponto da página. */
export function openGuardian() {
  window.dispatchEvent(new CustomEvent(GUARDIAN_OPEN_EVENT));
}

const STORAGE_KEY = "profanus.guardian.minimized";
const SPEAK_MS = 1400;

/**
 * Pose por secção da landing. Segue o `sectionPose` do próprio módulo
 * (hero→apresentar, posse→alerta, replay→observar, fora→duvida, cta→apontar).
 */
const SECTION_POSE: Record<string, GuardianPose> = {
  inicio: "apresentar",
  clientes: "neutro",
  "como-funciona": "alerta",
  exemplo: "observar",
  cobertura: "duvida",
  planos: "apresentar",
  perguntas: "duvida",
  pedido: "apontar",
};

function readMinimized(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMinimized(value: boolean) {
  try {
    if (value) window.localStorage.setItem(STORAGE_KEY, "1");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* armazenamento indisponível: o estado vive só nesta visita */
  }
}

/** Secção da landing que atravessa o meio do ecrã. */
function useVisibleSection(enabled: boolean): string | null {
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) {
      setSection(null);
      return;
    }
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("main section[id]"));
    if (nodes.length === 0 || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setSection(entry.target.id);
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    nodes.forEach((node) => io.observe(node));
    return () => io.disconnect();
  }, [enabled]);
  return section;
}

function Icon({ name }: { name: "close" | "minimize" | "back" | "info" }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0">
      {name === "close" ? <path d="M4 4l8 8M12 4l-8 8" {...common} /> : null}
      {name === "minimize" ? <path d="M3.5 11.5h9" {...common} /> : null}
      {name === "back" ? <path d="M10 3.5L5.5 8l4.5 4.5" {...common} /> : null}
      {name === "info" ? (
        <>
          <circle cx="8" cy="8" r="6" {...common} />
          <path d="M8 7.2v4M8 4.9v.1" {...common} />
        </>
      ) : null}
    </svg>
  );
}

export interface GuardianProps {
  layout?: "public" | "console" | undefined;
  /** Classes extra do lançador (ex.: `lg:hidden` quando a página já mostra o Guardião). */
  launcherClassName?: string | undefined;
}

export function Guardian({ layout = "public", launcherClassName = "" }: GuardianProps) {
  const pathname = usePathname() ?? "/";
  const uid = useId();
  const panelId = `${uid}-panel`;
  const titleId = `${uid}-title`;

  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [hover, setHover] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [answer, setAnswer] = useState<{ ctx: GuardianContext; item: GuardianAnswer } | null>(null);

  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const answerRef = useRef<HTMLHeadingElement | null>(null);
  const speakTimer = useRef<number | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const section = useVisibleSection(pathname === "/");
  const ctx = guardianContextFor(pathname, section);
  const shown = answer?.ctx ?? ctx;
  const stale = answer !== null && answer.ctx.id !== ctx.id;

  useEffect(() => {
    setMinimized(readMinimized());
  }, []);

  // Mudar de página fecha a resposta (o contexto deixa de ser o mesmo).
  useEffect(() => {
    setAnswer(null);
  }, [pathname]);

  useEffect(() => {
    return () => {
      if (speakTimer.current !== null) window.clearTimeout(speakTimer.current);
    };
  }, []);

  const show = useCallback(() => {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setMinimized(false);
    writeMinimized(false);
    setOpen(true);
  }, []);

  /** O foco volta ao lançador se estiver visível; senão a quem abriu o painel. */
  const restoreFocus = useCallback(() => {
    window.requestAnimationFrame(() => {
      const launcher = launcherRef.current;
      if (launcher && launcher.offsetParent !== null) launcher.focus();
      else openerRef.current?.focus();
    });
  }, []);

  const close = useCallback(
    (returnFocus: boolean) => {
      setOpen(false);
      setSpeaking(false);
      if (returnFocus) restoreFocus();
    },
    [restoreFocus],
  );

  const minimize = useCallback(() => {
    setOpen(false);
    setSpeaking(false);
    setMinimized(true);
    writeMinimized(true);
    restoreFocus();
  }, [restoreFocus]);

  useEffect(() => {
    window.addEventListener(GUARDIAN_OPEN_EVENT, show);
    return () => window.removeEventListener(GUARDIAN_OPEN_EVENT, show);
  }, [show]);

  useEffect(() => {
    if (!open) return;
    titleRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const active = document.activeElement;
      const inside =
        (active !== null && panelRef.current?.contains(active)) || active === launcherRef.current;
      if (!inside) return;
      event.stopPropagation();
      close(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  function choose(item: GuardianAnswer) {
    setAnswer({ ctx, item });
    setSpeaking(true);
    if (speakTimer.current !== null) window.clearTimeout(speakTimer.current);
    speakTimer.current = window.setTimeout(() => setSpeaking(false), SPEAK_MS);
    window.requestAnimationFrame(() => answerRef.current?.focus());
  }

  function back() {
    setAnswer(null);
    setSpeaking(false);
    window.requestAnimationFrame(() => titleRef.current?.focus());
  }

  // Estados do brief → poses/expressões do módulo do dono.
  const pose: GuardianPose = minimized
    ? "observar"
    : speaking
      ? "apontar"
      : open
        ? "apresentar"
        : pathname === "/"
          ? (SECTION_POSE[section ?? "inicio"] ?? "neutro")
          : "neutro";
  const expression: GuardianExpression = hover && !open && !speaking && !minimized ? "alerta" : "neutro";
  const consoleDock = layout === "console";

  const launcherLabel = minimized
    ? "Mostrar o Guardião"
    : open
      ? "Fechar a ajuda do Guardião"
      : `Guardião: ajuda sobre ${ctx.label}`;

  return (
    <div className="gd-widget" data-layout={layout}>
      <button
        ref={launcherRef}
        type="button"
        aria-label={launcherLabel}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close(false) : show())}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        data-minimized={minimized ? "true" : "false"}
        data-open={open ? "true" : "false"}
        className={[
          "gd-launcher group fixed z-[70] flex items-center gap-3 text-left",
          "transition-[transform,opacity] duration-(--motion-dur-3) ease-out",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
          minimized
            ? "bottom-5 right-0 size-11 justify-center rounded-l-xl rounded-r-none border border-r-0 border-border bg-surface-2 p-1.5"
            : "bottom-4 right-4 size-14 justify-center rounded-full border border-border bg-surface-2 p-[2px] shadow-[0_14px_40px_-12px_rgb(0_0_0/0.9)] hover-fine:-translate-y-0.5 sm:bottom-5 sm:right-5",
          consoleDock && !minimized
            ? "max-lg:hidden lg:bottom-4 lg:left-4 lg:right-auto lg:h-16 lg:w-[216px] lg:justify-start lg:rounded-lg lg:px-3 lg:shadow-none"
            : "",
          consoleDock && minimized ? "max-lg:hidden" : "",
          consoleDock && minimized ? "lg:left-0 lg:right-auto lg:rounded-l-none lg:rounded-r-xl lg:border-l-0 lg:border-r" : "",
          launcherClassName,
        ].join(" ")}
      >
        <GuardianHead
          diameter={minimized ? 34 : consoleDock ? 44 : 50}
          pose={pose}
          expression={expression}
        />
        {consoleDock && !minimized ? (
          <span className="hidden min-w-0 lg:block">
            <span className="block text-[13px] font-medium text-fg">Guardião</span>
            <span className="block truncate text-[12px] text-fg-3">Ajuda: {ctx.label}</span>
          </span>
        ) : null}
      </button>

      <section
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        inert={!open}
        data-open={open ? "true" : "false"}
        className={[
          "gd-panel fixed z-[71] flex max-h-[min(560px,calc(100dvh-112px))] flex-col overflow-hidden",
          "rounded-xl border border-border bg-surface-2 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.95)]",
          consoleDock
            ? "inset-x-3 top-[76px] sm:inset-x-auto sm:right-6 sm:w-[380px] lg:bottom-4 lg:left-[264px] lg:right-auto lg:top-auto"
            : "inset-x-3 bottom-[84px] sm:inset-x-auto sm:right-5 sm:w-[380px] sm:bottom-[92px]",
          // Abrir: visível já (para o foco entrar). Fechar: some só depois do fade.
          "duration-(--motion-dur-3) ease-out",
          open
            ? "visible translate-y-0 opacity-100 transition-[opacity,transform]"
            : "invisible translate-y-2 opacity-0 transition-[opacity,transform,visibility]",
        ].join(" ")}
      >
        <header className="flex items-center gap-3 border-b border-border px-4 py-3">
          <GuardianHead diameter={36} pose="apresentar" live={false} />
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              ref={titleRef}
              tabIndex={-1}
              className="text-[15px] font-semibold text-fg focus-visible:outline-none"
            >
              Guardião
            </h2>
            <p className="truncate text-[12.5px] text-fg-3">Ajuda sobre: {shown.label}</p>
          </div>
          <button
            type="button"
            onClick={minimize}
            aria-label="Minimizar o Guardião"
            title="Minimizar"
            className="grid size-9 place-items-center rounded-md text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Icon name="minimize" />
          </button>
          <button
            type="button"
            onClick={() => close(true)}
            aria-label="Fechar a ajuda"
            title="Fechar"
            className="grid size-9 place-items-center rounded-md text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {answer ? (
            <div aria-live="polite">
              <h3
                ref={answerRef}
                tabIndex={-1}
                className="text-[15px] font-semibold leading-snug text-fg focus-visible:outline-none"
              >
                {answer.item.q}
              </h3>
              <p key={answer.item.q} className="gd-answer mt-2.5 text-[14px] leading-relaxed text-fg-2">
                {answer.item.a}
              </p>
              {answer.item.link ? (
                <Link
                  href={answer.item.link.href as Route}
                  onClick={() => close(false)}
                  className="mt-4 inline-flex h-10 items-center rounded-md bg-ember px-4 text-[13.5px] font-medium text-on-ember transition-transform duration-(--motion-dur-2) hover-fine:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {answer.item.link.label}
                </Link>
              ) : null}
              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={back}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <Icon name="back" />
                  Outras perguntas
                </button>
                {stale ? (
                  <button
                    type="button"
                    onClick={back}
                    className="inline-flex h-9 items-center rounded-md border border-border px-3 text-[13px] text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:border-void-600 hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    Ajuda sobre {ctx.label}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <p className="text-[14px] leading-relaxed text-fg-2">{shown.intro}</p>
              <ul className="mt-4 flex flex-col gap-2" aria-label="Perguntas sugeridas">
                {shown.answers.map((item) => (
                  <li key={item.q}>
                    <button
                      type="button"
                      onClick={() => choose(item)}
                      className="w-full rounded-lg border border-border bg-surface px-3.5 py-3 text-left text-[13.5px] font-medium leading-snug text-fg transition-[border-color,background-color] duration-(--motion-dur-2) hover-fine:border-void-600 hover-fine:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      {item.q}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <p className="flex gap-2 border-t border-border bg-surface px-4 py-3 text-[12px] leading-relaxed text-fg-3">
          <Icon name="info" />
          <span>{GUARDIAN_DISCLOSURE}</span>
        </p>
      </section>
    </div>
  );
}
