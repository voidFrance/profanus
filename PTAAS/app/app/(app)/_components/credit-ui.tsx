import type { CreditTransactionRow } from "@/lib/queries/credits";
import { formatDetected } from "@/lib/queries/format";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "./table";

export const CREDIT_KIND_LABEL: Record<string, string> = {
  purchase: "Compra",
  bonus: "Bônus",
  reservation: "Reserva",
  settlement: "Liquidação",
  refund: "Reembolso",
  adjustment: "Ajuste",
};

const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/** Centavos -> "R$ 50,00". */
export function formatBrl(cents: number): string {
  return BRL.format(cents / 100);
}

/** Crédito entra em verde (output semântico); consumo fica neutro — não é erro. */
export function CreditDelta({ value }: { value: number }) {
  if (value > 0) return <span className="text-state-verified">+{value}</span>;
  if (value < 0) return <span>-{Math.abs(value)}</span>;
  return <span className="text-alabaster-400">0</span>;
}

/** Extrato do console: mesma grelha na carteira completa e no resumo de Assets. */
export function CreditTransactionsTable({
  transactions,
  ariaLabel,
  limit,
}: {
  transactions: CreditTransactionRow[];
  ariaLabel: string;
  limit?: number;
}) {
  const rows = limit === undefined ? transactions : transactions.slice(0, limit);
  return (
    <DataTable aria-label={ariaLabel} minWidth={640}>
      <DataThead>
        <DataTr>
          <DataTh>Quando</DataTh>
          <DataTh>Tipo</DataTh>
          <DataTh>Movimento</DataTh>
          <DataTh>Saldo após</DataTh>
          <DataTh>Referência</DataTh>
        </DataTr>
      </DataThead>
      <DataTbody>
        {rows.map((tx) => (
          <DataTr key={tx.id}>
            <DataTd className="whitespace-nowrap py-2.5 text-micro text-alabaster-300 tabular-nums">
              {formatDetected(tx.createdAt)}
            </DataTd>
            <DataTd className="py-2.5 text-body text-alabaster-100">
              {CREDIT_KIND_LABEL[tx.kind] ?? tx.kind}
            </DataTd>
            <DataTd className="py-2.5 font-mono text-body tabular-nums">
              <CreditDelta value={tx.delta} />
            </DataTd>
            <DataTd className="py-2.5 font-mono text-body tabular-nums text-alabaster-300">
              {tx.balanceAfter}
            </DataTd>
            <DataTd className="max-w-56 py-2.5">
              {tx.reference ? (
                <span
                  className="block truncate font-mono text-micro text-alabaster-400"
                  title={tx.reference}
                >
                  {tx.reference}
                </span>
              ) : (
                <span className="text-micro text-alabaster-400">—</span>
              )}
            </DataTd>
          </DataTr>
        ))}
      </DataTbody>
    </DataTable>
  );
}