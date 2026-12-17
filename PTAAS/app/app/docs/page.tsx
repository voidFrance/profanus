import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { CopyButton } from "@/components/docs/copy-button";
import { Icon } from "@/components/ui/icon";
import { SiteShell } from "@/app/precos/_components/site-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { OG_BASE, OG_IMAGE } from "@/lib/site";
import { breadcrumbList, faqPage } from "@/lib/structured-data";

const TITLE = "Documentação da API de Pentest e Quickstart";
const DESCRIPTION =
  "Quickstart da API de pentest da Profanus em quatro passos: criar conta, cadastrar alvo, provar posse por DNS e pedir varredura com curl.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/docs" },
  openGraph: {
    ...OG_BASE,
    title: `${TITLE} · Profanus`,
    description: DESCRIPTION,
    url: "/docs",
  },
  twitter: {
    card: "summary_large_image",
    title: `${TITLE} · Profanus`,
    description: DESCRIPTION,
    images: [OG_IMAGE.url],
  },
};

const LIMITS = [
  { scope: "Cadastro", limit: "10 por IP / hora" },
  { scope: "Login", limit: "20 por IP · 10 por email / 15 min" },
  { scope: "Criar alvo", limit: "20 por usuário · 60 por IP / hora" },
  { scope: "Verificar posse", limit: "30 por usuário · 60 por IP / hora" },
  { scope: "Pedir varredura", limit: "6 por usuário · 20 por IP / hora" },
  {
    scope: "Leituras (alvos, runs, achados, relatório)",
    limit: "240 por minuto · 480 por IP",
  },
  { scope: "Chaves de API", limit: "10 criações / hora · 120 leituras / min" },
  {
    scope: "Borda da app",
    limit: "120 páginas/min · 240 GET/min · 60 escritas/min",
  },
] as const;

const FAQ = [
  {
    q: "O que é testado?",
    a: "Reconhecimento passivo, superfície e endpoints, versões e CVEs por fingerprint, classes de falha (cabeçalhos, TLS, CORS, cookies) e confirmação. As fases rodam em ordem e só publicam achados com prova reproduzida; a cobertura diz o que ficou de fora.",
  },
  {
    q: "O que não é testado?",
    a: "Carga e DoS, força bruta de credenciais, engenharia social ou física, redes internas e IPs privados, sistemas de terceiros sem autorização e alteração de dados. Fora do âmbito não significa limpo: significa não testado.",
  },
  {
    q: "Quanto tempo demora uma varredura?",
    a: "Depende do número de hosts e do ritmo do motor. A varredura fica em fila até o worker pegá-la, passa a em curso e termina com sucesso ou com erro. Esta página não promete um SLA de execução.",
  },
  {
    q: "Posso automatizar com uma chave de API?",
    a: "Sim. Crie a chave em POST /api/keys com sessão; o token completo só aparece uma vez. Use Authorization: Bearer <token>. Chamadas com Bearer não passam por CSRF e cada chave tem o seu próprio balde de limites.",
  },
] as const;

const INDEX = [
  { id: "criar-conta", label: "Criar conta" },
  { id: "cadastrar-alvo", label: "Cadastrar alvo" },
  { id: "provar-posse", label: "Provar posse" },
  { id: "pedir-varredura", label: "Pedir varredura" },
  { id: "limites", label: "Limites" },
  { id: "faq", label: "Perguntas" },
] as const;

function C({ children }: { children: ReactNode }) {
  return (
    <code className="border border-void-700 bg-void-850 px-1 font-mono text-micro normal-case tracking-normal text-alabaster-100">
      {children}
    </code>
  );
}

function Code({ label, children }: { label: string; children: string }) {
  return (
    <figure className="mt-1 overflow-hidden border border-void-700 bg-void-900">
      <figcaption className="hud-micro flex items-center justify-between gap-3 border-b border-void-700 px-3 py-2">
        {label}
        <CopyButton text={children} />
      </figcaption>
      <pre
        tabIndex={0}
        className="overflow-x-auto p-5 font-mono text-micro normal-case tracking-normal leading-6 text-alabaster-300"
      >
        <code>{children}</code>
      </pre>
    </figure>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="border-l border-line-ui pl-3 text-body text-alabaster-300">
      {children}
    </p>
  );
}

function Step({
  id,
  n,
  title,
  children,
}: {
  id: string;
  n: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-26 border-t border-void-700 py-8 first:border-t-0 first:pt-0"
    >
      <h2
        id={`${id}-title`}
        className="flex items-baseline gap-3 text-2xl font-semibold leading-[30px] tracking-[-0.02em] text-alabaster-100"
      >
        <span className="font-mono text-xs text-ember-text tabular-nums">{n}</span>
        {title}
      </h2>
      <div className="mt-5 flex flex-col gap-5 text-base leading-7 text-alabaster-300">
        {children}
      </div>
    </section>
  );
}

export default function DocsPage() {
  return (
    <SiteShell current="docs">
      <JsonLd data={faqPage(FAQ.map((item) => ({ question: item.q, answer: item.a })))} />
      <JsonLd
        data={breadcrumbList([
          { name: "Início", path: "/" },
          { name: "Documentação", path: "/docs" },
        ])}
      />
      <section aria-labelledby="docs-title" className="border-b border-void-700">
        <div className="mx-auto max-w-[1280px] px-5 py-8 lg:px-8 lg:py-13">
          <h1
            id="docs-title"
            className="max-w-3xl text-balance text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-alabaster-100"
          >
            Documentação
          </h1>
          <p className="mt-3 max-w-[65ch] text-base leading-6 text-alabaster-300">
            Crie a conta, cadastre o alvo, prove a posse e peça a varredura. Os
            comandos abaixo são os mesmos que o console usa.
          </p>
        </div>
      </section>

      <div className="mx-auto grid max-w-[1280px] gap-8 px-5 py-8 lg:grid-cols-12 lg:gap-6 lg:px-8 lg:py-13">
        <nav aria-label="Índice" className="lg:col-span-3">
          <ol className="flex flex-wrap gap-x-5 gap-y-2 lg:sticky lg:top-26 lg:flex-col lg:gap-0 lg:border-l lg:border-void-700">
            {INDEX.map((item, i) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="flex min-h-11 items-center py-1 text-base text-alabaster-300 transition-colors duration-140 ease-smooth hover:text-alabaster-100 lg:border-l-2 lg:border-transparent lg:py-2 lg:pl-3 lg:hover:border-ember"
                >
                  <span className="mr-2 font-mono text-xs text-alabaster-400 tabular-nums">{String(i + 1).padStart(2, "0")}</span>{" "}
                  {item.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="flex min-w-0 max-w-[72ch] flex-col lg:col-span-8 lg:col-start-4">
          <Step id="criar-conta" n="01" title="Criar conta">
            <p>
              Crie a organização e a primeira conta. O cadastro envia um link de
              confirmação; a conta só nasce quando o e-mail é confirmado.
            </p>
            <Code label="cadastro">{`BASE=https://profanus.com.br
curl -sS -X POST "$BASE/api/auth/register" \\
  -H 'content-type: application/json' \\
  -d '{"email":"ops@exemplo.com","orgName":"Exemplo","acceptedTerms":"<versão>","acceptedPrivacy":"<versão>"}'`}</Code>
            <Note>
              A resposta é <C>202</C> com <C>{"ok: true"}</C>, igual para
              e-mail novo ou já cadastrado. Abra o link recebido e defina a
              senha (12 a 128 caracteres, com minúscula, maiúscula e dígito).
              Depois use <C>POST /api/auth/login</C> com <C>email</C> e{" "}
              <C>password</C> para obter a sessão.
            </Note>
          </Step>

          <Step id="cadastrar-alvo" n="02" title="Cadastrar alvo">
            <p>
              Um alvo é um domínio ou um IP público. O valor é normalizado para
              minúsculas e sem ponto final; não aceita esquema, caminho nem
              wildcard.
            </p>
            <Code label="criar alvo">{`curl -sS -b cookies.txt -X POST "$BASE/api/assets" \\
  -H 'content-type: application/json' -H "origin: $BASE" \\
  -d '{"kind":"domain","value":"api.exemplo.com.br"}'`}</Code>
            <Note>
              A resposta <C>201</C> traz o <C>asset.id</C> e o{" "}
              <C>verifyToken</C> (64 hex). O <C>origin</C> é obrigatório em
              escritas autenticadas por cookie; sem ele, a API recusa com{" "}
              <C>403</C>.
            </Note>
          </Step>

          <Step id="provar-posse" n="03" title="Provar posse">
            <p>
              Publique o token num TXT em <C>_profanus.&lt;domínio&gt;</C> (ou no
              apex) e peça a verificação. O verificador aceita o token cru ou
              com o prefixo <C>profanus-verify=</C>.
            </p>
            <Code label="DNS · TXT">{`_profanus.api.exemplo.com.br. 300 IN TXT "profanus-verify=<verifyToken>"`}</Code>
            <p>
              Sem acesso ao DNS, sirva o token em{" "}
              <C>/.well-known/profanus-verify.txt</C>. Precisa responder{" "}
              <C>2xx</C>, sem redirecionamentos, em menos de 4 segundos e com
              no máximo 4 KiB.
            </p>
            <Code label="verificar posse">{`curl -sS -b cookies.txt -X POST "$BASE/api/assets/<assetId>/verify" \\
  -H "origin: $BASE"`}</Code>
            <Note>
              <C>200</C> com <C>{"{ state: 'verified', verifiedAt }"}</C> ou{" "}
              <C>{"{ state: 'pending' }"}</C>. Pending não é erro: o DNS pode
              ainda não ter propagado. Domínios tentam TXT e só depois o
              .well-known, quando todos os endereços resolvidos são públicos;
              IPs tentam HTTPS e, em fallback, HTTP. Limite: 30 verificações por
              hora e por usuário.
            </Note>
          </Step>

          <Step id="pedir-varredura" n="04" title="Pedir varredura">
            <p>
              Com a posse verificada, peça a varredura. O run nasce{" "}
              <C>pending</C>; o worker o assume e passa a <C>running</C>,
              terminando em <C>done</C> ou <C>error</C>.
            </p>
            <Code label="pedir varredura">{`curl -sS -b cookies.txt -X POST "$BASE/api/runs" \\
  -H 'content-type: application/json' -H "origin: $BASE" \\
  -H 'idempotency-key: exemplo-2026-11-28-01' \\
  -d '{"assetId":"<assetId>"}'`}</Code>
            <Code label="acompanhar e baixar">{`curl -sS -b cookies.txt "$BASE/api/runs/<runId>"
curl -sS -b cookies.txt -OJ "$BASE/api/runs/<runId>/report"`}</Code>
            <Note>
              <C>201</C> com o run em <C>pending</C>. O{" "}
              <C>idempotency-key</C> é opcional: durante 24 horas, o mesmo
              pedido devolve a mesma resposta. O relatório chega como{" "}
              <C>200</C> <C>text/markdown</C> quando o run termina; antes disso,
              é <C>409</C> com <C>code: &quot;conflict&quot;</C>. A API aceita o
              pedido com posse pendente, mas o serviço só cobre superfícies com
              posse comprovada — prove primeiro.
            </Note>
          </Step>

          <section
            id="limites"
            aria-labelledby="limites-title"
            className="scroll-mt-26 border-t border-void-700 pt-8"
          >
            <h2
              id="limites-title"
              className="text-2xl font-semibold leading-[30px] tracking-[-0.02em] text-alabaster-100"
            >
              Limites
            </h2>
            <p className="mt-5 text-body text-alabaster-300">
              Por rota e por identidade. Ao exceder, a resposta é <C>429</C>{" "}
              com <C>Retry-After</C> e <C>X-RateLimit-Reset</C>.
            </p>

            <div className="mt-5 overflow-hidden border border-void-700 bg-void-900">
              <table
                className="w-full border-collapse text-left font-mono text-micro normal-case tracking-normal"
                style={{ tableLayout: "fixed" }}
              >
                <caption className="sr-only">
                  Limites de taxa por rota e por identidade.
                </caption>
                <colgroup>
                  <col style={{ width: "52%" }} />
                  <col style={{ width: "48%" }} />
                </colgroup>
                <thead className="bg-void-850 text-alabaster-400">
                  <tr>
                    <th scope="col" className="p-3 font-normal">
                      Escopo
                    </th>
                    <th scope="col" className="p-3 font-normal">
                      Limite
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-void-700">
                  {LIMITS.map((row) => (
                    <tr key={row.scope}>
                      <th
                        scope="row"
                        className="break-words p-3 align-top font-normal text-alabaster-100"
                      >
                        {row.scope}
                      </th>
                      <td className="break-words p-3 align-top text-alabaster-300 tabular-nums">
                        {row.limit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-3 text-micro normal-case tracking-normal text-alabaster-400">
              Em produção, o Caddy aplica ainda 120 pedidos por 10 segundos por
              IP e 20 por 60 segundos em <C>/api/auth/*</C>.
            </p>
          </section>

          <section
            id="faq"
            aria-labelledby="faq-title"
            className="mt-8 scroll-mt-26 border-t border-void-700 pt-8"
          >
            <h2
              id="faq-title"
              className="text-2xl font-semibold leading-[30px] tracking-[-0.02em] text-alabaster-100"
            >
              Perguntas
            </h2>

            <div className="mt-5 border-t border-void-700">
              {FAQ.map((item) => (
                <details key={item.q} className="group border-b border-void-700">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-body font-medium text-alabaster-100 [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <Icon
                      name="plus"
                      className="size-4 text-ember-text transition-transform duration-140 ease-snap group-open:rotate-45 motion-reduce:transition-none motion-reduce:group-open:rotate-0"
                    />
                  </summary>
                  <p className="max-w-[68ch] pb-5 text-body text-alabaster-300">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>

            <p className="mt-5 text-body text-alabaster-400">
              Operação, backup e proxy ficam em <C>docs/OPERACAO.md</C>. Para
              contratar, passe por{" "}
              <Link
                href="/precos"
                className="text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
              >
                Planos
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </SiteShell>
  );
}
