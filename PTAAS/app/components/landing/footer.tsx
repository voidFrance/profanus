import Link from "next/link";
import { ContactEmail } from "./contact-email";
import { Wordmark } from "@/components/brand/wordmark";
import { SALES_WHATSAPP } from "@/lib/sales";
import { ORG } from "@/lib/site";

/** 5514997504655 → +55 14 99750-4655 */
function formatPhone(digits: string) {
  const m = digits.match(/^(\d{2})(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `+${m[1]} ${m[2]} ${m[3]}-${m[4]}` : `+${digits}`;
}

/** Só o que leva a uma decisão: preços, dúvidas, docs técnicos e o login de quem já é cliente. */
const LINKS = [
  { label: "Preços", href: "/precos" },
  { label: "Perguntas", href: "/#perguntas" },
  { label: "Documentação", href: "/docs" },
  { label: "Entrar", href: "/login" },
  { label: "Termos", href: "/termos" },
  { label: "Privacidade", href: "/privacidade" },
  { label: "Segurança", href: "/seguranca" },
] as const;

/** Marca e aviso legal; os links ocupam a mesma medida, numa linha a partir de 1280. */
export function Footer() {
  return (
    <footer className="border-t border-void-700 bg-void-950 px-4 py-8 md:px-5 lg:px-8">
      <div className="mx-auto flex w-full max-w-[1280px] min-w-0 flex-col gap-5">
        <div className="flex min-w-0 flex-col gap-2">
          <Link href="/" aria-label="Profanus — início" className="inline-flex min-h-11 w-fit items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-6 place-items-center bg-ember font-display text-sm font-bold text-on-ember"
            >
              P
            </span>
            <Wordmark size={112} />
          </Link>
          <p className="font-mono text-micro text-alabaster-400">
            © 2026 {ORG.name} · CNPJ {ORG.cnpj} · verificação apenas com posse comprovada
          </p>
          <address className="flex flex-wrap gap-x-4 font-mono text-micro not-italic text-alabaster-300">
            <ContactEmail email={ORG.email} />
            <a
              href={`https://wa.me/${SALES_WHATSAPP}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center underline-offset-[6px] hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember"
            >
              Falar no WhatsApp · {formatPhone(SALES_WHATSAPP)}
            </a>
          </address>
        </div>

        <nav aria-label="Rodapé">
          <ul className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 xl:flex-nowrap xl:justify-between">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex min-h-11 items-center font-mono text-micro font-medium uppercase text-alabaster-300 underline-offset-[6px] transition-colors duration-140 ease-smooth hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
