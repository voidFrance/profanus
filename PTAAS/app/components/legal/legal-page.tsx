import type { Metadata } from "next";
import { SiteShell } from "@/app/precos/_components/site-shell";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/auth";
import { currentTerms, hasCurrentConsent, legalDocument, type LegalKind } from "@/lib/consent";
import { ConsentAcceptForm } from "./consent-accept-form";
import { LegalMarkdown } from "./legal-markdown";

const LEGAL_PATH: Record<LegalKind, string> = {
  terms: "/termos",
  privacy: "/privacidade",
};

const LEGAL_DESCRIPTION: Record<LegalKind, string> = {
  terms: "Termos de Uso da Profanus: as regras para usar o serviço de verificação de segurança. Cada versão publicada leva número e hash.",
  privacy: "Política de Privacidade da Profanus: que dados o serviço trata e como. Cada versão publicada leva número e hash.",
};

export const LEGAL_TITLE: Record<LegalKind, string> = {
  terms: "Termos de Uso",
  privacy: "Política de Privacidade",
};

/** O <title> carrega a versão servida: quem imprime a página leva a versão junto. */
export async function legalMetadata(kind: LegalKind): Promise<Metadata> {
  const current = await currentTerms(kind);
  return {
    title: `${LEGAL_TITLE[kind]} · versão ${current.version}`,
    description: LEGAL_DESCRIPTION[kind],
    alternates: { canonical: LEGAL_PATH[kind] },
    robots: { index: true, follow: true },
  };
}

/**
 * Página de um texto jurídico. O corpo é o arquivo publicado (o hash confere ou
 * a página falha); quem está logado sem o aceite corrente vê o formulário.
 */
export async function LegalPage({ kind }: { kind: LegalKind }) {
  const doc = await legalDocument(kind);
  const session = await getSession();
  let versions: { terms: string; privacy: string } | null = null;
  if (session) {
    const consented = await withTenant(session.orgId, (tx) => hasCurrentConsent(tx, session.userId));
    if (!consented) {
      const [terms, privacy] = await Promise.all([currentTerms("terms"), currentTerms("privacy")]);
      versions = { terms: terms.version, privacy: privacy.version };
    }
  }

  return (
    <SiteShell>
      <article
        aria-label={LEGAL_TITLE[kind]}
        className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-4 pb-13 pt-24 md:px-6 lg:pt-32"
      >
        <LegalMarkdown source={doc.body} />

        {versions ? (
          <section
            aria-labelledby="accept-title"
            className="mt-8 flex flex-col gap-5 border border-void-700 bg-void-900 p-5 md:p-8"
          >
            <h2 id="accept-title" className="font-display text-h3 uppercase text-alabaster-100">
              Aceite pendente
            </h2>
            <p className="text-body text-alabaster-300">
              Os Termos ou a Política mudaram desde o seu último aceite. O console volta a abrir depois do aceite.
            </p>
            <ConsentAcceptForm versions={versions} />
          </section>
        ) : null}

        <footer className="mt-8 flex flex-col gap-1 border-t border-void-700 pt-5">
          <p className="hud-micro normal-case" data-legal-version={doc.version}>
            {LEGAL_TITLE[kind]} · versão {doc.version}
          </p>
          <p className="hud-micro break-all normal-case tabular-nums">sha256 {doc.bodySha256}</p>
        </footer>
      </article>
    </SiteShell>
  );
}
