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
    <div className="space-y-8">
      <PageHeader
        title="Falha ao carregar"
        description="O console não respondeu. Nada foi alterado."
      />

      <ErrorNotice
        title="A leitura falhou"
        description="Tente novamente. Se o erro persistir, verifique a ligação ao motor e o registo do run."
        digest={error.digest}
        action={
          <>
            <Button size="sm" onClick={reset}>
              Tentar de novo
            </Button>
            <Link
              href="/dashboard"
              className="inline-flex h-9 items-center border border-line-ui bg-void-900 px-3 font-mono text-micro font-medium uppercase text-alabaster-100 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-800"
            >
              Voltar ao painel
            </Link>
          </>
        }
      />
    </div>
  );
}
