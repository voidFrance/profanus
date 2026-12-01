import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { PrimaryLink } from "@/app/(app)/_components/actions";

export default function AppNotFound() {
  return (
    <div className="space-y-8">
      <PageHeader title="404" description="Este registro não existe nesta organização." />

      <EmptyState
        title="Nada para mostrar aqui"
        description="Este registro não existe nesta organização. Nenhum pedido foi enviado daqui."
        action={<PrimaryLink href="/dashboard">Voltar ao painel</PrimaryLink>}
      />
    </div>
  );
}
