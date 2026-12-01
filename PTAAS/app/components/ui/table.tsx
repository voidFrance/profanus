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
      className={`w-full overflow-x-auto rounded-none border border-void-700 bg-void-900 ${wrapperClassName}`}
    >
      <table
        ref={ref}
        className={`w-full border-collapse font-mono text-body text-text-secondary tabular-nums [&_td:first-child]:text-text-primary ${className}`}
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
      className={`sticky top-0 z-(--z-sticky) bg-void-850 ${className}`}
      {...props}
    />
  );
}

export function Tbody({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={`divide-y divide-void-700 ${className}`} {...props} />;
}

export function Tr({
  className = "",
  ...props
}: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={`row-rail h-11 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-800 aria-selected:bg-ember-wash focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot ${className}`}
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
      className={`h-9 whitespace-nowrap border-b border-void-600 bg-void-850 px-3 text-left text-micro font-medium uppercase text-text-meta ${className}`}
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
