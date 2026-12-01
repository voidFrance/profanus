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
      aria-label="PROFANUS — início"
      className={[
        "inline-flex items-center gap-2",
        "transition-opacity duration-140 ease-smooth hover:opacity-85",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span
        aria-hidden="true"
        className="grid size-7 place-items-center bg-ember font-display text-body font-bold leading-none text-on-ember after:content-['P']"
      />
      <Wordmark size={112} />
    </Link>
  );
}
