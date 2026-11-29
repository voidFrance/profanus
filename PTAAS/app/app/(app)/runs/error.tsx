"use client";

import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/app/(app)/_components/console-states";

export default function RunsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorNotice
      title="Não foi possível ler os runs"
      description="A leitura das execuções e dos achados falhou. Tente novamente — o problema pode ser transitório na base de dados."
      digest={error.digest}
      action={<Button onClick={() => reset()}>Tentar novamente</Button>}
    />
  );
}
