"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onValueChange: (id: string) => void;
  ariaLabel?: string | undefined;
  className?: string | undefined;
}

export function Tabs({
  items,
  value,
  onValueChange,
  ariaLabel = "Seções",
  className = "",
}: TabsProps) {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = items.findIndex((item) => item.id === value);
  const focusableIndex = activeIndex >= 0 ? activeIndex : 0;
  const reduced = useReducedMotion();
  // Teclado não anima (DESIGN.md §6.1): o indicador salta quando a troca vem de seta.
  const [source, setSource] = useState<"init" | "pointer" | "keyboard">("init");
  const indicatorTransition =
    reduced || source !== "pointer"
      ? { duration: 0 }
      : { type: "spring" as const, stiffness: 520, damping: 42, mass: 0.7 };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (items.length === 0) return;
    let nextIndex = index;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % items.length;
    else if (e.key === "ArrowLeft")
      nextIndex = (index - 1 + items.length) % items.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = items.length - 1;
    else return;

    e.preventDefault();
    setSource("keyboard");
    const nextItem = items[nextIndex];
    if (!nextItem) return;
    onValueChange(nextItem.id);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        aria-orientation="horizontal"
        className="flex max-w-full items-stretch gap-1 overflow-x-auto border-b border-void-700"
      >
        {items.map((item, idx) => {
          const selected = item.id === value;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${item.id}`}
              data-state={selected ? "active" : "inactive"}
              tabIndex={idx === focusableIndex ? 0 : -1}
              onClick={() => {
                setSource("pointer");
                onValueChange(item.id);
              }}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={[
                "relative isolate flex min-h-9 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-none px-3 py-2 text-micro font-medium uppercase",
                "transition-[color,background-color,scale] duration-(--motion-dur-1) ease-snap active:scale-[0.97] motion-reduce:active:scale-100",
                "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot",
                selected
                  ? "bg-ember-wash text-text-primary"
                  : "text-text-meta hover-fine:text-text-primary",
              ].join(" ")}
            >
              {selected ? (
                <motion.span
                  aria-hidden="true"
                  layoutId={`${baseId}-tab-indicator`}
                  transition={indicatorTransition}
                  className="absolute inset-x-0 -bottom-px h-0.5 bg-ember"
                />
              ) : null}
              <span aria-hidden="true" className="tabular-nums text-text-meta">
                {String(idx + 1).padStart(2, "0")}
              </span>
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <div
            key={item.id}
            role="tabpanel"
            id={`${baseId}-panel-${item.id}`}
            aria-labelledby={`${baseId}-tab-${item.id}`}
            tabIndex={selected ? 0 : undefined}
            hidden={!selected}
            data-switched={source === "pointer" ? "" : undefined}
            className="tab-panel pt-5"
          >
            {selected ? item.content : null}
          </div>
        );
      })}
    </div>
  );
}
