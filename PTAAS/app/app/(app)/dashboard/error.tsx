"use client";

import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/app/(app)/_components/console-states";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorNotice
      title="Não foi possível ler o painel"
      description="A leitura dos alvos, achados e do último run falhou. Pode ser transitório na base de dados — tente novamente."
      digest={error.digest}
      action={<Button onClick={() => reset()}>Tentar novamente</Button>}
    />
  );
}
