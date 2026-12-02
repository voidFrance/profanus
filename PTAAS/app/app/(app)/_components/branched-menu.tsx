"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Bug01Icon,
  Cancel01Icon,
  CreditCardIcon,
  DashboardSquare01Icon,
  Menu01Icon,
  Radar01Icon,
  Target01Icon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/auth/logout-button";
import { Wordmark } from "@/components/brand/wordmark";
import { WarmLightSwitch } from "@/components/fx/warm-light";
import { useViewMode } from "@/components/ui/view-mode";
import { ShortcutsHelp } from "./shortcuts-help";
import { useConsoleShortcuts } from "./use-console-shortcuts";
import { WalletChip } from "./wallet-chip";
import "./branched-menu.css";

const PAD = 6;
const ROW_HEIGHT = 36;
const INDENT = 40;
const TRUNK = 14;
const BRANCH_RADIUS = 8;

const SECTIONS = [
  {
    label: "Operação",
    children: [
      { href: "/dashboard", label: "Painel", icon: DashboardSquare01Icon },
      { href: "/assets", label: "Alvos", icon: Target01Icon },
      { href: "/runs", label: "Varreduras", icon: Radar01Icon },
      { href: "/findings", label: "Achados", icon: Bug01Icon },
    ],
  },
  {
    label: "Conta",
    children: [{ href: "/creditos", label: "Créditos", icon: CreditCardIcon }],
  },
] as const;

function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function rowY(index: number): number {
  return PAD + index * ROW_HEIGHT + ROW_HEIGHT / 2;
}

function branchPath(index: number, radius: number): string {
  const y = rowY(index);
  return `M ${TRUNK} ${y - radius} A ${radius} ${radius} 0 0 0 ${TRUNK + radius} ${y} H ${INDENT - 8}`;
}

function reachPath(index: number, radius: number): string {
  const y = rowY(index);
  return `M ${TRUNK} 0 V ${y - radius} A ${radius} ${radius} 0 0 0 ${TRUNK + radius} ${y} H ${INDENT - 8}`;
}

function pathLength(index: number, radius: number): number {
  return (
    rowY(index) -
    radius +
    (Math.PI * radius) / 2 +
    (INDENT - 8 - TRUNK - radius)
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/dashboard"
      aria-label="PROFANUS — painel"
      className="branched-menu__brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
    >
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center bg-ember font-display text-micro font-bold leading-none text-on-ember after:content-['P']"
      />
      <Wordmark size={compact ? 92 : 104} className="min-w-0" />
    </Link>
  );
}

function BranchedNavigation({
  currentPath,
  openSections,
  onToggle,
  onNavigate,
}: {
  currentPath: string;
  openSections: Set<number>;
  onToggle: (index: number) => void;
  onNavigate: (href: string) => void;
}) {
  const pathname = currentPath;
  const radius = Math.min(BRANCH_RADIUS, ROW_HEIGHT / 2 - 2);

  return (
    <nav aria-label="Navegação do console" className="branched-menu">
      {SECTIONS.map((section, sectionIndex) => {
        const open = openSections.has(sectionIndex);
        const bodyHeight = PAD * 2 + section.children.length * ROW_HEIGHT;

        return (
          <section
            key={section.label}
            className="branched-menu__section"
            data-open={open ? "" : undefined}
          >
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onToggle(sectionIndex)}
              className="branched-menu__head font-mono text-micro uppercase text-alabaster-400"
            >
              {section.label}
            </button>
            <div className="branched-menu__body">
              <div className="branched-menu__fold">
                <div
                  className="branched-menu__tree"
                  style={{ height: bodyHeight }}
                >
                  <svg
                    className="branched-menu__lines"
                    width={INDENT}
                    height={bodyHeight}
                    aria-hidden="true"
                  >
                    <path
                      className="branched-menu__base"
                      d={`M ${TRUNK} 0 V ${rowY(section.children.length - 1) - radius}`}
                    />
                    {section.children.map((item, index) => (
                      <path
                        key={item.href}
                        className="branched-menu__base"
                        d={branchPath(index, radius)}
                      />
                    ))}
                    {section.children.map((item, index) => {
                      const active = isActivePath(pathname, item.href);
                      const length = pathLength(index, radius);
                      return (
                        <path
                          key={item.href}
                          className="branched-menu__reach"
                          d={reachPath(index, radius)}
                          style={{
                            strokeDasharray: length,
                            strokeDashoffset: active ? 0 : length,
                          }}
                        />
                      );
                    })}
                  </svg>
                  {section.children.map((item) => {
                    const active = isActivePath(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        tabIndex={open ? 0 : -1}
                        onClick={(event) => {
                          if (
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          onNavigate(item.href);
                        }}
                        className="branched-menu__item font-mono text-micro uppercase text-alabaster-300"
                      >
                        <span className="branched-menu__icon" aria-hidden="true">
                          <HugeiconsIcon
                            icon={item.icon}
                            size={18}
                            strokeWidth={1.5}
                          />
                        </span>
                        <span className="branched-menu__label">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </nav>
  );
}

function AccountControls({
  onOpenHelp,
  balance,
  onNavigate,
}: {
  onOpenHelp: (target: HTMLElement) => void;
  balance: number | null;
  onNavigate?: (() => void) | undefined;
}) {
  return (
    <div className="branched-menu__account">
      <WalletChip balance={balance} onNavigate={onNavigate} />
      <div className="branched-menu__warm">
        <WarmLightSwitch />
      </div>
      <button
        type="button"
        onClick={(event) => onOpenHelp(event.currentTarget)}
        className="font-mono text-micro uppercase text-alabaster-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
      >
        Atalhos [?]
      </button>
      <div className="branched-menu__logout">
        <LogoutButton />
      </div>
    </div>
  );
}

export function BranchedMenu({
  orgName,
  balance,
}: {
  orgName: string;
  /** saldo de créditos da org; null quando a leitura falhou */
  balance: number | null;
}) {
  const pathname = usePathname();
  const { mode, setMode } = useViewMode();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const mobileSheetRef = useRef<HTMLElement>(null);
  const helpReturnFocusRef = useRef<HTMLElement | null>(null);
  const menuOpenRef = useRef(false);
  const activeSection = SECTIONS.findIndex((section) =>
    section.children.some((item) => isActivePath(pathname, item.href)),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [openSections, setOpenSections] = useState<Set<number>>(
    () => new Set(activeSection >= 0 ? [activeSection] : []),
  );
  // Destino marcado no clique: a linha e a cor mudam já, sem esperar o commit da rota.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const currentPath = pendingHref ?? pathname;
  const toggleViewMode = useCallback(() => {
    setMode(mode === "dev" ? "ceo" : "dev");
  }, [mode, setMode]);

  const closeMobileMenu = useCallback(() => {
    menuOpenRef.current = false;
    setMenuOpen(false);
    toggleRef.current?.focus();
  }, []);

  const toggleShortcuts = useCallback(() => {
    if (shortcutsOpen) {
      setShortcutsOpen(false);
      helpReturnFocusRef.current?.focus();
      return;
    }
    const active = document.activeElement;
    helpReturnFocusRef.current = mobileSheetRef.current?.contains(active)
      ? toggleRef.current
      : active instanceof HTMLElement
        ? active
        : toggleRef.current;
    if (menuOpenRef.current) closeMobileMenu();
    setShortcutsOpen(true);
  }, [closeMobileMenu, shortcutsOpen]);

  useConsoleShortcuts(toggleShortcuts, toggleViewMode);

  const openShortcuts = useCallback(
    (target: HTMLElement) => {
      if (shortcutsOpen) {
        setShortcutsOpen(false);
        target.focus();
        return;
      }
      helpReturnFocusRef.current = mobileSheetRef.current?.contains(target)
        ? toggleRef.current
        : target;
      if (menuOpenRef.current) closeMobileMenu();
      setShortcutsOpen(true);
    },
    [closeMobileMenu, shortcutsOpen],
  );

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const markPending = useCallback(
    (href: string) => {
      if (href !== pathname) setPendingHref(href);
    },
    [pathname],
  );

  useEffect(() => {
    setOpenSections(new Set(activeSection >= 0 ? [activeSection] : []));
    setShortcutsOpen(false);
    if (menuOpenRef.current) closeMobileMenu();
  }, [activeSection, pathname, closeMobileMenu]);

  useEffect(() => {
    if (!menuOpen) return;
    const sheet = mobileSheetRef.current;
    const getFocusable = () => {
      const sheetFocusable = sheet
        ? Array.from(
            sheet.querySelectorAll<HTMLElement>(
              'a[href]:not([tabindex="-1"]),button:not([disabled]),[tabindex]:not([tabindex="-1"])',
            ),
          ).filter((element) => {
            const style = window.getComputedStyle(element);
            return element.getClientRects().length > 0 && style.visibility !== "hidden";
          })
        : [];
      const candidates = [
        ...(toggleRef.current ? [toggleRef.current] : []),
        ...sheetFocusable,
      ];
      return candidates.filter((element) => {
        const style = window.getComputedStyle(element);
        return element.getClientRects().length > 0 && style.visibility !== "hidden";
      });
    };
    const firstInSheet = sheet
      ?.querySelectorAll<HTMLElement>(
        'a[href]:not([tabindex="-1"]),button:not([disabled]),[tabindex]:not([tabindex="-1"])',
      );
    Array.from(firstInSheet ?? [])
      .find((element) => {
        const style = window.getComputedStyle(element);
        return element.getClientRects().length > 0 && style.visibility !== "hidden";
      })
      ?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileMenu();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        toggleRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (!focusable.includes(document.activeElement as HTMLElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeMobileMenu, menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  function toggleSection(index: number) {
    setOpenSections((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function toggleMobileMenu() {
    if (menuOpenRef.current) {
      closeMobileMenu();
      return;
    }
    menuOpenRef.current = true;
    setMenuOpen(true);
  }

  return (
    <>
      <aside className="branched-menu__desktop" aria-label="Menu do console">
        <Brand />
        <span
          className="branched-menu__desktop-org font-mono text-micro uppercase text-alabaster-400"
          title={orgName}
        >
          {orgName}
        </span>
        <BranchedNavigation
          openSections={openSections}
          onToggle={toggleSection}
          currentPath={currentPath}
          onNavigate={markPending}
        />
        <AccountControls onOpenHelp={openShortcuts} balance={balance} />
      </aside>

      <header className="branched-menu__mobile-bar">
        <Brand compact />
        <button
          ref={toggleRef}
          type="button"
          aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
          aria-expanded={menuOpen}
          aria-controls="branched-menu-mobile"
          onClick={toggleMobileMenu}
          className="branched-menu__toggle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
        >
          <HugeiconsIcon
            icon={menuOpen ? Cancel01Icon : Menu01Icon}
            size={18}
            strokeWidth={1.5}
          />
        </button>
      </header>

      <div
        className="branched-menu__mobile-overlay"
        data-open={menuOpen ? "" : undefined}
      >
        <div
          aria-hidden="true"
          onClick={closeMobileMenu}
          className="branched-menu__backdrop"
        />
        <aside
          ref={mobileSheetRef}
          id="branched-menu-mobile"
          role="dialog"
          aria-modal="true"
          aria-label="Menu do console"
          aria-hidden={!menuOpen}
          className="branched-menu__mobile-sheet"
        >
          <span
            className="branched-menu__desktop-org font-mono text-micro uppercase text-alabaster-400"
            title={orgName}
          >
            {orgName}
          </span>
          <BranchedNavigation
            openSections={openSections}
            onToggle={toggleSection}
            currentPath={currentPath}
            onNavigate={(href) => {
              markPending(href);
              closeMobileMenu();
            }}
          />
          <AccountControls
            onOpenHelp={openShortcuts}
            balance={balance}
            onNavigate={closeMobileMenu}
          />
        </aside>
      </div>
      {shortcutsOpen ? (
        <ShortcutsHelp
          onClose={() => setShortcutsOpen(false)}
          returnFocusTo={helpReturnFocusRef}
        />
      ) : null}
    </>
  );
}
