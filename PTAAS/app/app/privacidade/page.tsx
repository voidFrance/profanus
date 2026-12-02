import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

// A versão vem do banco a cada pedido: publicar texto novo não exige build.
export const dynamic = "force-dynamic";

export function generateMetadata() {
  return legalMetadata("privacy");
}

export default function PrivacidadePage() {
  return <LegalPage kind="privacy" />;
}
