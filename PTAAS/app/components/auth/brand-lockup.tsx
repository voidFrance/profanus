import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";

/**
 * Marca v2 para os ecrãs públicos: símbolo ember + wordmark.
 * O símbolo repete o desenho do nav dock; o wordmark já traz o tracking .22em.
 */
export function BrandLockup({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Profanus — início"
      className={[
        "inline-flex items-center gap-2.5 rounded-md",
        "transition-opacity duration-(--motion-dur-2) ease-out hover-fine:opacity-85",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span
        aria-hidden="true"
        className="grid size-7 place-items-center rounded-sm bg-ember font-sans text-[15px] font-semibold leading-none text-on-ember"
      >
        P
      </span>
      <Wordmark size={112} />
    </Link>
  );
}
