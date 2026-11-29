"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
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
      size="sm"
      loading={pending}
      aria-label={label}
      onClick={() => startTransition(() => router.refresh())}
    >
      <Icon name="refresh-cw" className={`size-3.5${pending ? " animate-spin motion-reduce:animate-none" : ""}`} />
      {children}
    </Button>
  );
}
