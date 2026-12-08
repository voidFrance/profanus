/* Contador de execução ao vivo: inteiro tabular sem interpolação decimal. */
export function LiveCount({ value }: { value: number }) {
  return <span className="tabular-nums">{Math.round(value)}</span>;
}
