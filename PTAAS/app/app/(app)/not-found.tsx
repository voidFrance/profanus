import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { PrimaryLink } from "@/app/(app)/_components/actions";

export default function AppNotFound() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Rota não encontrada"
        description="O endereço não corresponde a nenhum alvo, varredura ou achado deste console."
      />

      <EmptyState
        title="Nada para mostrar aqui"
        description="Volte ao painel para retomar a superfície monitorada ou abra a lista de alvos."
        action={<PrimaryLink href="/dashboard">Voltar ao painel</PrimaryLink>}
      />
    </div>
  );
}
