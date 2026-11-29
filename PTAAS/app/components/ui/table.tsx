import {
  forwardRef,
  type HTMLAttributes,
  type TableHTMLAttributes,
  type TdHTMLAttributes,
  type ThHTMLAttributes,
} from "react";

export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  wrapperClassName?: string | undefined;
}

export const Table = forwardRef<HTMLTableElement, TableProps>(function Table(
  { className = "", wrapperClassName = "", ...props },
  ref,
) {
  return (
    <div
      className={`w-full overflow-x-auto rounded-sm border border-line bg-ink-2 ${wrapperClassName}`}
    >
      <table
        ref={ref}
        className={`w-full border-collapse font-mono text-xs text-text tabular-nums ${className}`}
        {...props}
      />
    </div>
  );
});

export function Thead({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={`sticky top-0 z-(--z-sticky) bg-ink-2 surface-forged ${className}`}
      {...props}
    />
  );
}

export function Tbody({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={`divide-y divide-line ${className}`} {...props} />;
}

export function Tr({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={`hover-fine:bg-ember/6 transition-colors duration-(--motion-dur-1) ${className}`}
      {...props}
    />
  );
}

export function Th({
  scope = "col",
  className = "",
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope={scope}
      className={`whitespace-nowrap px-3 py-2 text-left font-medium uppercase tracking-wider text-text-dim shadow-[inset_0_-1px_0_var(--color-line)] ${className}`}
      {...props}
    />
  );
}

export function Td({
  className = "",
  ...props
}: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={`px-3 py-2 align-middle ${className}`} {...props} />;
}
