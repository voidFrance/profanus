import type { Metadata } from "next";
import { SiteShell } from "@/app/precos/_components/site-shell";
import { OG_BASE, twitterFrom } from "@/lib/site";

const PAGE_TITLE = "Git Consolida — Junte vários commits Git em um só";
const DESCRIPTION =
  "Revise os últimos commits Git, rode os testes do projeto e crie um único commit em uma nova branch com o Git Consolida.";
const PATH = "/git-consolida";
const DOWNLOAD = "/downloads/git-consolida-0.1.0.tar.gz";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...OG_BASE, title: `${PAGE_TITLE} · Profanus`, description: DESCRIPTION, url: PATH },
  twitter: twitterFrom(PAGE_TITLE, DESCRIPTION),
};

const COMMANDS = `tar -xzf git-consolida-0.1.0.tar.gz
cd git-consolida
npm ci
npm run dev -- /caminho/do/repositorio`;

export default function GitConsolidaPage() {
  return (
    <SiteShell>
      <div className="mx-auto w-full max-w-5xl px-4 pb-20 pt-28 sm:px-6 sm:pt-36">
        <header className="border-b border-void-700 pb-12">
          <p className="hud-micro text-ember-text">Git Consolida</p>
          <h1 className="mt-4 max-w-3xl text-balance font-display text-h2 uppercase text-alabaster-100 sm:text-display">
            Junte vários commits Git em um só
          </h1>
          <p className="mt-5 max-w-[60ch] text-body text-alabaster-300">
            Revise o histórico, confira os arquivos alterados e consolide de 2 a 50 commits
            lineares em uma nova branch. A interface roda na sua máquina e mantém a branch original intacta.
          </p>
          <a
            className="mt-7 inline-flex min-h-11 w-full items-center justify-center border border-ember px-5 py-2 font-mono text-sm text-ember-text hover:bg-ember/10 sm:w-auto"
            href={DOWNLOAD}
            download
          >
            Baixar Git Consolida
          </a>
        </header>

        <section className="grid gap-6 border-b border-void-700 py-10 md:grid-cols-[1fr_1.4fr]" aria-labelledby="instalar">
          <div>
            <h2 id="instalar" className="font-display text-h2 uppercase">Como usar</h2>
            <p className="mt-3 text-body text-alabaster-300">
              No Linux, tenha Git, Python 3.10 ou superior e Node.js 22.12 ou superior.
              Extraia o arquivo baixado e indique o repositório que deseja revisar.
            </p>
          </div>
          <div className="min-w-0">
            <pre className="overflow-x-auto border border-void-700 bg-void-900 p-4 font-mono text-sm leading-7 text-alabaster-100"><code>{COMMANDS}</code></pre>
            <p className="mt-4 text-body text-alabaster-300">
              Abra <code>http://localhost:5173</code>, selecione os commits e clique em
              <strong> Consolidar commits</strong>. Defina a nova branch e a mensagem do commit.
            </p>
          </div>
        </section>

        <section className="pt-10" aria-labelledby="validacao">
          <h2 id="validacao" className="font-display text-h2 uppercase">O que é verificado</h2>
          <p className="mt-3 max-w-[70ch] text-body text-alabaster-300">
            A prévia verifica o histórico linear, erros no diff e indícios de credenciais. Você também
            pode rodar um teste do projeto em uma cópia temporária. Se o teste falhar, a branch não é criada.
            Use comandos de teste confiáveis, pois eles rodam com as permissões da sua conta.
          </p>
        </section>
      </div>
    </SiteShell>
  );
}
