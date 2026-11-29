"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { BtnIcon, Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

interface RefreshButtonProps {
  /** Nome acessível específico da lista (ex.: "Atualizar lista de runs"). */
  label: string;
  children?: string;
}

/** Revalida a rota atual sem recarregar a página; estado de loading no próprio botão. */
export function RefreshButton({ label, children = "Atualizar" }: RefreshButtonProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="md"
      loading={pending}
      aria-label={label}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? null : <BtnIcon name="refresh" />}
      {children}
    </Button>
  );
}
