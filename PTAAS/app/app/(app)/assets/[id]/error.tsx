"use client";

import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/app/(app)/_components/console-states";

export default function AssetDetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorNotice
      title="Não foi possível ler o alvo"
      description="A leitura do alvo e das suas varreduras falhou. Tente novamente."
      digest={error.digest}
      action={<Button onClick={() => reset()}>Tentar novamente</Button>}
    />
  );
}
