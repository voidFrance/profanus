import type { Metadata } from "next";
import { SiteShell } from "@/app/precos/_components/site-shell";
import { LegalMarkdown } from "@/components/legal/legal-markdown";

export const metadata: Metadata = {
  title: "Segurança",
  description:
    "Como reportar uma falha de segurança na Profanus: o contato seguranca@profanus.com.br, o security.txt (RFC 9116) e o que enviar no relato.",
  alternates: { canonical: "/seguranca" },
  robots: { index: true, follow: true },
};

/** Texto estático: só o canal de contato e onde o security.txt vive. Sem prazos nem promessas. */
const SOURCE = `# Segurança

## Como reportar

Se você encontrou uma falha de segurança na Profanus, escreva para **seguranca@profanus.com.br**. Descreva o que viu, onde e como reproduzir.

## Onde está o security.txt

O arquivo security.txt segue o RFC 9116 e fica em https://profanus.com.br/.well-known/security.txt. Ele lista o contato acima e o idioma preferido (pt-BR ou en).

## O que enviar

- A URL ou o recurso afetado.
- Os passos para reproduzir.
- O impacto que você observou.

Não inclua dados de terceiros além do necessário para demonstrar o problema.
`;

export default function SegurancaPage() {
  return (
    <SiteShell>
      <article
        aria-label="Segurança"
        className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-4 pb-13 pt-24 md:px-6 lg:pt-32"
      >
        <LegalMarkdown source={SOURCE} />
      </article>
    </SiteShell>
  );
}
