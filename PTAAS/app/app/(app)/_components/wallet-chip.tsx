import Link from "next/link";
import { AnimatedIcon } from "@/components/ui/animated-icon";

const int = new Intl.NumberFormat("pt-BR");

/**
 * Atalho da carteira no menu: saldo da org e caminho para comprar pacotes.
 * balance null = leitura falhou; o atalho continua a levar aos pacotes, sem número.
 */
export function WalletChip({
  balance,
  onNavigate,
}: {
  balance: number | null;
  onNavigate?: (() => void) | undefined;
}) {
  const empty = balance === 0;
  const amount =
    balance === null
      ? "Saldo indisponível"
      : `${int.format(balance)} ${balance === 1 ? "crédito" : "créditos"}`;

  return (
    <Link
      href="/creditos"
      {...(onNavigate ? { onClick: onNavigate } : {})}
      data-empty={empty ? "" : undefined}
      className="wallet-chip focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
    >
      <AnimatedIcon name="wallet" idle={false} size={20} className="wallet-chip__icon" />
      <span className="wallet-chip__text min-w-0">
        <span className="wallet-chip__amount whitespace-nowrap font-mono text-body tabular-nums">
          {amount}
        </span>
        <span className="whitespace-nowrap font-mono text-micro uppercase text-alabaster-400">
          Comprar créditos
        </span>
      </span>
      <span aria-hidden="true" className="wallet-chip__plus font-mono text-body">
        +
      </span>
    </Link>
  );
}
