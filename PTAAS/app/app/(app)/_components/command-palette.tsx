"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/icon";

const COMMANDS = [
  { href: "/dashboard", label: "Painel" },
  { href: "/assets", label: "Alvos" },
  { href: "/assets?novo=1", label: "Novo alvo" },
  { href: "/runs", label: "Runs" },
  { href: "/runs?estado=running", label: "Runs em curso" },
  { href: "/findings", label: "Achados" },
  { href: "/findings?severidade=crit", label: "Achados críticos" },
  { href: "/docs", label: "Documentação" },
] as const;

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Busca de comandos (Ctrl/⌘ K). `<dialog>` nativo: foco preso, Esc e
 * devolução do foco vêm do navegador.
 */
export function CommandPalette() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const results = COMMANDS.filter((command) => fold(command.label).includes(fold(query.trim())));

  const open = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    setQuery("");
    setIndex(0);
    dialog.showModal();
  };

  const close = () => dialogRef.current?.close();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      // Não abre por cima de outro diálogo modal (ex.: novo alvo).
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      if (dialogRef.current?.open) close();
      else open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    close();
    router.push(href as Route);
  };

  const onInputKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setIndex((current) => (current + step + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const command = results[index];
      if (command) go(command.href);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Buscar comandos"
        aria-keyshortcuts="Control+K Meta+K"
        className="inline-flex h-9 items-center gap-2 rounded-md border border-void-700 bg-void-850/60 px-2.5 text-alabaster-400 transition-colors duration-(--motion-dur-2) hover-fine:border-void-600 hover-fine:text-alabaster-100"
      >
        <Icon name="search" className="size-3.5" />
        <kbd className="hidden font-mono text-[11px] min-[860px]:block">Ctrl K</kbd>
      </button>

      <dialog
        ref={dialogRef}
        aria-label="Buscar comandos"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="mx-auto mt-[14vh] w-[calc(100%-32px)] max-w-lg rounded-xl border border-void-600 bg-void-900 p-0 text-alabaster-100 shadow-md backdrop:bg-void-950/80"
      >
        <div className="flex items-center gap-2.5 border-b border-void-700 px-4">
          <Icon name="search" className="size-4 text-alabaster-400" />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-activedescendant={results[index] ? `command-${index}` : undefined}
            aria-label="Buscar comandos"
            placeholder="Ir para…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={onInputKey}
            className="h-12 w-full bg-transparent text-sm placeholder:text-alabaster-400"
          />
        </div>
        <ul id="command-list" role="listbox" aria-label="Comandos" className="p-1.5">
          {results.map((command, position) => (
            <li
              key={command.href}
              id={`command-${position}`}
              role="option"
              aria-selected={position === index}
              onMouseMove={() => setIndex(position)}
              onClick={() => go(command.href)}
              className={[
                "cursor-pointer rounded-md px-3 py-2 text-[13.5px]",
                position === index ? "bg-void-800 text-alabaster-100" : "text-alabaster-300",
              ].join(" ")}
            >
              {command.label}
            </li>
          ))}
        </ul>
        {results.length === 0 ? (
          <p role="status" className="px-4 pb-4 text-sm text-alabaster-400">
            Nenhum comando encontrado.
          </p>
        ) : null}
      </dialog>
    </>
  );
}
