import { permanentRedirect } from "next/navigation";

/** Rota unificada em /creditos (E2E-18). */
export default function AssetsCreditosRedirectPage() {
  permanentRedirect("/creditos");
}
