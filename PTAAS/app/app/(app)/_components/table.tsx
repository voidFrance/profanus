import type {
  HTMLAttributes,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

export interface DataTableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Largura mínima antes de o scroll horizontal entrar (mobile). */
  minWidth?: number | undefined;
}

/**
 * Tabela do console v2: hairline, cabeçalho em caixa alta mono, linhas de 40px
 * com trilho de brasa no hover/foco. O scroll horizontal fica no cartão.
 */
export function DataTable({
  minWidth = 720,
  className = "",
  style,
  children,
  ...props
}: DataTableProps) {
  return (
    <div className="relative w-full border border-void-700 bg-void-900">
      <div className="relative overflow-x-auto">
        <table
          className={[
            "w-full border-collapse text-left text-body tabular-nums text-alabaster-100",
            className,
          ].join(" ")}
          style={{ minWidth, ...style }}
          {...props}
        >
          {children}
        </table>
      </div>
    </div>
  );
}

export function DataThead({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={`sticky top-0 z-10 bg-void-850 ${className}`} {...props} />;
}

export function DataTbody({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      className={`divide-y divide-void-700 ${className}`}
      {...props}
    />
  );
}

export function DataTr({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("h-10 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-850 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot", className)} {...props} />;
}

export function DataTh({
  scope = "col",
  className = "",
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope={scope}
      className={[
        "whitespace-nowrap border-b border-void-700 px-4 h-9",
        "font-mono text-micro font-medium uppercase text-alabaster-400",
        className,
      ].join(" ")}
      {...props}
    />
  );
}

export function DataTd({
  className = "",
  ...props
}: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-4 py-2 align-middle", className)} {...props} />;
}
