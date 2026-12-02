"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";

const NAV_SEQUENCES: Readonly<Record<string, Route>> = {
  d: "/dashboard" as Route,
  a: "/assets" as Route,
  r: "/runs" as Route,
  f: "/findings" as Route,
  c: "/creditos" as Route,
};

const SEQUENCE_WINDOW_MS = 1200;

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches('input,textarea,select,[contenteditable="true"],[role="textbox"]'))
  );
}

function moveTableRowFocus(direction: -1 | 1): boolean {
  const links = Array.from(document.querySelectorAll("tbody tr"))
    .map((row) => row.querySelector<HTMLAnchorElement>("a[href]"))
    .filter((link): link is HTMLAnchorElement => {
      if (!link || link.getClientRects().length === 0) return false;
      return window.getComputedStyle(link).visibility !== "hidden";
    });
  if (links.length === 0) return false;

  const currentIndex = links.indexOf(document.activeElement as HTMLAnchorElement);
  const nextIndex =
    currentIndex < 0
      ? direction > 0
        ? 0
        : links.length - 1
      : (currentIndex + direction + links.length) % links.length;
  links[nextIndex]?.focus();
  return true;
}

export function useConsoleShortcuts(
  onToggleHelp: () => void,
  onToggleView: () => void,
): void {
  const router = useRouter();
  const toggleRef = useRef(onToggleHelp);
  const viewRef = useRef(onToggleView);

  useEffect(() => {
    toggleRef.current = onToggleHelp;
  }, [onToggleHelp]);

  useEffect(() => {
    viewRef.current = onToggleView;
  }, [onToggleView]);

  useEffect(() => {
    let armed = false;
    let timer: number | undefined;

    const disarm = () => {
      armed = false;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };

    const arm = () => {
      disarm();
      armed = true;
      timer = window.setTimeout(disarm, SEQUENCE_WINDOW_MS);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isEditable(event.target)) {
        disarm();
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        disarm();
        toggleRef.current();
        return;
      }

      if (event.shiftKey) {
        disarm();
        return;
      }

      const key = event.key.toLowerCase();
      if (!armed && (key === "j" || key === "k")) {
        if (moveTableRowFocus(key === "j" ? 1 : -1)) event.preventDefault();
        return;
      }
      if (!armed && key === "v") {
        event.preventDefault();
        viewRef.current();
        return;
      }

      if (armed) {
        const target = NAV_SEQUENCES[key];
        if (target) {
          event.preventDefault();
          disarm();
          router.push(target);
          return;
        }
        if (key === "g") {
          arm();
          return;
        }
        disarm();
        return;
      }

      if (key === "g") arm();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      disarm();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [router]);
}
