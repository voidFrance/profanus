import type { Metadata } from "next";
import { SiteShell } from "@/app/precos/_components/site-shell";
import { LegalMarkdown } from "@/components/legal/legal-markdown";
import { JsonLd } from "@/components/seo/json-ld";
import { OG_BASE, OG_IMAGE } from "@/lib/site";
import { breadcrumbList } from "@/lib/structured-data";

const TITLE = "Segurança e Política de Divulgação (security.txt)";
const DESCRIPTION =
  "Política de segurança e divulgação responsável da Profanus: canal seguranca@profanus.com.br, security.txt (RFC 9116), escopo e como enviar seu relato.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/seguranca" },
  openGraph: {
    ...OG_BASE,
    title: `${TITLE} · Profanus`,
    description: DESCRIPTION,
    url: "/seguranca",
  },
  twitter: {
    card: "summary_large_image",
    title: `${TITLE} · Profanus`,
    description: DESCRIPTION,
    images: [OG_IMAGE.url],
  },
  robots: { index: true, follow: true },
};

/** Texto estático: só o canal de contato e onde o security.txt vive. Sem prazos nem promessas. */
const SOURCE = `# Segurança e divulgação responsável

## Como reportar uma vulnerabilidade

Se você encontrou uma falha de segurança na infraestrutura, no console ou na API da Profanus, escreva para **seguranca@profanus.com.br**. Descreva o que observou, onde o comportamento ocorre e como reproduzir o achado de forma controlada.

## Onde está o security.txt

O arquivo security.txt segue a especificação RFC 9116 e está publicado em https://profanus.com.br/.well-known/security.txt. Ele lista o contato oficial acima e os idiomas preferidos para o relato (pt-BR ou en).

## O que enviar no relato

- A URL, o endpoint da API ou o recurso afetado em profanus.com.br.
- Os passos mínimos para reproduzir o problema (requisição, parâmetros e resposta observada).
- O impacto técnico que você conseguiu comprovar.

## Limites do teste

Mantenha o relato focado na prova mínima necessária. Não execute testes de negação de serviço (DoS), força bruta de credenciais, engenharia social nem acesse ou altere dados de terceiros além do estritamente necessário para demonstrar a vulnerabilidade.
`;

export default function SegurancaPage() {
  return (
    <SiteShell>
      <JsonLd
        data={breadcrumbList([
          { name: "Início", path: "/" },
          { name: "Segurança", path: "/seguranca" },
        ])}
      />
      <article
        aria-label="Segurança"
        className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-5 py-13 lg:px-8 lg:py-[104px]"
      >
        <LegalMarkdown source={SOURCE} />
      </article>
    </SiteShell>
  );
}
