"use client";

import { useEffect } from "react";
import Link from "next/link";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ErrorNotice } from "@/app/(app)/_components/console-states";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Falha ao carregar"
        description="A rota existe, mas a leitura não terminou. Nada foi alterado no estado do console."
      />

      <ErrorNotice
        title="A leitura falhou"
        description="Tente novamente. Se o erro persistir, verifique a conexão com o motor e o registro da varredura."
        digest={error.digest}
        action={
          <>
            <Button size="sm" onClick={reset}>
              Tentar novamente
            </Button>
            <Link
              href="/dashboard"
              className="inline-flex h-[34px] items-center rounded-md border border-void-600 bg-void-900 px-3 text-xs font-medium text-alabaster-100 transition-colors duration-(--motion-dur-2) hover-fine:bg-void-850"
            >
              Voltar ao painel
            </Link>
          </>
        }
      />
    </div>
  );
}
