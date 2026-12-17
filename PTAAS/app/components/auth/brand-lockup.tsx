import Link from "next/link";

export function BrandLockup({ className = "", href = "/", onClick }: { className?: string; href?: "/" | "/dashboard"; onClick?: () => void }) {
  return (
    <Link href={href} aria-label={href === "/" ? "Profanus — início" : "Profanus — painel"} {...(onClick ? { onClick } : {})} className={`pf-brand min-h-11 ${className}`}>
      <svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
        <path d="M2 2h22l6 6v8l-6 6H12l5-6h4l2-2v-4l-2-2H2zM2 11h7v14l-7 6z" />
      </svg>
      <span>Profanus</span>
    </Link>
  );
}
