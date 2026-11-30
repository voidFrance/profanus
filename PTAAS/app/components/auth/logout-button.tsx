"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

/**
 * Revoga a sessão no servidor (POST) e só depois sai para /login.
 * Navegação completa de propósito: descarta o Router Cache do tenant anterior.
 */
export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleLogout() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) {
        setFailed(true);
        return;
      }
      window.location.replace("/login");
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      {failed ? (
        <span role="alert" className="font-mono text-xs text-crit">
          Falha ao sair
        </span>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        loading={pending}
        onClick={handleLogout}
        aria-label="Sair — terminar sessão"
      >
        <Icon name="log-out" className="size-3.5" />
        Sair
      </Button>
    </span>
  );
}
