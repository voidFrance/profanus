"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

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
        className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-void-700 bg-void-850 p-1"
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
              onClick={() => onValueChange(item.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={[
                "min-h-[34px] shrink-0 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 font-sans text-[13px] font-medium",
                "transition-[color,background-color] duration-(--motion-dur-2) ease-out",
                selected
                  ? "bg-void-700 text-alabaster-100"
                  : "text-alabaster-300 hover-fine:bg-void-800/60 hover-fine:text-alabaster-100",
              ].join(" ")}
            >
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
            className="pt-4"
          >
            {selected ? item.content : null}
          </div>
        );
      })}
    </div>
  );
}
