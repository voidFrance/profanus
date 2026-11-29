"use client";

import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/app/(app)/_components/console-states";

export default function CreditosError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorNotice
      title="Não foi possível ler a carteira"
      description="A leitura do saldo, do extrato e dos pacotes falhou. Tente novamente — o problema pode ser transitório na base de dados."
      digest={error.digest}
      action={<Button onClick={() => reset()}>Tentar novamente</Button>}
    />
  );
}
