"use client";

import { ErrorNotice } from "@/app/(app)/_components/console-states";
import { Button } from "@/components/ui/button";

export default function AssetsCreditosError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorNotice
      title="Não foi possível ler os créditos"
      description="A leitura do saldo, dos pacotes e das movimentações falhou. Tente novamente — o problema pode ser transitório na base de dados."
      digest={error.digest}
      action={<Button onClick={() => reset()}>Tentar novamente</Button>}
    />
  );
}