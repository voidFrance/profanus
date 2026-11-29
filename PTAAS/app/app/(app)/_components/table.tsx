import type {
  HTMLAttributes,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";

export interface DataTableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Largura mínima antes de o scroll horizontal entrar (mobile). */
  minWidth?: number | undefined;
}

/**
 * Tabela do console v2: cartão de 10px, cabeçalho mono pequeno, linhas que
 * varrem a brasa uma vez no hover/foco. O scroll horizontal fica no cartão.
 */
export function DataTable({
  minWidth = 720,
  className = "",
  style,
  children,
  ...props
}: DataTableProps) {
  return (
    <div className="surface-forged relative w-full rounded-[10px] border border-void-700">
      <div className="relative overflow-x-auto rounded-[10px]">
        <table
          className={[
            "w-full border-collapse text-left text-[13px] text-alabaster-100",
            className,
          ].join(" ")}
          style={{ minWidth, ...style }}
          {...props}
        >
          {children}
        </table>
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-px right-px w-10 rounded-r-[10px] bg-[linear-gradient(to_left,var(--color-void-900),transparent)] sm:hidden"
      />
    </div>
  );
}

export function DataThead({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={`sticky top-0 z-10 bg-void-900 ${className}`} {...props} />;
}

export function DataTbody({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      className={`divide-y divide-void-700/70 ${className}`}
      {...props}
    />
  );
}

export function DataTr({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={`row-sweep fx-row-in ${className}`} {...props} />;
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
        "whitespace-nowrap border-b border-void-700 px-4 py-3",
        "font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-alabaster-400",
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
  return <td className={`px-4 py-3.5 align-middle ${className}`} {...props} />;
}
