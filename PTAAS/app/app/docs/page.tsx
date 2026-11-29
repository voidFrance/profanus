import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { CopyButton } from "@/components/docs/copy-button";
import { PageIntro, SiteShell } from "@/app/precos/_components/site-shell";
import { publicBaseUrl } from "@/app/precos/_components/base-url";

export const metadata: Metadata = {
  metadataBase: publicBaseUrl(),
  title: "Documentação",
  description:
    "Guia rápido do Profanus em quatro passos: criar conta, cadastrar alvo, provar posse e pedir varredura. Comandos curl, limites de taxa e perguntas frequentes.",
  alternates: { canonical: "/docs" },
  openGraph: {
    title: "Documentação · Profanus",
    description:
      "Do cadastro à primeira prova: conta, alvo, posse e varredura, com os comandos reais da API.",
    url: "/docs",
  },
};

const LIMITS = [
  { scope: "Cadastro", limit: "10 por IP / hora" },
  { scope: "Login", limit: "20 por IP · 10 por email / 15 min" },
  { scope: "Criar alvo", limit: "20 por usuário · 60 por IP / hora" },
  { scope: "Verificar posse", limit: "30 por usuário · 60 por IP / hora" },
  { scope: "Pedir varredura", limit: "6 por usuário · 20 por IP / hora" },
  { scope: "Leituras (alvos, varreduras, achados, relatório)", limit: "240 por minuto · 480 por IP" },
  { scope: "Chaves de API", limit: "10 criações / hora · 120 leituras / min" },
  { scope: "Borda da aplicação", limit: "120 páginas/min · 240 GET/min · 60 escritas/min" },
] as const;

const FAQ = [
  {
    q: "O que é testado?",
    a: "Reconhecimento, superfície e endpoints, versões e CVE por fingerprint, classes de falha (injeção, cabeçalhos, TLS, CORS, cookies) e confirmação. As fases rodam em ordem e só publicam achados com prova reproduzida; a cobertura diz o que ficou de fora. Testes de autorização entre contas dependem de contas de teste, que o console ainda não permite cadastrar.",
  },
  {
    q: "O que não é testado?",
    a: "Carga e DoS, força bruta de credenciais, engenharia social ou física, redes internas e IPs privados, sistemas de terceiros sem autorização e alteração de dados. Fora do âmbito não significa limpo: significa não testado.",
  },
  {
    q: "Quanto tempo demora uma varredura?",
    a: "Depende do número de hosts e do ritmo do motor. A varredura fica na fila até o worker pegá-la, passa a em curso e termina concluída ou com erro. Esta página não promete um SLA de execução.",
  },
  {
    q: "Posso automatizar com uma chave de API?",
    a: "Sim. Crie a chave em POST /api/keys com a sessão aberta; o token completo só aparece uma vez. Use Authorization: Bearer <token>. Chamadas com Bearer não passam por CSRF e cada chave tem o próprio limite de taxa.",
  },
] as const;

const TOC = [
  { id: "criar-conta", label: "1. Criar conta" },
  { id: "cadastrar-alvo", label: "2. Cadastrar alvo" },
  { id: "provar-posse", label: "3. Provar posse" },
  { id: "pedir-varredura", label: "4. Pedir varredura" },
  { id: "limites", label: "Limites" },
  { id: "faq", label: "Perguntas" },
] as const;

function C({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-[5px] border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[0.86em] text-fg">
      {children}
    </code>
  );
}

function Code({ label, children }: { label: string; children: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-border bg-surface">
      <figcaption className="flex items-center justify-between gap-3 border-b border-border px-4 py-2 text-[12.5px] text-fg-3">
        {label}
        <CopyButton text={children} />
      </figcaption>
      <pre tabIndex={0} aria-label={label} className="overflow-x-auto p-4 font-mono text-[12.5px] leading-[1.75] text-fg-2">
        <code>{children}</code>
      </pre>
    </figure>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-border bg-surface/60 px-4 py-3 text-[14px] leading-relaxed text-fg-2">
      {children}
    </p>
  );
}

function Step({ id, n, title, children }: { id: string; n: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28 border-t border-border py-12 first:border-t-0 first:pt-0">
      <p aria-hidden="true" className="font-mono text-[13px] text-accent-fg">
        {n}
      </p>
      <h2 id={`${id}-title`} className="mt-2 text-[26px] font-semibold tracking-[-0.02em] text-fg">
        {title}
      </h2>
      <div className="mt-4 flex flex-col gap-4 text-[15.5px] leading-[1.65] text-fg-2">{children}</div>
    </section>
  );
}

export default function DocsPage() {
  return (
    <SiteShell current="docs">
      <PageIntro
        id="docs-title"
        title="Do cadastro à prova."
        lead="Crie a conta, cadastre o alvo, prove a posse e peça a varredura. Os comandos abaixo são os mesmos que o console usa."
      />

      <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-10 pb-20 pt-12 sm:pt-16 lg:grid-cols-[200px_minmax(0,760px)] lg:gap-16">
        <nav aria-label="Nesta página" className="min-w-0 lg:sticky lg:top-28 lg:self-start">
          <p className="text-[12.5px] text-fg-3">Nesta página</p>
          <ul className="scroll-row -mx-4 mt-3 flex gap-1 px-4 lg:mx-0 lg:flex-col lg:px-0">
            {TOC.map((item) => (
              <li key={item.id} className="shrink-0">
                <a
                  href={`#${item.id}`}
                  className="block rounded-md px-3 py-2 text-[14px] text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg lg:px-2.5 lg:py-1.5"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col">
          <Step id="criar-conta" n="1" title="Criar conta">
            <p>
              Crie a organização e a primeira conta. O cadastro devolve a sessão num cookie; o
              usuário fica como proprietário.
            </p>
            <Code label="Cadastro">{`BASE=https://profanus.security
curl -sS -c cookies.txt -X POST "$BASE/api/auth/register" \\
  -H 'content-type: application/json' \\
  -d '{"email":"ops@exemplo.com","password":"TrocarJa12345","orgName":"Exemplo"}'`}</Code>
            <Note>
              A resposta é <C>201</C> com <C>{"{ user, org }"}</C>. A senha tem de 12 a 128
              caracteres, com minúscula, maiúscula e dígito. Já tem conta? <C>POST /api/auth/login</C>{" "}
              com <C>email</C> e <C>password</C> substitui este passo.
            </Note>
          </Step>

          <Step id="cadastrar-alvo" n="2" title="Cadastrar alvo">
            <p>
              Um alvo é um domínio ou um IP público. O valor é normalizado para minúsculas e sem
              ponto final; não aceita esquema, caminho nem curinga.
            </p>
            <Code label="Criar alvo">{`curl -sS -b cookies.txt -X POST "$BASE/api/assets" \\
  -H 'content-type: application/json' -H "origin: $BASE" \\
  -d '{"kind":"domain","value":"api.exemplo.com.br"}'`}</Code>
            <Note>
              A resposta <C>201</C> traz o <C>asset.id</C> e o <C>verifyToken</C> (64 caracteres
              hexadecimais). O cabeçalho <C>origin</C> é obrigatório em escritas autenticadas por
              cookie; sem ele, a API recusa com <C>403</C>.
            </Note>
          </Step>

          <Step id="provar-posse" n="3" title="Provar posse">
            <p>
              Publique o token num TXT em <C>_profanus.&lt;domínio&gt;</C> (ou no apex) e peça a
              verificação. O verificador aceita o token cru ou com o prefixo <C>profanus-verify=</C>.
            </p>
            <Code label="DNS, registro TXT">{`_profanus.api.exemplo.com.br. 300 IN TXT "profanus-verify=<verifyToken>"`}</Code>
            <p>
              Sem acesso ao DNS, sirva o token em <C>/.well-known/profanus-verify.txt</C>. A resposta
              tem de ser <C>2xx</C>, sem redirecionamentos, em menos de 4 segundos e com no máximo
              4 KiB.
            </p>
            <Code label="Verificar posse">{`curl -sS -b cookies.txt -X POST "$BASE/api/assets/<assetId>/verify" \\
  -H "origin: $BASE"`}</Code>
            <Note>
              <C>200</C> com <C>{"{ state: 'verified', verifiedAt }"}</C> ou{" "}
              <C>{"{ state: 'pending' }"}</C>. Pendente não é erro: o DNS pode ainda não ter
              propagado. Domínios tentam TXT e só depois o .well-known, quando todos os endereços
              resolvidos são públicos; IPs tentam HTTPS e, em último caso, HTTP. Limite: 30
              verificações por hora por usuário.
            </Note>
          </Step>

          <Step id="pedir-varredura" n="4" title="Pedir varredura">
            <p>
              Com a posse verificada, peça a varredura. Ela nasce <C>pending</C>; o worker a pega e
              passa para <C>running</C>, terminando em <C>done</C> ou <C>error</C>.
            </p>
            <Code label="Pedir varredura">{`curl -sS -b cookies.txt -X POST "$BASE/api/runs" \\
  -H 'content-type: application/json' -H "origin: $BASE" \\
  -H 'idempotency-key: exemplo-2026-11-28-01' \\
  -d '{"assetId":"<assetId>"}'`}</Code>
            <Code label="Acompanhar e baixar o relatório">{`curl -sS -b cookies.txt "$BASE/api/runs/<runId>"
curl -sS -b cookies.txt -OJ "$BASE/api/runs/<runId>/report"`}</Code>
            <Note>
              <C>201</C> com a varredura em <C>pending</C>. O <C>idempotency-key</C> é opcional:
              durante 24 horas, o mesmo pedido devolve a mesma resposta. O relatório chega como{" "}
              <C>200</C> <C>text/markdown</C> quando a varredura termina; antes disso, é <C>409</C>{" "}
              com <C>code: &quot;conflict&quot;</C>. A API aceita o pedido com posse pendente, mas o
              serviço só cobre superfícies com posse comprovada: prove primeiro.
            </Note>
          </Step>

          <section id="limites" aria-labelledby="limites-title" className="scroll-mt-28 border-t border-border py-12">
            <h2 id="limites-title" className="text-[26px] font-semibold tracking-[-0.02em] text-fg">
              Limites
            </h2>
            <p className="mt-3 text-[15.5px] leading-[1.65] text-fg-2">
              Por rota e por identidade. Ao exceder, a resposta é <C>429</C> com{" "}
              <C>Retry-After</C> e <C>X-RateLimit-Reset</C>.
            </p>
            <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full min-w-[480px] border-collapse text-left text-[14px]">
                <caption className="sr-only">Limites de taxa por rota e por identidade.</caption>
                <thead className="border-b border-border text-fg-3">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-[12.5px] font-medium">Escopo</th>
                    <th scope="col" className="px-4 py-3 text-[12.5px] font-medium">Limite</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {LIMITS.map((row) => (
                    <tr key={row.scope}>
                      <th scope="row" className="px-4 py-3 align-top font-normal text-fg">{row.scope}</th>
                      <td className="px-4 py-3 align-top font-mono text-[13px] text-fg-2 tabular-nums">{row.limit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[13.5px] leading-relaxed text-fg-3">
              Em produção, o Caddy aplica ainda 120 pedidos por 10 segundos por IP e 20 por 60
              segundos em <C>/api/auth/*</C>.
            </p>
          </section>

          <section id="faq" aria-labelledby="faq-title" className="scroll-mt-28 border-t border-border pt-12">
            <h2 id="faq-title" className="text-[26px] font-semibold tracking-[-0.02em] text-fg">
              Perguntas
            </h2>
            <div className="mt-6 border-t border-border">
              {FAQ.map((item) => (
                <details key={item.q} className="faq-item group border-b border-border">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-medium text-fg transition-colors duration-(--motion-dur-2) hover-fine:text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <svg aria-hidden="true" viewBox="0 0 16 16" className="faq-plus size-4 shrink-0 text-accent-fg">
                      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </summary>
                  <p className="max-w-[68ch] pb-5 text-[15px] leading-relaxed text-fg-2">{item.a}</p>
                </details>
              ))}
            </div>
            <p className="mt-6 text-[14px] leading-relaxed text-fg-3">
              Operação, backup e proxy ficam em <C>docs/OPERACAO.md</C> no repositório. Para
              contratar, veja os{" "}
              <Link href="/precos" className="text-fg underline decoration-border-strong underline-offset-4 hover-fine:decoration-ember">
                planos
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </SiteShell>
  );
}
