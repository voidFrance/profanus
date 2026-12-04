import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { SALES_WHATSAPP } from "@/lib/sales";

const CONTACT_EMAIL = "contato@profanus.com.br";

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

/** Rodapé numa linha: marca e aviso legal à esquerda, links à direita. */
export function Footer() {
  return (
    <footer className="border-t border-void-700 px-4 py-8 md:px-5 lg:px-8">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <Link href="/" aria-label="Profanus — início" className="inline-flex w-fit items-center">
            <Wordmark size={112} />
          </Link>
          <p className="font-mono text-micro text-alabaster-400">
            © 2026 Profanus · CNPJ 70.035.701/0001-41 · verificação apenas com posse comprovada
          </p>
          <address className="flex flex-wrap gap-x-4 font-mono text-micro not-italic text-alabaster-300">
            <a href={`mailto:${CONTACT_EMAIL}`} className="inline-flex min-h-11 items-center underline-offset-[6px] hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember">
              {CONTACT_EMAIL}
            </a>
            <a href={`https://wa.me/${SALES_WHATSAPP}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline-offset-[6px] hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember">
              WhatsApp {formatPhone(SALES_WHATSAPP)}
            </a>
          </address>
        </div>

        <nav aria-label="Rodapé">
          <ul className="flex flex-wrap gap-x-6">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex h-11 items-center font-mono text-micro font-medium uppercase text-alabaster-300 underline-offset-[6px] transition-colors duration-140 ease-smooth hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember"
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
